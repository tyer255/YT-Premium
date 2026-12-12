import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { Innertube, Log } from 'youtubei.js';
import {
  CATEGORY_SEARCH_QUERIES,
  deriveAvailableQualities,
  extractChannelHeaderDetails,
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
  mergeChannelRecord,
  normalizeMediaUrl,
  parseCompactNumberString,
  pickBestMediaImageUrl,
  resolvePlayableStreamId,
  titleSimilarityScore,
  VERIFIED_PLAYABLE_FALLBACK_POOL,
  type MapVideoOptions,
} from '../src/utils/youtubeLogic.ts';
import {
  fetchClientChannelFallback,
  fetchPipedSearch,
} from '../src/utils/clientYoutubeFallback.ts';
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

// In-memory continuation caches for channel videos & shorts pagination
const channelVideoFeedCache = new Map<string, { feed: any; channel: Channel; expiresAt: number }>();
const channelShortFeedCache = new Map<string, { feed: any; channel: Channel; expiresAt: number }>();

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

  // Try direct YouTube handle URL resolution first (e.g. @CarryMinati)
  if (trimmed.startsWith('@')) {
    try {
      const resolved: any = await withTimeout(
        yt.resolveURL(`https://www.youtube.com/${trimmed}`),
        3500,
        'resolveChannel:handleUrl'
      );
      const browseId = resolved?.payload?.browseId;
      if (typeof browseId === 'string' && /^UC[a-zA-Z0-9_-]{20,}$/.test(browseId)) {
        return { channelId: browseId };
      }
    } catch {
      // Fall through to search resolution
    }
  }

  const searchTerm =
    nameHint?.trim() ||
    trimmed
      .replace(/^ch_/, '')
      .replace(/^@/, '')
      .replace(/_/g, ' ')
      .trim();

  const pickBestCandidate = (items: any[]): Channel | null => {
    const qLower = searchTerm.toLowerCase().replace(/^@/, '');
    const candidates: Channel[] = [];
    for (const item of items || []) {
      const mapped = mapInnertubeChannelNode(item);
      if (mapped && /^UC[a-zA-Z0-9_-]{20,}$/.test(mapped.id)) {
        candidates.push(mapped);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const aExact =
        a.name.toLowerCase() === qLower || a.handle.toLowerCase().replace(/^@/, '') === qLower;
      const bExact =
        b.name.toLowerCase() === qLower || b.handle.toLowerCase().replace(/^@/, '') === qLower;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      if (a.verified && !b.verified) return -1;
      if (!a.verified && b.verified) return 1;
      return b.subscribers - a.subscribers;
    });
    return candidates[0];
  };

  if (searchTerm) {
    try {
      const searchRes = await withTimeout(
        yt.search(searchTerm, { type: 'channel' as any }),
        4000,
        'resolveChannel:search'
      );
      const best = pickBestCandidate(searchRes.results || []);
      if (best) {
        return { channelId: best.id, fallbackChannel: best };
      }
    } catch {
      // Fallback to unscoped search
    }

    try {
      const searchRes = await withTimeout(yt.search(searchTerm), 3800, 'resolveChannel:general');
      const best = pickBestCandidate(
        (searchRes.results || []).filter((item: any) => item?.type === 'Channel')
      );
      if (best) {
        return { channelId: best.id, fallbackChannel: best };
      }
    } catch {
      // Ignore
    }
  }

  return { channelId: trimmed };
}

async function enrichShortsCreatorsViaOEmbed(
  shorts: ShortItem[],
  channelMap: Map<string, Channel>
): Promise<void> {
  const missing = shorts.filter(
    (s) =>
      isRealYouTubeId(s.id) &&
      (!s.channelId || s.channelId === 'ch_youtube_creator' || s.channelName === 'YouTube Creator')
  );
  if (missing.length === 0) return;

  await Promise.allSettled(
    missing.slice(0, 12).map(async (s) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1600);
        const r = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(s.id)}&format=json`,
          { signal: controller.signal }
        ).finally(() => clearTimeout(timer));
        if (!r.ok) return;
        const data: any = await r.json();
        const authorName = typeof data?.author_name === 'string' ? data.author_name.trim() : '';
        const authorUrl = typeof data?.author_url === 'string' ? data.author_url.trim() : '';
        if (!authorName) return;

        const handleMatch = authorUrl.match(/youtube\.com\/(@[^/?#]+)/i);
        const ucMatch = authorUrl.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{20,})/i);
        const resolvedId =
          ucMatch?.[1] ||
          handleMatch?.[1] ||
          `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        const resolvedHandle =
          handleMatch?.[1] ||
          `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`;

        s.channelId = resolvedId;
        s.channelName = authorName;
        s.channelHandle = resolvedHandle;

        if (!channelMap.has(resolvedId)) {
          const palette = getPaletteForId(resolvedId);
          channelMap.set(resolvedId, {
            id: resolvedId,
            name: authorName,
            handle: resolvedHandle,
            verified: false,
            subscribers: 0,
            avatarBg: palette.bg,
            avatarText:
              authorName
                .split(/\s+/)
                .slice(0, 2)
                .map((w: string) => w[0] || '')
                .join('')
                .toUpperCase() || 'YT',
            avatarAccent: palette.accent,
            bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
            description: `Official YouTube channel of ${authorName}.`,
            joinedDate: 'YouTube Channel',
            totalViews: '',
          });
        }
      } catch {
        // Ignore oEmbed failure for individual short
      }
    })
  );
}

async function enrichVideosMissingCreators(
  yt: Innertube,
  videos: Video[],
  channelMap: Map<string, Channel>,
  maxToEnrich = 8
): Promise<void> {
  const targets = videos
    .filter(
      (v) =>
        isRealYouTubeId(v.id) &&
        (!v.channelName ||
          v.channelName === 'YouTube Creator' ||
          v.channelId === 'ch_youtube_creator' ||
          !v.channelAvatar)
    )
    .slice(0, maxToEnrich);
  if (targets.length === 0) return;

  await Promise.allSettled(
    targets.map(async (v) => {
      try {
        const info = await withTimeout(yt.getInfo(v.id), 3000, `enrich:video:${v.id}`);
        const ownerAuthor = info?.secondary_info?.owner?.author;
        const ownerName =
          ownerAuthor?.name?.toString?.()?.trim() || info?.basic_info?.author?.trim() || '';
        const ownerId =
          ownerAuthor?.endpoint?.payload?.browseId ||
          ownerAuthor?.id ||
          info?.basic_info?.channel_id ||
          '';
        const ownerAvatar = pickBestMediaImageUrl(ownerAuthor?.thumbnails);
        const ownerVerified = Boolean(
          ownerAuthor?.is_verified || ownerAuthor?.is_verified_artist
        );
        const ownerSubs = parseCompactNumberString(
          info?.secondary_info?.owner?.subscriber_count?.toString?.() || ''
        );
        const rawCanonical =
          ownerAuthor?.endpoint?.payload?.canonicalBaseUrl?.replace(/^\//, '') || '';
        const ownerDuration =
          typeof info?.basic_info?.duration === 'number' && info.basic_info.duration > 0
            ? info.basic_info.duration
            : 0;
        const realDesc =
          info?.secondary_info?.description?.toString?.()?.trim() ||
          info?.basic_info?.short_description?.trim() ||
          '';

        if (!ownerName) return;

        const resolvedId =
          ownerId || `ch_${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        const resolvedHandle = rawCanonical
          ? rawCanonical.startsWith('@')
            ? rawCanonical
            : `@${rawCanonical}`
          : `@${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22) || 'creator'}`;

        v.channelId = resolvedId;
        v.channelName = ownerName;
        if (ownerAvatar) v.channelAvatar = ownerAvatar;
        v.channelVerified = ownerVerified;
        if (ownerDuration > 0 && v.durationSeconds <= 0) {
          v.durationSeconds = ownerDuration;
        }
        if (realDesc) {
          v.description = realDesc.slice(0, 220);
        } else if (/YouTube Creator/i.test(v.description)) {
          v.description = `${v.title} — by ${ownerName} on YouTube.`;
        }

        const palette = getPaletteForId(resolvedId);
        const incomingChannel: Channel = {
          id: resolvedId,
          name: ownerName,
          handle: resolvedHandle,
          verified: ownerVerified,
          subscribers: ownerSubs,
          avatarUrl: ownerAvatar,
          avatarBg: palette.bg,
          avatarText:
            ownerName
              .split(/\s+/)
              .slice(0, 2)
              .map((w: string) => w[0] || '')
              .join('')
              .toUpperCase() || 'YT',
          avatarAccent: palette.accent,
          bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
          description: realDesc ? realDesc.slice(0, 220) : `Official YouTube channel of ${ownerName}.`,
          joinedDate: 'YouTube Channel',
          totalViews: '',
        };
        const existing = channelMap.get(resolvedId);
        channelMap.set(resolvedId, existing ? mergeChannelRecord(existing, incomingChannel) : incomingChannel);
      } catch {
        // Fallback to oEmbed so at least the real creator name is resolved
        try {
          const resp = await withTimeout(
            fetch(
              `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
                v.id
              )}&format=json`,
              { headers: BROWSER_HEADERS }
            ),
            1800,
            `enrich:oembed:${v.id}`
          );
          if (!resp.ok) return;
          const data = (await resp.json()) as { author_name?: string; author_url?: string };
          const authorName = String(data.author_name || '').trim();
          if (!authorName) return;
          const chMatch = String(data.author_url || '').match(/\/channel\/([^/?#]+)/);
          const handleMatch = String(data.author_url || '').match(/\/(@[^/?#]+)/);
          const resolvedId =
            chMatch?.[1] || `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
          v.channelId = resolvedId;
          v.channelName = authorName;
          if (/YouTube Creator/i.test(v.description)) {
            v.description = `${v.title} — by ${authorName} on YouTube.`;
          }
          if (!channelMap.has(resolvedId)) {
            const palette = getPaletteForId(resolvedId);
            channelMap.set(resolvedId, {
              id: resolvedId,
              name: authorName,
              handle:
                handleMatch?.[1] ||
                `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22) || 'creator'}`,
              verified: false,
              subscribers: 0,
              avatarBg: palette.bg,
              avatarText:
                authorName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w: string) => w[0] || '')
                  .join('')
                  .toUpperCase() || 'YT',
              avatarAccent: palette.accent,
              bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
              description: `Official YouTube channel of ${authorName}.`,
              joinedDate: 'YouTube Channel',
              totalViews: '',
            });
          }
        } catch {
          // Keep existing video item
        }
      }
    })
  );

  // Drop placeholder ch_youtube_creator if no videos still reference it
  if (
    channelMap.has('ch_youtube_creator') &&
    !videos.some((v) => v.channelId === 'ch_youtube_creator')
  ) {
    channelMap.delete('ch_youtube_creator');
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
        const rawShortPool = [
          ...((shortSettled.value.results || []).filter((it: any) => it?.type === 'Video')),
          ...(shortSettled.value.videos || []),
          ...(shortSettled.value.results || []),
        ];
        for (const sItem of rawShortPool) {
          if (shorts.length >= 10) break;
          const mappedShort = mapInnertubeShortNode(sItem);
          if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
            shorts.push(mappedShort.short);
            if (mappedShort.channel.id !== 'ch_youtube_creator') {
              channelMap.set(mappedShort.channel.id, mappedShort.channel);
            }
          }
        }
        await enrichShortsCreatorsViaOEmbed(shorts, channelMap);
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

    const rawShortPool = [
      ...((shortRes.results || []).filter((it: any) => it?.type === 'Video')),
      ...(shortRes.videos || []),
      ...(shortRes.results || []),
    ];
    for (const item of rawShortPool) {
      if (shorts.length >= 14) break;
      const mapped = mapInnertubeShortNode(item);
      if (mapped && !shorts.some((s) => s.id === mapped.short.id)) {
        shorts.push(mapped.short);
        if (mapped.channel.id !== 'ch_youtube_creator') {
          channelMap.set(mapped.channel.id, mapped.channel);
        }
      }
    }
    await enrichShortsCreatorsViaOEmbed(shorts, channelMap);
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

  const cacheKey = `search:v4:${q}:${filter}`;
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

      // Extract Video / Short nodes (prioritize full Video/LockupView nodes before ShortsLockupView in regular search)
      const combinedRaw = [...(searchRes.results || []), ...(searchRes.videos || [])];
      const rawItems =
        filter === 'shorts'
          ? combinedRaw
          : [
              ...combinedRaw.filter((it: any) => it?.type !== 'ShortsLockupView' && it?.type !== 'ReelItem'),
              ...combinedRaw.filter((it: any) => it?.type === 'ShortsLockupView' || it?.type === 'ReelItem'),
            ];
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
            const prevCh = channelMap.get(mapped.channel.id);
            channelMap.set(
              mapped.channel.id,
              prevCh ? mergeChannelRecord(prevCh, mapped.channel) : mapped.channel
            );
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

  // Detect real YouTube membership status on top matched creator channels in parallel
  if (topMatchedChannels.length > 0) {
    try {
      const yt = await getInnertube();
      await Promise.allSettled(
        topMatchedChannels.slice(0, 2).map(async (ch) => {
          if (!ch.id.startsWith('UC')) return;
          const memData = await fetchChannelMembershipVideos(yt, ch);
          if (memData.hasMembership) {
            ch.hasMembership = true;
            const existingInMap = channelMap.get(ch.id);
            if (existingInMap) {
              existingInMap.hasMembership = true;
            }
          }
        })
      );
    } catch {
      // Proceed even if membership enrichment times out
    }
  }

  // Keep every search result's exact video.id playable directly (never overwrite search results with unrelated pool videos)
  if (filter === 'members') {
    for (const v of videos) {
      if (!v.playableVideoId && isRealYouTubeId(v.id)) {
        v.playableVideoId = v.id;
      }
    }
  }

  // Enrich any search videos/shorts that lacked creator name or official avatar (e.g. ShortsLockupView items)
  try {
    const yt = await getInnertube();
    await Promise.allSettled([
      videos.length > 0 ? enrichVideosMissingCreators(yt, videos, channelMap, 8) : Promise.resolve(),
      shorts.length > 0 ? enrichShortsCreatorsViaOEmbed(shorts, channelMap) : Promise.resolve(),
    ]);
  } catch {
    // Proceed even if enrichment times out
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

  const cacheKey = `video:v4:${videoId}`;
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
    const ownerAvatar = pickBestMediaImageUrl(ownerAuthor?.thumbnails);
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
    const relatedChannelMap = new Map<string, Channel>([[channel.id, channel]]);

    for (const relItem of (info.watch_next_feed || []).slice(0, 14)) {
      const mappedRel = mapInnertubeVideoNode(relItem);
      if (
        mappedRel &&
        mappedRel.video.id !== videoId &&
        !relatedVideos.some((r) => r.id === mappedRel.video.id)
      ) {
        relatedVideos.push(mappedRel.video);
        const prevCh = relatedChannelMap.get(mappedRel.channel.id);
        relatedChannelMap.set(
          mappedRel.channel.id,
          prevCh ? mergeChannelRecord(prevCh, mappedRel.channel) : mappedRel.channel
        );
      }
    }

    await enrichVideosMissingCreators(yt, relatedVideos, relatedChannelMap, 6).catch(() => {});
    const relatedChannels: Channel[] = Array.from(relatedChannelMap.values());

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

      if (ownerId.startsWith('UC')) {
        try {
          const yt = await getInnertube();
          const memData = await fetchChannelMembershipVideos(yt, channel);
          channel.hasMembership = memData.hasMembership;
        } catch {
          // Keep default
        }
      }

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

  const cacheKey = `channel:v4:${rawChannelId}`;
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

    const ch = await withTimeout(yt.getChannel(channelId), 6500, 'channel:getChannel');

    const extractedHeader = extractChannelHeaderDetails(ch, fallbackChannel, nameHint);
    const name = extractedHeader.name;
    let avatarUrl = extractedHeader.avatarUrl;
    let bannerUrl = extractedHeader.bannerUrl;
    let description = extractedHeader.description;
    let subCount = extractedHeader.subscribers;
    let handle = extractedHeader.handle;
    let videoCountText = extractedHeader.videoCountText;
    const verified = extractedHeader.verified;

    const palette = getPaletteForId(channelId);
    const initials =
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((w: string) => w[0] || '')
        .join('')
        .toUpperCase() || 'YT';

    // Fetch Videos, Shorts, Live Streams, Playlists, and About in parallel with resilient timeouts
    const [videosSettled, shortsSettled, liveSettled, playlistsSettled, aboutSettled] =
      await Promise.allSettled([
        withTimeout(ch.getVideos(), 6000, 'channel:getVideos'),
        withTimeout(ch.getShorts(), 6000, 'channel:getShorts'),
        withTimeout(ch.getLiveStreams(), 4800, 'channel:getLiveStreams'),
        withTimeout(ch.getPlaylists(), 4800, 'channel:getPlaylists'),
        withTimeout(ch.getAbout(), 4500, 'channel:getAbout'),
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
        const aboutAvatar = pickBestMediaImageUrl(aboutMeta.avatar);
        if (aboutAvatar && !avatarUrl) {
          avatarUrl = aboutAvatar;
        }
        const aboutBanner = pickBestMediaImageUrl(aboutMeta.banner);
        if (aboutBanner && !bannerUrl) {
          bannerUrl = aboutBanner;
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
      verified,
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
        channelVideoFeedCache.set(`${channelId}:Latest:p2`, {
          feed: vFeed,
          channel,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
    }

    // Fallback to channel's official Long-Form Uploads (UULF) or All Uploads (UU) playlist if Videos tab returned 0 items
    if (videos.length === 0 && channelId.startsWith('UC')) {
      for (const prefix of ['UULF', 'UU']) {
        if (videos.length > 0) break;
        try {
          const uploadsPlaylistId = `${prefix}${channelId.slice(2)}`;
          const pl = await withTimeout(yt.getPlaylist(uploadsPlaylistId), 4500, `channel:${prefix}Playlist`);
          const rawItems = (pl as any)?.videos || (pl as any)?.items || [];
          for (const vItem of rawItems) {
            const mapped = mapInnertubeVideoNode(vItem, { channel, category: 'Tech' });
            if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
              videos.push(mapped.video);
            }
          }
          if (pl.has_continuation && videos.length > 0) {
            hasMoreVideos = true;
            nextPage = 2;
            channelVideoFeedCache.set(`${channelId}:Latest:p2`, {
              feed: pl,
              channel,
              expiresAt: Date.now() + CACHE_TTL_MS,
            });
          }
        } catch {
          // Try next playlist prefix
        }
      }
    }

    const shorts: ShortItem[] = [];
    let hasMoreShorts = false;
    let nextShortsPage: number | null = null;

    if (shortsSettled.status === 'fulfilled' && shortsSettled.value) {
      const sFeed = shortsSettled.value as any;
      for (const sItem of sFeed.videos || []) {
        const mappedShort = mapInnertubeShortNode(sItem, channel);
        if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
          shorts.push(mappedShort.short);
        }
      }
      if (sFeed.has_continuation) {
        hasMoreShorts = true;
        nextShortsPage = 2;
        channelShortFeedCache.set(`${channelId}:Latest:p2`, {
          feed: sFeed,
          channel,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
    }

    // Fallback to channel's official Shorts playlist (UUSH + channelId.slice(2)) if Shorts tab returned 0 items
    if (shorts.length === 0 && channelId.startsWith('UC')) {
      try {
        const shortsPlaylistId = `UUSH${channelId.slice(2)}`;
        const pl = await withTimeout(yt.getPlaylist(shortsPlaylistId), 4500, 'channel:UUSHPlaylist');
        const rawItems = (pl as any)?.videos || (pl as any)?.items || [];
        for (const sItem of rawItems) {
          const mappedShort = mapInnertubeShortNode(sItem, channel);
          if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
            shorts.push(mappedShort.short);
          }
        }
        if (pl.has_continuation && shorts.length > 0) {
          hasMoreShorts = true;
          nextShortsPage = 2;
          channelShortFeedCache.set(`${channelId}:Latest:p2`, {
            feed: pl,
            channel,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
        }
      } catch {
        // Ignore UUSH fallback error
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
      hasMoreShorts,
      nextShortsPage,
    };
    setCached(cacheKey, payload);
    if (channelId !== rawChannelId) {
      setCached(`channel:v4:${channelId}`, payload);
    }
    setEdgeCacheHeaders(res, 300);
    res.json(payload);
    return;
  } catch {
    // Proceed to Piped channel fallback
  }

  const fallbackData = await fetchClientChannelFallback(rawChannelId, nameHint);
  if (fallbackData) {
    const normalizedFallback = {
      ...fallbackData,
      hasMoreShorts: false,
      nextShortsPage: null,
    };
    setCached(cacheKey, normalizedFallback);
    setEdgeCacheHeaders(res, 180);
    res.json(normalizedFallback);
    return;
  }

  res.status(404).json({ error: 'Failed to load channel profile' });
});

function normalizeChannelSort(raw: unknown): 'Latest' | 'Popular' | 'Oldest' {
  const s = String(raw || 'Latest').trim().toLowerCase();
  if (s === 'popular') return 'Popular';
  if (s === 'oldest') return 'Oldest';
  return 'Latest';
}

// 8. GET /api/youtube/channel/:id/videos?page=N&sort=Latest|Popular|Oldest (Full Channel Long-Form Uploads)
youtubeRouter.get('/channel/:id/videos', async (req, res) => {
  const rawChannelId = String(req.params.id || '').trim();
  const sort = normalizeChannelSort(req.query.sort);
  const defaultPage = sort === 'Latest' ? 2 : 1;
  const page = Math.max(1, Number.parseInt(String(req.query.page || defaultPage), 10) || defaultPage);

  if (!rawChannelId) {
    res.status(400).json({ videos: [], hasMoreVideos: false, nextPage: null });
    return;
  }

  const pageCacheKey = `channel:videos:v3:${rawChannelId}:${sort}:p${page}`;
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
    let channelId = rawChannelId;
    const cachedFeedEntry = page >= 2 ? channelVideoFeedCache.get(`${channelId}:${sort}:p${page}`) : undefined;
    let currentFeed: any = null;
    let channelObj: Channel | undefined = cachedFeedEntry?.channel;
    const collectedRawItems: any[] = [];
    let pagesConsumed = 0;

    if (cachedFeedEntry && Date.now() < cachedFeedEntry.expiresAt) {
      currentFeed = await withTimeout(
        cachedFeedEntry.feed.getContinuation(),
        5500,
        `channel:videos:${sort}:p${page}`
      );
      pagesConsumed = 1;
      collectedRawItems.push(...(currentFeed?.videos || currentFeed?.items || []));

      // Pull a second continuation batch in the same request (~60 videos/load) so large libraries load quickly end-to-end
      if (currentFeed?.has_continuation) {
        try {
          const secondFeed: any = await withTimeout(
            currentFeed.getContinuation(),
            4800,
            `channel:videos:${sort}:p${page}+1`
          );
          if (secondFeed) {
            currentFeed = secondFeed;
            pagesConsumed = 2;
            collectedRawItems.push(...(secondFeed.videos || secondFeed.items || []));
          }
        } catch {
          // Return first continuation batch cleanly if second batch times out
        }
      }
    } else {
      const yt = await getInnertube();
      const resolved = await resolveCanonicalChannelId(yt, rawChannelId);
      channelId = resolved.channelId;
      const ch = await withTimeout(yt.getChannel(channelId), 5500, 'channel:coldGetChannel');
      const headerDetails = extractChannelHeaderDetails(ch, resolved.fallbackChannel);
      const palette = getPaletteForId(channelId);
      channelObj = {
        id: channelId,
        name: headerDetails.name,
        handle: headerDetails.handle,
        verified: headerDetails.verified,
        subscribers: headerDetails.subscribers,
        avatarUrl: headerDetails.avatarUrl,
        bannerUrl: headerDetails.bannerUrl,
        avatarBg: palette.bg,
        avatarText: headerDetails.name.slice(0, 2).toUpperCase(),
        avatarAccent: palette.accent,
        bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
        description: headerDetails.description,
        joinedDate: 'YouTube Channel',
        totalViews: '',
        videoCountText: headerDetails.videoCountText,
      };

      let feed: any = await withTimeout(ch.getVideos(), 5500, 'channel:coldGetVideos').catch(() => null);
      if (feed && sort !== 'Latest' && Array.isArray(feed.filters) && feed.filters.includes(sort)) {
        feed = await withTimeout(feed.applyFilter(sort), 5500, `channel:videos:filter:${sort}`).catch(
          () => feed
        );
      }
      if ((!feed || !(feed.videos || []).length) && channelId.startsWith('UC')) {
        feed = await withTimeout(yt.getPlaylist(`UULF${channelId.slice(2)}`), 4500, 'channel:coldUULF').catch(
          () => null
        );
      }
      if ((!feed || !(feed.videos || feed.items || []).length) && channelId.startsWith('UC')) {
        feed = await withTimeout(yt.getPlaylist(`UU${channelId.slice(2)}`), 4500, 'channel:coldUU').catch(
          () => null
        );
      }

      let step = 1;
      while (step < page && feed?.has_continuation) {
        feed = await withTimeout(feed.getContinuation(), 5000, `channel:step:${step + 1}`);
        step++;
      }
      currentFeed = step === page ? feed : null;
      if (currentFeed) {
        pagesConsumed = 1;
        collectedRawItems.push(...(currentFeed.videos || currentFeed.items || []));
        if (page >= 2 && currentFeed.has_continuation) {
          try {
            const secondFeed: any = await withTimeout(
              currentFeed.getContinuation(),
              4500,
              `channel:videos:cold:${sort}:p${page}+1`
            );
            if (secondFeed) {
              currentFeed = secondFeed;
              pagesConsumed = 2;
              collectedRawItems.push(...(secondFeed.videos || secondFeed.items || []));
            }
          } catch {
            // Keep first batch
          }
        }
      }
    }

    if (currentFeed) {
      const videos: Video[] = [];
      for (const vItem of collectedRawItems) {
        const mapped = mapInnertubeVideoNode(vItem, {
          channel: channelObj,
          category: 'Tech',
        });
        if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
          videos.push(mapped.video);
        }
      }

      const hasMoreVideos = Boolean(currentFeed.has_continuation && videos.length > 0);
      const nextPage = hasMoreVideos ? page + Math.max(1, pagesConsumed) : null;

      if (hasMoreVideos && nextPage && channelObj) {
        channelVideoFeedCache.set(`${channelId}:${sort}:p${nextPage}`, {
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

// 8b. GET /api/youtube/channel/:id/shorts?page=N&sort=Latest|Popular|Oldest (Full Channel Shorts)
youtubeRouter.get('/channel/:id/shorts', async (req, res) => {
  const rawChannelId = String(req.params.id || '').trim();
  const sort = normalizeChannelSort(req.query.sort);
  const defaultPage = sort === 'Latest' ? 2 : 1;
  const page = Math.max(1, Number.parseInt(String(req.query.page || defaultPage), 10) || defaultPage);

  if (!rawChannelId) {
    res.status(400).json({ shorts: [], hasMoreShorts: false, nextShortsPage: null });
    return;
  }

  const pageCacheKey = `channel:shorts:v2:${rawChannelId}:${sort}:p${page}`;
  const cachedPage = getCached<{
    shorts: ShortItem[];
    hasMoreShorts: boolean;
    nextShortsPage: number | null;
  }>(pageCacheKey);
  if (cachedPage) {
    setEdgeCacheHeaders(res, 300);
    res.json(cachedPage);
    return;
  }

  try {
    let channelId = rawChannelId;
    const cachedFeedEntry = page >= 2 ? channelShortFeedCache.get(`${channelId}:${sort}:p${page}`) : undefined;
    let currentFeed: any = null;
    let channelObj: Channel | undefined = cachedFeedEntry?.channel;
    const collectedRawItems: any[] = [];
    let pagesConsumed = 0;

    if (cachedFeedEntry && Date.now() < cachedFeedEntry.expiresAt) {
      currentFeed = await withTimeout(
        cachedFeedEntry.feed.getContinuation(),
        5500,
        `channel:shorts:${sort}:p${page}`
      );
      pagesConsumed = 1;
      collectedRawItems.push(...(currentFeed?.videos || currentFeed?.items || []));

      // Pull a second continuation batch (~96 Shorts/load) so users can browse every Short end-to-end quickly
      if (currentFeed?.has_continuation) {
        try {
          const secondFeed: any = await withTimeout(
            currentFeed.getContinuation(),
            4800,
            `channel:shorts:${sort}:p${page}+1`
          );
          if (secondFeed) {
            currentFeed = secondFeed;
            pagesConsumed = 2;
            collectedRawItems.push(...(secondFeed.videos || secondFeed.items || []));
          }
        } catch {
          // Keep first batch
        }
      }
    } else {
      const yt = await getInnertube();
      const resolved = await resolveCanonicalChannelId(yt, rawChannelId);
      channelId = resolved.channelId;
      const ch = await withTimeout(yt.getChannel(channelId), 5500, 'channel:coldGetChannelShorts');
      const headerDetails = extractChannelHeaderDetails(ch, resolved.fallbackChannel);
      const palette = getPaletteForId(channelId);
      channelObj = {
        id: channelId,
        name: headerDetails.name,
        handle: headerDetails.handle,
        verified: headerDetails.verified,
        subscribers: headerDetails.subscribers,
        avatarUrl: headerDetails.avatarUrl,
        bannerUrl: headerDetails.bannerUrl,
        avatarBg: palette.bg,
        avatarText: headerDetails.name.slice(0, 2).toUpperCase(),
        avatarAccent: palette.accent,
        bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
        description: headerDetails.description,
        joinedDate: 'YouTube Channel',
        totalViews: '',
        videoCountText: headerDetails.videoCountText,
      };

      let feed: any = await withTimeout(ch.getShorts(), 5500, 'channel:coldGetShorts').catch(() => null);
      if (feed && sort !== 'Latest' && Array.isArray(feed.filters) && feed.filters.includes(sort)) {
        feed = await withTimeout(feed.applyFilter(sort), 5500, `channel:shorts:filter:${sort}`).catch(
          () => feed
        );
      }
      if ((!feed || !(feed.videos || []).length) && channelId.startsWith('UC')) {
        feed = await withTimeout(yt.getPlaylist(`UUSH${channelId.slice(2)}`), 4500, 'channel:coldUUSH').catch(
          () => null
        );
      }
      let step = 1;
      while (step < page && feed?.has_continuation) {
        feed = await withTimeout(feed.getContinuation(), 5000, `channel:shorts:step:${step + 1}`);
        step++;
      }
      currentFeed = step === page ? feed : null;
      if (currentFeed) {
        pagesConsumed = 1;
        collectedRawItems.push(...(currentFeed.videos || currentFeed.items || []));
        if (page >= 2 && currentFeed.has_continuation) {
          try {
            const secondFeed: any = await withTimeout(
              currentFeed.getContinuation(),
              4500,
              `channel:shorts:cold:${sort}:p${page}+1`
            );
            if (secondFeed) {
              currentFeed = secondFeed;
              pagesConsumed = 2;
              collectedRawItems.push(...(secondFeed.videos || secondFeed.items || []));
            }
          } catch {
            // Keep first batch
          }
        }
      }
    }

    if (currentFeed) {
      const shorts: ShortItem[] = [];
      for (const sItem of collectedRawItems) {
        const mapped = mapInnertubeShortNode(sItem, channelObj);
        if (mapped && !shorts.some((s) => s.id === mapped.short.id)) {
          shorts.push(mapped.short);
        }
      }

      const hasMoreShorts = Boolean(currentFeed.has_continuation && shorts.length > 0);
      const nextShortsPage = hasMoreShorts ? page + Math.max(1, pagesConsumed) : null;

      if (hasMoreShorts && nextShortsPage && channelObj) {
        channelShortFeedCache.set(`${channelId}:${sort}:p${nextShortsPage}`, {
          feed: currentFeed,
          channel: channelObj,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }

      const payload = { shorts, hasMoreShorts, nextShortsPage };
      setCached(pageCacheKey, payload);
      setEdgeCacheHeaders(res, 300);
      res.json(payload);
      return;
    }
  } catch {
    // Ignore continuation error
  }

  res.json({ shorts: [], hasMoreShorts: false, nextShortsPage: null });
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

