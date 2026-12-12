import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Check,
  Clock,
  ExternalLink,
  Globe,
  Home,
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
import { SubscribeButton } from './SubscribeButton';
import { VerifiedBadgeIcon, YouTubeMemberStarIcon } from './YouTubeIcons';
import { CATEGORY_CHIPS } from '../constants/youtubeConfig';
import {
  buildSubscriptionFeedVideos,
  deduplicateChannelsList,
  formatDuration,
  formatSubscribers,
  formatViews,
  getChannelVideosForCreator,
  hasChannelUnseenNewUploads,
  sortSubscribedCreatorsByLatestUpload,
} from '../utils/youtubeLogic';
import type {
  Channel,
  ChannelPlaylist,
  HistoryEntry,
  Playlist,
  ShortItem,
  SubscriptionNotificationPref,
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
  subscribedChannelsList = [],
  notificationPrefs = {},
  onToggleSubscribe,
  onChangeNotificationPref,
  joinedChannelIds = [],
  joinedChannelsList = [],
  joinedTierMap = {},
  onOpenMembershipCreator,
  onLeaveMembership,
  viewedVideoIds = [],
  acknowledgedChannelAt = {},
  onAcknowledgeChannelUploads,
  onAcknowledgeAllUploads,
  initialTab = 'all',
  handlers,
}: {
  videos: Video[];
  channels: Channel[];
  subscribedChannelIds: string[];
  subscribedChannelsList?: Channel[];
  notificationPrefs?: Record<string, SubscriptionNotificationPref>;
  onToggleSubscribe: (channelId: string) => void;
  onChangeNotificationPref?: (channelId: string, pref: SubscriptionNotificationPref) => void;
  joinedChannelIds?: string[];
  joinedChannelsList?: Channel[];
  joinedTierMap?: Record<string, string>;
  onOpenMembershipCreator: (channelId: string) => void;
  onLeaveMembership?: (channelId: string) => void;
  viewedVideoIds?: string[];
  acknowledgedChannelAt?: Record<string, number>;
  onAcknowledgeChannelUploads?: (channelId: string) => void;
  onAcknowledgeAllUploads?: () => void;
  initialTab?: 'all' | 'channels' | 'memberships';
  handlers: SharedCardHandlers;
}) {
  const [sectionTab, setSectionTab] = useState<'all' | 'channels' | 'memberships'>(initialTab);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('ALL');

  // Build deduplicated subscribed channels list and sort by latest uploads first
  const rawSubChannels = deduplicateChannelsList([
    ...subscribedChannelsList,
    ...channels.filter((c) => subscribedChannelIds.includes(c.id)),
  ]).filter((c) => subscribedChannelIds.includes(c.id));

  const sortedSubChannels = sortSubscribedCreatorsByLatestUpload(
    rawSubChannels,
    videos,
    viewedVideoIds,
    acknowledgedChannelAt
  );

  // Build deduplicated joined membership creators list (completely independent from subscribedChannelIds!)
  const joinedChannels = deduplicateChannelsList([
    ...joinedChannelsList,
    ...channels.filter((c) => joinedChannelIds.includes(c.id)),
  ]).filter((c) => joinedChannelIds.includes(c.id));

  const feedVideos = buildSubscriptionFeedVideos(sortedSubChannels, videos, selectedChannelId);
  const viewedSet = new Set(viewedVideoIds);

  const unseenCreatorCount = sortedSubChannels.filter((ch) =>
    hasChannelUnseenNewUploads(ch, videos, viewedVideoIds, acknowledgedChannelAt)
  ).length;

  return (
    <div data-testid="subscriptions-view" className="px-4 sm:px-6 py-5 max-w-[1600px] mx-auto space-y-6">
      {/* Top Header + 3-Section Switcher: All Subscriptions | Channels | Memberships */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
        <div>
          <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[#0f0f0f] dark:text-[#f1f1f1]">
            Subscriptions
          </h1>
          <p className="text-xs sm:text-sm text-[#606060] dark:text-[#aaa] mt-0.5">
            Latest uploads from your subscribed creators and your active channel memberships
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Subscription sections"
            className="inline-flex items-center p-1 rounded-full yt-liquid-glass-pill"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sectionTab === 'all'}
              data-testid="subscriptions-tab-all"
              onClick={() => setSectionTab('all')}
              className={`h-8 px-4 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                sectionTab === 'all'
                  ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] shadow-sm'
                  : 'text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]'
              }`}
            >
              All Subscriptions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sectionTab === 'channels'}
              data-testid="subscriptions-tab-channels"
              onClick={() => setSectionTab('channels')}
              className={`h-8 px-4 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                sectionTab === 'channels'
                  ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] shadow-sm'
                  : 'text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]'
              }`}
            >
              <span>Channels</span>
              <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/15 text-[11px] tabular-nums">
                {sortedSubChannels.length}
              </span>
              {unseenCreatorCount > 0 && (
                <span
                  data-testid="channels-tab-blue-dot"
                  className="w-2 h-2 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff]"
                />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sectionTab === 'memberships'}
              data-testid="subscriptions-tab-memberships"
              onClick={() => setSectionTab('memberships')}
              className={`h-8 px-4 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                sectionTab === 'memberships'
                  ? 'bg-[#107516] text-white dark:bg-[#2ba640] dark:text-[#0f0f0f] shadow-sm'
                  : 'text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1]'
              }`}
            >
              <YouTubeMemberStarIcon className="w-3.5 h-3.5 text-[#107516] dark:text-[#2ba640]" />
              <span>Memberships</span>
              <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/15 text-[11px] tabular-nums">
                {joinedChannels.length}
              </span>
            </button>
          </div>

          {unseenCreatorCount > 0 && onAcknowledgeAllUploads && (
            <button
              type="button"
              data-testid="mark-all-uploads-seen-btn"
              onClick={onAcknowledgeAllUploads}
              className="h-8 px-3.5 rounded-full yt-liquid-glass-pill text-xs font-medium text-[#065fd4] dark:text-[#3ea6ff] flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Mark new uploads as seen</span>
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: ALL SUBSCRIPTIONS */}
      {sectionTab === 'all' && (
        <div className="space-y-6">
          {/* Quick Memberships Avatar Shelf (if user has joined any creators) */}
          {joinedChannels.length > 0 && (
            <div
              data-testid="subscriptions-memberships-quick-shelf"
              className="p-4 rounded-2xl yt-liquid-glass-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#107516]/15 dark:bg-[#2ba640]/20 text-[#107516] dark:text-[#2ba640] flex items-center justify-center shrink-0">
                  <YouTubeMemberStarIcon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                    Your Active Memberships
                  </h2>
                  <p className="text-xs text-[#606060] dark:text-[#aaa]">
                    Click a creator’s profile picture to open their dedicated Member-Only Videos page
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
                {joinedChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`quick-membership-avatar-${ch.id}`}
                    onClick={() => onOpenMembershipCreator(ch.id)}
                    title={`Open ${ch.name} Member-Only Videos`}
                    className="group flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full yt-liquid-glass-pill hover:border-[#2ba640]/50 transition-all shrink-0"
                  >
                    <div className="relative">
                      <ChannelAvatar channel={ch} size="sm" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#0f0f0f]">
                        <YouTubeMemberStarIcon className="w-2.5 h-2.5" />
                      </span>
                    </div>
                    <div className="text-left">
                      <p className="text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] group-hover:text-[#107516] dark:group-hover:text-[#2ba640] transition-colors">
                        {ch.name}
                      </p>
                      <p className="text-[10px] text-[#107516] dark:text-[#2ba640] font-medium">
                        {joinedTierMap[ch.id] || 'Member'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Subscribed Creators Strip (Ordered by Latest Uploads First + Blue New Video Dot) */}
          {sortedSubChannels.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                  Subscribed Creators
                </h2>
                <button
                  type="button"
                  onClick={() => setSectionTab('channels')}
                  className="text-xs font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:underline"
                >
                  Manage all ({sortedSubChannels.length})
                </button>
              </div>

              <div
                data-testid="subscribed-creators-strip"
                className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1"
              >
                <button
                  type="button"
                  data-testid="filter-all-subscribed-channels"
                  onClick={() => setSelectedChannelId('ALL')}
                  className={`h-10 px-4 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
                    selectedChannelId === 'ALL'
                      ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                      : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
                  }`}
                >
                  All uploads
                </button>

                {sortedSubChannels.map((ch) => {
                  const hasNew = hasChannelUnseenNewUploads(
                    ch,
                    videos,
                    viewedVideoIds,
                    acknowledgedChannelAt
                  );
                  const isSelected = selectedChannelId === ch.id;

                  return (
                    <div
                      key={ch.id}
                      data-testid={`subscribed-creator-pill-${ch.id}`}
                      className={`h-10 pl-1.5 pr-3 rounded-full flex items-center gap-2 shrink-0 transition-all ${
                        isSelected
                          ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                          : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
                      }`}
                    >
                      {/* Clicking the creator's avatar opens their channel page */}
                      <button
                        type="button"
                        data-testid={`subscribed-creator-avatar-${ch.id}`}
                        onClick={() => {
                          onAcknowledgeChannelUploads?.(ch.id);
                          handlers.onOpenChannel(ch.id);
                        }}
                        title={`Open ${ch.name} channel page`}
                        className="relative rounded-full focus:outline-none group"
                      >
                        <ChannelAvatar
                          channel={ch}
                          size="xs"
                          className="group-hover:ring-2 group-hover:ring-[#065fd4] transition-all"
                        />
                      </button>

                      {/* Clicking the creator's name filters the feed or opens channel on double click */}
                      <button
                        type="button"
                        data-testid={`subscribed-creator-filter-${ch.id}`}
                        onClick={() =>
                          setSelectedChannelId((prev) => (prev === ch.id ? 'ALL' : ch.id))
                        }
                        className="text-xs sm:text-sm font-medium whitespace-nowrap flex items-center gap-1.5"
                      >
                        <span>{ch.name}</span>
                        {hasNew && (
                          <span
                            data-testid="new-video-blue-dot"
                            title="New unviewed upload"
                            className="w-2 h-2 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] shrink-0"
                          />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Creator Quick Banner when filtered */}
          {selectedChannelId !== 'ALL' && (
            <div className="p-3.5 rounded-2xl yt-liquid-glass-card flex flex-wrap items-center justify-between gap-3">
              {(() => {
                const activeCh = sortedSubChannels.find((c) => c.id === selectedChannelId);
                if (!activeCh) return null;
                return (
                  <>
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => handlers.onOpenChannel(activeCh.id)}
                        className="shrink-0"
                      >
                        <ChannelAvatar channel={activeCh} size="md" />
                      </button>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => handlers.onOpenChannel(activeCh.id)}
                          className="text-sm font-bold hover:underline flex items-center gap-1"
                        >
                          <span className="truncate">{activeCh.name}</span>
                          {activeCh.verified && (
                            <VerifiedBadgeIcon className="w-3.5 h-3.5 text-[#606060] dark:text-[#aaa]" />
                          )}
                        </button>
                        <p className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                          {activeCh.handle}
                          {activeCh.subscribers > 0
                            ? ` · ${formatSubscribers(activeCh.subscribers)}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlers.onOpenChannel(activeCh.id)}
                        className="h-8 px-3.5 rounded-full yt-liquid-glass-pill text-xs font-semibold"
                      >
                        Visit channel
                      </button>
                      <SubscribeButton
                        channelId={activeCh.id}
                        channelName={activeCh.name}
                        isSubscribed={subscribedChannelIds.includes(activeCh.id)}
                        notificationPref={notificationPrefs[activeCh.id] || 'personalized'}
                        onToggleSubscribe={onToggleSubscribe}
                        onChangeNotificationPref={onChangeNotificationPref}
                        size="sm"
                        testId={`sub-strip-subscribe-btn-${activeCh.id}`}
                      />
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Latest Videos Feed from Subscribed Creators */}
          {sortedSubChannels.length === 0 ? (
            <div
              data-testid="subscriptions-empty-state"
              className="py-16 text-center max-w-md mx-auto yt-liquid-glass-card rounded-2xl p-8"
            >
              <p className="text-lg font-bold">Don’t miss new videos</p>
              <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1.5">
                Subscribe to any creator on their channel or video page to see their latest uploads prioritized here.
              </p>
            </div>
          ) : feedVideos.length === 0 ? (
            <div className="py-14 text-center max-w-md mx-auto">
              <p className="text-base font-semibold">No recent uploads found in feed</p>
              <p className="text-xs text-[#606060] dark:text-[#aaa] mt-1">
                Click any creator’s avatar above to open their full channel library.
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[18px] font-bold">Latest uploads</h2>
                <span className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                  {feedVideos.length} {feedVideos.length === 1 ? 'video' : 'videos'} · Newest first
                </span>
              </div>
              <div
                data-testid="subscriptions-feed-grid"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
              >
                {feedVideos.map((v) => {
                  const ch =
                    sortedSubChannels.find((c) => c.id === v.channelId) ||
                    channels.find((c) => c.id === v.channelId) ||
                    sortedSubChannels[0];
                  if (!ch) return null;
                  const isUnseen =
                    !viewedSet.has(v.id) &&
                    (v.uploadedTimestamp || 0) > (acknowledgedChannelAt[ch.id] || 0);
                  return (
                    <div key={v.id} className="relative">
                      {isUnseen && (
                        <span
                          data-testid="feed-video-new-badge"
                          className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#065fd4] text-white text-[10px] font-bold shadow-md pointer-events-none"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                          <span>NEW</span>
                        </span>
                      )}
                      <VideoCard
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
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: CHANNELS DIRECTORY (All Subscribed Creators with Avatar -> Channel Page & Direct Unsubscribe) */}
      {sectionTab === 'channels' && (
        <div data-testid="subscriptions-channels-section" className="space-y-4">
          {sortedSubChannels.length === 0 ? (
            <div className="py-16 text-center max-w-md mx-auto yt-liquid-glass-card rounded-2xl p-8">
              <p className="text-lg font-bold">No subscribed channels yet</p>
              <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1">
                Click Subscribe on any creator’s channel or video to add them to your Subscription section.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sortedSubChannels.map((ch) => {
                const hasNew = hasChannelUnseenNewUploads(
                  ch,
                  videos,
                  viewedVideoIds,
                  acknowledgedChannelAt
                );
                const creatorVideos = getChannelVideosForCreator(ch, videos);
                const latestVideo = creatorVideos[0];

                return (
                  <div
                    key={ch.id}
                    data-testid={`subscription-channel-card-${ch.id}`}
                    className="p-4 rounded-2xl yt-liquid-glass-card flex items-center justify-between gap-4 hover:border-black/20 dark:hover:border-white/20 transition-all"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      {/* Clickable Creator Avatar -> Opens Creator's Channel Page */}
                      <button
                        type="button"
                        data-testid={`channel-card-avatar-${ch.id}`}
                        onClick={() => {
                          onAcknowledgeChannelUploads?.(ch.id);
                          handlers.onOpenChannel(ch.id);
                        }}
                        aria-label={`Open ${ch.name} channel`}
                        className="relative shrink-0 rounded-full group focus:outline-none"
                      >
                        <ChannelAvatar
                          channel={ch}
                          size="lg"
                          className="group-hover:scale-105 transition-transform"
                        />
                        {hasNew && (
                          <span
                            data-testid="new-video-blue-dot"
                            title="New uploads available"
                            className="absolute top-0 right-0 w-3 h-3 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] ring-2 ring-white dark:ring-[#0f0f0f]"
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`channel-card-name-${ch.id}`}
                            onClick={() => {
                              onAcknowledgeChannelUploads?.(ch.id);
                              handlers.onOpenChannel(ch.id);
                            }}
                            className="text-base font-bold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline truncate text-left"
                          >
                            {ch.name}
                          </button>
                          {ch.verified && (
                            <VerifiedBadgeIcon className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                          )}
                          {hasNew && (
                            <span className="px-2 py-0.5 rounded-full bg-[#065fd4]/12 dark:bg-[#3ea6ff]/18 text-[#065fd4] dark:text-[#3ea6ff] text-[10px] font-bold shrink-0">
                              New upload
                            </span>
                          )}
                        </div>

                        <p
                          data-testid={`channel-card-meta-${ch.id}`}
                          className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums truncate mt-0.5"
                        >
                          <span>{ch.handle}</span>
                          {ch.subscribers > 0 && (
                            <>
                              <span> · </span>
                              <span>{formatSubscribers(ch.subscribers)}</span>
                            </>
                          )}
                        </p>

                        {latestVideo && (
                          <p className="text-[11px] text-[#606060] dark:text-[#aaa] truncate mt-1">
                            Latest: <span className="font-medium text-[#0f0f0f] dark:text-[#f1f1f1]">{latestVideo.title}</span>{' '}
                            ({latestVideo.uploadedAt})
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <SubscribeButton
                        channelId={ch.id}
                        channelName={ch.name}
                        isSubscribed={subscribedChannelIds.includes(ch.id)}
                        notificationPref={notificationPrefs[ch.id] || 'personalized'}
                        onToggleSubscribe={onToggleSubscribe}
                        onChangeNotificationPref={onChangeNotificationPref}
                        size="sm"
                        testId={`channel-card-subscribe-btn-${ch.id}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: MEMBERSHIPS AREA (Joined Creators -> Click Avatar to Open Dedicated Member-Only Videos Page) */}
      {sectionTab === 'memberships' && (
        <div data-testid="subscriptions-memberships-section" className="space-y-6">
          {joinedChannels.length === 0 ? (
            <div
              data-testid="memberships-empty-state"
              className="py-16 text-center max-w-md mx-auto yt-liquid-glass-card rounded-2xl p-8"
            >
              <div className="w-12 h-12 mx-auto rounded-full bg-[#107516]/15 dark:bg-[#2ba640]/20 text-[#107516] dark:text-[#2ba640] flex items-center justify-center mb-3">
                <YouTubeMemberStarIcon className="w-6 h-6" />
              </div>
              <p className="text-lg font-bold">No active channel memberships</p>
              <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1.5">
                Click the <strong>Join</strong> button on any creator’s channel or video to unlock their Member-Only Videos hub here.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Circular Creator Profile Logos Row (Click Avatar -> Open Dedicated Member-Only Videos Page) */}
              <div>
                <h2 className="text-sm font-bold text-[#0f0f0f] dark:text-[#f1f1f1] mb-3">
                  Joined Creators — Click a creator’s profile picture to open their Member-Only Videos
                </h2>
                <div
                  data-testid="membership-creators-avatar-row"
                  className="flex items-center gap-5 overflow-x-auto no-scrollbar py-2"
                >
                  {joinedChannels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      data-testid={`membership-creator-avatar-btn-${ch.id}`}
                      onClick={() => onOpenMembershipCreator(ch.id)}
                      className="group flex flex-col items-center gap-2 w-24 shrink-0 text-center focus:outline-none"
                    >
                      <div className="relative p-1 rounded-full bg-gradient-to-tr from-[#107516] via-[#2ba640] to-[#3ea6ff] group-hover:scale-105 transition-transform">
                        <div className="rounded-full p-0.5 bg-white dark:bg-[#0f0f0f]">
                          <ChannelAvatar channel={ch} size="lg" />
                        </div>
                        <span className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#0f0f0f]">
                          <YouTubeMemberStarIcon className="w-3 h-3" />
                        </span>
                      </div>
                      <div className="w-full">
                        <p className="text-xs font-bold text-[#0f0f0f] dark:text-[#f1f1f1] truncate group-hover:text-[#107516] dark:group-hover:text-[#2ba640]">
                          {ch.name}
                        </p>
                        <p className="text-[10px] font-semibold text-[#107516] dark:text-[#2ba640] truncate">
                          {joinedTierMap[ch.id] || 'Member'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Detailed Membership Creator Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {joinedChannels.map((ch) => {
                  const tierName = joinedTierMap[ch.id] || 'Member';
                  return (
                    <div
                      key={ch.id}
                      data-testid={`membership-creator-card-${ch.id}`}
                      className="p-5 rounded-2xl yt-liquid-glass-card border border-[#2ba640]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenMembershipCreator(ch.id)}
                          aria-label={`Open ${ch.name} dedicated membership page`}
                          className="relative shrink-0 group"
                        >
                          <ChannelAvatar
                            channel={ch}
                            size="lg"
                            className="group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#0f0f0f]">
                            <YouTubeMemberStarIcon className="w-3 h-3" />
                          </span>
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onOpenMembershipCreator(ch.id)}
                              className="text-base font-bold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline truncate text-left"
                            >
                              {ch.name}
                            </button>
                            {ch.verified && (
                              <VerifiedBadgeIcon className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                            )}
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#107516]/15 dark:bg-[#2ba640]/20 text-[#107516] dark:text-[#2ba640] text-[11px] font-semibold">
                              <YouTubeMemberStarIcon className="w-3 h-3" />
                              <span>Joined · {tierName}</span>
                            </span>
                          </div>
                          <p className="text-xs text-[#606060] dark:text-[#aaa] mt-0.5 tabular-nums">
                            {ch.handle}
                            {ch.subscribers > 0 ? ` · ${formatSubscribers(ch.subscribers)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid={`open-member-videos-btn-${ch.id}`}
                          onClick={() => onOpenMembershipCreator(ch.id)}
                          className="h-9 px-4 rounded-full bg-[#107516] hover:bg-[#0d6212] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                        >
                          Member-only videos
                        </button>
                        {onLeaveMembership && (
                          <button
                            type="button"
                            data-testid={`card-leave-membership-btn-${ch.id}`}
                            onClick={() => onLeaveMembership(ch.id)}
                            className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-xs font-semibold text-[#cc0000] dark:text-[#ff6b6b] hover:bg-[#cc0000]/10 whitespace-nowrap"
                          >
                            Leave
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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
  joinedChannelIds = [],
  onOpenMembership,
  isSearching = false,
  onBack,
  backLabel = 'Back to Home',
  onGoHome,
  handlers,
}: {
  query: string;
  videos: Video[];
  channels: Channel[];
  matchedChannels?: Channel[];
  subscribedChannelIds?: string[];
  onToggleSubscribe?: (channelId: string) => void;
  joinedChannelIds?: string[];
  onOpenMembership?: (channelId: string) => void;
  isSearching?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onGoHome?: () => void;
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
      {/* Top Back to Home / Previous View Bar */}
      {(onBack || onGoHome) && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                data-testid="search-back-button"
                onClick={onBack}
                className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{backLabel}</span>
              </button>
            )}
            {onGoHome && backLabel !== 'Back to Home' && (
              <button
                type="button"
                data-testid="search-home-button"
                onClick={onGoHome}
                className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" />
                <span>Home</span>
              </button>
            )}
          </div>
          {query && (
            <span className="text-xs sm:text-sm text-[#606060] dark:text-[#aaa] truncate max-w-full">
              Search results for <strong className="text-[#0f0f0f] dark:text-[#f1f1f1]">“{query}”</strong>
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar">
        {filterChips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => setCategoryFilter(chip)}
            className={`h-8 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === chip
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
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
                const enrichedCh =
                  channels.find(
                    (c) =>
                      c.id === ch.id ||
                      (c.id.startsWith('UC') && c.name.toLowerCase() === ch.name.toLowerCase())
                  ) || ch;
                const hasRealMembership = Boolean(ch.hasMembership || enrichedCh.hasMembership);
                const isSub = subscribedChannelIds.includes(ch.id);
                const isMember = joinedChannelIds.includes(ch.id);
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
                      <ChannelAvatar channel={enrichedCh} size="xl" className="!w-24 !h-24 sm:!w-32 sm:!h-32" />
                    </div>

                    <div className="flex-1 min-w-0 text-center sm:text-left">
                      <div className="flex items-center justify-center sm:justify-start gap-1.5">
                        <h2
                          data-testid="search-channel-name"
                          className="text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1] truncate"
                        >
                          {enrichedCh.name}
                        </h2>
                        {enrichedCh.verified && (
                          <VerifiedBadgeIcon className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                        )}
                      </div>

                      <p
                        data-testid="search-channel-meta"
                        className="mt-1 text-xs sm:text-sm text-[#606060] dark:text-[#aaa] tabular-nums"
                      >
                        <span>{enrichedCh.handle}</span>
                        {enrichedCh.subscribers > 0 && (
                          <>
                            <span> · </span>
                            <span>{formatSubscribers(enrichedCh.subscribers)}</span>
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

                    <div className="shrink-0 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {onOpenMembership && (hasRealMembership || isMember) && (
                        <button
                          type="button"
                          data-testid="search-channel-join-btn"
                          onClick={() => onOpenMembership(ch.id)}
                          className={`h-9 px-4 rounded-full text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                            isMember
                              ? 'bg-[#107516]/12 dark:bg-[#2ba640]/18 text-[#107516] dark:text-[#2ba640] border border-[#107516]/30 dark:border-[#2ba640]/35 font-semibold'
                              : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
                          }`}
                        >
                          {isMember && <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />}
                          <span>{isMember ? 'Joined' : 'Join'}</span>
                        </button>
                      )}
                      {onToggleSubscribe && (
                        <SubscribeButton
                          channelId={ch.id}
                          channelName={ch.name}
                          isSubscribed={isSub}
                          onToggleSubscribe={onToggleSubscribe}
                          testId="search-channel-subscribe-btn"
                        />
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
  latestVideos,
  shorts,
  latestShorts,
  liveVideos = [],
  memberVideos = [],
  playlists = [],
  videoSort: controlledVideoSort,
  shortSort: controlledShortSort,
  onChangeVideoSort,
  onChangeShortSort,
  hasMoreVideos = false,
  hasMoreShorts = false,
  hasMoreLatestVideos,
  hasMoreLatestShorts,
  isLoadingChannel = false,
  isLoadingVideosSort = false,
  isLoadingShortsSort = false,
  isLoadingMoreVideos = false,
  isLoadingMoreShorts = false,
  onLoadMoreVideos,
  onLoadMoreShorts,
  isSubscribed,
  notificationPref = 'personalized',
  onToggleSubscribe,
  onChangeNotificationPref,
  isMember,
  onOpenMembership,
  onOpenMembershipCreator,
  onOpenShort,
  onBack,
  backLabel = 'Back to Home',
  onGoHome,
  handlers,
}: {
  channel: Channel;
  videos: Video[];
  latestVideos?: Video[];
  shorts: ShortItem[];
  latestShorts?: ShortItem[];
  liveVideos?: Video[];
  memberVideos?: Video[];
  playlists?: ChannelPlaylist[];
  videoSort?: 'Latest' | 'Popular' | 'Oldest';
  shortSort?: 'Latest' | 'Popular' | 'Oldest';
  onChangeVideoSort?: (sort: 'Latest' | 'Popular' | 'Oldest') => void;
  onChangeShortSort?: (sort: 'Latest' | 'Popular' | 'Oldest') => void;
  hasMoreVideos?: boolean;
  hasMoreShorts?: boolean;
  hasMoreLatestVideos?: boolean;
  hasMoreLatestShorts?: boolean;
  isLoadingChannel?: boolean;
  isLoadingVideosSort?: boolean;
  isLoadingShortsSort?: boolean;
  isLoadingMoreVideos?: boolean;
  isLoadingMoreShorts?: boolean;
  onLoadMoreVideos?: () => void;
  onLoadMoreShorts?: () => void;
  isSubscribed: boolean;
  notificationPref?: SubscriptionNotificationPref;
  onToggleSubscribe: (channelId: string) => void;
  onChangeNotificationPref?: (channelId: string, pref: SubscriptionNotificationPref) => void;
  isMember: boolean;
  onOpenMembership: (channelId: string) => void;
  onOpenMembershipCreator?: (channelId: string) => void;
  onOpenShort: (shortId: string) => void;
  onBack?: () => void;
  backLabel?: string;
  onGoHome?: () => void;
  handlers: SharedCardHandlers;
}) {
  const [tab, setTab] = useState<'Home' | 'Videos' | 'Shorts' | 'Live' | 'Membership' | 'Playlists' | 'About'>('Home');
  const [localVideoSort, setLocalVideoSort] = useState<'Latest' | 'Popular' | 'Oldest'>('Latest');
  const [localShortSort, setLocalShortSort] = useState<'Latest' | 'Popular' | 'Oldest'>('Latest');
  const [bannerError, setBannerError] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadMoreShortsSentinelRef = useRef<HTMLDivElement | null>(null);

  const videoSort = controlledVideoSort ?? localVideoSort;
  const shortSort = controlledShortSort ?? localShortSort;

  const handleSelectVideoSort = (sortMode: 'Latest' | 'Popular' | 'Oldest') => {
    setLocalVideoSort(sortMode);
    onChangeVideoSort?.(sortMode);
  };

  const handleSelectShortSort = (sortMode: 'Latest' | 'Popular' | 'Oldest') => {
    setLocalShortSort(sortMode);
    onChangeShortSort?.(sortMode);
  };

  useEffect(() => {
    setTab('Home');
    setLocalVideoSort('Latest');
    setLocalShortSort('Latest');
    setBannerError(false);
  }, [channel.id]);

  useEffect(() => {
    setBannerError(false);
  }, [channel.bannerUrl]);

  const matchesChannel = (item: { channelId: string; channelName?: string }) =>
    item.channelId === channel.id ||
    (channel.name &&
      item.channelName &&
      item.channelName.toLowerCase() === channel.name.toLowerCase());

  // Active-sort videos & shorts for Videos/Shorts tabs, plus latest lists for Home preview
  const chVideos = videos.filter(matchesChannel);
  const homeVideos = (latestVideos ?? videos).filter(matchesChannel);
  const chShorts = shorts.filter(matchesChannel);
  const homeShorts = (latestShorts ?? shorts).filter(matchesChannel);
  const homeHasMoreVideos = hasMoreLatestVideos ?? hasMoreVideos;
  const homeHasMoreShorts = hasMoreLatestShorts ?? hasMoreShorts;

  // Genuine members-only videos from the creator's UUMO playlist or official Members-only badge
  const chMemberVideos =
    memberVideos.length > 0
      ? memberVideos
      : homeVideos.filter((v) => Boolean(v.isMembersOnly));
  const hasChannelMembership = Boolean(channel.hasMembership || chMemberVideos.length > 0);
  const channelTabs: Array<'Home' | 'Videos' | 'Shorts' | 'Live' | 'Membership' | 'Playlists' | 'About'> =
    hasChannelMembership
      ? ['Home', 'Videos', 'Shorts', 'Live', 'Membership', 'Playlists', 'About']
      : ['Home', 'Videos', 'Shorts', 'Live', 'Playlists', 'About'];

  // Combine dedicated live stream tab items with any live/past-live/upcoming videos in homeVideos
  const combinedLiveMap = new Map<string, Video>();
  for (const lv of liveVideos) {
    combinedLiveMap.set(lv.id, lv);
  }
  for (const v of homeVideos) {
    if (v.isLive || v.isPastLive || v.isUpcoming) {
      if (!combinedLiveMap.has(v.id)) {
        combinedLiveMap.set(v.id, v);
      }
    }
  }
  const chLive = Array.from(combinedLiveMap.values());

  // When server-backed onChangeVideoSort is wired, preserve exact YouTube API sort order (Latest / Popular / Oldest)
  const sortedChVideos = [...chVideos];
  if (!onChangeVideoSort) {
    if (videoSort === 'Popular') {
      sortedChVideos.sort((a, b) => b.views - a.views);
    } else if (videoSort === 'Oldest') {
      sortedChVideos.reverse();
    }
  }

  // Infinite scroll IntersectionObserver for the Videos tab across all sort modes (Latest, Popular, Oldest)
  useEffect(() => {
    if (tab !== 'Videos' || !hasMoreVideos || isLoadingMoreVideos || isLoadingVideosSort || !onLoadMoreVideos) {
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
      { rootMargin: '500px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [tab, hasMoreVideos, isLoadingMoreVideos, isLoadingVideosSort, onLoadMoreVideos, videoSort, sortedChVideos.length]);

  // Infinite scroll IntersectionObserver for the Shorts tab across all sort modes (Latest, Popular, Oldest)
  useEffect(() => {
    if (tab !== 'Shorts' || !hasMoreShorts || isLoadingMoreShorts || isLoadingShortsSort || !onLoadMoreShorts) {
      return;
    }
    const node = loadMoreShortsSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMoreShorts();
        }
      },
      { rootMargin: '500px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [tab, hasMoreShorts, isLoadingMoreShorts, isLoadingShortsSort, onLoadMoreShorts, shortSort, chShorts.length]);

  const videoCountDisplay =
    channel.videoCountText || `${homeVideos.length} ${homeVideos.length === 1 ? 'video' : 'videos'}`;

  return (
    <div data-testid="channel-profile-page" className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-14">
      {/* Top Back / Home Navigation Bar */}
      {(onBack || onGoHome) && (
        <div className="pt-3 pb-1 flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              data-testid="channel-back-button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{backLabel}</span>
            </button>
          )}
          {onGoHome && backLabel !== 'Back to Home' && (
            <button
              type="button"
              data-testid="channel-home-button"
              onClick={onGoHome}
              className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>
          )}
        </div>
      )}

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

          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            <SubscribeButton
              channelId={channel.id}
              channelName={channel.name}
              isSubscribed={isSubscribed}
              notificationPref={notificationPref}
              onToggleSubscribe={onToggleSubscribe}
              onChangeNotificationPref={onChangeNotificationPref}
              testId="channel-subscribe-button"
            />

            {/* Join / Membership Button — Shown ONLY for creators who actually have YouTube Memberships enabled */}
            {(hasChannelMembership || isMember) && (
              <button
                type="button"
                data-testid="channel-join-button"
                onClick={() => onOpenMembership(channel.id)}
                className={`h-9 px-5 rounded-full text-sm font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                  isMember
                    ? 'bg-[#107516]/12 dark:bg-[#2ba640]/18 text-[#107516] dark:text-[#2ba640] border border-[#107516]/30 dark:border-[#2ba640]/35'
                    : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
                }`}
              >
                {isMember && <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />}
                <span>{isMember ? 'Joined' : 'Join'}</span>
              </button>
            )}

            {isMember && onOpenMembershipCreator && (
              <button
                type="button"
                data-testid="channel-open-member-hub-btn"
                onClick={() => onOpenMembershipCreator(channel.id)}
                className="h-9 px-4 rounded-full bg-[#107516] hover:bg-[#0d6212] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <YouTubeMemberStarIcon className="w-3.5 h-3.5" />
                <span>Member Videos Hub</span>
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
                      {homeVideos.length > 0 && (
                        <span className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                          ({homeVideos.length}{homeHasMoreVideos ? '+' : ''})
                        </span>
                      )}
                    </div>
                    {(homeVideos.length > 8 || homeHasMoreVideos) && (
                      <button
                        type="button"
                        onClick={() => setTab('Videos')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all videos
                      </button>
                    )}
                  </div>
                  {homeVideos.length === 0 ? (
                    <p className="text-sm text-[#606060] dark:text-[#aaa]">
                      {isLoadingChannel ? 'Loading channel videos...' : 'No uploaded videos found for this channel.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {homeVideos.slice(0, 8).map((v) => (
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
                {homeShorts.length > 0 && (
                  <section className="pt-4 border-t border-black/10 dark:border-white/10">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold">Shorts</h2>
                        <span className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                          ({homeShorts.length}{homeHasMoreShorts ? '+' : ''})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('Shorts')}
                        className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]"
                      >
                        View all Shorts
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                      {homeShorts.slice(0, 6).map((s) => (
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

            {/* VIDEOS TAB (Complete library from start to end with server-backed Latest/Popular/Oldest & infinite scroll) */}
            {tab === 'Videos' && (
              <div data-testid="channel-videos-section">
                <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
                  <div className="flex items-center gap-2">
                    {(['Latest', 'Popular', 'Oldest'] as const).map((sortMode) => (
                      <button
                        key={sortMode}
                        type="button"
                        data-testid={`channel-video-sort-${sortMode.toLowerCase()}`}
                        onClick={() => handleSelectVideoSort(sortMode)}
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
                    {isLoadingVideosSort && sortedChVideos.length === 0
                      ? `Loading ${videoSort.toLowerCase()} videos...`
                      : sortedChVideos.length === 0
                      ? '0 videos'
                      : hasMoreVideos
                      ? `Showing ${sortedChVideos.length} uploaded ${sortedChVideos.length === 1 ? 'video' : 'videos'} · Scroll for more`
                      : `All ${sortedChVideos.length} uploaded ${sortedChVideos.length === 1 ? 'video' : 'videos'} loaded`}
                  </p>
                </div>

                {isLoadingVideosSort && sortedChVideos.length === 0 ? (
                  <div
                    data-testid="channel-videos-sort-loading"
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
                ) : sortedChVideos.length === 0 ? (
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

            {/* SHORTS TAB (Complete Shorts library from start to end with server-backed Latest/Popular/Oldest & infinite scroll) */}
            {tab === 'Shorts' && (
              <div data-testid="channel-shorts-section">
                <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
                  <div className="flex items-center gap-2">
                    {(['Latest', 'Popular', 'Oldest'] as const).map((sortMode) => (
                      <button
                        key={sortMode}
                        type="button"
                        data-testid={`channel-short-sort-${sortMode.toLowerCase()}`}
                        onClick={() => handleSelectShortSort(sortMode)}
                        className={`h-8 px-3.5 rounded-lg text-sm font-medium transition-colors ${
                          shortSort === sortMode
                            ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                            : 'bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
                        }`}
                      >
                        {sortMode}
                      </button>
                    ))}
                  </div>
                  <p
                    data-testid="channel-loaded-shorts-count"
                    className="text-xs text-[#606060] dark:text-[#aaa] tabular-nums"
                  >
                    {isLoadingShortsSort && chShorts.length === 0
                      ? `Loading ${shortSort.toLowerCase()} Shorts...`
                      : chShorts.length === 0
                      ? '0 Shorts'
                      : hasMoreShorts
                      ? `Showing ${chShorts.length} ${chShorts.length === 1 ? 'Short' : 'Shorts'} · Scroll for more`
                      : `All ${chShorts.length} ${chShorts.length === 1 ? 'Short' : 'Shorts'} loaded`}
                  </p>
                </div>

                {isLoadingShortsSort && chShorts.length === 0 ? (
                  <div
                    data-testid="channel-shorts-sort-loading"
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"
                  >
                    {Array.from({ length: 12 }).map((_, idx) => (
                      <div key={idx}>
                        <div className="w-full aspect-[9/16] rounded-xl yt-shimmer" />
                        <div className="mt-2 space-y-1.5">
                          <div className="h-3.5 yt-shimmer rounded w-11/12" />
                          <div className="h-3 yt-shimmer rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : chShorts.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#606060] dark:text-[#aaa]">
                    {isLoadingChannel
                      ? 'Loading Shorts...'
                      : 'This channel has no publicly available Shorts.'}
                  </p>
                ) : (
                  <>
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

                    {hasMoreShorts && onLoadMoreShorts && (
                      <div
                        ref={loadMoreShortsSentinelRef}
                        className="mt-10 flex flex-col items-center justify-center gap-3"
                      >
                        <button
                          type="button"
                          data-testid="channel-load-more-shorts-btn"
                          disabled={isLoadingMoreShorts}
                          onClick={onLoadMoreShorts}
                          className="h-10 px-6 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
                        >
                          {isLoadingMoreShorts && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>
                            {isLoadingMoreShorts ? 'Loading more Shorts...' : 'Load more Shorts'}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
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

export function MembershipCreatorView({
  channel,
  memberVideos = [],
  isLoadingMemberVideos = false,
  isSubscribed,
  notificationPref = 'personalized',
  onToggleSubscribe,
  onChangeNotificationPref,
  isMember,
  memberTier = 'Member',
  onOpenMembershipModal,
  onLeaveMembership,
  onBack,
  onGoHome,
  handlers,
}: {
  channel: Channel;
  memberVideos?: Video[];
  isLoadingMemberVideos?: boolean;
  isSubscribed: boolean;
  notificationPref?: SubscriptionNotificationPref;
  onToggleSubscribe: (channelId: string) => void;
  onChangeNotificationPref?: (channelId: string, pref: SubscriptionNotificationPref) => void;
  isMember: boolean;
  memberTier?: string;
  onOpenMembershipModal: (channelId: string) => void;
  onLeaveMembership: (channelId: string) => void;
  onBack: () => void;
  onGoHome: () => void;
  handlers: SharedCardHandlers;
}) {
  const [confirmLeave, setConfirmLeave] = useState(false);

  return (
    <div
      data-testid="membership-creator-page"
      className="max-w-[1380px] mx-auto px-4 sm:px-6 pb-16 pt-4 space-y-6"
    >
      {/* Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="membership-creator-back-btn"
            onClick={onBack}
            className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Memberships</span>
          </button>
          <button
            type="button"
            data-testid="membership-creator-home-btn"
            onClick={onGoHome}
            className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Home</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="membership-creator-open-channel-btn"
          onClick={() => handlers.onOpenChannel(channel.id)}
          className="h-9 px-4 rounded-full yt-liquid-glass-pill text-xs sm:text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]"
        >
          View public channel page
        </button>
      </div>

      {/* Dedicated Creator Membership Header Card */}
      <div className="p-6 sm:p-8 rounded-3xl yt-liquid-glass-card border border-[#2ba640]/30 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={() => handlers.onOpenChannel(channel.id)}
              className="relative shrink-0 self-start sm:self-center group"
            >
              <div className="p-1 rounded-full bg-gradient-to-tr from-[#107516] via-[#2ba640] to-[#3ea6ff]">
                <div className="p-0.5 rounded-full bg-white dark:bg-[#0f0f0f]">
                  <ChannelAvatar channel={channel} size="xl" />
                </div>
              </div>
              <span className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#0f0f0f]">
                <YouTubeMemberStarIcon className="w-3.5 h-3.5" />
              </span>
            </button>

            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h1
                  data-testid="membership-creator-name"
                  className="text-2xl sm:text-3xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1] truncate"
                >
                  {channel.name}
                </h1>
                {channel.verified && (
                  <VerifiedBadgeIcon className="w-5 h-5 text-[#606060] dark:text-[#aaa] shrink-0" />
                )}
                <span
                  data-testid="membership-creator-status-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white text-xs font-bold"
                >
                  <YouTubeMemberStarIcon className="w-3.5 h-3.5" />
                  <span>{isMember ? `Active Member (${memberTier})` : 'Membership Hub'}</span>
                </span>
              </div>

              <p
                data-testid="membership-creator-meta"
                className="text-sm text-[#606060] dark:text-[#aaa] tabular-nums"
              >
                <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                  {channel.handle}
                </span>
                {channel.subscribers > 0 && (
                  <>
                    <span> · </span>
                    <span>{formatSubscribers(channel.subscribers)}</span>
                  </>
                )}
              </p>

              <p className="text-xs sm:text-sm text-[#606060] dark:text-[#aaa] max-w-2xl">
                Dedicated Member-Only Videos hub for {channel.name}. Your membership status and normal channel subscription remain completely independent.
              </p>
            </div>
          </div>

          {/* Independent Subscribe + Membership Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <SubscribeButton
              channelId={channel.id}
              channelName={channel.name}
              isSubscribed={isSubscribed}
              notificationPref={notificationPref}
              onToggleSubscribe={onToggleSubscribe}
              onChangeNotificationPref={onChangeNotificationPref}
              testId="membership-page-subscribe-btn"
            />

            <button
              type="button"
              onClick={() => onOpenMembershipModal(channel.id)}
              className="h-9 px-4 rounded-full yt-liquid-glass-pill text-xs sm:text-sm font-semibold text-[#107516] dark:text-[#2ba640] flex items-center gap-1.5"
            >
              <YouTubeMemberStarIcon className="w-4 h-4" />
              <span>Perks & Tiers</span>
            </button>

            {isMember && (
              <>
                {!confirmLeave ? (
                  <button
                    type="button"
                    data-testid="dedicated-leave-membership-btn"
                    onClick={() => setConfirmLeave(true)}
                    className="h-9 px-4 rounded-full yt-liquid-glass-pill text-xs sm:text-sm font-semibold text-[#cc0000] dark:text-[#ff6b6b] hover:bg-[#cc0000]/10"
                  >
                    Leave membership
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="h-8 px-3 rounded-full text-xs font-medium hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="dedicated-confirm-leave-btn"
                      onClick={() => {
                        setConfirmLeave(false);
                        onLeaveMembership(channel.id);
                      }}
                      className="h-8 px-3.5 rounded-full bg-[#cc0000] text-white text-xs font-semibold hover:bg-[#a80000]"
                    >
                      Confirm leave
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Member-Only Videos Section */}
      <section data-testid="dedicated-member-videos-section" className="space-y-4">
        <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <YouTubeMemberStarIcon className="w-5 h-5 text-[#107516] dark:text-[#2ba640]" />
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                Member-Only Videos
              </h2>
              <p className="text-xs text-[#606060] dark:text-[#aaa]">
                Exclusive members-only uploads from {channel.name}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-[#107516] dark:text-[#2ba640] tabular-nums">
            {memberVideos.length} {memberVideos.length === 1 ? 'video' : 'videos'}
          </span>
        </div>

        {isLoadingMemberVideos && memberVideos.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="space-y-3">
                <div className="w-full aspect-video rounded-xl yt-shimmer" />
                <div className="h-4 w-4/5 rounded yt-shimmer" />
                <div className="h-3 w-1/2 rounded yt-shimmer" />
              </div>
            ))}
          </div>
        ) : memberVideos.length === 0 ? (
          <div
            data-testid="dedicated-member-videos-empty"
            className="py-16 px-6 text-center max-w-lg mx-auto rounded-2xl yt-liquid-glass-card"
          >
            <YouTubeMemberStarIcon className="w-8 h-8 mx-auto text-[#107516] dark:text-[#2ba640] opacity-80 mb-3" />
            <p className="text-base font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
              No member-only videos available right now
            </p>
            <p className="text-xs sm:text-sm text-[#606060] dark:text-[#aaa] mt-1.5 leading-relaxed">
              {channel.name} doesn’t have any public UUMO member-only video streams indexed at the moment, or they haven’t published member-only videos yet. You can still enjoy your loyalty badge and custom emoji perks on their public channel.
            </p>
            <button
              type="button"
              onClick={() => handlers.onOpenChannel(channel.id)}
              className="mt-4 h-9 px-4 rounded-full bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] text-xs font-semibold"
            >
              Browse {channel.name}’s public videos
            </button>
          </div>
        ) : (
          <div
            data-testid="dedicated-member-videos-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8"
          >
            {memberVideos.map((v) => (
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
    </div>
  );
}

