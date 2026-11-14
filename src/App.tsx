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
import { filterVideos, getBackLabelForView, isRealYouTubeId } from './utils/youtubeLogic';
import {
  fetchClientFeedFallback,
  fetchClientSearchFallback,
  fetchClientShortsFallback,
  fetchClientSuggestionsFallback,
  fetchClientVideoFallback,
} from './utils/clientYoutubeFallback';
import type {
  Channel,
  CommentItem,
  HistoryEntry,
  LiveChatMessage,
  NavView,
  NotificationItem,
  Playlist,
  ReactionType,
  ShortItem,
  ThemeMode,
  Video,
} from './types/youtube';

const STORAGE_KEY = 'yt_live_state_v3';

interface PersistedState {
  theme: ThemeMode;
  subscribedIds: string[];
  joinedChannelIds: string[];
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
    map.set(item.id, { ...(map.get(item.id) || {}), ...item });
  }
  return Array.from(map.values());
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  return (await res.json()) as T;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        subscribedIds: parsed.subscribedIds ?? [],
        joinedChannelIds: parsed.joinedChannelIds ?? [],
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
    joinedChannelIds: [],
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
  const [state, setState] = useState<PersistedState>(loadInitialState);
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

  // Persist user actions in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Apply Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const applyVideoDetailData = (data: any) => {
    if (!data) return;
    if (data.video) {
      setApiVideos((prev) => {
        const existing = prev.find((v) => v.id === data.video.id);
        const enriched: Video = {
          ...data.video,
          isMembersOnly: existing?.isMembersOnly || data.video.isMembersOnly,
          memberTier: existing?.memberTier || data.video.memberTier,
        };
        return mergeById([enriched], prev);
      });
    }
    if (data.channel) {
      setApiChannels((prev) => mergeById([data.channel], prev));
    }
    if (Array.isArray(data.relatedVideos)) {
      setApiRelatedVideos(data.relatedVideos);
      setApiVideos((prev) => mergeById(data.relatedVideos, prev));
    }
    if (Array.isArray(data.relatedChannels)) {
      setApiChannels((prev) => mergeById(data.relatedChannels, prev));
    }
    if (Array.isArray(data.liveChatMessages)) {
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
        if (!activeVideoId && data.videos[0]?.id) {
          setActiveVideoId(data.videos[0].id);
        }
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
          setApiChannels((prev) => mergeById(data!.channels!, prev));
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
        setApiChannels((prev) => mergeById(data!.channels!, prev));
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
    setApiLiveChat([]);

    const cached = videoDetailCacheRef.current.get(activeVideoId);
    if (cached) {
      applyVideoDetailData(cached);
      return;
    }

    (async () => {
      let data = await fetchJson<any>(`/api/youtube/video/${encodeURIComponent(activeVideoId)}`).catch(
        () => null
      );
      if (cancelled) return;
      if (!data || !data.video) {
        data = await fetchClientVideoFallback(activeVideoId).catch(() => null);
      }
      if (cancelled || !data) return;
      videoDetailCacheRef.current.set(activeVideoId, data);
      applyVideoDetailData(data);
    })();

    return () => {
      cancelled = true;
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

  const allChannels = useMemo(
    () => mergeById(apiChannels, [LOCAL_UPLOAD_CHANNEL]),
    [apiChannels]
  );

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

  const subscribedChannels = useMemo(
    () => allChannels.filter((c) => state.subscribedIds.includes(c.id)),
    [allChannels, state.subscribedIds]
  );

  const pushCurrentToHistory = () => {
    setViewHistory((prev) => {
      const snap = {
        view: activeView,
        videoId: activeVideoId,
        channelId: activeChannelId,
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
      setActiveView('home');
      setMobileDrawerOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    setViewHistory((prev) => prev.slice(0, -1));
    if (prevEntry.videoId) setActiveVideoId(prevEntry.videoId);
    if (prevEntry.channelId) setActiveChannelId(prevEntry.channelId);
    if (typeof prevEntry.searchQuery === 'string') setSubmittedSearch(prevEntry.searchQuery);
    setActiveView(prevEntry.view);
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const navigateTo = (view: NavView) => {
    if (view !== activeView) {
      pushCurrentToHistory();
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

  const handleOpenVideo = (videoId: string) => {
    if (activeView !== 'watch' || activeVideoId !== videoId) {
      pushCurrentToHistory();
    }
    setActiveVideoId(videoId);
    setIsVideoOpen(true);
    setActiveView('watch');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    if (!state.historyPaused) {
      setState((prev) => ({
        ...prev,
        history: [
          { videoId, watchedAt: Date.now(), progressPercent: 10 },
          ...prev.history.filter((h) => h.videoId !== videoId),
        ],
      }));
    }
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
    if (activeView !== 'channel' || activeChannelId !== channelId) {
      pushCurrentToHistory();
    }
    setActiveChannelId(channelId);
    setActiveView('channel');
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    if (channelId && channelId !== 'ch_local') {
      fetchJson<{ channel?: Channel; videos?: Video[] }>(`/api/youtube/channel/${encodeURIComponent(channelId)}`)
        .then((data) => {
          if (!data) return;
          if (data.channel) {
            setApiChannels((prev) => mergeById([data.channel!], prev));
          }
          if (Array.isArray(data.videos)) {
            setApiVideos((prev) => mergeById(data.videos!, prev));
          }
        })
        .catch(() => {});
    }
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
    setIsSearching(true);
    setApiSearchResults(null);
    setSubmittedSearch(trimmed);
    setActiveView('search');
    setState((prev) => ({
      ...prev,
      recentSearches: [trimmed, ...prev.recentSearches.filter((r) => r.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8),
    }));

    (async () => {
      try {
        let data = await fetchJson<{ videos?: Video[]; channels?: Channel[] }>(
          `/api/youtube/search?q=${encodeURIComponent(trimmed)}`
        ).catch(() => null);
        if (!data || !Array.isArray(data.videos) || data.videos.length === 0) {
          data = await fetchClientSearchFallback(trimmed).catch(() => null);
        }
        if (data) {
          if (Array.isArray(data.videos)) {
            setApiSearchResults(data.videos);
            setApiVideos((prev) => mergeById(data!.videos!, prev));
          }
          if (Array.isArray(data.channels)) {
            setApiChannels((prev) => mergeById(data!.channels!, prev));
          }
        }
      } finally {
        setIsSearching(false);
      }
    })();
  };

  const handleToggleSubscribe = (channelId: string) => {
    const ch = allChannels.find((c) => c.id === channelId);
    setState((prev) => {
      const exists = prev.subscribedIds.includes(channelId);
      showToast(exists ? `Unsubscribed from ${ch?.name || 'channel'}` : `Subscribed to ${ch?.name || 'channel'}`);
      return {
        ...prev,
        subscribedIds: exists
          ? prev.subscribedIds.filter((id) => id !== channelId)
          : [...prev.subscribedIds, channelId],
      };
    });
  };

  const handleJoinChannel = (channelId: string, tierName: string) => {
    const ch = allChannels.find((c) => c.id === channelId);
    setState((prev) => {
      const already = prev.joinedChannelIds.includes(channelId);
      const nextJoined = already ? prev.joinedChannelIds : [...prev.joinedChannelIds, channelId];
      const nextSubs = prev.subscribedIds.includes(channelId)
        ? prev.subscribedIds
        : [...prev.subscribedIds, channelId];
      return {
        ...prev,
        joinedChannelIds: nextJoined,
        subscribedIds: nextSubs,
      };
    });
    showToast(`Joined ${ch?.name || 'channel'} (${tierName})`);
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
  const currentWatchChannel = currentWatchVideo
    ? allChannels.find((c) => c.id === currentWatchVideo.channelId) || {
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

  const currentProfileChannel =
    allChannels.find((c) => c.id === activeChannelId) || allChannels[0] || LOCAL_UPLOAD_CHANNEL;
  const membershipTargetChannel = membershipChannelId
    ? allChannels.find((c) => c.id === membershipChannelId) || currentWatchChannel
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
        />

        <main className="flex-1 min-w-0">
          {activeView === 'home' && (
            <div>
              {/* Sticky Category Chips Bar */}
              <div className="sticky top-14 z-30 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-sm px-4 sm:px-6 h-14 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => chipsRef.current?.scrollBy({ left: -220, behavior: 'smooth' })}
                  aria-label="Scroll categories left"
                  className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center hover:bg-[#f2f2f2] dark:hover:bg-[#272727] shrink-0"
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
                        className={`h-8 px-3 rounded-lg text-[14px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[#0f0f0f] text-white dark:bg-[#f1f1f1] dark:text-[#0f0f0f]'
                            : 'bg-[#f2f2f2] text-[#0f0f0f] dark:bg-[#272727] dark:text-[#f1f1f1] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f]'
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
                  className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center hover:bg-[#f2f2f2] dark:hover:bg-[#272727] shrink-0"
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
              onToggleSubscribe={handleToggleSubscribe}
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
              isSearching={isSearching}
              handlers={sharedCardHandlers}
            />
          )}

          {activeView === 'channel' && (
            <ChannelView
              channel={currentProfileChannel}
              videos={visibleVideos}
              shorts={allShorts}
              isSubscribed={state.subscribedIds.includes(currentProfileChannel.id)}
              onToggleSubscribe={handleToggleSubscribe}
              isMember={state.joinedChannelIds.includes(currentProfileChannel.id)}
              onOpenMembership={(channelId) => setMembershipChannelId(channelId)}
              onOpenShort={handleOpenShort}
              handlers={sharedCardHandlers}
            />
          )}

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
                setState(loadInitialState());
                showToast('Preferences restored');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<768px, compact 48px, strictly Home/Shorts/Subscriptions/You) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-12 bg-white dark:bg-[#0f0f0f] border-t border-black/10 dark:border-white/10 grid grid-cols-4"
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
        isMember={membershipTargetChannel ? state.joinedChannelIds.includes(membershipTargetChannel.id) : false}
        onJoinChannel={handleJoinChannel}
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
          className="fixed bottom-16 md:bottom-6 left-6 z-50 px-4 py-2.5 rounded-lg bg-[#212121] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] text-sm font-medium shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
