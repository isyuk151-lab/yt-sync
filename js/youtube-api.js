// 로그인 없이 동작하는 YouTube 유틸리티, 고속 병렬 검색, 재생목록 추출, 차트 및 저장소 모듈
window.YouTubeAPI = (() => {
  const PIPED_INSTANCES = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.tokhmi.xyz',
    'https://api.piped.private.coffee',
    'https://pipedapi.in.projectsegfau.lt',
  ];

  const INVIDIOUS_INSTANCES = [
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://yewtu.be',
  ];

  const searchCache = new Map();
  let extractorPlayer = null;
  let extractorReady = false;
  let currentExtractorResolve = null;
  let currentExtractorReject = null;

  // URL에서 videoId 또는 playlistId 추출
  function parseYouTubeUrl(input) {
    const raw = (input || '').trim();
    if (!raw) return null;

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

      if (listId && (!videoId || url.pathname.includes('/playlist'))) {
        return { type: 'playlist', listId };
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

  // 공식 YouTube oEmbed로 영상 제목/썸네일 조회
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

  // 숨김 YT.Player를 이용한 재생목록 ID 추출 (폴백용)
  function extractPlaylistIds(listId) {
    return new Promise((resolve, reject) => {
      if (!window.YT || !window.YT.Player) {
        reject(new Error('YouTube 플레이어가 아직 준비되지 않았습니다. 잠시 후 다시 시도해주세요.'));
        return;
      }

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('재생목록을 불러오는 데 시간이 초과되었습니다. 비공개 재생목록이 아닌지 확인해주세요.'));
        }
      }, 10000);

      currentExtractorResolve = (ids) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve(ids);
        }
      };
      currentExtractorReject = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      };

      if (extractorPlayer && extractorReady) {
        extractorPlayer.cuePlaylist({ list: listId, listType: 'playlist' });
        return;
      }

      const originParam =
        window.location.origin && window.location.origin.startsWith('http')
          ? window.location.origin
          : undefined;

      extractorPlayer = new window.YT.Player('ytPlaylistExtractor', {
        width: '1',
        height: '1',
        playerVars: originParam ? { origin: originParam } : {},
        events: {
          onReady: (e) => {
            extractorReady = true;
            const iframe = e.target?.getIframe?.();
            if (iframe) {
              iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            }
            extractorPlayer.cuePlaylist({ list: listId, listType: 'playlist' });
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.CUED) {
              const ids = extractorPlayer.getPlaylist() || [];
              if (ids.length > 0) {
                currentExtractorResolve?.(ids);
              } else {
                currentExtractorReject?.(new Error('재생목록이 비어 있거나 가져올 수 없습니다.'));
              }
            }
          },
          onError: () => {
            currentExtractorReject?.(new Error('유효하지 않거나 비공개로 설정된 재생목록입니다.'));
          },
        },
      });
    });
  }

  async function fetchWithTimeout(url, ms = 3500) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), ms);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(id);
    }
  }

  // 고속 재생목록 가져오기: 1) 미러 서버 병렬 레이스(1회 요청) -> 2) YT.Player 폴백
  async function fetchPlaylistTracks(listId) {
    const mirrorPromises = [
      ...PIPED_INSTANCES.map(async (base) => {
        const data = await fetchWithTimeout(`${base}/playlists/${encodeURIComponent(listId)}`, 3500);
        const tracks = (data.relatedStreams || [])
          .filter((it) => it.url && it.url.includes('v='))
          .slice(0, 50)
          .map((it) => {
            const videoId = it.url.split('v=')[1]?.split('&')[0];
            return {
              videoId,
              title: it.title || `YouTube (${videoId})`,
              channelTitle: it.uploaderName || '',
              thumbnail: it.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            };
          });
        if (tracks.length === 0) throw new Error('empty');
        return tracks;
      }),
      ...INVIDIOUS_INSTANCES.map(async (base) => {
        const data = await fetchWithTimeout(`${base}/api/v1/playlists/${encodeURIComponent(listId)}`, 3500);
        const tracks = (data.videos || [])
          .filter((it) => it.videoId)
          .slice(0, 50)
          .map((it) => ({
            videoId: it.videoId,
            title: it.title || `YouTube (${it.videoId})`,
            channelTitle: it.author || '',
            thumbnail: `https://i.ytimg.com/vi/${it.videoId}/mqdefault.jpg`,
          }));
        if (tracks.length === 0) throw new Error('empty');
        return tracks;
      }),
    ];

    try {
      return await Promise.any(mirrorPromises);
    } catch {
      // 미러 실패 시 공식 IFrame API + 병렬 oEmbed 폴백
      const ids = await extractPlaylistIds(listId);
      const limited = ids.slice(0, 50);
      const tracks = [];
      const batchSize = 20;
      for (let i = 0; i < limited.length; i += batchSize) {
        const chunk = limited.slice(i, i + batchSize);
        const metas = await Promise.all(chunk.map((id) => fetchVideoMetadata(id)));
        tracks.push(...metas);
      }
      return tracks;
    }
  }

  // 고속 병렬 유튜브 검색 (모든 미러 동시 요청 후 가장 빠른 응답 채택 + 캐시)
  async function searchVideos(query) {
    const key = query.trim().toLowerCase();
    if (searchCache.has(key)) {
      return searchCache.get(key);
    }

    const searchTasks = [
      ...PIPED_INSTANCES.map(async (base) => {
        const data = await fetchWithTimeout(
          `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
          3500
        );
        const items = (data.items || [])
          .filter((it) => it.url && it.url.includes('v='))
          .slice(0, 10)
          .map((it) => {
            const videoId = it.url.split('v=')[1]?.split('&')[0];
            return {
              videoId,
              title: it.title || '제목 없음',
              channelTitle: it.uploaderName || '',
              thumbnail: it.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            };
          });
        if (items.length === 0) throw new Error('empty');
        return items;
      }),
      ...INVIDIOUS_INSTANCES.map(async (base) => {
        const data = await fetchWithTimeout(
          `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
          3500
        );
        const items = (Array.isArray(data) ? data : [])
          .filter((it) => it.videoId)
          .slice(0, 10)
          .map((it) => ({
            videoId: it.videoId,
            title: it.title || '제목 없음',
            channelTitle: it.author || '',
            thumbnail: `https://i.ytimg.com/vi/${it.videoId}/mqdefault.jpg`,
          }));
        if (items.length === 0) throw new Error('empty');
        return items;
      }),
    ];

    try {
      const results = await Promise.any(searchTasks);
      searchCache.set(key, results);
      return results;
    } catch {
      throw new Error('SEARCH_UNAVAILABLE');
    }
  }

  // 국가 + 장르별 노래 랭킹 / 인기 차트 조회 (한국 포함 전체 지원)
  const GENRE_META = {
    all: { rssId: '', terms: { kr: '최신 인기 가요', us: 'top hits', jp: 'j-pop hits', gb: 'uk top hits' } },
    kpop: { rssId: '51', terms: { kr: 'K-Pop', us: 'K-Pop', jp: 'K-Pop', gb: 'K-Pop' } },
    pop: { rssId: '14', terms: { kr: '팝송 인기', us: 'pop hits', jp: 'pop hits', gb: 'uk pop' } },
    ballad: { rssId: '', terms: { kr: '한국 발라드', us: 'acoustic ballad', jp: 'j-pop ballad', gb: 'ballad' } },
    hiphop: { rssId: '18', terms: { kr: '한국 힙합', us: 'hip hop rap', jp: 'japanese hip hop', gb: 'uk rap' } },
    rnb: { rssId: '15', terms: { kr: '한국 R&B', us: 'r&b soul', jp: 'japanese r&b', gb: 'r&b' } },
    dance: { rssId: '17', terms: { kr: '댄스 일렉', us: 'dance edm', jp: 'electronic dance', gb: 'dance' } },
    rock: { rssId: '21', terms: { kr: '한국 록 밴드', us: 'rock hits', jp: 'j-rock', gb: 'uk rock' } },
    ost: { rssId: '16', terms: { kr: '드라마 OST', us: 'movie soundtrack', jp: 'anime ost', gb: 'soundtrack' } },
    jpop: { rssId: '27', terms: { kr: 'J-Pop', us: 'J-Pop', jp: 'J-Pop', gb: 'J-Pop' } },
  };

  async function fetchTopChart(country = 'kr', genre = 'all') {
    const meta = GENRE_META[genre] || GENRE_META.all;

    // 한국(kr)은 Apple RSS가 중단된 경우가 많아 iTunes Search API를 우선 사용하고,
    // 미국/일본/영국은 RSS 차트를 먼저 시도한 뒤 실패 시 Search API로 폴백
    if (country !== 'kr' && meta.rssId !== null) {
      try {
        const genreSeg = meta.rssId ? `/genre=${meta.rssId}` : '';
        const rssUrl = `https://itunes.apple.com/${country}/rss/topsongs/limit=50${genreSeg}/json`;
        const data = await fetchWithTimeout(rssUrl, 4000);
        const entries = data?.feed?.entry || [];
        if (entries.length > 0) {
          return entries.map((entry, idx) => {
            const images = entry['im:image'] || [];
            return {
              rank: idx + 1,
              title: entry['im:name']?.label || '',
              artist: entry['im:artist']?.label || '',
              thumbnail: images[images.length - 1]?.label || '',
            };
          });
        }
      } catch {
        // 아래 Search API 폴백으로 진행
      }
    }

    const term = meta.terms[country] || meta.terms.kr;
    const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      term
    )}&country=${encodeURIComponent(country)}&entity=song&limit=50`;
    const data = await fetchWithTimeout(searchUrl, 5000);
    const items = data?.results || [];
    if (items.length === 0) {
      throw new Error('해당 국가/장르의 곡 목록을 찾지 못했습니다.');
    }

    return items.map((item, idx) => ({
      rank: idx + 1,
      title: item.trackName || '',
      artist: item.artistName || '',
      thumbnail: item.artworkUrl100 || item.artworkUrl60 || '',
    }));
  }

  return {
    parseYouTubeUrl,
    fetchVideoMetadata,
    fetchPlaylistTracks,
    searchVideos,
    fetchTopChart,
  };
})();

// 저장된 플레이리스트 관리 (로컬 저장소 + 선택적 Firebase 클라우드 서버 동기화)
window.SavedPlaylistsStore = (() => {
  const STORAGE_KEY = 'yt_party_saved_playlists';
  const DB_URL_KEY = 'yt_party_firebase_url';

  function getFirebaseUrl() {
    const saved = localStorage.getItem(DB_URL_KEY) || '';
    const fallback = window.APP_CONFIG?.FIREBASE_DB_URL || '';
    return (saved || fallback).trim().replace(/\/+$/, '');
  }

  function setFirebaseUrl(url) {
    localStorage.setItem(DB_URL_KEY, (url || '').trim().replace(/\/+$/, ''));
  }

  function getLocalAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function setLocalAll(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  async function listAll() {
    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      try {
        const res = await fetch(`${fbUrl}/playlists.json`);
        if (res.ok) {
          const data = await res.json();
          const arr = data ? Object.values(data) : [];
          arr.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
          setLocalAll(arr);
          return arr;
        }
      } catch (e) {
        console.warn('Firebase 조회 실패, 로컬 목록 사용:', e);
      }
    }
    return getLocalAll();
  }

  async function savePlaylist(playlist) {
    const id = playlist.savedId || 'saved-' + Date.now().toString(36);
    const entry = {
      savedId: id,
      name: playlist.name,
      tracks: playlist.tracks || [],
      savedAt: Date.now(),
    };

    const current = getLocalAll().filter((p) => p.savedId !== id && p.name !== entry.name);
    current.unshift(entry);
    setLocalAll(current);

    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      await fetch(`${fbUrl}/playlists/${encodeURIComponent(id)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
    }

    return entry;
  }

  async function removePlaylist(savedId) {
    const current = getLocalAll().filter((p) => p.savedId !== savedId);
    setLocalAll(current);

    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      await fetch(`${fbUrl}/playlists/${encodeURIComponent(savedId)}.json`, {
        method: 'DELETE',
      });
    }
  }

  return {
    getFirebaseUrl,
    setFirebaseUrl,
    listAll,
    savePlaylist,
    removePlaylist,
  };
})();
