import React, { useEffect, useState } from 'react';
import { Check, Copy, Mic, Plus, Sparkles, Upload, X } from 'lucide-react';
import { CATEGORY_CHIPS, MEMBERSHIP_TIERS } from '../constants/youtubeConfig';
import { formatDuration } from '../utils/youtubeLogic';
import { ChannelAvatar } from './ChannelAvatar';
import { VerifiedBadgeIcon } from './YouTubeIcons';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share"
        className="w-full max-w-md bg-white dark:bg-[#212121] rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10"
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
  isMember,
  onJoinChannel,
  onClose,
}: {
  open: boolean;
  channel: Channel | null;
  isMember: boolean;
  onJoinChannel: (channelId: string, tierName: string) => void;
  onClose: () => void;
}) {
  const [selectedTierId, setSelectedTierId] = useState(MEMBERSHIP_TIERS[1]?.id || 'tier_insider');

  if (!open || !channel) return null;

  const selectedTier = MEMBERSHIP_TIERS.find((t) => t.id === selectedTierId) || MEMBERSHIP_TIERS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Join ${channel.name}`}
        className="w-full max-w-xl bg-white dark:bg-[#212121] rounded-2xl overflow-hidden shadow-2xl border border-black/10 dark:border-white/10"
      >
        <div className={`p-6 bg-gradient-to-r ${channel.bannerGradient} text-white relative`}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close membership dialog"
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-4">
            <ChannelAvatar channel={channel} size="lg" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Channel Membership
                </span>
              </div>
              <h2 className="text-xl font-bold mt-0.5 flex items-center gap-1.5">
                <span>Join {channel.name}</span>
                {channel.verified && <VerifiedBadgeIcon className="w-4 h-4 text-white/90" />}
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                Get access to exclusive members-only videos, live chat badges, and perks.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {MEMBERSHIP_TIERS.map((tier) => {
              const active = tier.id === selectedTierId;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSelectedTierId(tier.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-[#065fd4] dark:border-[#3ea6ff] bg-[#065fd4]/5 dark:bg-[#3ea6ff]/10'
                      : 'border-black/15 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#606060] dark:text-[#aaa]">
                      {tier.badgeColor === '#065fd4' ? 'Popular' : 'Tier'}
                    </span>
                    {active && <Check className="w-4 h-4 text-[#065fd4] dark:text-[#3ea6ff]" />}
                  </div>
                  <p className="font-bold text-sm mt-1 line-clamp-1">{tier.name}</p>
                  <p className="text-base font-bold text-[#065fd4] dark:text-[#3ea6ff] mt-0.5 tabular-nums">
                    {tier.priceMonthly}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl bg-[#f8f8f8] dark:bg-[#181818] p-4 border border-black/10 dark:border-white/10">
            <h3 className="text-sm font-semibold mb-2.5 flex items-center justify-between">
              <span>Included in {selectedTier.name}</span>
              <span className="text-xs px-2 py-0.5 rounded bg-[#e5f6eb] text-[#0f7828] dark:bg-[#0f2f1d] dark:text-[#2ba640] font-semibold">
                Members only access
              </span>
            </h3>
            <ul className="space-y-2 text-sm text-[#0f0f0f] dark:text-[#f1f1f1]">
              {selectedTier.perks.map((perk) => (
                <li key={perk} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#0f7828] dark:text-[#2ba640] shrink-0 mt-0.5" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-[#606060] dark:text-[#aaa]">
              Recurring monthly billing. Cancel anytime from Channel Membership settings.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-full text-sm font-medium hover:bg-[#f2f2f2] dark:hover:bg-[#3f3f3f]"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-join-membership"
                onClick={() => {
                  onJoinChannel(channel.id, selectedTier.name);
                  onClose();
                }}
                className="h-9 px-5 rounded-full bg-[#065fd4] hover:bg-[#0553ba] text-white text-sm font-semibold"
              >
                {isMember ? 'Update membership' : `Join (${selectedTier.priceMonthly})`}
              </button>
            </div>
          </div>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Save video to playlist"
        className="w-full max-w-xs bg-white dark:bg-[#212121] rounded-2xl p-5 shadow-2xl border border-black/10 dark:border-white/10"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Upload video"
        className="w-full max-w-lg bg-white dark:bg-[#212121] rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Voice search"
        className="w-full max-w-md bg-white dark:bg-[#212121] rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10 text-center"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send feedback"
        className="w-full max-w-md bg-white dark:bg-[#212121] rounded-2xl p-6 shadow-2xl border border-black/10 dark:border-white/10"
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
