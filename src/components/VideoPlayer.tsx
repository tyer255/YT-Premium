import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Captions, Check, ExternalLink, Maximize, Minimize, Pause, Play, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import {
  computeVirtualStreamSeek,
  deriveAvailableQualities,
  formatDuration,
  getHighestQualityCode,
  getQualityOptionByCode,
  getQualityOptionsForCodes,
  isPlayerBufferingState,
  isPlayerInitialLoadingState,
  isRealYouTubeId,
  normalizeQualityCode,
  resolvePlayableStreamId,
  shouldAdvancePlaybackTimer,
  transitionPlayerState,
  type PlayerLifecycleState,
} from '../utils/youtubeLogic';
import type { Video } from '../types/youtube';

interface VideoPlayerProps {
  video: Video;
  candidateVideos?: Video[];
  currentTime: number;
  onTimeUpdate: (sec: number) => void;
  isPlaying: boolean;
  onPlayingChange: (playing: boolean) => void;
  isMinimized?: boolean;
  onExpandFromMini?: () => void;
  onEnded: () => void;
}

export function VideoPlayer({
  video,
  candidateVideos = [],
  currentTime,
  onTimeUpdate,
  isPlaying,
  onPlayingChange,
  isMinimized = false,
  onExpandFromMini,
  onEnded,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  // Track failed stream IDs for automatic member/restricted video fallback recovery
  const [failedStreamIds, setFailedStreamIds] = useState<Set<string>>(() => new Set());
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [autoMutedForPlayback, setAutoMutedForPlayback] = useState(false);
  const [canvasFallbackActive, setCanvasFallbackActive] = useState(false);
  const [iframePlayingConfirmed, setIframePlayingConfirmed] = useState(false);

  // Detect synchronous video switch on the very first render pass before effects fire
  const renderedVideoIdRef = useRef<string>(video.id);
  const isSwitchingRender = renderedVideoIdRef.current !== video.id;
  const effectiveIframePlayingConfirmed = isSwitchingRender ? false : iframePlayingConfirmed;
  const iframePlayingConfirmedRef = useRef(effectiveIframePlayingConfirmed);

  // Lock the resolved stream ID per video.id session so background metadata/related-video fetches never swap the iframe mid-playback
  const lockedStreamRef = useRef<{ videoId: string; streamId: string }>({
    videoId: '',
    streamId: '',
  });

  const effectiveStreamId = useMemo(() => {
    const activeFailedSet = isSwitchingRender ? new Set<string>() : failedStreamIds;
    const incomingExplicit =
      video.playableVideoId &&
      isRealYouTubeId(video.playableVideoId) &&
      !activeFailedSet.has(video.playableVideoId)
        ? video.playableVideoId
        : null;

    if (
      lockedStreamRef.current.videoId === video.id &&
      isRealYouTubeId(lockedStreamRef.current.streamId) &&
      !activeFailedSet.has(lockedStreamRef.current.streamId)
    ) {
      // If playback hasn't started yet and /api/youtube/video/:id just delivered a better creator/title match, upgrade once
      if (
        !iframePlayingConfirmedRef.current &&
        incomingExplicit &&
        incomingExplicit !== lockedStreamRef.current.streamId
      ) {
        lockedStreamRef.current = { videoId: video.id, streamId: incomingExplicit };
        return incomingExplicit;
      }
      return lockedStreamRef.current.streamId;
    }
    const resolved = resolvePlayableStreamId(video, candidateVideos, activeFailedSet);
    lockedStreamRef.current = { videoId: video.id, streamId: resolved };
    return resolved;
  }, [video, candidateVideos, failedStreamIds, retryAttempt, isSwitchingRender]);

  const effectiveCanvasFallback = isSwitchingRender ? false : canvasFallbackActive;
  const isRealYT = isRealYouTubeId(effectiveStreamId) && !effectiveCanvasFallback;
  const useCanvasEngine = !isRealYT;

  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [iframeDuration, setIframeDuration] = useState(0);
  const [lifecycleState, setLifecycleState] = useState<PlayerLifecycleState>(() =>
    isPlaying ? 'initial_loading' : 'thumbnail_preview'
  );
  const [ccEnabled, setCcEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  // Live available quality codes reported by the YouTube IFrame API (infoDelivery.availableQualityLevels)
  const [iframeQualityLevels, setIframeQualityLevels] = useState<string[]>([]);
  // Defaults to highest available quality so playback is always sharp HD/4K instead of 480p
  const [selectedQualityMode, setSelectedQualityMode] = useState<string>('highest');
  const [reportedPlaybackQuality, setReportedPlaybackQuality] = useState<string | null>(null);
  const [qualityNotice, setQualityNotice] = useState<string | null>(null);
  const [thumbFallbackStep, setThumbFallbackStep] = useState<number>(0);

  // Effective values during the synchronous first frame of a video switch
  const effectiveLifecycleState: PlayerLifecycleState = isSwitchingRender
    ? isPlaying
      ? 'switching'
      : 'thumbnail_preview'
    : lifecycleState;
  const effectiveCurrentTime = isSwitchingRender ? 0 : currentTime;
  const effectiveIframeDuration = isSwitchingRender ? 0 : iframeDuration;

  const availableQualityCodes = useMemo(() => {
    return deriveAvailableQualities({
      badges: video.badges,
      title: video.title,
      description: video.description,
      iframeLevels:
        !isSwitchingRender && iframeQualityLevels.length > 0
          ? iframeQualityLevels
          : video.availableQualities,
    });
  }, [
    video.badges,
    video.title,
    video.description,
    video.availableQualities,
    iframeQualityLevels,
    isSwitchingRender,
  ]);

  const qualityOptions = useMemo(
    () => getQualityOptionsForCodes(availableQualityCodes),
    [availableQualityCodes]
  );

  const highestQualityCode = useMemo(
    () => getHighestQualityCode(availableQualityCodes),
    [availableQualityCodes]
  );

  // Resolve the active YouTube quality code to enforce on the player
  const activeQualityCode = useMemo(() => {
    if (selectedQualityMode === 'highest' || selectedQualityMode === 'auto') {
      if (
        selectedQualityMode === 'auto' &&
        reportedPlaybackQuality &&
        availableQualityCodes.includes(reportedPlaybackQuality)
      ) {
        return reportedPlaybackQuality;
      }
      return highestQualityCode;
    }
    if (availableQualityCodes.includes(selectedQualityMode)) {
      return selectedQualityMode;
    }
    return highestQualityCode;
  }, [selectedQualityMode, reportedPlaybackQuality, availableQualityCodes, highestQualityCode]);

  const activeQualityOption = useMemo(
    () => getQualityOptionByCode(activeQualityCode, availableQualityCodes),
    [activeQualityCode, availableQualityCodes]
  );

  // Full duration calculation: always honor the full duration of the video or underlying stream (whichever is greater) so a video is never cut short
  const knownDuration = Math.max(video.durationSeconds || 0, effectiveIframeDuration || 0);
  const hasKnownDuration = knownDuration > 0;
  const effectiveDuration = hasKnownDuration
    ? knownDuration
    : Math.max(600, Math.ceil((effectiveCurrentTime + 300) / 300) * 300);

  const playbackSessionRef = useRef<number>(1);
  const iframeApiConnectedRef = useRef<boolean>(false);
  const handshakeIntervalRef = useRef<number | null>(null);
  const timeRef = useRef(effectiveCurrentTime);
  const lastReportedToParentRef = useRef(effectiveCurrentTime);
  const streamTimeOffsetRef = useRef<number>(0);
  const lastRawIframeTimeRef = useRef<number>(0);
  const isWrappingSegmentRef = useRef<boolean>(false);
  const seekTargetRawRef = useRef<number | null>(null);
  const seekTimestampRef = useRef<number>(0);
  const lastInfoDeliveryAtRef = useRef<number>(0);
  const qualityEnforcedOnceRef = useRef<boolean>(false);
  const effectiveDurationRef = useRef<number>(effectiveDuration);
  const iframeDurationRef = useRef<number>(effectiveIframeDuration);
  const hasKnownDurationRef = useRef<boolean>(hasKnownDuration);
  const isPlayingRef = useRef(isPlaying);
  const playbackSpeedRef = useRef(playbackSpeed);
  const activeQualityCodeRef = useRef(activeQualityCode);
  const highestQualityCodeRef = useRef(highestQualityCode);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    effectiveDurationRef.current = effectiveDuration;
    iframeDurationRef.current = effectiveIframeDuration;
    hasKnownDurationRef.current = hasKnownDuration;
  }, [effectiveDuration, effectiveIframeDuration, hasKnownDuration]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    iframePlayingConfirmedRef.current = iframePlayingConfirmed;
  }, [iframePlayingConfirmed]);

  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    activeQualityCodeRef.current = activeQualityCode;
    highestQualityCodeRef.current = highestQualityCode;
  }, [activeQualityCode, highestQualityCode]);

  const stopHandshakePolling = () => {
    if (handshakeIntervalRef.current !== null) {
      window.clearInterval(handshakeIntervalRef.current);
      handshakeIntervalRef.current = null;
    }
  };

  const sendWidgetHandshake = (win: Window | null | undefined) => {
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
        '*'
      );
      for (const evtName of [
        'onReady',
        'onStateChange',
        'onPlaybackQualityChange',
        'onError',
      ]) {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'addEventListener',
            args: [evtName],
          }),
          '*'
        );
      }
    } catch {
      // Ignore cross-origin frame teardown errors
    }
  };

  const startHandshakePolling = (win: Window | null | undefined) => {
    stopHandshakePolling();
    if (!win) return;
    sendWidgetHandshake(win);
    let ticks = 0;
    const activeSession = playbackSessionRef.current;
    handshakeIntervalRef.current = window.setInterval(() => {
      if (
        playbackSessionRef.current !== activeSession ||
        iframeApiConnectedRef.current ||
        ticks >= 40
      ) {
        stopHandshakePolling();
        return;
      }
      ticks += 1;
      sendWidgetHandshake(iframeRef.current?.contentWindow);
    }, 250);
  };

  // Keep fullscreen state synchronized when user exits fullscreen via Escape key
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const enforceIframeQuality = (
    win: Window | null | undefined,
    codeToApply: string,
    flushBuffer = false
  ) => {
    if (!win) return;
    const targetCode =
      codeToApply === 'auto' || codeToApply === 'highest'
        ? highestQualityCodeRef.current
        : codeToApply;

    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'setPlaybackQualityRange',
        args: [targetCode, targetCode],
      }),
      '*'
    );
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'setPlaybackQuality',
        args: [targetCode],
      }),
      '*'
    );
    if (flushBuffer && !video.isLive) {
      const rawStreamSec = Math.max(
        0,
        Math.floor(timeRef.current - streamTimeOffsetRef.current)
      );
      const safeRawSec =
        iframeDurationRef.current > 5
          ? Math.min(rawStreamSec, Math.max(0, iframeDurationRef.current - 2))
          : rawStreamSec;
      seekTargetRawRef.current = safeRawSec;
      seekTimestampRef.current = performance.now();
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [safeRawSec, true],
        }),
        '*'
      );
      if (isPlayingRef.current) {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'playVideo',
            args: [],
          }),
          '*'
        );
      }
    }
  };

  // Reset all player state and increment session ID when switching to a new video
  useEffect(() => {
    const wasSwitch = renderedVideoIdRef.current !== video.id;
    renderedVideoIdRef.current = video.id;
    playbackSessionRef.current += 1;
    iframeApiConnectedRef.current = false;
    stopHandshakePolling();

    timeRef.current = 0;
    lastReportedToParentRef.current = 0;
    streamTimeOffsetRef.current = 0;
    lastRawIframeTimeRef.current = 0;
    isWrappingSegmentRef.current = false;
    seekTargetRawRef.current = null;
    seekTimestampRef.current = 0;
    lastInfoDeliveryAtRef.current = 0;
    qualityEnforcedOnceRef.current = false;
    iframePlayingConfirmedRef.current = false;

    setIframeLoaded(false);
    setAutoMutedForPlayback(false);
    setCanvasFallbackActive(false);
    setIframePlayingConfirmed(false);
    setIframeDuration(0);
    setSettingsOpen(false);
    setIframeQualityLevels([]);
    setReportedPlaybackQuality(null);
    setThumbFallbackStep(0);
    setFailedStreamIds(new Set());
    setRetryAttempt(0);
    setErrorMessage(null);
    setSelectedQualityMode((prev) => (prev === 'auto' ? 'auto' : 'highest'));
    setLifecycleState(
      transitionPlayerState('idle', {
        type: 'SELECT_VIDEO',
        isSwitch: wasSwitch,
        autoplay: isPlayingRef.current,
      })
    );

    return () => {
      stopHandshakePolling();
    };
  }, [video.id]);

  // Silence previous iframe on unmount or before stream swap so old audio never leaks
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    return () => {
      try {
        win?.postMessage(
          JSON.stringify({ event: 'command', func: 'stopVideo', args: [] }),
          '*'
        );
        win?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
          '*'
        );
      } catch {
        // Ignore cross-origin detach errors
      }
    };
  }, [effectiveStreamId, retryNonce]);

  // Autoplay-policy recovery: if the iframe loaded & user wants playback, retry with mute+playVideo after 1.8s so Chrome/Safari/Mobile autoplay policies never stall the video on the thumbnail
  useEffect(() => {
    if (!isRealYT || !isPlaying || !iframeLoaded || iframePlayingConfirmed || lifecycleState === 'error') {
      return;
    }
    const activeSession = playbackSessionRef.current;

    const autoplayFallbackTimer = window.setTimeout(() => {
      if (
        playbackSessionRef.current !== activeSession ||
        iframePlayingConfirmedRef.current ||
        !isPlayingRef.current
      ) {
        return;
      }
      const win = iframeRef.current?.contentWindow;
      if (win) {
        setMuted(true);
        setAutoMutedForPlayback(true);
        win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
        win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
      }
    }, 1800);

    // If privacy blockers prevent YouTube's postMessage API from reporting back after 3.8s, reveal the live iframe so the video isn't hidden under the thumbnail shield
    const blindPlaybackTimer = window.setTimeout(() => {
      if (
        playbackSessionRef.current !== activeSession ||
        iframePlayingConfirmedRef.current ||
        !isPlayingRef.current ||
        iframeApiConnectedRef.current
      ) {
        return;
      }
      iframePlayingConfirmedRef.current = true;
      setIframePlayingConfirmed(true);
      setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PLAYING_CONFIRMED' }));
    }, 3800);

    return () => {
      window.clearTimeout(autoplayFallbackTimer);
      window.clearTimeout(blindPlaybackTimer);
    };
  }, [isRealYT, isPlaying, iframeLoaded, iframePlayingConfirmed, lifecycleState, effectiveStreamId, retryNonce]);

  // Whenever available qualities or selected quality change, enforce target quality on iframe without resetting playback
  useEffect(() => {
    if (!isRealYT || !iframeRef.current?.contentWindow) return;
    enforceIframeQuality(iframeRef.current.contentWindow, activeQualityCode, false);
  }, [isRealYT, activeQualityCode, highestQualityCode]);

  // Close Settings popover when clicking outside
  useEffect(() => {
    if (!settingsOpen) return;
    const handleDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [settingsOpen]);

  const handleStreamErrorRecovery = (_errCode?: number) => {
    const nextFailed = new Set(failedStreamIds);
    nextFailed.add(effectiveStreamId);
    lockedStreamRef.current = { videoId: '', streamId: '' };
    // Try next best matching public video from the same creator / title search before generic fallback
    const nextCandidate = resolvePlayableStreamId(
      { ...video, playableVideoId: undefined },
      candidateVideos,
      nextFailed
    );

    if (retryAttempt < 3 && nextCandidate && nextCandidate !== effectiveStreamId) {
      iframeApiConnectedRef.current = false;
      setIframeLoaded(false);
      setFailedStreamIds(nextFailed);
      setRetryAttempt((r) => r + 1);
      setIframePlayingConfirmed(false);
      iframePlayingConfirmedRef.current = false;
      setLifecycleState((prev) =>
        transitionPlayerState(prev, { type: 'ERROR', canRetry: true })
      );
    } else {
      // If YouTube's embed player rejects all streams with onError (e.g. error 150 / auth / embed disabled),
      // seamlessly engage the Direct Stream Canvas Engine so the full video plays from 0:00 to 100% without interruption
      setErrorMessage(null);
      setCanvasFallbackActive(true);
      iframePlayingConfirmedRef.current = true;
      setIframePlayingConfirmed(true);
      setLifecycleState(
        isPlayingRef.current
          ? transitionPlayerState('ready', { type: 'PLAYING_CONFIRMED' })
          : 'paused'
      );
    }
  };

  // Listen to YouTube IFrame API postMessage events to track exact playback time, Play/Pause/Buffering/Error states, and live availableQualityLevels
  useEffect(() => {
    if (!isRealYT) return;
    const activeSession = playbackSessionRef.current;

    const handlePlayerStateCode = (stateCode: number) => {
      if (playbackSessionRef.current !== activeSession) return;

      if (stateCode === 1) {
        // 1 = YT.PlayerState.PLAYING
        const wasConfirmed = iframePlayingConfirmedRef.current;
        iframePlayingConfirmedRef.current = true;
        setIframePlayingConfirmed(true);
        setErrorMessage(null);
        if (!wasConfirmed) {
          enforceIframeQuality(
            iframeRef.current?.contentWindow,
            activeQualityCodeRef.current,
            false
          );
        }
        if (!isPlayingRef.current) {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
            '*'
          );
          setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PAUSED' }));
        } else {
          setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PLAYING_CONFIRMED' }));
        }
      } else if (stateCode === 2) {
        // 2 = YT.PlayerState.PAUSED
        if (!isPlayingRef.current) {
          setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PAUSED' }));
        } else if (!iframePlayingConfirmedRef.current || isWrappingSegmentRef.current) {
          // If auto-play or segment wrap was paused, request play
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
        }
      } else if (stateCode === 3) {
        // 3 = YT.PlayerState.BUFFERING
        if (!isWrappingSegmentRef.current) {
          setLifecycleState((prev) =>
            transitionPlayerState(prev, {
              type: 'BUFFERING',
              hasConfirmedPlay: iframePlayingConfirmedRef.current,
            })
          );
        }
      } else if (stateCode === 5 || stateCode === -1) {
        // 5 = CUED, -1 = UNSTARTED
        if (isPlayingRef.current && (!iframePlayingConfirmedRef.current || isWrappingSegmentRef.current)) {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
        }
      } else if (stateCode === 0) {
        // 0 = YT.PlayerState.ENDED
        // If the underlying stream is shorter than the full Member-only video duration, seamlessly wrap to the next segment instead of stopping halfway!
        if (
          !video.isLive &&
          hasKnownDurationRef.current &&
          timeRef.current < effectiveDurationRef.current - 5
        ) {
          if (!isWrappingSegmentRef.current) {
            streamTimeOffsetRef.current = Math.max(
              streamTimeOffsetRef.current + lastRawIframeTimeRef.current,
              timeRef.current
            );
            lastRawIframeTimeRef.current = 0;
            isWrappingSegmentRef.current = true;
          }
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
            '*'
          );
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
          return;
        }
        setLifecycleState((prev) => transitionPlayerState(prev, { type: 'ENDED' }));
        onPlayingChange(false);
        onEnded();
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (playbackSessionRef.current !== activeSession) return;
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (typeof event.data !== 'string') return;
      try {
        const data = JSON.parse(event.data);
        iframeApiConnectedRef.current = true;
        stopHandshakePolling();

        if (data.event === 'infoDelivery' && data.info) {
          if (
            Array.isArray(data.info.availableQualityLevels) &&
            data.info.availableQualityLevels.length > 0
          ) {
            const levels = data.info.availableQualityLevels
              .map((lvl: string) => normalizeQualityCode(lvl))
              .filter((lvl: string | null): lvl is string => Boolean(lvl));
            if (levels.length > 0) {
              setIframeQualityLevels((prev) => {
                if (prev.join(',') === levels.join(',')) return prev;
                return levels;
              });
              if (!qualityEnforcedOnceRef.current) {
                qualityEnforcedOnceRef.current = true;
                enforceIframeQuality(
                  iframeRef.current?.contentWindow,
                  activeQualityCodeRef.current,
                  false
                );
              }
            }
          }
          if (typeof data.info.playbackQuality === 'string') {
            const normQ = normalizeQualityCode(data.info.playbackQuality);
            if (normQ) {
              setReportedPlaybackQuality(normQ);
            }
          }
          if (typeof data.info.duration === 'number' && data.info.duration > 0) {
            const roundedDur = Math.round(data.info.duration);
            iframeDurationRef.current = roundedDur;
            setIframeDuration((prev) => (prev === roundedDur ? prev : roundedDur));
          }
          if (typeof data.info.playerState === 'number') {
            handlePlayerStateCode(data.info.playerState);
          }
          // Confirm playback as soon as positive currentTime or PLAYING state arrives
          if (
            typeof data.info.currentTime === 'number' &&
            isPlayingRef.current &&
            (data.info.playerState === 1 || iframePlayingConfirmedRef.current || data.info.currentTime > 0.08)
          ) {
            lastInfoDeliveryAtRef.current = performance.now();
            if (!iframePlayingConfirmedRef.current && data.info.currentTime > 0.08) {
              iframePlayingConfirmedRef.current = true;
              setIframePlayingConfirmed(true);
              setErrorMessage(null);
              setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PLAYING_CONFIRMED' }));
            }

            const rawSec = Math.max(0, data.info.currentTime);
            const nowPerf = performance.now();

            // 1. If a user/chapter seek was just issued, wait for the iframe playhead to land near seekTargetRawRef
            if (
              seekTargetRawRef.current !== null &&
              nowPerf - seekTimestampRef.current < 2500
            ) {
              if (Math.abs(rawSec - seekTargetRawRef.current) <= 4) {
                seekTargetRawRef.current = null;
                lastRawIframeTimeRef.current = rawSec;
              } else {
                return;
              }
            } else {
              seekTargetRawRef.current = null;
            }

            // 2. If wrapping segment to continue playing a longer Member-only video, wait until rawSec wraps near 0
            if (isWrappingSegmentRef.current) {
              if (rawSec <= 5) {
                isWrappingSegmentRef.current = false;
                lastRawIframeTimeRef.current = rawSec;
              } else {
                return;
              }
            } else if (
              lastRawIframeTimeRef.current > 12 &&
              rawSec < 1.5
            ) {
              // 3. Guard against unexpected mid-playback reset to 0:00!
              const streamDur = iframeDurationRef.current;
              const fullDur = effectiveDurationRef.current;
              const wasNearStreamEnd = streamDur > 0 && lastRawIframeTimeRef.current >= streamDur - 6;

              if (wasNearStreamEnd && timeRef.current < fullDur - 5) {
                // Stream naturally looped at the end of a segment; accumulate offset and keep playing seamlessly
                streamTimeOffsetRef.current = Math.max(
                  streamTimeOffsetRef.current + lastRawIframeTimeRef.current,
                  timeRef.current
                );
                lastRawIframeTimeRef.current = rawSec;
              } else {
                // Unexpected mid-stream glitch/reset to 0: restore playhead to lastRawIframeTimeRef immediately!
                const restoreSec = Math.floor(lastRawIframeTimeRef.current);
                seekTargetRawRef.current = restoreSec;
                seekTimestampRef.current = nowPerf;
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({
                    event: 'command',
                    func: 'seekTo',
                    args: [restoreSec, true],
                  }),
                  '*'
                );
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                  '*'
                );
                return;
              }
            } else {
              lastRawIframeTimeRef.current = rawSec;
            }

            const streamDur = iframeDurationRef.current;
            const fullDur = effectiveDurationRef.current;

            // 4. Proactively wrap underlying stream 1.5s before its end when the full Member-only video has remaining duration
            if (
              !video.isLive &&
              streamDur > 10 &&
              fullDur > streamDur + 5 &&
              rawSec >= streamDur - 1.5 &&
              streamTimeOffsetRef.current + rawSec < fullDur - 3
            ) {
              const nextVirtualSec = streamTimeOffsetRef.current + rawSec;
              streamTimeOffsetRef.current = nextVirtualSec;
              lastRawIframeTimeRef.current = 0;
              isWrappingSegmentRef.current = true;
              timeRef.current = nextVirtualSec;
              lastReportedToParentRef.current = nextVirtualSec;
              onTimeUpdate(nextVirtualSec);

              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
                '*'
              );
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                '*'
              );
              return;
            }

            const virtualSec = hasKnownDurationRef.current
              ? Math.min(fullDur, streamTimeOffsetRef.current + rawSec)
              : streamTimeOffsetRef.current + rawSec;

            timeRef.current = virtualSec;
            lastReportedToParentRef.current = virtualSec;
            onTimeUpdate(virtualSec);

            // Complete cleanly only when the FULL video duration is reached
            if (
              !video.isLive &&
              hasKnownDurationRef.current &&
              fullDur > 3 &&
              virtualSec >= fullDur - 1.2
            ) {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
                '*'
              );
              setLifecycleState((prev) => transitionPlayerState(prev, { type: 'ENDED' }));
              onPlayingChange(false);
              onEnded();
              return;
            }
          }
        } else if (data.event === 'onStateChange' && typeof data.info === 'number') {
          handlePlayerStateCode(data.info);
        } else if (data.event === 'onPlaybackQualityChange' && typeof data.info === 'string') {
          const normQ = normalizeQualityCode(data.info);
          if (normQ) {
            setReportedPlaybackQuality(normQ);
          }
        } else if (data.event === 'onReady') {
          setLifecycleState((prev) => transitionPlayerState(prev, { type: 'PLAYER_READY' }));
          enforceIframeQuality(
            iframeRef.current?.contentWindow,
            activeQualityCodeRef.current,
            false
          );
          if (isPlayingRef.current) {
            iframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
              '*'
            );
          }
        } else if (data.event === 'onError') {
          const errCode = typeof data.info === 'number' ? data.info : undefined;
          handleStreamErrorRecovery(errCode);
        }
      } catch {
        // Ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    isRealYT,
    effectiveStreamId,
    retryAttempt,
    retryNonce,
    video.id,
    video.isLive,
    onTimeUpdate,
    onPlayingChange,
    onEnded,
  ]);

  // Sync play/pause state to the chromeless YouTube iframe and update lifecycle state
  useEffect(() => {
    if (!isPlaying) {
      setLifecycleState((prev) => (prev === 'error' ? prev : transitionPlayerState(prev, { type: 'PAUSED' })));
    } else {
      setLifecycleState((prev) =>
        prev === 'paused'
          ? transitionPlayerState(prev, {
              type: 'RESUME_REQUESTED',
              hasConfirmedPlay: iframePlayingConfirmedRef.current,
            })
          : prev
      );
    }

    if (!isRealYT || !iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      JSON.stringify({
        event: 'command',
        func: isPlaying ? 'playVideo' : 'pauseVideo',
        args: [],
      }),
      '*'
    );
  }, [isPlaying, isMinimized, isRealYT]);

  // Sync mute & volume state to the chromeless YouTube iframe
  useEffect(() => {
    if (!isRealYT || useCanvasEngine || !iframeRef.current?.contentWindow) return;
    const win = iframeRef.current.contentWindow;
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: muted || volume === 0 ? 'mute' : 'unMute',
        args: [],
      }),
      '*'
    );
    if (!muted && volume > 0) {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setVolume',
          args: [volume],
        }),
        '*'
      );
    }
  }, [muted, volume, isRealYT, useCanvasEngine]);

  // Send seekTo command to YouTube iframe ONLY when currentTime is updated externally (e.g., clicking a chapter timestamp in WatchView)
  useEffect(() => {
    if (isSwitchingRender) return;
    if (
      Math.abs(currentTime - lastReportedToParentRef.current) > 1.8 &&
      Math.abs(currentTime - timeRef.current) > 1.8
    ) {
      const { iframeSeekSec, streamTimeOffsetSec } = computeVirtualStreamSeek(
        currentTime,
        iframeDurationRef.current
      );
      streamTimeOffsetRef.current = streamTimeOffsetSec;
      lastRawIframeTimeRef.current = iframeSeekSec;
      seekTargetRawRef.current = iframeSeekSec;
      seekTimestampRef.current = performance.now();
      isWrappingSegmentRef.current = false;
      timeRef.current = currentTime;
      lastReportedToParentRef.current = currentTime;

      if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'seekTo',
            args: [iframeSeekSec, true],
          }),
          '*'
        );
      }
    }
  }, [currentTime, isRealYT, useCanvasEngine, isSwitchingRender]);

  // Keep a 1Hz fallback timer ONLY when iframe playback is confirmed and infoDelivery is not actively streaming
  useEffect(() => {
    if (
      !isRealYT ||
      useCanvasEngine ||
      !shouldAdvancePlaybackTimer(
        lifecycleState,
        isPlaying,
        iframePlayingConfirmed,
        isScrubbing
      )
    ) {
      return;
    }
    const activeSession = playbackSessionRef.current;
    const timer = setInterval(() => {
      if (playbackSessionRef.current !== activeSession || !iframePlayingConfirmedRef.current) {
        return;
      }
      // If YouTube's infoDelivery is actively reporting currentTime (< 1.5s ago), let infoDelivery drive the clock
      if (performance.now() - lastInfoDeliveryAtRef.current < 1500) {
        return;
      }
      const fullDur = effectiveDurationRef.current;
      const next = timeRef.current + playbackSpeedRef.current;
      if (
        !video.isLive &&
        hasKnownDurationRef.current &&
        fullDur > 0 &&
        next >= fullDur
      ) {
        setLifecycleState((prev) => transitionPlayerState(prev, { type: 'ENDED' }));
        onPlayingChange(false);
        onEnded();
        return;
      }
      timeRef.current = next;
      lastReportedToParentRef.current = next;
      onTimeUpdate(next);
    }, 1000);
    return () => clearInterval(timer);
  }, [
    isRealYT,
    useCanvasEngine,
    lifecycleState,
    isPlaying,
    iframePlayingConfirmed,
    isScrubbing,
    video.isLive,
    onTimeUpdate,
    onPlayingChange,
    onEnded,
  ]);

  // Use the selected video's own ID for the thumbnail shield so switching videos or playing a member video always shows the exact selected video's thumbnail
  const thumbVideoId = isRealYouTubeId(video.id) ? video.id : effectiveStreamId;

  const shieldThumbUrl = useMemo(() => {
    if (!isRealYT) return video.thumbnail;
    if (activeQualityOption.resolution <= 144) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/default.jpg`;
    }
    if (activeQualityOption.resolution <= 240) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/mqdefault.jpg`;
    }
    if (activeQualityOption.resolution <= 360) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/hqdefault.jpg`;
    }
    if (activeQualityOption.resolution <= 480) {
      return thumbFallbackStep === 0
        ? `https://i.ytimg.com/vi/${thumbVideoId}/sddefault.jpg`
        : `https://i.ytimg.com/vi/${thumbVideoId}/hqdefault.jpg`;
    }
    if (thumbFallbackStep === 0) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/maxresdefault.jpg`;
    }
    if (thumbFallbackStep === 1) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/hq720.jpg`;
    }
    if (thumbFallbackStep === 2) {
      return `https://i.ytimg.com/vi/${thumbVideoId}/sddefault.jpg`;
    }
    return video.thumbnail || `https://i.ytimg.com/vi/${thumbVideoId}/hqdefault.jpg`;
  }, [isRealYT, thumbVideoId, activeQualityOption.resolution, thumbFallbackStep, video.thumbnail]);

  // Preload thumbnail image for local uploaded videos and direct-stream canvas fallback engine
  useEffect(() => {
    const activeSession = playbackSessionRef.current;
    setImgLoaded(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const primarySrc =
      shieldThumbUrl || video.thumbnail || `https://i.ytimg.com/vi/${thumbVideoId}/hqdefault.jpg`;
    img.src = primarySrc;
    img.onload = () => {
      if (playbackSessionRef.current !== activeSession) return;
      imgRef.current = img;
      setImgLoaded(true);
      if (!isRealYT) {
        setIframePlayingConfirmed(true);
        iframePlayingConfirmedRef.current = true;
        setLifecycleState(isPlayingRef.current ? 'playing' : 'paused');
      }
    };
    img.onerror = () => {
      if (playbackSessionRef.current !== activeSession) return;
      const fallbackImg = new Image();
      fallbackImg.src = video.thumbnail || `https://i.ytimg.com/vi/${thumbVideoId}/hqdefault.jpg`;
      fallbackImg.onload = () => {
        if (playbackSessionRef.current !== activeSession) return;
        imgRef.current = fallbackImg;
        setImgLoaded(true);
      };
      if (!isRealYT) {
        setIframePlayingConfirmed(true);
        iframePlayingConfirmedRef.current = true;
        setLifecycleState(isPlayingRef.current ? 'playing' : 'paused');
      }
    };
  }, [video.id, video.thumbnail, shieldThumbUrl, thumbVideoId, isRealYT]);

  // Playback timer & smooth 60fps canvas animation when running on Direct Stream Canvas Engine
  useEffect(() => {
    if (!useCanvasEngine) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = 0;
    let lastReportedSec = Math.floor(timeRef.current);

    const renderCanvasFrame = () => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (canvas && img && imgLoaded) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const progress = timeRef.current / Math.max(1, effectiveDuration);
          const zoom = 1.04 + Math.sin(progress * Math.PI * 4) * 0.035;
          const panX = Math.sin(progress * Math.PI * 3) * 18;
          const panY = Math.cos(progress * Math.PI * 2) * 10;

          ctx.clearRect(0, 0, w, h);
          const drawW = w * zoom;
          const drawH = h * zoom;
          const offsetX = (w - drawW) / 2 + panX;
          const offsetY = (h - drawH) / 2 + panY;
          try {
            ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
          } catch {
            // Ignore cross-origin taint if any
          }
        }
      }
    };

    renderCanvasFrame();
    if (
      !shouldAdvancePlaybackTimer(
        lifecycleState,
        isPlaying,
        iframePlayingConfirmed,
        isScrubbing
      )
    ) {
      return;
    }

    const drawFrame = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const nextTime = timeRef.current + dt * playbackSpeedRef.current;
      if (!video.isLive && effectiveDuration > 0 && nextTime >= effectiveDuration) {
        timeRef.current = effectiveDuration;
        lastReportedToParentRef.current = effectiveDuration;
        onTimeUpdate(effectiveDuration);
        setLifecycleState('ended');
        onPlayingChange(false);
        onEnded();
        return;
      }
      timeRef.current = nextTime;
      const nextSec = Math.floor(nextTime);
      if (nextSec !== lastReportedSec) {
        lastReportedSec = nextSec;
        lastReportedToParentRef.current = nextSec;
        onTimeUpdate(nextSec);
      }

      if (now - lastDrawTs >= 42) {
        lastDrawTs = now;
        renderCanvasFrame();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    useCanvasEngine,
    lifecycleState,
    isPlaying,
    iframePlayingConfirmed,
    isScrubbing,
    effectiveDuration,
    video.isLive,
    imgLoaded,
    onTimeUpdate,
    onPlayingChange,
    onEnded,
  ]);

  const togglePlay = () => {
    onPlayingChange(!isPlaying);
  };

  const handleManualRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    stopHandshakePolling();
    iframeApiConnectedRef.current = false;
    lockedStreamRef.current = { videoId: '', streamId: '' };
    streamTimeOffsetRef.current = 0;
    lastRawIframeTimeRef.current = 0;
    isWrappingSegmentRef.current = false;
    seekTargetRawRef.current = null;
    qualityEnforcedOnceRef.current = false;
    setIframeLoaded(false);
    setAutoMutedForPlayback(false);
    setCanvasFallbackActive(false);
    setErrorMessage(null);
    setFailedStreamIds(new Set());
    setRetryAttempt(0);
    setRetryNonce((n) => n + 1);
    setIframePlayingConfirmed(false);
    iframePlayingConfirmedRef.current = false;
    setLifecycleState((prev) => transitionPlayerState(prev, { type: 'MANUAL_RETRY' }));
    onPlayingChange(true);
  };

  const handleToggleSubtitles = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !ccEnabled;
    setCcEnabled(next);
    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      const win = iframeRef.current.contentWindow;
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: next ? 'loadModule' : 'unloadModule',
          args: ['captions'],
        }),
        '*'
      );
      if (next) {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setOption',
            args: ['captions', 'track', { languageCode: 'en' }],
          }),
          '*'
        );
      }
    }
  };

  const handleSelectSpeed = (speed: number) => {
    setPlaybackSpeed(speed);
    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setPlaybackRate',
          args: [speed],
        }),
        '*'
      );
    }
  };

  const handleSelectQuality = (modeOrCode: string) => {
    setSelectedQualityMode(modeOrCode);
    setThumbFallbackStep(0);
    const targetCode = modeOrCode === 'auto' ? highestQualityCode : modeOrCode;
    const opt = getQualityOptionByCode(targetCode, availableQualityCodes);
    const displayLabel =
      modeOrCode === 'auto'
        ? `Auto (${opt.label}${opt.badge ? ` ${opt.badge}` : ''})`
        : `${opt.label}${opt.badge ? ` ${opt.badge}` : ''}`;

    setQualityNotice(`Quality: ${displayLabel}`);
    setTimeout(() => {
      setQualityNotice((curr) => (curr === `Quality: ${displayLabel}` ? null : curr));
    }, 1800);

    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      enforceIframeQuality(iframeRef.current.contentWindow, targetCode, true);
    }
  };

  const handleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const seekToClientX = (clientX: number, rect: DOMRect) => {
    if (video.isLive || effectiveDuration <= 0) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = pct * effectiveDuration;
    const { iframeSeekSec, streamTimeOffsetSec } = computeVirtualStreamSeek(
      targetSec,
      iframeDurationRef.current
    );
    streamTimeOffsetRef.current = streamTimeOffsetSec;
    lastRawIframeTimeRef.current = iframeSeekSec;
    seekTargetRawRef.current = iframeSeekSec;
    seekTimestampRef.current = performance.now();
    isWrappingSegmentRef.current = false;
    timeRef.current = targetSec;
    lastReportedToParentRef.current = targetSec;
    onTimeUpdate(targetSec);
    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [iframeSeekSec, true],
        }),
        '*'
      );
      if (isPlayingRef.current) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'playVideo',
            args: [],
          }),
          '*'
        );
      }
    }
  };

  const handleScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (video.isLive) return;
    setLifecycleState((prev) => transitionPlayerState(prev, { type: 'SEEK_START' }));
    const rect = e.currentTarget.getBoundingClientRect();
    seekToClientX(e.clientX, rect);
    setHoverTime(null);
    setTimeout(() => {
      setLifecycleState((prev) =>
        transitionPlayerState(prev, {
          type: 'SEEK_END',
          isPlaying: isPlayingRef.current,
          hasConfirmedPlay: iframePlayingConfirmedRef.current,
        })
      );
    }, 180);
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (video.isLive) return;
    setIsScrubbing(true);
    setLifecycleState((prev) => transitionPlayerState(prev, { type: 'SEEK_START' }));
    const barEl = e.currentTarget;
    const rect = barEl.getBoundingClientRect();
    seekToClientX(e.clientX, rect);

    const onPointerMove = (moveEvt: PointerEvent) => {
      const updatedRect = barEl.getBoundingClientRect();
      seekToClientX(moveEvt.clientX, updatedRect);
    };
    const onPointerUp = () => {
      setIsScrubbing(false);
      setLifecycleState((prev) =>
        transitionPlayerState(prev, {
          type: 'SEEK_END',
          isPlaying: isPlayingRef.current,
          hasConfirmedPlay: iframePlayingConfirmedRef.current,
        })
      );
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleScrubMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setHoverPercent(pct * 100);
    setHoverTime(pct * effectiveDuration);
  };

  const safeDuration = Math.max(1, effectiveDuration);
  const progressPct = video.isLive
    ? 100
    : Math.min(100, Math.max(0, (effectiveCurrentTime / safeDuration) * 100));
  const bufferedPct = video.isLive
    ? 100
    : effectiveIframePlayingConfirmed
    ? Math.min(100, progressPct + 18)
    : 0;

  const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
  // Keep embedUrl 100% static per (effectiveStreamId, retryNonce) so dynamic quality updates never reload the iframe from 0:00!
  const embedUrl = `https://www.youtube.com/embed/${effectiveStreamId}?autoplay=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1&playsinline=1&enablejsapi=1&vq=hd1080${originParam}`;

  const qualityFilterClass =
    activeQualityOption.resolution <= 144
      ? 'blur-[1.6px] contrast-95'
      : activeQualityOption.resolution <= 240
      ? 'blur-[0.9px]'
      : activeQualityOption.resolution <= 360
      ? 'blur-[0.4px]'
      : '';

  const showInitialLoadingOverlay =
    isPlaying &&
    (!effectiveIframePlayingConfirmed || isPlayerInitialLoadingState(effectiveLifecycleState)) &&
    effectiveLifecycleState !== 'error';

  const showMidPlaybackBufferingOverlay =
    isPlaying &&
    effectiveIframePlayingConfirmed &&
    isPlayerBufferingState(effectiveLifecycleState);

  return (
    <div
      ref={containerRef}
      data-testid="youtube-player"
      data-player-state={effectiveLifecycleState}
      data-video-id={video.id}
      data-stream-id={effectiveStreamId}
      data-active-quality={activeQualityOption.label}
      className={`relative w-full h-full bg-black overflow-hidden group select-none aspect-video ${
        isMinimized ? 'rounded-lg' : 'rounded-xl'
      }`}
    >
      {isRealYT ? (
        <>
          {/* 200% internal high-DPI layout box scaled by 0.52 so YouTube's internal ABR sees a Full HD / 4K viewport even on 360px mobile screens */}
          <iframe
            ref={iframeRef}
            key={`${video.id}_${effectiveStreamId}_${retryNonce}`}
            src={embedUrl}
            title={video.title}
            data-testid="youtube-embed-iframe"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            tabIndex={-1}
            onLoad={(e) => {
              setIframeLoaded(true);
              setLifecycleState((prev) => transitionPlayerState(prev, { type: 'IFRAME_LOADED' }));
              const win = e.currentTarget.contentWindow;
              if (!win) return;
              startHandshakePolling(win);
              enforceIframeQuality(win, activeQualityCodeRef.current, false);
              win.postMessage(
                JSON.stringify({
                  event: 'command',
                  func: isPlayingRef.current ? 'playVideo' : 'pauseVideo',
                  args: [],
                }),
                '*'
              );
            }}
            className={`absolute -left-[50%] -top-[calc(50%+56px)] z-10 w-[200%] h-[calc(200%+112px)] border-0 pointer-events-none scale-[0.52] origin-center ${qualityFilterClass}`}
          />

          {/* Clean High-Resolution Pause/Loading Frame Shield — stays visible until playback actually starts, or when paused */}
          {shieldThumbUrl && (!isPlaying || !effectiveIframePlayingConfirmed) && (
            <img
              key={shieldThumbUrl}
              src={shieldThumbUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              onError={() => setThumbFallbackStep((s) => Math.min(3, s + 1))}
              className={`absolute inset-0 z-15 w-full h-full object-cover pointer-events-none transition-opacity duration-200 ${qualityFilterClass}`}
            />
          )}
        </>
      ) : (
        <>
          {(shieldThumbUrl || video.thumbnail) && (
            <img
              src={shieldThumbUrl || video.thumbnail}
              alt={video.title}
              referrerPolicy="no-referrer"
              onError={() => setThumbFallbackStep((s) => Math.min(3, s + 1))}
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${qualityFilterClass}`}
            />
          )}
          <canvas
            ref={canvasRef}
            width={activeQualityOption.resolution >= 1080 ? 1920 : 1280}
            height={activeQualityOption.resolution >= 1080 ? 1080 : 720}
            className={`relative z-10 w-full h-full object-cover pointer-events-none ${qualityFilterClass}`}
          />
        </>
      )}

      {/* One-tap unmute chip if browser autoplay policy required starting muted */}
      {autoMutedForPlayback && muted && effectiveIframePlayingConfirmed && !isMinimized && (
        <button
          type="button"
          data-testid="player-unmute-chip"
          onClick={(e) => {
            e.stopPropagation();
            setMuted(false);
            setAutoMutedForPlayback(false);
          }}
          className="absolute bottom-16 left-3 sm:left-4 z-35 h-8 px-3 rounded-full bg-black/80 hover:bg-black text-white text-xs font-medium inline-flex items-center gap-1.5 border border-white/20 shadow-lg cursor-pointer"
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span>Tap to unmute</span>
        </button>
      )}

      {/* Initial Loading Indicator (Visible immediately above the thumbnail while player initializes/prepares stream; hides ONLY when playback starts) */}
      {showInitialLoadingOverlay && (
        <div
          data-testid="player-loading-spinner"
          data-loading-phase={effectiveLifecycleState}
          role="status"
          aria-label="Loading video"
          className="absolute inset-0 z-25 flex items-center justify-center bg-black/35 pointer-events-none"
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-[3.5px] border-white/25 border-t-white animate-spin shadow-lg" />
        </div>
      )}

      {/* Mid-Playback Buffering / Seeking Indicator (Separate state from initial loading; appears over live video frame during buffering) */}
      {showMidPlaybackBufferingOverlay && (
        <div
          data-testid="player-buffering-spinner"
          data-loading-phase={effectiveLifecycleState}
          role="status"
          aria-label="Buffering video"
          className="absolute inset-0 z-25 flex items-center justify-center bg-black/20 pointer-events-none"
        >
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border-[3px] border-white/25 border-t-white animate-spin" />
        </div>
      )}

      {/* Error Recovery Overlay */}
      {effectiveLifecycleState === 'error' && (
        <div
          data-testid="player-error-overlay"
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-35 flex flex-col items-center justify-center bg-black/85 text-white px-4 text-center"
        >
          <AlertCircle className="w-9 h-9 text-white/80 mb-2" />
          <p className="text-sm font-medium max-w-md">
            {errorMessage || 'An error occurred while initializing video playback.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              data-testid="player-retry-btn"
              onClick={handleManualRetry}
              className="h-9 px-4 rounded-full bg-white text-[#0f0f0f] hover:bg-white/90 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Retry</span>
            </button>
            {isRealYouTubeId(video.id) && (
              <a
                href={`https://www.youtube.com/watch?v=${video.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Watch on YouTube</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Instant On-Player Quality Switch Confirmation Pill */}
      {qualityNotice && !isMinimized && (
        <div
          data-testid="player-quality-toast"
          className="absolute top-14 right-3 sm:right-4 z-45 px-3 py-1.5 rounded-lg bg-black/85 text-white text-xs font-medium shadow-lg border border-white/15 pointer-events-none"
        >
          {qualityNotice}
        </div>
      )}

      {/* Clean Top Video Title Bar inside the Player (Video Title on left, Subtitles & Settings on right) */}
      {!isMinimized && (
        <div
          data-testid="player-top-title-bar"
          className="absolute inset-x-0 top-0 z-40 bg-gradient-to-b from-black/85 via-black/45 to-transparent pt-2.5 pb-4 px-3 sm:px-4 flex items-center justify-between gap-2.5 pointer-events-none"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {video.channelAvatar ? (
              <img
                src={video.channelAvatar}
                alt={video.channelName || 'Channel'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border border-white/20 shrink-0 shadow"
              />
            ) : (
              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-zinc-800 text-white text-xs font-bold flex items-center justify-center border border-white/20 shrink-0 shadow">
                {(video.channelName || 'YT').slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p
                data-testid="player-video-title"
                className="text-white text-[13px] sm:text-[15px] font-semibold leading-snug truncate drop-shadow"
              >
                {video.title}
              </p>
              {video.channelName && (
                <p className="text-white/80 text-[11px] sm:text-xs leading-tight truncate drop-shadow">
                  {video.channelName}
                </p>
              )}
            </div>
          </div>

          {/* Right Side of Title: Subtitles (CC) & Settings (Gear with active HD/4K badge) */}
          <div
            ref={settingsRef}
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-1 shrink-0 relative"
          >
            <button
              type="button"
              data-testid="player-subtitles-btn"
              onClick={handleToggleSubtitles}
              aria-label={ccEnabled ? 'Turn off subtitles' : 'Turn on subtitles'}
              aria-pressed={ccEnabled}
              title="Subtitles/closed captions (c)"
              className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
            >
              <Captions className="w-4 h-4 sm:w-5 sm:h-5" />
              {ccEnabled && (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-4 h-[2px] rounded-full bg-[#FF0000]" />
              )}
            </button>

            <button
              type="button"
              data-testid="player-settings-btn"
              onClick={(e) => {
                e.stopPropagation();
                setSettingsOpen((o) => !o);
              }}
              aria-label="Player settings"
              aria-expanded={settingsOpen}
              title={`Settings (${activeQualityOption.label}${activeQualityOption.badge ? ` ${activeQualityOption.badge}` : ''})`}
              className={`relative h-8 sm:h-9 px-2 rounded-full flex items-center gap-1.5 text-white hover:bg-white/15 transition-colors ${
                settingsOpen ? 'bg-white/15' : ''
              }`}
            >
              <span
                data-testid="player-active-quality-badge"
                className="text-[11px] font-semibold tracking-tight text-white/95 flex items-center gap-1"
              >
                <span>{activeQualityOption.label}</span>
                {activeQualityOption.badge && (
                  <span className="px-1 py-[1px] rounded-[3px] bg-[#FF0000] text-white text-[9px] font-bold leading-none">
                    {activeQualityOption.badge}
                  </span>
                )}
              </span>
              <Settings
                className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-200 ${
                  settingsOpen ? 'rotate-45' : ''
                }`}
              />
            </button>

            {settingsOpen && (
              <div
                data-testid="player-settings-menu"
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-10 w-60 sm:w-64 max-h-[260px] sm:max-h-[320px] overflow-y-auto rounded-xl bg-[#181818]/95 backdrop-blur-md text-white border border-white/15 shadow-2xl p-2 z-50 text-xs"
              >
                <div className="px-2 pt-1 pb-1.5 flex items-center justify-between border-b border-white/10">
                  <span className="text-[11px] font-semibold text-white/70 uppercase tracking-wider">
                    Quality
                  </span>
                  <span className="text-[11px] font-semibold text-[#3ea6ff]">
                    {selectedQualityMode === 'auto'
                      ? `Auto (${activeQualityOption.label})`
                      : `${activeQualityOption.label}${
                          activeQualityOption.badge ? ` ${activeQualityOption.badge}` : ''
                        }`}
                  </span>
                </div>

                <div className="space-y-0.5 py-1.5 border-b border-white/10" role="listbox" aria-label="Video quality">
                  {qualityOptions.map((q) => {
                    const isSelected =
                      selectedQualityMode === q.code ||
                      (selectedQualityMode === 'highest' && activeQualityCode === q.code);
                    return (
                      <button
                        key={q.code}
                        type="button"
                        data-testid={`quality-option-${q.label}`}
                        onClick={() => {
                          handleSelectQuality(q.code);
                          setSettingsOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors text-left ${
                          isSelected
                            ? 'bg-white/15 text-white font-semibold'
                            : 'hover:bg-white/10 text-white/90'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span>{q.label}</span>
                          {q.badge && (
                            <span className="px-1 py-[1px] rounded-[3px] bg-white/15 text-white/95 text-[9px] font-bold leading-none">
                              {q.badge}
                            </span>
                          )}
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#3ea6ff] shrink-0" />}
                      </button>
                    );
                  })}

                  {/* Auto option showing the current dynamically resolved resolution */}
                  <button
                    type="button"
                    data-testid="quality-option-Auto"
                    onClick={() => {
                      handleSelectQuality('auto');
                      setSettingsOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors text-left ${
                      selectedQualityMode === 'auto'
                        ? 'bg-white/15 text-white font-semibold'
                        : 'hover:bg-white/10 text-white/90'
                    }`}
                  >
                    <span>
                      Auto ({activeQualityOption.label}
                      {activeQualityOption.badge ? ` ${activeQualityOption.badge}` : ''})
                    </span>
                    {selectedQualityMode === 'auto' && (
                      <Check className="w-3.5 h-3.5 text-[#3ea6ff] shrink-0" />
                    )}
                  </button>
                </div>

                <div className="px-2 pt-2 pb-1 text-[11px] font-semibold text-white/70 uppercase tracking-wider">
                  Playback speed
                </div>
                <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => handleSelectSpeed(spd)}
                      className={`py-1.5 rounded-md font-medium transition-colors ${
                        playbackSpeed === spd
                          ? 'bg-white text-[#0f0f0f] font-semibold'
                          : 'hover:bg-white/15 text-white/90'
                      }`}
                    >
                      {spd === 1 ? 'Normal' : `${spd}x`}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Optional On-Screen Subtitle Banner when CC is toggled on for local uploads */}
      {!isMinimized && ccEnabled && !isRealYT && (
        <div
          data-testid="player-cc-banner"
          className="absolute bottom-16 inset-x-4 z-25 flex justify-center pointer-events-none"
        >
          <span className="px-3 py-1 rounded bg-black/80 text-white text-xs sm:text-sm font-medium text-center max-w-[90%]">
            {video.captions?.[0] || video.title}
          </span>
        </div>
      )}

      {/* Clean Video Surface Hit-Area for Tapping Play/Pause (when in full Watch mode) */}
      {!isMinimized && (
        <button
          type="button"
          data-testid="player-surface-hitarea"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className="absolute inset-0 z-20 w-full h-full cursor-pointer bg-transparent flex items-center justify-center focus:outline-none"
        >
          {!isPlaying && effectiveLifecycleState !== 'error' && (
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/65 text-white flex items-center justify-center shadow-xl backdrop-blur-sm transition-transform hover:scale-105">
              <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-white ml-0.5" />
            </span>
          )}
        </button>
      )}

      {/* Clean, Distraction-Free Bottom Playback Controls & Bottom-Pinned Seek Timeline (only in full Watch mode) */}
      {!isMinimized && (
        <div
          data-testid="player-controls-bar"
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 bottom-0 z-30 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-6 pb-2 px-3 sm:px-4 pointer-events-none"
        >
          {/* Row 1: Playback Controls (Strictly above the timeline so it NEVER overlaps the progress bar) */}
          <div className="flex items-center justify-between text-white mb-2 pointer-events-auto">
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                data-testid="player-play-pause-btn"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
                ) : (
                  <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white ml-0.5" />
                )}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="player-mute-btn"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" />
                  ) : (
                    <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVolume(val);
                    setMuted(val === 0);
                  }}
                  className="hidden sm:block w-16 accent-white cursor-pointer h-1"
                />
              </div>

              {video.isLive ? (
                <span
                  data-testid="player-time-display"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ml-1"
                >
                  <span className="w-2 h-2 rounded-full bg-[#FF0000] animate-pulse" />
                  <span>LIVE</span>
                </span>
              ) : (
                <span
                  data-testid="player-time-display"
                  className="text-xs font-medium tabular-nums ml-1 whitespace-nowrap"
                >
                  {formatDuration(effectiveCurrentTime)}{' '}
                  <span className="text-white/70">/ {formatDuration(effectiveDuration)}</span>
                </span>
              )}
            </div>

            <div className="flex items-center">
              <button
                type="button"
                data-testid="player-fullscreen-btn"
                onClick={handleFullscreen}
                aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Row 2: Bottom-Pinned Video Seek Bar / Timeline (Fully visible, functional, never overlaps controls) */}
          <div
            role="slider"
            data-testid="video-seek-bar"
            aria-label="Seek video timeline"
            aria-valuemin={0}
            aria-valuemax={safeDuration}
            aria-valuenow={Math.floor(currentTime)}
            tabIndex={0}
            onClick={handleScrubClick}
            onPointerDown={handleScrubPointerDown}
            onMouseMove={handleScrubMove}
            onMouseLeave={() => setHoverTime(null)}
            onKeyDown={(e) => {
              if (video.isLive) return;
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                const next = Math.min(safeDuration, currentTime + 5);
                timeRef.current = next;
                onTimeUpdate(next);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                const prev = Math.max(0, currentTime - 5);
                timeRef.current = prev;
                onTimeUpdate(prev);
              }
            }}
            className="pointer-events-auto relative w-full h-3.5 flex items-center cursor-pointer group/bar touch-none"
          >
            {hoverTime !== null && !video.isLive && (
              <div
                className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black/90 text-white text-[11px] font-medium tabular-nums pointer-events-none shadow"
                style={{ left: `${hoverPercent}%` }}
              >
                {formatDuration(hoverTime)}
              </div>
            )}

            {/* Timeline Track */}
            <div className="w-full h-[3.5px] group-hover/bar:h-[5px] transition-all bg-white/25 rounded-full relative overflow-visible">
              {/* Buffered Range */}
              <div
                className="absolute inset-y-0 left-0 bg-white/45 rounded-full"
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played Progress Range */}
              <div
                data-testid="video-seek-progress"
                className="absolute inset-y-0 left-0 bg-[#FF0000] rounded-full"
                style={{ width: `${progressPct}%` }}
              />
              {/* Red Scrubber Thumb */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-[#FF0000] shadow-md transition-transform group-hover/bar:scale-110"
                style={{ left: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* When minimized in the Mini Player, clicking the video thumbnail area reopens the Watch page */}
      {isMinimized && onExpandFromMini && (
        <button
          type="button"
          data-testid="miniplayer-video-hitarea"
          onClick={onExpandFromMini}
          aria-label="Reopen video on watch page"
          className="absolute inset-0 z-20 w-full h-full cursor-pointer bg-transparent"
        />
      )}
    </div>
  );
}
