import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  MessageSquare,
  MoreVertical,
  Pause,
  Play,
  Settings,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon } from './YouTubeIcons';
import {
  deriveAvailableQualities,
  formatCompactCount,
  getHighestQualityCode,
  getQualityOptionByCode,
  getQualityOptionsForCodes,
  isRealYouTubeId,
  normalizeQualityCode,
} from '../utils/youtubeLogic';
import type { Channel, ReactionType, ShortItem } from '../types/youtube';

interface ShortsViewProps {
  shorts: ShortItem[];
  activeShortId: string | null;
  onSelectShort: (id: string) => void;
  channels: Channel[];
  subscribedChannelIds: string[];
  onToggleSubscribe: (channelId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onShareShort: (shortId: string) => void;
  onReport: () => void;
}

export function ShortsView({
  shorts,
  activeShortId,
  onSelectShort,
  channels,
  subscribedChannelIds,
  onToggleSubscribe,
  onOpenChannel,
  onShareShort,
  onReport,
}: ShortsViewProps) {
  const initialIdx = activeShortId ? Math.max(0, shorts.findIndex((s) => s.id === activeShortId)) : 0;
  const [index, setIndex] = useState(initialIdx);
  const [isPlaying, setIsPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reactions, setReactions] = useState<Record<string, ReactionType>>({});
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shortComments, setShortComments] = useState<Record<string, { id: string; user: string; text: string }[]>>({});
  const [commentInput, setCommentInput] = useState('');
  const [loadedShortIds, setLoadedShortIds] = useState<Record<string, boolean>>({});
  const [playingShortIds, setPlayingShortIds] = useState<Record<string, boolean>>({});
  const [shortErrorFallbackIds, setShortErrorFallbackIds] = useState<Record<string, boolean>>({});
  const [shortQualityLevelsMap, setShortQualityLevelsMap] = useState<Record<string, string[]>>({});
  const [selectedShortQualityMode, setSelectedShortQualityMode] = useState<string>('highest');
  const [shortQualityMenuOpen, setShortQualityMenuOpen] = useState(false);
  const [shortQualityNotice, setShortQualityNotice] = useState<string | null>(null);
  const [shortThumbFallback, setShortThumbFallback] = useState<Record<string, number>>({});
  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const connectedShortIdsRef = useRef<Record<string, boolean>>({});
  const handshakeTimersRef = useRef<Record<string, number>>({});
  const qualityMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeShortId && shorts.length > 0) {
      const idx = shorts.findIndex((s) => s.id === activeShortId);
      if (idx >= 0) setIndex(idx);
    }
  }, [activeShortId, shorts]);

  const currentShort = shorts[index] || shorts[0];

  const availableQualityCodes = useMemo(() => {
    if (!currentShort) return ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
    const liveLevels = shortQualityLevelsMap[currentShort.id];
    return deriveAvailableQualities({
      title: currentShort.title,
      iframeLevels:
        Array.isArray(liveLevels) && liveLevels.length > 0
          ? liveLevels
          : currentShort.availableQualities,
    });
  }, [currentShort, shortQualityLevelsMap]);

  const qualityOptions = useMemo(
    () => getQualityOptionsForCodes(availableQualityCodes),
    [availableQualityCodes]
  );

  const highestQualityCode = useMemo(
    () => getHighestQualityCode(availableQualityCodes),
    [availableQualityCodes]
  );

  const activeQualityCode = useMemo(() => {
    if (selectedShortQualityMode === 'highest' || selectedShortQualityMode === 'auto') {
      return highestQualityCode;
    }
    return availableQualityCodes.includes(selectedShortQualityMode)
      ? selectedShortQualityMode
      : highestQualityCode;
  }, [selectedShortQualityMode, availableQualityCodes, highestQualityCode]);

  const activeQualityOption = useMemo(
    () => getQualityOptionByCode(activeQualityCode, availableQualityCodes),
    [activeQualityCode, availableQualityCodes]
  );

  const activeQualityCodeRef = useRef(activeQualityCode);
  useEffect(() => {
    activeQualityCodeRef.current = activeQualityCode;
  }, [activeQualityCode]);

  const enforceShortIframeQuality = (
    win: Window | null | undefined,
    code: string,
    flushBuffer = false
  ) => {
    if (!win) return;
    const targetCode = code === 'auto' || code === 'highest' ? highestQualityCode : code;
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
    if (flushBuffer) {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [0, true],
        }),
        '*'
      );
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'playVideo',
          args: [],
        }),
        '*'
      );
    }
  };

  // Close Short quality menu when clicking outside
  useEffect(() => {
    if (!shortQualityMenuOpen) return;
    const handleDocClick = (e: MouseEvent) => {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(e.target as Node)) {
        setShortQualityMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [shortQualityMenuOpen]);

  // Listen to YouTube IFrame API events from Short iframes so we track playing state and availableQualityLevels
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      const matchedEntry = Object.entries(iframeRefs.current).find(
        ([, frame]) => frame && frame.contentWindow === event.source
      );
      if (!matchedEntry) return;
      const [shortId, frame] = matchedEntry;

      try {
        const data = JSON.parse(event.data);
        connectedShortIdsRef.current[shortId] = true;
        if (handshakeTimersRef.current[shortId]) {
          window.clearInterval(handshakeTimersRef.current[shortId]);
          delete handshakeTimersRef.current[shortId];
        }

        if (data.event === 'infoDelivery' && data.info) {
          if (
            Array.isArray(data.info.availableQualityLevels) &&
            data.info.availableQualityLevels.length > 0
          ) {
            const levels = data.info.availableQualityLevels
              .map((lvl: string) => normalizeQualityCode(lvl))
              .filter((lvl: string | null): lvl is string => Boolean(lvl));
            if (levels.length > 0) {
              setShortQualityLevelsMap((prev) =>
                prev[shortId]?.join(',') === levels.join(',')
                  ? prev
                  : { ...prev, [shortId]: levels }
              );
              enforceShortIframeQuality(frame?.contentWindow, activeQualityCodeRef.current, false);
            }
          }
          if (typeof data.info.playerState === 'number') {
            const activelyPlaying = data.info.playerState === 1;
            if (activelyPlaying) {
              enforceShortIframeQuality(frame?.contentWindow, activeQualityCodeRef.current, false);
            }
            setPlayingShortIds((prev) =>
              prev[shortId] === activelyPlaying ? prev : { ...prev, [shortId]: activelyPlaying }
            );
          }
          if (typeof data.info.currentTime === 'number' && data.info.currentTime > 0.08) {
            setPlayingShortIds((prev) => (prev[shortId] ? prev : { ...prev, [shortId]: true }));
          }
        } else if (data.event === 'onStateChange' && typeof data.info === 'number') {
          const activelyPlaying = data.info === 1;
          if (activelyPlaying) {
            enforceShortIframeQuality(frame?.contentWindow, activeQualityCodeRef.current, false);
          }
          setPlayingShortIds((prev) =>
            prev[shortId] === activelyPlaying ? prev : { ...prev, [shortId]: activelyPlaying }
          );
        } else if (data.event === 'onReady') {
          enforceShortIframeQuality(frame?.contentWindow, activeQualityCodeRef.current, false);
          if (shortId === currentShort?.id) {
            frame?.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
              '*'
            );
          }
        } else if (data.event === 'onError') {
          setShortErrorFallbackIds((prev) => ({ ...prev, [shortId]: true }));
          setLoadedShortIds((prev) => ({ ...prev, [shortId]: true }));
          setPlayingShortIds((prev) => ({ ...prev, [shortId]: true }));
        }
      } catch {
        // Ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      Object.values(handshakeTimersRef.current).forEach((t) => window.clearInterval(t));
      handshakeTimersRef.current = {};
    };
  }, [currentShort?.id]);

  // Preload & decode adjacent Short thumbnails for 0ms visual switching
  useEffect(() => {
    if (!shorts.length) return;
    const slice = shorts.slice(Math.max(0, index - 1), index + 5);
    for (const s of slice) {
      if (s?.thumbnail) {
        const img = new Image();
        img.src = s.thumbnail;
      }
    }
  }, [index, shorts]);

  // Instant postMessage play/pause and quality synchronization across pre-buffered Short iframes
  useEffect(() => {
    if (!currentShort) return;
    setProgress(0);
    setIsPlaying(true);
    setShortQualityMenuOpen(false);

    Object.entries(iframeRefs.current).forEach(([id, frame]) => {
      const win = frame?.contentWindow;
      if (!win) return;
      if (id === currentShort.id) {
        enforceShortIframeQuality(win, activeQualityCodeRef.current, false);
        win.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }), '*');
        win.postMessage(
          JSON.stringify({ event: 'command', func: muted ? 'mute' : 'unMute', args: [] }),
          '*'
        );
        win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
      } else {
        win.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
        win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
      }
    });

    const activeId = currentShort.id;
    let alreadyConfirmed = false;
    const muteFallbackTimer = window.setTimeout(() => {
      setPlayingShortIds((curr) => {
        alreadyConfirmed = Boolean(curr[activeId]);
        return curr;
      });
      if (alreadyConfirmed) return;
      const frame = iframeRefs.current[activeId];
      if (!frame?.contentWindow) return;
      setMuted(true);
      frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
      frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
    }, 1800);

    const blindRevealTimer = window.setTimeout(() => {
      if (connectedShortIdsRef.current[activeId]) return;
      setLoadedShortIds((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: true }));
      setPlayingShortIds((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: true }));
    }, 3800);

    return () => {
      window.clearTimeout(muteFallbackTimer);
      window.clearTimeout(blindRevealTimer);
    };
  }, [currentShort?.id]);

  // Sync mute state to active Short iframe without resetting playback position
  useEffect(() => {
    if (!currentShort) return;
    const win = iframeRefs.current[currentShort.id]?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func: muted ? 'mute' : 'unMute', args: [] }),
      '*'
    );
  }, [muted, currentShort?.id]);

  const isCurrentShortActivelyPlaying = Boolean(
    currentShort && loadedShortIds[currentShort.id] && playingShortIds[currentShort.id]
  );

  useEffect(() => {
    if (!currentShort || !isPlaying || !isCurrentShortActivelyPlaying) return;
    const interval = setInterval(() => {
      setProgress((p) => (p >= 100 ? 0 : p + 100 / (Math.max(10, currentShort.durationSeconds) * 5)));
    }, 200);
    return () => clearInterval(interval);
  }, [isPlaying, isCurrentShortActivelyPlaying, currentShort?.durationSeconds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!currentShort) {
    return (
      <div className="min-h-[calc(100vh-108px)] md:min-h-[calc(100vh-56px)] flex items-center justify-center px-4">
        <div
          data-testid="shorts-skeleton-shimmer"
          className="h-[calc(100vh-140px)] max-h-[780px] aspect-[9/16] rounded-2xl yt-shimmer flex items-end p-5"
        >
          <div className="w-full space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-black/10 dark:bg-white/10" />
              <div className="h-4 w-28 rounded bg-black/10 dark:bg-white/10" />
            </div>
            <div className="h-4 w-4/5 rounded bg-black/10 dark:bg-white/10" />
            <div className="h-3 w-3/5 rounded bg-black/10 dark:bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  const channel: Channel = channels.find((c) => c.id === currentShort.channelId) || {
    id: currentShort.channelId,
    name: currentShort.channelName || 'YouTube Creator',
    handle: currentShort.channelHandle || '@creator',
    verified: Boolean(currentShort.channelVerified),
    subscribers: 0,
    avatarUrl: currentShort.channelAvatar,
    avatarBg: '#18181b',
    avatarText: (currentShort.channelName || 'YT').slice(0, 2).toUpperCase(),
    avatarAccent: '#ef4444',
    bannerGradient: 'from-zinc-900 to-neutral-900',
    description: '',
    joinedDate: '',
    totalViews: '',
  };

  const isSubscribed = subscribedChannelIds.includes(channel.id);
  const reaction = reactions[currentShort.id] || null;
  const isRealShort = isRealYouTubeId(currentShort.id);

  const handleTogglePlay = () => {
    setIsPlaying((prev) => {
      const next = !prev;
      const activeFrame = iframeRefs.current[currentShort.id];
      if (isRealShort && activeFrame?.contentWindow) {
        activeFrame.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: next ? 'playVideo' : 'pauseVideo',
            args: [],
          }),
          '*'
        );
      }
      return next;
    });
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      const activeFrame = iframeRefs.current[currentShort.id];
      if (isRealShort && activeFrame?.contentWindow) {
        activeFrame.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: next ? 'mute' : 'unMute',
            args: [],
          }),
          '*'
        );
      }
      return next;
    });
  };

  const handleSelectShortQuality = (modeOrCode: string) => {
    setSelectedShortQualityMode(modeOrCode);
    const targetCode = modeOrCode === 'auto' ? highestQualityCode : modeOrCode;
    const opt = getQualityOptionByCode(targetCode, availableQualityCodes);
    const displayLabel =
      modeOrCode === 'auto'
        ? `Auto (${opt.label}${opt.badge ? ` ${opt.badge}` : ''})`
        : `${opt.label}${opt.badge ? ` ${opt.badge}` : ''}`;

    setShortQualityNotice(`Quality: ${displayLabel}`);
    setTimeout(() => {
      setShortQualityNotice((curr) => (curr === `Quality: ${displayLabel}` ? null : curr));
    }, 1800);

    const activeFrame = iframeRefs.current[currentShort.id];
    if (isRealShort && activeFrame?.contentWindow) {
      enforceShortIframeQuality(activeFrame.contentWindow, targetCode, true);
    }
  };

  const goPrev = () => {
    if (index > 0) {
      const nextIdx = index - 1;
      setIndex(nextIdx);
      onSelectShort(shorts[nextIdx].id);
    }
  };

  const goNext = () => {
    if (index < shorts.length - 1) {
      const nextIdx = index + 1;
      setIndex(nextIdx);
      onSelectShort(shorts[nextIdx].id);
    }
  };

  const toggleReaction = (target: 'like' | 'dislike') => {
    setReactions((prev) => ({
      ...prev,
      [currentShort.id]: prev[currentShort.id] === target ? null : target,
    }));
  };

  const likesCount = currentShort.likes + (reaction === 'like' ? 1 : 0);
  const activeComments = shortComments[currentShort.id] || [];

  const handleAddShortComment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentInput.trim();
    if (!trimmed) return;
    setShortComments((prev) => ({
      ...prev,
      [currentShort.id]: [
        { id: `sc_${Date.now()}`, user: 'You', text: trimmed },
        ...(prev[currentShort.id] || []),
      ],
    }));
    setCommentInput('');
  };

  // Pre-buffer window: [index - 1, index, index + 1] so Next/Prev Short is already loaded in DOM (0ms switch)
  const bufferedShorts = shorts.filter((_, sIdx) => Math.abs(sIdx - index) <= 1);

  const fallbackStep = shortThumbFallback[currentShort.id] || 0;
  const shortShieldThumb = !isRealShort
    ? currentShort.thumbnail
    : activeQualityOption.resolution <= 240
    ? `https://i.ytimg.com/vi/${currentShort.id}/mqdefault.jpg`
    : activeQualityOption.resolution <= 480
    ? `https://i.ytimg.com/vi/${currentShort.id}/hqdefault.jpg`
    : fallbackStep === 0
    ? `https://i.ytimg.com/vi/${currentShort.id}/maxresdefault.jpg`
    : fallbackStep === 1
    ? `https://i.ytimg.com/vi/${currentShort.id}/oardefault.jpg`
    : currentShort.thumbnail;

  const shortQualityFilterClass =
    activeQualityOption.resolution <= 144
      ? 'blur-[1.5px] contrast-95'
      : activeQualityOption.resolution <= 240
      ? 'blur-[0.8px]'
      : activeQualityOption.resolution <= 360
      ? 'blur-[0.35px]'
      : '';

  return (
    <div className="min-h-[calc(100vh-108px)] md:min-h-[calc(100vh-56px)] flex items-center justify-center px-3 sm:px-4 py-3 md:py-4 relative">
      <div className="flex items-end gap-3 sm:gap-4">
        {/* Vertical 9:16 Short Frame */}
        <div
          data-testid="shorts-player-container"
          data-active-quality={activeQualityOption.label}
          className="relative h-[calc(100vh-136px)] md:h-[calc(100vh-96px)] max-h-[820px] min-h-[440px] aspect-[9/16] max-w-[calc(100vw-88px)] rounded-2xl overflow-hidden bg-black shadow-2xl select-none"
        >
          {/* Instant 0ms High-Resolution Vertical Frame (eliminates any startup black screen and shields paused state from iframe overlays) */}
          <img
            src={shortShieldThumb}
            alt={currentShort.title}
            referrerPolicy="no-referrer"
            onClick={handleTogglePlay}
            onError={() =>
              setShortThumbFallback((prev) => ({
                ...prev,
                [currentShort.id]: Math.min(2, (prev[currentShort.id] || 0) + 1),
              }))
            }
            className={`absolute inset-0 w-full h-full object-cover cursor-pointer transition-transform duration-500 ${
              isPlaying ? 'scale-[1.035]' : 'scale-100'
            } ${shortQualityFilterClass}`}
          />

          {/* Pre-buffered Short Iframes (current + adjacent next/prev) with 200% internal high-DPI viewport so Shorts never drop to 480p */}
          {bufferedShorts.map((sItem) => {
            if (!isRealYouTubeId(sItem.id)) return null;
            const isActive = sItem.id === currentShort.id;
            const isActivelyPlaying = Boolean(loadedShortIds[sItem.id] && playingShortIds[sItem.id]);
            const originParam =
              typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
            const embedSrc = `https://www.youtube.com/embed/${sItem.id}?autoplay=1&loop=1&playlist=${sItem.id}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&controls=0&iv_load_policy=3&fs=0&disablekb=1&vq=${highestQualityCode}${originParam}`;

            return (
              <iframe
                key={sItem.id}
                ref={(el) => {
                  iframeRefs.current[sItem.id] = el;
                }}
                src={embedSrc}
                title={sItem.title}
                data-testid={isActive ? 'shorts-embed-iframe' : 'shorts-preload-iframe'}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                tabIndex={-1}
                onLoad={(e) => {
                  setLoadedShortIds((prev) => ({ ...prev, [sItem.id]: true }));
                  const win = e.currentTarget.contentWindow;
                  if (!win) return;
                  const sendShortHandshake = () => {
                    const targetWin = iframeRefs.current[sItem.id]?.contentWindow;
                    if (!targetWin) return;
                    targetWin.postMessage(
                      JSON.stringify({ event: 'listening', id: sItem.id, channel: 'widget' }),
                      '*'
                    );
                    for (const evtName of ['onReady', 'onStateChange', 'onPlaybackQualityChange', 'onError']) {
                      targetWin.postMessage(
                        JSON.stringify({
                          event: 'command',
                          func: 'addEventListener',
                          args: [evtName],
                        }),
                        '*'
                      );
                    }
                  };
                  sendShortHandshake();
                  if (handshakeTimersRef.current[sItem.id]) {
                    window.clearInterval(handshakeTimersRef.current[sItem.id]);
                  }
                  let ticks = 0;
                  handshakeTimersRef.current[sItem.id] = window.setInterval(() => {
                    if (connectedShortIdsRef.current[sItem.id] || ticks >= 40) {
                      window.clearInterval(handshakeTimersRef.current[sItem.id]);
                      delete handshakeTimersRef.current[sItem.id];
                      return;
                    }
                    ticks += 1;
                    sendShortHandshake();
                  }, 250);

                  enforceShortIframeQuality(win, activeQualityCodeRef.current, false);
                  if (sItem.id !== currentShort.id) {
                    win.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
                    win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
                  } else {
                    if (muted) {
                      win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
                    }
                    win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
                  }
                }}
                className={`absolute -left-[50%] -top-[calc(50%+64px)] w-[200%] h-[calc(200%+128px)] border-0 pointer-events-none scale-[0.54] origin-center transition-opacity duration-150 ${
                  isActive && isPlaying && isActivelyPlaying && !shortErrorFallbackIds[sItem.id]
                    ? 'opacity-100 z-10'
                    : 'opacity-0 -z-10'
                } ${shortQualityFilterClass}`}
              />
            );
          })}

          {/* Instant Short Quality Switch Confirmation Pill */}
          {shortQualityNotice && (
            <div
              data-testid="shorts-quality-toast"
              className="absolute top-16 right-3 z-30 px-3 py-1.5 rounded-lg bg-black/85 text-white text-xs font-medium shadow-lg border border-white/15 pointer-events-none"
            >
              {shortQualityNotice}
            </div>
          )}

          {/* Tap-to-Play/Pause Surface & Loading Indicator for Active Short */}
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause Short' : 'Play Short'}
            className="absolute inset-0 z-15 w-full h-full bg-transparent cursor-pointer flex items-center justify-center focus:outline-none"
          >
            {isRealShort && isPlaying && !isCurrentShortActivelyPlaying && (
              <span
                data-testid="shorts-loading-spinner"
                role="status"
                aria-label="Loading Short"
                className="w-11 h-11 rounded-full border-[3px] border-white/25 border-t-white animate-spin shadow-lg"
              />
            )}
            {!isPlaying && (
              <span className="w-14 h-14 rounded-full bg-black/60 text-white flex items-center justify-center shadow-xl backdrop-blur-sm">
                <Play className="w-7 h-7 fill-white ml-0.5" />
              </span>
            )}
          </button>

          {/* Top Controls (Play/Pause on left, Mute + Quality selector on right) */}
          <div className="absolute top-3 inset-x-3 flex items-center justify-between z-25 pointer-events-none">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause Short' : 'Play Short'}
              className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            </button>

            <div
              ref={qualityMenuRef}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto flex items-center gap-1.5 relative"
            >
              <button
                type="button"
                data-testid="shorts-quality-btn"
                onClick={() => setShortQualityMenuOpen((o) => !o)}
                aria-label="Short video quality"
                aria-expanded={shortQualityMenuOpen}
                className="h-10 px-2.5 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center gap-1.5 backdrop-blur-sm text-xs font-semibold"
              >
                <span data-testid="shorts-active-quality-badge">{activeQualityOption.label}</span>
                {activeQualityOption.badge && (
                  <span className="px-1 py-[1px] rounded-[3px] bg-[#FF0000] text-white text-[9px] font-bold leading-none">
                    {activeQualityOption.badge}
                  </span>
                )}
                <Settings className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute Short' : 'Mute Short'}
                className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm"
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              {shortQualityMenuOpen && (
                <div
                  data-testid="shorts-quality-menu"
                  className="absolute right-0 top-12 w-52 rounded-xl bg-[#181818]/95 backdrop-blur-md text-white border border-white/15 shadow-2xl p-2 z-50 text-xs"
                >
                  <div className="px-2 pt-1 pb-1.5 flex items-center justify-between border-b border-white/10">
                    <span className="text-[11px] font-semibold text-white/70 uppercase tracking-wider">
                      Quality
                    </span>
                    <span className="text-[11px] font-semibold text-[#3ea6ff]">
                      {activeQualityOption.label}
                      {activeQualityOption.badge ? ` ${activeQualityOption.badge}` : ''}
                    </span>
                  </div>
                  <div className="space-y-0.5 pt-1" role="listbox" aria-label="Shorts quality">
                    {qualityOptions.map((q) => {
                      const isSelected =
                        selectedShortQualityMode === q.code ||
                        (selectedShortQualityMode === 'highest' && activeQualityCode === q.code);
                      return (
                        <button
                          key={q.code}
                          type="button"
                          data-testid={`shorts-quality-option-${q.label}`}
                          onClick={() => {
                            handleSelectShortQuality(q.code);
                            setShortQualityMenuOpen(false);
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
                    <button
                      type="button"
                      data-testid="shorts-quality-option-Auto"
                      onClick={() => {
                        handleSelectShortQuality('auto');
                        setShortQualityMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between transition-colors text-left ${
                        selectedShortQualityMode === 'auto'
                          ? 'bg-white/15 text-white font-semibold'
                          : 'hover:bg-white/10 text-white/90'
                      }`}
                    >
                      <span>
                        Auto ({activeQualityOption.label}
                        {activeQualityOption.badge ? ` ${activeQualityOption.badge}` : ''})
                      </span>
                      {selectedShortQualityMode === 'auto' && (
                        <Check className="w-3.5 h-3.5 text-[#3ea6ff] shrink-0" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Scrim & Metadata (Clean Channel + Subscribe + Single Title, never showing underlying YouTube player chrome) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent pt-16 pb-4 px-4 text-white z-20">
            <div className="pointer-events-auto flex items-center gap-2.5 mb-2">
              <button
                type="button"
                onClick={() => onOpenChannel(channel.id)}
                className="flex items-center gap-2 min-w-0"
              >
                <ChannelAvatar channel={channel} size="sm" />
                <span className="text-sm font-semibold truncate drop-shadow">{channel.handle}</span>
                {channel.verified && <VerifiedBadgeIcon className="w-3.5 h-3.5 shrink-0" />}
              </button>
              <button
                type="button"
                onClick={() => onToggleSubscribe(channel.id)}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isSubscribed ? 'bg-white/20 text-white' : 'bg-white text-[#0f0f0f]'
                }`}
              >
                {isSubscribed ? 'Subscribed' : 'Subscribe'}
              </button>
            </div>
            <h2 className="text-sm font-medium leading-snug line-clamp-2 drop-shadow">
              {currentShort.title}
            </h2>
          </div>

          {/* Red Bottom Progress Bar */}
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25 z-20">
            <div className="h-full bg-[#FF0000] transition-all duration-200" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Right Side Vertical Action Rail (NO Download!) */}
        <div className="flex flex-col items-center gap-4 pb-2">
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => toggleReaction('like')}
              aria-label="Like Short"
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                reaction === 'like'
                  ? 'bg-[#0f0f0f] text-white dark:bg-white dark:text-[#0f0f0f]'
                  : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
              }`}
            >
              <ThumbsUp className={`w-5 h-5 ${reaction === 'like' ? 'fill-current' : ''}`} />
            </button>
            <span className="text-xs font-medium tabular-nums">{formatCompactCount(likesCount)}</span>
          </div>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => toggleReaction('dislike')}
              aria-label="Dislike Short"
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
                reaction === 'dislike'
                  ? 'bg-[#0f0f0f] text-white dark:bg-white dark:text-[#0f0f0f]'
                  : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
              }`}
            >
              <ThumbsDown className={`w-5 h-5 ${reaction === 'dislike' ? 'fill-current' : ''}`} />
            </button>
            <span className="text-xs font-medium">Dislike</span>
          </div>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => setCommentsOpen((o) => !o)}
              aria-label="Comments"
              className="w-12 h-12 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] flex items-center justify-center transition-colors"
            >
              <MessageSquare className="w-5 h-5" />
            </button>
            <span className="text-xs font-medium tabular-nums">
              {formatCompactCount(currentShort.commentCount + activeComments.length)}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => onShareShort(currentShort.id)}
              aria-label="Share Short"
              className="w-12 h-12 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] flex items-center justify-center transition-colors"
            >
              <Share2 className="w-5 h-5" />
            </button>
            <span className="text-xs font-medium">Share</span>
          </div>

          <button
            type="button"
            onClick={onReport}
            aria-label="More options"
            className="w-12 h-12 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] flex items-center justify-center transition-colors"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>

        {/* Comments Slide Panel */}
        {commentsOpen && (
          <div className="hidden md:flex flex-col w-80 h-[calc(100vh-96px)] max-h-[820px] rounded-2xl bg-white dark:bg-[#212121] border border-black/10 dark:border-white/10 shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-semibold">
                Comments <span className="text-[#606060] dark:text-[#aaa] text-sm font-normal">({activeComments.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                aria-label="Close comments"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeComments.length === 0 ? (
                <p className="text-sm text-[#606060] dark:text-[#aaa]">Be the first to comment on this Short.</p>
              ) : (
                activeComments.map((c) => (
                  <div key={c.id} className="text-sm">
                    <p className="font-semibold text-xs text-[#606060] dark:text-[#aaa]">{c.user}</p>
                    <p className="mt-0.5">{c.text}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddShortComment} className="p-3 border-t border-black/10 dark:border-white/10 flex gap-2">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 bg-transparent border-b border-black/20 dark:border-white/20 text-sm py-1 outline-none"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="px-3 py-1 rounded-full bg-[#065fd4] text-white text-xs font-medium disabled:opacity-40"
              >
                Post
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Right Edge Prev / Next Short Buttons */}
      <div className="hidden sm:flex flex-col gap-3 fixed right-6 top-1/2 -translate-y-1/2">
        <button
          type="button"
          onClick={goPrev}
          disabled={index === 0}
          aria-label="Previous Short"
          className="w-12 h-12 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] disabled:opacity-35 flex items-center justify-center shadow-sm"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={goNext}
          disabled={index === shorts.length - 1}
          aria-label="Next Short"
          className="w-12 h-12 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] disabled:opacity-35 flex items-center justify-center shadow-sm"
        >
          <ArrowDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
