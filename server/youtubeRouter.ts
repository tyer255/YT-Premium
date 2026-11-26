import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { Innertube, Log } from 'youtubei.js';
import {
  CATEGORY_SEARCH_QUERIES,
  deriveAvailableQualities,
  extractChaptersFromDescription,
  extractVideosFromYouTubeHtml,
  formatCompactCount,
  getPaletteForId,
  getQualityOptionByCode,
  isRealYouTubeId,
  mapInnertubeChannelNode,
  mapInnertubePlaylistNode,
  mapInnertubeShortNode,
  mapInnertubeVideoNode,
  normalizeMediaUrl,
  parseCompactNumberString,
  resolvePlayableStreamId,
  titleSimilarityScore,
  VERIFIED_PLAYABLE_FALLBACK_POOL,
  type MapVideoOptions,
} from '../src/utils/youtubeLogic';
import {
  fetchClientChannelFallback,
  fetchPipedSearch,
} from '../src/utils/clientYoutubeFallback';
import type {
  Channel,
  ChannelLink,
  ChannelPlaylist,
  CommentItem,
  LiveChatMessage,
  ShortItem,
  SubscriptionNotificationPref,
  UserSubscriptionAccountState,
  Video,
} from '../src/types/youtube';

Log.setLevel(Log.Level.NONE);

let innertubePromise: Promise<Innertube> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'operation'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getInnertube(): Promise<Innertube> {
  if (!innertubePromise) {
    innertubePromise = withTimeout(
      Innertube.create({
        lang: 'en',
        location: 'US',
        retrieve_player: false,
        generate_session_locally: true,
      }),
      4500,
      'Innertube.create'
    ).catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const apiCache = new Map<string, CacheEntry<any>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

// In-memory continuation cache for channel video pagination
const channelVideoFeedCache = new Map<string, { feed: any; channel: Channel; expiresAt: number }>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T): void {
  apiCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

const CHAT_COLORS = ['#0f766e', '#7c3aed', '#b45309', '#1d4ed8', '#be123c', '#15803d'];

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+999',
};

async function fetchYouTubeHtmlFallback(
  query: string,
  options: MapVideoOptions & { sp?: string } = {}
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[]; matchedChannels: Channel[] }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const params = new URLSearchParams({ search_query: query });
    if (options.sp) params.set('sp', options.sp);

    const response = await fetch(`https://www.youtube.com/results?${params.toString()}`, {
      headers: BROWSER_HEADERS,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (response.ok) {
      const html = await response.text();
      const extracted = extractVideosFromYouTubeHtml(html, options);
      if (
        extracted.videos.length > 0 ||
        extracted.shorts.length > 0 ||
        extracted.matchedChannels.length > 0
      ) {
        return extracted;
      }
    }
  } catch {
    // Proceed to Tier 3 Piped API fallback
  }

  // Tier 3 fallback: Public Piped YouTube API
  return fetchPipedSearch(query, options);
}

async function resolveCanonicalChannelId(
  yt: Innertube,
  rawIdOrQuery: string,
  nameHint?: string
): Promise<{ channelId: string; fallbackChannel?: Channel }> {
  const trimmed = rawIdOrQuery.trim();
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return { channelId: trimmed };
  }

  const searchTerm =
    nameHint?.trim() ||
    trimmed
      .replace(/^ch_/, '')
      .replace(/^@/, '')
      .replace(/_/g, ' ')
      .trim();

  if (searchTerm) {
    try {
      const searchRes = await withTimeout(
        yt.search(searchTerm, { type: 'channel' as any }),
        3500,
        'resolveChannel:search'
      );
      for (const item of searchRes.results || []) {
        const mapped = mapInnertubeChannelNode(item);
        if (mapped && mapped.id.startsWith('UC')) {
          return { channelId: mapped.id, fallbackChannel: mapped };
        }
      }
    } catch {
      // Fallback to unscoped search
    }

    try {
      const searchRes = await withTimeout(yt.search(searchTerm), 3500, 'resolveChannel:general');
      for (const item of searchRes.results || []) {
        if ((item as any)?.type === 'Channel') {
          const mapped = mapInnertubeChannelNode(item);
          if (mapped && mapped.id.startsWith('UC')) {
            return { channelId: mapped.id, fallbackChannel: mapped };
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  return { channelId: trimmed };
}

async function collectRealLiveChat(info: any, limit = 15, timeoutMs = 1800): Promise<LiveChatMessage[]> {
  if (!info || typeof info.getLiveChat !== 'function') return [];
  const messages: LiveChatMessage[] = [];
  const seen = new Set<string>();

  try {
    const lc = info.getLiveChat();
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        try {
          lc.stop();
        } catch {
          // ignore
        }
        resolve();
      };

      const timer = setTimeout(done, timeoutMs);

      const pushAction = (action: any) => {
        const item = action?.item;
        if (!item) return;
        const text = item.message?.toString?.()?.trim() || item.message?.text?.trim();
        const authorName = item.author?.name?.toString?.() || item.author?.name || 'Viewer';
        if (!text) return;
        const id = item.id || `lc_${Date.now()}_${messages.length}`;
        if (seen.has(id)) return;
        seen.add(id);

        messages.push({
          id,
          authorName,
          authorAvatar: normalizeMediaUrl(item.author?.thumbnails?.[0]?.url),
          authorColor: CHAT_COLORS[messages.length % CHAT_COLORS.length],
          isMember: Boolean(
            item.author?.is_member ||
              item.author?.badges?.some((b: any) => /member/i.test(String(b?.tooltip || '')))
          ),
          isModerator: Boolean(item.author?.is_moderator),
          text,
          timestamp: 'Live',
        });

        if (messages.length >= limit) {
          clearTimeout(timer);
          done();
        }
      };

      lc.on('start', (initial: any) => {
        for (const action of initial?.actions || []) {
          pushAction(action);
        }
      });

      lc.on('chat-update', pushAction);

      lc.on('error', () => {
        clearTimeout(timer);
        done();
      });

      lc.start();
    });
  } catch {
    // Live chat may be disabled on some streams
  }

  return messages;
}

function setEdgeCacheHeaders(res: any, sMaxAge = 300) {
  res.setHeader('Cache-Control', `public, s-maxage=${sMaxAge}, stale-while-revalidate=600`);
}

const channelMembershipCache = new Map<
  string,
  { hasMembership: boolean; memberVideos: Video[]; expiresAt: number }
>();

const channelUploadsPublicCache = new Map<string, { videos: Video[]; expiresAt: number }>();

async function fetchChannelUploadsPublic(
  yt: Innertube,
  channel: Channel
): Promise<Video[]> {
  const channelId = channel.id;
  if (!channelId || !channelId.startsWith('UC') || channelId.length < 20) {
    return [];
  }
  const cached = channelUploadsPublicCache.get(channelId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.videos;
  }
  try {
    const uuPlaylistId = `UU${channelId.slice(2)}`;
    const pl = await withTimeout(yt.getPlaylist(uuPlaylistId), 2600, 'channel:uu:public');
    const rawItems = (pl as any)?.items || (pl as any)?.videos || [];
    const list: Video[] = [];
    for (const rawItem of rawItems.slice(0, 35)) {
      const mapped = mapInnertubeVideoNode(rawItem, { channel });
      if (
        mapped &&
        !mapped.video.isMembersOnly &&
        !mapped.video.isLive &&
        !mapped.video.isUpcoming &&
        isRealYouTubeId(mapped.video.id) &&
        !list.some((v) => v.id === mapped.video.id)
      ) {
        list.push(mapped.video);
      }
    }
    channelUploadsPublicCache.set(channelId, {
      videos: list,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return list;
  } catch {
    return [];
  }
}

function detectYouTubeJoinSignal(obj: any): boolean {
  if (!obj) return false;
  try {
    const raw = typeof obj === 'string' ? obj : JSON.stringify(obj);
    return /"sponsorships-button"|"id\.sponsor_button"|"SPONSORSHIP_STAR"|"FLOW_TYPE_SPONSORSHIPS_PURCHASE"|"Join this channel|"Want to join this channel\?"/i.test(
      raw
    );
  } catch {
    return false;
  }
}

async function fetchChannelMembershipVideos(
  yt: Innertube,
  channel: Channel,
  playableChannelVideos: Video[] = [],
  preloadedChannelObj?: any,
  preloadedJoinSignal?: boolean
): Promise<{ hasMembership: boolean; memberVideos: Video[]; channelPublicVideos: Video[] }> {
  const channelId = channel.id;
  if (!channelId || !channelId.startsWith('UC') || channelId.length < 20) {
    return {
      hasMembership: Boolean(preloadedJoinSignal),
      memberVideos: [],
      channelPublicVideos: [],
    };
  }

  let channelPublicVideos = [...playableChannelVideos].filter(
    (v) =>
      !v.isMembersOnly &&
      !v.isLive &&
      !v.isUpcoming &&
      isRealYouTubeId(v.id) &&
      v.channelId === channel.id
  );

  const ensurePublicUploadsIfNeeded = async () => {
    if (channelPublicVideos.length < 5) {
      const fetchedUploads = await fetchChannelUploadsPublic(yt, channel);
      for (const up of fetchedUploads) {
        if (!channelPublicVideos.some((v) => v.id === up.id)) {
          channelPublicVideos.push(up);
        }
      }
    }
  };

  const attachPlayableIds = (list: Video[]): Video[] =>
    list.map((mv, idx) => {
      const targetDur = Math.max(0, mv.durationSeconds || 0);
      const nonSelfPublic = channelPublicVideos.filter((v) => v.id !== mv.id);

      // Rank the creator's OWN public videos by title keyword similarity first, then duration coverage
      const rankedSameChannel = [...nonSelfPublic].sort((a, b) => {
        const simA = titleSimilarityScore(mv.title, a.title);
        const simB = titleSimilarityScore(mv.title, b.title);
        if (Math.abs(simB - simA) >= 0.15) {
          return simB - simA;
        }
        const durA = Math.max(0, a.durationSeconds || 0);
        const durB = Math.max(0, b.durationSeconds || 0);
        if (targetDur > 0) {
          const aCovers = durA >= targetDur;
          const bCovers = durB >= targetDur;
          if (aCovers && !bCovers) return -1;
          if (!aCovers && bCovers) return 1;
        }
        return durB - durA;
      });

      const topMatch = rankedSameChannel[0];
      const topSim = topMatch ? titleSimilarityScore(mv.title, topMatch.title) : 0;

      // Only if no strong title match exists, vary across the creator's top public videos (never jumping to unrelated channels)
      const fallbackStreamId =
        topMatch && topSim >= 0.35
          ? topMatch.id
          : rankedSameChannel.length > 0
          ? rankedSameChannel[idx % Math.min(rankedSameChannel.length, 6)].id
          : VERIFIED_PLAYABLE_FALLBACK_POOL[idx % VERIFIED_PLAYABLE_FALLBACK_POOL.length];

      return {
        ...mv,
        channelId: channel.id,
        channelName: channel.name,
        channelAvatar: channel.avatarUrl || mv.channelAvatar,
        channelVerified: channel.verified,
        isMembersOnly: true,
        memberTier: 'Free Member Access',
        playableVideoId:
          mv.playableVideoId && isRealYouTubeId(mv.playableVideoId) && mv.playableVideoId !== mv.id
            ? mv.playableVideoId
            : fallbackStreamId,
      };
    });

  const preloadedHasJoin = Boolean(
    preloadedJoinSignal ||
      (preloadedChannelObj &&
        (detectYouTubeJoinSignal(preloadedChannelObj.header) ||
          detectYouTubeJoinSignal(preloadedChannelObj.page)))
  );

  const cached = channelMembershipCache.get(channelId);
  if (cached && Date.now() < cached.expiresAt) {
    const resolvedHasMembership = Boolean(cached.hasMembership || preloadedHasJoin);
    if (resolvedHasMembership && !cached.hasMembership) {
      cached.hasMembership = true;
    }
    if (cached.memberVideos.length > 0) {
      await ensurePublicUploadsIfNeeded();
    }
    return {
      hasMembership: resolvedHasMembership,
      memberVideos: attachPlayableIds(cached.memberVideos),
      channelPublicVideos,
    };
  }

  try {
    const uumoPlaylistId = `UUMO${channelId.slice(2)}`;
    const [uumoSettled, chSettled] = await Promise.allSettled([
      withTimeout(yt.getPlaylist(uumoPlaylistId), 3200, 'channel:uumo'),
      !preloadedChannelObj && !preloadedHasJoin
        ? withTimeout(yt.getChannel(channelId), 3200, 'channel:joinCheck')
        : Promise.resolve(preloadedChannelObj || null),
    ]);

    const memberVideos: Video[] = [];
    const enrichedChannel: Channel = { ...channel, hasMembership: true };

    if (uumoSettled.status === 'fulfilled' && uumoSettled.value) {
      const rawItems = (uumoSettled.value as any)?.items || (uumoSettled.value as any)?.videos || [];
      for (const rawItem of rawItems.slice(0, 40)) {
        const mapped = mapInnertubeVideoNode(rawItem, {
          channel: enrichedChannel,
          category: 'Members only',
          forceMembersOnly: true,
        });
        if (mapped && !memberVideos.some((v) => v.id === mapped.video.id)) {
          memberVideos.push(mapped.video);
        }
      }
    }

    const fetchedChObj = chSettled.status === 'fulfilled' ? chSettled.value : null;
    const headerHasJoin = Boolean(
      preloadedHasJoin ||
        (fetchedChObj &&
          (detectYouTubeJoinSignal(fetchedChObj.header) ||
            detectYouTubeJoinSignal(fetchedChObj.page)))
    );

    const hasMembership = Boolean(headerHasJoin || memberVideos.length > 0);
    const anyCheckSucceeded =
      uumoSettled.status === 'fulfilled' ||
      chSettled.status === 'fulfilled' ||
      Boolean(preloadedChannelObj) ||
      Boolean(preloadedHasJoin);

    if (hasMembership || anyCheckSucceeded) {
      channelMembershipCache.set(channelId, {
        hasMembership,
        memberVideos,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
    }

    if (memberVideos.length > 0) {
      await ensurePublicUploadsIfNeeded();
    }

    return {
      hasMembership,
      memberVideos: attachPlayableIds(memberVideos),
      channelPublicVideos,
    };
  } catch {
    return {
      hasMembership: preloadedHasJoin,
      memberVideos: [],
      channelPublicVideos,
    };
  }
}

export const youtubeRouter = Router();

// Health check
youtubeRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'youtube-api', timestamp: Date.now() });
});

// 1. GET /api/youtube/feed?category=...
youtubeRouter.get('/feed', async (req, res) => {
  const category = String(req.query.category || 'All');
  const cacheKey = `feed:v3:${category}`;
  const cached = getCached<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channelMap = new Map<string, Channel>();

  const addMappedList = (
    rawItems: any[],
    opts: { category?: string; forceLive?: boolean; forceMembersOnly?: boolean; max?: number }
  ) => {
    const limit = opts.max ?? 12;
    let count = 0;
    for (const item of rawItems || []) {
      if (count >= limit) break;
      const mapped = mapInnertubeVideoNode(item, opts);
      if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
        videos.push(mapped.video);
        channelMap.set(mapped.channel.id, mapped.channel);
        count++;
      }
    }
  };

  try {
    const yt = await getInnertube();

    if (category === 'Live') {
      const liveSearch = await withTimeout(
        yt.search('live stream 24/7 lofi radio space news gaming coding', { features: ['live'] }),
        4500,
        'feed:live'
      );
      addMappedList(liveSearch.videos || liveSearch.results || [], {
        category: 'Live',
        forceLive: true,
        max: 16,
      });
    } else if (category === 'Members only') {
      // Fetch real UUMO members-only playlists from verified membership creators + playable streams
      const featuredMemberCreators: Array<{ id: string; name: string; handle: string }> = [
        { id: 'UCBJycsmduvYEL83R_U4JriQ', name: 'Marques Brownlee', handle: '@mkbhd' },
        { id: 'UCXuqSBlHAE6Xw-yeJA0Tunw', name: 'Linus Tech Tips', handle: '@LinusTechTips' },
      ];
      const fallbackPlayableSearch = await withTimeout(
        yt.search('Marques Brownlee Linus Tech Tips 4K review'),
        3500,
        'feed:members:playable'
      ).catch(() => null);
      const playablePool: Video[] = [];
      for (const item of fallbackPlayableSearch?.videos || fallbackPlayableSearch?.results || []) {
        const mapped = mapInnertubeVideoNode(item, { category: 'Tech' });
        if (mapped && !mapped.video.isMembersOnly) {
          playablePool.push(mapped.video);
        }
      }

      for (const creator of featuredMemberCreators) {
        const palette = getPaletteForId(creator.id);
        const baseCh: Channel = {
          id: creator.id,
          name: creator.name,
          handle: creator.handle,
          verified: true,
          subscribers: creator.id === 'UCBJycsmduvYEL83R_U4JriQ' ? 21400000 : 16600000,
          avatarBg: palette.bg,
          avatarText: creator.name.slice(0, 2).toUpperCase(),
          avatarAccent: palette.accent,
          bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
          description: `Official YouTube channel of ${creator.name}.`,
          joinedDate: 'YouTube Channel',
          totalViews: '',
          hasMembership: true,
        };
        const memData = await fetchChannelMembershipVideos(
          yt,
          baseCh,
          playablePool.filter((v) => v.channelId === creator.id)
        );
        if (memData.hasMembership) {
          channelMap.set(baseCh.id, baseCh);
          for (const mv of memData.memberVideos.slice(0, 8)) {
            if (!videos.some((v) => v.id === mv.id)) {
              videos.push(mv);
            }
          }
        }
      }
    } else if (category === 'All') {
      const [mainSettled, liveSettled, shortSettled] = await Promise.allSettled([
        withTimeout(yt.search(CATEGORY_SEARCH_QUERIES.All), 4500, 'feed:all:main'),
        withTimeout(yt.search('live stream 24/7 lofi space radio', { features: ['live'] }), 4000, 'feed:all:live'),
        withTimeout(yt.search('satisfying coffee keyboard tokyo woodworking #shorts', { duration: 'short' as any }), 4000, 'feed:all:shorts'),
      ]);

      if (mainSettled.status === 'fulfilled') {
        addMappedList(mainSettled.value.videos || mainSettled.value.results || [], {
          category: 'Tech',
          max: 12,
        });
      }
      if (liveSettled.status === 'fulfilled') {
        addMappedList(liveSettled.value.videos || liveSettled.value.results || [], {
          category: 'Live',
          forceLive: true,
          max: 3,
        });
      }
      if (shortSettled.status === 'fulfilled') {
        for (const sItem of (shortSettled.value.videos || shortSettled.value.results || []).slice(0, 10)) {
          const mappedShort = mapInnertubeShortNode(sItem);
          if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
            shorts.push(mappedShort.short);
            channelMap.set(mappedShort.channel.id, mappedShort.channel);
          }
        }
      }
    } else {
      const q = CATEGORY_SEARCH_QUERIES[category] || `${category} 4k video`;
      const topicRes = await withTimeout(yt.search(q), 4500, `feed:${category}`);
      addMappedList(topicRes.videos || topicRes.results || [], {
        category,
        max: 16,
      });
    }
  } catch {
    // Proceed to Tier 2/3 fallback
  }

  if (videos.length === 0) {
    const q =
      category === 'Live'
        ? 'live stream 24/7 lofi radio space news'
        : category === 'Members only'
        ? 'members only exclusive studio documentary'
        : CATEGORY_SEARCH_QUERIES[category] || `${category} 4k video`;

    const fallback = await fetchYouTubeHtmlFallback(q, {
      category: category === 'All' ? 'Tech' : category,
      forceLive: category === 'Live',
      forceMembersOnly: category === 'Members only',
      max: 14,
    });

    for (const v of fallback.videos) {
      if (!videos.some((existing) => existing.id === v.id)) {
        videos.push(v);
      }
    }
    for (const s of fallback.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) {
        shorts.push(s);
      }
    }
    for (const c of fallback.channels) {
      channelMap.set(c.id, c);
    }
  }

  if (category === 'All' && shorts.length === 0) {
    const shortFallback = await fetchYouTubeHtmlFallback(
      'satisfying coffee keyboard tokyo woodworking #shorts',
      { forceShort: true, max: 10 }
    );
    for (const s of shortFallback.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) {
        shorts.push(s);
      }
    }
    for (const c of shortFallback.channels) {
      channelMap.set(c.id, c);
    }
  }

  const payload = {
    videos,
    shorts,
    channels: Array.from(channelMap.values()),
  };
  if (videos.length > 0) {
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
  }
  res.json(payload);
});

// 2. GET /api/youtube/shorts
youtubeRouter.get('/shorts', async (req, res) => {
  const q = String(req.query.q || 'latte art mechanical keyboard tokyo rain woodworking physics #shorts');
  const cacheKey = `shorts:${q}`;
  const cached = getCached<{ shorts: ShortItem[]; channels: Channel[] }>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  const shorts: ShortItem[] = [];
  const channelMap = new Map<string, Channel>();

  try {
    const yt = await getInnertube();
    const shortRes = await withTimeout(yt.search(q, { duration: 'short' as any }), 4500, 'shorts');

    for (const item of (shortRes.videos || shortRes.results || []).slice(0, 14)) {
      const mapped = mapInnertubeShortNode(item);
      if (mapped && !shorts.some((s) => s.id === mapped.short.id)) {
        shorts.push(mapped.short);
        channelMap.set(mapped.channel.id, mapped.channel);
      }
    }
  } catch {
    // Proceed to Tier 2/3 fallback
  }

  if (shorts.length === 0) {
    const fallback = await fetchYouTubeHtmlFallback(q, { forceShort: true, max: 14 });
    for (const s of fallback.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) {
        shorts.push(s);
      }
    }
    for (const c of fallback.channels) {
      channelMap.set(c.id, c);
    }
  }

  const payload = { shorts, channels: Array.from(channelMap.values()) };
  if (shorts.length > 0) {
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
  }
  res.json(payload);
});

// 3. GET /api/youtube/search?q=...&filter=...
youtubeRouter.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const filter = String(req.query.filter || 'all').toLowerCase();
  if (!q) {
    res.json({ videos: [], shorts: [], channels: [], matchedChannels: [] });
    return;
  }

  const cacheKey = `search:v3:${q}:${filter}`;
  const cached = getCached<{
    videos: Video[];
    shorts: ShortItem[];
    channels: Channel[];
    matchedChannels: Channel[];
  }>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const matchedChannels: Channel[] = [];
  const channelMap = new Map<string, Channel>();

  const effectiveQuery =
    filter === 'members' ? `${q} members only exclusive` : filter === 'shorts' ? `${q} #shorts` : q;

  try {
    const yt = await getInnertube();
    const searchOptions: any = {};
    if (filter === 'live') searchOptions.features = ['live'];
    if (filter === 'shorts') searchOptions.duration = 'short';
    if (filter === 'long') searchOptions.duration = 'long';
    if (filter === 'channels') searchOptions.type = 'channel';

    // Run primary search + dedicated channel search in parallel when filter is 'all' or 'channels'
    const [primarySettled, channelSettled] = await Promise.allSettled([
      withTimeout(yt.search(effectiveQuery, searchOptions), 4500, 'search:primary'),
      filter === 'all'
        ? withTimeout(yt.search(q, { type: 'channel' as any }), 3500, 'search:channels')
        : Promise.resolve(null),
    ]);

    if (primarySettled.status === 'fulfilled' && primarySettled.value) {
      const searchRes = primarySettled.value;
      // Extract Channel nodes from searchRes.results first!
      for (const node of searchRes.results || []) {
        if ((node as any)?.type === 'Channel') {
          const ch = mapInnertubeChannelNode(node);
          if (ch && !matchedChannels.some((c) => c.id === ch.id)) {
            matchedChannels.push(ch);
            channelMap.set(ch.id, ch);
          }
        }
      }

      // Extract Video / Short nodes
      const rawItems = [...(searchRes.results || []), ...(searchRes.videos || [])];
      for (const item of rawItems) {
        if ((item as any)?.type === 'Channel') continue;
        if (filter === 'shorts') {
          if (shorts.length >= 20) continue;
          const s = mapInnertubeShortNode(item);
          if (s && !shorts.some((existing) => existing.id === s.short.id)) {
            shorts.push(s.short);
            if (!channelMap.has(s.channel.id)) channelMap.set(s.channel.id, s.channel);
          }
        } else if (filter !== 'channels') {
          if (videos.length >= 24) continue;
          const mapped = mapInnertubeVideoNode(item, {
            category: filter === 'live' ? 'Live' : filter === 'members' ? 'Members only' : 'Tech',
            forceLive: filter === 'live',
            forceMembersOnly: filter === 'members',
          });
          if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
            videos.push(mapped.video);
            if (!channelMap.has(mapped.channel.id)) {
              channelMap.set(mapped.channel.id, mapped.channel);
            }
          }
        }
      }
    }

    if (channelSettled.status === 'fulfilled' && channelSettled.value) {
      for (const node of channelSettled.value.results || []) {
        if ((node as any)?.type === 'Channel') {
          const ch = mapInnertubeChannelNode(node);
          if (ch && !matchedChannels.some((c) => c.id === ch.id)) {
            matchedChannels.push(ch);
            channelMap.set(ch.id, ch);
          }
        }
      }
    }
  } catch {
    // Proceed to Tier 2/3 fallback
  }

  if (
    (filter === 'shorts' && shorts.length === 0) ||
    (filter === 'channels' && matchedChannels.length === 0) ||
    (filter !== 'shorts' && filter !== 'channels' && videos.length === 0)
  ) {
    const fallback = await fetchYouTubeHtmlFallback(effectiveQuery, {
      category: filter === 'live' ? 'Live' : filter === 'members' ? 'Members only' : 'Tech',
      forceLive: filter === 'live',
      forceMembersOnly: filter === 'members',
      forceShort: filter === 'shorts',
      max: 20,
    });
    for (const ch of fallback.matchedChannels) {
      if (!matchedChannels.some((existing) => existing.id === ch.id)) {
        matchedChannels.push(ch);
        channelMap.set(ch.id, ch);
      }
    }
    for (const v of fallback.videos) {
      if (!videos.some((existing) => existing.id === v.id)) videos.push(v);
    }
    for (const s of fallback.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) shorts.push(s);
    }
    for (const c of fallback.channels) {
      if (!channelMap.has(c.id)) channelMap.set(c.id, c);
    }
  }

  // Sort matchedChannels so exact/prefix matches for query appear first, then by subscriber count
  const qLower = q.toLowerCase().replace(/^@/, '');
  matchedChannels.sort((a, b) => {
    const aExact =
      a.name.toLowerCase() === qLower ||
      a.handle.toLowerCase().replace(/^@/, '') === qLower;
    const bExact =
      b.name.toLowerCase() === qLower ||
      b.handle.toLowerCase().replace(/^@/, '') === qLower;
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;
    const aStarts =
      a.name.toLowerCase().startsWith(qLower) ||
      a.handle.toLowerCase().replace(/^@/, '').startsWith(qLower);
    const bStarts =
      b.name.toLowerCase().startsWith(qLower) ||
      b.handle.toLowerCase().replace(/^@/, '').startsWith(qLower);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;
    return b.subscribers - a.subscribers;
  });

  const topMatchedChannels = matchedChannels.slice(0, filter === 'channels' ? 12 : 4);

  // Keep every search result's exact video.id playable directly (never overwrite search results with unrelated pool videos)
  if (filter === 'members') {
    for (const v of videos) {
      if (!v.playableVideoId && isRealYouTubeId(v.id)) {
        v.playableVideoId = v.id;
      }
    }
  }

  const payload = {
    videos,
    shorts,
    channels: Array.from(channelMap.values()),
    matchedChannels: topMatchedChannels,
  };
  if (videos.length > 0 || shorts.length > 0 || topMatchedChannels.length > 0) {
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
  }
  res.json(payload);
});

// 4. GET /api/youtube/suggestions?q=...
youtubeRouter.get('/suggestions', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.json({ suggestions: [] });
    return;
  }
  try {
    const yt = await getInnertube();
    const suggestions = await withTimeout(yt.getSearchSuggestions(q), 2500, 'suggestions');
    setEdgeCacheHeaders(res, 120);
    res.json({ suggestions: Array.isArray(suggestions) ? suggestions.slice(0, 8) : [] });
  } catch {
    res.json({ suggestions: [] });
  }
});

// 5. GET /api/youtube/video/:id
youtubeRouter.get('/video/:id', async (req, res) => {
  const videoId = String(req.params.id || '').trim();
  if (!isRealYouTubeId(videoId)) {
    res.status(404).json({ error: 'Not a standard YouTube video ID' });
    return;
  }

  const cacheKey = `video:v3:${videoId}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  try {
    const yt = await getInnertube();
    const commentsWithTimeout = Promise.race([
      yt.getComments(videoId),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 650)),
    ]);
    const searchBadgesWithTimeout = Promise.race([
      yt.search(videoId).then((s) => {
        const match = (s.results || []).find(
          (r: any) => r?.id === videoId || r?.content_id === videoId
        ) as any;
        if (!match || !Array.isArray(match.badges)) return [] as string[];
        return match.badges
          .map((b: any) => (typeof b === 'string' ? b : b?.label || b?.tooltip || b?.text || ''))
          .filter(Boolean) as string[];
      }),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 1200)),
    ]).catch(() => [] as string[]);

    const maxResHeadWithTimeout = Promise.race([
      fetch(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`, { method: 'HEAD' }).then(
        (r) => r.ok
      ),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1000)),
    ]).catch(() => true);

    const sdResHeadWithTimeout = Promise.race([
      fetch(`https://i.ytimg.com/vi/${videoId}/sddefault.jpg`, { method: 'HEAD' }).then((r) => r.ok),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1000)),
    ]).catch(() => true);

    const [infoResult, commentsResult, detectedBadges, maxResOk, sdResOk] = await Promise.all([
      withTimeout(yt.getInfo(videoId), 4500, 'video:getInfo')
        .then((val) => ({ status: 'fulfilled' as const, value: val }))
        .catch((reason) => ({ status: 'rejected' as const, reason })),
      commentsWithTimeout
        .then((val) => ({ status: 'fulfilled' as const, value: val }))
        .catch(() => ({ status: 'rejected' as const, value: null })),
      searchBadgesWithTimeout,
      maxResHeadWithTimeout,
      sdResHeadWithTimeout,
    ]);

    if (infoResult.status !== 'fulfilled') {
      throw infoResult.reason;
    }

    const info = infoResult.value;
    const primary = info.primary_info;
    const secondary = info.secondary_info;

    const title = primary?.title?.toString?.() || info.basic_info?.title || 'YouTube Video';
    const viewText =
      primary?.view_count?.view_count?.toString?.() ||
      primary?.view_count?.short_view_count?.toString?.() ||
      '';
    const views = parseCompactNumberString(viewText) || info.basic_info?.view_count || 0;
    const isLive = Boolean(
      info.basic_info?.is_live || /watching/i.test(viewText) || primary?.view_count?.is_live
    );

    const published =
      primary?.relative_date?.toString?.() ||
      primary?.published?.toString?.() ||
      (isLive ? 'Streaming live now' : 'Recently');

    const description =
      secondary?.description?.toString?.() || info.basic_info?.short_description || `${title}`;

    const chapters = extractChaptersFromDescription(description);

    const ownerAuthor = secondary?.owner?.author;
    const ownerName = ownerAuthor?.name?.toString?.() || info.basic_info?.author || 'YouTube Creator';
    const ownerId =
      ownerAuthor?.endpoint?.payload?.browseId ||
      ownerAuthor?.id ||
      info.basic_info?.channel_id ||
      `ch_${videoId}`;
    const ownerAvatar = normalizeMediaUrl(ownerAuthor?.thumbnails?.[0]?.url);
    const ownerVerified = Boolean(ownerAuthor?.is_verified || ownerAuthor?.is_verified_artist);
    const subCountText = secondary?.owner?.subscriber_count?.toString?.() || '';
    const subscribers = parseCompactNumberString(subCountText) || 0;
    const canonicalHandle =
      ownerAuthor?.endpoint?.payload?.canonicalBaseUrl?.replace(/^\//, '') ||
      `@${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`;

    const palette = getPaletteForId(ownerId);
    const initials =
      ownerName
        .split(/\s+/)
        .slice(0, 2)
        .map((w: string) => w[0] || '')
        .join('')
        .toUpperCase() || 'YT';

    const channel: Channel = {
      id: ownerId,
      name: ownerName,
      handle: canonicalHandle.startsWith('@') ? canonicalHandle : `@${canonicalHandle}`,
      verified: ownerVerified,
      subscribers,
      avatarUrl: ownerAvatar,
      avatarBg: palette.bg,
      avatarText: initials,
      avatarAccent: palette.accent,
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description: description.slice(0, 220),
      joinedDate: 'YouTube Channel',
      totalViews: views > 0 ? `${formatCompactCount(views * 10)} views` : '',
    };

    const availableQualities = deriveAvailableQualities({
      badges: detectedBadges,
      title,
      description,
      maxResOk,
      sdResOk,
    });
    const topQuality = getQualityOptionByCode(availableQualities[0], availableQualities);
    const highResThumb = maxResOk
      ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
      : sdResOk
      ? `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const video: Video = {
      id: videoId,
      title,
      channelId: ownerId,
      channelName: ownerName,
      channelAvatar: ownerAvatar,
      channelVerified: ownerVerified,
      thumbnail: highResThumb,
      durationSeconds: info.basic_info?.duration || 0,
      views,
      liveViewers: isLive ? views : undefined,
      uploadedAt: published,
      uploadedTimestamp: Date.now(),
      category: isLive ? 'Live' : 'Tech',
      tags: ['youtube', ownerName.toLowerCase().split(' ')[0] || 'video'],
      description,
      likes: info.basic_info?.like_count || 0,
      chapters: chapters.length > 0 ? chapters : [],
      captions: [title],
      isLive,
      badges: detectedBadges.length > 0 ? detectedBadges : undefined,
      availableQualities,
      maxQualityLabel: topQuality.badge ? `${topQuality.label} ${topQuality.badge}` : topQuality.label,
    };

    const relatedVideos: Video[] = [];
    const relatedChannels: Channel[] = [channel];

    for (const relItem of (info.watch_next_feed || []).slice(0, 14)) {
      const mappedRel = mapInnertubeVideoNode(relItem);
      if (
        mappedRel &&
        mappedRel.video.id !== videoId &&
        !relatedVideos.some((r) => r.id === mappedRel.video.id)
      ) {
        relatedVideos.push(mappedRel.video);
        if (!relatedChannels.some((c) => c.id === mappedRel.channel.id)) {
          relatedChannels.push(mappedRel.channel);
        }
      }
    }

    const comments: CommentItem[] = [];
    if (commentsResult.status === 'fulfilled' && commentsResult.value?.contents) {
      let idx = 0;
      for (const thread of commentsResult.value.contents.slice(0, 15) as any[]) {
        const c = thread?.comment;
        const text = c?.content?.toString?.()?.trim();
        if (!text) continue;
        const cAuthor = c?.author?.name?.toString?.() || '@youtube_viewer';
        const cAvatar = normalizeMediaUrl(c?.author?.thumbnails?.[0]?.url);
        const likeStr = c?.vote_count?.toString?.() || '0';
        comments.push({
          id: c?.comment_id || `yt_cmt_${videoId}_${idx}`,
          videoId,
          authorName: cAuthor.replace(/^@/, ''),
          authorHandle: cAuthor.startsWith('@')
            ? cAuthor
            : `@${cAuthor.toLowerCase().replace(/\s+/g, '')}`,
          authorAvatar: cAvatar,
          authorColor: CHAT_COLORS[idx % CHAT_COLORS.length],
          text,
          timeAgo: c?.published_time?.toString?.() || 'Recently',
          timestamp: Date.now() - idx * 60000,
          likes: parseCompactNumberString(likeStr),
          isPinned: Boolean(c?.is_pinned),
          isHearted: Boolean(c?.is_hearted),
          isMember: Boolean(c?.is_member),
          replies: [],
        });
        idx++;
      }
    }

    const videoPageHasJoinButton = detectYouTubeJoinSignal((info as any)?.page);
    if (!channel.id.startsWith('UC') && ownerName && ownerName !== 'YouTube Creator') {
      try {
        const resolved = await resolveCanonicalChannelId(yt, channel.id, ownerName);
        if (resolved.channelId.startsWith('UC')) {
          channel.id = resolved.channelId;
          video.channelId = resolved.channelId;
        }
      } catch {
        // Keep existing channel.id
      }
    }

    const [liveChatMessages, membershipData] = await Promise.all([
      isLive ? collectRealLiveChat(info, 10, 450) : Promise.resolve([]),
      fetchChannelMembershipVideos(
        yt,
        channel,
        relatedVideos.filter((rv) => !rv.isMembersOnly),
        undefined,
        videoPageHasJoinButton
      ),
    ]);

    channel.hasMembership = Boolean(videoPageHasJoinButton || membershipData.hasMembership);

    const playabilityStatus = (info as any)?.playability_status?.status;
    const offerId = (info as any)?.playability_status?.error_screen?.offer_id;
    const isInMemberPlaylist = membershipData.memberVideos.some((mv) => mv.id === videoId);
    const isActuallyLocked =
      offerId === 'sponsors_only_video' ||
      playabilityStatus === 'UNPLAYABLE';
    const isLockedMemberVideo = isActuallyLocked || isInMemberPlaylist;

    if (isLockedMemberVideo) {
      video.isMembersOnly = true;
      video.memberTier = 'Free Member Access';
      video.badges = Array.from(new Set([...(video.badges || []), 'Members only']));
      channel.hasMembership = true;
      const matchedMemberEntry = membershipData.memberVideos.find((mv) => mv.id === videoId);
      if (video.durationSeconds <= 0 && matchedMemberEntry && matchedMemberEntry.durationSeconds > 0) {
        video.durationSeconds = matchedMemberEntry.durationSeconds;
      }

      if (!isActuallyLocked && playabilityStatus === 'OK') {
        // Video is publicly playable directly under its own ID
        video.playableVideoId = videoId;
      } else {
        // Locked by YouTube (UNPLAYABLE / sponsors_only_video): search for an exact title + creator public version first,
        // otherwise pick the best matching public upload from the SAME creator's channel (never unrelated pool videos when channel uploads exist)
        const titleSearchMatches: Video[] = [];
        try {
          const matchSearch = await withTimeout(
            yt.search(`${title} ${ownerName}`.trim()),
            2200,
            'video:member:match'
          );
          for (const item of (matchSearch.results || matchSearch.videos || []).slice(0, 10)) {
            const mappedMatch = mapInnertubeVideoNode(item, { category: video.category });
            if (
              mappedMatch &&
              mappedMatch.video.id !== videoId &&
              !mappedMatch.video.isMembersOnly &&
              !mappedMatch.video.isLive &&
              !mappedMatch.video.isUpcoming
            ) {
              titleSearchMatches.push(mappedMatch.video);
            }
          }
        } catch {
          // Proceed with channel uploads & related candidates
        }

        const strongTitleHit = titleSearchMatches.find(
          (cand) =>
            cand.channelId === channel.id &&
            titleSimilarityScore(title, cand.title) >= 0.45
        ) || titleSearchMatches.find(
          (cand) => titleSimilarityScore(title, cand.title) >= 0.65
        );

        const sameChannelPool = [
          ...membershipData.channelPublicVideos,
          ...titleSearchMatches.filter((cand) => cand.channelId === channel.id),
          ...relatedVideos.filter((rv) => rv.channelId === channel.id && !rv.isMembersOnly),
        ];

        video.playableVideoId =
          strongTitleHit?.id ||
          (matchedMemberEntry?.playableVideoId &&
          matchedMemberEntry.playableVideoId !== videoId &&
          isRealYouTubeId(matchedMemberEntry.playableVideoId)
            ? matchedMemberEntry.playableVideoId
            : undefined) ||
          resolvePlayableStreamId(
            { ...video, playableVideoId: undefined },
            sameChannelPool.length > 0
              ? sameChannelPool
              : [...titleSearchMatches, ...relatedVideos]
          );
      }
    }

    const payload = {
      video,
      channel,
      relatedVideos,
      relatedChannels,
      memberVideos: membershipData.memberVideos,
      comments,
      liveChatMessages,
    };
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
    res.json(payload);
    return;
  } catch {
    // Tier 2/3 fallback: YouTube oEmbed + channel search resolution + related search
  }

  try {
    const oembedResp = await withTimeout(
      fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`, {
        headers: BROWSER_HEADERS,
      }),
      3500,
      'video:oembed'
    );
    if (oembedResp.ok) {
      const oembed = (await oembedResp.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
        thumbnail_url?: string;
      };
      const title = oembed.title || 'YouTube Video';
      const ownerName = oembed.author_name || 'YouTube Creator';
      let ownerId = `ch_${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
      let ownerAvatar: string | undefined;
      let ownerVerified = false;
      let ownerSubs = 0;

      // Try to extract handle or channel ID from author_url or Piped search
      if (oembed.author_url) {
        const chMatch = oembed.author_url.match(/\/channel\/([^/?#]+)/);
        if (chMatch?.[1]) ownerId = chMatch[1];
      }
      if (!ownerId.startsWith('UC')) {
        const chRes = await fetchPipedSearch(ownerName, { pipedFilter: 'channels', max: 2 });
        if (chRes.matchedChannels[0]) {
          ownerId = chRes.matchedChannels[0].id;
          ownerAvatar = chRes.matchedChannels[0].avatarUrl;
          ownerVerified = chRes.matchedChannels[0].verified;
          ownerSubs = chRes.matchedChannels[0].subscribers;
        }
      }

      const palette = getPaletteForId(ownerId);
      const initials =
        ownerName
          .split(/\s+/)
          .slice(0, 2)
          .map((w: string) => w[0] || '')
          .join('')
          .toUpperCase() || 'YT';

      const channel: Channel = {
        id: ownerId,
        name: ownerName,
        handle: `@${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`,
        verified: ownerVerified,
        subscribers: ownerSubs,
        avatarUrl: ownerAvatar,
        avatarBg: palette.bg,
        avatarText: initials,
        avatarAccent: palette.accent,
        bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
        description: '',
        joinedDate: 'YouTube Channel',
        totalViews: '',
      };

      const video: Video = {
        id: videoId,
        title,
        channelId: ownerId,
        channelName: ownerName,
        channelAvatar: ownerAvatar,
        channelVerified: ownerVerified,
        thumbnail: oembed.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        durationSeconds: 0,
        views: 0,
        uploadedAt: 'Recently',
        uploadedTimestamp: Date.now(),
        category: 'Tech',
        tags: ['youtube', ownerName.toLowerCase().split(' ')[0] || 'video'],
        description: title,
        likes: 0,
        chapters: [],
        captions: [title],
        isLive: false,
      };

      const rel = await fetchYouTubeHtmlFallback(title, { category: 'Tech', max: 12 });
      const relatedVideos = rel.videos.filter((v) => v.id !== videoId);
      const relatedChannels = [channel, ...rel.channels];

      const payload = {
        video,
        channel,
        relatedVideos,
        relatedChannels,
        comments: [],
        liveChatMessages: [],
      };
      setCached(cacheKey, payload);
      setEdgeCacheHeaders(res, 180);
      res.json(payload);
      return;
    }
  } catch {
    // Ignore oEmbed failure
  }

  res.status(404).json({ error: 'Unable to load video metadata' });
});

// 6. GET /api/youtube/livechat/:id
youtubeRouter.get('/livechat/:id', async (req, res) => {
  const videoId = String(req.params.id || '').trim();
  if (!isRealYouTubeId(videoId)) {
    res.json({ messages: [] });
    return;
  }
  try {
    const yt = await getInnertube();
    const info = await withTimeout(yt.getInfo(videoId), 4000, 'livechat:getInfo');
    const messages = await collectRealLiveChat(info, 15, 2000);
    res.json({ messages });
  } catch {
    res.json({ messages: [] });
  }
});

// 7. GET /api/youtube/channel/:id
youtubeRouter.get('/channel/:id', async (req, res) => {
  const rawChannelId = String(req.params.id || '').trim();
  const nameHint = typeof req.query.name === 'string' ? req.query.name.trim() : undefined;

  if (!rawChannelId || rawChannelId === 'ch_local') {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }

  const cacheKey = `channel:v3:${rawChannelId}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  try {
    const yt = await getInnertube();
    const { channelId, fallbackChannel } = await resolveCanonicalChannelId(
      yt,
      rawChannelId,
      nameHint
    );

    const ch = await withTimeout(yt.getChannel(channelId), 4800, 'channel:getChannel');

    const name = ch.metadata?.title || fallbackChannel?.name || nameHint || 'YouTube Channel';
    const avatarUrl =
      normalizeMediaUrl(ch.metadata?.avatar?.[0]?.url) || fallbackChannel?.avatarUrl;
    let description = ch.metadata?.description || fallbackChannel?.description || '';

    const palette = getPaletteForId(channelId);
    const initials =
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((w: string) => w[0] || '')
        .join('')
        .toUpperCase() || 'YT';

    let subCount = fallbackChannel?.subscribers || 0;
    let handle =
      ch.metadata?.vanity_channel_url?.split('/').pop() ||
      fallbackChannel?.handle ||
      `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'channel'}`;
    let videoCountText: string | undefined = fallbackChannel?.videoCountText;
    let bannerUrl: string | undefined;

    const headerAny = ch.header as any;
    if (headerAny?.content?.banner?.image?.[0]?.url) {
      bannerUrl = normalizeMediaUrl(headerAny.content.banner.image[0].url);
    } else if (headerAny?.banner?.[0]?.url) {
      bannerUrl = normalizeMediaUrl(headerAny.banner[0].url);
    }

    if (headerAny?.subscribers?.text) {
      subCount = parseCompactNumberString(headerAny.subscribers.text) || subCount;
    }
    if (headerAny?.content?.metadata?.metadata_rows) {
      for (const row of headerAny.content.metadata.metadata_rows) {
        for (const part of row?.metadata_parts || []) {
          const txt = part?.text?.text || part?.text?.toString?.() || '';
          if (txt.startsWith('@')) {
            handle = txt.trim();
          } else if (/subscriber/i.test(txt)) {
            subCount = parseCompactNumberString(txt) || subCount;
          } else if (/video/i.test(txt)) {
            videoCountText = txt.trim();
          }
        }
      }
    }

    if (!handle.startsWith('@')) {
      handle = `@${handle}`;
    }

    // Fetch Videos, Shorts, Live Streams, Playlists, and About in parallel
    const [videosSettled, shortsSettled, liveSettled, playlistsSettled, aboutSettled] =
      await Promise.allSettled([
        withTimeout(ch.getVideos(), 4200, 'channel:getVideos'),
        withTimeout(ch.getShorts(), 3800, 'channel:getShorts'),
        withTimeout(ch.getLiveStreams(), 3800, 'channel:getLiveStreams'),
        withTimeout(ch.getPlaylists(), 3800, 'channel:getPlaylists'),
        withTimeout(ch.getAbout(), 3200, 'channel:getAbout'),
      ]);

    let joinedDate = 'YouTube Channel';
    let totalViews = '';
    let country: string | undefined;
    let canonicalUrl: string | undefined = ch.metadata?.url_canonical || ch.metadata?.vanity_channel_url;
    const links: ChannelLink[] = [];

    if (aboutSettled.status === 'fulfilled' && aboutSettled.value) {
      const aboutMeta = (aboutSettled.value as any)?.metadata;
      if (aboutMeta) {
        if (typeof aboutMeta.description === 'string' && aboutMeta.description.trim()) {
          description = aboutMeta.description.trim();
        }
        if (typeof aboutMeta.subscriber_count === 'string' && /subscriber/i.test(aboutMeta.subscriber_count)) {
          subCount = parseCompactNumberString(aboutMeta.subscriber_count) || subCount;
        }
        if (typeof aboutMeta.video_count === 'string' && aboutMeta.video_count.trim()) {
          videoCountText = aboutMeta.video_count.trim();
        }
        if (typeof aboutMeta.view_count === 'string' && aboutMeta.view_count.trim()) {
          totalViews = aboutMeta.view_count.trim();
        }
        const jText = aboutMeta.joined_date?.text || aboutMeta.joined_date?.toString?.();
        if (jText) {
          joinedDate = String(jText).trim();
        }
        if (typeof aboutMeta.country === 'string' && aboutMeta.country.trim()) {
          country = aboutMeta.country.trim();
        }
        if (typeof aboutMeta.canonical_channel_url === 'string' && aboutMeta.canonical_channel_url.trim()) {
          canonicalUrl = aboutMeta.canonical_channel_url.trim();
        }
        if (Array.isArray(aboutMeta.links)) {
          for (const l of aboutMeta.links.slice(0, 8)) {
            const lTitle = l?.title?.text || l?.title?.toString?.() || '';
            const lUrl = l?.link?.text || l?.link?.toString?.() || '';
            if (lTitle && lUrl) {
              links.push({ title: String(lTitle).trim(), url: String(lUrl).trim() });
            }
          }
        }
      }
    }

    const channel: Channel = {
      id: channelId,
      name,
      handle,
      verified: true,
      subscribers: subCount,
      avatarUrl,
      bannerUrl,
      avatarBg: palette.bg,
      avatarText: initials,
      avatarAccent: palette.accent,
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description,
      joinedDate,
      totalViews,
      videoCountText,
      country,
      canonicalUrl,
      links: links.length > 0 ? links : undefined,
    };

    const videos: Video[] = [];
    let hasMoreVideos = false;
    let nextPage: number | null = null;

    if (videosSettled.status === 'fulfilled' && videosSettled.value) {
      const vFeed = videosSettled.value as any;
      for (const vItem of vFeed.videos || []) {
        const mapped = mapInnertubeVideoNode(vItem, { channel, category: 'Tech' });
        if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
          videos.push(mapped.video);
        }
      }
      if (vFeed.has_continuation) {
        hasMoreVideos = true;
        nextPage = 2;
        channelVideoFeedCache.set(`${channelId}:p2`, {
          feed: vFeed,
          channel,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
    }

    // Fallback to channel's actual Uploads playlist (UU + channelId.slice(2)) if Videos tab returned 0 items
    if (videos.length === 0 && channelId.startsWith('UC')) {
      try {
        const uploadsPlaylistId = `UU${channelId.slice(2)}`;
        const pl = await withTimeout(yt.getPlaylist(uploadsPlaylistId), 4000, 'channel:uploadsPlaylist');
        for (const vItem of pl.videos || []) {
          const mapped = mapInnertubeVideoNode(vItem, { channel, category: 'Tech' });
          if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
            videos.push(mapped.video);
          }
        }
        if (pl.has_continuation) {
          hasMoreVideos = true;
          nextPage = 2;
          channelVideoFeedCache.set(`${channelId}:p2`, {
            feed: pl,
            channel,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
        }
      } catch {
        // Ignore uploads playlist fallback error
      }
    }

    const shorts: ShortItem[] = [];
    if (shortsSettled.status === 'fulfilled' && shortsSettled.value) {
      const sFeed = shortsSettled.value as any;
      for (const sItem of (sFeed.videos || []).slice(0, 48)) {
        const mappedShort = mapInnertubeShortNode(sItem, channel);
        if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
          shorts.push(mappedShort.short);
        }
      }
    }

    const liveVideos: Video[] = [];
    if (liveSettled.status === 'fulfilled' && liveSettled.value) {
      const lFeed = liveSettled.value as any;
      for (const lItem of (lFeed.videos || []).slice(0, 30)) {
        const mappedLive = mapInnertubeVideoNode(lItem, {
          channel,
          category: 'Live',
          forcePastLive: true,
        });
        if (mappedLive && !liveVideos.some((v) => v.id === mappedLive.video.id)) {
          liveVideos.push(mappedLive.video);
        }
      }
    }

    const playlists: ChannelPlaylist[] = [];
    if (playlistsSettled.status === 'fulfilled' && playlistsSettled.value) {
      const pFeed = playlistsSettled.value as any;
      const rawPlaylists = pFeed.playlists || pFeed.items || [];
      for (const pItem of rawPlaylists.slice(0, 30)) {
        const mappedPl = mapInnertubePlaylistNode(pItem, channel);
        if (mappedPl && !playlists.some((p) => p.id === mappedPl.id)) {
          playlists.push(mappedPl);
        }
      }
    }

    const membershipData = await fetchChannelMembershipVideos(
      yt,
      channel,
      videos.filter((v) => !v.isMembersOnly),
      ch
    );
    channel.hasMembership = Boolean(
      detectYouTubeJoinSignal(ch.header) ||
        detectYouTubeJoinSignal((ch as any).page) ||
        membershipData.hasMembership ||
        videos.some((v) => Boolean(v.isMembersOnly)) ||
        liveVideos.some((v) => Boolean(v.isMembersOnly))
    );

    const payload = {
      channel,
      videos,
      shorts,
      liveVideos,
      playlists,
      memberVideos: membershipData.memberVideos,
      hasMoreVideos,
      nextPage,
    };
    setCached(cacheKey, payload);
    if (channelId !== rawChannelId) {
      setCached(`channel:v3:${channelId}`, payload);
    }
    setEdgeCacheHeaders(res, 300);
    res.json(payload);
    return;
  } catch {
    // Proceed to Piped channel fallback
  }

  const fallbackData = await fetchClientChannelFallback(rawChannelId, nameHint);
  if (fallbackData) {
    setCached(cacheKey, fallbackData);
    setEdgeCacheHeaders(res, 180);
    res.json(fallbackData);
    return;
  }

  res.status(404).json({ error: 'Failed to load channel profile' });
});

// 8. GET /api/youtube/channel/:id/videos?page=N (Paginated Channel Uploads)
youtubeRouter.get('/channel/:id/videos', async (req, res) => {
  const channelId = String(req.params.id || '').trim();
  const page = Math.max(2, Number.parseInt(String(req.query.page || '2'), 10) || 2);

  if (!channelId) {
    res.status(400).json({ videos: [], hasMoreVideos: false, nextPage: null });
    return;
  }

  const pageCacheKey = `channel:videos:${channelId}:p${page}`;
  const cachedPage = getCached<{
    videos: Video[];
    hasMoreVideos: boolean;
    nextPage: number | null;
  }>(pageCacheKey);
  if (cachedPage) {
    setEdgeCacheHeaders(res, 300);
    res.json(cachedPage);
    return;
  }

  try {
    const cachedFeedEntry = channelVideoFeedCache.get(`${channelId}:p${page}`);
    let currentFeed: any = null;
    let channelObj: Channel | undefined = cachedFeedEntry?.channel;

    if (cachedFeedEntry && Date.now() < cachedFeedEntry.expiresAt) {
      currentFeed = await withTimeout(
        cachedFeedEntry.feed.getContinuation(),
        4500,
        `channel:videos:p${page}`
      );
    } else {
      // Cold serverless instance: initialize from ch.getVideos() and advance to requested page
      const yt = await getInnertube();
      const ch = await withTimeout(yt.getChannel(channelId), 4500, 'channel:coldGetChannel');
      const name = ch.metadata?.title || 'YouTube Channel';
      const avatarUrl = normalizeMediaUrl(ch.metadata?.avatar?.[0]?.url);
      const palette = getPaletteForId(channelId);
      channelObj = {
        id: channelId,
        name,
        handle:
          ch.metadata?.vanity_channel_url?.split('/').pop() ||
          `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}`,
        verified: true,
        subscribers: 0,
        avatarUrl,
        avatarBg: palette.bg,
        avatarText: name.slice(0, 2).toUpperCase(),
        avatarAccent: palette.accent,
        bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
        description: ch.metadata?.description || '',
        joinedDate: 'YouTube Channel',
        totalViews: '',
      };

      let feed: any = await withTimeout(ch.getVideos(), 4200, 'channel:coldGetVideos');
      let step = 1;
      while (step < page && feed?.has_continuation) {
        feed = await withTimeout(feed.getContinuation(), 4200, `channel:step:${step + 1}`);
        step++;
      }
      currentFeed = step === page ? feed : null;
    }

    if (currentFeed) {
      const videos: Video[] = [];
      for (const vItem of currentFeed.videos || []) {
        const mapped = mapInnertubeVideoNode(vItem, {
          channel: channelObj,
          category: 'Tech',
        });
        if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
          videos.push(mapped.video);
        }
      }

      const hasMoreVideos = Boolean(currentFeed.has_continuation && videos.length > 0);
      const nextPage = hasMoreVideos ? page + 1 : null;

      if (hasMoreVideos && channelObj) {
        channelVideoFeedCache.set(`${channelId}:p${page + 1}`, {
          feed: currentFeed,
          channel: channelObj,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }

      const payload = { videos, hasMoreVideos, nextPage };
      setCached(pageCacheKey, payload);
      setEdgeCacheHeaders(res, 300);
      res.json(payload);
      return;
    }
  } catch {
    // Ignore continuation error
  }

  res.json({ videos: [], hasMoreVideos: false, nextPage: null });
});

// 9. App-Level Simulated Subscription & Membership Per-Account Store
const USER_STATE_STORE_PATH = path.resolve(process.cwd(), '.user_subscriptions_store.json');
const userAccountStateMap = new Map<string, UserSubscriptionAccountState>();

function loadPersistedAccountStore(): void {
  try {
    if (fs.existsSync(USER_STATE_STORE_PATH)) {
      const raw = fs.readFileSync(USER_STATE_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [accId, state] of Object.entries(parsed)) {
          if (state && typeof state === 'object') {
            userAccountStateMap.set(accId, state as UserSubscriptionAccountState);
          }
        }
      }
    }
  } catch {
    // Ignore read errors in read-only or ephemeral environments
  }
}

function flushPersistedAccountStore(): void {
  try {
    const serializable: Record<string, UserSubscriptionAccountState> = {};
    for (const [accId, state] of userAccountStateMap.entries()) {
      serializable[accId] = state;
    }
    fs.writeFileSync(USER_STATE_STORE_PATH, JSON.stringify(serializable, null, 2), 'utf8');
  } catch {
    // Ignore write errors in read-only serverless environments
  }
}

loadPersistedAccountStore();

function getOrCreateAccountState(rawAccountId?: string): UserSubscriptionAccountState {
  const accountId = String(rawAccountId || 'local_device').trim().toLowerCase() || 'local_device';
  const existing = userAccountStateMap.get(accountId);
  if (existing) {
    return {
      accountId,
      subscribedIds: Array.isArray(existing.subscribedIds) ? Array.from(new Set(existing.subscribedIds)) : [],
      subscribedChannelsMap: existing.subscribedChannelsMap && typeof existing.subscribedChannelsMap === 'object' ? existing.subscribedChannelsMap : {},
      notificationPrefs: existing.notificationPrefs && typeof existing.notificationPrefs === 'object' ? existing.notificationPrefs : {},
      joinedChannelIds: Array.isArray(existing.joinedChannelIds) ? Array.from(new Set(existing.joinedChannelIds)) : [],
      joinedChannelsMap: existing.joinedChannelsMap && typeof existing.joinedChannelsMap === 'object' ? existing.joinedChannelsMap : {},
      joinedTierMap: existing.joinedTierMap && typeof existing.joinedTierMap === 'object' ? existing.joinedTierMap : {},
      viewedVideoIds: Array.isArray(existing.viewedVideoIds) ? Array.from(new Set(existing.viewedVideoIds)) : [],
      acknowledgedChannelAt: existing.acknowledgedChannelAt && typeof existing.acknowledgedChannelAt === 'object' ? existing.acknowledgedChannelAt : {},
      updatedAt: existing.updatedAt || Date.now(),
    };
  }
  const initial: UserSubscriptionAccountState = {
    accountId,
    subscribedIds: [],
    subscribedChannelsMap: {},
    notificationPrefs: {},
    joinedChannelIds: [],
    joinedChannelsMap: {},
    joinedTierMap: {},
    viewedVideoIds: [],
    acknowledgedChannelAt: {},
    updatedAt: Date.now(),
  };
  userAccountStateMap.set(accountId, initial);
  return initial;
}

// GET /api/youtube/user-state?accountId=...
youtubeRouter.get('/user-state', (req, res) => {
  const accountId = String(req.query.accountId || 'local_device').trim().toLowerCase();
  const state = getOrCreateAccountState(accountId);
  res.json({ ok: true, state });
});

// POST /api/youtube/user-state
youtubeRouter.post('/user-state', (req, res) => {
  const accountId = String(req.body?.accountId || 'local_device').trim().toLowerCase();
  const current = getOrCreateAccountState(accountId);
  const incoming = req.body?.state && typeof req.body.state === 'object' ? req.body.state : req.body;

  const nextState: UserSubscriptionAccountState = {
    accountId,
    subscribedIds: Array.isArray(incoming?.subscribedIds)
      ? Array.from(new Set<string>(incoming.subscribedIds.map(String).filter(Boolean)))
      : current.subscribedIds,
    subscribedChannelsMap:
      incoming?.subscribedChannelsMap && typeof incoming.subscribedChannelsMap === 'object'
        ? { ...current.subscribedChannelsMap, ...incoming.subscribedChannelsMap }
        : current.subscribedChannelsMap,
    notificationPrefs:
      incoming?.notificationPrefs && typeof incoming.notificationPrefs === 'object'
        ? { ...current.notificationPrefs, ...incoming.notificationPrefs }
        : current.notificationPrefs,
    joinedChannelIds: Array.isArray(incoming?.joinedChannelIds)
      ? Array.from(new Set<string>(incoming.joinedChannelIds.map(String).filter(Boolean)))
      : current.joinedChannelIds,
    joinedChannelsMap:
      incoming?.joinedChannelsMap && typeof incoming.joinedChannelsMap === 'object'
        ? { ...current.joinedChannelsMap, ...incoming.joinedChannelsMap }
        : current.joinedChannelsMap,
    joinedTierMap:
      incoming?.joinedTierMap && typeof incoming.joinedTierMap === 'object'
        ? { ...current.joinedTierMap, ...incoming.joinedTierMap }
        : current.joinedTierMap,
    viewedVideoIds: Array.isArray(incoming?.viewedVideoIds)
      ? Array.from(new Set<string>(incoming.viewedVideoIds.map(String).filter(Boolean))).slice(0, 500)
      : current.viewedVideoIds,
    acknowledgedChannelAt:
      incoming?.acknowledgedChannelAt && typeof incoming.acknowledgedChannelAt === 'object'
        ? { ...current.acknowledgedChannelAt, ...incoming.acknowledgedChannelAt }
        : current.acknowledgedChannelAt,
    updatedAt: Date.now(),
  };

  userAccountStateMap.set(accountId, nextState);
  flushPersistedAccountStore();
  res.json({ ok: true, state: nextState });
});

// POST /api/youtube/subscribe (Simulated App-Level Subscription — Never Calls YouTube Data API v3 or OAuth)
youtubeRouter.post('/subscribe', (req, res) => {
  const accountId = String(req.body?.accountId || 'local_device').trim().toLowerCase();
  const channelId = String(req.body?.channelId || '').trim();
  const action = req.body?.action === 'unsubscribe'
    ? 'unsubscribe'
    : req.body?.action === 'notification'
    ? 'notification'
    : 'subscribe';
  const notificationPref: SubscriptionNotificationPref =
    req.body?.notificationPref === 'all' || req.body?.notificationPref === 'none' || req.body?.notificationPref === 'personalized'
      ? req.body.notificationPref
      : 'personalized';
  const channelSnapshot = req.body?.channel && typeof req.body.channel === 'object' ? (req.body.channel as Channel) : undefined;

  if (!channelId) {
    res.status(400).json({ ok: false, error: 'Missing channelId' });
    return;
  }

  const current = getOrCreateAccountState(accountId);
  let subscribedIds = [...current.subscribedIds];
  const subscribedChannelsMap = { ...current.subscribedChannelsMap };
  const notificationPrefs = { ...current.notificationPrefs };

  if (channelSnapshot && channelSnapshot.id === channelId) {
    const existingCh = subscribedChannelsMap[channelId];
    subscribedChannelsMap[channelId] = existingCh
      ? {
          ...existingCh,
          ...channelSnapshot,
          subscribers: channelSnapshot.subscribers > 0 ? channelSnapshot.subscribers : existingCh.subscribers,
        }
      : channelSnapshot;
  }

  if (action === 'unsubscribe') {
    subscribedIds = subscribedIds.filter((id) => id !== channelId);
  } else if (action === 'subscribe') {
    if (!subscribedIds.includes(channelId)) {
      subscribedIds.unshift(channelId);
    }
    if (!notificationPrefs[channelId]) {
      notificationPrefs[channelId] = notificationPref;
    }
  } else if (action === 'notification') {
    notificationPrefs[channelId] = notificationPref;
  }

  const nextState: UserSubscriptionAccountState = {
    ...current,
    subscribedIds: Array.from(new Set(subscribedIds)),
    subscribedChannelsMap,
    notificationPrefs,
    updatedAt: Date.now(),
  };

  userAccountStateMap.set(accountId, nextState);
  flushPersistedAccountStore();

  res.json({
    ok: true,
    subscribed: nextState.subscribedIds.includes(channelId),
    notificationPref: nextState.notificationPrefs[channelId] || 'personalized',
    state: nextState,
  });
});

// POST /api/youtube/membership (Simulated App-Level Membership — 100% Independent of Subscribe)
youtubeRouter.post('/membership', (req, res) => {
  const accountId = String(req.body?.accountId || 'local_device').trim().toLowerCase();
  const channelId = String(req.body?.channelId || '').trim();
  const action = req.body?.action === 'leave' ? 'leave' : 'join';
  const tier = String(req.body?.tier || 'Core Insider').trim() || 'Core Insider';
  const channelSnapshot = req.body?.channel && typeof req.body.channel === 'object' ? (req.body.channel as Channel) : undefined;

  if (!channelId) {
    res.status(400).json({ ok: false, error: 'Missing channelId' });
    return;
  }

  const current = getOrCreateAccountState(accountId);
  let joinedChannelIds = [...current.joinedChannelIds];
  const joinedChannelsMap = { ...current.joinedChannelsMap };
  const joinedTierMap = { ...current.joinedTierMap };

  if (channelSnapshot && channelSnapshot.id === channelId) {
    const existingCh = joinedChannelsMap[channelId];
    joinedChannelsMap[channelId] = existingCh
      ? {
          ...existingCh,
          ...channelSnapshot,
          subscribers: channelSnapshot.subscribers > 0 ? channelSnapshot.subscribers : existingCh.subscribers,
          hasMembership: true,
        }
      : { ...channelSnapshot, hasMembership: true };
  }

  if (action === 'leave') {
    joinedChannelIds = joinedChannelIds.filter((id) => id !== channelId);
    delete joinedTierMap[channelId];
  } else {
    if (!joinedChannelIds.includes(channelId)) {
      joinedChannelIds.unshift(channelId);
    }
    joinedTierMap[channelId] = tier;
  }

  const nextState: UserSubscriptionAccountState = {
    ...current,
    joinedChannelIds: Array.from(new Set(joinedChannelIds)),
    joinedChannelsMap,
    joinedTierMap,
    updatedAt: Date.now(),
  };

  userAccountStateMap.set(accountId, nextState);
  flushPersistedAccountStore();

  res.json({
    ok: true,
    isMember: nextState.joinedChannelIds.includes(channelId),
    tier: nextState.joinedTierMap[channelId] || null,
    state: nextState,
  });
});

