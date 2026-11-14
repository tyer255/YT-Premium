import { Router } from 'express';
import { Innertube, Log } from 'youtubei.js';
import {
  extractChaptersFromDescription,
  extractVideosFromYouTubeHtml,
  formatCompactCount,
  isRealYouTubeId,
  mapInnertubeShortNode,
  mapInnertubeVideoNode,
  parseCompactNumberString,
  type MapVideoOptions,
} from '../src/utils/youtubeLogic';
import type { Channel, CommentItem, LiveChatMessage, ShortItem, Video } from '../src/types/youtube';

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
      5000,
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

const CATEGORY_SEARCH_QUERIES: Record<string, string> = {
  All: 'minimalist desk setup 4k documentary tech review',
  Tech: 'tech review desk setup hardware 2026 4k',
  Coding: 'software engineering rust typescript system design benchmark',
  Gaming: 'open world rpg gameplay unreal engine 5 review 4k',
  Podcasts: 'engineering design podcast full episode interview',
  Science: 'james webb space telescope astrophysics documentary 4k',
  Cooking: 'japanese street food ramen mastery documentary 4k',
  Travel: 'swiss alps scenic drive 4k drone documentary',
  Cars: 'electric grand tourer coastal highway review 4k',
  Filmmaking: 'cinema camera vintage lens cinematography breakdown',
  'Recently uploaded': 'new tech science documentary 2026',
};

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
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const params = new URLSearchParams({ search_query: query });
    if (options.sp) params.set('sp', options.sp);

    const response = await fetch(`https://www.youtube.com/results?${params.toString()}`, {
      headers: BROWSER_HEADERS,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!response.ok) {
      return { videos: [], shorts: [], channels: [] };
    }
    const html = await response.text();
    return extractVideosFromYouTubeHtml(html, options);
  } catch {
    return { videos: [], shorts: [], channels: [] };
  }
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
          authorAvatar: item.author?.thumbnails?.[0]?.url || undefined,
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

export const youtubeRouter = Router();

// Health check
youtubeRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'youtube-api', timestamp: Date.now() });
});

// 1. GET /api/youtube/feed?category=...
youtubeRouter.get('/feed', async (req, res) => {
  const category = String(req.query.category || 'All');
  const cacheKey = `feed:${category}`;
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
        5500,
        'feed:live'
      );
      addMappedList(liveSearch.videos || liveSearch.results || [], {
        category: 'Live',
        forceLive: true,
        max: 16,
      });
    } else if (category === 'Members only') {
      const membersSearch = await withTimeout(
        yt.search('members only exclusive extended cut behind the scenes studio documentary'),
        5500,
        'feed:members'
      );
      addMappedList(membersSearch.videos || membersSearch.results || [], {
        category: 'Members only',
        forceMembersOnly: true,
        max: 16,
      });
    } else if (category === 'All') {
      const [mainSettled, liveSettled, memberSettled, shortSettled] = await Promise.allSettled([
        withTimeout(yt.search(CATEGORY_SEARCH_QUERIES.All), 5500, 'feed:all:main'),
        withTimeout(yt.search('live stream 24/7 lofi space radio', { features: ['live'] }), 5000, 'feed:all:live'),
        withTimeout(yt.search('members only exclusive studio engineering breakdown'), 5000, 'feed:all:members'),
        withTimeout(yt.search('satisfying coffee keyboard tokyo woodworking #shorts', { duration: 'short' as any }), 5000, 'feed:all:shorts'),
      ]);

      if (mainSettled.status === 'fulfilled') {
        addMappedList(mainSettled.value.videos || mainSettled.value.results || [], {
          category: 'Tech',
          max: 8,
        });
      }
      if (liveSettled.status === 'fulfilled') {
        addMappedList(liveSettled.value.videos || liveSettled.value.results || [], {
          category: 'Live',
          forceLive: true,
          max: 3,
        });
      }
      if (memberSettled.status === 'fulfilled') {
        addMappedList(memberSettled.value.videos || memberSettled.value.results || [], {
          category: 'Members only',
          forceMembersOnly: true,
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
      const topicRes = await withTimeout(yt.search(q), 5500, `feed:${category}`);
      addMappedList(topicRes.videos || topicRes.results || [], {
        category,
        max: 16,
      });
    }
  } catch {
    // Proceed to Tier 2 HTML fallback
  }

  // Tier 2 fallback: direct YouTube HTML ytInitialData extraction if Innertube returned empty or failed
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
    const shortRes = await withTimeout(yt.search(q, { duration: 'short' as any }), 5500, 'shorts');

    for (const item of (shortRes.videos || shortRes.results || []).slice(0, 14)) {
      const mapped = mapInnertubeShortNode(item);
      if (mapped && !shorts.some((s) => s.id === mapped.short.id)) {
        shorts.push(mapped.short);
        channelMap.set(mapped.channel.id, mapped.channel);
      }
    }
  } catch {
    // Proceed to Tier 2 HTML fallback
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
    res.json({ videos: [], shorts: [], channels: [] });
    return;
  }

  const cacheKey = `search:${q}:${filter}`;
  const cached = getCached<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channelMap = new Map<string, Channel>();

  const effectiveQuery =
    filter === 'members' ? `${q} members only exclusive` : filter === 'shorts' ? `${q} #shorts` : q;

  try {
    const yt = await getInnertube();
    const searchOptions: any = {};
    if (filter === 'live') searchOptions.features = ['live'];
    if (filter === 'shorts') searchOptions.duration = 'short';
    if (filter === 'long') searchOptions.duration = 'long';

    const searchRes = await withTimeout(yt.search(effectiveQuery, searchOptions), 5500, 'search');

    for (const item of (searchRes.videos || searchRes.results || []).slice(0, 20)) {
      if (filter === 'shorts') {
        const s = mapInnertubeShortNode(item);
        if (s && !shorts.some((existing) => existing.id === s.short.id)) {
          shorts.push(s.short);
          channelMap.set(s.channel.id, s.channel);
        }
      } else {
        const mapped = mapInnertubeVideoNode(item, {
          category: filter === 'live' ? 'Live' : filter === 'members' ? 'Members only' : 'Tech',
          forceLive: filter === 'live',
          forceMembersOnly: filter === 'members',
        });
        if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
          videos.push(mapped.video);
          channelMap.set(mapped.channel.id, mapped.channel);
        }
      }
    }
  } catch {
    // Proceed to Tier 2 HTML fallback
  }

  if ((filter === 'shorts' && shorts.length === 0) || (filter !== 'shorts' && videos.length === 0)) {
    const fallback = await fetchYouTubeHtmlFallback(effectiveQuery, {
      category: filter === 'live' ? 'Live' : filter === 'members' ? 'Members only' : 'Tech',
      forceLive: filter === 'live',
      forceMembersOnly: filter === 'members',
      forceShort: filter === 'shorts',
      max: 18,
    });
    for (const v of fallback.videos) {
      if (!videos.some((existing) => existing.id === v.id)) videos.push(v);
    }
    for (const s of fallback.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) shorts.push(s);
    }
    for (const c of fallback.channels) {
      channelMap.set(c.id, c);
    }
  }

  const payload = {
    videos,
    shorts,
    channels: Array.from(channelMap.values()),
  };
  if (videos.length > 0 || shorts.length > 0) {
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

  const cacheKey = `video:${videoId}`;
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
    const [infoResult, commentsResult] = await Promise.allSettled([
      withTimeout(yt.getInfo(videoId), 5500, 'video:getInfo'),
      commentsWithTimeout,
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
    const ownerId = ownerAuthor?.id || info.basic_info?.channel_id || `ch_${videoId}`;
    const ownerAvatar = ownerAuthor?.thumbnails?.[0]?.url || undefined;
    const ownerVerified = Boolean(ownerAuthor?.is_verified || ownerAuthor?.is_verified_artist);
    const subCountText = secondary?.owner?.subscriber_count?.toString?.() || '';
    const subscribers = parseCompactNumberString(subCountText) || 0;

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
      subscribers,
      avatarUrl: ownerAvatar,
      avatarBg: '#18181b',
      avatarText: initials,
      avatarAccent: '#ef4444',
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description: description.slice(0, 220),
      joinedDate: 'YouTube Channel',
      totalViews: `${formatCompactCount(views * 10)} views`,
    };

    const video: Video = {
      id: videoId,
      title,
      channelId: ownerId,
      channelName: ownerName,
      channelAvatar: ownerAvatar,
      channelVerified: ownerVerified,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hq720.jpg`,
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
        const cAvatar = c?.author?.thumbnails?.[0]?.url || undefined;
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

    const liveChatMessages = isLive ? await collectRealLiveChat(info, 10, 450) : [];

    const payload = {
      video,
      channel,
      relatedVideos,
      relatedChannels,
      comments,
      liveChatMessages,
    };
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
    res.json(payload);
    return;
  } catch {
    // Tier 2 fallback: YouTube oEmbed + related search when cloud IPs restrict full getInfo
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
        thumbnail_url?: string;
      };
      const title = oembed.title || 'YouTube Video';
      const ownerName = oembed.author_name || 'YouTube Creator';
      const ownerId = `ch_${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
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
        verified: false,
        subscribers: 0,
        avatarBg: '#18181b',
        avatarText: initials,
        avatarAccent: '#ef4444',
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
        channelVerified: false,
        thumbnail: oembed.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hq720.jpg`,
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
    const info = await withTimeout(yt.getInfo(videoId), 4500, 'livechat:getInfo');
    const messages = await collectRealLiveChat(info, 15, 2200);
    res.json({ messages });
  } catch {
    res.json({ messages: [] });
  }
});

// 7. GET /api/youtube/channel/:id
youtubeRouter.get('/channel/:id', async (req, res) => {
  const channelId = String(req.params.id || '').trim();
  if (!channelId || channelId === 'ch_local') {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }

  const cacheKey = `channel:${channelId}`;
  const cached = getCached<any>(cacheKey);
  if (cached) {
    setEdgeCacheHeaders(res, 300);
    res.json(cached);
    return;
  }

  try {
    const yt = await getInnertube();
    const ch = await withTimeout(yt.getChannel(channelId), 5500, 'channel:getChannel');
    const name = ch.metadata?.title || 'YouTube Channel';
    const avatarUrl = ch.metadata?.avatar?.[0]?.url || undefined;
    const description = ch.metadata?.description || '';
    const initials =
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((w: string) => w[0] || '')
        .join('')
        .toUpperCase() || 'YT';

    let subCount = 0;
    const headerAny = ch.header as any;
    if (headerAny?.subscribers?.text) {
      subCount = parseCompactNumberString(headerAny.subscribers.text);
    } else if (headerAny?.content?.metadata?.metadata_rows) {
      for (const row of headerAny.content.metadata.metadata_rows) {
        for (const part of row?.metadata_parts || []) {
          const txt = part?.text?.toString?.() || '';
          if (/subscriber/i.test(txt)) {
            subCount = parseCompactNumberString(txt);
          }
        }
      }
    }

    const channel: Channel = {
      id: channelId,
      name,
      handle:
        ch.metadata?.vanity_channel_url?.split('/').pop() ||
        `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`,
      verified: true,
      subscribers: subCount,
      avatarUrl,
      avatarBg: '#18181b',
      avatarText: initials,
      avatarAccent: '#ef4444',
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description,
      joinedDate: 'YouTube Channel',
      totalViews: '',
    };

    const videos: Video[] = [];
    try {
      const videosFeed = await withTimeout(ch.getVideos(), 4000, 'channel:getVideos');
      for (const vItem of (videosFeed.videos || []).slice(0, 16)) {
        const mapped = mapInnertubeVideoNode(vItem, { category: 'Tech' });
        if (mapped) {
          videos.push({
            ...mapped.video,
            channelId,
            channelName: name,
            channelAvatar: avatarUrl,
            channelVerified: true,
          });
        }
      }
    } catch {
      // Channel might not expose Videos tab
    }

    const payload = { channel, videos };
    setCached(cacheKey, payload);
    setEdgeCacheHeaders(res, 300);
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load channel' });
  }
});
