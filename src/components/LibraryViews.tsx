import React, { useState } from 'react';
import {
  Check,
  Clock,
  ListVideo,
  PauseCircle,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { VideoCard } from './VideoCard';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon } from './YouTubeIcons';
import { CATEGORY_CHIPS, MEMBERSHIP_TIERS } from '../constants/youtubeConfig';
import { formatDuration, formatSubscribers, formatViews } from '../utils/youtubeLogic';
import type { Channel, HistoryEntry, Playlist, ShortItem, ThemeMode, Video } from '../types/youtube';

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
  isSearching = false,
  handlers,
}: {
  query: string;
  videos: Video[];
  channels: Channel[];
  isSearching?: boolean;
  handlers: SharedCardHandlers;
}) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const finalList = videos.filter((v) => {
    if (categoryFilter === 'All') return true;
    if (categoryFilter === 'Live') return Boolean(v.isLive);
    if (categoryFilter === 'Members only') return Boolean(v.isMembersOnly);
    return v.category.toLowerCase() === categoryFilter.toLowerCase();
  });

  return (
    <div className="px-4 sm:px-6 py-4 max-w-[1100px] mx-auto">
      <div className="flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar">
        {CATEGORY_CHIPS.slice(0, 9).map((chip) => (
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
      ) : finalList.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg font-semibold">No results found for “{query}”</p>
          <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1">
            Try different keywords or remove search filters.
          </p>
        </div>
      ) : (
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
  );
}

export function ChannelView({
  channel,
  videos,
  shorts,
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
  isSubscribed: boolean;
  onToggleSubscribe: (channelId: string) => void;
  isMember: boolean;
  onOpenMembership: (channelId: string) => void;
  onOpenShort: (shortId: string) => void;
  handlers: SharedCardHandlers;
}) {
  const [tab, setTab] = useState<'Home' | 'Videos' | 'Shorts' | 'Live' | 'Membership' | 'About'>('Home');
  const chVideos = videos.filter((v) => v.channelId === channel.id);
  const chShorts = shorts.filter((s) => s.channelId === channel.id);
  const chLive = chVideos.filter((v) => Boolean(v.isLive));
  const chMembers = chVideos.filter((v) => Boolean(v.isMembersOnly));

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-10">
      <div className={`h-32 sm:h-48 w-full rounded-2xl bg-gradient-to-r ${channel.bannerGradient} mt-2`} />

      <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-5">
        <ChannelAvatar channel={channel} size="xl" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-4xl font-bold truncate">{channel.name}</h1>
            {channel.verified && <VerifiedBadgeIcon className="w-5 h-5 text-[#606060] dark:text-[#aaa] shrink-0" />}
          </div>
          <p className="mt-1 text-sm text-[#606060] dark:text-[#aaa] tabular-nums">
            {channel.handle} · {formatSubscribers(isSubscribed ? channel.subscribers + 1 : channel.subscribers)} ·{' '}
            {chVideos.length} videos
          </p>
          <p className="mt-2 text-sm text-[#606060] dark:text-[#aaa] line-clamp-2 max-w-2xl">
            {channel.description}
          </p>
          <div className="mt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onToggleSubscribe(channel.id)}
              className={`h-9 px-5 rounded-full text-sm font-semibold transition-colors ${
                isSubscribed
                  ? 'bg-[#f2f2f2] dark:bg-[#272727] text-[#0f0f0f] dark:text-[#f1f1f1]'
                  : 'bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f]'
              }`}
            >
              {isSubscribed ? 'Subscribed' : 'Subscribe'}
            </button>
            <button
              type="button"
              onClick={() => onOpenMembership(channel.id)}
              className={`h-9 px-5 rounded-full text-sm font-semibold flex items-center gap-1.5 border transition-colors ${
                isMember
                  ? 'border-[#0f7828]/40 bg-[#e5f6eb] text-[#0f7828] dark:bg-[#0f2f1d] dark:text-[#2ba640]'
                  : 'border-black/15 dark:border-white/20 hover:bg-[#f2f2f2] dark:hover:bg-[#272727]'
              }`}
            >
              {isMember ? <Check className="w-4 h-4" /> : <Sparkles className="w-4 h-4 text-[#0f7828] dark:text-[#2ba640]" />}
              <span>{isMember ? 'Member' : 'Join'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 border-b border-black/10 dark:border-white/10 flex items-center gap-6 overflow-x-auto no-scrollbar">
        {(['Home', 'Videos', 'Shorts', 'Live', 'Membership', 'About'] as const).map((t) => (
          <button
            key={t}
            type="button"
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

      <div className="mt-6">
        {(tab === 'Home' || tab === 'Videos') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
            {chVideos.length === 0 ? (
              <p className="text-sm text-[#606060] dark:text-[#aaa]">No uploaded videos loaded for this channel yet.</p>
            ) : (
              chVideos.map((v) => (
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
              ))
            )}
          </div>
        )}

        {tab === 'Shorts' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {chShorts.length === 0 ? (
              <p className="text-sm text-[#606060] dark:text-[#aaa]">No Shorts loaded for this channel yet.</p>
            ) : (
              chShorts.map((s) => (
                <button key={s.id} type="button" onClick={() => onOpenShort(s.id)} className="text-left group">
                  <div className="aspect-[9/16] rounded-xl overflow-hidden bg-black/15">
                    <img
                      src={s.thumbnail}
                      alt={s.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold line-clamp-2">{s.title}</p>
                  <p className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">{formatViews(s.views)}</p>
                </button>
              ))
            )}
          </div>
        )}

        {tab === 'Live' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
            {chLive.length === 0 ? (
              <p className="text-sm text-[#606060] dark:text-[#aaa]">No active live streams on this channel right now.</p>
            ) : (
              chLive.map((v) => (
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
              ))
            )}
          </div>
        )}

        {tab === 'Membership' && (
          <div className="space-y-6">
            <div className="rounded-2xl p-6 bg-[#e5f6eb] dark:bg-[#0f2f1d] border border-[#0f7828]/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0f7828] dark:text-[#2ba640]">
                  <Sparkles className="w-4 h-4" />
                  Channel Perks & Exclusive Videos
                </span>
                <h2 className="text-xl font-bold mt-1">
                  {isMember ? `You are a ${channel.name} member` : `Join ${channel.name} Membership`}
                </h2>
                <p className="text-sm text-[#606060] dark:text-[#ccc] mt-1 max-w-xl">
                  Members get early access to uncut studio videos, custom live chat badges, and members-only masterclasses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenMembership(channel.id)}
                className="h-10 px-5 rounded-full bg-[#0f7828] hover:bg-[#0b5c1e] text-white text-sm font-semibold shrink-0"
              >
                {isMember ? 'Manage membership' : `View ${MEMBERSHIP_TIERS.length} tiers`}
              </button>
            </div>

            {chMembers.length > 0 && (
              <div>
                <h3 className="text-base font-bold mb-4">Members-only videos</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                  {chMembers.map((v) => (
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
              </div>
            )}
          </div>
        )}

        {tab === 'About' && (
          <div className="max-w-xl space-y-4 text-sm">
            <div>
              <h2 className="font-semibold text-base mb-1">Description</h2>
              <p className="text-[#606060] dark:text-[#aaa] leading-relaxed">{channel.description || 'YouTube Channel'}</p>
            </div>
            <div>
              <h2 className="font-semibold text-base mb-1">Stats</h2>
              <p className="text-[#606060] dark:text-[#aaa]">{channel.joinedDate}</p>
              {channel.totalViews && (
                <p className="text-[#606060] dark:text-[#aaa] tabular-nums">{channel.totalViews}</p>
              )}
            </div>
          </div>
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
