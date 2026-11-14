import {
  CATEGORY_SEARCH_QUERIES,
  isRealYouTubeId,
  mapPipedSearchItems,
  type MapVideoOptions,
} from './youtubeLogic';
import type { Channel, ShortItem, Video } from '../types/youtube';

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
  options: MapVideoOptions = {}
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }> {
  for (const base of PIPED_INSTANCES) {
    try {
      const url = `${base}/search?q=${encodeURIComponent(query)}&filter=videos`;
      const res = await fetchWithTimeout(url, 4000);
      if (!res.ok) continue;
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
      const mapped = mapPipedSearchItems(items, options);
      if (mapped.videos.length > 0 || mapped.shorts.length > 0) {
        return mapped;
      }
    } catch {
      // Try next instance
    }
  }
  return { videos: [], shorts: [], channels: [] };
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
): Promise<{ videos: Video[]; shorts: ShortItem[]; channels: Channel[] }> {
  return fetchPipedSearch(query, { category: 'Tech', max: 18 });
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
      subscribers: 240000,
      avatarBg: '#18181b',
      avatarText: initials,
      avatarAccent: '#ef4444',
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
      channelVerified: false,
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
