import type { Channel, CommentItem, ReactionType, ShortItem, Video, VideoChapter } from '../types/youtube';

export function formatViews(views: number, isLive = false): string {
  const suffix = isLive ? 'watching' : 'views';
  if (views < 1000) return `${views} ${suffix}`;
  if (views < 1_000_000) {
    const val = views / 1000;
    return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}K ${suffix}`;
  }
  if (views < 1_000_000_000) {
    const val = views / 1_000_000;
    return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}M ${suffix}`;
  }
  const val = views / 1_000_000_000;
  return `${Number(val.toFixed(1))}B ${suffix}`;
}

export function formatCompactCount(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) {
    const val = count / 1000;
    return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}K`;
  }
  const val = count / 1_000_000;
  return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}M`;
}

export function formatSubscribers(count: number): string {
  return `${formatCompactCount(count)} subscribers`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const secStr = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secStr}`;
  }
  return `${minutes}:${secStr}`;
}

export function parseTimestampToSeconds(ts: string): number {
  const parts = ts.split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function parseCompactNumberString(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const str = String(raw).trim();
  const compactMatch = str.match(/([\d,.]+)\s*([KMBkmb])?/);
  if (!compactMatch) return 0;
  const num = Number.parseFloat(compactMatch[1].replace(/,/g, ''));
  if (Number.isNaN(num)) return 0;
  const unit = compactMatch[2]?.toUpperCase();
  if (unit === 'K') return Math.round(num * 1_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  return Math.round(num);
}

export function extractChaptersFromDescription(description: string): VideoChapter[] {
  if (!description) return [];
  const lines = description.split('\n');
  const chapters: VideoChapter[] = [];
  for (const line of lines) {
    const match = line.trim().match(/(?:^|\s)(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—:|]?\s*(.+)$/);
    if (match) {
      const time = match[1];
      const title = match[2].replace(/^[-–—:|]\s*/, '').trim();
      if (title && chapters.length < 25) {
        chapters.push({ time, title });
      }
    }
  }
  return chapters;
}

export function isRealYouTubeId(id: string | undefined | null): boolean {
  if (!id) return false;
  return /^[a-zA-Z0-9_-]{11}$/.test(id);
}

const AVATAR_PALETTES = [
  { bg: '#18181b', accent: '#ef4444' },
  { bg: '#0f172a', accent: '#38bdf8' },
  { bg: '#064e3b', accent: '#10b981' },
  { bg: '#312e81', accent: '#818cf8' },
  { bg: '#7c2d12', accent: '#f97316' },
  { bg: '#4c1d95', accent: '#a78bfa' },
  { bg: '#1e293b', accent: '#f43f5e' },
];

function getPaletteForId(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

export interface MapVideoOptions {
  category?: string;
  forceLive?: boolean;
  forceMembersOnly?: boolean;
  forceShort?: boolean;
  max?: number;
}

export function mapInnertubeVideoNode(
  item: any,
  options: MapVideoOptions = {}
): { video: Video; channel: Channel } | null {
  const rawEntityId =
    typeof item?.entity_id === 'string'
      ? item.entity_id.replace(/^shorts-shelf-item-/, '')
      : undefined;
  const id: string =
    item?.id ||
    item?.video_id ||
    item?.on_tap_endpoint?.payload?.videoId ||
    rawEntityId;
  if (!id || typeof id !== 'string' || id.length < 5) return null;

  const rawTitle =
    item?.title?.toString?.() ||
    item?.title?.text ||
    item?.headline?.toString?.() ||
    item?.overlay_metadata?.primary_text?.text ||
    (typeof item?.title === 'string' ? item.title : '') ||
    (typeof item?.accessibility_text === 'string'
      ? item.accessibility_text.split(',')[0]
      : '');
  const title = rawTitle?.trim();
  if (!title || title === 'N/A') return null;

  const authorName =
    item?.author?.name?.toString?.() ||
    item?.author?.name ||
    item?.channel?.name ||
    item?.short_byline_text?.toString?.() ||
    'YouTube Creator';

  const rawChannelId = item?.author?.id || item?.channel?.id || `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const authorAvatar =
    item?.author?.thumbnails?.[0]?.url ||
    item?.channel?.thumbnails?.[0]?.url ||
    item?.author?.avatar_thumbnail_url ||
    undefined;

  const isVerified = Boolean(
    item?.author?.is_verified ||
      item?.author?.is_verified_artist ||
      item?.badges?.some?.((b: any) => /verified/i.test(b?.label || b?.tooltip || ''))
  );

  const rawBadges: string[] = Array.isArray(item?.badges)
    ? item.badges
        .map((b: any) => (typeof b === 'string' ? b : b?.label || b?.text || b?.style || ''))
        .filter(Boolean)
    : [];

  const durationSec =
    typeof item?.duration?.seconds === 'number'
      ? item.duration.seconds
      : typeof item?.duration === 'number'
      ? item.duration
      : parseTimestampToSeconds(item?.duration?.text || item?.length_text?.toString?.() || '0:00');

  const isLive = Boolean(
    options.forceLive ||
      item?.is_live ||
      rawBadges.some((b) => /live/i.test(b)) ||
      /watching/i.test(item?.view_count?.toString?.() || '') ||
      /watching/i.test(item?.short_view_count?.toString?.() || '')
  );

  const isMembersOnly = Boolean(
    options.forceMembersOnly ||
      rawBadges.some((b) => /member/i.test(b)) ||
      /members?\s*only/i.test(title)
  );

  const isShort = Boolean(
    options.forceShort ||
      item?.type === 'ReelItem' ||
      item?.type === 'ShortsLockupView' ||
      (!isLive && durationSec > 0 && durationSec <= 65 && /#shorts|\bshort\b/i.test(title))
  );

  const secondaryMeta: string = item?.overlay_metadata?.secondary_text?.text || '';
  const secondaryParts = secondaryMeta.split('·').map((s: string) => s.trim());
  const viewText =
    item?.view_count?.toString?.() ||
    item?.short_view_count?.toString?.() ||
    item?.views?.toString?.() ||
    secondaryParts[0] ||
    '';
  const parsedViews = parseCompactNumberString(viewText) || 0;

  const publishedText =
    item?.published?.toString?.() ||
    secondaryParts[1] ||
    (isLive ? 'Streaming live now' : isMembersOnly ? 'Members Early Access' : 'Recently');

  const bestThumb =
    item?.thumbnails?.[0]?.url ||
    item?.thumbnail?.[0]?.url ||
    item?.thumbnail_view_model?.image?.sources?.[0]?.url ||
    `https://i.ytimg.com/vi/${id}/hq720.jpg`;

  const descSnippet =
    item?.description_snippet?.toString?.() ||
    item?.snippets?.[0]?.text?.toString?.() ||
    `${title} — by ${authorName} on YouTube.`;

  const palette = getPaletteForId(rawChannelId);
  const initials =
    authorName
      .split(/\s+/)
      .slice(0, 2)
      .map((w: string) => w[0] || '')
      .join('')
      .toUpperCase() || 'YT';

  const handle = `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`;

  const channel: Channel = {
    id: rawChannelId,
    name: authorName,
    handle,
    verified: isVerified,
    subscribers: 240000,
    avatarUrl: authorAvatar,
    avatarBg: palette.bg,
    avatarText: initials,
    avatarAccent: palette.accent,
    bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
    description: `Official YouTube channel of ${authorName}.`,
    joinedDate: 'Joined YouTube',
    totalViews: `${formatCompactCount(parsedViews * 18)} views`,
  };

  const badges = [...rawBadges];
  if (isLive && !badges.some((b) => /live/i.test(b))) badges.unshift('LIVE');
  if (isMembersOnly && !badges.some((b) => /member/i.test(b))) badges.unshift('Members only');

  const video: Video = {
    id,
    title,
    channelId: rawChannelId,
    channelName: authorName,
    channelAvatar: authorAvatar,
    channelVerified: isVerified,
    thumbnail: bestThumb,
    durationSeconds: isLive ? 0 : durationSec || 640,
    views: parsedViews,
    uploadedAt: publishedText,
    uploadedTimestamp: Date.now() - Math.floor(Math.random() * 604800_000),
    category: options.category || (isLive ? 'Live' : isMembersOnly ? 'Members only' : 'Tech'),
    tags: [
      options.category?.toLowerCase() || 'youtube',
      authorName.toLowerCase().split(' ')[0] || 'video',
      ...(isLive ? ['live'] : []),
      ...(isMembersOnly ? ['members'] : []),
    ],
    description: descSnippet,
    likes: Math.max(120, Math.round(parsedViews * 0.048)),
    chapters: extractChaptersFromDescription(descSnippet),
    captions: [title],
    isLive,
    liveViewers: isLive ? Math.max(380, parsedViews) : undefined,
    isShort,
    isMembersOnly,
    memberTier: isMembersOnly ? 'Supporter Perk' : undefined,
    badges,
  };

  return { video, channel };
}

export function mapInnertubeShortNode(item: any): { short: ShortItem; channel: Channel } | null {
  const mapped = mapInnertubeVideoNode(item, { forceShort: true, category: 'Shorts' });
  if (!mapped) return null;
  const { video, channel } = mapped;
  const short: ShortItem = {
    id: video.id,
    title: video.title,
    channelId: channel.id,
    channelName: channel.name,
    channelHandle: channel.handle,
    channelAvatar: channel.avatarUrl,
    channelVerified: channel.verified,
    thumbnail: video.thumbnail,
    views: video.views,
    likes: video.likes,
    commentCount: Math.max(24, Math.round(video.likes * 0.03)),
    durationSeconds: video.durationSeconds > 0 && video.durationSeconds <= 65 ? video.durationSeconds : 45,
    caption: `${video.title} #shorts`,
    tags: ['shorts', ...video.tags],
  };
  return { short, channel };
}

export interface VideoFilterOptions {
  category?: string;
  query?: string;
  channelId?: string;
  subscribedChannelIds?: string[];
  watchedIds?: string[];
  channelNameLookup?: (channelId: string) => string;
}

export function filterVideos(videos: Video[], options: VideoFilterOptions): Video[] {
  const { category = 'All', query = '', channelId, subscribedChannelIds, watchedIds, channelNameLookup } = options;
  const q = query.trim().toLowerCase();

  let result = videos.filter((video) => {
    if (channelId && video.channelId !== channelId) return false;
    if (subscribedChannelIds && !subscribedChannelIds.includes(video.channelId)) return false;

    if (category && category !== 'All') {
      if (category === 'Recently uploaded') {
        // Keep all, sorted newest below
      } else if (category === 'Watched') {
        if (!watchedIds || !watchedIds.includes(video.id)) return false;
      } else if (category === 'Live') {
        if (!video.isLive) return false;
      } else if (category === 'Members only') {
        if (!video.isMembersOnly) return false;
      } else if (category === 'Shorts') {
        if (!video.isShort) return false;
      } else if (video.category.toLowerCase() !== category.toLowerCase()) {
        return false;
      }
    }

    if (q) {
      const channelName =
        video.channelName?.toLowerCase() ||
        (channelNameLookup ? channelNameLookup(video.channelId).toLowerCase() : '');
      const haystack = [
        video.title.toLowerCase(),
        video.category.toLowerCase(),
        video.description.toLowerCase(),
        channelName,
        ...video.tags.map((t) => t.toLowerCase()),
      ].join(' ');
      return haystack.includes(q);
    }

    return true;
  });

  if (category === 'Recently uploaded') {
    result = [...result].sort((a, b) => b.uploadedTimestamp - a.uploadedTimestamp);
  }

  return result;
}

export function sortComments(comments: CommentItem[], sortBy: 'top' | 'newest'): CommentItem[] {
  return [...comments].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    if (sortBy === 'newest') return b.timestamp - a.timestamp;
    return b.likes - a.likes;
  });
}

export function toggleReaction(
  current: ReactionType,
  target: 'like' | 'dislike',
  baseLikes: number
): { reaction: ReactionType; likes: number } {
  if (current === target) {
    return {
      reaction: null,
      likes: baseLikes,
    };
  }
  return {
    reaction: target,
    likes: target === 'like' ? baseLikes + 1 : baseLikes,
  };
}

export function getBackLabelForView(view?: string): string {
  switch (view) {
    case 'home':
      return 'Back to Home';
    case 'search':
      return 'Back to Search';
    case 'subscriptions':
      return 'Back to Subscriptions';
    case 'history':
      return 'Back to History';
    case 'playlists':
      return 'Back to Playlists';
    case 'watch_later':
      return 'Back to Watch later';
    case 'liked':
      return 'Back to Liked videos';
    case 'channel':
      return 'Back to Channel';
    case 'shorts':
      return 'Back to Shorts';
    case 'watch':
      return 'Back to previous video';
    case 'settings':
      return 'Back to Settings';
    default:
      return 'Back to Home';
  }
}

export const CATEGORY_SEARCH_QUERIES: Record<string, string> = {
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

export function extractYouTubeIdFromUrl(urlOrId: string | undefined | null): string {
  if (!urlOrId || typeof urlOrId !== 'string') return '';
  const trimmed = urlOrId.trim();
  if (isRealYouTubeId(trimmed)) return trimmed;
  const vMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (vMatch?.[1]) return vMatch[1];
  const pathMatch = trimmed.match(/\/(?:shorts|watch|embed|v)\/([a-zA-Z0-9_-]{11})/);
  if (pathMatch?.[1]) return pathMatch[1];
  return '';
}

export function mapPipedSearchItems(
  items: any[],
  options: MapVideoOptions = {}
): { videos: Video[]; shorts: ShortItem[]; channels: Channel[] } {
  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channels = new Map<string, Channel>();

  if (!Array.isArray(items)) {
    return { videos, shorts, channels: [] };
  }

  const max = options.max ?? 16;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (videos.length >= max && (!options.forceShort || shorts.length >= max)) break;

    const id = extractYouTubeIdFromUrl(item.url || item.id);
    if (!isRealYouTubeId(id)) continue;

    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;

    const authorName =
      typeof item.uploaderName === 'string' && item.uploaderName.trim()
        ? item.uploaderName.trim()
        : 'YouTube Creator';

    let authorId = `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    if (typeof item.uploaderUrl === 'string') {
      const chMatch = item.uploaderUrl.match(/\/channel\/([^/?#]+)/);
      if (chMatch?.[1]) authorId = chMatch[1];
    }

    const durationSec = typeof item.duration === 'number' && item.duration > 0 ? item.duration : 0;
    const isLive = Boolean(options.forceLive || item.duration === -1 || item.isLive);
    const views = typeof item.views === 'number' && item.views >= 0 ? item.views : 0;

    const normalized = {
      id,
      title,
      author: {
        id: authorId,
        name: authorName,
        thumbnails: item.uploaderAvatar ? [{ url: item.uploaderAvatar }] : [],
        is_verified: Boolean(item.uploaderVerified),
      },
      duration: { seconds: durationSec },
      view_count: String(views),
      published: item.uploadedDate || (isLive ? 'Streaming live now' : 'Recently'),
      thumbnails: [{ url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }],
      is_live: isLive,
      description_snippet: item.shortDescription || '',
    };

    const treatAsShort = Boolean(
      options.forceShort || item.isShort || (!isLive && durationSec > 0 && durationSec <= 65 && /#shorts/i.test(title))
    );

    if (treatAsShort) {
      const mappedShort = mapInnertubeShortNode(normalized);
      if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
        shorts.push(mappedShort.short);
        channels.set(mappedShort.channel.id, mappedShort.channel);
      }
    } else {
      const mapped = mapInnertubeVideoNode(normalized, options);
      if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
        videos.push(mapped.video);
        channels.set(mapped.channel.id, mapped.channel);
      }
    }
  }

  return { videos, shorts, channels: Array.from(channels.values()) };
}

export function normalizeRawRendererNode(vr: any): any | null {
  if (!vr || typeof vr !== 'object') return null;
  const id = typeof vr.videoId === 'string' ? vr.videoId : '';
  if (!isRealYouTubeId(id)) return null;

  const title =
    vr.title?.runs?.map((r: any) => r?.text || '').join('') ||
    vr.title?.simpleText ||
    vr.headline?.simpleText ||
    '';
  if (!title) return null;

  const authorRun = vr.ownerText?.runs?.[0] || vr.longBylineText?.runs?.[0] || vr.shortBylineText?.runs?.[0];
  const authorName = authorRun?.text || 'YouTube Creator';
  const authorId =
    authorRun?.navigationEndpoint?.browseEndpoint?.browseId ||
    `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const authorThumb =
    vr.channelThumbnailSupportedRenderers?.channelThumbnailWithBadgeRenderer?.thumbnail?.thumbnails?.[0]?.url ||
    vr.channelThumbnail?.thumbnails?.[0]?.url;

  const isVerified = Boolean(
    vr.ownerBadges?.some((b: any) => /verified/i.test(b?.metadataBadgeRenderer?.tooltip || b?.metadataBadgeRenderer?.style || ''))
  );

  const lengthText = vr.lengthText?.simpleText || vr.lengthText?.runs?.[0]?.text || '';
  const viewText =
    vr.viewCountText?.simpleText ||
    vr.viewCountText?.runs?.map((r: any) => r?.text || '').join('') ||
    vr.shortViewCountText?.simpleText ||
    '';
  const publishedText = vr.publishedTimeText?.simpleText || '';
  const badges = Array.isArray(vr.badges)
    ? vr.badges.map((b: any) => b?.metadataBadgeRenderer?.label || '').filter(Boolean)
    : [];
  const isLive = Boolean(
    badges.some((b: string) => /live/i.test(b)) ||
      vr.thumbnailOverlays?.some((o: any) => o?.thumbnailOverlayTimeStatusRenderer?.style === 'LIVE') ||
      /watching/i.test(viewText)
  );
  const descSnippet =
    vr.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map((r: any) => r?.text || '').join('') ||
    vr.descriptionSnippet?.runs?.map((r: any) => r?.text || '').join('') ||
    '';

  const thumbs = vr.thumbnail?.thumbnails || [];
  const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  return {
    id,
    title,
    author: {
      id: authorId,
      name: authorName,
      thumbnails: authorThumb ? [{ url: authorThumb }] : [],
      is_verified: isVerified,
    },
    duration: lengthText ? { text: lengthText, seconds: parseTimestampToSeconds(lengthText) } : undefined,
    view_count: viewText,
    published: publishedText,
    thumbnails: [{ url: bestThumb }],
    badges,
    is_live: isLive,
    description_snippet: descSnippet,
  };
}

export function extractVideosFromYouTubeHtml(
  html: string,
  options: MapVideoOptions = {}
): { videos: Video[]; shorts: ShortItem[]; channels: Channel[] } {
  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channels = new Map<string, Channel>();

  if (!html || typeof html !== 'string') {
    return { videos, shorts, channels: [] };
  }

  const marker = 'var ytInitialData = ';
  let start = html.indexOf(marker);
  let jsonStart = start >= 0 ? start + marker.length : -1;
  if (jsonStart < 0) {
    const altMarker = 'window["ytInitialData"] = ';
    start = html.indexOf(altMarker);
    jsonStart = start >= 0 ? start + altMarker.length : -1;
  }
  if (jsonStart < 0) {
    return { videos, shorts, channels: [] };
  }

  const scriptEnd = html.indexOf(';</script>', jsonStart);
  if (scriptEnd < 0) {
    return { videos, shorts, channels: [] };
  }

  try {
    const parsed = JSON.parse(html.slice(jsonStart, scriptEnd));
    const max = options.max ?? 16;

    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (videos.length >= max && (!options.forceShort || shorts.length >= max)) return;

      if (node.videoRenderer) {
        const normalized = normalizeRawRendererNode(node.videoRenderer);
        if (normalized) {
          if (options.forceShort) {
            const mappedShort = mapInnertubeShortNode(normalized);
            if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
              shorts.push(mappedShort.short);
              channels.set(mappedShort.channel.id, mappedShort.channel);
            }
          } else {
            const mapped = mapInnertubeVideoNode(normalized, options);
            if (mapped && !videos.some((v) => v.id === mapped.video.id)) {
              videos.push(mapped.video);
              channels.set(mapped.channel.id, mapped.channel);
            }
          }
        }
      }

      if (node.reelItemRenderer?.videoId) {
        const rr = node.reelItemRenderer;
        const normalized = {
          id: rr.videoId,
          title: rr.headline?.simpleText || rr.accessibility?.accessibilityData?.label || 'YouTube Short',
          author: { id: `ch_${rr.videoId}`, name: 'YouTube Creator' },
          duration: { seconds: 45 },
          view_count: rr.viewCountText?.simpleText || '',
          thumbnails: rr.thumbnail?.thumbnails || [{ url: `https://i.ytimg.com/vi/${rr.videoId}/hq720.jpg` }],
        };
        const mappedShort = mapInnertubeShortNode(normalized);
        if (mappedShort && !shorts.some((s) => s.id === mappedShort.short.id)) {
          shorts.push(mappedShort.short);
          channels.set(mappedShort.channel.id, mappedShort.channel);
        }
      }

      if (Array.isArray(node)) {
        for (const item of node) walk(item);
      } else {
        for (const key of Object.keys(node)) {
          walk(node[key]);
        }
      }
    };

    walk(parsed);
  } catch {
    // Ignore malformed JSON blocks
  }

  return { videos, shorts, channels: Array.from(channels.values()) };
}


