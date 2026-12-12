import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Home,
  ListFilter,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Send,
  Share2,
  ThumbsDown,
  ThumbsUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { VideoPlayer } from './VideoPlayer';
import { ChannelAvatar } from './ChannelAvatar';
import { VideoCard } from './VideoCard';
import { SubscribeButton } from './SubscribeButton';
import { VerifiedBadgeIcon, YouTubeMemberStarIcon } from './YouTubeIcons';
import {
  formatCompactCount,
  formatSubscribers,
  formatViews,
  isRealYouTubeId,
  parseTimestampToSeconds,
  sortComments,
} from '../utils/youtubeLogic';
import type {
  Channel,
  CommentItem,
  LiveChatMessage,
  ReactionType,
  SubscriptionNotificationPref,
  Video,
} from '../types/youtube';

interface WatchViewProps {
  video: Video;
  channel: Channel;
  allVideos: Video[];
  externalRelatedVideos?: Video[];
  initialLiveChat?: LiveChatMessage[];
  channels: Channel[];
  isSubscribed: boolean;
  notificationPref?: SubscriptionNotificationPref;
  onToggleSubscribe: (channelId: string) => void;
  onChangeNotificationPref?: (channelId: string, pref: SubscriptionNotificationPref) => void;
  isMember: boolean;
  onOpenMembership: (channelId: string) => void;
  reaction: ReactionType;
  onReact: (videoId: string, target: 'like' | 'dislike') => void;
  isInWatchLater: boolean;
  onToggleWatchLater: (videoId: string) => void;
  queueIds: string[];
  onAddToQueue: (videoId: string) => void;
  onOpenSavePlaylist: (videoId: string) => void;
  onShare: (videoId: string, currentTime?: number) => void;
  onPlayVideo: (videoId: string) => void;
  onOpenChannel: (channelId: string) => void;
  onNotInterested: (videoId: string) => void;
  onReport: () => void;
  comments: CommentItem[];
  onAddComment: (videoId: string, text: string) => void;
  onAddReply: (commentId: string, text: string) => void;
  onToggleCommentLike: (commentId: string) => void;
  autoplay: boolean;
  onToggleAutoplay: () => void;
  onBack?: () => void;
  backLabel?: string;
  onGoHome?: () => void;
  isMinimized?: boolean;
  onExpandMiniplayer?: () => void;
  onCloseMiniplayer?: () => void;
}

export function WatchView({
  video,
  channel,
  allVideos,
  externalRelatedVideos = [],
  initialLiveChat = [],
  channels,
  isSubscribed,
  notificationPref = 'personalized',
  onToggleSubscribe,
  onChangeNotificationPref,
  isMember,
  onOpenMembership,
  reaction,
  onReact,
  isInWatchLater,
  onToggleWatchLater,
  queueIds,
  onAddToQueue,
  onOpenSavePlaylist,
  onShare,
  onPlayVideo,
  onOpenChannel,
  onNotInterested,
  onReport,
  comments,
  onAddComment,
  onAddReply,
  onToggleCommentLike,
  autoplay,
  onBack,
  backLabel = 'Back to Home',
  onGoHome,
  isMinimized = false,
  onExpandMiniplayer,
  onCloseMiniplayer,
}: WatchViewProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [descExpanded, setDescExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [relatedFilter, setRelatedFilter] = useState<'All' | 'FromChannel' | 'Live' | 'Members'>('All');
  const activeVideoIdRef = useRef<string>(video.id);
  const effectiveCurrentTime = activeVideoIdRef.current === video.id ? currentTime : 0;

  // Real Live Chat state from YouTube.js
  const [chatOpen, setChatOpen] = useState(true);
  const [chatMode, setChatMode] = useState<'top' | 'live'>('top');
  const [chatMessages, setChatMessages] = useState<LiveChatMessage[]>(initialLiveChat);
  const [chatInput, setChatInput] = useState('');
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Comments state (hidden by default; only shown when user taps the Comment button next to Like)
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [sortBy, setSortBy] = useState<'top' | 'newest'>('top');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentFocused, setCommentFocused] = useState(false);
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});
  const [likedCommentIds, setLikedCommentIds] = useState<string[]>([]);

  useEffect(() => {
    activeVideoIdRef.current = video.id;
    setCurrentTime(0);
    setIsPlaying(true);
    setCommentsOpen(false);
    setChatMessages(initialLiveChat);
    setChatOpen(true);
  }, [video.id]);

  // Sync live chat messages returned by /api/youtube/video/:id
  useEffect(() => {
    if (initialLiveChat.length > 0) {
      setChatMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const merged = [...prev];
        for (const msg of initialLiveChat) {
          if (!seen.has(msg.id)) merged.push(msg);
        }
        return merged;
      });
    }
  }, [initialLiveChat]);

  // Poll real YouTube live chat messages via YouTube.js when watching a live stream
  useEffect(() => {
    if (!video.isLive || !chatOpen || !isRealYouTubeId(video.id)) return;
    let cancelled = false;

    const fetchLiveChat = () => {
      fetch(`/api/youtube/livechat/${encodeURIComponent(video.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data || !Array.isArray(data.messages)) return;
          setChatMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const next = [...prev];
            for (const msg of data.messages) {
              if (!seen.has(msg.id)) {
                seen.add(msg.id);
                next.push(msg);
              }
            }
            return next.slice(-60);
          });
        })
        .catch(() => {});
    };

    const timer = setInterval(fetchLiveChat, 12000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [video.id, video.isLive, chatOpen]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen]);

  const relatedVideos = useMemo(() => {
    const mergedPool = [...externalRelatedVideos, ...allVideos];
    const seen = new Set<string>([video.id]);
    const uniqueOthers: Video[] = [];
    for (const item of mergedPool) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        uniqueOthers.push(item);
      }
    }

    if (relatedFilter === 'FromChannel') {
      return uniqueOthers.filter((v) => v.channelId === video.channelId);
    }
    if (relatedFilter === 'Live') {
      return uniqueOthers.filter((v) => Boolean(v.isLive));
    }
    if (relatedFilter === 'Members') {
      return uniqueOthers.filter((v) => Boolean(v.isMembersOnly));
    }
    return uniqueOthers;
  }, [externalRelatedVideos, allVideos, video.id, video.channelId, relatedFilter]);

  const nextVideo = relatedVideos[0] || allVideos.find((v) => v.id !== video.id);

  const videoComments = useMemo(() => {
    const list = comments.filter((c) => c.videoId === video.id);
    return sortComments(list, sortBy);
  }, [comments, video.id, sortBy]);

  const effectiveLikes = reaction === 'like' ? video.likes + 1 : video.likes;

  const handlePlayNext = () => {
    if (nextVideo) {
      setCurrentTime(0);
      onPlayVideo(nextVideo.id);
    }
  };

  const handleEnded = () => {
    if (autoplay && nextVideo) {
      setCurrentTime(0);
      onPlayVideo(nextVideo.id);
    }
  };

  const handleSendLiveChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    const msg: LiveChatMessage = {
      id: `lc_user_${Date.now()}`,
      authorName: 'You',
      authorColor: '#52525b',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isMember,
    };
    setChatMessages((prev) => [...prev, msg]);
    setChatInput('');
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    onAddComment(video.id, trimmed);
    setCommentDraft('');
    setCommentFocused(false);
  };

  const handleReplySubmit = (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    onAddReply(commentId, trimmed);
    setReplyDraft('');
    setReplyingToId(null);
    setExpandedReplies((prev) => ({ ...prev, [commentId]: true }));
  };

  const renderDescriptionLines = () => {
    const lines = video.description.split('\n');
    return lines.map((line, idx) => {
      const match = line.match(/^(?:[-•*]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—]?\s*(.+)$/);
      if (match) {
        const [, ts, label] = match;
        return (
          <div key={idx} className="flex items-center gap-2 py-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCurrentTime(parseTimestampToSeconds(ts));
              }}
              className="text-[#065fd4] dark:text-[#3ea6ff] hover:underline font-medium tabular-nums"
            >
              {ts}
            </button>
            <span>{label}</span>
          </div>
        );
      }
      return (
        <p key={idx} className={line === '' ? 'h-2' : ''}>
          {line}
        </p>
      );
    });
  };

  const isMembershipLocked = Boolean(video.isMembersOnly && !isMember);

  const primaryContent = (
    <div className="flex-1 min-w-0">
      {/* Persistent Video Player Wrapper — gates playback if video.isMembersOnly && !isMember */}
      <div
        className={
          isMinimized
            ? 'flex items-center gap-3 p-1.5 sm:p-2 relative rounded-xl'
            : 'w-full'
        }
      >
        <div className={isMinimized ? 'w-28 sm:w-32 aspect-video shrink-0 overflow-hidden rounded-lg' : 'w-full'}>
          {isMembershipLocked ? (
            <div
              data-testid="members-only-player-gate"
              className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#0f0f0f] text-white select-none flex items-center justify-center"
            >
              {/* Background Thumbnail with Dark Blur Overlay */}
              {video.thumbnail && (
                <img
                  src={video.thumbnail}
                  alt={video.title}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35 blur-md scale-105 pointer-events-none"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/70 to-black/60 pointer-events-none" />

              {isMinimized ? (
                <div className="relative z-10 flex flex-col items-center justify-center p-1 text-center">
                  <YouTubeMemberStarIcon className="w-5 h-5 text-[#2ba640]" />
                  <span className="text-[9px] font-semibold text-[#2ba640] mt-0.5 leading-tight">
                    Members only
                  </span>
                </div>
              ) : (
                <div className="relative z-10 max-w-md mx-auto px-6 py-8 flex flex-col items-center text-center">
                  <div className="relative mb-3">
                    <ChannelAvatar channel={channel} size="xl" />
                    <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#107516] text-white flex items-center justify-center shadow-md ring-2 ring-[#0f0f0f]">
                      <YouTubeMemberStarIcon className="w-4 h-4" />
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2ba640]/20 border border-[#2ba640]/40 text-[#2ba640] text-xs font-semibold mb-2.5">
                    <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Members-only content</span>
                  </span>

                  <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
                    This video is available to this channel&apos;s members
                  </h2>
                  <p className="text-xs sm:text-sm text-white/75 mt-1.5 leading-relaxed">
                    Join <span className="font-semibold text-white">{channel.name}</span> to get access to members-only videos and exclusive channel perks.
                  </p>

                  <button
                    type="button"
                    data-testid="player-gate-join-button"
                    onClick={() => onOpenMembership(channel.id)}
                    className="mt-5 h-10 px-6 rounded-full bg-white text-[#0f0f0f] hover:bg-white/90 text-sm font-semibold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                  >
                    <YouTubeMemberStarIcon className="w-4 h-4 text-[#107516] shrink-0" />
                    <span>Join</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <VideoPlayer
              video={video}
              candidateVideos={allVideos}
              currentTime={effectiveCurrentTime}
              onTimeUpdate={setCurrentTime}
              isPlaying={isPlaying}
              onPlayingChange={setIsPlaying}
              isMinimized={isMinimized}
              onExpandFromMini={onExpandMiniplayer}
              onEnded={handleEnded}
            />
          )}
        </div>

        {/* Mini Player Info & Essential Controls */}
        {isMinimized && (
          <>
            <button
              type="button"
              data-testid="miniplayer-info-area"
              onClick={onExpandMiniplayer}
              className="flex-1 min-w-0 text-left cursor-pointer py-0.5"
            >
              <p className="text-[13px] font-semibold leading-tight text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
                {video.title}
              </p>
              <p className="text-[11px] text-[#606060] dark:text-[#aaaaaa] truncate mt-0.5">
                {channel.name}
              </p>
            </button>

            <div className="flex items-center gap-1 pr-1 shrink-0">
              {isMembershipLocked ? (
                <button
                  type="button"
                  data-testid="miniplayer-join-btn"
                  onClick={() => onOpenMembership(channel.id)}
                  className="h-8 px-3 rounded-full bg-[#107516] hover:bg-[#0d6212] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Join</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="miniplayer-play-pause"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause' : 'Play'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#0f0f0f] dark:text-[#f1f1f1]"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                data-testid="miniplayer-expand-btn"
                onClick={onExpandMiniplayer}
                aria-label="Expand miniplayer"
                title="Expand"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#0f0f0f] dark:text-[#f1f1f1]"
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                data-testid="miniplayer-close-btn"
                onClick={onCloseMiniplayer}
                aria-label="Close miniplayer"
                title="Close"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#0f0f0f] dark:text-[#f1f1f1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Thin YouTube Red Progress Bar along the bottom edge */}
            {!isMembershipLocked && (
              <div className="absolute inset-x-0 bottom-0 h-[2px] bg-black/10 dark:bg-white/15 pointer-events-none">
                <div
                  className="h-full bg-[#FF0000] transition-all duration-300"
                  style={{
                    width: `${
                      video.isLive
                        ? 100
                        : Math.min(100, Math.max(0, (effectiveCurrentTime / Math.max(1, video.durationSeconds)) * 100))
                    }%`,
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Watch Page Details (hidden when collapsed into Mini Player) */}
      <div className={isMinimized ? 'hidden' : 'block'}>

      {/* Badges + Title */}
      <div className="mt-3">
        {(video.isLive || video.isMembersOnly) && (
          <div className="flex items-center gap-2 mb-1.5">
            {video.isLive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#cc0000] text-white text-xs font-semibold">
                <Radio className="w-3 h-3" />
                <span>LIVE STREAM</span>
              </span>
            )}
            {video.isMembersOnly && (
              <span
                data-testid="watch-members-banner"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#f2f2f2] dark:bg-[#272727] text-[#107516] dark:text-[#2ba640] text-xs font-medium"
              >
                <YouTubeMemberStarIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Members only</span>
              </span>
            )}
          </div>
        )}
        <h1 className="text-[20px] font-bold leading-[28px] text-[#0f0f0f] dark:text-[#f1f1f1]">
          {video.title}
        </h1>
      </div>

      {/* Channel Info + Join (only if channel genuinely has membership!) & Subscribe + Action Buttons */}
      <div className="mt-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <button
              type="button"
              data-testid="watch-channel-avatar"
              onClick={() => onOpenChannel(channel.id)}
              className="rounded-full shrink-0"
              aria-label={`Open channel ${channel.name}`}
            >
              <ChannelAvatar channel={channel} size="lg" />
            </button>
            <div className="min-w-0 flex-1 mr-1">
              <button
                type="button"
                data-testid="watch-channel-name"
                onClick={() => onOpenChannel(channel.id)}
                className="flex items-center gap-1 text-base font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline max-w-full"
              >
                <span className="truncate">{channel.name}</span>
                {channel.verified && <VerifiedBadgeIcon className="w-3.5 h-3.5 text-[#606060] dark:text-[#aaa] shrink-0" />}
              </button>
              <p className="text-xs text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                {channel.subscribers > 0 ? formatSubscribers(channel.subscribers) : channel.handle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Join Channel Membership Button — Shown ONLY for creators who actually have YouTube Memberships enabled */}
            {(Boolean(channel.hasMembership || video.isMembersOnly) || isMember) && (
              <button
                type="button"
                data-testid="watch-join-button"
                onClick={() => onOpenMembership(channel.id)}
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

            {/* Simulated Subscribe Button with Notification Bell & Unsubscribe Menu */}
            <SubscribeButton
              channelId={channel.id}
              channelName={channel.name}
              isSubscribed={isSubscribed}
              notificationPref={notificationPref}
              onToggleSubscribe={onToggleSubscribe}
              onChangeNotificationPref={onChangeNotificationPref}
              testId="watch-subscribe-button"
            />
          </div>
        </div>

        {/* Action Pills: Like/Dislike, Comments, Share, Save, More (NO Download!) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <div className="h-9 rounded-full yt-liquid-glass-pill flex items-center overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => onReact(video.id, 'like')}
              aria-label={`Like video, ${formatCompactCount(effectiveLikes)} likes`}
              aria-pressed={reaction === 'like'}
              className={`h-full pl-4 pr-3 flex items-center gap-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors tabular-nums ${
                reaction === 'like' ? 'text-[#065fd4] dark:text-[#3ea6ff]' : ''
              }`}
            >
              <ThumbsUp className={`w-4 h-4 ${reaction === 'like' ? 'fill-current' : ''}`} />
              <span>{formatCompactCount(effectiveLikes)}</span>
            </button>
            <div className="w-px h-5 bg-black/15 dark:bg-white/15" />
            <button
              type="button"
              onClick={() => onReact(video.id, 'dislike')}
              aria-label="Dislike video"
              aria-pressed={reaction === 'dislike'}
              className={`h-full pl-3 pr-4 flex items-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors ${
                reaction === 'dislike' ? 'text-[#065fd4] dark:text-[#3ea6ff]' : ''
              }`}
            >
              <ThumbsDown className={`w-4 h-4 ${reaction === 'dislike' ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Comment Toggle Button right next to Like/Dislike */}
          <button
            type="button"
            data-testid="watch-comments-toggle-btn"
            onClick={() => setCommentsOpen((o) => !o)}
            aria-expanded={commentsOpen}
            aria-label={`Comments, ${videoComments.length} comments`}
            className={`h-9 px-4 rounded-full flex items-center gap-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              commentsOpen
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Comments</span>
            <span className="text-xs opacity-80">{formatCompactCount(videoComments.length)}</span>
          </button>

          <button
            type="button"
            onClick={() => onShare(video.id, Math.floor(currentTime))}
            className="h-9 px-4 rounded-full yt-liquid-glass-pill flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSavePlaylist(video.id)}
            className="h-9 px-4 rounded-full yt-liquid-glass-pill flex items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Bookmark className={`w-4 h-4 ${isInWatchLater ? 'fill-current' : ''}`} />
            <span>{isInWatchLater ? 'Saved' : 'Save'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((m) => !m)}
              aria-label="More video actions"
              className="w-9 h-9 rounded-full yt-liquid-glass-pill flex items-center justify-center"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {moreOpen && (
              <div className="absolute right-0 top-11 w-48 yt-liquid-glass-popover rounded-2xl py-1.5 z-30 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onToggleWatchLater(video.id);
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                >
                  {isInWatchLater ? 'Remove from Watch later' : 'Save to Watch later'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onReport();
                  }}
                  className="w-full px-4 py-2 flex items-center gap-2 text-left hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Flag className="w-4 h-4" />
                  <span>Report</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Description Card */}
      <div
        onClick={() => !descExpanded && setDescExpanded(true)}
        className={`mt-3 rounded-2xl yt-liquid-glass-card p-3.5 text-sm leading-relaxed transition-colors ${
          !descExpanded ? 'cursor-pointer hover:border-black/15 dark:hover:border-white/20' : ''
        }`}
      >
        <div className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] flex flex-wrap items-center gap-2 tabular-nums">
          <span>
            {video.isLive
              ? formatViews(video.liveViewers || video.views, true)
              : formatViews(video.views)}
          </span>
          <span>{video.uploadedAt}</span>
          <span className="text-[#065fd4] dark:text-[#3ea6ff] font-medium">
            {video.tags.slice(0, 3).map((t) => `#${t.replace(/\s+/g, '')}`).join(' ')}
          </span>
        </div>

        <div className="mt-1.5 text-[#0f0f0f] dark:text-[#f1f1f1]">
          {descExpanded ? (
            renderDescriptionLines()
          ) : (
            <p className="line-clamp-2">{video.description.replace(/\n+/g, ' ')}</p>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDescExpanded((d) => !d);
          }}
          className="mt-2 font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] hover:underline"
        >
          {descExpanded ? 'Show less' : '...more'}
        </button>
      </div>

      {/* Comments Section — Only shown when user taps the Comments button */}
      {commentsOpen && (
      <section
        aria-label="Comments"
        data-testid="watch-comments-section"
        className="mt-4 rounded-2xl yt-liquid-glass-card p-4"
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-5">
            <h2 className="text-[18px] font-bold tabular-nums">
              {videoComments.length} {videoComments.length === 1 ? 'Comment' : 'Comments'}
            </h2>
            <div className="relative">
              <button
                type="button"
                onClick={() => setSortMenuOpen((s) => !s)}
                className="flex items-center gap-2 text-sm font-semibold px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              >
                <ListFilter className="w-4 h-4" />
                <span>Sort by</span>
              </button>
              {sortMenuOpen && (
                <div className="absolute left-0 top-9 w-40 yt-liquid-glass-popover rounded-2xl py-1.5 z-20 text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy('top');
                      setSortMenuOpen(false);
                    }}
                    className={`w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 ${
                      sortBy === 'top' ? 'bg-black/5 dark:bg-white/10 font-semibold' : ''
                    }`}
                  >
                    Top comments
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy('newest');
                      setSortMenuOpen(false);
                    }}
                    className={`w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 ${
                      sortBy === 'newest' ? 'bg-black/5 dark:bg-white/10 font-semibold' : ''
                    }`}
                  >
                    Newest first
                  </button>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="watch-comments-close-btn"
            onClick={() => setCommentsOpen(false)}
            aria-label="Close comments"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Add Comment Input (Neutral User Icon — NO S / Suneeta Meena avatar) */}
        <form onSubmit={handleCommentSubmit} className="flex items-start gap-4 mb-6">
          <span className="w-10 h-10 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[#606060] dark:text-[#aaa] flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </span>
          <div className="flex-1">
            <input
              type="text"
              value={commentDraft}
              onFocus={() => setCommentFocused(true)}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder="Add a comment..."
              aria-label="Add a comment"
              className="w-full bg-transparent border-b border-black/20 dark:border-white/20 focus:border-[#0f0f0f] dark:focus:border-white pb-1.5 text-sm outline-none transition-colors"
            />
            {(commentFocused || commentDraft) && (
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCommentDraft('');
                    setCommentFocused(false);
                  }}
                  className="h-9 px-4 rounded-full text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#272727]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!commentDraft.trim()}
                  className="h-9 px-4 rounded-full text-sm font-medium bg-[#065fd4] text-white disabled:bg-[#f2f2f2] disabled:text-[#909090] dark:disabled:bg-[#272727] dark:disabled:text-[#717171] transition-colors"
                >
                  Comment
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Comments List */}
        <div className="space-y-5">
          {videoComments.length === 0 ? (
            <p className="text-sm text-[#606060] dark:text-[#aaaaaa] py-4">
              Loading comments or no comments yet. Start the conversation above.
            </p>
          ) : (
            videoComments.map((cmt) => {
              const isLiked = likedCommentIds.includes(cmt.id);
              const repliesShown = expandedReplies[cmt.id] ?? false;

              return (
                <div key={cmt.id} className="flex items-start gap-4">
                  {cmt.authorAvatar ? (
                    <img
                      src={cmt.authorAvatar}
                      alt={cmt.authorName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full shrink-0 object-cover"
                    />
                  ) : (
                    <div
                      className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-semibold"
                      style={{ backgroundColor: cmt.authorColor }}
                      aria-hidden="true"
                    >
                      <User className="w-4 h-4" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    {cmt.isPinned && (
                      <p className="text-xs text-[#606060] dark:text-[#aaa] mb-0.5 font-medium">
                        Pinned by {channel.name}
                      </p>
                    )}
                    <div className="flex items-center gap-2 text-[13px]">
                      <span className="font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                        {cmt.authorHandle}
                      </span>
                      <span className="text-[#606060] dark:text-[#aaaaaa]">{cmt.timeAgo}</span>
                    </div>
                    <p className="mt-1 text-sm text-[#0f0f0f] dark:text-[#f1f1f1] leading-relaxed">
                      {cmt.text}
                    </p>

                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCommentLike(cmt.id);
                          setLikedCommentIds((prev) =>
                            prev.includes(cmt.id) ? prev.filter((id) => id !== cmt.id) : [...prev, cmt.id]
                          );
                        }}
                        aria-label={`Like comment by ${cmt.authorHandle}`}
                        className={`h-8 px-2 rounded-full flex items-center gap-1.5 text-xs hover:bg-[#f2f2f2] dark:hover:bg-[#272727] tabular-nums ${
                          isLiked ? 'text-[#065fd4] dark:text-[#3ea6ff] font-semibold' : 'text-[#606060] dark:text-[#aaa]'
                        }`}
                      >
                        <ThumbsUp className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                        <span>{formatCompactCount(cmt.likes + (isLiked ? 1 : 0))}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setReplyingToId(replyingToId === cmt.id ? null : cmt.id)}
                        className="h-8 px-3 rounded-full text-xs font-semibold hover:bg-[#f2f2f2] dark:hover:bg-[#272727]"
                      >
                        Reply
                      </button>
                    </div>

                    {replyingToId === cmt.id && (
                      <form onSubmit={(e) => handleReplySubmit(e, cmt.id)} className="mt-2 flex items-start gap-3">
                        <span className="w-6 h-6 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[#606060] dark:text-[#aaa] flex items-center justify-center shrink-0 mt-1">
                          <User className="w-3.5 h-3.5" />
                        </span>
                        <div className="flex-1">
                          <input
                            type="text"
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Add a reply..."
                            aria-label="Add a reply"
                            autoFocus
                            className="w-full bg-transparent border-b border-black/20 dark:border-white/20 focus:border-[#0f0f0f] dark:focus:border-white pb-1 text-sm outline-none"
                          />
                          <div className="mt-2 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingToId(null);
                                setReplyDraft('');
                              }}
                              className="h-8 px-3 rounded-full text-xs font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#272727]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={!replyDraft.trim()}
                              className="h-8 px-3 rounded-full text-xs font-medium bg-[#065fd4] text-white disabled:opacity-40"
                            >
                              Reply
                            </button>
                          </div>
                        </div>
                      </form>
                    )}

                    {cmt.replies.length > 0 && (
                      <div className="mt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReplies((prev) => ({ ...prev, [cmt.id]: !repliesShown }))
                          }
                          className="h-8 px-3 -ml-2 rounded-full inline-flex items-center gap-1.5 text-sm font-semibold text-[#065fd4] dark:text-[#3ea6ff] hover:bg-[#065fd4]/10"
                        >
                          {repliesShown ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          <span>
                            {cmt.replies.length} {cmt.replies.length === 1 ? 'reply' : 'replies'}
                          </span>
                        </button>

                        {repliesShown && (
                          <div className="mt-2 space-y-3">
                            {cmt.replies.map((rep) => (
                              <div key={rep.id} className="flex items-start gap-3">
                                <div className="w-6 h-6 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[#606060] dark:text-[#aaa] shrink-0 flex items-center justify-center">
                                  <User className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2 text-xs">
                                    <span className="font-semibold">{rep.authorHandle}</span>
                                    <span className="text-[#606060] dark:text-[#aaa]">{rep.timeAgo}</span>
                                  </div>
                                  <p className="text-sm mt-0.5">{rep.text}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
      )}
      </div>
    </div>
  );

  const secondaryColumn = (
    <aside aria-label="Up next videos" className="w-full lg:w-[402px] shrink-0 space-y-4">
      {/* Real Live Stream Chat Panel when watching a live video */}
      {video.isLive && (
        <div
          data-testid="live-chat-panel"
          className="rounded-2xl yt-liquid-glass-card overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setChatMode((m) => (m === 'top' ? 'live' : 'top'))}
                className="text-sm font-semibold flex items-center gap-1 hover:opacity-80"
              >
                <span>{chatMode === 'top' ? 'Top chat' : 'Live chat'}</span>
                <ChevronDown className="w-4 h-4" />
              </button>
              <span className="inline-flex items-center gap-1 text-xs text-[#606060] dark:text-[#aaa] tabular-nums">
                <Users className="w-3.5 h-3.5" />
                <span>{formatCompactCount(video.liveViewers || video.views)}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen((o) => !o)}
              className="text-xs font-medium text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-white"
            >
              {chatOpen ? 'Hide chat' : 'Show chat'}
            </button>
          </div>

          {chatOpen && (
            <>
              <div
                ref={chatScrollRef}
                className="h-72 overflow-y-auto px-3.5 py-2.5 space-y-2.5 text-xs"
              >
                {chatMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[#606060] dark:text-[#aaa] text-center px-4">
                    Connecting to live chat stream...
                  </div>
                ) : (
                  chatMessages.map((msg) => (
                    <div key={msg.id} className="flex items-start gap-2 leading-relaxed">
                      {msg.authorAvatar ? (
                        <img
                          src={msg.authorAvatar}
                          alt={msg.authorName}
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full object-cover shrink-0 mt-0.5"
                        />
                      ) : (
                        <span
                          className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                          style={{ backgroundColor: msg.authorColor }}
                        >
                          <User className="w-3 h-3" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <span
                          className={`font-semibold mr-1.5 ${
                            msg.isMember ? 'text-[#0f7828] dark:text-[#2ba640]' : 'text-[#606060] dark:text-[#aaa]'
                          }`}
                        >
                          {msg.authorName}
                        </span>
                        {msg.isMember && (
                          <span className="inline-block px-1 py-0.2 mr-1.5 rounded bg-[#e5f6eb] text-[#0f7828] dark:bg-[#0f2f1d] dark:text-[#2ba640] text-[10px] font-semibold">
                            Member
                          </span>
                        )}
                        <span className="text-[#0f0f0f] dark:text-[#f1f1f1] break-words">{msg.text}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendLiveChat}
                className="p-2.5 border-t border-black/10 dark:border-white/10 flex items-center gap-2 bg-white/50 dark:bg-black/25 backdrop-blur-md"
              >
                <span className="w-6 h-6 rounded-full bg-[#e5e5e5] dark:bg-[#333] text-[#606060] dark:text-[#aaa] flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Chat live..."
                  aria-label="Send live chat message"
                  className="flex-1 bg-transparent text-xs outline-none px-1"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  aria-label="Send chat message"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#065fd4] dark:text-[#3ea6ff] disabled:opacity-35 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {[
          { id: 'All' as const, label: 'All' },
          { id: 'FromChannel' as const, label: `From ${channel.name}` },
          { id: 'Live' as const, label: 'Live' },
          { id: 'Members' as const, label: 'Members only' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setRelatedFilter(chip.id)}
            className={`h-8 px-3 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              relatedFilter === chip.id
                ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Compact Up Next List */}
      <div className="space-y-3">
        {relatedVideos.map((rel) => {
          const matchedCh = channels.find((c) => c.id === rel.channelId);
          const relChannel: Channel = matchedCh
            ? {
                ...matchedCh,
                avatarUrl: matchedCh.avatarUrl || rel.channelAvatar,
              }
            : {
                id: rel.channelId,
                name: rel.channelName || channel.name,
                handle: `@${(rel.channelName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`,
                verified: Boolean(rel.channelVerified),
                subscribers: 0,
                avatarUrl: rel.channelAvatar,
                avatarBg: '#18181b',
                avatarText: (rel.channelName || 'YT').slice(0, 2).toUpperCase(),
                avatarAccent: '#ef4444',
                bannerGradient: 'from-zinc-900 to-neutral-900',
                description: '',
                joinedDate: '',
                totalViews: '',
              };
          return (
            <VideoCard
              key={rel.id}
              video={rel}
              channel={relChannel}
              variant="compact"
              isInWatchLater={false}
              isInQueue={queueIds.includes(rel.id)}
              onPlay={(id) => {
                setCurrentTime(0);
                onPlayVideo(id);
              }}
              onOpenChannel={onOpenChannel}
              onToggleWatchLater={onToggleWatchLater}
              onAddToQueue={onAddToQueue}
              onOpenSavePlaylist={onOpenSavePlaylist}
              onShare={(id) => onShare(id)}
              onNotInterested={onNotInterested}
              onReport={onReport}
            />
          );
        })}
      </div>
    </aside>
  );

  return (
    <div
      data-testid={isMinimized ? 'youtube-miniplayer' : 'watch-view-container'}
      aria-label={isMinimized ? `Miniplayer: ${video.title}` : undefined}
      className={
        isMinimized
          ? 'yt-miniplayer-dock fixed bottom-12 md:bottom-4 left-2 right-2 md:left-auto md:right-5 md:w-[420px] z-50 rounded-2xl overflow-hidden transition-all'
          : 'w-full'
      }
    >
      {!isMinimized && (onBack || onGoHome) && (
        <div className="max-w-[1700px] mx-auto px-4 lg:px-6 pt-3 pb-1 flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              data-testid="watch-back-button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{backLabel}</span>
            </button>
          )}
          {onGoHome && backLabel !== 'Back to Home' && (
            <button
              type="button"
              data-testid="watch-home-button"
              onClick={onGoHome}
              className="h-9 px-3.5 rounded-full yt-liquid-glass-pill text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] inline-flex items-center gap-2"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>
          )}
        </div>
      )}

      <div
        className={
          isMinimized
            ? 'w-full'
            : 'max-w-[1700px] mx-auto px-4 lg:px-6 py-3 lg:py-4 flex flex-col lg:flex-row gap-6'
        }
      >
        {primaryContent}
        {!isMinimized && secondaryColumn}
      </div>
    </div>
  );
}
