import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Flag,
  ListPlus,
  MoreVertical,
  PlaySquare,
  Radio,
  Share2,
} from 'lucide-react';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon, YouTubeMemberStarIcon } from './YouTubeIcons';
import { formatDuration, formatViews } from '../utils/youtubeLogic';
import type { Channel, Video } from '../types/youtube';

interface VideoCardProps {
  video: Video;
  channel: Channel;
  variant?: 'grid' | 'compact' | 'search';
  isInWatchLater: boolean;
  isInQueue: boolean;
  onPlay: (videoId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onToggleWatchLater: (videoId: string) => void;
  onAddToQueue: (videoId: string) => void;
  onOpenSavePlaylist: (videoId: string) => void;
  onShare: (videoId: string) => void;
  onNotInterested: (videoId: string) => void;
  onReport: () => void;
}

export function VideoCard({
  video,
  channel,
  variant = 'grid',
  isInWatchLater,
  isInQueue,
  onPlay,
  onOpenChannel,
  onToggleWatchLater,
  onAddToQueue,
  onOpenSavePlaylist,
  onShare,
  onNotInterested,
  onReport,
}: VideoCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const renderBadges = () => {
    const hasMembers = Boolean(video.isMembersOnly);
    const hasLive = Boolean(video.isLive);
    const extraBadges = (video.badges || []).filter(
      (b) => !/members/i.test(b) && !/live/i.test(b)
    );

    if (!hasMembers && !hasLive && extraBadges.length === 0) return null;

    return (
      <div className="mt-1.5 flex items-center flex-wrap gap-1.5">
        {hasLive && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#cc0000] text-white text-[11px] font-semibold tracking-wide leading-none">
            <Radio className="w-3 h-3" />
            <span>LIVE</span>
          </span>
        )}
        {hasMembers && (
          <span
            data-testid="members-only-badge"
            className="inline-flex items-center gap-1 px-1.5 py-[3px] rounded-[4px] bg-[#f2f2f2] dark:bg-[#272727] text-[#107516] dark:text-[#2ba640] text-[12px] font-medium leading-none"
          >
            <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Members only</span>
          </span>
        )}
        {extraBadges.slice(0, 2).map((badge) => (
          <span
            key={badge}
            className="inline-block px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#606060] dark:text-[#aaa] text-[11px] font-medium leading-none"
          >
            {badge}
          </span>
        ))}
      </div>
    );
  };

  const renderThumbnail = (extraClasses: string) => (
    <div
      className={`relative overflow-hidden bg-[#e5e5e5] dark:bg-[#272727] shrink-0 group/thumb ${extraClasses}`}
    >
      <button
        type="button"
        onClick={() => onPlay(video.id)}
        aria-label={`Watch ${video.title}`}
        className="block w-full h-full text-left focus-visible:outline-2 focus-visible:outline-[#065fd4]"
      >
        {!imgFailed ? (
          <img
            src={video.thumbnail}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover/thumb:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-neutral-800 to-neutral-950 flex flex-col items-center justify-center p-3 text-white text-center">
            <PlaySquare className="w-7 h-7 mb-1 opacity-70" />
            <span className="text-xs line-clamp-2 opacity-80">{video.title}</span>
          </div>
        )}
      </button>

      {/* Hover quick action buttons (Watch Later + Add to Queue — NO Download) */}
      <div className="absolute top-1.5 right-1.5 flex flex-col gap-1 opacity-0 group-hover/thumb:opacity-100 focus-within:opacity-100 transition-opacity z-10">
        <button
          type="button"
          onClick={() => onToggleWatchLater(video.id)}
          aria-label={isInWatchLater ? `Remove ${video.title} from Watch later` : `Save ${video.title} to Watch later`}
          title={isInWatchLater ? 'Added to Watch later' : 'Watch later'}
          className="w-7 h-7 rounded-md yt-liquid-glass-dark text-white flex items-center justify-center hover:bg-black/90"
        >
          {isInWatchLater ? <Check className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => onAddToQueue(video.id)}
          aria-label={`Add ${video.title} to queue`}
          title={isInQueue ? 'In queue' : 'Add to queue'}
          className="w-7 h-7 rounded-md yt-liquid-glass-dark text-white flex items-center justify-center hover:bg-black/90"
        >
          <ListPlus className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom right Duration, Shorts, or Live tag (never render 0:00) */}
      {video.isLive ? (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#cc0000] text-white text-[11px] font-semibold tracking-wide flex items-center gap-1 leading-none">
          <Radio className="w-3 h-3" />
          <span>LIVE</span>
        </span>
      ) : video.durationSeconds > 0 ? (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-white/10 text-white text-[12px] font-medium leading-none tabular-nums">
          {formatDuration(video.durationSeconds)}
        </span>
      ) : video.isShort ? (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md border border-white/10 text-white text-[10px] font-semibold tracking-wider uppercase leading-none">
          SHORTS
        </span>
      ) : null}
    </div>
  );

  // Context Menu (Strictly NO Download item)
  const renderContextMenu = () =>
    menuOpen && (
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 top-8 w-56 yt-liquid-glass-popover rounded-2xl py-2 z-30 text-sm text-[#0f0f0f] dark:text-[#f1f1f1]"
      >
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onAddToQueue(video.id);
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <ListPlus className="w-4 h-4 shrink-0" />
          <span>{isInQueue ? 'Added to queue' : 'Add to queue'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onToggleWatchLater(video.id);
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>{isInWatchLater ? 'Remove from Watch later' : 'Save to Watch later'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onOpenSavePlaylist(video.id);
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <PlaySquare className="w-4 h-4 shrink-0" />
          <span>Save to playlist</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onShare(video.id);
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <Share2 className="w-4 h-4 shrink-0" />
          <span>Share</span>
        </button>
        <hr className="my-1.5 border-black/10 dark:border-white/10" />
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onNotInterested(video.id);
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <Ban className="w-4 h-4 shrink-0" />
          <span>Not interested</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            onReport();
          }}
          className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
        >
          <Flag className="w-4 h-4 shrink-0" />
          <span>Report</span>
        </button>
      </div>
    );

  const metaLine = video.isLive
    ? `${formatViews(video.liveViewers || video.views, true)}`
    : `${formatViews(video.views)} · ${video.uploadedAt}`;

  if (variant === 'compact') {
    return (
      <article className="group flex gap-2 relative">
        {renderThumbnail('w-[168px] h-[94px] rounded-lg')}
        <div className="flex-1 min-w-0 pr-6">
          <button
            type="button"
            onClick={() => onPlay(video.id)}
            className="text-left text-[14px] font-medium leading-[20px] text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2 hover:text-black dark:hover:text-white"
          >
            {video.title}
          </button>
          <button
            type="button"
            onClick={() => onOpenChannel(channel.id)}
            className="mt-1 flex items-center gap-1.5 text-[12px] text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1] max-w-full"
          >
            <ChannelAvatar channel={channel} size="xs" className="!w-4 !h-4 shrink-0" />
            <span className="truncate">{channel.name}</span>
            {channel.verified && <VerifiedBadgeIcon className="w-3 h-3 shrink-0" />}
          </button>
          <p className="text-[12px] text-[#606060] dark:text-[#aaaaaa] tabular-nums truncate">
            {metaLine}
          </p>
          {renderBadges()}
        </div>
        <div ref={menuRef} className="absolute top-0 right-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={`More actions for ${video.title}`}
            className="w-7 h-7 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {renderContextMenu()}
        </div>
      </article>
    );
  }

  if (variant === 'search') {
    return (
      <article className="group flex flex-col sm:flex-row gap-4 relative">
        {renderThumbnail('w-full sm:w-[360px] aspect-video rounded-xl')}
        <div className="flex-1 min-w-0 pr-8">
          <button
            type="button"
            onClick={() => onPlay(video.id)}
            className="text-left text-lg font-medium leading-6 text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2"
          >
            {video.title}
          </button>
          <p className="mt-1 text-xs text-[#606060] dark:text-[#aaaaaa] tabular-nums">
            {metaLine}
          </p>
          <button
            type="button"
            onClick={() => onOpenChannel(channel.id)}
            className="mt-3 flex items-center gap-2 text-xs text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]"
          >
            <ChannelAvatar channel={channel} size="xs" />
            <span>{channel.name}</span>
            {channel.verified && <VerifiedBadgeIcon className="w-3.5 h-3.5 shrink-0" />}
          </button>
          <p className="mt-2.5 text-xs text-[#606060] dark:text-[#aaaaaa] line-clamp-2 leading-relaxed">
            {video.description}
          </p>
          {renderBadges()}
        </div>
        <div ref={menuRef} className="absolute top-0 right-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={`More actions for ${video.title}`}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {renderContextMenu()}
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col relative">
      {renderThumbnail('w-full aspect-video rounded-xl')}

      <div className="mt-3 flex items-start gap-3">
        <button
          type="button"
          onClick={() => onOpenChannel(channel.id)}
          aria-label={`Open channel ${channel.name}`}
          className="rounded-full shrink-0 focus-visible:outline-2 focus-visible:outline-[#065fd4]"
        >
          <ChannelAvatar channel={channel} size="md" />
        </button>

        <div className="flex-1 min-w-0 pr-6">
          <button
            type="button"
            onClick={() => onPlay(video.id)}
            className="text-left text-[15px] font-semibold leading-[21px] text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2"
          >
            {video.title}
          </button>
          <button
            type="button"
            onClick={() => onOpenChannel(channel.id)}
            className="mt-1 flex items-center gap-1 text-[13px] text-[#606060] dark:text-[#aaaaaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]"
          >
            <span className="truncate">{channel.name}</span>
            {channel.verified && <VerifiedBadgeIcon className="w-3.5 h-3.5 shrink-0" />}
          </button>
          <p className="text-[13px] text-[#606060] dark:text-[#aaaaaa] tabular-nums truncate">
            {metaLine}
          </p>
          {renderBadges()}
        </div>

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={`More actions for ${video.title}`}
            className="w-8 h-8 -mr-2 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity"
          >
            <MoreVertical className="w-4 h-4 text-[#0f0f0f] dark:text-[#f1f1f1]" />
          </button>
          {renderContextMenu()}
        </div>
      </div>
    </article>
  );
}
