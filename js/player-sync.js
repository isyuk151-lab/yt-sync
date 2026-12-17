// YouTube IFrame Player API 동기화 컨트롤러
window.PlayerSync = (() => {
  let player = null;
  let isReady = false;
  let pendingPlayback = null;
  let currentVideoId = null;

  // 원격 동기화 적용 중 로컬 onStateChange 에코 방지용 가드
  let suppressLocalEventsUntil = 0;
  let autoplayCheckTimer = null;
  let hasEverPlayedUnmuted = false;
  let userExplicitlyMuted = false;

  const callbacks = {
    onLocalPlayPause: () => {},
    onLocalSeek: () => {},
    onTrackEnded: () => {},
    onAutoplayMuted: () => {},
    onUnmuted: () => {},
  };

  function init(cbs) {
    Object.assign(callbacks, cbs);
    loadYouTubeIframeAPI();
  }

  function loadYouTubeIframeAPI() {
    if (window.YT && window.YT.Player) {
      createPlayer();
      return;
    }

    window.onYouTubeIframeAPIReady = () => {
      createPlayer();
    };

    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  }

  function createPlayer() {
    if (player) return;

    if (window.location.protocol === 'file:') {
      alert('로컬 파일(file://)로 직접 열면 유튜브 오류 153이 발생합니다.\nGitHub Pages(https://...) 주소나 VS Code Live Server(http://localhost:...)로 열어주세요!');
    }

    const container = document.getElementById('ytPlayer');
    const originParam =
      window.location.origin && window.location.origin.startsWith('http')
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';

    // iframe을 referrerpolicy와 함께 미리 생성한 뒤 YT.Player 연결 (오류 153 방지)
    if (container && container.tagName !== 'IFRAME') {
      const iframe = document.createElement('iframe');
      iframe.id = 'ytPlayer';
      iframe.width = '100%';
      iframe.height = '100%';
      iframe.frameBorder = '0';
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.src = `https://www.youtube.com/embed/?enablejsapi=1&autoplay=1&playsinline=1&rel=0&modestbranding=1${originParam}`;
      container.replaceWith(iframe);
    }

    player = new window.YT.Player('ytPlayer', {
      events: {
        onReady: () => {
          isReady = true;
          if (pendingPlayback) {
            applyRemotePlayback(pendingPlayback);
            pendingPlayback = null;
          }
        },
        onStateChange: handlePlayerStateChange,
      },
    });
  }

  function suppressEvents(ms = 1200) {
    suppressLocalEventsUntil = Date.now() + ms;
  }

  function handlePlayerStateChange(event) {
    const YTState = window.YT.PlayerState;

    if (event.data === YTState.ENDED) {
      callbacks.onTrackEnded();
      return;
    }

    if (event.data === YTState.PLAYING) {
      if (player && !player.isMuted?.()) {
        hasEverPlayedUnmuted = true;
      }
      if (Date.now() < suppressLocalEventsUntil) return;
      const time = player.getCurrentTime ? player.getCurrentTime() : 0;
      callbacks.onLocalPlayPause('playing', time);
      return;
    }

    if (Date.now() < suppressLocalEventsUntil) {
      return;
    }

    if (event.data === YTState.PAUSED) {
      const time = player.getCurrentTime ? player.getCurrentTime() : 0;
      callbacks.onLocalPlayPause('paused', time);
    }
  }

  function applyRemotePlayback(playback, reason = 'SYNC') {
    if (!playback || !playback.videoId) {
      currentVideoId = null;
      if (isReady && player?.stopVideo) {
        suppressEvents(800);
        player.stopVideo();
      }
      return;
    }

    if (!isReady || !player) {
      pendingPlayback = playback;
      return;
    }

    const targetTime = window.SyncEngine.getEstimatedCurrentTime(playback);
    const isNewVideo = currentVideoId !== playback.videoId;
    currentVideoId = playback.videoId;

    suppressEvents(1500);
    clearTimeout(autoplayCheckTimer);

    if (isNewVideo) {
      if (playback.state === 'playing') {
        player.loadVideoById({ videoId: playback.videoId, startSeconds: targetTime });
        scheduleAutoplayCheck();
      } else {
        player.cueVideoById({ videoId: playback.videoId, startSeconds: targetTime });
      }
      return;
    }

    // 같은 영상일 때는 시간 오차가 임계값(SEEK 시 0.5초, 일반 동기화 1.8초) 이상일 때만 seek
    const currentPos = player.getCurrentTime ? player.getCurrentTime() : 0;
    const threshold = reason === 'SEEK' ? 0.5 : 1.8;
    if (Math.abs(currentPos - targetTime) > threshold) {
      player.seekTo(targetTime, true);
    }

    const playerState = player.getPlayerState ? player.getPlayerState() : -1;
    const YTState = window.YT.PlayerState;

    if (playback.state === 'playing' && playerState !== YTState.PLAYING) {
      player.playVideo();
      scheduleAutoplayCheck();
    } else if (playback.state === 'paused' && playerState === YTState.PLAYING) {
      player.pauseVideo();
    }
  }

  function scheduleAutoplayCheck() {
    clearTimeout(autoplayCheckTimer);
    autoplayCheckTimer = setTimeout(() => {
      if (!player || !player.getPlayerState) return;
      const state = player.getPlayerState();
      const YTState = window.YT.PlayerState;

      // 이미 한 번이라도 소리 켜진 채 재생된 적 있으면 절대 강제 음소거하지 않음
      if (hasEverPlayedUnmuted) {
        if (state === YTState.CUED || state === YTState.UNSTARTED) {
          suppressEvents(800);
          player.playVideo();
        }
        return;
      }

      // 첫 재생 시 브라우저 자동재생 정책으로 막혔을 때만 음소거 후 재생 시도
      if (state === YTState.UNSTARTED || state === YTState.PAUSED || state === YTState.CUED) {
        if (!player.isMuted()) {
          suppressEvents(1000);
          player.mute();
          player.playVideo();
          callbacks.onAutoplayMuted();
        }
      }
    }, 2500);
  }

  function unmute() {
    if (player && player.unMute) {
      userExplicitlyMuted = false;
      hasEverPlayedUnmuted = true;
      player.unMute();
      player.setVolume(100);
      callbacks.onUnmuted();
    }
  }

  function getCurrentTime() {
    return isReady && player?.getCurrentTime ? player.getCurrentTime() : 0;
  }

  function getDuration() {
    return isReady && player?.getDuration ? player.getDuration() : 0;
  }

  function setVolume(vol) {
    if (!isReady || !player) return;
    const v = Math.max(0, Math.min(100, Number(vol)));
    if (v === 0) {
      userExplicitlyMuted = true;
      player.mute?.();
    } else {
      userExplicitlyMuted = false;
      hasEverPlayedUnmuted = true;
      if (player.isMuted?.()) {
        player.unMute?.();
        callbacks.onUnmuted();
      }
      player.setVolume?.(v);
    }
  }

  function getVolume() {
    if (!isReady || !player) return 100;
    if (player.isMuted?.()) return 0;
    return typeof player.getVolume === 'function' ? player.getVolume() : 100;
  }

  function toggleMute() {
    if (!isReady || !player) return false;
    if (player.isMuted?.()) {
      userExplicitlyMuted = false;
      hasEverPlayedUnmuted = true;
      player.unMute?.();
      callbacks.onUnmuted();
      return false;
    } else {
      userExplicitlyMuted = true;
      player.mute?.();
      return true;
    }
  }

  return {
    init,
    applyRemotePlayback,
    unmute,
    getCurrentTime,
    getDuration,
    setVolume,
    getVolume,
    toggleMute,
  };
})();
