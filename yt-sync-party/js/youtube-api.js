// YouTube OAuth 2.0 (Google Identity Services) & YouTube Data API v3 연동 모듈
window.YouTubeAPI = (() => {
  const YT_BASE = 'https://www.googleapis.com/youtube/v3';
  const SCOPE = 'https://www.googleapis.com/auth/youtube';

  let accessToken = null;
  let tokenClient = null;
  let currentUser = null; // { name, avatar, channelId }

  function getConfig() {
    const savedClientId = localStorage.getItem('yt_party_client_id') || '';
    const savedApiKey = localStorage.getItem('yt_party_api_key') || '';
    const fallback = window.APP_CONFIG || {};
    return {
      clientId: (savedClientId || fallback.GOOGLE_CLIENT_ID || '').trim(),
      apiKey: (savedApiKey || fallback.YOUTUBE_API_KEY || '').trim(),
    };
  }

  function saveConfig(clientId, apiKey) {
    localStorage.setItem('yt_party_client_id', (clientId || '').trim());
    localStorage.setItem('yt_party_api_key', (apiKey || '').trim());
    tokenClient = null; // 다음 로그인 시 새 Client ID로 초기화
  }

  function isLoggedIn() {
    return Boolean(accessToken && currentUser);
  }

  function getUser() {
    return currentUser;
  }

  function login() {
    return new Promise((resolve, reject) => {
      const { clientId } = getConfig();
      if (!clientId) {
        reject(new Error('NO_CLIENT_ID'));
        return;
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        reject(new Error('Google 로그인 스크립트가 아직 로드되지 않았습니다. 잠시 후 다시 시도해주세요.'));
        return;
      }

      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: async (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          accessToken = resp.access_token;
          try {
            currentUser = await fetchMyChannel();
            resolve(currentUser);
          } catch (err) {
            reject(err);
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'consent' });
    });
  }

  function logout() {
    if (accessToken && window.google?.accounts?.oauth2) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
    accessToken = null;
    currentUser = null;
  }

  async function apiFetch(path, options = {}, useApiKeyFallback = false) {
    const headers = { ...(options.headers || {}) };
    let url = `${YT_BASE}${path}`;

    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    } else if (useApiKeyFallback) {
      const { apiKey } = getConfig();
      if (!apiKey) {
        throw new Error('YouTube 로그인 또는 API Key가 필요합니다.');
      }
      url += (url.includes('?') ? '&' : '?') + `key=${encodeURIComponent(apiKey)}`;
    } else {
      throw new Error('먼저 YouTube 계정으로 로그인해주세요.');
    }

    const res = await fetch(url, { ...options, headers });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody?.error?.message || `YouTube API 오류 (${res.status})`;
      throw new Error(msg);
    }
    return res.json();
  }

  async function fetchMyChannel() {
    const data = await apiFetch('/channels?part=snippet&mine=true');
    const ch = data.items?.[0];
    if (!ch) {
      return { name: 'YouTube 사용자', avatar: '', channelId: '' };
    }
    return {
      name: ch.snippet.title,
      avatar: ch.snippet.thumbnails?.default?.url || '',
      channelId: ch.id,
    };
  }

  async function fetchMyPlaylists() {
    const data = await apiFetch('/playlists?part=snippet,contentDetails&mine=true&maxResults=50');
    return (data.items || []).map((item) => ({
      id: item.id,
      title: item.snippet.title,
      itemCount: item.contentDetails?.itemCount || 0,
      thumbnail: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url || '',
    }));
  }

  async function fetchPlaylistItems(playlistId, allowApiKey = false) {
    const data = await apiFetch(
      `/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlistId)}&maxResults=50`,
      {},
      allowApiKey
    );
    return (data.items || [])
      .filter((item) => item.snippet?.resourceId?.videoId)
      .map((item) => {
        const videoId = item.snippet.resourceId.videoId;
        return {
          videoId,
          title: item.snippet.title,
          thumbnail:
            item.snippet.thumbnails?.medium?.url ||
            item.snippet.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          channelTitle: item.snippet.videoOwnerChannelTitle || '',
        };
      });
  }

  async function exportPlaylistToYouTube(title, tracks) {
    const created = await apiFetch('/playlists?part=snippet,status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: {
          title,
          description: 'YT Sync Party에서 친구들과 함께 만든 플레이리스트',
        },
        status: { privacyStatus: 'private' },
      }),
    });

    const ytPlaylistId = created.id;
    let addedCount = 0;

    for (const track of tracks) {
      try {
        await apiFetch('/playlistItems?part=snippet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snippet: {
              playlistId: ytPlaylistId,
              resourceId: {
                kind: 'youtube#video',
                videoId: track.videoId,
              },
            },
          }),
        });
        addedCount++;
      } catch (e) {
        console.warn('곡 추가 실패:', track.title, e);
      }
    }

    return { ytPlaylistId, addedCount };
  }

  async function searchVideos(query) {
    const data = await apiFetch(
      `/search?part=snippet&type=video&q=${encodeURIComponent(query)}&maxResults=10`,
      {},
      true
    );
    return (data.items || []).map((item) => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      channelTitle: item.snippet.channelTitle,
      thumbnail:
        item.snippet.thumbnails?.medium?.url ||
        item.snippet.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${item.id.videoId}/mqdefault.jpg`,
    }));
  }

  // URL에서 videoId 또는 playlistId 추출
  function parseYouTubeUrl(input) {
    const raw = (input || '').trim();
    if (!raw) return null;

    // 순수 11자리 videoId 입력 시
    if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
      return { type: 'video', videoId: raw };
    }

    try {
      const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      const listId = url.searchParams.get('list');
      let videoId = url.searchParams.get('v');

      if (!videoId && url.hostname.includes('youtu.be')) {
        videoId = url.pathname.slice(1).split('/')[0];
      }
      if (!videoId && url.pathname.includes('/shorts/')) {
        videoId = url.pathname.split('/shorts/')[1]?.split('/')[0];
      }
      if (!videoId && url.pathname.includes('/embed/')) {
        videoId = url.pathname.split('/embed/')[1]?.split('/')[0];
      }

      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        return { type: 'video', videoId, listId: listId || null };
      }
      if (listId) {
        return { type: 'playlist', listId };
      }
    } catch {
      return null;
    }
    return null;
  }

  // API 키나 로그인 없이도 영상 제목/썸네일을 가져오는 oEmbed 조회
  async function fetchVideoMetadata(videoId) {
    const fallback = {
      videoId,
      title: `YouTube 영상 (${videoId})`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      channelTitle: '',
    };

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const res = await fetch(oembedUrl);
      if (!res.ok) return fallback;
      const data = await res.json();
      return {
        videoId,
        title: data.title || fallback.title,
        thumbnail: data.thumbnail_url || fallback.thumbnail,
        channelTitle: data.author_name || '',
      };
    } catch {
      return fallback;
    }
  }

  return {
    getConfig,
    saveConfig,
    isLoggedIn,
    getUser,
    login,
    logout,
    fetchMyPlaylists,
    fetchPlaylistItems,
    exportPlaylistToYouTube,
    searchVideos,
    parseYouTubeUrl,
    fetchVideoMetadata,
  };
})();
