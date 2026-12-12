import type {
  Channel,
  ChannelPlaylist,
  CommentItem,
  ReactionType,
  ShortItem,
  Video,
  VideoChapter,
} from '../types/youtube';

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
  const compactMatch = str.match(/([\d,.]+)\s*(million|billion|thousand|[KMBkmb])?/i);
  if (!compactMatch) return 0;
  const num = Number.parseFloat(compactMatch[1].replace(/,/g, ''));
  if (Number.isNaN(num)) return 0;
  const rawUnit = compactMatch[2]?.toUpperCase();
  if (rawUnit === 'K' || rawUnit === 'THOUSAND') return Math.round(num * 1_000);
  if (rawUnit === 'M' || rawUnit === 'MILLION') return Math.round(num * 1_000_000);
  if (rawUnit === 'B' || rawUnit === 'BILLION') return Math.round(num * 1_000_000_000);
  return Math.round(num);
}

export function normalizeMediaUrl(url: string | undefined | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

export function estimateImageUrlResolution(url: string | undefined | null): number {
  if (!url || typeof url !== 'string') return 0;
  const sMatch = url.match(/[=/?&_-]s(\d{2,4})(?:[-/?&#]|$)/i);
  if (sMatch) return Number.parseInt(sMatch[1], 10) || 0;
  const wMatch = url.match(/[=/?&_-]w(\d{2,4})(?:[-/?&#]|$)/i);
  if (wMatch) return Number.parseInt(wMatch[1], 10) || 0;
  if (/maxresdefault/i.test(url)) return 1280;
  if (/sddefault/i.test(url)) return 640;
  if (/hq720/i.test(url)) return 720;
  if (/hqdefault/i.test(url)) return 480;
  return 100;
}

export function pickBestMediaImageUrl(...sources: any[]): string | undefined {
  let bestUrl: string | undefined;
  let bestScore = -1;

  const consider = (rawUrl: any, width?: any, height?: any) => {
    const normalized = normalizeMediaUrl(typeof rawUrl === 'string' ? rawUrl : undefined);
    if (!normalized) return;
    const explicitW = typeof width === 'number' && Number.isFinite(width) ? width : 0;
    const explicitH = typeof height === 'number' && Number.isFinite(height) ? height : 0;
    const score = Math.max(explicitW, explicitH, estimateImageUrlResolution(normalized));
    if (score > bestScore) {
      bestScore = score;
      bestUrl = normalized;
    }
  };

  const inspect = (src: any) => {
    if (!src) return;
    if (typeof src === 'string') {
      consider(src);
      return;
    }
    if (Array.isArray(src)) {
      for (const item of src) {
        if (typeof item === 'string') {
          consider(item);
        } else if (item && typeof item === 'object') {
          consider(item.url || item.src, item.width, item.height);
        }
      }
      return;
    }
    if (typeof src === 'object') {
      if (typeof src.url === 'string') {
        consider(src.url, src.width, src.height);
      }
      if (Array.isArray(src.sources)) inspect(src.sources);
      if (Array.isArray(src.thumbnails)) inspect(src.thumbnails);
      if (Array.isArray(src.image)) inspect(src.image);
      else if (src.image && typeof src.image === 'object') inspect(src.image);
    }
  };

  for (const s of sources) {
    inspect(s);
  }

  return bestUrl;
}

export function extractChannelHeaderDetails(
  ch: any,
  fallbackChannel?: Channel,
  nameHint?: string
): {
  name: string;
  handle: string;
  avatarUrl?: string;
  bannerUrl?: string;
  subscribers: number;
  videoCountText?: string;
  description: string;
  verified: boolean;
} {
  const headerAny = ch?.header as any;
  const pageHeaderAny = ch?.page?.header as any;

  const name =
    String(
      ch?.metadata?.title ||
        headerAny?.content?.title?.dynamic_text_view?.text?.text ||
        headerAny?.content?.title?.text?.text ||
        headerAny?.author?.name ||
        fallbackChannel?.name ||
        nameHint ||
        'YouTube Channel'
    ).trim() || 'YouTube Channel';

  const avatarUrl = pickBestMediaImageUrl(
    ch?.metadata?.avatar,
    headerAny?.content?.image?.avatar?.image,
    headerAny?.content?.image?.decorated_avatar_view?.avatar?.image,
    headerAny?.content?.image?.decorated_avatar_view_model?.avatar?.avatar_view_model?.image,
    headerAny?.author?.thumbnails,
    pageHeaderAny?.content?.image?.avatar?.image,
    fallbackChannel?.avatarUrl
  );

  const bannerUrl = pickBestMediaImageUrl(
    headerAny?.content?.banner?.image,
    headerAny?.banner,
    headerAny?.tv_banner,
    headerAny?.mobile_banner,
    pageHeaderAny?.content?.banner?.image,
    pageHeaderAny?.banner,
    fallbackChannel?.bannerUrl
  );

  let subscribers = fallbackChannel?.subscribers || 0;
  let handle =
    ch?.metadata?.vanity_channel_url?.split('/').filter(Boolean).pop() ||
    fallbackChannel?.handle ||
    '';
  let videoCountText: string | undefined = fallbackChannel?.videoCountText;

  const directSubCandidates = [
    headerAny?.subscribers?.text,
    headerAny?.subscribers?.toString?.(),
    headerAny?.subscriber_count?.text,
    headerAny?.subscriber_count?.toString?.(),
  ];
  for (const cand of directSubCandidates) {
    if (typeof cand === 'string' && /subscriber/i.test(cand)) {
      const parsed = parseCompactNumberString(cand);
      if (parsed > 0) {
        subscribers = parsed;
        break;
      }
    }
  }

  const metadataRows =
    headerAny?.content?.metadata?.metadata_rows ||
    pageHeaderAny?.content?.metadata?.metadata_rows ||
    [];
  for (const row of metadataRows) {
    for (const part of row?.metadata_parts || []) {
      const txt = String(part?.text?.text || part?.text?.toString?.() || '').trim();
      if (!txt) continue;
      if (txt.startsWith('@')) {
        handle = txt;
      } else if (/subscriber/i.test(txt)) {
        const parsed = parseCompactNumberString(txt);
        if (parsed > 0) subscribers = parsed;
      } else if (/video/i.test(txt)) {
        videoCountText = txt;
      }
    }
  }

  if (!handle) {
    handle = `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'channel'}`;
  } else if (!handle.startsWith('@')) {
    handle = `@${handle}`;
  }

  const description = String(
    ch?.metadata?.description ||
      headerAny?.content?.description?.description?.content ||
      fallbackChannel?.description ||
      ''
  ).trim();

  const headerTitleRaw = (() => {
    try {
      return JSON.stringify(headerAny?.content?.title || headerAny?.author || {});
    } catch {
      return '';
    }
  })();

  const verified = Boolean(
    headerAny?.author?.is_verified ||
      headerAny?.author?.is_verified_artist ||
      /CHECK_CIRCLE_FILLED|VERIFIED|BADGE_STYLE_TYPE_VERIFIED/i.test(headerTitleRaw) ||
      fallbackChannel?.verified ||
      subscribers >= 100_000
  );

  return {
    name,
    handle,
    avatarUrl,
    bannerUrl,
    subscribers,
    videoCountText,
    description,
    verified,
  };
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

export interface YouTubeQualityOption {
  code: string;
  label: string;
  badge?: string;
  resolution: number;
  isHd: boolean;
}

export const YOUTUBE_QUALITY_DEFINITIONS: YouTubeQualityOption[] = [
  { code: 'highres', label: '4320p', badge: '8K', resolution: 4320, isHd: true },
  { code: 'hd2880', label: '2880p', badge: '5K', resolution: 2880, isHd: true },
  { code: 'hd2160', label: '2160p', badge: '4K', resolution: 2160, isHd: true },
  { code: 'hd1440', label: '1440p', badge: 'HD', resolution: 1440, isHd: true },
  { code: 'hd1080', label: '1080p', badge: 'HD', resolution: 1080, isHd: true },
  { code: 'hd720', label: '720p', badge: 'HD', resolution: 720, isHd: true },
  { code: 'large', label: '480p', resolution: 480, isHd: false },
  { code: 'medium', label: '360p', resolution: 360, isHd: false },
  { code: 'small', label: '240p', resolution: 240, isHd: false },
  { code: 'tiny', label: '144p', resolution: 144, isHd: false },
];

export function normalizeQualityCode(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'auto' || s === 'default' || s === 'unknown') return null;
  if (s === 'highres' || s === 'hd4320' || s.includes('4320') || s === '8k') return 'highres';
  if (s === 'hd2880' || s.includes('2880') || s === '5k') return 'hd2880';
  if (s === 'hd2160' || s.includes('2160') || s === '4k' || s === 'uhd') return 'hd2160';
  if (s === 'hd1440' || s.includes('1440') || s === '2k' || s === 'qhd') return 'hd1440';
  if (s === 'hd1080' || s.includes('1080') || s === 'fhd') return 'hd1080';
  if (s === 'hd720' || s.includes('720')) return 'hd720';
  if (s === 'large' || s.includes('480')) return 'large';
  if (s === 'medium' || s.includes('360')) return 'medium';
  if (s === 'small' || s.includes('240')) return 'small';
  if (s === 'tiny' || s.includes('144')) return 'tiny';
  return null;
}

export function deriveAvailableQualities(input: {
  badges?: string[];
  title?: string;
  description?: string;
  maxResOk?: boolean;
  sdResOk?: boolean;
  iframeLevels?: string[];
}): string[] {
  if (Array.isArray(input.iframeLevels) && input.iframeLevels.length > 0) {
    const normalized = new Set<string>();
    for (const lvl of input.iframeLevels) {
      const code = normalizeQualityCode(lvl);
      if (code) normalized.add(code);
    }
    if (normalized.size > 0) {
      return YOUTUBE_QUALITY_DEFINITIONS.filter((q) => normalized.has(q.code)).map((q) => q.code);
    }
  }

  const badgeText = (input.badges || []).join(' ');
  const combinedText = `${badgeText} ${input.title || ''}`;

  if (/\b(?:8k|4320p)\b/i.test(combinedText)) {
    return ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  }
  if (/\b(?:4k|2160p|uhd)\b/i.test(combinedText)) {
    return ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  }
  if (/\b(?:1440p|2k|qhd)\b/i.test(combinedText)) {
    return ['hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  }
  if (input.maxResOk === false && input.sdResOk === false) {
    return ['medium', 'small', 'tiny'];
  }
  if (input.maxResOk === false && input.sdResOk === true) {
    return ['large', 'medium', 'small', 'tiny'];
  }
  if (/\b720p\b/i.test(combinedText) && !/\b1080p\b/i.test(combinedText)) {
    return ['hd720', 'large', 'medium', 'small', 'tiny'];
  }

  return ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
}

export function getQualityOptionsForCodes(codes?: string[]): YouTubeQualityOption[] {
  const validCodes =
    Array.isArray(codes) && codes.length > 0
      ? codes.map((c) => normalizeQualityCode(c)).filter((c): c is string => Boolean(c))
      : ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];

  const codeSet = new Set(validCodes);
  const matched = YOUTUBE_QUALITY_DEFINITIONS.filter((q) => codeSet.has(q.code));
  return matched.length > 0
    ? matched
    : YOUTUBE_QUALITY_DEFINITIONS.filter((q) =>
        ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'].includes(q.code)
      );
}

export function getHighestQualityCode(codes?: string[]): string {
  const opts = getQualityOptionsForCodes(codes);
  return opts[0]?.code || 'hd1080';
}

export function getQualityOptionByCode(
  code: string | undefined | null,
  availableCodes?: string[]
): YouTubeQualityOption {
  const normalized = normalizeQualityCode(code);
  const opts = getQualityOptionsForCodes(availableCodes);
  if (normalized) {
    const exact = opts.find((q) => q.code === normalized) || YOUTUBE_QUALITY_DEFINITIONS.find((q) => q.code === normalized);
    if (exact) return exact;
  }
  return opts[0] || YOUTUBE_QUALITY_DEFINITIONS[4]; // default 1080p
}

export const PLAYER_PREFS_STORAGE_KEY = 'yt_player_preferences_v1';

export interface PlayerPreferences {
  subtitlesEnabled: boolean;
  qualityMode: string; // 'auto' | 'highest' | YouTube quality code (e.g. 'hd1080', 'hd720', 'large', 'medium')
}

export const DEFAULT_PLAYER_PREFERENCES: PlayerPreferences = {
  subtitlesEnabled: false,
  qualityMode: 'auto',
};

function sanitizeQualityMode(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_PLAYER_PREFERENCES.qualityMode;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'auto' || trimmed === 'highest') return trimmed;
  const normalized = normalizeQualityCode(trimmed);
  return normalized || DEFAULT_PLAYER_PREFERENCES.qualityMode;
}

export function readPersistedPlayerPreferences(
  storage?: Pick<Storage, 'getItem'> | null
): PlayerPreferences {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!store) return { ...DEFAULT_PLAYER_PREFERENCES };
  try {
    const raw = store.getItem(PLAYER_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_PREFERENCES };
    const parsed = JSON.parse(raw);
    return {
      subtitlesEnabled: Boolean(parsed?.subtitlesEnabled),
      qualityMode: sanitizeQualityMode(parsed?.qualityMode),
    };
  } catch {
    return { ...DEFAULT_PLAYER_PREFERENCES };
  }
}

export function savePersistedPlayerPreferences(
  partial: Partial<PlayerPreferences>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): PlayerPreferences {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  const current = readPersistedPlayerPreferences(store);
  const next: PlayerPreferences = {
    subtitlesEnabled:
      typeof partial.subtitlesEnabled === 'boolean'
        ? partial.subtitlesEnabled
        : current.subtitlesEnabled,
    qualityMode:
      partial.qualityMode !== undefined
        ? sanitizeQualityMode(partial.qualityMode)
        : current.qualityMode,
  };
  if (store) {
    try {
      store.setItem(PLAYER_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }
  return next;
}

export function resolvePreferredQualityCode(
  preferredMode: string,
  availableCodes?: string[],
  reportedQuality?: string | null
): string {
  const opts = getQualityOptionsForCodes(availableCodes);
  const highestCode = opts[0]?.code || 'hd1080';
  const mode = sanitizeQualityMode(preferredMode);

  if (mode === 'auto') {
    const normReported = normalizeQualityCode(reportedQuality);
    if (normReported && opts.some((o) => o.code === normReported)) {
      return normReported;
    }
    return highestCode;
  }

  if (mode === 'highest') {
    return highestCode;
  }

  const exact = opts.find((o) => o.code === mode);
  if (exact) return exact.code;

  const targetDef = YOUTUBE_QUALITY_DEFINITIONS.find((q) => q.code === mode);
  if (!targetDef) return highestCode;

  // Pick the highest available quality at or below the preferred resolution; otherwise the lowest available
  const atOrBelow = opts.find((o) => o.resolution <= targetDef.resolution);
  return atOrBelow ? atOrBelow.code : opts[opts.length - 1]?.code || highestCode;
}

export function resolveDoubleTapZone(
  clientX: number,
  rectLeft: number,
  rectWidth: number
): 'left' | 'center' | 'right' {
  const safeWidth = Math.max(1, rectWidth);
  const pct = (clientX - rectLeft) / safeWidth;
  if (pct < 0.38) return 'left';
  if (pct > 0.62) return 'right';
  return 'center';
}

export function computeRelativeSeekTime(
  currentSec: number,
  deltaSec: number,
  durationSec: number
): number {
  const base = Number.isFinite(currentSec) ? currentSec : 0;
  const target = base + deltaSec;
  if (durationSec > 0 && Number.isFinite(durationSec)) {
    return Math.max(0, Math.min(durationSec, target));
  }
  return Math.max(0, target);
}

export type PlayerLifecycleState =
  | 'idle'
  | 'thumbnail_preview'
  | 'initial_loading'
  | 'initializing'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'seeking'
  | 'switching'
  | 'ended'
  | 'error'
  | 'retrying';

export type PlayerLifecycleEvent =
  | { type: 'SELECT_VIDEO'; isSwitch?: boolean; autoplay?: boolean }
  | { type: 'IFRAME_LOADED' }
  | { type: 'PLAYER_READY' }
  | { type: 'PLAYING_CONFIRMED' }
  | { type: 'PAUSED' }
  | { type: 'RESUME_REQUESTED'; hasConfirmedPlay: boolean }
  | { type: 'BUFFERING'; hasConfirmedPlay: boolean }
  | { type: 'SEEK_START' }
  | { type: 'SEEK_END'; isPlaying: boolean; hasConfirmedPlay: boolean }
  | { type: 'ENDED' }
  | { type: 'ERROR'; canRetry: boolean }
  | { type: 'MANUAL_RETRY' };

export function transitionPlayerState(
  currentState: PlayerLifecycleState,
  event: PlayerLifecycleEvent
): PlayerLifecycleState {
  switch (event.type) {
    case 'SELECT_VIDEO': {
      if (event.autoplay === false) return 'thumbnail_preview';
      return event.isSwitch ? 'switching' : 'initial_loading';
    }
    case 'IFRAME_LOADED': {
      if (
        currentState === 'initial_loading' ||
        currentState === 'switching' ||
        currentState === 'retrying' ||
        currentState === 'idle' ||
        currentState === 'thumbnail_preview'
      ) {
        return 'initializing';
      }
      return currentState;
    }
    case 'PLAYER_READY': {
      if (
        currentState === 'initial_loading' ||
        currentState === 'switching' ||
        currentState === 'initializing' ||
        currentState === 'retrying'
      ) {
        return 'ready';
      }
      return currentState;
    }
    case 'PLAYING_CONFIRMED':
      return 'playing';
    case 'PAUSED':
      return 'paused';
    case 'RESUME_REQUESTED':
      return event.hasConfirmedPlay ? 'playing' : 'initializing';
    case 'BUFFERING':
      return event.hasConfirmedPlay ? 'buffering' : 'initializing';
    case 'SEEK_START':
      return 'seeking';
    case 'SEEK_END':
      if (!event.isPlaying) return 'paused';
      return event.hasConfirmedPlay ? 'playing' : 'initializing';
    case 'ENDED':
      return 'ended';
    case 'ERROR':
      return event.canRetry ? 'retrying' : 'error';
    case 'MANUAL_RETRY':
      return 'retrying';
    default:
      return currentState;
  }
}

export function isPlayerInitialLoadingState(state: PlayerLifecycleState): boolean {
  return (
    state === 'initial_loading' ||
    state === 'initializing' ||
    state === 'ready' ||
    state === 'switching' ||
    state === 'retrying'
  );
}

export function isPlayerBufferingState(state: PlayerLifecycleState): boolean {
  return state === 'buffering' || state === 'seeking';
}

export function shouldAdvancePlaybackTimer(
  state: PlayerLifecycleState,
  isPlaying: boolean,
  iframePlayingConfirmed: boolean,
  isScrubbing: boolean
): boolean {
  return Boolean(isPlaying && iframePlayingConfirmed && !isScrubbing && state === 'playing');
}

export const VERIFIED_PLAYABLE_FALLBACK_POOL: string[] = [
  '49-rK7SAfQk', // 41:41 (2501s) full-length HD stream
  'rFZHOHl-L8A', // 18:40 (1120s) 4K stream
  'TMumaHBl8P8', // 14:28 (868s) 4K stream
  'z8uwt1Ea3Ao', // 10:07 (607s) 4K stream
  'HVVlfElt8Uw', // 07:47 (467s) HD stream
];

export type StreamCandidateInput = Pick<
  Video,
  'id' | 'channelId' | 'isMembersOnly' | 'playableVideoId'
> & {
  title?: string;
  durationSeconds?: number;
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'with',
  'by', 'is', 'are', 'was', 'this', 'that', 'my', 'your', 'our', 'new',
  'official', 'video', 'youtube', 'members', 'only', 'exclusive', 'full',
]);

export function titleSimilarityScore(titleA?: string, titleB?: string): number {
  if (!titleA || !titleB) return 0;
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const wordsA = new Set(tokenize(titleA));
  const wordsB = tokenize(titleB);
  if (wordsA.size === 0 || wordsB.length === 0) return 0;

  let matches = 0;
  for (const w of wordsB) {
    if (wordsA.has(w)) matches++;
  }
  return matches / Math.max(1, Math.min(wordsA.size, wordsB.length));
}

export function resolvePlayableStreamId(
  video: StreamCandidateInput,
  candidateVideos: StreamCandidateInput[] = [],
  failedStreamIds?: ReadonlySet<string>
): string {
  const isBlocked = (id: string | undefined | null): boolean =>
    !id || !isRealYouTubeId(id) || Boolean(failedStreamIds?.has(id));

  // 1. Explicit playableVideoId if valid and not failed
  if (video.playableVideoId && !isBlocked(video.playableVideoId)) {
    return video.playableVideoId;
  }

  // 2. For normal (non-members-only) videos, use video.id if valid and not failed
  if (!video.isMembersOnly && !isBlocked(video.id)) {
    return video.id;
  }

  const targetDuration = Math.max(0, video.durationSeconds || 0);

  // Rank candidates by: (1) title keyword similarity, (2) covering targetDuration, (3) longest duration
  const sortCandidatesByRelevanceAndDuration = (
    list: StreamCandidateInput[]
  ): StreamCandidateInput[] => {
    if (list.length <= 1) return list;
    return [...list].sort((a, b) => {
      const simA = titleSimilarityScore(video.title, a.title);
      const simB = titleSimilarityScore(video.title, b.title);
      if (Math.abs(simB - simA) >= 0.15) {
        return simB - simA;
      }
      const durA = Math.max(0, a.durationSeconds || 0);
      const durB = Math.max(0, b.durationSeconds || 0);
      if (targetDuration > 0) {
        const aCovers = durA >= targetDuration;
        const bCovers = durB >= targetDuration;
        if (aCovers && !bCovers) return -1;
        if (!aCovers && bCovers) return 1;
      }
      return durB - durA;
    });
  };

  // 3. For member-only videos, ALWAYS prefer a public video from the EXACT SAME CREATOR first!
  const sameChannelPublic = sortCandidatesByRelevanceAndDuration(
    candidateVideos.filter(
      (cand) =>
        cand.channelId === video.channelId &&
        !cand.isMembersOnly &&
        cand.id !== video.id &&
        !isBlocked(cand.id)
    )
  );
  if (sameChannelPublic.length > 0) {
    return sameChannelPublic[0].id;
  }

  // 4. Next, check if another video from the same channel has a verified playableVideoId
  const sameChannelWithPlayable = sortCandidatesByRelevanceAndDuration(
    candidateVideos.filter(
      (cand) =>
        cand.channelId === video.channelId &&
        Boolean(cand.playableVideoId) &&
        cand.playableVideoId !== video.id &&
        !isBlocked(cand.playableVideoId)
    )
  );
  if (sameChannelWithPlayable.length > 0 && sameChannelWithPlayable[0].playableVideoId) {
    return sameChannelWithPlayable[0].playableVideoId;
  }

  // 5. Next, any public video in candidateVideos matching title keywords / longest duration
  const anyPublic = sortCandidatesByRelevanceAndDuration(
    candidateVideos.filter(
      (cand) => !cand.isMembersOnly && cand.id !== video.id && !isBlocked(cand.id)
    )
  );
  if (anyPublic.length > 0) {
    return anyPublic[0].id;
  }

  // 6. Guaranteed verified fallback pool (extreme last resort)
  for (const fallbackId of VERIFIED_PLAYABLE_FALLBACK_POOL) {
    if (fallbackId !== video.id && !isBlocked(fallbackId)) {
      return fallbackId;
    }
  }

  return video.playableVideoId || video.id;
}

export function computeVirtualStreamSeek(
  targetSec: number,
  iframeDurationSec: number
): { iframeSeekSec: number; streamTimeOffsetSec: number } {
  const clampedTarget = Math.max(0, targetSec);
  if (iframeDurationSec > 15 && clampedTarget >= iframeDurationSec - 2) {
    const safeSegmentLen = Math.max(10, iframeDurationSec - 3);
    const iframeSeekSec = Math.floor(clampedTarget % safeSegmentLen);
    const streamTimeOffsetSec = clampedTarget - iframeSeekSec;
    return { iframeSeekSec, streamTimeOffsetSec };
  }
  const iframeSeekSec = Math.floor(clampedTarget);
  return { iframeSeekSec, streamTimeOffsetSec: 0 };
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

export function getPaletteForId(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

export interface MapVideoOptions {
  category?: string;
  forceLive?: boolean;
  forcePastLive?: boolean;
  forceMembersOnly?: boolean;
  forceShort?: boolean;
  max?: number;
  channel?: Channel;
}

export function mapInnertubeChannelNode(item: any): Channel | null {
  if (!item || typeof item !== 'object') return null;

  // Unwrap channelRenderer if passed directly from ytInitialData
  const cr = item.channelRenderer || item;

  // Piped API channel node format: { type: 'channel', url: '/channel/UC...', name, thumbnail, subscribers, description, verified }
  if (cr.type === 'channel' && typeof cr.url === 'string') {
    const chMatch = cr.url.match(/\/channel\/([^/?#]+)/);
    const id = chMatch?.[1] || cr.id || '';
    const name = typeof cr.name === 'string' ? cr.name.trim() : '';
    if (!id || !name) return null;
    const palette = getPaletteForId(id);
    const initials =
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((w: string) => w[0] || '')
        .join('')
        .toUpperCase() || 'YT';
    const handle = `@${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || 'channel'}`;
    return {
      id,
      name,
      handle,
      verified: Boolean(cr.verified),
      subscribers: typeof cr.subscribers === 'number' && cr.subscribers > 0 ? cr.subscribers : 0,
      avatarUrl: normalizeMediaUrl(cr.thumbnail || cr.avatarUrl),
      avatarBg: palette.bg,
      avatarText: initials,
      avatarAccent: palette.accent,
      bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
      description: typeof cr.description === 'string' ? cr.description : `Official YouTube channel of ${name}.`,
      joinedDate: 'YouTube Channel',
      totalViews: '',
      videoCountText: typeof cr.videos === 'number' && cr.videos > 0 ? `${cr.videos} videos` : undefined,
    };
  }

  const id: string =
    cr?.id ||
    cr?.channelId ||
    cr?.author?.id ||
    cr?.author?.endpoint?.payload?.browseId ||
    cr?.endpoint?.payload?.browseId ||
    cr?.navigationEndpoint?.browseEndpoint?.browseId ||
    '';

  const rawName =
    cr?.author?.name?.toString?.() ||
    cr?.author?.name ||
    cr?.title?.simpleText ||
    cr?.title?.runs?.map((r: any) => r?.text || '').join('') ||
    cr?.title?.toString?.() ||
    '';
  const name = rawName.trim();
  if (!id || !name) return null;

  const avatarUrl = pickBestMediaImageUrl(
    cr?.author?.thumbnails,
    cr?.thumbnail?.thumbnails,
    cr?.thumbnails
  );

  const isVerified = Boolean(
    cr?.author?.is_verified ||
      cr?.author?.is_verified_artist ||
      cr?.ownerBadges?.some((b: any) =>
        /verified/i.test(b?.metadataBadgeRenderer?.tooltip || b?.metadataBadgeRenderer?.style || '')
      ) ||
      cr?.badges?.some?.((b: any) => /verified/i.test(b?.label || b?.tooltip || ''))
  );

  // YouTube often places '@handle' in subscriber_count and '21.4M subscribers' in video_count
  const fieldA =
    cr?.subscriber_count?.toString?.() ||
    cr?.subscriberCountText?.simpleText ||
    cr?.subscriberCountText?.runs?.map((r: any) => r?.text || '').join('') ||
    '';
  const fieldB =
    cr?.video_count?.toString?.() ||
    cr?.videoCountText?.simpleText ||
    cr?.videoCountText?.runs?.map((r: any) => r?.text || '').join('') ||
    '';

  let handle =
    cr?.author?.endpoint?.payload?.canonicalBaseUrl?.replace(/^\//, '') ||
    cr?.endpoint?.payload?.canonicalBaseUrl?.replace(/^\//, '') ||
    cr?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl?.replace(/^\//, '') ||
    '';

  let subString = '';
  let videoCountText: string | undefined;

  for (const f of [fieldA, fieldB]) {
    if (!f) continue;
    if (f.startsWith('@') && !handle) {
      handle = f.trim();
    } else if (/subscriber/i.test(f)) {
      subString = f;
    } else if (/video/i.test(f)) {
      videoCountText = f;
    }
  }

  if (!subString && !fieldA.startsWith('@')) {
    subString = fieldA;
  }

  if (!handle || !handle.startsWith('@')) {
    handle = `@${(handle || name).toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24) || 'channel'}`;
  }

  const subscribers = parseCompactNumberString(subString);
  const desc =
    cr?.description_snippet?.text ||
    cr?.description_snippet?.toString?.() ||
    cr?.descriptionSnippet?.runs?.map((r: any) => r?.text || '').join('') ||
    `Official YouTube channel of ${name}.`;

  const palette = getPaletteForId(id);
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w: string) => w[0] || '')
      .join('')
      .toUpperCase() || 'YT';

  return {
    id,
    name,
    handle,
    verified: isVerified,
    subscribers,
    avatarUrl,
    avatarBg: palette.bg,
    avatarText: initials,
    avatarAccent: palette.accent,
    bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
    description: desc,
    joinedDate: 'YouTube Channel',
    totalViews: '',
    videoCountText,
  };
}

export function mapInnertubePlaylistNode(item: any, channel: Channel): ChannelPlaylist | null {
  if (!item || typeof item !== 'object') return null;

  // Handle LockupView playlists from ch.getPlaylists()
  if (item.type === 'LockupView' || item.content_id) {
    const rawId =
      item.content_id ||
      item.renderer_context?.command_context?.on_tap?.payload?.browseId ||
      '';
    const id = String(rawId).replace(/^VL/, '');
    const title =
      item.metadata?.title?.text ||
      item.metadata?.title?.toString?.() ||
      item.title?.toString?.() ||
      '';
    if (!id || !title) return null;

    const primaryThumb =
      item.content_image?.primary_thumbnail?.image?.[0]?.url ||
      item.content_image?.image?.[0]?.url ||
      item.thumbnails?.[0]?.url ||
      '';

    const badgeText =
      item.content_image?.primary_thumbnail?.overlays?.[0]?.badges?.[0]?.text ||
      item.content_image?.overlays?.[0]?.badges?.[0]?.text ||
      item.video_count?.toString?.() ||
      'Playlist';

    const viMatch = primaryThumb.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
    const firstVideoId = viMatch?.[1];

    const firstRowText =
      item.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.text || '';

    return {
      id,
      title: title.trim(),
      thumbnail: normalizeMediaUrl(primaryThumb) || (firstVideoId ? `https://i.ytimg.com/vi/${firstVideoId}/hqdefault.jpg` : ''),
      videoCountText: String(badgeText),
      firstVideoId,
      channelId: channel.id,
      channelName: channel.name,
      subtitle: firstRowText && !/view full playlist/i.test(firstRowText) ? firstRowText : undefined,
    };
  }

  // Standard Playlist / GridPlaylist / Piped playlist node
  const id = String(item.id || item.playlist_id || item.url?.split('list=')[1] || '').replace(/^VL/, '');
  const title =
    item.title?.toString?.() ||
    item.title?.text ||
    (typeof item.name === 'string' ? item.name : '') ||
    (typeof item.title === 'string' ? item.title : '');
  if (!id || !title) return null;

  const thumb =
    normalizeMediaUrl(item.thumbnails?.[0]?.url || item.thumbnail) || '';
  const viMatch = thumb.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
  const firstVideoId = item.first_video_id || viMatch?.[1];
  const countText =
    item.video_count?.toString?.() ||
    (typeof item.videos === 'number' && item.videos > 0 ? `${item.videos} videos` : 'Playlist');

  return {
    id,
    title: title.trim(),
    thumbnail: thumb || (firstVideoId ? `https://i.ytimg.com/vi/${firstVideoId}/hqdefault.jpg` : ''),
    videoCountText: countText,
    firstVideoId,
    channelId: channel.id,
    channelName: channel.name,
  };
}

export function mapInnertubeVideoNode(
  rawItem: any,
  options: MapVideoOptions = {}
): { video: Video; channel: Channel } | null {
  if (!rawItem || typeof rawItem !== 'object') return null;

  // Unwrap RichItem / GridItem wrappers if present
  const item = rawItem.content || rawItem;

  const rawEntityId =
    typeof item?.entity_id === 'string'
      ? item.entity_id.replace(/^shorts-shelf-item-/, '')
      : undefined;

  const id: string =
    item?.id ||
    item?.video_id ||
    item?.content_id ||
    item?.on_tap_endpoint?.payload?.videoId ||
    item?.renderer_context?.command_context?.on_tap?.payload?.videoId ||
    rawEntityId;
  if (!id || typeof id !== 'string' || id.length < 5) return null;

  // Extract metadata rows from LockupView if present
  const lockupRows: any[] = item?.metadata?.metadata?.metadata_rows || [];
  const lockupParts: string[] = [];
  for (const row of lockupRows) {
    for (const part of row?.metadata_parts || []) {
      const txt = part?.text?.text || part?.text?.toString?.() || '';
      if (txt) lockupParts.push(txt.trim());
    }
  }

  // Extract creator name from LockupView row 0 or avatar a11y_label ("Go to channel CarryMinati")
  const firstRowParts: string[] = (lockupRows[0]?.metadata_parts || [])
    .map((p: any) => String(p?.text?.text || p?.text?.toString?.() || '').trim())
    .filter(Boolean);
  const isViewOrDateText = (txt: string) =>
    /view|watching|ago|streamed|scheduled|premiere|yesterday|today/i.test(txt) ||
    /^[\d,.]+\s*[KMBkmb]?$/.test(txt.trim());
  const lockupAuthorFromRow =
    firstRowParts.length > 0 && !isViewOrDateText(firstRowParts[0])
      ? firstRowParts.join(' ').trim()
      : '';
  const rawAvatarA11y = String(
    item?.metadata?.image?.a11y_label ||
      item?.metadata?.image?.avatar?.a11y_label ||
      ''
  ).trim();
  const lockupAuthorFromA11y = rawAvatarA11y
    ? rawAvatarA11y.replace(/^Go to channel\s+/i, '').trim()
    : '';
  const lockupAuthorName = lockupAuthorFromRow || lockupAuthorFromA11y;

  const lockupAvatarEndpointPayload =
    item?.metadata?.image?.renderer_context?.command_context?.on_tap?.payload ||
    item?.metadata?.image?.avatars?.[0]?.renderer_context?.command_context?.on_tap?.payload;
  const lockupChannelId: string | undefined = lockupAvatarEndpointPayload?.browseId;
  const lockupCanonicalHandle: string | undefined =
    typeof lockupAvatarEndpointPayload?.canonicalBaseUrl === 'string'
      ? lockupAvatarEndpointPayload.canonicalBaseUrl.replace(/^\//, '')
      : undefined;

  let lockupDurationText = '';
  const lockupStatusBadges: string[] = [];
  const overlays = item?.content_image?.overlays || [];
  for (const ov of overlays) {
    for (const b of ov?.badges || []) {
      const bText = typeof b?.text === 'string' ? b.text.trim() : '';
      if (!bText) continue;
      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(bText)) {
        if (!lockupDurationText) lockupDurationText = bText;
      } else if (/^live$|live now|upcoming|premiere/i.test(bText)) {
        lockupStatusBadges.push(bText);
      }
    }
  }

  const rawTitle =
    item?.title?.toString?.() ||
    item?.title?.text ||
    item?.metadata?.title?.text ||
    item?.metadata?.title?.toString?.() ||
    item?.headline?.toString?.() ||
    item?.overlay_metadata?.primary_text?.text ||
    (typeof item?.title === 'string' ? item.title : '') ||
    (typeof item?.accessibility_text === 'string'
      ? item.accessibility_text.replace(/,\s*[\d,.]+\s*(?:million|billion|thousand|[KMB])?\s*views.*$/i, '').split(',')[0]
      : '');
  const title = rawTitle?.trim();
  if (!title || title === 'N/A') return null;

  const fallbackChannel = options.channel;

  const authorName =
    item?.author?.name?.toString?.() ||
    item?.author?.name ||
    item?.channel?.name ||
    item?.short_byline_text?.toString?.() ||
    lockupAuthorName ||
    fallbackChannel?.name ||
    'YouTube Creator';

  const rawChannelId =
    item?.author?.endpoint?.payload?.browseId ||
    item?.author?.id ||
    item?.channel?.id ||
    lockupChannelId ||
    fallbackChannel?.id ||
    `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

  const authorAvatar = pickBestMediaImageUrl(
    item?.author?.thumbnails,
    item?.channel?.thumbnails,
    item?.author?.avatar_thumbnail_url,
    item?.metadata?.image?.avatar?.image,
    item?.metadata?.image?.avatars?.[0]?.image,
    item?.metadata?.image?.decorated_avatar_view?.avatar?.image,
    item?.metadata?.image?.decorated_avatar_view_model?.avatar?.avatar_view_model?.image,
    fallbackChannel?.avatarUrl
  );

  const lockupRowVerified = (() => {
    try {
      const row0 = lockupRows[0];
      if (!row0) return false;
      return /CHECK_CIRCLE_FILLED|VERIFIED|BADGE_STYLE_TYPE_VERIFIED/i.test(JSON.stringify(row0));
    } catch {
      return false;
    }
  })();

  const isVerified = Boolean(
    item?.author?.is_verified ||
      item?.author?.is_verified_artist ||
      item?.badges?.some?.((b: any) => /verified/i.test(b?.label || b?.tooltip || '')) ||
      lockupRowVerified ||
      fallbackChannel?.verified
  );

  const rawBadges: string[] = Array.isArray(item?.badges)
    ? item.badges
        .map((b: any) => (typeof b === 'string' ? b : b?.label || b?.text || b?.style || ''))
        .filter(Boolean)
    : [];
  for (const sb of lockupStatusBadges) {
    rawBadges.push(sb);
  }

  const durationSec =
    typeof item?.duration?.seconds === 'number'
      ? item.duration.seconds
      : typeof item?.duration === 'number'
      ? item.duration
      : parseTimestampToSeconds(
          item?.duration?.text || item?.length_text?.toString?.() || lockupDurationText || '0:00'
        );

  const lockupStatsParts = lockupAuthorFromRow ? lockupParts.slice(firstRowParts.length) : lockupParts;
  const lockupViewPart =
    lockupStatsParts.find((p) => /view|watching/i.test(p)) ||
    lockupStatsParts.find((p) => /^[\d,.]+\s*[KMBkmb]?$/.test(p.trim())) ||
    '';
  const lockupDatePart =
    lockupStatsParts.find((p) => /ago|streamed|scheduled|premiere|yesterday|today/i.test(p)) || '';

  const a11yText = typeof item?.accessibility_text === 'string' ? item.accessibility_text : '';
  const a11yViewsMatch = a11yText.match(/([\d,.]+\s*(?:million|billion|thousand|[KMB])?\s*views)/i);

  const videoInfoText = item?.video_info?.toString?.() || '';
  const videoInfoParts = videoInfoText ? videoInfoText.split('•').map((s: string) => s.trim()) : [];
  const videoInfoViews = videoInfoParts.find((p: string) => /view|watching/i.test(p)) || '';
  const videoInfoDate =
    videoInfoParts.find((p: string) => /ago|streamed|scheduled|premiere|yesterday|today/i.test(p)) || '';

  const secondaryMeta: string = item?.overlay_metadata?.secondary_text?.text || '';
  const secondaryParts = secondaryMeta.split('·').map((s: string) => s.trim());
  const viewText =
    item?.view_count?.toString?.() ||
    item?.short_view_count?.toString?.() ||
    item?.views?.toString?.() ||
    lockupViewPart ||
    videoInfoViews ||
    secondaryParts[0] ||
    a11yViewsMatch?.[1] ||
    '';
  const parsedViews = parseCompactNumberString(viewText) || 0;

  const isLive = Boolean(
    options.forceLive ||
      item?.is_live ||
      rawBadges.some((b) => /^live$/i.test(b.trim()) || /live now/i.test(b)) ||
      /watching/i.test(viewText)
  );

  const publishedText =
    item?.published?.toString?.() ||
    lockupDatePart ||
    videoInfoDate ||
    secondaryParts[1] ||
    (isLive ? 'Streaming live now' : 'Recently');

  const isPastLive = Boolean(
    options.forcePastLive || (!isLive && /streamed/i.test(publishedText))
  );

  const isUpcoming = Boolean(
    !isLive &&
      (/scheduled|upcoming|premiere/i.test(publishedText) ||
        rawBadges.some((b) => /upcoming|premiere/i.test(b)))
  );

  const isMembersOnly = Boolean(
    options.forceMembersOnly || rawBadges.some((b) => /member/i.test(b))
  );

  const isShort = Boolean(
    options.forceShort ||
      item?.type === 'ReelItem' ||
      item?.type === 'ShortsLockupView' ||
      (!isLive && durationSec > 0 && durationSec <= 65 && /#shorts|\bshort\b/i.test(title))
  );

  const bestThumb =
    pickBestMediaImageUrl(
      item?.thumbnails,
      item?.thumbnail,
      item?.content_image?.image,
      item?.content_image?.primary_thumbnail?.image,
      item?.thumbnail_view_model?.image
    ) || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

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

  const handle =
    fallbackChannel?.handle ||
    item?.author?.endpoint?.payload?.canonicalBaseUrl?.replace(/^\//, '') ||
    lockupCanonicalHandle ||
    `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'creator'}`;

  const channel: Channel = fallbackChannel
    ? {
        ...fallbackChannel,
        hasMembership: Boolean(fallbackChannel.hasMembership || isMembersOnly),
      }
    : {
        id: rawChannelId,
        name: authorName,
        handle,
        verified: isVerified,
        subscribers: 0,
        avatarUrl: authorAvatar,
        avatarBg: palette.bg,
        avatarText: initials,
        avatarAccent: palette.accent,
        bannerGradient: 'from-zinc-900 via-slate-800 to-neutral-900',
        description: `Official YouTube channel of ${authorName}.`,
        joinedDate: 'Joined YouTube',
        totalViews: parsedViews > 0 ? `${formatCompactCount(parsedViews * 18)} views` : '',
        hasMembership: isMembersOnly ? true : undefined,
      };

  const badges = [...rawBadges];
  if (isLive && !badges.some((b) => /live/i.test(b))) badges.unshift('LIVE');
  if (isMembersOnly && !badges.some((b) => /member/i.test(b))) badges.unshift('Members only');

  const availableQualities = deriveAvailableQualities({
    badges,
    title,
    description: descSnippet,
  });
  const topQuality = getQualityOptionByCode(availableQualities[0], availableQualities);

  const video: Video = {
    id,
    title,
    channelId: channel.id,
    channelName: channel.name,
    channelAvatar: channel.avatarUrl || authorAvatar,
    channelVerified: channel.verified,
    thumbnail: bestThumb,
    durationSeconds: isLive ? 0 : durationSec || 0,
    views: parsedViews,
    uploadedAt: publishedText,
    uploadedTimestamp: parsePublishedTextToTimestamp(publishedText),
    category: options.category || (isLive ? 'Live' : isMembersOnly ? 'Members only' : 'Tech'),
    tags: [
      options.category?.toLowerCase() || 'youtube',
      channel.name.toLowerCase().split(' ')[0] || 'video',
      ...(isLive ? ['live'] : []),
      ...(isMembersOnly ? ['members'] : []),
    ],
    description: descSnippet,
    likes: Math.max(120, Math.round(parsedViews * 0.048)),
    chapters: extractChaptersFromDescription(descSnippet),
    captions: [title],
    isLive,
    isPastLive,
    isUpcoming,
    liveViewers: isLive ? Math.max(380, parsedViews) : undefined,
    isShort,
    isMembersOnly,
    memberTier: isMembersOnly ? 'Supporter Perk' : undefined,
    badges,
    availableQualities,
    maxQualityLabel: topQuality.badge ? `${topQuality.label} ${topQuality.badge}` : topQuality.label,
  };

  return { video, channel };
}

export function parsePublishedTextToTimestamp(
  publishedText: string | undefined | null,
  referenceNowMs: number = Date.now()
): number {
  if (!publishedText || typeof publishedText !== 'string') {
    return referenceNowMs - 86_400_000;
  }
  const raw = publishedText.trim().toLowerCase();
  if (!raw) return referenceNowMs - 86_400_000;

  if (raw.includes('live now') || raw.includes('streaming live') || raw === 'just now' || raw === 'now') {
    return referenceNowMs;
  }
  if (raw.includes('yesterday')) {
    return referenceNowMs - 86_400_000;
  }

  const relMatch = raw.match(/(\d+(?:\.\d+)?)\s*(second|sec|minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\b/i);
  if (relMatch) {
    const amount = parseFloat(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const MINUTE = 60_000;
    const HOUR = 60 * MINUTE;
    const DAY = 24 * HOUR;
    let deltaMs = DAY;
    if (unit.startsWith('sec')) deltaMs = amount * 1000;
    else if (unit.startsWith('min')) deltaMs = amount * MINUTE;
    else if (unit.startsWith('hour') || unit.startsWith('hr')) deltaMs = amount * HOUR;
    else if (unit.startsWith('day')) deltaMs = amount * DAY;
    else if (unit.startsWith('week') || unit.startsWith('wk')) deltaMs = amount * 7 * DAY;
    else if (unit.startsWith('month') || unit.startsWith('mo')) deltaMs = amount * 30 * DAY;
    else if (unit.startsWith('year') || unit.startsWith('yr')) deltaMs = amount * 365 * DAY;
    return Math.max(1000, Math.round(referenceNowMs - deltaMs));
  }

  const parsedDate = Date.parse(publishedText);
  if (!Number.isNaN(parsedDate) && parsedDate > 0) {
    return parsedDate;
  }

  // Fallback for "Recently"
  return referenceNowMs - 12 * 3600_000;
}

export function getChannelVideosForCreator(
  channel: Pick<Channel, 'id' | 'name'>,
  videos: Video[]
): Video[] {
  const seen = new Set<string>();
  const normName = (channel.name || '').trim().toLowerCase();
  const matched: Video[] = [];

  for (const v of videos) {
    if (!v || !v.id || seen.has(v.id)) continue;
    const sameId = Boolean(channel.id && v.channelId === channel.id);
    const sameName = Boolean(normName && v.channelName && v.channelName.trim().toLowerCase() === normName);
    if (sameId || sameName) {
      seen.add(v.id);
      matched.push(v);
    }
  }

  return matched.sort((a, b) => b.uploadedTimestamp - a.uploadedTimestamp);
}

export function getChannelLatestUploadTimestamp(
  channel: Pick<Channel, 'id' | 'name'>,
  videos: Video[]
): number {
  const creatorVideos = getChannelVideosForCreator(channel, videos);
  if (creatorVideos.length === 0) return 0;
  return creatorVideos[0].uploadedTimestamp || 0;
}

export function hasChannelUnseenNewUploads(
  channel: Pick<Channel, 'id' | 'name'>,
  videos: Video[],
  viewedVideoIds: string[] = [],
  acknowledgedChannelAt: Record<string, number> = {}
): boolean {
  const creatorVideos = getChannelVideosForCreator(channel, videos);
  if (creatorVideos.length === 0) return false;

  const ackTimestamp = acknowledgedChannelAt[channel.id] || 0;
  const viewedSet = new Set(viewedVideoIds);

  // Check the creator's newest uploads (up to 3 most recent uploads)
  const recentUploads = creatorVideos.slice(0, 3);
  return recentUploads.some(
    (v) => !viewedSet.has(v.id) && (v.uploadedTimestamp || 0) > ackTimestamp
  );
}

function isGenericChannelDescription(desc?: string): boolean {
  if (!desc || !desc.trim()) return true;
  return /^Official YouTube channel of /i.test(desc.trim());
}

function isGenericJoinedDate(joined?: string): boolean {
  if (!joined || !joined.trim()) return true;
  return /^(Joined YouTube|YouTube Channel|YouTube)$/i.test(joined.trim());
}

export function mergeChannelRecord(existing: Channel, incoming: Channel): Channel {
  const existingAvatarRes = estimateImageUrlResolution(existing.avatarUrl);
  const incomingAvatarRes = estimateImageUrlResolution(incoming.avatarUrl);
  const resolvedAvatarUrl =
    incoming.avatarUrl &&
    (!existing.avatarUrl || incomingAvatarRes >= existingAvatarRes)
      ? incoming.avatarUrl
      : existing.avatarUrl || incoming.avatarUrl;

  const resolvedBannerUrl =
    incoming.bannerUrl || existing.bannerUrl;

  const resolvedName =
    incoming.name && incoming.name !== 'YouTube Creator' && incoming.name !== 'YouTube Channel'
      ? incoming.name
      : existing.name || incoming.name;

  const resolvedHandle =
    incoming.handle && incoming.handle !== '@creator' && incoming.handle !== '@channel'
      ? incoming.handle
      : existing.handle || incoming.handle;

  const resolvedDescription = !isGenericChannelDescription(incoming.description)
    ? incoming.description
    : !isGenericChannelDescription(existing.description)
    ? existing.description
    : incoming.description || existing.description;

  const resolvedJoinedDate = !isGenericJoinedDate(incoming.joinedDate)
    ? incoming.joinedDate
    : !isGenericJoinedDate(existing.joinedDate)
    ? existing.joinedDate
    : incoming.joinedDate || existing.joinedDate;

  return {
    ...existing,
    ...incoming,
    name: resolvedName,
    handle: resolvedHandle,
    verified: Boolean(existing.verified || incoming.verified),
    subscribers: incoming.subscribers > 0 ? incoming.subscribers : existing.subscribers,
    avatarUrl: resolvedAvatarUrl,
    bannerUrl: resolvedBannerUrl,
    description: resolvedDescription,
    joinedDate: resolvedJoinedDate,
    totalViews: incoming.totalViews || existing.totalViews,
    videoCountText: incoming.videoCountText || existing.videoCountText,
    country: incoming.country || existing.country,
    canonicalUrl: incoming.canonicalUrl || existing.canonicalUrl,
    links:
      incoming.links && incoming.links.length > 0
        ? incoming.links
        : existing.links,
    hasMembership: Boolean(existing.hasMembership || incoming.hasMembership),
  };
}

export function deduplicateChannelsList(channels: Channel[]): Channel[] {
  const byId = new Map<string, Channel>();
  for (const ch of channels) {
    if (!ch || !ch.id) continue;
    const existing = byId.get(ch.id);
    if (!existing) {
      byId.set(ch.id, ch);
    } else {
      byId.set(ch.id, mergeChannelRecord(existing, ch));
    }
  }
  return Array.from(byId.values());
}

export function sortSubscribedCreatorsByLatestUpload(
  channels: Channel[],
  videos: Video[],
  viewedVideoIds: string[] = [],
  acknowledgedChannelAt: Record<string, number> = {}
): Channel[] {
  const unique = deduplicateChannelsList(channels);
  return [...unique].sort((a, b) => {
    const latestA = getChannelLatestUploadTimestamp(a, videos);
    const latestB = getChannelLatestUploadTimestamp(b, videos);
    const hasUploadsA = latestA > 0;
    const hasUploadsB = latestB > 0;

    if (hasUploadsA && !hasUploadsB) return -1;
    if (!hasUploadsA && hasUploadsB) return 1;

    const unseenA = hasChannelUnseenNewUploads(a, videos, viewedVideoIds, acknowledgedChannelAt);
    const unseenB = hasChannelUnseenNewUploads(b, videos, viewedVideoIds, acknowledgedChannelAt);

    if (latestB !== latestA) {
      return latestB - latestA;
    }
    if (unseenA && !unseenB) return -1;
    if (!unseenA && unseenB) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function buildSubscriptionFeedVideos(
  subscribedChannels: Channel[],
  videos: Video[],
  selectedChannelId: string | 'ALL' = 'ALL'
): Video[] {
  const uniqueChannels = deduplicateChannelsList(subscribedChannels);
  const targetChannels =
    selectedChannelId === 'ALL'
      ? uniqueChannels
      : uniqueChannels.filter((c) => c.id === selectedChannelId);

  if (targetChannels.length === 0) return [];

  const idSet = new Set(targetChannels.map((c) => c.id));
  const nameSet = new Set(
    targetChannels.map((c) => (c.name || '').trim().toLowerCase()).filter(Boolean)
  );

  const seenVideoIds = new Set<string>();
  const feed: Video[] = [];

  for (const v of videos) {
    if (!v || !v.id || seenVideoIds.has(v.id)) continue;
    const matchById = idSet.has(v.channelId);
    const matchByName = Boolean(v.channelName && nameSet.has(v.channelName.trim().toLowerCase()));
    if (matchById || matchByName) {
      seenVideoIds.add(v.id);
      feed.push(v);
    }
  }

  return feed.sort((a, b) => b.uploadedTimestamp - a.uploadedTimestamp);
}

export function mapInnertubeShortNode(
  item: any,
  defaultChannel?: Channel
): { short: ShortItem; channel: Channel } | null {
  const mapped = mapInnertubeVideoNode(item, {
    forceShort: true,
    category: 'Shorts',
    channel: defaultChannel,
  });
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
    availableQualities: video.availableQualities,
    maxQualityLabel: video.maxQualityLabel,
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

  let result = videos.filter((v) => {
    if (channelId && v.channelId !== channelId) return false;
    if (subscribedChannelIds && !subscribedChannelIds.includes(v.channelId)) return false;

    if (category === 'Live' && !v.isLive) return false;
    if (category === 'Members only' && !v.isMembersOnly) return false;
    if (category === 'Watched' && watchedIds && !watchedIds.includes(v.id)) return false;
    if (
      category !== 'All' &&
      category !== 'Live' &&
      category !== 'Members only' &&
      category !== 'Recently uploaded' &&
      category !== 'Watched' &&
      v.category.toLowerCase() !== category.toLowerCase()
    ) {
      return false;
    }

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const chName = channelNameLookup ? channelNameLookup(v.channelId).toLowerCase() : (v.channelName || '').toLowerCase();
      const inTitle = v.title.toLowerCase().includes(q);
      const inDesc = v.description.toLowerCase().includes(q);
      const inTags = v.tags.some((t) => t.toLowerCase().includes(q));
      const inChannel = chName.includes(q);
      if (!inTitle && !inDesc && !inTags && !inChannel) return false;
    }

    return true;
  });

  if (category === 'Recently uploaded') {
    result = [...result].sort((a, b) => b.uploadedTimestamp - a.uploadedTimestamp);
  }

  return result;
}

export function sortComments(comments: CommentItem[], mode: 'top' | 'newest'): CommentItem[] {
  return [...comments].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    if (mode === 'top') return b.likes - a.likes;
    return b.timestamp - a.timestamp;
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
      likes: target === 'like' ? Math.max(0, baseLikes) : baseLikes,
    };
  }
  return {
    reaction: target,
    likes: target === 'like' ? baseLikes + 1 : baseLikes,
  };
}

export function getBackLabelForView(view?: string | null): string {
  switch (view) {
    case 'search':
      return 'Back to Search';
    case 'channel':
      return 'Back to Channel';
    case 'subscriptions':
      return 'Back to Subscriptions';
    case 'membership_creator':
      return 'Back to Memberships';
    case 'history':
      return 'Back to History';
    case 'playlists':
      return 'Back to Playlists';
    case 'watch_later':
      return 'Back to Watch later';
    case 'liked':
      return 'Back to Liked videos';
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
): { videos: Video[]; shorts: ShortItem[]; channels: Channel[]; matchedChannels: Channel[] } {
  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channels = new Map<string, Channel>();
  const matchedChannels: Channel[] = [];

  if (!Array.isArray(items)) {
    return { videos, shorts, channels: [], matchedChannels: [] };
  }

  const max = options.max ?? 24;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;

    if (item.type === 'channel') {
      const ch = mapInnertubeChannelNode(item);
      if (ch && !matchedChannels.some((c) => c.id === ch.id)) {
        matchedChannels.push(ch);
        channels.set(ch.id, ch);
      }
      continue;
    }

    if (videos.length >= max && (!options.forceShort || shorts.length >= max)) continue;

    const id = extractYouTubeIdFromUrl(item.url || item.id);
    if (!isRealYouTubeId(id)) continue;

    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) continue;

    const authorName =
      typeof item.uploaderName === 'string' && item.uploaderName.trim()
        ? item.uploaderName.trim()
        : options.channel?.name || 'YouTube Creator';

    let authorId = options.channel?.id || `ch_${authorName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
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
        is_verified: Boolean(item.uploaderVerified ?? options.channel?.verified),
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
      const mappedShort = mapInnertubeShortNode(normalized, options.channel);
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

  return { videos, shorts, channels: Array.from(channels.values()), matchedChannels };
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
): { videos: Video[]; shorts: ShortItem[]; channels: Channel[]; matchedChannels: Channel[] } {
  const videos: Video[] = [];
  const shorts: ShortItem[] = [];
  const channels = new Map<string, Channel>();
  const matchedChannels: Channel[] = [];

  if (!html || typeof html !== 'string') {
    return { videos, shorts, channels: [], matchedChannels: [] };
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
    return { videos, shorts, channels: [], matchedChannels: [] };
  }

  const scriptEnd = html.indexOf(';</script>', jsonStart);
  if (scriptEnd < 0) {
    return { videos, shorts, channels: [], matchedChannels: [] };
  }

  try {
    const parsed = JSON.parse(html.slice(jsonStart, scriptEnd));
    const max = options.max ?? 16;

    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;

      if (node.channelRenderer) {
        const mappedCh = mapInnertubeChannelNode(node.channelRenderer);
        if (mappedCh && !matchedChannels.some((c) => c.id === mappedCh.id)) {
          matchedChannels.push(mappedCh);
          channels.set(mappedCh.id, mappedCh);
        }
      }

      if (node.videoRenderer && (videos.length < max || (options.forceShort && shorts.length < max))) {
        const normalized = normalizeRawRendererNode(node.videoRenderer);
        if (normalized) {
          if (options.forceShort) {
            const mappedShort = mapInnertubeShortNode(normalized, options.channel);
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

      if (node.reelItemRenderer?.videoId && shorts.length < max) {
        const rr = node.reelItemRenderer;
        const normalized = {
          id: rr.videoId,
          title: rr.headline?.simpleText || rr.accessibility?.accessibilityData?.label || 'YouTube Short',
          author: { id: options.channel?.id || `ch_${rr.videoId}`, name: options.channel?.name || 'YouTube Creator' },
          duration: { seconds: 45 },
          view_count: rr.viewCountText?.simpleText || '',
          thumbnails: rr.thumbnail?.thumbnails || [{ url: `https://i.ytimg.com/vi/${rr.videoId}/hqdefault.jpg` }],
        };
        const mappedShort = mapInnertubeShortNode(normalized, options.channel);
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

  return { videos, shorts, channels: Array.from(channels.values()), matchedChannels };
}
