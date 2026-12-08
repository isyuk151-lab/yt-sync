(() => {
  const $ = (id) => document.getElementById(id);

  // DOM 요소
  const lobbyView = $('lobbyView');
  const partyView = $('partyView');
  const roomBadge = $('roomBadge');
  const connectionDot = $('connectionDot');
  const roomCodeDisplay = $('roomCodeDisplay');
  const copyRoomLinkBtn = $('copyRoomLinkBtn');
  const leaveRoomBtn = $('leaveRoomBtn');

  const openBarPipBtn = $('openBarPipBtn');
  const audioOnlyBtn = $('audioOnlyBtn');
  const lowQualityBtn = $('lowQualityBtn');
  const openDbSettingsBtn = $('openDbSettingsBtn');
  const dbSettingsModal = $('dbSettingsModal');
  const firebaseUrlInput = $('firebaseUrlInput');
  const saveDbSettingsBtn = $('saveDbSettingsBtn');

  const playerWrapper = document.querySelector('.player-wrapper');
  const audioOnlyOverlay = $('audioOnlyOverlay');
  const miniBarPip = $('miniBarPip');
  const miniBarList = $('miniBarList');
  const miniSeekRange = $('miniSeekRange');
  const miniPrevBtn = $('miniPrevBtn');
  const miniPlayBtn = $('miniPlayBtn');
  const miniNextBtn = $('miniNextBtn');
  const miniToggleListBtn = $('miniToggleListBtn');

  let isAudioOnly = false;
  let isLowQuality = false;
  let pipWindow = null;
  let pipExpanded = false;
  let miniExpanded = false;
  let isSeekingMini = false;
  let isSeekingPip = false;

  const nicknameInput = $('nicknameInput');
  const createRoomBtn = $('createRoomBtn');
  const joinCodeInput = $('joinCodeInput');
  const joinRoomBtn = $('joinRoomBtn');

  const playerPlaceholder = $('playerPlaceholder');
  const unmuteBanner = $('unmuteBanner');
  const syncStatusBadge = $('syncStatusBadge');
  const nowPlayingTitle = $('nowPlayingTitle');
  const nowPlayingMeta = $('nowPlayingMeta');
  const playPauseBtn = $('playPauseBtn');
  const prevTrackBtn = $('prevTrackBtn');
  const nextTrackBtn = $('nextTrackBtn');
  const resyncBtn = $('resyncBtn');

  const memberCount = $('memberCount');
  const membersList = $('membersList');
  const activityLog = $('activityLog');

  const playlistSelect = $('playlistSelect');
  const newPlaylistBtn = $('newPlaylistBtn');
  const savePlaylistBtn = $('savePlaylistBtn');
  const openSavedPlaylistsBtn = $('openSavedPlaylistsBtn');
  const savedCountBadge = $('savedCountBadge');
  const autoQueueBtn = $('autoQueueBtn');
  const autoQueueFilterSelect = $('autoQueueFilterSelect');
  const deletePlaylistBtn = $('deletePlaylistBtn');

  const videoUrlInput = $('videoUrlInput');
  const addVideoUrlBtn = $('addVideoUrlBtn');
  const ytSearchInput = $('ytSearchInput');
  const ytSearchBtn = $('ytSearchBtn');
  const searchResultsList = $('searchResultsList');

  const loadChartBtn = $('loadChartBtn');
  const chartList = $('chartList');

  const trackCountLabel = $('trackCountLabel');
  const trackList = $('trackList');

  const savedPlaylistsModal = $('savedPlaylistsModal');
  const savedPlaylistsContainer = $('savedPlaylistsContainer');
  const toastContainer = $('toastContainer');

  // 초기화
  function init() {
    loadSavedNickname();
    checkInviteUrl();
    bindEvents();
    setupSyncAndPlayer();
    refreshSavedCount();
  }

  function loadSavedNickname() {
    const saved = localStorage.getItem('yt_party_nickname');
    if (saved) nicknameInput.value = saved;
  }

  function getNickname() {
    const val = nicknameInput.value.trim();
    if (val) {
      localStorage.setItem('yt_party_nickname', val);
      return val;
    }
    return '익명 친구';
  }

  function checkInviteUrl() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      joinCodeInput.value = room.toUpperCase();
    }
  }

  function showToast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
  }

  async function refreshSavedCount() {
    const list = await window.SavedPlaylistsStore.listAll();
    savedCountBadge.textContent = list.length;
  }

  function bindEvents() {
    // 모달 닫기
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal($(btn.dataset.close)));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', () => bg.closest('.modal').classList.add('hidden'));
    });

    // 클라우드 저장소(Firebase) 설정 모달
    openDbSettingsBtn.addEventListener('click', () => {
      firebaseUrlInput.value = window.SavedPlaylistsStore.getFirebaseUrl();
      openModal(dbSettingsModal);
    });

    saveDbSettingsBtn.addEventListener('click', async () => {
      window.SavedPlaylistsStore.setFirebaseUrl(firebaseUrlInput.value);
      closeModal(dbSettingsModal);
      await refreshSavedCount();
      showToast('서버 저장 설정이 반영되었습니다.', 'success');
    });

    // 방 만들기 / 입장하기
    createRoomBtn.addEventListener('click', async () => {
      createRoomBtn.disabled = true;
      createRoomBtn.textContent = '방 생성 중...';
      try {
        const code = await window.SyncEngine.createRoom(getNickname());
        enterPartyView(code);
        showToast(`방(${code})이 생성되었습니다! 링크를 복사해 친구에게 보내세요.`, 'success');
      } catch (err) {
        showToast('방 생성 실패: ' + (err.message || err), 'error');
      } finally {
        createRoomBtn.disabled = false;
        createRoomBtn.textContent = '방 만들기';
      }
    });

    joinRoomBtn.addEventListener('click', async () => {
      const code = joinCodeInput.value.trim().toUpperCase();
      if (!code) {
        showToast('방 코드를 입력해주세요.', 'error');
        return;
      }
      joinRoomBtn.disabled = true;
      joinRoomBtn.textContent = '접속 중...';
      try {
        await window.SyncEngine.joinRoom(code, getNickname());
        enterPartyView(code);
        showToast(`방(${code})에 입장했습니다!`, 'success');
      } catch (err) {
        showToast(err.message || '방 입장에 실패했습니다.', 'error');
      } finally {
        joinRoomBtn.disabled = false;
        joinRoomBtn.textContent = '입장';
      }
    });

    joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinRoomBtn.click();
    });

    // 초대 링크 복사 & 방 나가기
    copyRoomLinkBtn.addEventListener('click', async () => {
      const code = window.SyncEngine.getRoomCode();
      const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('초대 링크가 클립보드에 복사되었습니다!', 'success');
      } catch {
        prompt('아래 링크를 복사해서 친구에게 보내세요:', url);
      }
    });

    leaveRoomBtn.addEventListener('click', () => {
      window.SyncEngine.cleanup();
      window.PlayerSync.applyRemotePlayback(null);
      partyView.classList.add('hidden');
      roomBadge.classList.add('hidden');
      openBarPipBtn.classList.add('hidden');
      audioOnlyBtn.classList.add('hidden');
      lowQualityBtn.classList.add('hidden');
      miniBarPip.classList.add('hidden');
      if (pipWindow && !pipWindow.closed) pipWindow.close();
      lobbyView.classList.remove('hidden');
      activityLog.innerHTML = '';
    });

    // 게임 절전 (음악만 듣기 / 저화질)
    lowQualityBtn.addEventListener('click', () => {
      isLowQuality = !isLowQuality;
      window.PlayerSync.setLowQualityMode(isLowQuality || isAudioOnly);
      lowQualityBtn.classList.toggle('active-toggle', isLowQuality);
      lowQualityBtn.textContent = isLowQuality ? '📉 144p ON' : '📉 저화질';
      applyPlayerQualityLayout();
      showToast(isLowQuality ? '플레이어 해상도를 144p 기준으로 낮췄습니다 (음질 유지).' : '화질을 자동으로 복구했습니다.');
    });

    audioOnlyBtn.addEventListener('click', () => {
      isAudioOnly = !isAudioOnly;
      playerWrapper.classList.toggle('audio-only-mode', isAudioOnly);
      audioOnlyOverlay.classList.toggle('hidden', !isAudioOnly);
      audioOnlyBtn.classList.toggle('active-toggle', isAudioOnly);
      audioOnlyBtn.textContent = isAudioOnly ? '🎧 음악만 ON' : '🎧 음악만';
      window.PlayerSync.setLowQualityMode(isAudioOnly || isLowQuality);
      applyPlayerQualityLayout();
      showToast(isAudioOnly ? '음악만 듣기 모드 활성화 (GPU/CPU 절약)' : '영상 화면을 다시 표시합니다.');
    });

    window.addEventListener('resize', applyPlayerQualityLayout);

    // 작은 바형 PiP 열기 (Chrome/Edge Document PiP 우선, 미지원 시 화면 내 미니바)
    openBarPipBtn.addEventListener('click', openBarPip);

    // 폴백 미니바 4버튼 + 재생위치 슬라이더 이벤트
    miniPrevBtn.addEventListener('click', () => window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' }));
    miniNextBtn.addEventListener('click', handleNextTrack);
    miniPlayBtn.addEventListener('click', toggleRoomPlayPause);
    miniSeekRange.addEventListener('pointerdown', () => { isSeekingMini = true; });
    miniSeekRange.addEventListener('change', () => {
      const dur = window.PlayerSync.getDuration();
      if (dur > 0) {
        const target = (Number(miniSeekRange.value) / 100) * dur;
        window.SyncEngine.dispatchAction({
          type: 'SEEK',
          currentTime: target,
          state: window.SyncEngine.getState().playback.state,
        });
      }
      isSeekingMini = false;
    });
    miniToggleListBtn.addEventListener('click', () => {
      miniExpanded = !miniExpanded;
      miniBarList.classList.toggle('hidden', !miniExpanded);
      miniToggleListBtn.textContent = miniExpanded ? '▼' : '▲';
      renderMiniBarState(window.SyncEngine.getState());
    });

    // 플레이어 컨트롤
    unmuteBanner.addEventListener('click', () => {
      window.PlayerSync.unmute();
    });

    playPauseBtn.addEventListener('click', toggleRoomPlayPause);

    prevTrackBtn.addEventListener('click', () => {
      window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' });
    });

    nextTrackBtn.addEventListener('click', handleNextTrack);

    resyncBtn.addEventListener('click', () => {
      const state = window.SyncEngine.getState();
      window.PlayerSync.applyRemotePlayback(state.playback);
      showToast('현재 방 재생 위치와 동기화했습니다.');
    });

    // 플레이리스트 관리
    playlistSelect.addEventListener('change', () => {
      window.SyncEngine.dispatchAction({
        type: 'SELECT_PLAYLIST',
        playlistId: playlistSelect.value,
      });
    });

    newPlaylistBtn.addEventListener('click', () => {
      const name = prompt('새 플레이리스트 이름을 입력하세요:', '새 플레이리스트');
      if (!name || !name.trim()) return;
      window.SyncEngine.dispatchAction({
        type: 'CREATE_PLAYLIST',
        name: name.trim(),
      });
    });

    deletePlaylistBtn.addEventListener('click', () => {
      const state = window.SyncEngine.getState();
      if (state.playlists.length <= 1) {
        showToast('최소 1개의 플레이리스트는 남아있어야 합니다.', 'error');
        return;
      }
      if (confirm('현재 선택한 플레이리스트를 삭제할까요?')) {
        window.SyncEngine.dispatchAction({
          type: 'DELETE_PLAYLIST',
          playlistId: state.activePlaylistId,
        });
      }
    });

    // 현재 플리 저장
    savePlaylistBtn.addEventListener('click', async () => {
      const state = window.SyncEngine.getState();
      const activePl = getActivePlaylist(state);
      if (!activePl || activePl.tracks.length === 0) {
        showToast('저장할 곡이 없습니다. 먼저 곡을 추가해주세요.', 'error');
        return;
      }
      const customName = prompt('저장할 플레이리스트 이름을 확인하세요:', activePl.name);
      if (!customName || !customName.trim()) return;

      savePlaylistBtn.disabled = true;
      try {
        await window.SavedPlaylistsStore.savePlaylist({
          name: customName.trim(),
          tracks: activePl.tracks,
        });
        await refreshSavedCount();
        const isCloud = Boolean(window.SavedPlaylistsStore.getFirebaseUrl());
        showToast(
          isCloud
            ? `"${customName.trim()}" 플리가 서버에 저장되었습니다!`
            : `"${customName.trim()}" 플리가 저장되었습니다! (저장된 플리에서 선택 가능)`,
          'success'
        );
      } catch (err) {
        showToast('저장 중 오류: ' + err.message, 'error');
      } finally {
        savePlaylistBtn.disabled = false;
      }
    });

    // 저장된 플리 목록 열기
    openSavedPlaylistsBtn.addEventListener('click', async () => {
      openModal(savedPlaylistsModal);
      await renderSavedPlaylistsModal();
    });

    // 마지막 곡 끝날 시 자동 추가 토글 & 필터
    autoQueueBtn.addEventListener('click', () => {
      window.SyncEngine.dispatchAction({ type: 'TOGGLE_AUTO_QUEUE' });
    });

    autoQueueFilterSelect.addEventListener('change', () => {
      window.SyncEngine.dispatchAction({
        type: 'SET_AUTO_QUEUE_FILTER',
        filter: autoQueueFilterSelect.value,
      });
    });

    // 추가 탭 전환 (링크 / 검색 / 노래 랭킹)
    document.querySelectorAll('.add-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.add-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        $('tabUrl').classList.toggle('hidden', target !== 'url');
        $('tabSearch').classList.toggle('hidden', target !== 'search');
        $('tabCharts').classList.toggle('hidden', target !== 'charts');
      });
    });

    // URL로 곡/재생목록 추가
    addVideoUrlBtn.addEventListener('click', handleAddByUrl);
    videoUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleAddByUrl();
    });

    // 로그인 없는 유튜브 검색
    ytSearchBtn.addEventListener('click', handleSearch);
    ytSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleSearch();
    });

    // 노래 랭킹 차트 불러오기
    loadChartBtn.addEventListener('click', handleLoadChart);
  }

  async function renderSavedPlaylistsModal() {
    savedPlaylistsContainer.innerHTML = '<p class="muted">불러오는 중...</p>';
    const list = await window.SavedPlaylistsStore.listAll();
    savedCountBadge.textContent = list.length;

    if (list.length === 0) {
      savedPlaylistsContainer.innerHTML =
        '<p class="muted">저장된 플레이리스트가 없습니다. 상단의 "💾 플리 저장" 버튼을 눌러 저장해 보세요!</p>';
      return;
    }

    savedPlaylistsContainer.innerHTML = '';
    list.forEach((pl) => {
      const thumb = pl.tracks?.[0]?.thumbnail || '';
      const dateStr = pl.savedAt ? new Date(pl.savedAt).toLocaleDateString('ko-KR') : '';
      const card = document.createElement('div');
      card.className = 'yt-pl-card';
      card.innerHTML = `
        <img src="${thumb}" alt="" />
        <div class="info">
          <div class="title">${escapeHtml(pl.name)}</div>
          <div class="count">${pl.tracks?.length || 0}곡 ${dateStr ? `· ${dateStr}` : ''}</div>
        </div>
        <div class="yt-pl-actions">
          <button class="btn btn-primary btn-sm load-btn">듣기</button>
          <button class="btn btn-ghost btn-sm danger del-btn">삭제</button>
        </div>
      `;

      card.querySelector('.load-btn').addEventListener('click', () => {
        window.SyncEngine.dispatchAction({
          type: 'IMPORT_PLAYLIST',
          name: pl.name,
          tracks: pl.tracks || [],
        });
        closeModal(savedPlaylistsModal);
        showToast(`"${pl.name}" (${pl.tracks?.length || 0}곡)을 방에 불러왔습니다!`, 'success');
      });

      card.querySelector('.del-btn').addEventListener('click', async () => {
        if (!confirm(`"${pl.name}" 저장된 플리를 삭제할까요?`)) return;
        await window.SavedPlaylistsStore.removePlaylist(pl.savedId);
        await renderSavedPlaylistsModal();
        showToast('저장된 플리가 삭제되었습니다.');
      });

      savedPlaylistsContainer.appendChild(card);
    });
  }

  async function handleAddByUrl() {
    const raw = videoUrlInput.value.trim();
    if (!raw) return;

    const parsed = window.YouTubeAPI.parseYouTubeUrl(raw);
    if (!parsed) {
      showToast('올바른 유튜브 영상 또는 재생목록 링크를 입력해주세요.', 'error');
      return;
    }

    const state = window.SyncEngine.getState();
    addVideoUrlBtn.disabled = true;
    addVideoUrlBtn.textContent = '로딩';

    try {
      if (parsed.type === 'playlist') {
        showToast('유튜브 재생목록에서 곡 정보를 가져오는 중입니다...');
        const tracks = await window.YouTubeAPI.fetchPlaylistTracks(parsed.listId);
        window.SyncEngine.dispatchAction({
          type: 'ADD_TRACKS',
          playlistId: state.activePlaylistId,
          tracks,
        });
        showToast(`재생목록에서 ${tracks.length}곡을 추가했습니다!`, 'success');
      } else {
        const meta = await window.YouTubeAPI.fetchVideoMetadata(parsed.videoId);
        window.SyncEngine.dispatchAction({
          type: 'ADD_TRACKS',
          playlistId: state.activePlaylistId,
          tracks: [meta],
        });
      }
      videoUrlInput.value = '';
    } catch (err) {
      showToast(err.message || '영상을 추가하지 못했습니다.', 'error');
    } finally {
      addVideoUrlBtn.disabled = false;
      addVideoUrlBtn.textContent = '추가';
    }
  }

  async function handleSearch() {
    const q = ytSearchInput.value.trim();
    if (!q) return;

    // 혹시 검색창에 유튜브 URL을 바로 붙여넣은 경우 처리
    const parsed = window.YouTubeAPI.parseYouTubeUrl(q);
    if (parsed) {
      videoUrlInput.value = q;
      ytSearchInput.value = '';
      await handleAddByUrl();
      return;
    }

    ytSearchBtn.disabled = true;
    ytSearchBtn.textContent = '검색 중';
    searchResultsList.innerHTML = '';
    searchResultsList.classList.remove('hidden');

    try {
      const results = await window.YouTubeAPI.searchVideos(q);
      if (results.length === 0) {
        searchResultsList.innerHTML = '<li class="muted">검색 결과가 없습니다.</li>';
        return;
      }

      results.forEach((item) => {
        const li = document.createElement('li');
        li.className = 'search-result-item';
        li.innerHTML = `
          <img src="${item.thumbnail}" alt="" />
          <div class="search-result-info">
            <div class="title">${escapeHtml(item.title)}</div>
            <div class="channel">${escapeHtml(item.channelTitle)}</div>
          </div>
          <button class="btn btn-xs btn-primary">추가</button>
        `;
        li.addEventListener('click', () => {
          const state = window.SyncEngine.getState();
          window.SyncEngine.dispatchAction({
            type: 'ADD_TRACKS',
            playlistId: state.activePlaylistId,
            tracks: [item],
          });
          showToast(`"${item.title}" 추가됨`, 'success');
        });
        searchResultsList.appendChild(li);
      });
    } catch {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      searchResultsList.innerHTML = `
        <li class="muted" style="padding:8px;">
          공개 검색 서버 응답이 지연되고 있습니다.
          <a href="${ytUrl}" target="_blank" rel="noopener" style="color:#93c5fd;margin-left:4px;">유튜브에서 직접 검색 ↗</a>
        </li>
      `;
    } finally {
      ytSearchBtn.disabled = false;
      ytSearchBtn.textContent = '검색';
    }
  }

  async function handleLoadChart() {
    loadChartBtn.disabled = true;
    loadChartBtn.textContent = '불러오는 중...';
    chartList.classList.remove('hidden');
    chartList.innerHTML = '<li class="muted" style="padding:8px;">실시간 한국 인기 랭킹을 불러오는 중...</li>';

    try {
      const songs = await window.YouTubeAPI.fetchTopChart();
      chartList.innerHTML = '';
      songs.forEach((song) => {
        const li = document.createElement('li');
        li.className = 'chart-item';
        li.innerHTML = `
          <span class="chart-rank">${song.rank}</span>
          <img src="${song.thumbnail}" alt="" />
          <div class="chart-info">
            <div class="title">${escapeHtml(song.title)}</div>
            <div class="artist">${escapeHtml(song.artist)}</div>
          </div>
          <button class="btn btn-xs btn-primary">+ 추가</button>
        `;

        const addBtn = li.querySelector('button');
        addBtn.addEventListener('click', async () => {
          const query = `${song.artist} ${song.title}`;
          addBtn.disabled = true;
          addBtn.textContent = '찾는 중';
          try {
            const results = await window.YouTubeAPI.searchVideos(query);
            if (results.length > 0) {
              const state = window.SyncEngine.getState();
              window.SyncEngine.dispatchAction({
                type: 'ADD_TRACKS',
                playlistId: state.activePlaylistId,
                tracks: [results[0]],
              });
              showToast(`"${results[0].title}" 추가됨`, 'success');
            } else {
              window.open(
                `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
                '_blank'
              );
            }
          } catch {
            showToast('자동 검색 서버가 혼잡하여 유튜브 검색창을 엽니다.');
            window.open(
              `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
              '_blank'
            );
          } finally {
            addBtn.disabled = false;
            addBtn.textContent = '+ 추가';
          }
        });

        chartList.appendChild(li);
      });
    } catch (err) {
      chartList.innerHTML = `<li class="muted" style="padding:8px;">차트 로딩 실패: ${escapeHtml(err.message)}</li>`;
    } finally {
      loadChartBtn.disabled = false;
      loadChartBtn.textContent = '🔥 실시간 인기 노래 랭킹 불러오기';
    }
  }

  function setupSyncAndPlayer() {
    window.SyncEngine.initCallbacks({
      onConnectionChange: (status, code) => {
        roomCodeDisplay.textContent = `방 코드: ${code}`;
        connectionDot.className = 'status-dot ' + (status === 'connected' ? 'connected' : 'error');
      },
      onStateChange: (state) => {
        renderRoomState(state);
        window.PlayerSync.applyRemotePlayback(state.playback);
      },
      onLog: (text) => {
        appendLog(text);
      },
      onError: (msg) => {
        showToast(msg, 'error');
      },
    });

    window.PlayerSync.init({
      onLocalPlayPause: (playState, currentTime) => {
        window.SyncEngine.dispatchAction({
          type: 'SET_PLAYBACK',
          state: playState,
          currentTime,
        });
      },
      onTrackEnded: async () => {
        const state = window.SyncEngine.getState();
        const pl = state.playlists.find((p) => p.id === state.playback.playlistId);
        const isLastTrack = pl && state.playback.trackIndex >= pl.tracks.length - 1;

        if (isLastTrack && state.autoQueue) {
          const added = await triggerAutoAddNextTrack();
          if (added) return;
        }

        if (window.SyncEngine.getIsHost()) {
          window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' });
        }
      },
      onAutoplayMuted: () => {
        unmuteBanner.classList.remove('hidden');
      },
      onUnmuted: () => {
        unmuteBanner.classList.add('hidden');
      },
    });
  }

  function applyPlayerQualityLayout() {
    const ytEl = $('ytPlayer');
    if (!ytEl) return;
    if (isAudioOnly) {
      playerWrapper.classList.remove('low-quality-mode');
      ytEl.style.transform = '';
      return;
    }
    playerWrapper.classList.toggle('low-quality-mode', isLowQuality);
    if (isLowQuality) {
      const scale = Math.max(1, playerWrapper.clientWidth / 256);
      ytEl.style.transform = `scale(${scale})`;
    } else {
      ytEl.style.transform = '';
    }
  }

  function enterPartyView(code) {
    lobbyView.classList.add('hidden');
    partyView.classList.remove('hidden');
    roomBadge.classList.remove('hidden');
    openBarPipBtn.classList.remove('hidden');
    audioOnlyBtn.classList.remove('hidden');
    lowQualityBtn.classList.remove('hidden');
    roomCodeDisplay.textContent = `방 코드: ${code}`;
  }

  function toggleRoomPlayPause() {
    const state = window.SyncEngine.getState();
    if (!state.playback.videoId) {
      const activePl = getActivePlaylist(state);
      if (activePl && activePl.tracks.length > 0) {
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: 0,
        });
      } else {
        showToast('플레이리스트에 먼저 곡을 추가해주세요.');
      }
      return;
    }

    const nextPlayState = state.playback.state === 'playing' ? 'paused' : 'playing';
    window.SyncEngine.dispatchAction({
      type: 'SET_PLAYBACK',
      state: nextPlayState,
      currentTime: window.PlayerSync.getCurrentTime(),
    });
  }

  function getThreeVisibleTracks(state) {
    const activePl = getActivePlaylist(state);
    const tracks = activePl?.tracks || [];
    if (tracks.length === 0) return { activePl, items: [] };

    const curIdx = state.playback.playlistId === activePl.id ? state.playback.trackIndex : 0;
    let start = Math.max(0, curIdx - 1);
    if (start + 3 > tracks.length) {
      start = Math.max(0, tracks.length - 3);
    }
    const items = tracks.slice(start, start + 3).map((t, offset) => ({
      track: t,
      index: start + offset,
      isActive: state.playback.playlistId === activePl.id && state.playback.trackIndex === start + offset,
    }));
    return { activePl, items };
  }

  function renderMiniBarState(state) {
    miniPlayBtn.textContent = state.playback.state === 'playing' ? '⏸' : '▶';
    if (!miniExpanded) return;

    const { activePl, items } = getThreeVisibleTracks(state);
    miniBarList.innerHTML = '';
    if (items.length === 0) {
      miniBarList.innerHTML = '<li class="mini-bar-item">곡이 없습니다</li>';
      return;
    }
    items.forEach(({ track, index, isActive }) => {
      const li = document.createElement('li');
      li.className = `mini-bar-item ${isActive ? 'active' : ''}`;
      li.textContent = `${isActive ? '▶ ' : ''}${track.title}`;
      li.addEventListener('click', () => {
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: index,
        });
      });
      miniBarList.appendChild(li);
    });
  }

  const AUTO_FILTER_QUERIES = {
    kr_kpop: ['최신 케이팝 인기곡', '아이돌 히트곡 모음', 'K-Pop 인기'],
    kr_ballad: ['한국 감성 발라드 인기곡', '최신 발라드 노래', '이별 발라드 명곡'],
    kr_hiphop: ['한국 힙합 인기곡', '국힙 명곡', '랩 비트 인기'],
    kr_rnb: ['한국 인디 R&B 추천', '감성 알앤비 노래', '국내 인디 음악'],
    kr_ost: ['한국 드라마 OST 명곡', '인기 OST 노래'],
    us_pop: ['Billboard Pop Hits', 'Trending Pop Songs'],
    jp_jpop: ['J-Pop 인기곡', '일본 애니메이션 OST 명곡'],
    bgm_game: ['게임할 때 듣기 좋은 신나는 노래', '노동요 플레이리스트 곡'],
  };

  async function triggerAutoAddNextTrack() {
    const state = window.SyncEngine.getState();
    const pl =
      state.playlists.find((p) => p.id === state.playback.playlistId) || getActivePlaylist(state);
    if (!pl) return false;

    const currentTrack = pl.tracks[state.playback.trackIndex];
    const forTrackKey = `${pl.id}:${state.playback.trackIndex}:${currentTrack?.videoId || ''}`;
    const existingIds = new Set(pl.tracks.map((t) => t.videoId));

    const filter = state.autoQueueFilter || 'related';
    let seedQuery = '';
    if (filter !== 'related' && AUTO_FILTER_QUERIES[filter]) {
      const pool = AUTO_FILTER_QUERIES[filter];
      seedQuery = pool[Math.floor(Math.random() * pool.length)];
    } else {
      seedQuery = currentTrack?.channelTitle
        ? `${currentTrack.channelTitle} 노래`
        : `${currentTrack?.title || '인기 가요'} 추천`;
    }

    try {
      const candidates = await window.YouTubeAPI.searchVideos(seedQuery);
      const unplayed = candidates.filter((c) => !existingIds.has(c.videoId));
      const pickPool = unplayed.length > 0 ? unplayed : candidates;
      const nextTrack = pickPool[Math.floor(Math.random() * Math.min(pickPool.length, 4))];
      if (nextTrack) {
        window.SyncEngine.dispatchAction({
          type: 'ADD_AND_PLAY',
          playlistId: pl.id,
          track: nextTrack,
          forTrackKey,
        });
        return true;
      }
    } catch {
      // 검색 실패 시 false 반환
    }
    return false;
  }

  async function handleNextTrack() {
    const state = window.SyncEngine.getState();
    const pl =
      state.playlists.find((p) => p.id === state.playback.playlistId) || getActivePlaylist(state);
    const isLastTrack = pl && pl.tracks.length > 0 && state.playback.trackIndex >= pl.tracks.length - 1;

    if (isLastTrack) {
      showToast('마지막 곡이라 다음 추천 곡을 자동 추가하는 중...');
      const added = await triggerAutoAddNextTrack();
      if (added) return;
    }
    window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' });
  }

  async function openBarPip() {
    if (!('documentPictureInPicture' in window)) {
      miniBarPip.classList.toggle('hidden');
      renderMiniBarState(window.SyncEngine.getState());
      showToast('이 브라우저는 외부 PiP 창을 지원하지 않아 화면 내 미니바로 열었습니다.');
      return;
    }

    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      return;
    }

    pipExpanded = false;
    pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 210,
      height: 58,
    });

    const doc = pipWindow.document;
    doc.body.style.cssText =
      'margin:0;padding:4px 6px;background:#12141c;color:#f1f3f8;font-family:sans-serif;display:flex;flex-direction:column;justify-content:flex-end;height:100vh;box-sizing:border-box;gap:4px;overflow:hidden;';

    const style = doc.createElement('style');
    style.textContent = `
      .list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:3px; }
      .list.hidden { display:none; }
      .item { background:#222632; padding:4px 7px; border-radius:5px; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; }
      .item:hover { background:#2c3242; }
      .item.active { background:rgba(255,59,92,0.28); color:#ff9eb0; font-weight:700; }
      .seek { width:100%; height:4px; accent-color:#ff3b5c; cursor:pointer; margin:0; }
      .bar { display:grid; grid-template-columns:repeat(4,1fr); gap:4px; }
      button { background:#222632; color:#fff; border:1px solid #2e3444; border-radius:999px; height:24px; font-size:11px; cursor:pointer; padding:0; }
      button:hover { background:#2f3546; }
    `;
    doc.head.appendChild(style);

    const listEl = doc.createElement('ul');
    listEl.id = 'pipList';
    listEl.className = 'list hidden';

    const seekEl = doc.createElement('input');
    seekEl.id = 'pSeek';
    seekEl.type = 'range';
    seekEl.min = '0';
    seekEl.max = '100';
    seekEl.value = '0';
    seekEl.className = 'seek';
    seekEl.title = '재생 위치 조절';

    const barEl = doc.createElement('div');
    barEl.className = 'bar';
    barEl.innerHTML = `
      <button id="pPrev" title="되돌리기">⏮</button>
      <button id="pPlay" title="정지/재생">▶</button>
      <button id="pNext" title="다음곡">⏭</button>
      <button id="pToggle" title="목록 펼치기">▲</button>
    `;

    doc.body.appendChild(listEl);
    doc.body.appendChild(seekEl);
    doc.body.appendChild(barEl);

    doc.getElementById('pPrev').addEventListener('click', () =>
      window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' })
    );
    doc.getElementById('pPlay').addEventListener('click', toggleRoomPlayPause);
    doc.getElementById('pNext').addEventListener('click', handleNextTrack);

    seekEl.addEventListener('pointerdown', () => { isSeekingPip = true; });
    seekEl.addEventListener('change', () => {
      const dur = window.PlayerSync.getDuration();
      if (dur > 0) {
        const target = (Number(seekEl.value) / 100) * dur;
        window.SyncEngine.dispatchAction({
          type: 'SEEK',
          currentTime: target,
          state: window.SyncEngine.getState().playback.state,
        });
      }
      isSeekingPip = false;
    });

    doc.getElementById('pToggle').addEventListener('click', () => {
      pipExpanded = !pipExpanded;
      listEl.classList.toggle('hidden', !pipExpanded);
      doc.getElementById('pToggle').textContent = pipExpanded ? '▼' : '▲';
      try {
        pipWindow.resizeTo(210, pipExpanded ? 150 : 58);
      } catch {}
      renderPipWindowState(window.SyncEngine.getState());
    });

    pipWindow.addEventListener('pagehide', () => {
      pipWindow = null;
    });

    renderPipWindowState(window.SyncEngine.getState());
  }

  function renderPipWindowState(state) {
    if (!pipWindow || pipWindow.closed) return;
    const doc = pipWindow.document;
    const playBtn = doc.getElementById('pPlay');
    const listEl = doc.getElementById('pipList');
    if (playBtn) {
      playBtn.textContent = state.playback.state === 'playing' ? '⏸' : '▶';
    }
    if (!listEl || !pipExpanded) return;

    const { activePl, items } = getThreeVisibleTracks(state);
    listEl.innerHTML = '';
    if (items.length === 0) {
      listEl.innerHTML = '<li class="item">곡이 없습니다</li>';
      return;
    }
    items.forEach(({ track, index, isActive }) => {
      const li = doc.createElement('li');
      li.className = `item ${isActive ? 'active' : ''}`;
      li.textContent = `${isActive ? '▶ ' : ''}${track.title}`;
      li.addEventListener('click', () => {
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: index,
        });
      });
      listEl.appendChild(li);
    });
  }

  function getActivePlaylist(state) {
    return (
      state.playlists.find((p) => p.id === state.activePlaylistId) || state.playlists[0] || null
    );
  }

  function renderRoomState(state) {
    // 0. 자동 추가 토글 & 필터 상태
    autoQueueBtn.textContent = `✨ 자동 추가: ${state.autoQueue ? 'ON' : 'OFF'}`;
    autoQueueBtn.classList.toggle('active-toggle', Boolean(state.autoQueue));
    if (state.autoQueueFilter) {
      autoQueueFilterSelect.value = state.autoQueueFilter;
    }

    // 1. 플레이리스트 드롭다운
    playlistSelect.innerHTML = '';
    state.playlists.forEach((pl) => {
      const opt = document.createElement('option');
      opt.value = pl.id;
      opt.textContent = `${pl.name} (${pl.tracks.length}곡)`;
      if (pl.id === state.activePlaylistId) opt.selected = true;
      playlistSelect.appendChild(opt);
    });

    // 2. 트랙 목록
    const activePl = getActivePlaylist(state);
    const tracks = activePl?.tracks || [];
    trackCountLabel.textContent = `${tracks.length}곡`;
    trackList.innerHTML = '';

    tracks.forEach((track, idx) => {
      const isPlayingThis =
        state.playback.playlistId === activePl.id &&
        state.playback.trackIndex === idx &&
        state.playback.videoId === track.videoId;

      const li = document.createElement('li');
      li.className = `track-item ${isPlayingThis ? 'active' : ''}`;
      li.innerHTML = `
        <img class="track-thumb" src="${track.thumbnail}" alt="" />
        <div class="track-info">
          <div class="track-title">${isPlayingThis ? '▶ ' : ''}${escapeHtml(track.title)}</div>
          <div class="track-added-by">추가: ${escapeHtml(track.addedBy || '친구')}</div>
        </div>
        <div class="track-actions">
          <button class="btn-icon-sm danger" title="삭제">✕</button>
        </div>
      `;

      li.addEventListener('click', (e) => {
        if (e.target.closest('.track-actions')) return;
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: idx,
        });
      });

      li.querySelector('.track-actions button').addEventListener('click', (e) => {
        e.stopPropagation();
        window.SyncEngine.dispatchAction({
          type: 'REMOVE_TRACK',
          playlistId: activePl.id,
          index: idx,
        });
      });

      trackList.appendChild(li);
    });

    // 3. 현재 재생 바 & 플레이스홀더
    const pb = state.playback;
    if (pb.videoId) {
      playerPlaceholder.classList.add('hidden');
      const playingPl = state.playlists.find((p) => p.id === pb.playlistId);
      const currentTrack = playingPl?.tracks[pb.trackIndex];
      nowPlayingTitle.textContent = currentTrack ? currentTrack.title : `YouTube (${pb.videoId})`;
      nowPlayingMeta.textContent = `${pb.triggeredBy || '누군가'}님이 ${
        pb.state === 'playing' ? '재생 중' : '일시정지함'
      }`;
      syncStatusBadge.textContent = pb.state === 'playing' ? 'LIVE 동기화 중' : '일시정지';
      syncStatusBadge.className = `badge-live ${pb.state}`;
      playPauseBtn.textContent = pb.state === 'playing' ? '⏸ 일시정지' : '▶ 재생';
    } else {
      playerPlaceholder.classList.remove('hidden');
      nowPlayingTitle.textContent = '재생 중인 영상이 없습니다';
      nowPlayingMeta.textContent = '플레이리스트에서 곡을 선택해 주세요';
      syncStatusBadge.textContent = '대기 중';
      syncStatusBadge.className = 'badge-live';
      playPauseBtn.textContent = '▶ 재생';
    }

    // 4. 멤버 목록
    memberCount.textContent = state.members.length;
    membersList.innerHTML = '';
    state.members.forEach((m) => {
      const li = document.createElement('li');
      li.className = 'member-item';
      li.innerHTML = `
        <span>${escapeHtml(m.name)}</span>
        ${m.isHost ? '<span class="host-tag">방장</span>' : ''}
      `;
      membersList.appendChild(li);
    });

    renderMiniBarState(state);
    renderPipWindowState(state);
  }

  function appendLog(text) {
    const li = document.createElement('li');
    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 5);
    li.innerHTML = `<span class="time">[${timeStr}]</span>${escapeHtml(text)}`;
    activityLog.prepend(li);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // PiP / 미니바 재생 위치 슬라이더 1초마다 동기화
  setInterval(() => {
    const dur = window.PlayerSync.getDuration();
    const cur = window.PlayerSync.getCurrentTime();
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

    if (!isSeekingMini && !miniBarPip.classList.contains('hidden')) {
      miniSeekRange.value = String(pct);
    }
    if (!isSeekingPip && pipWindow && !pipWindow.closed) {
      const pSeek = pipWindow.document.getElementById('pSeek');
      if (pSeek) pSeek.value = String(pct);
    }
  }, 1000);

  init();
})();
