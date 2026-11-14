import React, { useEffect, useRef, useState } from 'react';
import { Captions, Check, Maximize, Minimize, Pause, Play, Settings, Volume2, VolumeX } from 'lucide-react';
import { formatDuration, isRealYouTubeId } from '../utils/youtubeLogic';
import type { Video } from '../types/youtube';

interface VideoPlayerProps {
  video: Video;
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

  const isRealYT = isRealYouTubeId(video.id);

  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [iframePlayingConfirmed, setIframePlayingConfirmed] = useState(false);
  const [iframeDuration, setIframeDuration] = useState(0);
  const [ccEnabled, setCcEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [quality, setQuality] = useState<string>('Auto (1080p)');

  const effectiveDuration =
    video.durationSeconds > 0 ? video.durationSeconds : iframeDuration > 0 ? iframeDuration : 600;

  const timeRef = useRef(currentTime);
  const lastExternalTimeRef = useRef(currentTime);
  const isPlayingRef = useRef(isPlaying);
  const playbackSpeedRef = useRef(playbackSpeed);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    setIframePlayingConfirmed(false);
    setSettingsOpen(false);
  }, [video.id]);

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

  // Listen to YouTube IFrame API postMessage events to track exact playback time and Play/Pause state
  useEffect(() => {
    if (!isRealYT) return;

    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (typeof event.data !== 'string') return;
      try {
        const data = JSON.parse(event.data);
        if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.duration === 'number' && data.info.duration > 0) {
            setIframeDuration(Math.round(data.info.duration));
          }
          if (typeof data.info.currentTime === 'number' && isPlayingRef.current) {
            const sec = data.info.currentTime;
            timeRef.current = sec;
            lastExternalTimeRef.current = sec;
            onTimeUpdate(sec);

            // Prevent YouTube end-screen promotional overlays by completing slightly before end
            if (!video.isLive && effectiveDuration > 3 && sec >= effectiveDuration - 1.2) {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
                '*'
              );
              onPlayingChange(false);
              onEnded();
              return;
            }
          }
          if (typeof data.info.playerState === 'number') {
            if (data.info.playerState === 1) {
              setIframePlayingConfirmed(true);
              if (!isPlayingRef.current) {
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
                  '*'
                );
              }
            } else if (data.info.playerState === 0) {
              onPlayingChange(false);
              onEnded();
            }
          }
        } else if (data.event === 'onStateChange' && typeof data.info === 'number') {
          if (data.info === 1) {
            setIframePlayingConfirmed(true);
            if (!isPlayingRef.current) {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
                '*'
              );
            }
          } else if (data.info === 0) {
            onPlayingChange(false);
            onEnded();
          }
        }
      } catch {
        // Ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isRealYT, video.isLive, video.durationSeconds, effectiveDuration, onTimeUpdate, onPlayingChange, onEnded]);

  // Sync play/pause state to the chromeless YouTube iframe (including across Mini Player transitions)
  useEffect(() => {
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
    if (!isRealYT || !iframeRef.current?.contentWindow) return;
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
  }, [muted, volume, isRealYT]);

  // Send seekTo command to YouTube iframe when currentTime is updated externally (e.g., clicking chapter timestamp)
  useEffect(() => {
    if (Math.abs(currentTime - lastExternalTimeRef.current) > 1.2) {
      timeRef.current = currentTime;
      lastExternalTimeRef.current = currentTime;
      if (isRealYT && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: 'seekTo',
            args: [Math.floor(currentTime), true],
          }),
          '*'
        );
      }
    }
  }, [currentTime, isRealYT]);

  // Keep a 1Hz timer so the bottom timeline advances smoothly even before iframe telemetry arrives
  useEffect(() => {
    if (!isRealYT || !isPlaying || isScrubbing) return;
    const timer = setInterval(() => {
      const next = timeRef.current + 1;
      if (!video.isLive && video.durationSeconds > 0 && next >= video.durationSeconds) {
        onPlayingChange(false);
        onEnded();
        return;
      }
      timeRef.current = next;
      lastExternalTimeRef.current = next;
      onTimeUpdate(next);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRealYT, isPlaying, isScrubbing, video.isLive, video.durationSeconds, onTimeUpdate, onPlayingChange, onEnded]);

  // Load thumbnail image for local uploaded video fallback renderer
  useEffect(() => {
    if (isRealYT) return;
    setImgLoaded(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = video.thumbnail;
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
  }, [video.id, video.thumbnail, isRealYT]);

  // Playback timer & smooth canvas animation (only for local uploaded non-YouTube videos)
  useEffect(() => {
    if (isRealYT) return;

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
          const progress = timeRef.current / Math.max(1, video.durationSeconds);
          const zoom = 1.04 + Math.sin(progress * Math.PI * 4) * 0.035;
          const panX = Math.sin(progress * Math.PI * 3) * 18;
          const panY = Math.cos(progress * Math.PI * 2) * 10;

          ctx.clearRect(0, 0, w, h);
          const drawW = w * zoom;
          const drawH = h * zoom;
          const offsetX = (w - drawW) / 2 + panX;
          const offsetY = (h - drawH) / 2 + panY;
          ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        }
      }
    };

    renderCanvasFrame();
    if (!isPlaying) return;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const nextTime = timeRef.current + dt * playbackSpeedRef.current;
      if (!video.isLive && nextTime >= video.durationSeconds) {
        timeRef.current = video.durationSeconds;
        lastExternalTimeRef.current = video.durationSeconds;
        onTimeUpdate(video.durationSeconds);
        onPlayingChange(false);
        onEnded();
        return;
      }
      timeRef.current = nextTime;
      const nextSec = Math.floor(nextTime);
      if (nextSec !== lastReportedSec) {
        lastReportedSec = nextSec;
        lastExternalTimeRef.current = nextSec;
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
  }, [isRealYT, isPlaying, video.durationSeconds, video.isLive, imgLoaded, onTimeUpdate, onPlayingChange, onEnded]);

  const togglePlay = () => {
    onPlayingChange(!isPlaying);
  };

  const handleToggleSubtitles = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !ccEnabled;
    setCcEnabled(next);
    if (isRealYT && iframeRef.current?.contentWindow) {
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
    if (isRealYT && iframeRef.current?.contentWindow) {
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

  const handleSelectQuality = (qLabel: string, ytQualityCode: string) => {
    setQuality(qLabel);
    if (isRealYT && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'setPlaybackQuality',
          args: [ytQualityCode],
        }),
        '*'
      );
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
    timeRef.current = targetSec;
    lastExternalTimeRef.current = targetSec;
    onTimeUpdate(targetSec);
    if (isRealYT && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [Math.floor(targetSec), true],
        }),
        '*'
      );
    }
  };

  const handleScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    seekToClientX(e.clientX, rect);
    setHoverTime(null);
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (video.isLive) return;
    setIsScrubbing(true);
    const barEl = e.currentTarget;
    const rect = barEl.getBoundingClientRect();
    seekToClientX(e.clientX, rect);

    const onPointerMove = (moveEvt: PointerEvent) => {
      const updatedRect = barEl.getBoundingClientRect();
      seekToClientX(moveEvt.clientX, updatedRect);
    };
    const onPointerUp = () => {
      setIsScrubbing(false);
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
  const progressPct = video.isLive ? 100 : Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const bufferedPct = video.isLive ? 100 : Math.min(100, progressPct + 18);

  const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
  const effectiveStreamId =
    video.playableVideoId && isRealYouTubeId(video.playableVideoId)
      ? video.playableVideoId
      : video.id;
  // Chromeless YouTube embed: controls=0, modestbranding=1, rel=0, iv_load_policy=3, fs=0, disablekb=1
  // Eliminates internal Share button, Watch Later clock, More Videos box, YouTube logo, and floating timeline
  const embedUrl = `https://www.youtube.com/embed/${effectiveStreamId}?autoplay=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&fs=0&disablekb=1&playsinline=1&enablejsapi=1${originParam}`;

  return (
    <div
      ref={containerRef}
      data-testid="youtube-player"
      className={`relative w-full h-full bg-black overflow-hidden group select-none aspect-video ${
        isMinimized ? 'rounded-lg' : 'rounded-xl'
      }`}
    >
      {isRealYT ? (
        <>
          <iframe
            ref={iframeRef}
            key={effectiveStreamId}
            src={embedUrl}
            title={video.title}
            data-testid="youtube-embed-iframe"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            tabIndex={-1}
            onLoad={(e) => {
              const win = e.currentTarget.contentWindow;
              if (!win) return;
              // Register YouTube IFrame API event listener so playerState & currentTime stream back
              win.postMessage(
                JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                '*'
              );
              win.postMessage(
                JSON.stringify({
                  event: 'command',
                  func: 'addEventListener',
                  args: ['onStateChange'],
                }),
                '*'
              );
              win.postMessage(
                JSON.stringify({
                  event: 'command',
                  func: isPlayingRef.current ? 'playVideo' : 'pauseVideo',
                  args: [],
                }),
                '*'
              );
            }}
            className="absolute -top-14 -bottom-14 left-0 right-0 z-10 w-full h-[calc(100%+112px)] border-0 pointer-events-none scale-[1.04]"
          />

          {/* Clean Pause/Loading Frame Shield — hides any residual YouTube iframe pause overlays ("More videos", "Share", "Watch Later", "YouTube" logo) when paused */}
          {video.thumbnail && (!isPlaying || !iframePlayingConfirmed) && (
            <img
              src={video.thumbnail}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="
                absolute inset-0 z-15 w-full h-full object-cover pointer-events-none transition-opacity duration-200
              "
            />
          )}
        </>
      ) : (
        <>
          {video.thumbnail && (
            <img
              src={video.thumbnail}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
          )}
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            className="relative z-10 w-full h-full object-cover pointer-events-none"
          />
        </>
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

          {/* Right Side of Title: Subtitles (CC) & Settings (Gear) Buttons */}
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
              title="Settings"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-transform duration-200 ${
                settingsOpen ? 'rotate-45 bg-white/15' : ''
              }`}
            >
              <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            {settingsOpen && (
              <div
                data-testid="player-settings-menu"
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-9 w-52 sm:w-56 max-h-[145px] sm:max-h-[240px] overflow-y-auto rounded-xl bg-[#181818]/95 backdrop-blur-md text-white border border-white/15 shadow-2xl p-2 z-50 text-xs"
              >
                <div className="px-2 py-1 text-[11px] font-semibold text-white/65 uppercase tracking-wider">
                  Playback speed
                </div>
                <div className="grid grid-cols-3 gap-1 px-1 pb-2 border-b border-white/10">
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

                <div className="px-2 pt-2 pb-1 text-[11px] font-semibold text-white/65 uppercase tracking-wider">
                  Quality
                </div>
                <div className="space-y-0.5 px-1">
                  {[
                    { label: 'Auto (1080p)', code: 'default' },
                    { label: '1080p HD', code: 'hd1080' },
                    { label: '720p', code: 'hd720' },
                    { label: '480p', code: 'large' },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => {
                        handleSelectQuality(q.label, q.code);
                        setSettingsOpen(false);
                      }}
                      className="w-full px-2 py-1.5 rounded-md flex items-center justify-between hover:bg-white/15 text-left"
                    >
                      <span>{q.label}</span>
                      {quality === q.label && <Check className="w-3.5 h-3.5 text-[#3ea6ff]" />}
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
          {!isPlaying && (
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
                  {formatDuration(currentTime)}{' '}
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
