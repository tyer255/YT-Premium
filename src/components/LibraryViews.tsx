import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Clock,
  ExternalLink,
  Globe,
  Info,
  ListVideo,
  Loader2,
  PauseCircle,
  Play,
  Plus,
  Radio,
  Search,
  Shuffle,
  Trash2,
  TrendingUp,
  Users,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { VideoCard } from './VideoCard';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon, YouTubeMemberStarIcon } from './YouTubeIcons';
import { CATEGORY_CHIPS } from '../constants/youtubeConfig';
import { formatDuration, formatSubscribers, formatViews } from '../utils/youtubeLogic';
import type {
  Channel,
  ChannelPlaylist,
  HistoryEntry,
  Playlist,
  ShortItem,
  ThemeMode,
  Video,
} from '../types/youtube';

interface SharedCardHandlers {
  watchLaterIds: string[];
  queueIds: string[];
  onPlayVideo: (videoId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onToggleWatchLater: (videoId: string) => void;
  onAddToQueue: (videoId: string) => void;
  onOpenSavePlaylist: (videoId: string) => void;
  onShare: (videoId: string) => void;
  onNotInterested: (videoId: string) => void;
  onReport: () => void;
}

export function SubscriptionsView({
  videos,
  channels,
  subscribedChannelIds,
  handlers,
}: {
  videos: Video[];
  channels: Channel[];
  subscribedChannelIds: string[];
  handlers: SharedCardHandlers;
}) {
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const subChannels = channels.filter((c) => subscribedChannelIds.includes(c.id));
  const filteredVideos = videos.filter((v) => {
    if (!subscribedChannelIds.includes(v.channelId)) return false;
    if (selectedChannelId !== 'all' && v.channelId !== selectedChannelId) return false;
    return true;
  });

  return (
    <div className="px-4 sm:px-6 py-5 max-w-[1600px] mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-[20px] font-bold">Latest</h1>
      </div>

      {/* Subscribed Channels Strip */}
      {subChannels.length > 0 && (
        <div className="flex items-center gap-2 mb-6 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedChannelId('all')}
            className={`h-8 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              selectedChannelId === 'all'
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
            }`}
          >
            All channels
          </button>
          {subChannels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setSelectedChannelId(ch.id)}
              className={`h-8 pl-1.5 pr-3 rounded-lg text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                selectedChannelId === ch.id
                  ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                  : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
              }`}
            >
              <ChannelAvatar channel={ch} size="xs" />
              <span>{ch.name}</span>
            </button>
          ))}
        </div>
      )}

      {filteredVideos.length === 0 ? (
        <div className="py-16 text-center max-w-md mx-auto">
          <p className="text-lg font-semibold">Don’t miss new videos</p>
          <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1">
            Subscribe to channels on YouTube to see their latest uploads here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
          {filteredVideos.map((v) => {
            const ch = channels.find((c) => c.id === v.channelId) || channels[0];
            if (!ch) return null;
            return (
              <VideoCard
                key={v.id}
                video={v}
                channel={ch}
                isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                isInQueue={handlers.queueIds.includes(v.id)}
                onPlay={handlers.onPlayVideo}
                onOpenChannel={handlers.onOpenChannel}
                onToggleWatchLater={handlers.onToggleWatchLater}
                onAddToQueue={handlers.onAddToQueue}
                onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                onShare={handlers.onShare}
                onNotInterested={handlers.onNotInterested}
                onReport={handlers.onReport}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export function HistoryView({
  history,
  videos,
  channels,
  historyPaused,
  onTogglePauseHistory,
  onClearHistory,
  onRemoveHistoryItem,
  handlers,
}: {
  history: HistoryEntry[];
  videos: Video[];
  channels: Channel[];
  historyPaused: boolean;
  onTogglePauseHistory: () => void;
  onClearHistory: () => void;
  onRemoveHistoryItem: (videoId: string) => void;
  handlers: SharedCardHandlers;
}) {
  const [filterText, setFilterText] = useState('');

  const items = history
    .map((entry) => ({
      entry,
      video: videos.find((v) => v.id === entry.videoId),
    }))
    .filter((item): item is { entry: HistoryEntry; video: Video } => Boolean(item.video))
    .filter((item) => {
      if (!filterText.trim()) return true;
      const ch = channels.find((c) => c.id === item.video.channelId);
      return (
        item.video.title.toLowerCase().includes(filterText.toLowerCase()) ||
        (ch?.name.toLowerCase().includes(filterText.toLowerCase()) ?? false)
      );
    });

  return (
    <div className="px-4 sm:px-8 py-6 max-w-[1280px] mx-auto flex flex-col lg:flex-row gap-8">
      <div className="flex-1 min-w-0">
        <h1 className="text-[28px] font-bold mb-6">Watch history</h1>
        {items.length === 0 ? (
          <div className="py-12 text-[#606060] dark:text-[#aaa] text-sm">
            {filterText ? 'No matching videos in your watch history.' : 'Your watch history is empty.'}
          </div>
        ) : (
          <div className="space-y-4">
            {items.map(({ video }) => {
              const ch = channels.find((c) => c.id === video.channelId) || {
                id: video.channelId,
                name: video.channelName || 'YouTube Channel',
                handle: '@channel',
                verified: Boolean(video.channelVerified),
                subscribers: 0,
                avatarUrl: video.channelAvatar,
                avatarBg: '#18181b',
                avatarText: (video.channelName || 'YT').slice(0, 2).toUpperCase(),
                avatarAccent: '#ef4444',
                bannerGradient: 'from-zinc-900 to-neutral-900',
                description: '',
                joinedDate: '',
                totalViews: '',
              };
              return (
                <div key={video.id} className="flex items-start gap-2 group">
                  <div className="flex-1 min-w-0">
                    <VideoCard
                      video={video}
                      channel={ch}
                      variant="search"
                      isInWatchLater={handlers.watchLaterIds.includes(video.id)}
                      isInQueue={handlers.queueIds.includes(video.id)}
                      onPlay={handlers.onPlayVideo}
                      onOpenChannel={handlers.onOpenChannel}
                      onToggleWatchLater={handlers.onToggleWatchLater}
                      onAddToQueue={handlers.onAddToQueue}
                      onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                      onShare={handlers.onShare}
                      onNotInterested={handlers.onNotInterested}
                      onReport={handlers.onReport}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveHistoryItem(video.id)}
                    aria-label={`Remove ${video.title} from watch history`}
                    title="Remove from watch history"
                    className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#606060] dark:text-[#aaa] shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <aside className="w-full lg:w-72 shrink-0 space-y-3">
        <div className="flex items-center gap-2 border-b border-black/20 dark:border-white/20 pb-2">
          <Search className="w-4 h-4 text-[#606060] dark:text-[#aaa]" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search watch history"
            aria-label="Search watch history"
            className="w-full bg-transparent text-sm outline-none"
          />
          {filterText && (
            <button type="button" onClick={() => setFilterText('')} aria-label="Clear filter">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClearHistory}
          className="w-full h-10 px-3 rounded-full flex items-center gap-3 text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#272727] text-left"
        >
          <Trash2 className="w-5 h-5" />
          <span>Clear all watch history</span>
        </button>

        <button
          type="button"
          onClick={onTogglePauseHistory}
          className="w-full h-10 px-3 rounded-full flex items-center gap-3 text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#272727] text-left"
        >
          <PauseCircle className="w-5 h-5" />
          <span>{historyPaused ? 'Turn on watch history' : 'Pause watch history'}</span>
        </button>
      </aside>
    </div>
  );
}

export function PlaylistDetailView({
  title,
  subtitle,
  videoIds,
  videos,
  channels,
  onPlayVideo,
  onOpenChannel,
  onRemoveVideo,
  emptyMessage,
}: {
  title: string;
  subtitle: string;
  videoIds: string[];
  videos: Video[];
  channels: Channel[];
  onPlayVideo: (videoId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onRemoveVideo?: (videoId: string) => void;
  emptyMessage: string;
}) {
  const list = videoIds
    .map((id) => videos.find((v) => v.id === id))
    .filter((v): v is Video => Boolean(v));

  const coverThumb = list[0]?.thumbnail;

  return (
    <div className="px-4 sm:px-6 py-5 max-w-[1520px] mx-auto flex flex-col lg:flex-row gap-6">
      <aside className="w-full lg:w-[360px] shrink-0 rounded-2xl p-6 bg-gradient-to-b from-slate-800 via-slate-900 to-neutral-950 text-white lg:sticky lg:top-20 lg:self-start">
        <div className="aspect-video w-full rounded-xl overflow-hidden bg-black/40 mb-5 flex items-center justify-center">
          {coverThumb ? (
            <img src={coverThumb} alt={title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <Clock className="w-10 h-10 opacity-60" />
          )}
        </div>
        <h1 className="text-[26px] font-bold leading-tight">{title}</h1>
        <p className="mt-2 text-sm text-white/80 font-medium">Personal playlist</p>
        <p className="mt-1 text-xs text-white/70 tabular-nums">
          {list.length} {list.length === 1 ? 'video' : 'videos'} · {subtitle}
        </p>

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            disabled={list.length === 0}
            onClick={() => list[0] && onPlayVideo(list[0].id)}
            className="flex-1 h-9 rounded-full bg-white text-[#0f0f0f] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/90 disabled:opacity-40"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Play all</span>
          </button>
          <button
            type="button"
            disabled={list.length === 0}
            onClick={() => {
              if (list.length === 0) return;
              const rand = list[Math.floor(Math.random() * list.length)];
              onPlayVideo(rand.id);
            }}
            className="flex-1 h-9 rounded-full bg-white/15 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/25 disabled:opacity-40"
          >
            <Shuffle className="w-4 h-4" />
            <span>Shuffle</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        {list.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#606060] dark:text-[#aaa]">{emptyMessage}</div>
        ) : (
          <div className="space-y-2">
            {list.map((video, idx) => {
              const ch = channels.find((c) => c.id === video.channelId);
              return (
                <div
                  key={video.id}
                  className="group flex items-center gap-3 p-2 rounded-xl hover:bg-[#f2f2f2] dark:hover:bg-[#272727] transition-colors"
                >
                  <span className="w-6 text-center text-xs font-medium text-[#606060] dark:text-[#aaa] tabular-nums">
                    {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPlayVideo(video.id)}
                    className="w-40 aspect-video rounded-lg overflow-hidden bg-black/20 relative shrink-0"
                  >
                    <img
                      src={video.thumbnail}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium tabular-nums leading-none">
                      {formatDuration(video.durationSeconds)}
                    </span>
                  </button>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onPlayVideo(video.id)}
                      className="text-left text-sm sm:text-base font-semibold line-clamp-2"
                    >
                      {video.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChannel(video.channelId)}
                      className="mt-1 text-xs text-[#606060] dark:text-[#aaa] hover:underline flex items-center gap-1"
                    >
                      <span>{ch?.name || video.channelName || 'YouTube'}</span>
                      <span>·</span>
                      <span className="tabular-nums">{formatViews(video.views)}</span>
                    </button>
                  </div>
                  {onRemoveVideo && (
                    <button
                      type="button"
                      onClick={() => onRemoveVideo(video.id)}
                      aria-label={`Remove ${video.title}`}
                      className="w-9 h-9 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function PlaylistsIndexView({
  playlists,
  watchLaterIds,
  likedIds,
  videos,
  onOpenWatchLater,
  onOpenLiked,
  onCreatePlaylist,
  onPlayVideo,
}: {
  playlists: Playlist[];
  watchLaterIds: string[];
  likedIds: string[];
  videos: Video[];
  onOpenWatchLater: () => void;
  onOpenLiked: () => void;
  onCreatePlaylist: (title: string) => void;
  onPlayVideo: (videoId: string) => void;
}) {
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onCreatePlaylist(newTitle.trim());
    setNewTitle('');
    setCreating(false);
  };

  const renderThumbnailCard = (
    title: string,
    count: number,
    meta: string,
    thumbId: string | undefined,
    onClick: () => void
  ) => {
    const thumb = videos.find((v) => v.id === thumbId)?.thumbnail;
    return (
      <button type="button" onClick={onClick} className="text-left group">
        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#e5e5e5] dark:bg-[#272727]">
          {thumb ? (
            <img
              src={thumb}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <ListVideo className="w-8 h-8 opacity-50" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-8 bg-black/75 text-white px-3 flex items-center justify-between text-xs font-medium tabular-nums">
            <span className="flex items-center gap-1.5">
              <ListVideo className="w-3.5 h-3.5" />
              <span>{count} videos</span>
            </span>
            <span>View full playlist</span>
          </div>
        </div>
        <h2 className="mt-2.5 text-base font-semibold group-hover:underline">{title}</h2>
        <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">{meta}</p>
      </button>
    );
  };

  return (
    <div className="px-4 sm:px-6 py-6 max-w-[1520px] mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-[24px] font-bold">Playlists</h1>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="h-9 px-4 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-medium flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>New playlist</span>
        </button>
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="mb-6 flex items-center gap-2 max-w-md">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Playlist title"
            autoFocus
            className="flex-1 h-10 px-3 rounded-lg border border-black/20 dark:border-white/20 bg-transparent text-sm outline-none focus:border-[#065fd4]"
          />
          <button type="submit" className="h-10 px-4 rounded-full bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] text-sm font-medium">
            Create
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {renderThumbnailCard('Watch later', watchLaterIds.length, 'Private', watchLaterIds[0], onOpenWatchLater)}
        {renderThumbnailCard('Liked videos', likedIds.length, 'Private', likedIds[0], onOpenLiked)}
        {playlists.map((pl) =>
          renderThumbnailCard(
            pl.title,
            pl.videoIds.length,
            `${pl.visibility} · ${pl.updatedAt}`,
            pl.videoIds[0],
            () => pl.videoIds[0] && onPlayVideo(pl.videoIds[0])
          )
        )}
      </div>
    </div>
  );
}

export function SearchView({
  query,
  videos,
  channels,
  matchedChannels = [],
  subscribedChannelIds = [],
  onToggleSubscribe,
  isSearching = false,
  handlers,
}: {
  query: string;
  videos: Video[];
  channels: Channel[];
  matchedChannels?: Channel[];
  subscribedChannelIds?: string[];
  onToggleSubscribe?: (channelId: string) => void;
  isSearching?: boolean;
  handlers: SharedCardHandlers;
}) {
  const [categoryFilter, setCategoryFilter] = useState('All');

  useEffect(() => {
    setCategoryFilter('All');
  }, [query]);

  const filterChips = ['All', 'Channels', 'Videos', ...CATEGORY_CHIPS.slice(1, 8)];

  const finalList = videos.filter((v) => {
    if (categoryFilter === 'Channels') return false;
    if (categoryFilter === 'All' || categoryFilter === 'Videos') return true;
    if (categoryFilter === 'Live') return Boolean(v.isLive);
    if (categoryFilter === 'Members only') return Boolean(v.isMembersOnly);
    return v.category.toLowerCase() === categoryFilter.toLowerCase();
  });

  const visibleChannels =
    categoryFilter === 'Channels'
      ? matchedChannels
      : categoryFilter === 'All'
      ? matchedChannels
          .filter((ch, idx) => idx === 0 || ch.verified || ch.subscribers >= 10_000)
          .slice(0, 2)
      : [];

  return (
    <div className="px-4 sm:px-6 py-4 max-w-[1100px] mx-auto">
      <div className="flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar">
        {filterChips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => setCategoryFilter(chip)}
            className={`h-8 px-3 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === chip
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
            }`}
          >
            {chip}
          </button>
        ))}
      </div>

      {isSearching ? (
        <div
          data-testid="search-skeleton-shimmer"
          aria-busy="true"
          aria-label="Loading search results"
          className="space-y-4"
        >
          {/* Channel result shimmer */}
          <div className="flex items-center gap-5 py-4 border-b border-black/10 dark:border-white/10">
            <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full yt-shimmer shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-5 w-48 rounded-md yt-shimmer" />
              <div className="h-3.5 w-64 rounded-md yt-shimmer" />
              <div className="h-3 w-80 rounded-md yt-shimmer hidden sm:block" />
            </div>
            <div className="h-9 w-28 rounded-full yt-shimmer shrink-0" />
          </div>

          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col sm:flex-row gap-4 py-1"
            >
              {/* Left 16:9 Thumbnail Shimmer */}
              <div className="relative w-full sm:w-[360px] aspect-video rounded-xl yt-shimmer shrink-0 overflow-hidden">
                <div className="absolute bottom-2 right-2 h-4 w-11 rounded bg-black/15 dark:bg-white/15" />
              </div>

              {/* Right Metadata Shimmer */}
              <div className="flex-1 min-w-0 space-y-3 py-1">
                <div className="space-y-2">
                  <div className="h-5 w-11/12 rounded-md yt-shimmer" />
                  <div className="h-5 w-3/5 rounded-md yt-shimmer" />
                </div>
                <div className="h-3.5 w-40 rounded-md yt-shimmer" />
                <div className="flex items-center gap-2.5 pt-1">
                  <div className="w-6 h-6 rounded-full yt-shimmer shrink-0" />
                  <div className="h-3.5 w-32 rounded-md yt-shimmer" />
                </div>
                <div className="space-y-1.5 pt-1 hidden sm:block">
                  <div className="h-3 w-full rounded-md yt-shimmer" />
                  <div className="h-3 w-2/3 rounded-md yt-shimmer" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : visibleChannels.length === 0 && finalList.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg font-semibold">No results found for “{query}”</p>
          <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1">
            Try different keywords or remove search filters.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Matching Creator Channels Section (Displayed above video results like official YouTube app) */}
          {visibleChannels.length > 0 && (
            <div
              data-testid="search-channels-section"
              className="divide-y divide-black/10 dark:divide-white/10 border-b border-black/10 dark:border-white/10 pb-2"
            >
              {visibleChannels.map((ch) => {
                const isSub = subscribedChannelIds.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    data-testid="search-channel-card"
                    onClick={() => handlers.onOpenChannel(ch.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlers.onOpenChannel(ch.id);
                      }
                    }}
                    className="py-4 px-2 sm:px-4 rounded-2xl hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors flex flex-col sm:flex-row items-center gap-4 sm:gap-6 cursor-pointer"
                  >
                    <div className="w-24 sm:w-[360px] flex items-center justify-center shrink-0">
                      <ChannelAvatar channel={ch} size="xl" className="!w-24 !h-24 sm:!w-32 sm:!h-32" />
                    </div>

                    <div className="flex-1 min-w-0 text-center sm:text-left">
                      <div className="flex items-center justify-center sm:justify-start gap-1.5">
                        <h2
                          data-testid="search-channel-name"
                          className="text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1] truncate"
                        >
                          {ch.name}
                        </h2>
                        {ch.verified && (
                          <VerifiedBadgeIcon className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                        )}
                      </div>

                      <p
                        data-testid="search-channel-meta"
                        className="mt-1 text-xs sm:text-sm text-[#606060] dark:text-[#aaa] tabular-nums"
                      >
                        <span>{ch.handle}</span>
                        {ch.subscribers > 0 && (
                          <>
                            <span> · </span>
                            <span>{formatSubscribers(ch.subscribers)}</span>
                          </>
                        )}
                        {ch.videoCountText && (
                          <>
                            <span> · </span>
                            <span>{ch.videoCountText}</span>
                          </>
                        )}
                      </p>

                      {ch.description && (
                        <p className="mt-2 text-xs text-[#606060] dark:text-[#aaa] line-clamp-2 max-w-xl">
                          {ch.description}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {onToggleSubscribe && (
                        <button
                          type="button"
                          data-testid="search-channel-subscribe-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSubscribe(ch.id);
                          }}
                          className={`h-9 px-5 rounded-full text-sm font-semibold flex items-center gap-2 transition-colors ${
                            isSub
                              ? 'bg-[#f2f2f2] dark:bg-[#272727] text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
                              : 'bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] hover:bg-[#272727] dark:hover:bg-[#d9d9d9]'
                          }`}
                        >
                          {isSub && <BellRing className="w-4 h-4" />}
                          <span>{isSub ? 'Subscribed' : 'Subscribe'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Video Results Section */}
          {finalList.length > 0 && (
            <div className="space-y-4">
              {finalList.map((video) => {
                const ch = channels.find((c) => c.id === video.channelId) || {
                  id: video.channelId,
                  name: video.channelName || 'YouTube',
                  handle: '@channel',
                  verified: Boolean(video.channelVerified),
                  subscribers: 0,
                  avatarUrl: video.channelAvatar,
                  avatarBg: '#18181b',
                  avatarText: (video.channelName || 'YT').slice(0, 2).toUpperCase(),
                  avatarAccent: '#ef4444',
                  bannerGradient: 'from-zinc-900 to-neutral-900',
                  description: '',
                  joinedDate: '',
                  totalViews: '',
                };
                return (
                  <VideoCard
                    key={video.id}
                    video={video}
                    channel={ch}
                    variant="search"
                    isInWatchLater={handlers.watchLaterIds.includes(video.id)}
                    isInQueue={handlers.queueIds.includes(video.id)}
                    onPlay={handlers.onPlayVideo}
                    onOpenChannel={handlers.onOpenChannel}
                    onToggleWatchLater={handlers.onToggleWatchLater}
                    onAddToQueue={handlers.onAddToQueue}
                    onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                    onShare={handlers.onShare}
                    onNotInterested={handlers.onNotInterested}
                    onReport={handlers.onReport}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ChannelView({
  channel,
  videos,
  shorts,
  liveVideos = [],
  memberVideos = [],
  playlists = [],
  hasMoreVideos = false,
  isLoadingChannel = false,
  isLoadingMoreVideos = false,
  onLoadMoreVideos,
  isSubscribed,
  onToggleSubscribe,
  isMember,
  onOpenMembership,
  onOpenShort,
  handlers,
}: {
  channel: Channel;
  videos: Video[];
  shorts: ShortItem[];
  liveVideos?: Video[];
  memberVideos?: Video[];
  playlists?: ChannelPlaylist[];
  hasMoreVideos?: boolean;
  isLoadingChannel?: boolean;
  isLoadingMoreVideos?: boolean;
  onLoadMoreVideos?: () => void;
  isSubscribed: boolean;
  onToggleSubscribe: (channelId: string) => void;
  isMember: boolean;
  onOpenMembership: (channelId: string) => void;
  onOpenShort: (shortId: string) => void;
  handlers: SharedCardHandlers;
}) {
  const [tab, setTab] = useState<'Home' | 'Videos' | 'Shorts' | 'Live' | 'Membership' | 'Playlists' | 'About'>('Home');
  const [videoSort, setVideoSort] = useState<'Latest' | 'Popular' | 'Oldest'>('Latest');
  const [bannerError, setBannerError] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTab('Home');
    setVideoSort('Latest');
    setBannerError(false);
  }, [channel.id]);

  // Filter videos and shorts belonging to this channel (by ID or exact name match during canonical ID resolution)
  const chVideos = videos.filter(
    (v) =>
      v.channelId === channel.id ||
      (channel.name &&
        v.channelName &&
        v.channelName.toLowerCase() === channel.name.toLowerCase())
  );

  const chShorts = shorts.filter(
    (s) =>
      s.channelId === channel.id ||
      (channel.name &&
        s.channelName &&
        s.channelName.toLowerCase() === channel.name.toLowerCase())
  );

  // Genuine members-only videos from the creator's UUMO playlist or official Members-only badge
  const chMemberVideos =
    memberVideos.length > 0
      ? memberVideos
      : chVideos.filter((v) => Boolean(v.isMembersOnly));
  const hasChannelMembership = Boolean(channel.hasMembership || chMemberVideos.length > 0);
  const channelTabs: Array<'Home' | 'Videos' | 'Shorts' | 'Live' | 'Membership' | 'Playlists' | 'About'> =
    hasChannelMembership
      ? ['Home', 'Videos', 'Shorts', 'Live', 'Membership', 'Playlists', 'About']
      : ['Home', 'Videos', 'Shorts', 'Live', 'Playlists', 'About'];

  // Combine dedicated live stream tab items with any live/past-live/upcoming videos in chVideos
  const combinedLiveMap = new Map<string, Video>();
  for (const lv of liveVideos) {
    combinedLiveMap.set(lv.id, lv);
  }
  for (const v of chVideos) {
    if (v.isLive || v.isPastLive || v.isUpcoming) {
      if (!combinedLiveMap.has(v.id)) {
        combinedLiveMap.set(v.id, v);
      }
    }
  }
  const chLive = Array.from(combinedLiveMap.values());

  // Sort channel videos for the Videos tab while preserving chronological order on Latest
  const sortedChVideos = [...chVideos];
  if (videoSort === 'Popular') {
    sortedChVideos.sort((a, b) => b.views - a.views);
  } else if (videoSort === 'Oldest') {
    sortedChVideos.reverse();
  }

  // Infinite scroll IntersectionObserver for the Videos tab
  useEffect(() => {
    if (tab !== 'Videos' || !hasMoreVideos || isLoadingMoreVideos || !onLoadMoreVideos || videoSort !== 'Latest') {
      return;
    }
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMoreVideos();
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [tab, hasMoreVideos, isLoadingMoreVideos, onLoadMoreVideos, videoSort, chVideos.length]);

  const videoCountDisplay =
    channel.videoCountText || `${chVideos.length} ${chVideos.length === 1 ? 'video' : 'videos'}`;

  return (
    <div data-testid="channel-profile-page" className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-14">
      {/* Channel Banner */}
      <div
        className={`h-32 sm:h-48 md:h-52 w-full rounded-2xl overflow-hidden bg-gradient-to-r ${channel.bannerGradient} mt-2 relative`}
      >
        {channel.bannerUrl && !bannerError && (
          <img
            src={channel.bannerUrl}
            alt={`${channel.name} banner`}
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {/* Channel Header Info */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-5">
        <ChannelAvatar channel={channel} size="xl" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1
              data-testid="channel-profile-name"
              className="text-2xl sm:text-4xl font-bold truncate"
            >
              {channel.name}
            </h1>
            {channel.verified && (
              <VerifiedBadgeIcon className="w-5 h-5 text-[#606060] dark:text-[#aaa] shrink-0" />
            )}
          </div>

          <p
            data-testid="channel-profile-meta"
            className="mt-1 text-sm text-[#606060] dark:text-[#aaa] tabular-nums"
          >
            <span className="font-medium text-[#0f0f0f] dark:text-[#f1f1f1]">{channel.handle}</span>
            {channel.subscribers > 0 && (
              <>
                <span> · </span>
                <span>{formatSubscribers(channel.subscribers)}</span>
              </>
            )}
            <span> · </span>
            <span>{videoCountDisplay}</span>
          </p>

          {channel.description && (
            <div className="mt-2 flex items-baseline gap-1 max-w-2xl">
              <p className="text-sm text-[#606060] dark:text-[#aaa] line-clamp-1">
                {channel.description}
              </p>
              <button
                type="button"
                onClick={() => setTab('About')}
                className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline shrink-0"
              >
                ...more
              </button>
            </div>
          )}

          {channel.links && channel.links.length > 0 && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-[#065fd4] dark:text-[#3ea6ff]">
              <a
                href={channel.links[0].url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline font-medium truncate max-w-xs"
              >
                {channel.links[0].url.replace(/^https?:\/\/(www\.)?/, '')}
              </a>
              {channel.links.length > 1 && (
                <button
                  type="button"
                  onClick={() => setTab('About')}
                  className="text-[#606060] dark:text-[#aaa] hover:underline font-medium"
                >
                  and {channel.links.length - 1} more {channel.links.length - 1 === 1 ? 'link' : 'links'}
                </button>
              )}
            </div>
          )}

          <div className="mt-3.5 flex items-center gap-2.5">
            <button
              type="button"
              data-testid="channel-subscribe-button"
              onClick={() => onToggleSubscribe(channel.id)}
              className={`h-9 px-5 rounded-full text-sm font-semibold flex items-center gap-2 transition-colors ${
                isSubscribed
                  ? 'bg-[#f2f2f2] dark:bg-[#272727] text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
                  : 'bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] hover:bg-[#272727] dark:hover:bg-[#d9d9d9]'
              }`}
            >
              {isSubscribed && <BellRing className="w-4 h-4" />}
              <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
            </button>

            {hasChannelMembership && (
              <button
                type="button"
                data-testid="channel-join-button"
                onClick={() => onOpenMembership(channel.id)}
                className="h-9 px-5 rounded-full text-sm font-medium bg-[#f2f2f2] hover:bg-[#e5e5e5] dark:bg-[#272727] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors whitespace-nowrap shrink-0"
              >
                {isMember ? 'Perks' : 'Join'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Complete YouTube Channel Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Channel sections"
        className="mt-6 border-b border-black/10 dark:border-white/10 flex items-center gap-6 overflow-x-auto no-scrollbar"
      >
        {channelTabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            data-testid={`channel-tab-${t.toLowerCase()}`}
            onClick={() => setTab(t)}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === t
                ? 'border-[#0f0f0f] dark:border-white text-[#0f0f0f] dark:text-white'
                : 'border-transparent text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="mt-6">
        {isLoadingChannel && chVideos.length === 0 && chShorts.length === 0 ? (
          <div
            data-testid="channel-loading-shimmer"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx}>
                <div className="w-full aspect-video rounded-xl yt-shimmer" />
                <div className="mt-3 space-y-2">
                  <div className="h-4 yt-shimmer rounded w-11/12" />
                  <div className="h-3 yt-shimmer rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* HOME TAB */}
            {tab === 'Home' && (
              <div data-testid="channel-home-section" className="space-y-10">
                {/* Latest Videos Shelf */}
                <section>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold">Videos</h2>
                      {chVideos.length > 0 && (
                        <span className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                          ({chVideos.length}{hasMoreVideos ? '+' : ''})
                        </span>
                      )}
                    </div>
                    {chVideos.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setTab('Videos')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all videos
                      </button>
                    )}
                  </div>
                  {chVideos.length === 0 ? (
                    <p className="text-sm text-[#606060] dark:text-[#aaa]">
                      No uploaded videos found for this channel.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {chVideos.slice(0, 8).map((v) => (
                        <VideoCard
                          key={v.id}
                          video={v}
                          channel={channel}
                          isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                          isInQueue={handlers.queueIds.includes(v.id)}
                          onPlay={handlers.onPlayVideo}
                          onOpenChannel={handlers.onOpenChannel}
                          onToggleWatchLater={handlers.onToggleWatchLater}
                          onAddToQueue={handlers.onAddToQueue}
                          onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                          onShare={handlers.onShare}
                          onNotInterested={handlers.onNotInterested}
                          onReport={handlers.onReport}
                        />
                      ))}
                    </div>
                  )}
                </section>

                {/* Shorts Shelf on Home */}
                {chShorts.length > 0 && (
                  <section className="pt-4 border-t border-black/10 dark:border-white/10">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold">Shorts</h2>
                      <button
                        type="button"
                        onClick={() => setTab('Shorts')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all Shorts
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {chShorts.slice(0, 6).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onOpenShort(s.id)}
                          className="text-left group"
                        >
                          <div className="aspect-[9/16] rounded-xl overflow-hidden bg-black/15">
                            <img
                              src={s.thumbnail}
                              alt={s.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                            />
                          </div>
                          <p className="mt-2 text-sm font-semibold line-clamp-2">{s.title}</p>
                          <p className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                            {formatViews(s.views)}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Past & Active Live Streams Shelf on Home */}
                {chLive.length > 0 && (
                  <section className="pt-4 border-t border-black/10 dark:border-white/10">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold">Live streams</h2>
                      <button
                        type="button"
                        onClick={() => setTab('Live')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all streams
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {chLive.slice(0, 4).map((v) => (
                        <VideoCard
                          key={v.id}
                          video={v}
                          channel={channel}
                          isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                          isInQueue={handlers.queueIds.includes(v.id)}
                          onPlay={handlers.onPlayVideo}
                          onOpenChannel={handlers.onOpenChannel}
                          onToggleWatchLater={handlers.onToggleWatchLater}
                          onAddToQueue={handlers.onAddToQueue}
                          onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                          onShare={handlers.onShare}
                          onNotInterested={handlers.onNotInterested}
                          onReport={handlers.onReport}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Members-Only Videos Shelf on Home (Only when channel has genuine membership videos) */}
                {chMemberVideos.length > 0 && (
                  <section
                    data-testid="channel-home-members-shelf"
                    className="pt-4 border-t border-black/10 dark:border-white/10"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h2 className="text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                          Members-only videos
                        </h2>
                        <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                          Content for channel members
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('Membership')}
                        className="h-9 px-4 rounded-full text-xs font-medium bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-[#0f0f0f] dark:text-[#f1f1f1] whitespace-nowrap shrink-0"
                      >
                        View all
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {chMemberVideos.slice(0, 4).map((v) => (
                        <VideoCard
                          key={v.id}
                          video={v}
                          channel={channel}
                          isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                          isInQueue={handlers.queueIds.includes(v.id)}
                          onPlay={handlers.onPlayVideo}
                          onOpenChannel={handlers.onOpenChannel}
                          onToggleWatchLater={handlers.onToggleWatchLater}
                          onAddToQueue={handlers.onAddToQueue}
                          onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                          onShare={handlers.onShare}
                          onNotInterested={handlers.onNotInterested}
                          onReport={handlers.onReport}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Playlists Shelf on Home */}
                {playlists.length > 0 && (
                  <section className="pt-4 border-t border-black/10 dark:border-white/10">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold">Created playlists</h2>
                      <button
                        type="button"
                        onClick={() => setTab('Playlists')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all playlists
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {playlists.slice(0, 4).map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            const targetVideoId = pl.firstVideoId || chVideos[0]?.id;
                            if (targetVideoId) handlers.onPlayVideo(targetVideoId);
                          }}
                          className="text-left group"
                        >
                          <div className="relative aspect-video rounded-xl overflow-hidden bg-[#e5e5e5] dark:bg-[#272727]">
                            <img
                              src={pl.thumbnail}
                              alt={pl.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                            />
                            <div className="absolute inset-x-0 bottom-0 h-8 bg-black/80 text-white px-3 flex items-center justify-between text-xs font-medium tabular-nums">
                              <span className="flex items-center gap-1.5">
                                <ListVideo className="w-3.5 h-3.5" />
                                <span>{pl.videoCountText}</span>
                              </span>
                              <span>Play</span>
                            </div>
                          </div>
                          <h3 className="mt-2.5 text-sm font-semibold line-clamp-2 group-hover:underline">
                            {pl.title}
                          </h3>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* VIDEOS TAB (Complete library with pagination & infinite scroll) */}
            {tab === 'Videos' && (
              <div data-testid="channel-videos-section">
                <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
                  <div className="flex items-center gap-2">
                    {(['Latest', 'Popular', 'Oldest'] as const).map((sortMode) => (
                      <button
                        key={sortMode}
                        type="button"
                        onClick={() => setVideoSort(sortMode)}
                        className={`h-8 px-3.5 rounded-lg text-sm font-medium transition-colors ${
                          videoSort === sortMode
                            ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                            : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
                        }`}
                      >
                        {sortMode}
                      </button>
                    ))}
                  </div>
                  <p
                    data-testid="channel-loaded-videos-count"
                    className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums"
                  >
                    Showing {sortedChVideos.length} uploaded {sortedChVideos.length === 1 ? 'video' : 'videos'}
                    {hasMoreVideos ? ' · Scroll for more' : ''}
                  </p>
                </div>

                {sortedChVideos.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                    No uploaded videos available for this channel.
                  </p>
                ) : (
                  <>
                    <div
                      data-testid="channel-videos-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
                    >
                      {sortedChVideos.map((v) => (
                        <VideoCard
                          key={v.id}
                          video={v}
                          channel={channel}
                          isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                          isInQueue={handlers.queueIds.includes(v.id)}
                          onPlay={handlers.onPlayVideo}
                          onOpenChannel={handlers.onOpenChannel}
                          onToggleWatchLater={handlers.onToggleWatchLater}
                          onAddToQueue={handlers.onAddToQueue}
                          onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                          onShare={handlers.onShare}
                          onNotInterested={handlers.onNotInterested}
                          onReport={handlers.onReport}
                        />
                      ))}
                    </div>

                    {/* Infinite Scroll Sentinel + Explicit Load More Button */}
                    {hasMoreVideos && onLoadMoreVideos && (
                      <div
                        ref={loadMoreSentinelRef}
                        className="mt-10 flex flex-col items-center justify-center gap-3"
                      >
                        <button
                          type="button"
                          data-testid="channel-load-more-btn"
                          disabled={isLoadingMoreVideos}
                          onClick={onLoadMoreVideos}
                          className="h-10 px-6 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
                        >
                          {isLoadingMoreVideos && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>
                            {isLoadingMoreVideos ? 'Loading more videos...' : 'Load more videos'}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* SHORTS TAB */}
            {tab === 'Shorts' && (
              <div data-testid="channel-shorts-section">
                {chShorts.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                    This channel has no publicly available Shorts.
                  </p>
                ) : (
                  <div
                    data-testid="channel-shorts-grid"
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
                  >
                    {chShorts.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        data-testid="channel-short-card"
                        onClick={() => onOpenShort(s.id)}
                        className="text-left group"
                      >
                        <div className="aspect-[9/16] rounded-xl overflow-hidden bg-black/15 relative">
                          <img
                            src={s.thumbnail}
                            alt={s.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                          />
                        </div>
                        <p className="mt-2 text-sm font-semibold line-clamp-2">{s.title}</p>
                        <p className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                          {formatViews(s.views)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* LIVE TAB */}
            {tab === 'Live' && (
              <div data-testid="channel-live-section" className="space-y-8">
                {chLive.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                    This channel has no active, upcoming, or archived live streams.
                  </p>
                ) : (
                  <div
                    data-testid="channel-live-grid"
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
                  >
                    {chLive.map((v) => (
                      <VideoCard
                        key={v.id}
                        video={v}
                        channel={channel}
                        isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                        isInQueue={handlers.queueIds.includes(v.id)}
                        onPlay={handlers.onPlayVideo}
                        onOpenChannel={handlers.onOpenChannel}
                        onToggleWatchLater={handlers.onToggleWatchLater}
                        onAddToQueue={handlers.onAddToQueue}
                        onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                        onShare={handlers.onShare}
                        onNotInterested={handlers.onNotInterested}
                        onReport={handlers.onReport}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* MEMBERSHIP TAB (Authentic YouTube Membership Page — zero AI glow) */}
            {tab === 'Membership' && hasChannelMembership && (
              <div data-testid="channel-membership-section" className="space-y-8">
                {/* Official YouTube-style Channel Membership Header Card */}
                <div className="rounded-2xl p-6 bg-[#f2f2f2] dark:bg-[#1f1f1f] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    <ChannelAvatar channel={channel} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-[#606060] dark:text-[#aaaaaa] font-medium">
                        <YouTubeMemberStarIcon className="w-3.5 h-3.5 text-[#107516] dark:text-[#2ba640] shrink-0" />
                        <span>Channel Membership</span>
                      </div>
                      <h2 className="text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1] mt-0.5 truncate">
                        Join {channel.name}
                      </h2>
                      <p className="text-sm text-[#606060] dark:text-[#aaaaaa] mt-1 max-w-2xl">
                        Get access to exclusive members-only videos, loyalty badges next to your name in comments and live chat, and custom channel perks.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMembership(channel.id)}
                    className="h-9 px-5 rounded-full bg-[#0f0f0f] hover:bg-[#272727] text-white dark:bg-[#f1f1f1] dark:hover:bg-[#d9d9d9] dark:text-[#0f0f0f] text-sm font-medium whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    {isMember ? 'View perks' : 'Join'}
                  </button>
                </div>

                {/* Perks Row (Authentic YouTube Perks Breakdown) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[#f8f8f8] dark:bg-[#181818] border border-black/5 dark:border-white/5">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      Loyalty badges
                    </p>
                    <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-1 leading-relaxed">
                      Publicly visible member badge next to your name in comments and live chat.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#f8f8f8] dark:bg-[#181818] border border-black/5 dark:border-white/5">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      Members-only videos
                    </p>
                    <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-1 leading-relaxed">
                      Full access to {chMemberVideos.length}{' '}
                      {chMemberVideos.length === 1 ? 'exclusive video' : 'exclusive videos'} and past member streams.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[#f8f8f8] dark:bg-[#181818] border border-black/5 dark:border-white/5">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                      Custom emoji
                    </p>
                    <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-1 leading-relaxed">
                      Exclusive channel emoji to use in video comments and live chat.
                    </p>
                  </div>
                </div>

                {/* Members-only Videos Shelf */}
                <div>
                  <div className="flex items-baseline justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                        Members-only videos
                      </h3>
                      <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-0.5 tabular-nums">
                        {chMemberVideos.length} {chMemberVideos.length === 1 ? 'video' : 'videos'}
                      </p>
                    </div>
                  </div>

                  {chMemberVideos.length === 0 ? (
                    <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                      No members-only videos found for this channel.
                    </p>
                  ) : (
                    <div
                      data-testid="channel-membership-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
                    >
                      {chMemberVideos.map((v) => (
                        <VideoCard
                          key={v.id}
                          video={v}
                          channel={channel}
                          isInWatchLater={handlers.watchLaterIds.includes(v.id)}
                          isInQueue={handlers.queueIds.includes(v.id)}
                          onPlay={handlers.onPlayVideo}
                          onOpenChannel={handlers.onOpenChannel}
                          onToggleWatchLater={handlers.onToggleWatchLater}
                          onAddToQueue={handlers.onAddToQueue}
                          onOpenSavePlaylist={handlers.onOpenSavePlaylist}
                          onShare={handlers.onShare}
                          onNotInterested={handlers.onNotInterested}
                          onReport={handlers.onReport}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PLAYLISTS TAB */}
            {tab === 'Playlists' && (
              <div data-testid="channel-playlists-section">
                {playlists.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                    This channel has no public playlists.
                  </p>
                ) : (
                  <div
                    data-testid="channel-playlists-grid"
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
                  >
                    {playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        data-testid="channel-playlist-card"
                        onClick={() => {
                          const targetVideoId = pl.firstVideoId || chVideos[0]?.id;
                          if (targetVideoId) handlers.onPlayVideo(targetVideoId);
                        }}
                        className="text-left group"
                      >
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#e5e5e5] dark:bg-[#272727]">
                          <img
                            src={pl.thumbnail}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-8 bg-black/80 text-white px-3 flex items-center justify-between text-xs font-medium tabular-nums">
                            <span className="flex items-center gap-1.5">
                              <ListVideo className="w-3.5 h-3.5" />
                              <span>{pl.videoCountText}</span>
                            </span>
                            <span>View full playlist</span>
                          </div>
                        </div>
                        <h3 className="mt-2.5 text-sm sm:text-base font-semibold line-clamp-2 group-hover:underline">
                          {pl.title}
                        </h3>
                        {pl.updatedAt && (
                          <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">
                            {pl.updatedAt}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ABOUT TAB */}
            {tab === 'About' && (
              <div data-testid="channel-about-section" className="max-w-2xl space-y-6 text-sm">
                <div>
                  <h2 className="font-bold text-base mb-2">Description</h2>
                  <p className="text-[#0f0f0f] dark:text-[#f1f1f1] whitespace-pre-line leading-relaxed">
                    {channel.description || `${channel.name} on YouTube.`}
                  </p>
                </div>

                {channel.links && channel.links.length > 0 && (
                  <div className="pt-4 border-t border-black/10 dark:border-white/10">
                    <h2 className="font-bold text-base mb-3">Links</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {channel.links.map((link, idx) => (
                        <a
                          key={`${link.url}-${idx}`}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#f8f8f8] dark:bg-[#1e1e1e] hover:bg-[#efefef] dark:hover:bg-[#2a2a2a] transition-colors"
                        >
                          <ExternalLink className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-xs text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
                              {link.title}
                            </p>
                            <p className="text-xs text-[#065fd4] dark:text-[#3ea6ff] truncate">
                              {link.url.replace(/^https?:\/\/(www\.)?/, '')}
                            </p>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-black/10 dark:border-white/10">
                  <h2 className="font-bold text-base mb-3">Channel details</h2>
                  <div className="space-y-2.5 text-[#606060] dark:text-[#aaa]">
                    <div className="flex items-center gap-3">
                      <Globe className="w-4 h-4 shrink-0" />
                      <span>
                        {channel.canonicalUrl || `www.youtube.com/${channel.handle}`}
                      </span>
                    </div>
                    {channel.subscribers > 0 && (
                      <div className="flex items-center gap-3">
                        <Users className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{formatSubscribers(channel.subscribers)}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-3">
                      <VideoIcon className="w-4 h-4 shrink-0" />
                      <span className="tabular-nums">{videoCountDisplay}</span>
                    </div>
                    {channel.totalViews && (
                      <div className="flex items-center gap-3">
                        <TrendingUp className="w-4 h-4 shrink-0" />
                        <span className="tabular-nums">{channel.totalViews}</span>
                      </div>
                    )}
                    {channel.joinedDate && (
                      <div className="flex items-center gap-3">
                        <Info className="w-4 h-4 shrink-0" />
                        <span>{channel.joinedDate}</span>
                      </div>
                    )}
                    {channel.country && (
                      <div className="flex items-center gap-3">
                        <Globe className="w-4 h-4 shrink-0" />
                        <span>{channel.country}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function SettingsView({
  theme,
  onToggleTheme,
  autoplay,
  onToggleAutoplay,
  historyPaused,
  onTogglePauseHistory,
  onResetAppData,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
  autoplay: boolean;
  onToggleAutoplay: () => void;
  historyPaused: boolean;
  onTogglePauseHistory: () => void;
  onResetAppData: () => void;
}) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl font-bold mb-6">Settings</h1>

      <div className="divide-y divide-black/10 dark:divide-white/10 border border-black/10 dark:border-white/10 rounded-xl overflow-hidden">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-sm">Appearance</h2>
            <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">
              Choose Light or Dark theme for your YouTube workspace
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-9 px-4 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-medium"
          >
            {theme === 'dark' ? 'Dark theme' : 'Light theme'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-sm">Autoplay next video</h2>
            <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">
              Automatically advance to the next recommended video when playback ends
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleAutoplay}
            className={`h-9 px-4 rounded-full text-sm font-medium ${
              autoplay
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'bg-[#f2f2f2] dark:bg-[#272727]'
            }`}
          >
            {autoplay ? 'On' : 'Off'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-sm">Watch history</h2>
            <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">
              {historyPaused ? 'Watch history is currently paused' : 'Videos you watch are saved to History'}
            </p>
          </div>
          <button
            type="button"
            onClick={onTogglePauseHistory}
            className="h-9 px-4 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-medium"
          >
            {historyPaused ? 'Resume' : 'Pause'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-sm">Reset local library</h2>
            <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5">
              Clear saved subscriptions, playlists, and watch history
            </p>
          </div>
          <button
            type="button"
            onClick={onResetAppData}
            className="h-9 px-4 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-medium text-[#cc0000]"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
