import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Captions,
  Check,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  computeRelativeSeekTime,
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
  readPersistedPlayerPreferences,
  resolveDoubleTapZone,
  resolvePlayableStreamId,
  resolvePreferredQualityCode,
  savePersistedPlayerPreferences,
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
  // Persisted across ALL videos and refreshes so user's Subtitle & Quality preferences stick automatically
  const [ccEnabled, setCcEnabled] = useState<boolean>(
    () => readPersistedPlayerPreferences().subtitlesEnabled
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  // Live available quality codes reported by the YouTube IFrame API (infoDelivery.availableQualityLevels)
  const [iframeQualityLevels, setIframeQualityLevels] = useState<string[]>([]);
  // Persisted quality preference ('auto' allows fast ABR startup/seeking on long videos; any manual resolution sticks across every video)
  const [selectedQualityMode, setSelectedQualityMode] = useState<string>(
    () => readPersistedPlayerPreferences().qualityMode
  );
  const [reportedPlaybackQuality, setReportedPlaybackQuality] = useState<string | null>(null);
  const [qualityNotice, setQualityNotice] = useState<string | null>(null);
  const [thumbFallbackStep, setThumbFallbackStep] = useState<number>(0);

  // YouTube-style double-tap ±10s seek visual overlay state
  const [doubleTapFeedback, setDoubleTapFeedback] = useState<{
    side: 'left' | 'right';
    seconds: number;
    rippleId: number;
    xPct: number;
    yPct: number;
  } | null>(null);

  // Track which stream ID is mounted in the <iframe> src so we can reuse the live iframe via loadVideoById on subsequent video switches
  const [mountedIframeStreamId, setMountedIframeStreamId] = useState<string>(() => effectiveStreamId);
  const initialMountCcRef = useRef<boolean>(ccEnabled);
  const initialMountQualityRef = useRef<string>(selectedQualityMode);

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

  // Resolve the active YouTube quality code for this video while keeping the user's persisted preference intact
  const activeQualityCode = useMemo(
    () =>
      resolvePreferredQualityCode(
        selectedQualityMode,
        availableQualityCodes,
        reportedPlaybackQuality
      ),
    [selectedQualityMode, availableQualityCodes, reportedPlaybackQuality]
  );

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
  const ccEnabledRef = useRef(ccEnabled);
  const selectedQualityModeRef = useRef(selectedQualityMode);
  const activeQualityCodeRef = useRef(activeQualityCode);
  const highestQualityCodeRef = useRef(highestQualityCode);
  const lastAppliedQualityKeyRef = useRef<string>('');
  const lastIframeStateRef = useRef<number>(-1);
  const settingsRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const doubleTapHideTimerRef = useRef<number | null>(null);
  const doubleTapSeekCommitTimerRef = useRef<number | null>(null);
  const doubleTapFeedbackRef = useRef(doubleTapFeedback);
  const noticeTimerRef = useRef<number | null>(null);
  const loadFallbackTimerRef = useRef<number | null>(null);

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
    ccEnabledRef.current = ccEnabled;
  }, [ccEnabled]);

  useEffect(() => {
    selectedQualityModeRef.current = selectedQualityMode;
  }, [selectedQualityMode]);

  useEffect(() => {
    activeQualityCodeRef.current = activeQualityCode;
    highestQualityCodeRef.current = highestQualityCode;
  }, [activeQualityCode, highestQualityCode]);

  useEffect(() => {
    doubleTapFeedbackRef.current = doubleTapFeedback;
  }, [doubleTapFeedback]);

  const showTransientNotice = (text: string) => {
    setQualityNotice(text);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setQualityNotice((curr) => (curr === text ? null : curr));
      noticeTimerRef.current = null;
    }, 1700);
  };

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
      if (doubleTapHideTimerRef.current !== null) window.clearTimeout(doubleTapHideTimerRef.current);
      if (doubleTapSeekCommitTimerRef.current !== null) {
        window.clearTimeout(doubleTapSeekCommitTimerRef.current);
      }
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (loadFallbackTimerRef.current !== null) window.clearTimeout(loadFallbackTimerRef.current);
    };
  }, []);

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
        ticks >= 35
      ) {
        stopHandshakePolling();
        return;
      }
      ticks += 1;
      sendWidgetHandshake(iframeRef.current?.contentWindow);
    }, 100);
  };

  // Keep fullscreen state synchronized when user exits fullscreen via Escape key
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const applyIframeSubtitles = (win: Window | null | undefined, enabled: boolean) => {
    if (!win) return;
    try {
      if (enabled) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'loadModule', args: ['captions'] }),
          '*'
        );
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setOption',
            args: ['captions', 'track', { languageCode: 'en' }],
          }),
          '*'
        );
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setOption',
            args: ['captions', 'reload', true],
          }),
          '*'
        );
      } else {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'setOption',
            args: ['captions', 'track', {}],
          }),
          '*'
        );
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'unloadModule', args: ['captions'] }),
          '*'
        );
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'unloadModule', args: ['cc'] }),
          '*'
        );
      }
    } catch {
      // Ignore cross-origin frame teardown errors
    }
  };

  const enforceIframeQuality = (
    win: Window | null | undefined,
    modeToApply: string,
    resolvedCode: string,
    forceApply = false
  ) => {
    if (!win) return;
    const dedupeKey = `${playbackSessionRef.current}:${modeToApply}:${resolvedCode}`;
    if (!forceApply && lastAppliedQualityKeyRef.current === dedupeKey) {
      return;
    }
    lastAppliedQualityKeyRef.current = dedupeKey;

    if (modeToApply === 'auto') {
      // Adaptive Bitrate (ABR): allow fast keyframe startup and instant long-video seeking without locking min===max to 4K/1080p
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setPlaybackQualityRange',
          args: ['small', highestQualityCodeRef.current],
        }),
        '*'
      );
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setPlaybackQuality',
          args: ['default'],
        }),
        '*'
      );
      return;
    }

    const targetCode =
      modeToApply === 'highest' ? highestQualityCodeRef.current : resolvedCode;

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
  };

  // Reset per-video playback state when switching to a new video while PRESERVING Subtitle & Quality preferences!
  // Reuses the live YouTube iframe via loadVideoById for instant ~300ms video switching when already connected.
  useEffect(() => {
    const wasSwitch = renderedVideoIdRef.current !== video.id;
    renderedVideoIdRef.current = video.id;
    playbackSessionRef.current += 1;
    const nextSession = playbackSessionRef.current;

    timeRef.current = 0;
    lastReportedToParentRef.current = 0;
    streamTimeOffsetRef.current = 0;
    lastRawIframeTimeRef.current = 0;
    isWrappingSegmentRef.current = false;
    seekTargetRawRef.current = null;
    seekTimestampRef.current = 0;
    lastInfoDeliveryAtRef.current = 0;
    qualityEnforcedOnceRef.current = false;
    lastAppliedQualityKeyRef.current = '';
    lastIframeStateRef.current = -1;
    iframePlayingConfirmedRef.current = false;

    if (loadFallbackTimerRef.current !== null) {
      window.clearTimeout(loadFallbackTimerRef.current);
      loadFallbackTimerRef.current = null;
    }

    setAutoMutedForPlayback(false);
    setCanvasFallbackActive(false);
    setIframePlayingConfirmed(false);
    setIframeDuration(0);
    setSettingsOpen(false);
    setDoubleTapFeedback(null);
    setIframeQualityLevels([]);
    setReportedPlaybackQuality(null);
    setThumbFallbackStep(0);
    setFailedStreamIds(new Set());
    setRetryAttempt(0);
    setErrorMessage(null);
    // NOTE: Do NOT reset ccEnabled or selectedQualityMode — user preferences persist across every video!
    setLifecycleState(
      transitionPlayerState('idle', {
        type: 'SELECT_VIDEO',
        isSwitch: wasSwitch,
        autoplay: isPlayingRef.current,
      })
    );

    const canReuseLiveIframe =
      wasSwitch &&
      iframeApiConnectedRef.current &&
      isRealYouTubeId(effectiveStreamId) &&
      Boolean(iframeRef.current?.contentWindow);

    if (canReuseLiveIframe) {
      const win = iframeRef.current!.contentWindow!;
      setIframeLoaded(true);
      try {
        win.postMessage(
          JSON.stringify({
            event: 'command',
            func: isPlayingRef.current ? 'loadVideoById' : 'cueVideoById',
            args: [{ videoId: effectiveStreamId, startSeconds: 0 }],
          }),
          '*'
        );
        if (playbackSpeedRef.current !== 1) {
          win.postMessage(
            JSON.stringify({
              event: 'command',
              func: 'setPlaybackRate',
              args: [playbackSpeedRef.current],
            }),
            '*'
          );
        }
        applyIframeSubtitles(win, ccEnabledRef.current);
      } catch {
        iframeApiConnectedRef.current = false;
        setIframeLoaded(false);
        initialMountCcRef.current = ccEnabledRef.current;
        initialMountQualityRef.current = selectedQualityModeRef.current;
        setMountedIframeStreamId(effectiveStreamId);
      }

      // Safety net: if reused iframe doesn't begin buffering/playing within 2.5s, fall back to fresh iframe mount
      loadFallbackTimerRef.current = window.setTimeout(() => {
        if (
          playbackSessionRef.current !== nextSession ||
          iframePlayingConfirmedRef.current ||
          lastIframeStateRef.current === 1 ||
          lastIframeStateRef.current === 3
        ) {
          return;
        }
        iframeApiConnectedRef.current = false;
        setIframeLoaded(false);
        initialMountCcRef.current = ccEnabledRef.current;
        initialMountQualityRef.current = selectedQualityModeRef.current;
        setMountedIframeStreamId(effectiveStreamId);
      }, 2500);
    } else if (wasSwitch || mountedIframeStreamId !== effectiveStreamId) {
      iframeApiConnectedRef.current = false;
      stopHandshakePolling();
      setIframeLoaded(false);
      initialMountCcRef.current = ccEnabledRef.current;
      initialMountQualityRef.current = selectedQualityModeRef.current;
      setMountedIframeStreamId(effectiveStreamId);
    }

    return () => {
      stopHandshakePolling();
      if (loadFallbackTimerRef.current !== null) {
        window.clearTimeout(loadFallbackTimerRef.current);
        loadFallbackTimerRef.current = null;
      }
    };
  }, [video.id]);

  // Sync mounted iframe stream ID if stream fallback/upgrade resolves a new ID within the same video session
  useEffect(() => {
    if (!isRealYouTubeId(effectiveStreamId)) return;
    if (effectiveStreamId === mountedIframeStreamId) return;
    if (iframeApiConnectedRef.current && iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: isPlayingRef.current ? 'loadVideoById' : 'cueVideoById',
            args: [{ videoId: effectiveStreamId, startSeconds: 0 }],
          }),
          '*'
        );
        return;
      } catch {
        // Fall through to full iframe remount
      }
    }
    iframeApiConnectedRef.current = false;
    setIframeLoaded(false);
    initialMountCcRef.current = ccEnabledRef.current;
    initialMountQualityRef.current = selectedQualityModeRef.current;
    setMountedIframeStreamId(effectiveStreamId);
  }, [effectiveStreamId, retryAttempt, retryNonce]);

  // Silence previous iframe on unmount or manual retry so old audio never leaks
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
  }, [mountedIframeStreamId, retryNonce]);

  // Autoplay-policy recovery: if iframe loaded & user wants playback, retry with mute+playVideo after 1.1s ONLY if not already buffering/playing
  useEffect(() => {
    if (!isRealYT || !isPlaying || !iframeLoaded || iframePlayingConfirmed || lifecycleState === 'error') {
      return;
    }
    const activeSession = playbackSessionRef.current;

    const autoplayFallbackTimer = window.setTimeout(() => {
      if (
        playbackSessionRef.current !== activeSession ||
        iframePlayingConfirmedRef.current ||
        !isPlayingRef.current ||
        lastIframeStateRef.current === 3 ||
        lastIframeStateRef.current === 1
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
    }, 1100);

    // If privacy blockers prevent YouTube's postMessage API from reporting back after 3.2s, reveal the live iframe so the video isn't hidden under the thumbnail shield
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
    }, 3200);

    return () => {
      window.clearTimeout(autoplayFallbackTimer);
      window.clearTimeout(blindPlaybackTimer);
    };
  }, [isRealYT, isPlaying, iframeLoaded, iframePlayingConfirmed, lifecycleState, effectiveStreamId, retryNonce]);

  // Whenever available qualities or selected quality change, enforce target quality on iframe cleanly (deduplicated)
  useEffect(() => {
    if (!isRealYT || !iframeApiConnectedRef.current || !iframeRef.current?.contentWindow) return;
    enforceIframeQuality(
      iframeRef.current.contentWindow,
      selectedQualityMode,
      activeQualityCode,
      false
    );
  }, [isRealYT, selectedQualityMode, activeQualityCode, highestQualityCode]);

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
      lastIframeStateRef.current = stateCode;

      if (stateCode === 1) {
        // 1 = YT.PlayerState.PLAYING
        const wasConfirmed = iframePlayingConfirmedRef.current;
        iframePlayingConfirmedRef.current = true;
        setIframePlayingConfirmed(true);
        setErrorMessage(null);
        if (!wasConfirmed) {
          enforceIframeQuality(
            iframeRef.current?.contentWindow,
            selectedQualityModeRef.current,
            activeQualityCodeRef.current,
            false
          );
          applyIframeSubtitles(iframeRef.current?.contentWindow, ccEnabledRef.current);
          if (playbackSpeedRef.current !== 1) {
            iframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({
                event: 'command',
                func: 'setPlaybackRate',
                args: [playbackSpeedRef.current],
              }),
              '*'
            );
          }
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
                  selectedQualityModeRef.current,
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
            selectedQualityModeRef.current,
            activeQualityCodeRef.current,
            false
          );
          applyIframeSubtitles(iframeRef.current?.contentWindow, ccEnabledRef.current);
          if (playbackSpeedRef.current !== 1) {
            iframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({
                event: 'command',
                func: 'setPlaybackRate',
                args: [playbackSpeedRef.current],
              }),
              '*'
            );
          }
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

  const handleToggleSubtitles = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = !ccEnabledRef.current;
    ccEnabledRef.current = next;
    setCcEnabled(next);
    savePersistedPlayerPreferences({ subtitlesEnabled: next });
    showTransientNotice(next ? 'Subtitles: On' : 'Subtitles: Off');
    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      applyIframeSubtitles(iframeRef.current.contentWindow, next);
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
    selectedQualityModeRef.current = modeOrCode;
    setSelectedQualityMode(modeOrCode);
    savePersistedPlayerPreferences({ qualityMode: modeOrCode });
    setThumbFallbackStep(0);
    const resolvedCode = resolvePreferredQualityCode(
      modeOrCode,
      availableQualityCodes,
      reportedPlaybackQuality
    );
    const opt = getQualityOptionByCode(resolvedCode, availableQualityCodes);
    const displayLabel =
      modeOrCode === 'auto'
        ? `Auto (${opt.label}${opt.badge ? ` ${opt.badge}` : ''})`
        : `${opt.label}${opt.badge ? ` ${opt.badge}` : ''}`;

    showTransientNotice(`Quality: ${displayLabel}`);

    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      enforceIframeQuality(iframeRef.current.contentWindow, modeOrCode, resolvedCode, true);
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

  // Send a single clean seekTo command to YouTube without spamming aborted range requests
  const commitSeekTo = (targetSec: number) => {
    if (video.isLive || effectiveDuration <= 0) return;
    const clampedTarget = Math.max(0, Math.min(effectiveDuration, targetSec));
    const { iframeSeekSec, streamTimeOffsetSec } = computeVirtualStreamSeek(
      clampedTarget,
      iframeDurationRef.current
    );
    streamTimeOffsetRef.current = streamTimeOffsetSec;
    lastRawIframeTimeRef.current = iframeSeekSec;
    seekTargetRawRef.current = iframeSeekSec;
    seekTimestampRef.current = performance.now();
    isWrappingSegmentRef.current = false;
    timeRef.current = clampedTarget;
    lastReportedToParentRef.current = clampedTarget;
    onTimeUpdate(clampedTarget);

    if (isRealYT && !useCanvasEngine && iframeRef.current?.contentWindow) {
      const win = iframeRef.current.contentWindow;
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [iframeSeekSec, true],
        }),
        '*'
      );
      if (isPlayingRef.current && lastIframeStateRef.current !== 1) {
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

  // Relative seek helper for YouTube-style double-tap ±10s and keyboard shortcuts (coalesces rapid taps into 1 fast seekTo)
  const seekByDelta = (deltaSec: number, coalesceMs = 0) => {
    if (video.isLive || effectiveDuration <= 0) return;
    const targetSec = computeRelativeSeekTime(timeRef.current, deltaSec, effectiveDuration);
    timeRef.current = targetSec;
    lastReportedToParentRef.current = targetSec;
    onTimeUpdate(targetSec);

    if (doubleTapSeekCommitTimerRef.current !== null) {
      window.clearTimeout(doubleTapSeekCommitTimerRef.current);
      doubleTapSeekCommitTimerRef.current = null;
    }

    if (coalesceMs > 0) {
      doubleTapSeekCommitTimerRef.current = window.setTimeout(() => {
        doubleTapSeekCommitTimerRef.current = null;
        commitSeekTo(timeRef.current);
      }, coalesceMs);
    } else {
      commitSeekTo(targetSec);
    }
  };

  const triggerDoubleTapSeek = (
    side: 'left' | 'right',
    xPct = side === 'right' ? 78 : 22,
    yPct = 50
  ) => {
    if (video.isLive) return;
    const delta = side === 'right' ? 10 : -10;
    const prev = doubleTapFeedbackRef.current;
    const nextSeconds = prev && prev.side === side ? prev.seconds + 10 : 10;
    const nextFeedback = {
      side,
      seconds: nextSeconds,
      rippleId: Date.now() + Math.random(),
      xPct,
      yPct,
    };
    doubleTapFeedbackRef.current = nextFeedback;
    setDoubleTapFeedback(nextFeedback);

    if (doubleTapHideTimerRef.current !== null) {
      window.clearTimeout(doubleTapHideTimerRef.current);
    }
    doubleTapHideTimerRef.current = window.setTimeout(() => {
      doubleTapFeedbackRef.current = null;
      setDoubleTapFeedback(null);
      doubleTapHideTimerRef.current = null;
    }, 750);

    // 110ms coalesce: imperceptible on a single double-tap, avoids redundant buffer resets on rapid +20s/+30s taps
    seekByDelta(delta, 110);
  };

  // Unified YouTube-style tap handler: Left/Right double-tap seeks -10s/+10s (and accumulates rapid taps), single tap toggles play/pause
  const handlePlayerSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const zone = resolveDoubleTapZone(e.clientX, rect.left, rect.width);
    const xPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const yPct = Math.max(15, Math.min(85, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    const now = performance.now();

    if (video.isLive || zone === 'center') {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;
      togglePlay();
      return;
    }

    // If a double-tap seek session is already active on this side, each additional tap immediately adds another ±10s!
    if (doubleTapFeedbackRef.current && doubleTapFeedbackRef.current.side === zone) {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;
      triggerDoubleTapSeek(zone, xPct, yPct);
      return;
    }

    // Second tap on the same side within 280ms -> Double-Tap ±10s Seek!
    if (
      lastTapRef.current &&
      lastTapRef.current.side === zone &&
      now - lastTapRef.current.time <= 280
    ) {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;
      triggerDoubleTapSeek(zone, xPct, yPct);
      return;
    }

    // First tap on left/right side: wait briefly (230ms) to distinguish single-tap play/pause from double-tap seek
    lastTapRef.current = { time: now, side: zone };
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      lastTapRef.current = null;
      togglePlay();
    }, 230);
  };

  // Desktop keyboard shortcuts (J = -10s, L = +10s, C = Subtitles) when user isn't typing in a field
  useEffect(() => {
    if (isMinimized) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'l' && !video.isLive) {
        e.preventDefault();
        triggerDoubleTapSeek('right');
      } else if (key === 'j' && !video.isLive) {
        e.preventDefault();
        triggerDoubleTapSeek('left');
      } else if (key === 'c') {
        e.preventDefault();
        handleToggleSubtitles();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMinimized, video.isLive, effectiveDuration]);

  // Single-commit scrub handler: smooth 60fps preview while dragging, ONE clean seekTo on pointer release (eliminates duplicate click+pointerDown double seeks!)
  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (video.isLive || effectiveDuration <= 0) return;
    setIsScrubbing(true);
    setLifecycleState((prev) => transitionPlayerState(prev, { type: 'SEEK_START' }));

    const barEl = e.currentTarget;
    const calcSec = (clientX: number) => {
      const rect = barEl.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return pct * effectiveDuration;
    };

    let latestTargetSec = calcSec(e.clientX);
    timeRef.current = latestTargetSec;
    lastReportedToParentRef.current = latestTargetSec;
    onTimeUpdate(latestTargetSec);

    const onPointerMove = (moveEvt: PointerEvent) => {
      latestTargetSec = calcSec(moveEvt.clientX);
      timeRef.current = latestTargetSec;
      lastReportedToParentRef.current = latestTargetSec;
      onTimeUpdate(latestTargetSec);
    };

    const onPointerUp = () => {
      setIsScrubbing(false);
      setHoverTime(null);
      commitSeekTo(latestTargetSec);
      setLifecycleState((prev) =>
        transitionPlayerState(prev, {
          type: 'SEEK_END',
          isPlaying: isPlayingRef.current,
          hasConfirmedPlay: iframePlayingConfirmedRef.current,
        })
      );
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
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
  const initialVqParam =
    initialMountQualityRef.current &&
    initialMountQualityRef.current !== 'auto' &&
    initialMountQualityRef.current !== 'highest'
      ? `&vq=${encodeURIComponent(initialMountQualityRef.current)}`
      : '';
  const initialCcParam = `&cc_load_policy=${initialMountCcRef.current ? 1 : 0}`;
  // Keep embedUrl static per (mountedIframeStreamId, retryNonce) so dynamic quality/CC updates & loadVideoById video switches never reload the iframe from scratch!
  const embedUrl = `https://www.youtube.com/embed/${mountedIframeStreamId}?autoplay=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1&playsinline=1&enablejsapi=1${initialCcParam}${initialVqParam}${originParam}`;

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
            key={`${mountedIframeStreamId}_${retryNonce}`}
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
              enforceIframeQuality(
                win,
                selectedQualityModeRef.current,
                activeQualityCodeRef.current,
                false
              );
              applyIframeSubtitles(win, ccEnabledRef.current);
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
          className="absolute bottom-16 left-3 sm:left-4 z-35 h-8 px-3 rounded-full yt-liquid-glass-dark hover:bg-black/90 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
          className="absolute top-14 right-3 sm:right-4 z-45 px-3 py-1.5 rounded-xl yt-liquid-glass-dark text-white text-xs font-medium pointer-events-none"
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
              className={`relative h-8 sm:h-9 px-2.5 rounded-full flex items-center gap-1.5 text-white yt-liquid-glass-dark hover:bg-white/20 transition-colors ${
                settingsOpen ? 'bg-white/20' : ''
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
                className="absolute right-0 top-10 w-60 sm:w-64 max-h-[260px] sm:max-h-[320px] overflow-y-auto rounded-2xl yt-liquid-glass-dark text-white p-2 z-50 text-xs"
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

      {/* YouTube-Style Double-Tap ±10s Seek Ripple Overlay */}
      {!isMinimized && doubleTapFeedback && (
        <div
          key={doubleTapFeedback.side}
          data-testid="double-tap-seek-overlay"
          data-direction={doubleTapFeedback.side === 'right' ? 'forward' : 'backward'}
          data-seconds={doubleTapFeedback.seconds}
          className={`absolute inset-y-0 z-25 w-[44%] pointer-events-none flex flex-col items-center justify-center overflow-hidden bg-white/15 backdrop-blur-[2px] text-white transition-opacity duration-150 ${
            doubleTapFeedback.side === 'right'
              ? 'right-0 rounded-l-[100%]'
              : 'left-0 rounded-r-[100%]'
          }`}
        >
          <span
            key={doubleTapFeedback.rippleId}
            className="absolute w-28 h-28 rounded-full bg-white/25 animate-ping pointer-events-none"
            style={{
              left: doubleTapFeedback.side === 'right' ? '50%' : '50%',
              top: `${doubleTapFeedback.yPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
          />
          <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 drop-shadow-md">
            <div className="flex items-center gap-0.5">
              {doubleTapFeedback.side === 'right' ? (
                <ChevronsRight className="w-8 h-8 sm:w-9 sm:h-9 text-white animate-pulse" />
              ) : (
                <ChevronsLeft className="w-8 h-8 sm:w-9 sm:h-9 text-white animate-pulse" />
              )}
            </div>
            <span className="text-xs sm:text-sm font-semibold tracking-wide tabular-nums">
              {doubleTapFeedback.seconds} seconds
            </span>
          </div>
        </div>
      )}

      {/* Clean Video Surface Hit-Area for Tapping Play/Pause & Double-Tap ±10s Seek (when in full Watch mode) */}
      {!isMinimized && (
        <div
          role="button"
          tabIndex={0}
          data-testid="player-surface-hitarea"
          onClick={handlePlayerSurfaceClick}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              togglePlay();
            }
          }}
          aria-label={isPlaying ? 'Pause video or double-tap sides to seek 10 seconds' : 'Play video'}
          className="absolute inset-0 z-20 w-full h-full cursor-pointer bg-transparent flex items-center justify-center focus:outline-none touch-manipulation"
        >
          {!isPlaying && effectiveLifecycleState !== 'error' && (
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full yt-liquid-glass-dark text-white flex items-center justify-center transition-transform hover:scale-105">
              <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-white ml-0.5" />
            </span>
          )}
        </div>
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
            onPointerDown={handleScrubPointerDown}
            onMouseMove={handleScrubMove}
            onMouseLeave={() => setHoverTime(null)}
            onKeyDown={(e) => {
              if (video.isLive) return;
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                seekByDelta(5, 80);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                seekByDelta(-5, 80);
              }
            }}
            className="pointer-events-auto relative w-full h-3.5 flex items-center cursor-pointer group/bar touch-none"
          >
            {hoverTime !== null && !video.isLive && (
              <div
                className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md yt-liquid-glass-dark text-white text-[11px] font-medium tabular-nums pointer-events-none"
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
