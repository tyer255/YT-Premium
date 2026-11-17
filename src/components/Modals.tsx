import React, { useEffect, useState } from 'react';
import { Check, Copy, Mic, Plus, Upload, X } from 'lucide-react';
import { CATEGORY_CHIPS } from '../constants/youtubeConfig';
import { formatDuration } from '../utils/youtubeLogic';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon, YouTubeMemberStarIcon } from './YouTubeIcons';
import type { Channel, Playlist, Video } from '../types/youtube';

export function ShareModal({
  open,
  title,
  videoId,
  startSeconds = 0,
  onClose,
}: {
  open: boolean;
  title: string;
  videoId: string;
  startSeconds?: number;
  onClose: () => void;
}) {
  const [includeTime, setIncludeTime] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const shareUrl = `https://youtu.be/${videoId}${includeTime && startSeconds > 0 ? `?t=${startSeconds}` : ''}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share"
        className="w-full max-w-md yt-liquid-glass-modal rounded-2xl p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Share</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#606060] dark:text-[#aaa] line-clamp-1 mb-3">{title}</p>

        <div className="flex items-center gap-2 p-2 rounded-xl border border-black/15 dark:border-white/15 bg-[#f8f8f8] dark:bg-[#121212]">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Share URL"
            className="flex-1 bg-transparent text-sm px-2 outline-none select-all"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="h-9 px-4 rounded-full bg-[#065fd4] text-white text-sm font-medium flex items-center gap-1.5 hover:bg-[#0553ba] shrink-0"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {startSeconds > 0 && (
          <label className="mt-4 flex items-center gap-2.5 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeTime}
              onChange={(e) => setIncludeTime(e.target.checked)}
              className="w-4 h-4 accent-[#065fd4]"
            />
            <span>Start at {formatDuration(startSeconds)}</span>
          </label>
        )}
      </div>
    </div>
  );
}

export function MembershipModal({
  open,
  channel,
  memberVideos = [],
  isMember,
  activeTier = 'Member',
  onJoinChannel,
  onLeaveChannel,
  onOpenMembershipPage,
  onPlayVideo,
  onClose,
}: {
  open: boolean;
  channel: Channel | null;
  memberVideos?: Video[];
  isMember: boolean;
  activeTier?: string;
  onJoinChannel: (channelId: string, tierName: string) => void;
  onLeaveChannel?: (channelId: string) => void;
  onOpenMembershipPage?: (channelId: string) => void;
  onPlayVideo?: (videoId: string) => void;
  onClose: () => void;
}) {
  const [selectedTier, setSelectedTier] = useState<'Supporter' | 'Member' | 'VIP Insider'>('Member');
  const [justJoinedAnim, setJustJoinedAnim] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!open) {
      setJustJoinedAnim(false);
      setConfirmLeave(false);
    }
  }, [open, channel?.id]);

  if (!open || !channel) return null;

  const tiers = [
    {
      name: 'Supporter' as const,
      badge: 'Loyalty badges & custom emoji',
      perks: ['Loyalty badges next to your name in comments', 'Custom channel emoji in live chat'],
    },
    {
      name: 'Member' as const,
      badge: 'Full Members-only video access',
      perks: [
        'All Supporter perks included',
        'Full access to exclusive members-only videos & uncut episodes',
        'Members-only live streams & behind-the-scenes posts',
      ],
    },
    {
      name: 'VIP Insider' as const,
      badge: 'Early access & director cuts',
      perks: [
        'All Channel Member perks included',
        'Priority member recognition on dedicated Membership page',
        '4K / 8K master archive & production breakdowns',
      ],
    },
  ];

  const handleJoinClick = () => {
    setJustJoinedAnim(true);
    setConfirmLeave(false);
    onJoinChannel(channel.id, selectedTier);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Join ${channel.name}`}
        className="w-full max-w-[560px] yt-liquid-glass-modal rounded-2xl overflow-hidden"
      >
        {/* Authentic YouTube Modal Top Header */}
        <div className="px-6 py-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ChannelAvatar channel={channel} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] truncate">
                  {channel.name}
                </span>
                {channel.verified && (
                  <VerifiedBadgeIcon className="w-3.5 h-3.5 text-[#606060] dark:text-[#aaa] shrink-0" />
                )}
                {isMember && (
                  <span
                    data-testid="modal-member-status-pill"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#107516]/12 dark:bg-[#2ba640]/18 text-[#107516] dark:text-[#2ba640] text-[11px] font-semibold"
                  >
                    <YouTubeMemberStarIcon className="w-3 h-3 shrink-0" />
                    <span>Joined · {activeTier || 'Member'}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-[#606060] dark:text-[#aaaaaa]">
                {isMember ? 'Active channel membership' : 'Channel Membership'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close membership dialog"
            className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#0f0f0f] dark:text-[#f1f1f1]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable YouTube Membership Body */}
        <div className="px-6 py-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {justJoinedAnim && isMember && (
            <div
              data-testid="membership-joined-celebration"
              className="p-4 rounded-2xl bg-gradient-to-r from-[#107516]/15 via-[#2ba640]/12 to-[#065fd4]/15 border border-[#2ba640]/35 flex items-center justify-between gap-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#107516] dark:bg-[#2ba640] text-white flex items-center justify-center shrink-0">
                  <YouTubeMemberStarIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                    Welcome to {channel.name} Memberships!
                  </p>
                  <p className="text-xs text-[#606060] dark:text-[#aaa]">
                    Added to your Subscriptions → Memberships hub.
                  </p>
                </div>
              </div>
              {onOpenMembershipPage && (
                <button
                  type="button"
                  data-testid="open-membership-creator-page-btn"
                  onClick={() => {
                    onClose();
                    onOpenMembershipPage(channel.id);
                  }}
                  className="h-8 px-3.5 rounded-full bg-[#107516] hover:bg-[#0d6212] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Open Hub
                </button>
              )}
            </div>
          )}

          <div>
            <h2 className="text-[22px] font-bold leading-7 text-[#0f0f0f] dark:text-[#f1f1f1]">
              {isMember ? `You're a member of ${channel.name}` : 'Join this channel'}
            </h2>
            <p className="text-sm text-[#606060] dark:text-[#aaaaaa] mt-1">
              Get access to exclusive members-only videos, loyalty badges, and custom emoji.
            </p>

            {/* Tier Selector Tabs */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              {tiers.map((t) => {
                const active = selectedTier === t.name;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setSelectedTier(t.name)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-[#065fd4] dark:border-[#3ea6ff] bg-[#065fd4]/[0.06] dark:bg-[#3ea6ff]/[0.1]'
                        : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">{t.name}</p>
                    <p className="text-[11px] text-[#606060] dark:text-[#aaa] mt-0.5 line-clamp-1">
                      {t.badge}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Primary YouTube Join / Joined Bar */}
            <div className="mt-4 p-4 rounded-xl bg-[#f2f2f2] dark:bg-[#272727] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] flex items-center gap-1.5">
                  <YouTubeMemberStarIcon className="w-4 h-4 text-[#107516] dark:text-[#2ba640]" />
                  <span>{isMember ? `Joined (${activeTier || selectedTier})` : `${selectedTier} Membership`}</span>
                </p>
                <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-0.5">
                  Full access to all members-only videos & perks
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isMember && onOpenMembershipPage && (
                  <button
                    type="button"
                    data-testid="modal-view-member-videos-page"
                    onClick={() => {
                      onClose();
                      onOpenMembershipPage(channel.id);
                    }}
                    className="h-9 px-4 rounded-full yt-liquid-glass-pill text-xs font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] whitespace-nowrap"
                  >
                    Member Videos Page
                  </button>
                )}
                <button
                  type="button"
                  data-testid="confirm-join-membership"
                  onClick={handleJoinClick}
                  className={`h-9 px-5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-all ${
                    isMember
                      ? 'bg-[#107516] hover:bg-[#0d6212] text-white'
                      : 'bg-[#065fd4] hover:bg-[#0553ba] text-white'
                  }`}
                >
                  {isMember ? 'Joined' : 'Join'}
                </button>
              </div>
            </div>

            {/* Leave Membership Option (Independent from Subscribe) */}
            {isMember && onLeaveChannel && (
              <div className="mt-3 flex items-center justify-between px-3 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
                <span className="text-xs text-[#606060] dark:text-[#aaa]">
                  Leaving membership removes {channel.name} from Memberships without affecting your subscription.
                </span>
                {!confirmLeave ? (
                  <button
                    type="button"
                    data-testid="leave-membership-btn"
                    onClick={() => setConfirmLeave(true)}
                    className="ml-3 px-3 py-1.5 rounded-full text-xs font-semibold text-[#cc0000] dark:text-[#ff6b6b] hover:bg-[#cc0000]/10 whitespace-nowrap shrink-0"
                  >
                    Leave membership
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 ml-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="px-2.5 py-1 rounded-full text-xs font-medium hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="confirm-leave-membership-btn"
                      onClick={() => {
                        onLeaveChannel(channel.id);
                        setConfirmLeave(false);
                        setJustJoinedAnim(false);
                        onClose();
                      }}
                      className="px-3 py-1 rounded-full bg-[#cc0000] text-white text-xs font-semibold hover:bg-[#a80000]"
                    >
                      Confirm leave
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Perks List */}
          <div className="pt-4 border-t border-black/10 dark:border-white/10 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#606060] dark:text-[#aaaaaa] uppercase tracking-wider">
              Included perks ({selectedTier})
            </h3>
            <ul className="space-y-2 text-sm text-[#0f0f0f] dark:text-[#f1f1f1]">
              {(tiers.find((t) => t.name === selectedTier)?.perks || tiers[1].perks).map((perk) => (
                <li key={perk} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#107516] dark:text-[#2ba640] shrink-0 mt-0.5" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Members-Only Videos List */}
          {memberVideos.length > 0 && (
            <div className="pt-4 border-t border-black/10 dark:border-white/10">
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-sm font-bold text-[#0f0f0f] dark:text-[#f1f1f1]">
                  Members-only videos
                </h3>
                <span className="text-xs text-[#606060] dark:text-[#aaaaaa] tabular-nums">
                  {memberVideos.length} {memberVideos.length === 1 ? 'video' : 'videos'}
                </span>
              </div>
              <div
                data-testid="membership-modal-videos-list"
                className="space-y-2.5"
              >
                {memberVideos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    data-testid="membership-modal-video-item"
                    onClick={() => {
                      if (onPlayVideo) {
                        if (!isMember) {
                          onJoinChannel(channel.id, selectedTier);
                        }
                        onPlayVideo(v.id);
                      }
                      onClose();
                    }}
                    className="w-full flex items-start gap-3 p-1.5 rounded-xl hover:bg-[#f2f2f2] dark:hover:bg-[#2a2a2a] text-left transition-colors group"
                  >
                    <div className="relative w-36 aspect-video rounded-lg overflow-hidden bg-black/15 shrink-0">
                      <img
                        src={v.thumbnail}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {v.durationSeconds > 0 && (
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium tabular-nums">
                          {formatDuration(v.durationSeconds)}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 py-0.5">
                      <p className="text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2 leading-snug">
                        {v.title}
                      </p>
                      <p className="text-xs text-[#606060] dark:text-[#aaaaaa] mt-1 truncate">
                        {channel.name}
                        {v.uploadedAt ? ` · ${v.uploadedAt}` : ''}
                      </p>
                      <span className="mt-1.5 inline-flex items-center gap-1 px-1.5 py-[2px] rounded-[4px] bg-[#f2f2f2] dark:bg-[#272727] text-[#107516] dark:text-[#2ba640] text-[11px] font-medium leading-none">
                        <YouTubeMemberStarIcon className="w-3 h-3 shrink-0" />
                        <span>Members only</span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SavePlaylistModal({
  open,
  videoId,
  watchLaterIds,
  playlists,
  onToggleWatchLater,
  onTogglePlaylistVideo,
  onCreatePlaylist,
  onClose,
}: {
  open: boolean;
  videoId: string | null;
  watchLaterIds: string[];
  playlists: Playlist[];
  onToggleWatchLater: (videoId: string) => void;
  onTogglePlaylistVideo: (playlistId: string, videoId: string) => void;
  onCreatePlaylist: (title: string, initialVideoId?: string) => void;
  onClose: () => void;
}) {
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');

  if (!open || !videoId) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreatePlaylist(title.trim(), videoId);
    setTitle('');
    setShowNew(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Save video to playlist"
        className="w-full max-w-xs yt-liquid-glass-modal rounded-2xl p-5"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">Save video to...</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5 max-h-64 overflow-y-auto">
          <label className="flex items-center gap-3 text-sm cursor-pointer py-1">
            <input
              type="checkbox"
              checked={watchLaterIds.includes(videoId)}
              onChange={() => onToggleWatchLater(videoId)}
              className="w-4 h-4 accent-[#065fd4]"
            />
            <span>Watch later</span>
          </label>
          {playlists.map((pl) => (
            <label key={pl.id} className="flex items-center gap-3 text-sm cursor-pointer py-1">
              <input
                type="checkbox"
                checked={pl.videoIds.includes(videoId)}
                onChange={() => onTogglePlaylistVideo(pl.id, videoId)}
                className="w-4 h-4 accent-[#065fd4]"
              />
              <span className="truncate">{pl.title}</span>
            </label>
          ))}
        </div>

        <hr className="my-4 border-black/10 dark:border-white/10" />

        {!showNew ? (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="w-full flex items-center gap-2 text-sm font-medium hover:text-[#065fd4] dark:hover:text-[#3ea6ff]"
          >
            <Plus className="w-4 h-4" />
            <span>Create new playlist</span>
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter playlist name..."
              autoFocus
              className="w-full border-b border-black/25 dark:border-white/25 bg-transparent py-1 text-sm outline-none focus:border-[#065fd4]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="px-3 py-1 rounded-full text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim()}
                className="px-4 py-1 rounded-full bg-[#065fd4] text-white text-xs font-medium disabled:opacity-40"
              >
                Create
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function UploadVideoModal({
  open,
  onClose,
  onPublish,
}: {
  open: boolean;
  onClose: () => void;
  onPublish: (video: Omit<Video, 'id' | 'views' | 'uploadedAt' | 'uploadedTimestamp' | 'likes' | 'chapters' | 'captions'>) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Tech');
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setThumbnailDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a video title.');
      return;
    }
    onPublish({
      title: title.trim(),
      channelId: 'ch_local',
      thumbnail: thumbnailDataUrl,
      durationSeconds: 180,
      category,
      tags: [category.toLowerCase(), 'upload'],
      description: description.trim() || 'Uploaded video.',
      isCustomUpload: true,
    });
    setTitle('');
    setDescription('');
    setThumbnailDataUrl('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Upload video"
        className="w-full max-w-lg yt-liquid-glass-modal rounded-2xl p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Upload video</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="yt-upload-title" className="block text-xs font-medium text-[#606060] dark:text-[#aaa] mb-1">
              Title (required)
            </label>
            <input
              id="yt-upload-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Add a title that describes your video"
              className="w-full h-10 px-3 rounded-lg border border-black/20 dark:border-white/20 bg-transparent text-sm outline-none focus:border-[#065fd4]"
            />
            {error && <p className="text-xs text-[#cc0000] mt-1">{error}</p>}
          </div>

          <div>
            <label htmlFor="yt-upload-desc" className="block text-xs font-medium text-[#606060] dark:text-[#aaa] mb-1">
              Description
            </label>
            <textarea
              id="yt-upload-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell viewers about your video"
              className="w-full p-3 rounded-lg border border-black/20 dark:border-white/20 bg-transparent text-sm outline-none focus:border-[#065fd4]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="yt-upload-cat" className="block text-xs font-medium text-[#606060] dark:text-[#aaa] mb-1">
                Category
              </label>
              <select
                id="yt-upload-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-black/20 dark:border-white/20 bg-white dark:bg-[#282828] text-sm outline-none"
              >
                {CATEGORY_CHIPS.filter((c) => !['All', 'Recently uploaded', 'Watched'].includes(c)).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-xs font-medium text-[#606060] dark:text-[#aaa] mb-1">Thumbnail image</span>
              <label className="h-10 px-3 rounded-lg border border-dashed border-black/25 dark:border-white/25 flex items-center justify-center gap-2 text-xs cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
                <Upload className="w-4 h-4" />
                <span>{thumbnailDataUrl ? 'Selected' : 'Choose file'}</span>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#3f3f3f]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-5 rounded-full bg-[#065fd4] text-white text-sm font-medium hover:bg-[#0553ba]"
            >
              Publish
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function VoiceSearchModal({
  open,
  onClose,
  onSelectQuery,
}: {
  open: boolean;
  onClose: () => void;
  onSelectQuery: (query: string) => void;
}) {
  const [transcript, setTranscript] = useState('');
  const [statusText, setStatusText] = useState('Speak now or type your search query below...');

  useEffect(() => {
    if (!open) return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusText('Voice recognition unavailable in this browser. Type a query below to search.');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    setStatusText('Listening...');

    recognition.onresult = (event: any) => {
      const text = Array.from(event.results)
        .map((r: any) => r[0].transcript)
        .join('');
      setTranscript(text);
      if (event.results[0]?.isFinal && text.trim()) {
        onSelectQuery(text.trim());
        onClose();
      }
    };

    recognition.onerror = () => {
      setStatusText('Microphone unavailable. Type a query below to search YouTube.');
    };

    try {
      recognition.start();
    } catch {
      setStatusText('Microphone unavailable. Type a query below to search YouTube.');
    }

    return () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcript.trim()) return;
    onSelectQuery(transcript.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Voice search"
        className="w-full max-w-md yt-liquid-glass-modal rounded-2xl p-6 text-center"
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice search"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="w-16 h-16 mx-auto rounded-full bg-[#cc0000] text-white flex items-center justify-center my-3">
          <Mic className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-semibold">{statusText}</h2>

        <form onSubmit={handleSubmit} className="mt-5 flex gap-2">
          <input
            type="text"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Search YouTube..."
            className="flex-1 h-10 px-3 rounded-full border border-black/20 dark:border-white/20 bg-transparent text-sm outline-none focus:border-[#065fd4]"
          />
          <button
            type="submit"
            disabled={!transcript.trim()}
            className="h-10 px-4 rounded-full bg-[#065fd4] text-white text-sm font-medium disabled:opacity-40"
          >
            Search
          </button>
        </form>
      </div>
    </div>
  );
}

export function FeedbackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSent(true);
    setTimeout(() => {
      setSent(false);
      setText('');
      onClose();
    }, 1100);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 yt-liquid-glass-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send feedback"
        className="w-full max-w-md yt-liquid-glass-modal rounded-2xl p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Send feedback</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {sent ? (
          <p className="py-6 text-center text-sm font-medium text-[#065fd4] dark:text-[#3ea6ff]">
            Thank you! Your feedback has been recorded.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Describe your issue or share an idea..."
              className="w-full p-3 rounded-lg border border-black/20 dark:border-white/20 bg-transparent text-sm outline-none focus:border-[#065fd4]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-full text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#3f3f3f]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!text.trim()}
                className="h-9 px-5 rounded-full bg-[#065fd4] text-white text-sm font-medium disabled:opacity-40"
              >
                Send
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

