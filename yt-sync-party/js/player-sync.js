// YouTube IFrame Player API 동기화 컨트롤러
window.PlayerSync = (() => {
  let player = null;
  let isReady = false;
  let pendingPlayback = null;
  let currentVideoId = null;

  // 원격 동기화 적용 중 로컬 onStateChange 에코 방지용 가드
  let suppressLocalEventsUntil = 0;
  let autoplayCheckTimer = null;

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
    player = new window.YT.Player('ytPlayer', {
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 1,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        enablejsapi: 1,
      },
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

    if (Date.now() < suppressLocalEventsUntil) {
      return;
    }

    if (event.data === YTState.PLAYING) {
      const time = player.getCurrentTime ? player.getCurrentTime() : 0;
      callbacks.onLocalPlayPause('playing', time);
    } else if (event.data === YTState.PAUSED) {
      const time = player.getCurrentTime ? player.getCurrentTime() : 0;
      callbacks.onLocalPlayPause('paused', time);
    }
  }

  function applyRemotePlayback(playback) {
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

    // 같은 영상일 때는 시간 오차가 1.8초 이상일 때만 seek
    const currentPos = player.getCurrentTime ? player.getCurrentTime() : 0;
    if (Math.abs(currentPos - targetTime) > 1.8) {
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
      // 브라우저 자동재생 정책으로 정지/미시작 상태이면 음소거 후 재생 시도
      if (state === YTState.UNSTARTED || state === YTState.PAUSED || state === YTState.CUED) {
        if (!player.isMuted()) {
          suppressEvents(1000);
          player.mute();
          player.playVideo();
          callbacks.onAutoplayMuted();
        }
      }
    }, 1300);
  }

  function unmute() {
    if (player && player.unMute) {
      player.unMute();
      player.setVolume(100);
      callbacks.onUnmuted();
    }
  }

  function getCurrentTime() {
    return isReady && player?.getCurrentTime ? player.getCurrentTime() : 0;
  }

  return {
    init,
    applyRemotePlayback,
    unmute,
    getCurrentTime,
  };
})();
