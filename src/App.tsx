import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Home, ListVideo, Tv } from 'lucide-react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { VideoCard } from './components/VideoCard';
import { ShortsShelf } from './components/ShortsShelf';
import { WatchView } from './components/WatchView';
import { ShortsView } from './components/ShortsView';
import {
  ChannelView,
  HistoryView,
  MembershipCreatorView,
  PlaylistDetailView,
  PlaylistsIndexView,
  SearchView,
  SettingsView,
  SubscriptionsView,
} from './components/LibraryViews';
import {
  FeedbackModal,
  MembershipModal,
  SavePlaylistModal,
  ShareModal,
  UploadVideoModal,
  VoiceSearchModal,
} from './components/Modals';
import { ShortsOutlineIcon } from './components/YouTubeIcons';
import { CATEGORY_CHIPS } from './constants/youtubeConfig';
import {
  deduplicateChannelsList,
  deriveAvailableQualities,
  filterVideos,
  getBackLabelForView,
  getQualityOptionByCode,
  hasChannelUnseenNewUploads,
  isRealYouTubeId,
  mergeChannelRecord,
  sortSubscribedCreatorsByLatestUpload,
} from './utils/youtubeLogic';
import {
  fetchClientChannelFallback,
  fetchClientFeedFallback,
  fetchClientSearchFallback,
  fetchClientShortsFallback,
  fetchClientSuggestionsFallback,
  fetchClientVideoFallback,
} from './utils/clientYoutubeFallback';
import type {
  Channel,
  ChannelPlaylist,
  CommentItem,
  HistoryEntry,
  LiveChatMessage,
  NavView,
  NotificationItem,
  Playlist,
  ReactionType,
  ShortItem,
  SubscriptionNotificationPref,
  ThemeMode,
  UserSubscriptionAccountState,
  Video,
} from './types/youtube';

const STORAGE_KEY = 'yt_live_state_v3';
const LOCAL_PROFILE_KEY = 'local_device';

interface PersistedState {
  theme: ThemeMode;
  subscribedIds: string[];
  subscribedChannelsMap: Record<string, Channel>;
  notificationPrefs: Record<string, SubscriptionNotificationPref>;
  joinedChannelIds: string[];
  joinedChannelsMap: Record<string, Channel>;
  joinedTierMap: Record<string, string>;
  viewedVideoIds: string[];
  acknowledgedChannelAt: Record<string, number>;
  watchLaterIds: string[];
  likedVideoIds: string[];
  reactions: Record<string, ReactionType>;
  history: HistoryEntry[];
  historyPaused: boolean;
  playlists: Playlist[];
  comments: CommentItem[];
  recentSearches: string[];
  userVideos: Video[];
  autoplay: boolean;
}

const LOCAL_UPLOAD_CHANNEL: Channel = {
  id: 'ch_local',
  name: 'Local Channel',
  handle: '@channel',
  verified: false,
  subscribers: 0,
  avatarBg: '#3f3f46',
  avatarText: 'YT',
  avatarAccent: '#71717a',
  bannerGradient: 'from-zinc-900 via-slate-900 to-neutral-900',
  description: 'Saved playlists, watch history, and uploaded videos.',
  joinedDate: 'YouTube',
  totalViews: '0 views',
};

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    map.set(item.id, item);
  }
  for (const item of primary) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const merged: any = { ...existing };
      for (const [k, v] of Object.entries(item)) {
        if (v !== undefined) {
          merged[k] = v;
        }
      }
      if (
        typeof (existing as any).durationSeconds === 'number' ||
        typeof (item as any).durationSeconds === 'number'
      ) {
        merged.durationSeconds = Math.max(
          (existing as any).durationSeconds || 0,
          (item as any).durationSeconds || 0
        );
      }
      if ((existing as any).hasMembership || (item as any).hasMembership) {
        merged.hasMembership = true;
      }
      if ((existing as any).isMembersOnly || (item as any).isMembersOnly) {
        merged.isMembersOnly = true;
      }
      if ((existing as any).playableVideoId || (item as any).playableVideoId) {
        merged.playableVideoId = (item as any).playableVideoId || (existing as any).playableVideoId;
      }
      map.set(item.id, merged as T);
    }
  }
  return Array.from(map.values());
}

function mergeChannelsById(primary: Channel[], secondary: Channel[]): Channel[] {
  const map = new Map<string, Channel>();
  for (const ch of secondary) {
    if (!ch || !ch.id) continue;
    const prev = map.get(ch.id);
    map.set(ch.id, prev ? mergeChannelRecord(prev, ch) : ch);
  }
  for (const ch of primary) {
    if (!ch || !ch.id) continue;
    const prev = map.get(ch.id);
    map.set(ch.id, prev ? mergeChannelRecord(prev, ch) : ch);
  }
  return Array.from(map.values());
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  return (await res.json()) as T;
}

function loadLocalAppState(): PersistedState {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem(`${STORAGE_KEY}_local_device`) ||
      localStorage.getItem(`${STORAGE_KEY}_meenasuneeta1982@gmail.com`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        subscribedIds: Array.isArray(parsed.subscribedIds) ? Array.from(new Set(parsed.subscribedIds)) : [],
        subscribedChannelsMap: parsed.subscribedChannelsMap && typeof parsed.subscribedChannelsMap === 'object' ? parsed.subscribedChannelsMap : {},
        notificationPrefs: parsed.notificationPrefs && typeof parsed.notificationPrefs === 'object' ? parsed.notificationPrefs : {},
        joinedChannelIds: Array.isArray(parsed.joinedChannelIds) ? Array.from(new Set(parsed.joinedChannelIds)) : [],
        joinedChannelsMap: parsed.joinedChannelsMap && typeof parsed.joinedChannelsMap === 'object' ? parsed.joinedChannelsMap : {},
        joinedTierMap: parsed.joinedTierMap && typeof parsed.joinedTierMap === 'object' ? parsed.joinedTierMap : {},
        viewedVideoIds: Array.isArray(parsed.viewedVideoIds) ? Array.from(new Set(parsed.viewedVideoIds)) : [],
        acknowledgedChannelAt: parsed.acknowledgedChannelAt && typeof parsed.acknowledgedChannelAt === 'object' ? parsed.acknowledgedChannelAt : {},
        watchLaterIds: parsed.watchLaterIds ?? [],
        likedVideoIds: parsed.likedVideoIds ?? [],
        reactions: parsed.reactions ?? {},
        history: parsed.history ?? [],
        historyPaused: parsed.historyPaused ?? false,
        playlists: parsed.playlists ?? [],
        comments: parsed.comments ?? [],
        recentSearches: parsed.recentSearches ?? [],
        userVideos: parsed.userVideos ?? [],
        autoplay: parsed.autoplay ?? true,
      };
    }
  } catch {
    // Fallback to clean empty state
  }

  return {
    theme: 'light',
    subscribedIds: [],
    subscribedChannelsMap: {},
    notificationPrefs: {},
    joinedChannelIds: [],
    joinedChannelsMap: {},
    joinedTierMap: {},
    viewedVideoIds: [],
    acknowledgedChannelAt: {},
    watchLaterIds: [],
    likedVideoIds: [],
    reactions: {},
    history: [],
    historyPaused: false,
    playlists: [],
    comments: [],
    recentSearches: [],
    userVideos: [],
    autoplay: true,
  };
}

export default function App() {
  const [state, setState] = useState<PersistedState>(loadLocalAppState);
  const [activeView, setActiveView] = useState<NavView>('home');
  const [viewHistory, setViewHistory] = useState<
    Array<{ view: NavView; videoId?: string; channelId?: string; searchQuery?: string }>
  >([]);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Live YouTube.js data state (zero mock data)
  const [apiVideos, setApiVideos] = useState<Video[]>([]);
  const [apiShorts, setApiShorts] = useState<ShortItem[]>([]);
  const [apiChannels, setApiChannels] = useState<Channel[]>([]);
  const [apiRelatedVideos, setApiRelatedVideos] = useState<Video[]>([]);
  const [apiLiveChat, setApiLiveChat] = useState<LiveChatMessage[]>([]);
  const [apiSearchResults, setApiSearchResults] = useState<Video[] | null>(null);
  const [apiSearchChannels, setApiSearchChannels] = useState<Channel[]>([]);
  const [channelVideosMap, setChannelVideosMap] = useState<Record<string, Video[]>>({});
  const [channelShortsMap, setChannelShortsMap] = useState<Record<string, ShortItem[]>>({});
  const [channelLiveMap, setChannelLiveMap] = useState<Record<string, Video[]>>({});
  const [channelMemberVideosMap, setChannelMemberVideosMap] = useState<Record<string, Video[]>>({});
  const [channelPlaylistsMap, setChannelPlaylistsMap] = useState<Record<string, ChannelPlaylist[]>>({});
  const [channelHasMoreMap, setChannelHasMoreMap] = useState<Record<string, boolean>>({});
  const [channelNextPageMap, setChannelNextPageMap] = useState<Record<string, number | null>>({});
  const [channelHasMoreShortsMap, setChannelHasMoreShortsMap] = useState<Record<string, boolean>>({});
  const [channelNextShortsPageMap, setChannelNextShortsPageMap] = useState<Record<string, number | null>>({});
  const [channelVideoSort, setChannelVideoSort] = useState<'Latest' | 'Popular' | 'Oldest'>('Latest');
  const [channelShortSort, setChannelShortSort] = useState<'Latest' | 'Popular' | 'Oldest'>('Latest');
  const [channelSortedVideosMap, setChannelSortedVideosMap] = useState<Record<string, Video[]>>({});
  const [channelSortedShortsMap, setChannelSortedShortsMap] = useState<Record<string, ShortItem[]>>({});
  const [isChannelLoading, setIsChannelLoading] = useState(false);
  const [isLoadingChannelVideosSort, setIsLoadingChannelVideosSort] = useState(false);
  const [isLoadingChannelShortsSort, setIsLoadingChannelShortsSort] = useState(false);
  const [isLoadingMoreChannelVideos, setIsLoadingMoreChannelVideos] = useState(false);
  const [isLoadingMoreChannelShorts, setIsLoadingMoreChannelShorts] = useState(false);

  const [isFeedLoading, setIsFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState(false);
  const [feedRetryNonce, setFeedRetryNonce] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [activeVideoId, setActiveVideoId] = useState<string>('');
  const [activeShortId, setActiveShortId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [activeMembershipCreatorId, setActiveMembershipCreatorId] = useState<string>('');
  const [hiddenVideoIds, setHiddenVideoIds] = useState<string[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [isVideoOpen, setIsVideoOpen] = useState<boolean>(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Modals & Toast
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string; startSeconds?: number } | null>(null);
  const [savePlaylistVideoId, setSavePlaylistVideoId] = useState<string | null>(null);
  const [membershipChannelId, setMembershipChannelId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const chipsRef = useRef<HTMLDivElement>(null);
  const videoDetailCacheRef = useRef<Map<string, any>>(new Map());
  const activeVideoIdRef = useRef<string>(activeVideoId);
  const videoRequestSeqRef = useRef<number>(0);
  const channelRequestSeqRef = useRef<number>(0);
  const channelVideoSortSeqRef = useRef<number>(0);
  const channelShortSortSeqRef = useRef<number>(0);
  const searchRequestSeqRef = useRef<number>(0);
  const prefetchedSubChannelIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeVideoIdRef.current = activeVideoId;
  }, [activeVideoId]);

  // Persist user actions in localStorage (no login required)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Load & sync local subscription and membership state with backend on startup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetchJson<{ ok?: boolean; state?: UserSubscriptionAccountState }>(
        `/api/youtube/user-state?accountId=${encodeURIComponent(LOCAL_PROFILE_KEY)}`
      ).catch(() => null);
      if (cancelled || !res?.ok || !res.state) return;
      const remote = res.state;
      setState((prev) => {
        const hasRemoteData =
          remote.subscribedIds.length > 0 ||
          remote.joinedChannelIds.length > 0 ||
          Object.keys(remote.subscribedChannelsMap || {}).length > 0 ||
          Object.keys(remote.joinedChannelsMap || {}).length > 0;
        const hasLocalData = prev.subscribedIds.length > 0 || prev.joinedChannelIds.length > 0;

        if (hasLocalData && !hasRemoteData) {
          fetch('/api/youtube/user-state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              accountId: LOCAL_PROFILE_KEY,
              state: {
                accountId: LOCAL_PROFILE_KEY,
                subscribedIds: prev.subscribedIds,
                subscribedChannelsMap: prev.subscribedChannelsMap,
                notificationPrefs: prev.notificationPrefs,
                joinedChannelIds: prev.joinedChannelIds,
                joinedChannelsMap: prev.joinedChannelsMap,
                joinedTierMap: prev.joinedTierMap,
                viewedVideoIds: prev.viewedVideoIds,
                acknowledgedChannelAt: prev.acknowledgedChannelAt,
                updatedAt: Date.now(),
              },
            }),
          }).catch(() => {});
          return prev;
        }

        if (!hasRemoteData) return prev;

        return {
          ...prev,
          subscribedIds: Array.from(new Set([...prev.subscribedIds, ...remote.subscribedIds])),
          subscribedChannelsMap: { ...remote.subscribedChannelsMap, ...prev.subscribedChannelsMap },
          notificationPrefs: { ...remote.notificationPrefs, ...prev.notificationPrefs },
          joinedChannelIds: Array.from(new Set([...prev.joinedChannelIds, ...remote.joinedChannelIds])),
          joinedChannelsMap: { ...remote.joinedChannelsMap, ...prev.joinedChannelsMap },
          joinedTierMap: { ...remote.joinedTierMap, ...prev.joinedTierMap },
          viewedVideoIds: Array.from(new Set([...prev.viewedVideoIds, ...remote.viewedVideoIds])),
          acknowledgedChannelAt: { ...remote.acknowledgedChannelAt, ...prev.acknowledgedChannelAt },
        };
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Apply Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const applyVideoDetailData = (data: any, requestedVideoId?: string) => {
    if (!data) return;
    const isCurrentActiveVideo =
      !requestedVideoId || requestedVideoId === activeVideoIdRef.current;

    if (data.video) {
      setApiVideos((prev) => {
        const existing = prev.find((v) => v.id === data.video.id);
        const mergedBadges = Array.from(
          new Set([...(existing?.badges || []), ...(data.video.badges || [])])
        );
        const derivedQualities =
          Array.isArray(data.video.availableQualities) && data.video.availableQualities.length > 0
            ? data.video.availableQualities
            : existing?.availableQualities;
        const mergedQualities =
          mergedBadges.some((b) => /\b(?:4k|8k|2160p|4320p)\b/i.test(b))
            ? deriveAvailableQualities({
                badges: mergedBadges,
                title: data.video.title || existing?.title,
                description: data.video.description || existing?.description,
              })
            : derivedQualities ||
              deriveAvailableQualities({
                badges: mergedBadges,
                title: data.video.title || existing?.title,
              });
        const topQ = getQualityOptionByCode(mergedQualities[0], mergedQualities);
        const enriched: Video = {
          ...data.video,
          durationSeconds: Math.max(
            existing?.durationSeconds || 0,
            data.video.durationSeconds || 0
          ),
          badges: mergedBadges.length > 0 ? mergedBadges : undefined,
          availableQualities: mergedQualities,
          maxQualityLabel: topQ.badge ? `${topQ.label} ${topQ.badge}` : topQ.label,
          isMembersOnly: Boolean(existing?.isMembersOnly || data.video.isMembersOnly),
          memberTier: existing?.memberTier || data.video.memberTier,
          playableVideoId: data.video.playableVideoId || existing?.playableVideoId,
        };
        return mergeById([enriched], prev);
      });
    }
    if (data.channel) {
      setApiChannels((prev) => mergeChannelsById([data.channel], prev));
      setState((prev) => {
        const chId = data.channel.id;
        const hasSub = Boolean(prev.subscribedChannelsMap[chId]);
        const hasJoin = Boolean(prev.joinedChannelsMap[chId]);
        if (!hasSub && !hasJoin) return prev;
        const nextSubMap = { ...prev.subscribedChannelsMap };
        const nextJoinMap = { ...prev.joinedChannelsMap };
        if (hasSub) {
          nextSubMap[chId] = mergeChannelRecord(nextSubMap[chId], data.channel);
        }
        if (hasJoin) {
          nextJoinMap[chId] = mergeChannelRecord(nextJoinMap[chId], {
            ...data.channel,
            hasMembership: true,
          });
        }
        return {
          ...prev,
          subscribedChannelsMap: nextSubMap,
          joinedChannelsMap: nextJoinMap,
        };
      });
    }
    if (Array.isArray(data.memberVideos) && data.memberVideos.length > 0) {
      setApiVideos((prev) => mergeById(data.memberVideos, prev));
      const chId = data.channel?.id || data.video?.channelId;
      if (chId) {
        setChannelMemberVideosMap((prev) => ({
          ...prev,
          [chId]: data.memberVideos,
        }));
      }
    }
    if (Array.isArray(data.relatedVideos)) {
      if (isCurrentActiveVideo) {
        setApiRelatedVideos(data.relatedVideos);
      }
      setApiVideos((prev) => mergeById(data.relatedVideos, prev));
    }
    if (Array.isArray(data.relatedChannels)) {
      setApiChannels((prev) => mergeChannelsById(data.relatedChannels, prev));
    }
    if (isCurrentActiveVideo && Array.isArray(data.liveChatMessages)) {
      setApiLiveChat(data.liveChatMessages);
    }
    if (Array.isArray(data.comments) && data.comments.length > 0) {
      setState((prev) => ({
        ...prev,
        comments: mergeById(data.comments, prev.comments),
      }));
    }
  };

  const prefetchVideoDetails = (videoId: string) => {
    if (!isRealYouTubeId(videoId) || videoDetailCacheRef.current.has(videoId)) return;
    fetchJson<any>(`/api/youtube/video/${encodeURIComponent(videoId)}`)
      .then((data) => {
        if (data) {
          videoDetailCacheRef.current.set(videoId, data);
        }
      })
      .catch(() => {});
  };

  // Fetch real YouTube feed from backend when activeCategory or retry changes
  useEffect(() => {
    if (activeCategory === 'Watched') {
      setIsFeedLoading(false);
      setFeedError(false);
      return;
    }
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    setIsFeedLoading(true);
    setFeedError(false);

    const loadFeed = async () => {
      try {
        let data = await fetchJson<{
          videos?: Video[];
          shorts?: ShortItem[];
          channels?: Channel[];
        }>(`/api/youtube/feed?category=${encodeURIComponent(activeCategory)}`).catch(() => null);

        if (cancelled) return;

        const hasServerVideos = Boolean(data && Array.isArray(data.videos) && data.videos.length > 0);
        if (!hasServerVideos) {
          const clientFallback = await fetchClientFeedFallback(activeCategory).catch(() => null);
          if (cancelled) return;
          if (clientFallback && clientFallback.videos.length > 0) {
            data = clientFallback;
          }
        }

        if (!data || !Array.isArray(data.videos) || data.videos.length === 0) {
          setFeedError(true);
          setIsFeedLoading(false);
          return;
        }

        setApiVideos((prev) => mergeById(data!.videos!, prev));
        for (const v of data.videos.slice(0, 3)) {
          if (v?.id) prefetchVideoDetails(v.id);
        }

        if (Array.isArray(data.shorts) && data.shorts.length > 0) {
          setApiShorts((prev) => mergeById(data!.shorts!, prev));
          if (!activeShortId && data.shorts[0]?.id) {
            setActiveShortId(data.shorts[0].id);
          }
        }
        if (Array.isArray(data.channels) && data.channels.length > 0) {
          setApiChannels((prev) => mergeChannelsById(data!.channels!, prev));
        }
        setIsFeedLoading(false);
      } catch {
        if (cancelled) return;
        setFeedError(true);
        setIsFeedLoading(false);
      }
    };

    void loadFeed();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [activeCategory, feedRetryNonce]);

  // Eagerly prefetch YouTube Shorts on initial mount & when opening Shorts view for 0ms Shorts startup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let data = await fetchJson<{ shorts?: ShortItem[]; channels?: Channel[] }>('/api/youtube/shorts').catch(
        () => null
      );
      if (cancelled) return;
      if (!data || !Array.isArray(data.shorts) || data.shorts.length === 0) {
        data = await fetchClientShortsFallback().catch(() => null);
      }
      if (cancelled || !data) return;
      if (Array.isArray(data.shorts) && data.shorts.length > 0) {
        setApiShorts((prev) => mergeById(data!.shorts!, prev));
        setActiveShortId((prev) => prev || data!.shorts![0].id);
      }
      if (Array.isArray(data.channels) && data.channels.length > 0) {
        setApiChannels((prev) => mergeChannelsById(data!.channels!, prev));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeView === 'shorts']);

  // Fetch real YouTube video details, chapters, related videos, live chat, and comments when watching a video
  useEffect(() => {
    if (activeView !== 'watch' || !isRealYouTubeId(activeVideoId)) return;
    let cancelled = false;
    const reqSeq = ++videoRequestSeqRef.current;
    const controller = new AbortController();
    const targetVideoId = activeVideoId;
    activeVideoIdRef.current = targetVideoId;
    setApiLiveChat([]);

    const cached = videoDetailCacheRef.current.get(targetVideoId);
    if (cached) {
      applyVideoDetailData(cached, targetVideoId);
      return () => {
        cancelled = true;
        controller.abort();
      };
    }

    (async () => {
      let data = await fetchJson<any>(
        `/api/youtube/video/${encodeURIComponent(targetVideoId)}`,
        controller.signal
      ).catch(() => null);
      if (cancelled || reqSeq !== videoRequestSeqRef.current) return;
      if (!data || !data.video) {
        data = await fetchClientVideoFallback(targetVideoId).catch(() => null);
      }
      if (cancelled || reqSeq !== videoRequestSeqRef.current || !data) return;
      videoDetailCacheRef.current.set(targetVideoId, data);
      applyVideoDetailData(data, targetVideoId);
    })();

    const watchVid = allVideos.find((v) => v.id === targetVideoId);
    if (watchVid?.channelId && watchVid.channelId.startsWith('UC')) {
      ensureCreatorDataLoadedInBackground(watchVid.channelId, watchVid.channelName);
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeView, activeVideoId]);

  // Live YouTube autocomplete suggestions (debounced)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setLiveSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      (async () => {
        const data = await fetchJson<{ suggestions?: string[] }>(
          `/api/youtube/suggestions?q=${encodeURIComponent(q)}`
        ).catch(() => null);
        if (data && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setLiveSuggestions(data.suggestions);
          return;
        }
        const fallbackSuggestions = await fetchClientSuggestionsFallback(q).catch(() => []);
        if (fallbackSuggestions.length > 0) {
          setLiveSuggestions(fallbackSuggestions);
        }
      })();
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const allChannels = useMemo(() => {
    const cachedSubChannels = Object.values(state.subscribedChannelsMap || {});
    const cachedJoinedChannels = Object.values(state.joinedChannelsMap || {});
    // Fresh live apiChannels come last so they always upgrade stale cached avatars, banners, and subscriber counts
    return deduplicateChannelsList([
      LOCAL_UPLOAD_CHANNEL,
      ...cachedSubChannels,
      ...cachedJoinedChannels,
      ...apiChannels,
    ]);
  }, [apiChannels, state.subscribedChannelsMap, state.joinedChannelsMap]);

  const allVideos = useMemo(
    () => mergeById(state.userVideos, apiVideos),
    [state.userVideos, apiVideos]
  );

  const allShorts = apiShorts;

  const visibleVideos = useMemo(
    () => allVideos.filter((v) => !hiddenVideoIds.includes(v.id)),
    [allVideos, hiddenVideoIds]
  );

  const channelNameLookup = (id: string) => allChannels.find((c) => c.id === id)?.name || '';

  const homeFilteredVideos = useMemo(() => {
    return filterVideos(visibleVideos, {
      category: activeCategory,
      watchedIds: state.history.map((h) => h.videoId),
      channelNameLookup,
    });
  }, [visibleVideos, activeCategory, state.history, allChannels]);

  const searchResults = useMemo(() => {
    if (isSearching) return [];
    if (apiSearchResults !== null) {
      return apiSearchResults;
    }
    return filterVideos(visibleVideos, {
      query: submittedSearch,
      channelNameLookup,
    });
  }, [isSearching, visibleVideos, submittedSearch, apiSearchResults, allChannels]);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const titles = visibleVideos
      .filter((v) => v.title.toLowerCase().includes(q) || v.tags.some((t) => t.toLowerCase().includes(q)))
      .map((v) => v.title);
    const chNames = allChannels.filter((c) => c.name.toLowerCase().includes(q)).map((c) => c.name);
    return Array.from(new Set([...liveSuggestions, ...titles, ...chNames]));
  }, [searchQuery, visibleVideos, allChannels, liveSuggestions]);

  const subscribedChannels = useMemo(() => {
    const raw = deduplicateChannelsList([
      ...Object.values(state.subscribedChannelsMap || {}),
      ...allChannels.filter((c) => state.subscribedIds.includes(c.id)),
    ]).filter((c) => state.subscribedIds.includes(c.id));
    return sortSubscribedCreatorsByLatestUpload(
      raw,
      visibleVideos,
      state.viewedVideoIds,
      state.acknowledgedChannelAt
    );
  }, [allChannels, state.subscribedIds, state.subscribedChannelsMap, visibleVideos, state.viewedVideoIds, state.acknowledgedChannelAt]);

  const joinedChannels = useMemo(() => {
    return deduplicateChannelsList([
      ...Object.values(state.joinedChannelsMap || {}),
      ...allChannels.filter((c) => state.joinedChannelIds.includes(c.id)),
    ]).filter((c) => state.joinedChannelIds.includes(c.id));
  }, [allChannels, state.joinedChannelIds, state.joinedChannelsMap]);

  const unseenChannelIds = useMemo(() => {
    return subscribedChannels
      .filter((ch) =>
        hasChannelUnseenNewUploads(
          ch,
          visibleVideos,
          state.viewedVideoIds,
          state.acknowledgedChannelAt
        )
      )
      .map((ch) => ch.id);
  }, [subscribedChannels, visibleVideos, state.viewedVideoIds, state.acknowledgedChannelAt]);

  const pushCurrentToHistory = () => {
    setViewHistory((prev) => {
      const snap = {
        view: activeView,
        videoId: activeVideoId,
        channelId: activeView === 'membership_creator' ? activeMembershipCreatorId : activeChannelId,
        searchQuery: submittedSearch,
      };
      const last = prev[prev.length - 1];
      if (
        last &&
        last.view === snap.view &&
        last.videoId === snap.videoId &&
        last.channelId === snap.channelId &&
        last.searchQuery === snap.searchQuery
      ) {
        return prev;
      }
      return [...prev.slice(-29), snap];
    });
  };

  const handleGoBack = () => {
    const prevEntry = viewHistory[viewHistory.length - 1];
    if (!prevEntry) {
      setSearchQuery('');
      setActiveView('home');
      setMobileDrawerOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    setViewHistory((prev) => prev.slice(0, -1));
    if (prevEntry.view === 'watch' && prevEntry.videoId) {
      setActiveVideoId(prevEntry.videoId);
    }
    if (prevEntry.channelId) {
      if (prevEntry.view === 'membership_creator') {
        setActiveMembershipCreatorId(prevEntry.channelId);
      } else {
        setActiveChannelId(prevEntry.channelId);
      }
    }
    if (typeof prevEntry.searchQuery === 'string') {
      setSubmittedSearch(prevEntry.searchQuery);
      setSearchQuery(prevEntry.view === 'home' ? '' : prevEntry.searchQuery);
    } else if (prevEntry.view === 'home') {
      setSearchQuery('');
    }
    setActiveView(prevEntry.view);
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const navigateTo = (view: NavView) => {
    if (view !== activeView) {
      pushCurrentToHistory();
    }
    if (view === 'home') {
      setSearchQuery('');
    }
    if (view === 'shorts') {
      setIsVideoOpen(false);
    }
    setActiveView(view);
    if (view === 'channel' && !activeChannelId) {
      setActiveChannelId(allChannels[0]?.id || LOCAL_UPLOAD_CHANNEL.id);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleToggleSidebar = () => {
    if (activeView === 'watch' || window.innerWidth < 1024) {
      setMobileDrawerOpen((o) => !o);
    } else {
      setSidebarExpanded((e) => !e);
    }
  };

  const syncAccountStateToBackend = (nextState: PersistedState) => {
    fetch('/api/youtube/user-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: LOCAL_PROFILE_KEY,
        state: {
          accountId: LOCAL_PROFILE_KEY,
          subscribedIds: nextState.subscribedIds,
          subscribedChannelsMap: nextState.subscribedChannelsMap,
          notificationPrefs: nextState.notificationPrefs,
          joinedChannelIds: nextState.joinedChannelIds,
          joinedChannelsMap: nextState.joinedChannelsMap,
          joinedTierMap: nextState.joinedTierMap,
          viewedVideoIds: nextState.viewedVideoIds,
          acknowledgedChannelAt: nextState.acknowledgedChannelAt,
          updatedAt: Date.now(),
        },
      }),
    }).catch(() => {});
  };

  const handleOpenVideo = (videoId: string) => {
    if (activeView !== 'watch' || activeVideoId !== videoId) {
      pushCurrentToHistory();
    }
    setActiveVideoId(videoId);
    setIsVideoOpen(true);
    setActiveView('watch');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    setState((prev) => {
      const nextViewed = Array.from(new Set([videoId, ...(prev.viewedVideoIds || [])])).slice(0, 500);
      const nextHistory = state.historyPaused
        ? prev.history
        : [
            { videoId, watchedAt: Date.now(), progressPercent: 10 },
            ...prev.history.filter((h) => h.videoId !== videoId),
          ];
      const nextState: PersistedState = {
        ...prev,
        viewedVideoIds: nextViewed,
        history: nextHistory,
      };
      syncAccountStateToBackend(nextState);
      return nextState;
    });
  };

  const handleExpandMiniplayer = () => {
    if (!isVideoOpen || !activeVideoId) return;
    if (activeView !== 'watch') {
      pushCurrentToHistory();
    }
    setActiveView('watch');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenChannel = (channelId: string) => {
    if (!channelId) return;
    if (activeView !== 'channel' || activeChannelId !== channelId) {
      pushCurrentToHistory();
    }
    const existingChannel = allChannels.find((c) => c.id === channelId);
    const videoWithChannel = allVideos.find((v) => v.channelId === channelId && v.channelName);
    const shortWithChannel = allShorts.find((s) => s.channelId === channelId && s.channelName);
    const nameHint =
      existingChannel?.name || videoWithChannel?.channelName || shortWithChannel?.channelName || '';

    setActiveChannelId(channelId);
    setChannelVideoSort('Latest');
    setChannelShortSort('Latest');
    setIsLoadingChannelVideosSort(false);
    setIsLoadingChannelShortsSort(false);
    setActiveView('channel');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    if (channelId !== 'ch_local') {
      const reqSeq = ++channelRequestSeqRef.current;
      setIsChannelLoading(true);
      const querySuffix = nameHint ? `?name=${encodeURIComponent(nameHint)}` : '';
      (async () => {
        try {
          let data = await fetchJson<{
            channel?: Channel;
            videos?: Video[];
            shorts?: ShortItem[];
            liveVideos?: Video[];
            memberVideos?: Video[];
            playlists?: ChannelPlaylist[];
            hasMoreVideos?: boolean;
            nextPage?: number | null;
            hasMoreShorts?: boolean;
            nextShortsPage?: number | null;
          }>(`/api/youtube/channel/${encodeURIComponent(channelId)}${querySuffix}`).catch(() => null);

          if (reqSeq !== channelRequestSeqRef.current) return;

          if (!data || !data.channel) {
            data = await fetchClientChannelFallback(channelId, nameHint).catch(() => null);
          }

          if (reqSeq !== channelRequestSeqRef.current || !data) return;

          const canonicalId = data.channel?.id || channelId;
          if (canonicalId !== channelId) {
            setActiveChannelId((curr) => (curr === channelId ? canonicalId : curr));
          }

          if (data.channel) {
            const freshChannel = data.channel;
            const incomingChannels =
              canonicalId !== channelId
                ? [freshChannel, { ...freshChannel, id: channelId }]
                : [freshChannel];
            setApiChannels((prev) => mergeChannelsById(incomingChannels, prev));
            setState((prev) => {
              const hasSub = Boolean(
                prev.subscribedChannelsMap[canonicalId] ||
                  prev.subscribedChannelsMap[channelId] ||
                  prev.subscribedIds.includes(canonicalId) ||
                  prev.subscribedIds.includes(channelId)
              );
              const hasJoin = Boolean(
                prev.joinedChannelsMap[canonicalId] ||
                  prev.joinedChannelsMap[channelId] ||
                  prev.joinedChannelIds.includes(canonicalId) ||
                  prev.joinedChannelIds.includes(channelId)
              );
              if (!hasSub && !hasJoin) return prev;
              const nextSubMap = { ...prev.subscribedChannelsMap };
              const nextJoinMap = { ...prev.joinedChannelsMap };
              if (hasSub) {
                nextSubMap[canonicalId] = nextSubMap[canonicalId]
                  ? mergeChannelRecord(nextSubMap[canonicalId], freshChannel)
                  : freshChannel;
                if (nextSubMap[channelId] && channelId !== canonicalId) {
                  nextSubMap[channelId] = mergeChannelRecord(nextSubMap[channelId], {
                    ...freshChannel,
                    id: channelId,
                  });
                }
              }
              if (hasJoin) {
                nextJoinMap[canonicalId] = nextJoinMap[canonicalId]
                  ? mergeChannelRecord(nextJoinMap[canonicalId], { ...freshChannel, hasMembership: true })
                  : { ...freshChannel, hasMembership: true };
                if (nextJoinMap[channelId] && channelId !== canonicalId) {
                  nextJoinMap[channelId] = mergeChannelRecord(nextJoinMap[channelId], {
                    ...freshChannel,
                    id: channelId,
                    hasMembership: true,
                  });
                }
              }
              return {
                ...prev,
                subscribedChannelsMap: nextSubMap,
                joinedChannelsMap: nextJoinMap,
              };
            });
          }
          if (Array.isArray(data.videos)) {
            setApiVideos((prev) => mergeById(data!.videos!, prev));
            setChannelVideosMap((prev) => ({
              ...prev,
              [canonicalId]: data!.videos!,
              [channelId]: data!.videos!,
            }));
          }
          if (Array.isArray(data.shorts)) {
            setApiShorts((prev) => mergeById(data!.shorts!, prev));
            setChannelShortsMap((prev) => ({
              ...prev,
              [canonicalId]: data!.shorts!,
              [channelId]: data!.shorts!,
            }));
          }
          if (Array.isArray(data.liveVideos)) {
            setApiVideos((prev) => mergeById(data!.liveVideos!, prev));
            setChannelLiveMap((prev) => ({
              ...prev,
              [canonicalId]: data!.liveVideos!,
              [channelId]: data!.liveVideos!,
            }));
          }
          if (Array.isArray(data.memberVideos)) {
            setApiVideos((prev) => mergeById(data!.memberVideos!, prev));
            setChannelMemberVideosMap((prev) => ({
              ...prev,
              [canonicalId]: data!.memberVideos!,
              [channelId]: data!.memberVideos!,
            }));
          }
          if (Array.isArray(data.playlists)) {
            setChannelPlaylistsMap((prev) => ({
              ...prev,
              [canonicalId]: data!.playlists!,
              [channelId]: data!.playlists!,
            }));
          }
          setChannelHasMoreMap((prev) => ({
            ...prev,
            [`${canonicalId}:Latest`]: Boolean(data!.hasMoreVideos),
            [`${channelId}:Latest`]: Boolean(data!.hasMoreVideos),
          }));
          setChannelNextPageMap((prev) => ({
            ...prev,
            [`${canonicalId}:Latest`]: data!.nextPage ?? (data!.hasMoreVideos ? 2 : null),
            [`${channelId}:Latest`]: data!.nextPage ?? (data!.hasMoreVideos ? 2 : null),
          }));
          setChannelHasMoreShortsMap((prev) => ({
            ...prev,
            [`${canonicalId}:Latest`]: Boolean(data!.hasMoreShorts),
            [`${channelId}:Latest`]: Boolean(data!.hasMoreShorts),
          }));
          setChannelNextShortsPageMap((prev) => ({
            ...prev,
            [`${canonicalId}:Latest`]: data!.nextShortsPage ?? (data!.hasMoreShorts ? 2 : null),
            [`${channelId}:Latest`]: data!.nextShortsPage ?? (data!.hasMoreShorts ? 2 : null),
          }));
        } finally {
          if (reqSeq === channelRequestSeqRef.current) {
            setIsChannelLoading(false);
          }
        }
      })();
    }
  };

  const handleChangeChannelVideoSort = (sort: 'Latest' | 'Popular' | 'Oldest') => {
    setChannelVideoSort(sort);
    const channelId = activeChannelId;
    if (sort === 'Latest' || !channelId || channelId === 'ch_local') {
      setIsLoadingChannelVideosSort(false);
      return;
    }
    const sortKey = `${channelId}:${sort}`;
    if (Array.isArray(channelSortedVideosMap[sortKey]) && channelSortedVideosMap[sortKey].length > 0) {
      setIsLoadingChannelVideosSort(false);
      return;
    }

    const reqSeq = ++channelVideoSortSeqRef.current;
    setIsLoadingChannelVideosSort(true);
    (async () => {
      try {
        const data = await fetchJson<{
          videos?: Video[];
          hasMoreVideos?: boolean;
          nextPage?: number | null;
        }>(
          `/api/youtube/channel/${encodeURIComponent(channelId)}/videos?sort=${encodeURIComponent(sort)}&page=1`
        ).catch(() => null);
        if (reqSeq !== channelVideoSortSeqRef.current) return;
        const fetched = Array.isArray(data?.videos) ? data!.videos! : [];
        if (fetched.length > 0) {
          setApiVideos((prev) => mergeById(fetched, prev));
        }
        setChannelSortedVideosMap((prev) => ({
          ...prev,
          [sortKey]: fetched,
        }));
        setChannelHasMoreMap((prev) => ({
          ...prev,
          [sortKey]: Boolean(data?.hasMoreVideos),
        }));
        setChannelNextPageMap((prev) => ({
          ...prev,
          [sortKey]: data?.nextPage ?? (data?.hasMoreVideos ? 2 : null),
        }));
      } finally {
        if (reqSeq === channelVideoSortSeqRef.current) {
          setIsLoadingChannelVideosSort(false);
        }
      }
    })();
  };

  const handleChangeChannelShortSort = (sort: 'Latest' | 'Popular' | 'Oldest') => {
    setChannelShortSort(sort);
    const channelId = activeChannelId;
    if (sort === 'Latest' || !channelId || channelId === 'ch_local') {
      setIsLoadingChannelShortsSort(false);
      return;
    }
    const sortKey = `${channelId}:${sort}`;
    if (Array.isArray(channelSortedShortsMap[sortKey]) && channelSortedShortsMap[sortKey].length > 0) {
      setIsLoadingChannelShortsSort(false);
      return;
    }

    const reqSeq = ++channelShortSortSeqRef.current;
    setIsLoadingChannelShortsSort(true);
    (async () => {
      try {
        const data = await fetchJson<{
          shorts?: ShortItem[];
          hasMoreShorts?: boolean;
          nextShortsPage?: number | null;
        }>(
          `/api/youtube/channel/${encodeURIComponent(channelId)}/shorts?sort=${encodeURIComponent(sort)}&page=1`
        ).catch(() => null);
        if (reqSeq !== channelShortSortSeqRef.current) return;
        const fetched = Array.isArray(data?.shorts) ? data!.shorts! : [];
        if (fetched.length > 0) {
          setApiShorts((prev) => mergeById(fetched, prev));
        }
        setChannelSortedShortsMap((prev) => ({
          ...prev,
          [sortKey]: fetched,
        }));
        setChannelHasMoreShortsMap((prev) => ({
          ...prev,
          [sortKey]: Boolean(data?.hasMoreShorts),
        }));
        setChannelNextShortsPageMap((prev) => ({
          ...prev,
          [sortKey]: data?.nextShortsPage ?? (data?.hasMoreShorts ? 2 : null),
        }));
      } finally {
        if (reqSeq === channelShortSortSeqRef.current) {
          setIsLoadingChannelShortsSort(false);
        }
      }
    })();
  };

  const handleLoadMoreChannelVideos = () => {
    const channelId = activeChannelId;
    const sort = channelVideoSort;
    if (!channelId || channelId === 'ch_local' || isLoadingMoreChannelVideos || isLoadingChannelVideosSort) return;
    const sortKey = `${channelId}:${sort}`;
    const hasMore = channelHasMoreMap[sortKey];
    const nextPage = channelNextPageMap[sortKey] || 2;
    if (!hasMore) return;

    setIsLoadingMoreChannelVideos(true);
    (async () => {
      try {
        const data = await fetchJson<{
          videos?: Video[];
          hasMoreVideos?: boolean;
          nextPage?: number | null;
        }>(
          `/api/youtube/channel/${encodeURIComponent(channelId)}/videos?page=${nextPage}&sort=${encodeURIComponent(sort)}`
        ).catch(() => null);
        if (!data || !Array.isArray(data.videos)) {
          setChannelHasMoreMap((prev) => ({ ...prev, [sortKey]: false }));
          return;
        }
        setApiVideos((prev) => mergeById(data.videos!, prev));
        if (sort === 'Latest') {
          setChannelVideosMap((prev) => {
            const existing = prev[channelId] || [];
            const seen = new Set(existing.map((v) => v.id));
            const dedupedNew = data.videos!.filter((v) => {
              if (seen.has(v.id)) return false;
              seen.add(v.id);
              return true;
            });
            return {
              ...prev,
              [channelId]: [...existing, ...dedupedNew],
            };
          });
        } else {
          setChannelSortedVideosMap((prev) => {
            const existing = prev[sortKey] || [];
            const seen = new Set(existing.map((v) => v.id));
            const dedupedNew = data.videos!.filter((v) => {
              if (seen.has(v.id)) return false;
              seen.add(v.id);
              return true;
            });
            return {
              ...prev,
              [sortKey]: [...existing, ...dedupedNew],
            };
          });
        }
        setChannelHasMoreMap((prev) => ({
          ...prev,
          [sortKey]: Boolean(data.hasMoreVideos),
        }));
        setChannelNextPageMap((prev) => ({
          ...prev,
          [sortKey]: data.nextPage ?? null,
        }));
      } finally {
        setIsLoadingMoreChannelVideos(false);
      }
    })();
  };

  const handleLoadMoreChannelShorts = () => {
    const channelId = activeChannelId;
    const sort = channelShortSort;
    if (!channelId || channelId === 'ch_local' || isLoadingMoreChannelShorts || isLoadingChannelShortsSort) return;
    const sortKey = `${channelId}:${sort}`;
    const hasMore = channelHasMoreShortsMap[sortKey];
    const nextPage = channelNextShortsPageMap[sortKey] || 2;
    if (!hasMore) return;

    setIsLoadingMoreChannelShorts(true);
    (async () => {
      try {
        const data = await fetchJson<{
          shorts?: ShortItem[];
          hasMoreShorts?: boolean;
          nextShortsPage?: number | null;
        }>(
          `/api/youtube/channel/${encodeURIComponent(channelId)}/shorts?page=${nextPage}&sort=${encodeURIComponent(sort)}`
        ).catch(() => null);
        if (!data || !Array.isArray(data.shorts)) {
          setChannelHasMoreShortsMap((prev) => ({ ...prev, [sortKey]: false }));
          return;
        }
        setApiShorts((prev) => mergeById(data.shorts!, prev));
        if (sort === 'Latest') {
          setChannelShortsMap((prev) => {
            const existing = prev[channelId] || [];
            const seen = new Set(existing.map((s) => s.id));
            const dedupedNew = data.shorts!.filter((s) => {
              if (seen.has(s.id)) return false;
              seen.add(s.id);
              return true;
            });
            return {
              ...prev,
              [channelId]: [...existing, ...dedupedNew],
            };
          });
        } else {
          setChannelSortedShortsMap((prev) => {
            const existing = prev[sortKey] || [];
            const seen = new Set(existing.map((s) => s.id));
            const dedupedNew = data.shorts!.filter((s) => {
              if (seen.has(s.id)) return false;
              seen.add(s.id);
              return true;
            });
            return {
              ...prev,
              [sortKey]: [...existing, ...dedupedNew],
            };
          });
        }
        setChannelHasMoreShortsMap((prev) => ({
          ...prev,
          [sortKey]: Boolean(data.hasMoreShorts),
        }));
        setChannelNextShortsPageMap((prev) => ({
          ...prev,
          [sortKey]: data.nextShortsPage ?? null,
        }));
      } finally {
        setIsLoadingMoreChannelShorts(false);
      }
    })();
  };

  const handleOpenShort = (shortId: string) => {
    if (activeView !== 'shorts' || activeShortId !== shortId) {
      pushCurrentToHistory();
    }
    setIsVideoOpen(false);
    setActiveShortId(shortId);
    setActiveView('shorts');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSubmitSearch = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      navigateTo('home');
      return;
    }
    if (activeView !== 'search' || submittedSearch !== trimmed) {
      pushCurrentToHistory();
    }
    const reqSeq = ++searchRequestSeqRef.current;
    setIsSearching(true);
    setApiSearchResults(null);
    setApiSearchChannels([]);
    setSubmittedSearch(trimmed);
    setActiveView('search');
    setState((prev) => ({
      ...prev,
      recentSearches: [trimmed, ...prev.recentSearches.filter((r) => r.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8),
    }));

    (async () => {
      try {
        let data = await fetchJson<{
          videos?: Video[];
          channels?: Channel[];
          matchedChannels?: Channel[];
        }>(`/api/youtube/search?q=${encodeURIComponent(trimmed)}`).catch(() => null);
        if (reqSeq !== searchRequestSeqRef.current) return;
        if (
          !data ||
          ((!Array.isArray(data.videos) || data.videos.length === 0) &&
            (!Array.isArray(data.matchedChannels) || data.matchedChannels.length === 0))
        ) {
          data = await fetchClientSearchFallback(trimmed).catch(() => null);
        }
        if (reqSeq !== searchRequestSeqRef.current) return;
        if (data) {
          if (Array.isArray(data.videos)) {
            setApiSearchResults(data.videos);
            setApiVideos((prev) => mergeById(data!.videos!, prev));
          }
          if (Array.isArray(data.channels)) {
            setApiChannels((prev) => mergeChannelsById(data!.channels!, prev));
          }
          if (Array.isArray(data.matchedChannels)) {
            setApiSearchChannels(data.matchedChannels);
            setApiChannels((prev) => mergeChannelsById(data!.matchedChannels!, prev));
          }
        }
      } finally {
        if (reqSeq === searchRequestSeqRef.current) {
          setIsSearching(false);
        }
      }
    })();
  };

  const resolveChannelMetadata = (channelId: string): Channel => {
    const existing =
      allChannels.find((c) => c.id === channelId) ||
      state.subscribedChannelsMap[channelId] ||
      state.joinedChannelsMap[channelId];
    if (existing) return existing;

    const vMatch = allVideos.find((v) => v.channelId === channelId);
    const sMatch = allShorts.find((s) => s.channelId === channelId);
    const name = vMatch?.channelName || sMatch?.channelName || 'YouTube Creator';
    return {
      id: channelId,
      name,
      handle: sMatch?.channelHandle || `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'creator'}`,
      verified: Boolean(vMatch?.channelVerified || sMatch?.channelVerified),
      subscribers: 0,
      avatarUrl: vMatch?.channelAvatar || sMatch?.channelAvatar,
      avatarBg: '#18181b',
      avatarText: name.slice(0, 2).toUpperCase(),
      avatarAccent: '#ef4444',
      bannerGradient: 'from-zinc-900 to-neutral-900',
      description: '',
      joinedDate: '',
      totalViews: '',
    };
  };

  const ensureCreatorDataLoadedInBackground = (channelId: string, nameHint?: string) => {
    if (!channelId || channelId === 'ch_local' || prefetchedSubChannelIdsRef.current.has(channelId)) {
      return;
    }
    prefetchedSubChannelIdsRef.current.add(channelId);
    const querySuffix = nameHint ? `?name=${encodeURIComponent(nameHint)}` : '';
    (async () => {
      const data = await fetchJson<{
        channel?: Channel;
        videos?: Video[];
        memberVideos?: Video[];
      }>(`/api/youtube/channel/${encodeURIComponent(channelId)}${querySuffix}`).catch(() => null);
      if (!data) return;
      if (data.channel) {
        setApiChannels((prev) => mergeChannelsById([data.channel!], prev));
        setState((prev) => {
          const nextSubMap = { ...prev.subscribedChannelsMap };
          const nextJoinMap = { ...prev.joinedChannelsMap };
          if (prev.subscribedIds.includes(channelId) || nextSubMap[channelId]) {
            nextSubMap[channelId] = nextSubMap[channelId]
              ? mergeChannelRecord(nextSubMap[channelId], { ...data.channel!, id: channelId })
              : { ...data.channel!, id: channelId };
          }
          if (prev.joinedChannelIds.includes(channelId) || nextJoinMap[channelId]) {
            nextJoinMap[channelId] = nextJoinMap[channelId]
              ? mergeChannelRecord(nextJoinMap[channelId], {
                  ...data.channel!,
                  id: channelId,
                  hasMembership: true,
                })
              : { ...data.channel!, id: channelId, hasMembership: true };
          }
          return {
            ...prev,
            subscribedChannelsMap: nextSubMap,
            joinedChannelsMap: nextJoinMap,
          };
        });
      }
      if (Array.isArray(data.videos) && data.videos.length > 0) {
        setApiVideos((prev) => mergeById(data.videos!, prev));
        setChannelVideosMap((prev) => ({
          ...prev,
          [channelId]: data.videos!,
        }));
      }
      if (Array.isArray(data.memberVideos) && data.memberVideos.length > 0) {
        setApiVideos((prev) => mergeById(data.memberVideos!, prev));
        setChannelMemberVideosMap((prev) => ({
          ...prev,
          [channelId]: data.memberVideos!,
        }));
      }
    })();
  };

  // Eagerly load latest videos for subscribed/joined creators on startup so blue dots and feed are populated
  useEffect(() => {
    const ids = Array.from(new Set([...state.subscribedIds, ...state.joinedChannelIds]));
    for (const chId of ids.slice(0, 6)) {
      const ch = state.subscribedChannelsMap[chId] || state.joinedChannelsMap[chId] || allChannels.find((c) => c.id === chId);
      ensureCreatorDataLoadedInBackground(chId, ch?.name);
    }
  }, [state.subscribedIds.length, state.joinedChannelIds.length]);

  // Simulated App-Level Subscribe (Never calls YouTube Data API v3 or OAuth, Never modifies real subscriber count)
  const handleToggleSubscribe = (channelId: string) => {
    if (!channelId) return;
    const ch = resolveChannelMetadata(channelId);
    const isAlreadySubscribed = state.subscribedIds.includes(channelId);
    const nextAction = isAlreadySubscribed ? 'unsubscribe' : 'subscribe';

    setState((prev) => {
      const exists = prev.subscribedIds.includes(channelId);
      const nextSubscribedIds = exists
        ? prev.subscribedIds.filter((id) => id !== channelId)
        : Array.from(new Set([channelId, ...prev.subscribedIds]));
      const nextSubscribedChannelsMap = { ...prev.subscribedChannelsMap };
      const nextNotificationPrefs = { ...prev.notificationPrefs };

      if (!exists) {
        // Keep real subscriber count untouched!
        nextSubscribedChannelsMap[channelId] = ch;
        if (!nextNotificationPrefs[channelId]) {
          nextNotificationPrefs[channelId] = 'personalized';
        }
      }

      const nextState: PersistedState = {
        ...prev,
        subscribedIds: nextSubscribedIds,
        subscribedChannelsMap: nextSubscribedChannelsMap,
        notificationPrefs: nextNotificationPrefs,
      };
      return nextState;
    });

    fetch('/api/youtube/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: LOCAL_PROFILE_KEY,
        channelId,
        action: nextAction,
        channel: ch,
      }),
    }).catch(() => {});

    if (!isAlreadySubscribed) {
      ensureCreatorDataLoadedInBackground(channelId, ch.name);
      showToast(`Subscription added (${ch.name})`);
    } else {
      showToast(`Subscription removed (${ch.name})`);
    }
  };

  const handleChangeNotificationPref = (
    channelId: string,
    pref: SubscriptionNotificationPref
  ) => {
    const ch = resolveChannelMetadata(channelId);
    setState((prev) => {
      const nextState: PersistedState = {
        ...prev,
        notificationPrefs: {
          ...prev.notificationPrefs,
          [channelId]: pref,
        },
      };
      return nextState;
    });

    fetch('/api/youtube/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: LOCAL_PROFILE_KEY,
        channelId,
        action: 'notification',
        notificationPref: pref,
        channel: ch,
      }),
    }).catch(() => {});

    const label = pref === 'all' ? 'All notifications' : pref === 'none' ? 'Notifications turned off' : 'Personalized notifications';
    showToast(`${label} for ${ch.name}`);
  };

  // Simulated App-Level Membership Join (100% Independent from Subscribe!)
  const handleJoinChannel = (channelId: string, tierName: string = 'Member') => {
    if (!channelId) return;
    const ch = resolveChannelMetadata(channelId);

    setState((prev) => {
      const nextJoinedIds = Array.from(new Set([channelId, ...prev.joinedChannelIds]));
      const nextJoinedMap = {
        ...prev.joinedChannelsMap,
        [channelId]: { ...ch, hasMembership: true },
      };
      const nextTierMap = {
        ...prev.joinedTierMap,
        [channelId]: tierName,
      };
      return {
        ...prev,
        joinedChannelIds: nextJoinedIds,
        joinedChannelsMap: nextJoinedMap,
        joinedTierMap: nextTierMap,
      };
    });

    fetch('/api/youtube/membership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: LOCAL_PROFILE_KEY,
        channelId,
        action: 'join',
        tier: tierName,
        channel: { ...ch, hasMembership: true },
      }),
    }).catch(() => {});

    ensureCreatorDataLoadedInBackground(channelId, ch.name);
    showToast(`Joined ${ch.name} (${tierName})`);
  };

  // Leave Membership without affecting normal Subscription status
  const handleLeaveChannel = (channelId: string) => {
    if (!channelId) return;
    const ch = resolveChannelMetadata(channelId);

    setState((prev) => {
      const nextJoinedIds = prev.joinedChannelIds.filter((id) => id !== channelId);
      const nextTierMap = { ...prev.joinedTierMap };
      delete nextTierMap[channelId];
      return {
        ...prev,
        joinedChannelIds: nextJoinedIds,
        joinedTierMap: nextTierMap,
      };
    });

    fetch('/api/youtube/membership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: LOCAL_PROFILE_KEY,
        channelId,
        action: 'leave',
      }),
    }).catch(() => {});

    showToast(`Left ${ch.name} membership`);
  };

  const handleOpenMembershipCreator = (channelId: string) => {
    if (!channelId) return;
    if (activeView !== 'membership_creator' || activeMembershipCreatorId !== channelId) {
      pushCurrentToHistory();
    }
    const ch = resolveChannelMetadata(channelId);
    setActiveMembershipCreatorId(channelId);
    setActiveView('membership_creator');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    ensureCreatorDataLoadedInBackground(channelId, ch.name);
  };

  const handleAcknowledgeChannelUploads = (channelId: string) => {
    if (!channelId) return;
    setState((prev) => {
      const nextState: PersistedState = {
        ...prev,
        acknowledgedChannelAt: {
          ...prev.acknowledgedChannelAt,
          [channelId]: Date.now(),
        },
      };
      syncAccountStateToBackend(nextState);
      return nextState;
    });
  };

  const handleAcknowledgeAllUploads = () => {
    const now = Date.now();
    setState((prev) => {
      const nextAck: Record<string, number> = { ...prev.acknowledgedChannelAt };
      for (const id of prev.subscribedIds) {
        nextAck[id] = now;
      }
      const nextState: PersistedState = {
        ...prev,
        acknowledgedChannelAt: nextAck,
      };
      syncAccountStateToBackend(nextState);
      return nextState;
    });
    showToast('Marked all new uploads as seen');
  };

  const handleReactVideo = (videoId: string, target: 'like' | 'dislike') => {
    setState((prev) => {
      const current = prev.reactions[videoId] || null;
      const next: ReactionType = current === target ? null : target;
      const likedSet = new Set(prev.likedVideoIds);
      if (next === 'like') likedSet.add(videoId);
      else likedSet.delete(videoId);

      return {
        ...prev,
        reactions: { ...prev.reactions, [videoId]: next },
        likedVideoIds: Array.from(likedSet),
      };
    });
  };

  const handleToggleWatchLater = (videoId: string) => {
    setState((prev) => {
      const exists = prev.watchLaterIds.includes(videoId);
      showToast(exists ? 'Removed from Watch later' : 'Saved to Watch later');
      return {
        ...prev,
        watchLaterIds: exists
          ? prev.watchLaterIds.filter((id) => id !== videoId)
          : [videoId, ...prev.watchLaterIds],
      };
    });
  };

  const handleAddToQueue = (videoId: string) => {
    setQueueIds((prev) => {
      if (prev.includes(videoId)) {
        showToast('Already in queue');
        return prev;
      }
      showToast('Added to queue');
      return [...prev, videoId];
    });
    if (activeView !== 'watch' && !isVideoOpen) {
      setActiveVideoId(videoId);
      setIsVideoOpen(true);
    }
  };

  const handleNotInterested = (videoId: string) => {
    setHiddenVideoIds((prev) => [...prev, videoId]);
    showToast('Video removed from feed');
  };

  const handleAddComment = (videoId: string, text: string) => {
    const newComment: CommentItem = {
      id: `cmt_${Date.now()}`,
      videoId,
      authorName: 'You',
      authorHandle: '@viewer',
      authorColor: '#52525b',
      text,
      timeAgo: 'Just now',
      timestamp: Date.now(),
      likes: 0,
      replies: [],
    };
    setState((prev) => ({
      ...prev,
      comments: [newComment, ...prev.comments],
    }));
  };

  const handleAddReply = (commentId: string, text: string) => {
    setState((prev) => ({
      ...prev,
      comments: prev.comments.map((c) =>
        c.id === commentId
          ? {
              ...c,
              replies: [
                ...c.replies,
                {
                  id: `rep_${Date.now()}`,
                  authorName: 'You',
                  authorHandle: '@viewer',
                  authorColor: '#52525b',
                  text,
                  timeAgo: 'Just now',
                  likes: 0,
                },
              ],
            }
          : c
      ),
    }));
  };

  const handlePublishVideo = (
    data: Omit<Video, 'id' | 'views' | 'uploadedAt' | 'uploadedTimestamp' | 'likes' | 'chapters' | 'captions'>
  ) => {
    const created: Video = {
      ...data,
      id: `vid_user_${Date.now()}`,
      views: 1,
      uploadedAt: 'Just now',
      uploadedTimestamp: Date.now(),
      likes: 0,
      chapters: [{ time: '00:00', title: 'Introduction' }],
      captions: [data.title],
    };
    setState((prev) => ({
      ...prev,
      userVideos: [created, ...prev.userVideos],
    }));
    showToast('Video published');
    handleOpenVideo(created.id);
  };

  const handleCreatePlaylist = (title: string, initialVideoId?: string) => {
    const created: Playlist = {
      id: `pl_${Date.now()}`,
      title,
      description: '',
      videoIds: initialVideoId ? [initialVideoId] : [],
      visibility: 'Private',
      updatedAt: 'Updated just now',
    };
    setState((prev) => ({
      ...prev,
      playlists: [created, ...prev.playlists],
    }));
    showToast(`Saved to ${title}`);
  };

  const handleTogglePlaylistVideo = (playlistId: string, videoId: string) => {
    setState((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = pl.videoIds.includes(videoId);
        showToast(exists ? `Removed from ${pl.title}` : `Saved to ${pl.title}`);
        return {
          ...pl,
          videoIds: exists ? pl.videoIds.filter((id) => id !== videoId) : [videoId, ...pl.videoIds],
          updatedAt: 'Updated just now',
        };
      }),
    }));
  };

  const sharedCardHandlers = {
    watchLaterIds: state.watchLaterIds,
    queueIds,
    onPlayVideo: handleOpenVideo,
    onOpenChannel: handleOpenChannel,
    onToggleWatchLater: handleToggleWatchLater,
    onAddToQueue: handleAddToQueue,
    onOpenSavePlaylist: (id: string) => setSavePlaylistVideoId(id),
    onShare: (id: string) => {
      const v = allVideos.find((x) => x.id === id);
      if (v) setShareTarget({ id: v.id, title: v.title });
    },
    onNotInterested: handleNotInterested,
    onReport: () => showToast('Thanks for reporting. We will review this content.'),
  };

  const currentWatchVideo = allVideos.find((v) => v.id === activeVideoId) || allVideos[0] || null;
  const rawWatchChannel = currentWatchVideo
    ? (currentWatchVideo.channelName
        ? allChannels.find(
            (c) =>
              c.id === currentWatchVideo.channelId &&
              Boolean(c.hasMembership)
          ) ||
          allChannels.find(
            (c) =>
              c.id.startsWith('UC') &&
              c.name.toLowerCase() === currentWatchVideo.channelName!.toLowerCase() &&
              Boolean(c.hasMembership)
          )
        : undefined) ||
      allChannels.find((c) => c.id === currentWatchVideo.channelId) ||
      (currentWatchVideo.channelName
        ? allChannels.find(
            (c) =>
              c.id.startsWith('UC') &&
              c.name.toLowerCase() === currentWatchVideo.channelName!.toLowerCase()
          ) ||
          allChannels.find((c) => c.name.toLowerCase() === currentWatchVideo.channelName!.toLowerCase())
        : undefined) || {
        id: currentWatchVideo.channelId,
        name: currentWatchVideo.channelName || 'YouTube Creator',
        handle: '@creator',
        verified: Boolean(currentWatchVideo.channelVerified),
        subscribers: 0,
        avatarUrl: currentWatchVideo.channelAvatar,
        avatarBg: '#18181b',
        avatarText: (currentWatchVideo.channelName || 'YT').slice(0, 2).toUpperCase(),
        avatarAccent: '#ef4444',
        bannerGradient: 'from-zinc-900 to-neutral-900',
        description: '',
        joinedDate: '',
        totalViews: '',
      }
    : LOCAL_UPLOAD_CHANNEL;

  const watchChannelHasMembership = Boolean(
    rawWatchChannel.hasMembership ||
      (channelMemberVideosMap[rawWatchChannel.id]?.length || 0) > 0 ||
      allChannels.some(
        (c) =>
          (c.id === rawWatchChannel.id ||
            (rawWatchChannel.name &&
              c.name.toLowerCase() === rawWatchChannel.name.toLowerCase())) &&
          Boolean(c.hasMembership)
      )
  );
  const currentWatchChannel: Channel = {
    ...rawWatchChannel,
    hasMembership: watchChannelHasMembership,
  };

  const rawProfileChannel =
    allChannels.find((c) => c.id === activeChannelId) ||
    state.subscribedChannelsMap[activeChannelId] ||
    state.joinedChannelsMap[activeChannelId] ||
    (activeChannelId ? resolveChannelMetadata(activeChannelId) : allChannels[0]) ||
    LOCAL_UPLOAD_CHANNEL;

  const profileChannelHasMembership = Boolean(
    rawProfileChannel.hasMembership ||
      (channelMemberVideosMap[rawProfileChannel.id]?.length || 0) > 0 ||
      allChannels.some(
        (c) =>
          (c.id === rawProfileChannel.id ||
            (rawProfileChannel.name &&
              c.name.toLowerCase() === rawProfileChannel.name.toLowerCase())) &&
          Boolean(c.hasMembership)
      )
  );
  const currentProfileChannel: Channel = {
    ...rawProfileChannel,
    hasMembership: profileChannelHasMembership,
  };
  const currentMembershipCreatorChannel =
    allChannels.find((c) => c.id === activeMembershipCreatorId) ||
    state.joinedChannelsMap[activeMembershipCreatorId] ||
    state.subscribedChannelsMap[activeMembershipCreatorId] ||
    currentProfileChannel;
  const membershipTargetChannel = membershipChannelId
    ? allChannels.find((c) => c.id === membershipChannelId) ||
      state.joinedChannelsMap[membershipChannelId] ||
      state.subscribedChannelsMap[membershipChannelId] ||
      currentWatchChannel
    : null;

  const homeGridCols = sidebarExpanded
    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
  const splitIndex = sidebarExpanded ? 6 : 4;

  const isOverlaySidebar = activeView === 'watch' || mobileDrawerOpen;

  const resolveVideoChannel = (video: Video): Channel =>
    allChannels.find((c) => c.id === video.channelId) || {
      id: video.channelId,
      name: video.channelName || 'YouTube Creator',
      handle: '@creator',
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
    <div className="min-h-screen bg-white dark:bg-[#0f0f0f] text-[#0f0f0f] dark:text-[#f1f1f1] pb-14 md:pb-0">
      <Header
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onSubmitSearch={handleSubmitSearch}
        suggestions={searchSuggestions}
        recentSearches={state.recentSearches}
        onRemoveRecentSearch={(term) =>
          setState((prev) => ({
            ...prev,
            recentSearches: prev.recentSearches.filter((r) => r !== term),
          }))
        }
        onToggleSidebar={handleToggleSidebar}
        onNavigate={navigateTo}
        onOpenVideo={handleOpenVideo}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenVoiceSearch={() => setVoiceOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        theme={state.theme}
        onToggleTheme={() =>
          setState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
        }
        notifications={notifications}
        channels={allChannels}
        onMarkAllNotificationsRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onMarkNotificationRead={(id) =>
          setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
        }
      />

      <div className="flex">
        <Sidebar
          activeView={activeView}
          isExpanded={sidebarExpanded}
          isOverlayMode={isOverlaySidebar}
          mobileOpen={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
          onNavigate={navigateTo}
          onOpenChannel={handleOpenChannel}
          onOpenFeedback={() => setFeedbackOpen(true)}
          subscribedChannels={subscribedChannels}
          unseenChannelIds={unseenChannelIds}
        />

        <main className="flex-1 min-w-0">
          {activeView === 'home' && (
            <div>
              {/* Sticky Category Chips Bar */}
              <div className="sticky top-14 z-30 yt-liquid-glass-subbar px-4 sm:px-6 h-14 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => chipsRef.current?.scrollBy({ left: -220, behavior: 'smooth' })}
                  aria-label="Scroll categories left"
                  className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center yt-liquid-glass-pill shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div ref={chipsRef} className="flex items-center gap-3 overflow-x-auto no-scrollbar flex-1">
                  {CATEGORY_CHIPS.map((chip) => {
                    const active = activeCategory === chip;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setActiveCategory(chip)}
                        aria-pressed={active}
                        className={`h-8 px-3.5 rounded-lg text-[14px] font-medium whitespace-nowrap shrink-0 transition-all ${
                          active
                            ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f] shadow-sm'
                            : 'yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1]'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => chipsRef.current?.scrollBy({ left: 220, behavior: 'smooth' })}
                  aria-label="Scroll categories right"
                  className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center yt-liquid-glass-pill shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Home Video Grid + Shorts Shelf */}
              <div className="px-4 sm:px-6 pt-4 pb-10">
                {isFeedLoading && homeFilteredVideos.length === 0 ? (
                  <div className={`grid ${homeGridCols} gap-x-4 gap-y-9`} aria-label="Loading videos">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div key={idx}>
                        <div className="w-full aspect-video rounded-xl yt-shimmer" />
                        <div className="mt-3 flex gap-3">
                          <div className="w-9 h-9 rounded-full yt-shimmer shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 yt-shimmer rounded w-11/12" />
                            <div className="h-3 yt-shimmer rounded w-2/3" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : homeFilteredVideos.length === 0 ? (
                  <div className="py-16 text-center max-w-md mx-auto">
                    <p className="text-lg font-semibold">
                      {feedError ? 'Could not load live videos' : `No videos in “${activeCategory}”`}
                    </p>
                    <p className="text-sm text-[#606060] dark:text-[#aaa] mt-1">
                      {feedError
                        ? 'The live YouTube feed timed out or could not be reached. Please try again.'
                        : 'Watch videos or switch back to All to browse the live YouTube feed.'}
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFeedRetryNonce((n) => n + 1)}
                        className="h-9 px-5 rounded-full bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] text-sm font-medium"
                      >
                        Retry
                      </button>
                      {activeCategory !== 'All' && (
                        <button
                          type="button"
                          onClick={() => setActiveCategory('All')}
                          className="h-9 px-5 rounded-full bg-[#f2f2f2] dark:bg-[#272727] text-[#0f0f0f] dark:text-[#f1f1f1] text-sm font-medium"
                        >
                          Show all videos
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={`grid ${homeGridCols} gap-x-4 gap-y-9`}>
                      {homeFilteredVideos.slice(0, splitIndex).map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          channel={resolveVideoChannel(video)}
                          isInWatchLater={state.watchLaterIds.includes(video.id)}
                          isInQueue={queueIds.includes(video.id)}
                          onPlay={handleOpenVideo}
                          onOpenChannel={handleOpenChannel}
                          onToggleWatchLater={handleToggleWatchLater}
                          onAddToQueue={handleAddToQueue}
                          onOpenSavePlaylist={(id) => setSavePlaylistVideoId(id)}
                          onShare={sharedCardHandlers.onShare}
                          onNotInterested={handleNotInterested}
                          onReport={sharedCardHandlers.onReport}
                        />
                      ))}
                    </div>

                    {activeCategory === 'All' && allShorts.length > 0 && (
                      <ShortsShelf
                        shorts={allShorts}
                        onOpenShort={handleOpenShort}
                        onShareShort={(id) => {
                          const s = allShorts.find((x) => x.id === id);
                          if (s) setShareTarget({ id: s.id, title: s.title });
                        }}
                        onReport={sharedCardHandlers.onReport}
                      />
                    )}

                    {homeFilteredVideos.length > splitIndex && (
                      <div className={`grid ${homeGridCols} gap-x-4 gap-y-9 mt-6`}>
                        {homeFilteredVideos.slice(splitIndex).map((video) => (
                          <VideoCard
                            key={video.id}
                            video={video}
                            channel={resolveVideoChannel(video)}
                            isInWatchLater={state.watchLaterIds.includes(video.id)}
                            isInQueue={queueIds.includes(video.id)}
                            onPlay={handleOpenVideo}
                            onOpenChannel={handleOpenChannel}
                            onToggleWatchLater={handleToggleWatchLater}
                            onAddToQueue={handleAddToQueue}
                            onOpenSavePlaylist={(id) => setSavePlaylistVideoId(id)}
                            onShare={sharedCardHandlers.onShare}
                            onNotInterested={handleNotInterested}
                            onReport={sharedCardHandlers.onReport}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {isVideoOpen && currentWatchVideo && activeView !== 'shorts' && (
            <WatchView
              video={currentWatchVideo}
              channel={currentWatchChannel}
              allVideos={visibleVideos}
              externalRelatedVideos={apiRelatedVideos}
              initialLiveChat={apiLiveChat}
              channels={allChannels}
              isSubscribed={state.subscribedIds.includes(currentWatchChannel.id)}
              notificationPref={state.notificationPrefs[currentWatchChannel.id] || 'personalized'}
              onToggleSubscribe={handleToggleSubscribe}
              onChangeNotificationPref={handleChangeNotificationPref}
              isMember={state.joinedChannelIds.includes(currentWatchChannel.id)}
              onOpenMembership={(channelId) => setMembershipChannelId(channelId)}
              reaction={state.reactions[currentWatchVideo.id] || null}
              onReact={handleReactVideo}
              isInWatchLater={state.watchLaterIds.includes(currentWatchVideo.id)}
              onToggleWatchLater={handleToggleWatchLater}
              queueIds={queueIds}
              onAddToQueue={handleAddToQueue}
              onOpenSavePlaylist={(id) => setSavePlaylistVideoId(id)}
              onShare={(id, startSeconds) => {
                const v = allVideos.find((x) => x.id === id);
                if (v) setShareTarget({ id: v.id, title: v.title, startSeconds });
              }}
              onPlayVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onNotInterested={handleNotInterested}
              onReport={sharedCardHandlers.onReport}
              comments={state.comments}
              onAddComment={handleAddComment}
              onAddReply={handleAddReply}
              onToggleCommentLike={() => {}}
              autoplay={state.autoplay}
              onToggleAutoplay={() => setState((prev) => ({ ...prev, autoplay: !prev.autoplay }))}
              onBack={handleGoBack}
              backLabel={getBackLabelForView(viewHistory[viewHistory.length - 1]?.view)}
              onGoHome={() => navigateTo('home')}
              isMinimized={activeView !== 'watch'}
              onExpandMiniplayer={handleExpandMiniplayer}
              onCloseMiniplayer={() => setIsVideoOpen(false)}
            />
          )}

          {activeView === 'shorts' && (
            <ShortsView
              shorts={allShorts}
              activeShortId={activeShortId}
              onSelectShort={setActiveShortId}
              channels={allChannels}
              subscribedChannelIds={state.subscribedIds}
              onToggleSubscribe={handleToggleSubscribe}
              onOpenChannel={handleOpenChannel}
              onShareShort={(id) => {
                const s = allShorts.find((x) => x.id === id);
                if (s) setShareTarget({ id: s.id, title: s.title });
              }}
              onReport={sharedCardHandlers.onReport}
            />
          )}

          {activeView === 'subscriptions' && (
            <SubscriptionsView
              videos={visibleVideos}
              channels={allChannels}
              subscribedChannelIds={state.subscribedIds}
              subscribedChannelsList={subscribedChannels}
              notificationPrefs={state.notificationPrefs}
              onToggleSubscribe={handleToggleSubscribe}
              onChangeNotificationPref={handleChangeNotificationPref}
              joinedChannelIds={state.joinedChannelIds}
              joinedChannelsList={joinedChannels}
              joinedTierMap={state.joinedTierMap}
              onOpenMembershipCreator={handleOpenMembershipCreator}
              onLeaveMembership={handleLeaveChannel}
              viewedVideoIds={state.viewedVideoIds}
              acknowledgedChannelAt={state.acknowledgedChannelAt}
              onAcknowledgeChannelUploads={handleAcknowledgeChannelUploads}
              onAcknowledgeAllUploads={handleAcknowledgeAllUploads}
              handlers={sharedCardHandlers}
            />
          )}

          {activeView === 'membership_creator' && (
            <MembershipCreatorView
              channel={currentMembershipCreatorChannel}
              memberVideos={
                (
                  channelMemberVideosMap[currentMembershipCreatorChannel.id] ||
                  visibleVideos.filter(
                    (v) =>
                      (v.channelId === currentMembershipCreatorChannel.id ||
                        (v.channelName &&
                          v.channelName.toLowerCase() ===
                            currentMembershipCreatorChannel.name.toLowerCase())) &&
                      v.isMembersOnly
                  )
                ).filter((v) => !hiddenVideoIds.includes(v.id))
              }
              isLoadingMemberVideos={isChannelLoading}
              isSubscribed={state.subscribedIds.includes(currentMembershipCreatorChannel.id)}
              notificationPref={
                state.notificationPrefs[currentMembershipCreatorChannel.id] || 'personalized'
              }
              onToggleSubscribe={handleToggleSubscribe}
              onChangeNotificationPref={handleChangeNotificationPref}
              isMember={state.joinedChannelIds.includes(currentMembershipCreatorChannel.id)}
              memberTier={state.joinedTierMap[currentMembershipCreatorChannel.id] || 'Member'}
              onOpenMembershipModal={(channelId) => setMembershipChannelId(channelId)}
              onLeaveMembership={handleLeaveChannel}
              onBack={() => navigateTo('subscriptions')}
              onGoHome={() => navigateTo('home')}
              handlers={sharedCardHandlers}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              history={state.history}
              videos={allVideos}
              channels={allChannels}
              historyPaused={state.historyPaused}
              onTogglePauseHistory={() =>
                setState((prev) => ({ ...prev, historyPaused: !prev.historyPaused }))
              }
              onClearHistory={() => {
                setState((prev) => ({ ...prev, history: [] }));
                showToast('Watch history cleared');
              }}
              onRemoveHistoryItem={(videoId) =>
                setState((prev) => ({
                  ...prev,
                  history: prev.history.filter((h) => h.videoId !== videoId),
                }))
              }
              handlers={sharedCardHandlers}
            />
          )}

          {activeView === 'watch_later' && (
            <PlaylistDetailView
              title="Watch later"
              subtitle="Private"
              videoIds={state.watchLaterIds}
              videos={allVideos}
              channels={allChannels}
              onPlayVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onRemoveVideo={handleToggleWatchLater}
              emptyMessage="No videos in Watch later yet. Save videos from Home or Watch pages."
            />
          )}

          {activeView === 'liked' && (
            <PlaylistDetailView
              title="Liked videos"
              subtitle="Private"
              videoIds={state.likedVideoIds}
              videos={allVideos}
              channels={allChannels}
              onPlayVideo={handleOpenVideo}
              onOpenChannel={handleOpenChannel}
              onRemoveVideo={(videoId) => handleReactVideo(videoId, 'like')}
              emptyMessage="Videos you like will show up here."
            />
          )}

          {activeView === 'playlists' && (
            <PlaylistsIndexView
              playlists={state.playlists}
              watchLaterIds={state.watchLaterIds}
              likedIds={state.likedVideoIds}
              videos={allVideos}
              onOpenWatchLater={() => navigateTo('watch_later')}
              onOpenLiked={() => navigateTo('liked')}
              onCreatePlaylist={(title) => handleCreatePlaylist(title)}
              onPlayVideo={handleOpenVideo}
            />
          )}

          {activeView === 'search' && (
            <SearchView
              query={submittedSearch}
              videos={searchResults}
              channels={allChannels}
              matchedChannels={apiSearchChannels}
              subscribedChannelIds={state.subscribedIds}
              onToggleSubscribe={handleToggleSubscribe}
              joinedChannelIds={state.joinedChannelIds}
              onOpenMembership={(channelId) => setMembershipChannelId(channelId)}
              isSearching={isSearching}
              onBack={handleGoBack}
              backLabel={getBackLabelForView(viewHistory[viewHistory.length - 1]?.view)}
              onGoHome={() => navigateTo('home')}
              handlers={sharedCardHandlers}
            />
          )}

          {activeView === 'channel' && (() => {
            const latestChVideos = channelVideosMap[currentProfileChannel.id]
              ? channelVideosMap[currentProfileChannel.id].filter((v) => !hiddenVideoIds.includes(v.id))
              : visibleVideos.filter(
                  (v) =>
                    v.channelId === currentProfileChannel.id ||
                    (currentProfileChannel.name &&
                      currentProfileChannel.name !== 'YouTube Creator' &&
                      v.channelName &&
                      v.channelName.toLowerCase() === currentProfileChannel.name.toLowerCase())
                );
            const activeChVideos =
              channelVideoSort === 'Latest'
                ? latestChVideos
                : (channelSortedVideosMap[`${currentProfileChannel.id}:${channelVideoSort}`] || []).filter(
                    (v) => !hiddenVideoIds.includes(v.id)
                  );
            const latestChShorts =
              channelShortsMap[currentProfileChannel.id] ||
              allShorts.filter((s) => s.channelId === currentProfileChannel.id);
            const activeChShorts =
              channelShortSort === 'Latest'
                ? latestChShorts
                : channelSortedShortsMap[`${currentProfileChannel.id}:${channelShortSort}`] || [];

            return (
              <ChannelView
                channel={currentProfileChannel}
                videos={activeChVideos}
                latestVideos={latestChVideos}
                shorts={activeChShorts}
                latestShorts={latestChShorts}
                liveVideos={channelLiveMap[currentProfileChannel.id] || []}
                memberVideos={
                  (channelMemberVideosMap[currentProfileChannel.id] || []).filter(
                    (v) => !hiddenVideoIds.includes(v.id)
                  )
                }
                playlists={channelPlaylistsMap[currentProfileChannel.id] || []}
                videoSort={channelVideoSort}
                shortSort={channelShortSort}
                onChangeVideoSort={handleChangeChannelVideoSort}
                onChangeShortSort={handleChangeChannelShortSort}
                hasMoreVideos={Boolean(
                  channelHasMoreMap[`${currentProfileChannel.id}:${channelVideoSort}`]
                )}
                hasMoreShorts={Boolean(
                  channelHasMoreShortsMap[`${currentProfileChannel.id}:${channelShortSort}`]
                )}
                hasMoreLatestVideos={Boolean(channelHasMoreMap[`${currentProfileChannel.id}:Latest`])}
                hasMoreLatestShorts={Boolean(
                  channelHasMoreShortsMap[`${currentProfileChannel.id}:Latest`]
                )}
                isLoadingChannel={isChannelLoading}
                isLoadingVideosSort={isLoadingChannelVideosSort}
                isLoadingShortsSort={isLoadingChannelShortsSort}
                isLoadingMoreVideos={isLoadingMoreChannelVideos}
                isLoadingMoreShorts={isLoadingMoreChannelShorts}
                onLoadMoreVideos={handleLoadMoreChannelVideos}
                onLoadMoreShorts={handleLoadMoreChannelShorts}
                isSubscribed={state.subscribedIds.includes(currentProfileChannel.id)}
                notificationPref={state.notificationPrefs[currentProfileChannel.id] || 'personalized'}
                onToggleSubscribe={handleToggleSubscribe}
                onChangeNotificationPref={handleChangeNotificationPref}
                isMember={state.joinedChannelIds.includes(currentProfileChannel.id)}
                onOpenMembership={(channelId) => setMembershipChannelId(channelId)}
                onOpenMembershipCreator={handleOpenMembershipCreator}
                onOpenShort={handleOpenShort}
                onBack={handleGoBack}
                backLabel={getBackLabelForView(viewHistory[viewHistory.length - 1]?.view)}
                onGoHome={() => navigateTo('home')}
                handlers={sharedCardHandlers}
              />
            );
          })()}

          {activeView === 'settings' && (
            <SettingsView
              theme={state.theme}
              onToggleTheme={() =>
                setState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
              }
              autoplay={state.autoplay}
              onToggleAutoplay={() => setState((prev) => ({ ...prev, autoplay: !prev.autoplay }))}
              historyPaused={state.historyPaused}
              onTogglePauseHistory={() =>
                setState((prev) => ({ ...prev, historyPaused: !prev.historyPaused }))
              }
              onResetAppData={() => {
                localStorage.removeItem(STORAGE_KEY);
                const fresh = loadLocalAppState();
                setState(fresh);
                syncAccountStateToBackend(fresh);
                showToast('Preferences restored');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<768px, compact 48px, strictly Home/Shorts/Subscriptions/You) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-12 yt-liquid-glass-header border-t border-black/10 dark:border-white/10 grid grid-cols-4"
      >
        {[
          { id: 'home' as NavView, label: 'Home', icon: <Home className="w-5 h-5" /> },
          { id: 'shorts' as NavView, label: 'Shorts', icon: <ShortsOutlineIcon active={activeView === 'shorts'} className="w-5 h-5" /> },
          { id: 'subscriptions' as NavView, label: 'Subscriptions', icon: <Tv className="w-5 h-5" /> },
          { id: 'playlists' as NavView, label: 'You', icon: <ListVideo className="w-5 h-5" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigateTo(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
              activeView === item.id ? 'font-semibold text-[#0f0f0f] dark:text-white' : 'text-[#606060] dark:text-[#aaa]'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Modals */}
      <ShareModal
        open={Boolean(shareTarget)}
        title={shareTarget?.title || ''}
        videoId={shareTarget?.id || ''}
        startSeconds={shareTarget?.startSeconds}
        onClose={() => setShareTarget(null)}
      />

      <MembershipModal
        open={Boolean(membershipChannelId)}
        channel={membershipTargetChannel}
        memberVideos={
          membershipTargetChannel
            ? channelMemberVideosMap[membershipTargetChannel.id] ||
              allVideos.filter((v) => v.channelId === membershipTargetChannel.id && v.isMembersOnly)
            : []
        }
        isMember={membershipTargetChannel ? state.joinedChannelIds.includes(membershipTargetChannel.id) : false}
        activeTier={membershipTargetChannel ? state.joinedTierMap[membershipTargetChannel.id] || 'Member' : 'Member'}
        onJoinChannel={handleJoinChannel}
        onLeaveChannel={handleLeaveChannel}
        onOpenMembershipPage={handleOpenMembershipCreator}
        onPlayVideo={handleOpenVideo}
        onClose={() => setMembershipChannelId(null)}
      />

      <SavePlaylistModal
        open={Boolean(savePlaylistVideoId)}
        videoId={savePlaylistVideoId}
        watchLaterIds={state.watchLaterIds}
        playlists={state.playlists}
        onToggleWatchLater={handleToggleWatchLater}
        onTogglePlaylistVideo={handleTogglePlaylistVideo}
        onCreatePlaylist={handleCreatePlaylist}
        onClose={() => setSavePlaylistVideoId(null)}
      />

      <UploadVideoModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onPublish={handlePublishVideo}
      />

      <VoiceSearchModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onSelectQuery={(q) => {
          setSearchQuery(q);
          handleSubmitSearch(q);
        }}
      />

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      {/* Hidden 1x1 YouTube Player Cache Warmer (warms base.js & first Short/Video in background so playback has 0ms cold-start delay) */}
      {activeView !== 'watch' && activeView !== 'shorts' && !isVideoOpen && (apiShorts[0]?.id || apiVideos[0]?.id) && (
        <iframe
          aria-hidden="true"
          tabIndex={-1}
          title="YouTube player cache warmer"
          src={`https://www.youtube.com/embed/${apiShorts[0]?.id || apiVideos[0]?.id}?autoplay=0&mute=1&enablejsapi=1&playsinline=1&controls=0`}
          className="fixed -left-[9999px] -top-[9999px] w-1 h-1 opacity-0 pointer-events-none"
        />
      )}

      {/* Bottom-left YouTube Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-6 left-6 z-50 px-4 py-2.5 rounded-xl yt-liquid-glass-dark text-white text-sm font-medium"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
