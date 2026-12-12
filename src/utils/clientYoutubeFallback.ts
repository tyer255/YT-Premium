import {
  CATEGORY_SEARCH_QUERIES,
  getPaletteForId,
  isRealYouTubeId,
  mapInnertubeChannelNode,
  mapInnertubePlaylistNode,
  mapPipedSearchItems,
  normalizeMediaUrl,
  type MapVideoOptions,
} from './youtubeLogic.ts';
import type { Channel, ChannelPlaylist, ShortItem, Video } from '../types/youtube';

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.ducks.party',
];

async function fetchWithTimeout(url: string, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPipedSearch(
  query: string,
  options: MapVideoOptions & { pipedFilter?: 'videos' | 'channels' | 'playlists' } = {}
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[]; matchedChannels: Channel[] }> {
  const pipedFilter = options.pipedFilter || 'videos';
  for (const base of PIPED_INSTANCES) {
    try {
      const url = `${base}/search?q=${encodeURIComponent(query)}&filter=${pipedFilter}`;
      const res = await fetchWithTimeout(url, 4000);
      if (!res.ok) continue;
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
      const mapped = mapPipedSearchItems(items, options);
      if (
        mapped.videos.length > 0 ||
        mapped.shorts.length > 0 ||
        mapped.matchedChannels.length > 0
      ) {
        return mapped;
      }
    } catch {
      // Try next instance
    }
  }
  return { videos: [], shorts: [], channels: [], matchedChannels: [] };
}

export async function fetchClientFeedFallback(
  category: string
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }> {
  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channelMap = new Map<string, Channel>();

  const mergeResult = (res: { videos: Video[]; shorts: ShortItem[]; channels: Channel[] }) => {
    for (const v of res.videos) {
      if (!videos.some((existing) => existing.id === v.id)) videos.push(v);
    }
    for (const s of res.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) shorts.push(s);
    }
    for (const c of res.channels) {
      channelMap.set(c.id, c);
    }
  };

  if (category === 'All') {
    const [mainRes, liveRes, memberRes, shortRes] = await Promise.allSettled([
      fetchPipedSearch(CATEGORY_SEARCH_QUERIES.All, { category: 'Tech', max: 10 }),
      fetchPipedSearch('live stream 24/7 lofi space radio', {
        category: 'Live',
        forceLive: true,
        max: 3,
      }),
      fetchPipedSearch('members only exclusive studio engineering breakdown', {
        category: 'Members only',
        forceMembersOnly: true,
        max: 3,
      }),
      fetchPipedSearch('satisfying coffee keyboard tokyo woodworking #shorts', {
        forceShort: true,
        max: 10,
      }),
    ]);

    if (mainRes.status === 'fulfilled') mergeResult(mainRes.value);
    if (liveRes.status === 'fulfilled') mergeResult(liveRes.value);
    if (memberRes.status === 'fulfilled') mergeResult(memberRes.value);
    if (shortRes.status === 'fulfilled') mergeResult(shortRes.value);
  } else {
    const q =
      category === 'Live'
        ? 'live stream 24/7 lofi radio space news gaming coding'
        : category === 'Members only'
        ? 'members only exclusive extended cut behind the scenes studio documentary'
        : CATEGORY_SEARCH_QUERIES[category] || `${category} 4k video`;

    const res = await fetchPipedSearch(q, {
      category,
      forceLive: category === 'Live',
      forceMembersOnly: category === 'Members only',
      max: 16,
    });
    mergeResult(res);
  }

  return {
    videos,
    shorts,
    channels: Array.from(channelMap.values()),
  };
}

export async function fetchClientShortsFallback(
  query = 'latte art mechanical keyboard tokyo rain woodworking physics #shorts'
): Promise<{ shorts: ShortItem[]; channels: Channel[] }> {
  const res = await fetchPipedSearch(query, { forceShort: true, max: 14 });
  return { shorts: res.shorts, channels: res.channels };
}

export async function fetchClientSearchFallback(
  query: string
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[]; matchedChannels: Channel[] }> {
  const [channelSearch, videoSearch] = await Promise.allSettled([
    fetchPipedSearch(query, { pipedFilter: 'channels', max: 5 }),
    fetchPipedSearch(query, { pipedFilter: 'videos', category: 'Tech', max: 20 }),
  ]);

  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const matchedChannels: Channel[] = [];
  const channelMap = new Map<string, Channel>();

  if (channelSearch.status === 'fulfilled') {
    for (const ch of channelSearch.value.matchedChannels.slice(0, 4)) {
      if (!matchedChannels.some((c) => c.id === ch.id)) {
        matchedChannels.push(ch);
        channelMap.set(ch.id, ch);
      }
    }
  }

  if (videoSearch.status === 'fulfilled') {
    for (const v of videoSearch.value.videos) {
      if (!videos.some((existing) => existing.id === v.id)) videos.push(v);
    }
    for (const s of videoSearch.value.shorts) {
      if (!shorts.some((existing) => existing.id === s.id)) shorts.push(s);
    }
    for (const c of videoSearch.value.channels) {
      if (!channelMap.has(c.id)) channelMap.set(c.id, c);
    }
  }

  return {
    videos,
    shorts,
    channels: Array.from(channelMap.values()),
    matchedChannels,
  };
}

export async function fetchClientSuggestionsFallback(query: string): Promise<string[]> {
  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetchWithTimeout(
        `${base}/opensearch/suggestions?query=${encodeURIComponent(query)}`,
        2500
      );
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.[1])) {
        return data[1].slice(0, 8);
      }
    } catch {
      // Try next instance
    }
  }
  return [];
}

export async function fetchClientVideoFallback(videoId: string): Promise<any | null> {
  if (!isRealYouTubeId(videoId)) return null;
  try {
    const res = await fetchWithTimeout(
      `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      3500
    );
    if (!res.ok) return null;
    const data = await res.json();
    const title = data?.title || 'YouTube Video';
    const ownerName = data?.author_name || 'YouTube Creator';

    let ownerId = `ch_${ownerName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    let ownerAvatar: string | undefined;
    let ownerVerified = false;
    let ownerSubscribers = 0;

    // Try to resolve the real UC... channel ID for this author via Piped channel search
    try {
      const chSearch = await fetchPipedSearch(ownerName, { pipedFilter: 'channels', max: 2 });
      const topCh = chSearch.matchedChannels[0];
      if (topCh) {
        ownerId = topCh.id;
        ownerAvatar = topCh.avatarUrl;
        ownerVerified = topCh.verified;
        ownerSubscribers = topCh.subscribers;
      }
    } catch {
      // Ignore channel lookup failure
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
      subscribers: ownerSubscribers,
      avatarUrl: ownerAvatar,
      avatarBg: palette.bg,
      avatarText: initials,
      avatarAccent: palette.accent,
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description: `Official YouTube channel of ${ownerName}.`,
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
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSeconds: 640,
      views: 120000,
      uploadedAt: 'Recently',
      uploadedTimestamp: Date.now(),
      category: 'Tech',
      tags: ['youtube', ownerName.toLowerCase().split(' ')[0] || 'video'],
      description: title,
      likes: 4800,
      chapters: [],
      captions: [title],
      isLive: false,
    };

    const rel = await fetchPipedSearch(title, { category: 'Tech', max: 12 });
    return {
      video,
      channel,
      relatedVideos: rel.videos.filter((v) => v.id !== videoId),
      relatedChannels: [channel, ...rel.channels],
      comments: [],
      liveChatMessages: [],
    };
  } catch {
    return null;
  }
}

export async function fetchClientChannelFallback(
  channelIdOrQuery: string,
  channelNameHint?: string
): Promise<{
  channel: Channel;
  videos: Video[];
  shorts: ShortItem[];
  liveVideos: Video[];
  playlists: ChannelPlaylist[];
  hasMoreVideos: boolean;
  nextPage: number | null;
} | null> {
  let targetId = channelIdOrQuery.trim();
  let resolvedChannel: Channel | null = null;

  // If not a canonical UC... ID, resolve via Piped channel search
  if (!targetId.startsWith('UC')) {
    const searchName =
      channelNameHint ||
      targetId.replace(/^ch_/, '').replace(/^@/, '').replace(/_/g, ' ').trim();
    if (searchName) {
      const chRes = await fetchPipedSearch(searchName, { pipedFilter: 'channels', max: 3 });
      if (chRes.matchedChannels[0]) {
        resolvedChannel = chRes.matchedChannels[0];
        targetId = resolvedChannel.id;
      }
    }
  }

  // Try Piped /channel/:id
  for (const base of PIPED_INSTANCES) {
    if (!targetId.startsWith('UC')) break;
    try {
      const res = await fetchWithTimeout(`${base}/channel/${encodeURIComponent(targetId)}`, 4500);
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.name) {
        const palette = getPaletteForId(targetId);
        const name = String(data.name).trim();
        const initials =
          name
            .split(/\s+/)
            .slice(0, 2)
            .map((w: string) => w[0] || '')
            .join('')
            .toUpperCase() || 'YT';
        resolvedChannel = {
          id: targetId,
          name,
          handle: `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'channel'}`,
          verified: Boolean(data.verified),
          subscribers: typeof data.subscriberCount === 'number' && data.subscriberCount > 0 ? data.subscriberCount : resolvedChannel?.subscribers || 0,
          avatarUrl: normalizeMediaUrl(data.avatarUrl) || resolvedChannel?.avatarUrl,
          bannerUrl: normalizeMediaUrl(data.bannerUrl),
          avatarBg: palette.bg,
          avatarText: initials,
          avatarAccent: palette.accent,
          bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
          description: data.description || resolvedChannel?.description || `Official YouTube channel of ${name}.`,
          joinedDate: 'YouTube Channel',
          totalViews: '',
        };

        const mappedStreams = mapPipedSearchItems(data.relatedStreams || [], {
          channel: resolvedChannel,
          max: 40,
        });

        // If Piped /channel/:id returned relatedStreams, use them; otherwise search by channel name
        let videos = mappedStreams.videos;
        let shorts = mappedStreams.shorts;
        const playlists: ChannelPlaylist[] = [];

        if (videos.length === 0) {
          const [vidRes, shortRes, plRes] = await Promise.allSettled([
            fetchPipedSearch(name, { channel: resolvedChannel, max: 30 }),
            fetchPipedSearch(`${name} #shorts`, { channel: resolvedChannel, forceShort: true, max: 16 }),
            fetchWithTimeout(`${base}/search?q=${encodeURIComponent(name)}&filter=playlists`, 3500).then((r) =>
              r.ok ? r.json() : null
            ),
          ]);
          if (vidRes.status === 'fulfilled') {
            videos = vidRes.value.videos.map((v) => ({
              ...v,
              channelId: resolvedChannel!.id,
              channelName: resolvedChannel!.name,
              channelAvatar: resolvedChannel!.avatarUrl,
              channelVerified: resolvedChannel!.verified,
            }));
          }
          if (shortRes.status === 'fulfilled') {
            shorts = shortRes.value.shorts.map((s) => ({
              ...s,
              channelId: resolvedChannel!.id,
              channelName: resolvedChannel!.name,
              channelHandle: resolvedChannel!.handle,
              channelAvatar: resolvedChannel!.avatarUrl,
              channelVerified: resolvedChannel!.verified,
            }));
          }
          if (plRes.status === 'fulfilled' && Array.isArray(plRes.value?.items)) {
            for (const pItem of plRes.value.items.slice(0, 12)) {
              const mp = mapInnertubePlaylistNode(pItem, resolvedChannel);
              if (mp) playlists.push(mp);
            }
          }
        }

        const liveVideos = videos.filter((v) => v.isLive || v.isPastLive || /live|stream/i.test(v.title));

        return {
          channel: resolvedChannel,
          videos,
          shorts,
          liveVideos,
          playlists,
          hasMoreVideos: videos.length >= 20,
          nextPage: videos.length >= 20 ? 2 : null,
        };
      }
    } catch {
      // Try next instance
    }
  }

  if (resolvedChannel) {
    const vidRes = await fetchPipedSearch(resolvedChannel.name, {
      channel: resolvedChannel,
      max: 24,
    });
    return {
      channel: resolvedChannel,
      videos: vidRes.videos,
      shorts: vidRes.shorts,
      liveVideos: vidRes.videos.filter((v) => v.isLive || v.isPastLive),
      playlists: [],
      hasMoreVideos: false,
      nextPage: null,
    };
  }

  return null;
}
