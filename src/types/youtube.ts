export type ThemeMode = 'light' | 'dark';

export type NavView =
  | 'home'
  | 'shorts'
  | 'subscriptions'
  | 'membership_creator'
  | 'history'
  | 'playlists'
  | 'watch_later'
  | 'liked'
  | 'watch'
  | 'search'
  | 'channel'
  | 'settings';

export type SubscriptionNotificationPref = 'all' | 'personalized' | 'none';

export interface UserAccountProfile {
  id: string;
  name: string;
  email: string;
  handle: string;
  avatarColor: string;
}

export interface UserSubscriptionAccountState {
  accountId: string;
  subscribedIds: string[];
  subscribedChannelsMap: Record<string, Channel>;
  notificationPrefs: Record<string, SubscriptionNotificationPref>;
  joinedChannelIds: string[];
  joinedChannelsMap: Record<string, Channel>;
  joinedTierMap: Record<string, string>;
  viewedVideoIds: string[];
  acknowledgedChannelAt: Record<string, number>;
  updatedAt: number;
}

export type ReactionType = 'like' | 'dislike' | null;

export interface ChannelLink {
  title: string;
  url: string;
}

export interface Channel {
  id: string;
  name: string;
  handle: string;
  verified: boolean;
  subscribers: number;
  avatarUrl?: string;
  bannerUrl?: string;
  avatarBg: string;
  avatarText: string;
  avatarAccent: string;
  bannerGradient: string;
  description: string;
  joinedDate: string;
  totalViews: string;
  videoCountText?: string;
  country?: string;
  canonicalUrl?: string;
  links?: ChannelLink[];
  hasMembership?: boolean;
}

export interface ChannelPlaylist {
  id: string;
  title: string;
  thumbnail: string;
  videoCountText: string;
  firstVideoId?: string;
  channelId: string;
  channelName: string;
  subtitle?: string;
  updatedAt?: string;
}

export interface VideoChapter {
  time: string;
  title: string;
}

export interface Video {
  id: string;
  playableVideoId?: string;
  title: string;
  channelId: string;
  channelName?: string;
  channelAvatar?: string;
  channelVerified?: boolean;
  thumbnail: string;
  durationSeconds: number;
  views: number;
  uploadedAt: string;
  uploadedTimestamp: number;
  category: string;
  tags: string[];
  description: string;
  likes: number;
  chapters: VideoChapter[];
  captions: string[];
  isLive?: boolean;
  isUpcoming?: boolean;
  isPastLive?: boolean;
  liveViewers?: number;
  isShort?: boolean;
  isMembersOnly?: boolean;
  memberTier?: string;
  badges?: string[];
  availableQualities?: string[];
  maxQualityLabel?: string;
  isCustomUpload?: boolean;
}

export interface ShortItem {
  id: string;
  title: string;
  channelId: string;
  channelName?: string;
  channelHandle?: string;
  channelAvatar?: string;
  channelVerified?: boolean;
  thumbnail: string;
  views: number;
  likes: number;
  commentCount: number;
  durationSeconds: number;
  caption: string;
  tags: string[];
  availableQualities?: string[];
  maxQualityLabel?: string;
}

export interface ReplyItem {
  id: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorColor: string;
  text: string;
  timeAgo: string;
  likes: number;
}

export interface CommentItem {
  id: string;
  videoId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  authorColor: string;
  text: string;
  timeAgo: string;
  timestamp: number;
  likes: number;
  isPinned?: boolean;
  isHearted?: boolean;
  isMember?: boolean;
  replies: ReplyItem[];
}

export interface LiveChatMessage {
  id: string;
  authorName: string;
  authorAvatar?: string;
  authorColor: string;
  isMember?: boolean;
  isModerator?: boolean;
  text: string;
  timestamp: string;
}

export interface MembershipTier {
  id: string;
  name: string;
  priceMonthly: string;
  perks: string[];
  badgeColor: string;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  videoIds: string[];
  visibility: 'Private' | 'Unlisted' | 'Public';
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  channelId: string;
  videoId: string;
  title: string;
  timeAgo: string;
  read: boolean;
}

export interface HistoryEntry {
  videoId: string;
  watchedAt: number;
  progressPercent: number;
}
