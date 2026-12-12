import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatViews,
  formatCompactCount,
  formatSubscribers,
  formatDuration,
  parseTimestampToSeconds,
  parseCompactNumberString,
  extractChaptersFromDescription,
  isRealYouTubeId,
  deriveAvailableQualities,
  getQualityOptionsForCodes,
  getHighestQualityCode,
  getQualityOptionByCode,
  transitionPlayerState,
  isPlayerInitialLoadingState,
  isPlayerBufferingState,
  shouldAdvancePlaybackTimer,
  resolvePlayableStreamId,
  computeVirtualStreamSeek,
  mapInnertubeVideoNode,
  mapInnertubeShortNode,
  filterVideos,
  sortComments,
  toggleReaction,
  getBackLabelForView,
  extractVideosFromYouTubeHtml,
  extractYouTubeIdFromUrl,
  mapPipedSearchItems,
  mapInnertubeChannelNode,
  mapInnertubePlaylistNode,
  parsePublishedTextToTimestamp,
  hasChannelUnseenNewUploads,
  getChannelLatestUploadTimestamp,
  sortSubscribedCreatorsByLatestUpload,
  deduplicateChannelsList,
  buildSubscriptionFeedVideos,
  estimateImageUrlResolution,
  pickBestMediaImageUrl,
  extractChannelHeaderDetails,
  mergeChannelRecord,
  readPersistedPlayerPreferences,
  savePersistedPlayerPreferences,
  resolvePreferredQualityCode,
  resolveDoubleTapZone,
  computeRelativeSeekTime,
} from './youtubeLogic';
import type { Channel, CommentItem, Video } from '../types/youtube';

const sampleVideos: Video[] = [
  {
    id: 'TMumaHBl8P8',
    title: 'Minimalist Desk Setup Tour 2026',
    channelId: 'c1',
    thumbnail: '/thumb1.jpg',
    durationSeconds: 868,
    views: 482000,
    uploadedAt: '2 days ago',
    uploadedTimestamp: 200,
    category: 'Tech',
    tags: ['desk', 'setup', 'monitor'],
    description: 'Full desk walkthrough.',
    likes: 24000,
    chapters: [],
    captions: [],
    isMembersOnly: true,
  },
  {
    id: 'rFZHOHl-L8A',
    title: 'Tokyo Midnight Ramen Street Stall',
    channelId: 'c2',
    thumbnail: '/thumb2.jpg',
    durationSeconds: 1120,
    views: 1450000,
    uploadedAt: '1 week ago',
    uploadedTimestamp: 100,
    category: 'Cooking',
    tags: ['ramen', 'tokyo', 'food'],
    description: 'Late night ramen master.',
    likes: 88000,
    chapters: [],
    captions: [],
    isLive: true,
  },
];

test('formats view counts, live viewer counts, and subscriber counts like YouTube', () => {
  assert.equal(formatViews(850), '850 views');
  assert.equal(formatViews(48200), '48.2K views');
  assert.equal(formatViews(482000), '482K views');
  assert.equal(formatViews(1480000), '1.5M views');
  assert.equal(formatViews(12400, true), '12.4K watching');
  assert.equal(formatCompactCount(2480000), '2.5M');
  assert.equal(formatSubscribers(2480000), '2.5M subscribers');
});

test('parses YouTube.js view and subscriber strings accurately', () => {
  assert.equal(parseCompactNumberString('182,226 views'), 182226);
  assert.equal(parseCompactNumberString('1.4M views'), 1400000);
  assert.equal(parseCompactNumberString('24.5K watching'), 24500);
  assert.equal(parseCompactNumberString('105K subscribers'), 105000);
});

test('formats durations and parses chapter timestamps accurately', () => {
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(868), '14:28');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(parseTimestampToSeconds('02:15'), 135);
  assert.equal(parseTimestampToSeconds('1:01:05'), 3665);
});

test('extracts chapters from YouTube description text and validates 11-char YouTube IDs', () => {
  const desc = `Welcome to the setup breakdown!\n00:00 Desk overview\n02:15 - Monitor arm\n09:40: Cable tray`;
  const chapters = extractChaptersFromDescription(desc);
  assert.equal(chapters.length, 3);
  assert.deepEqual(chapters[0], { time: '00:00', title: 'Desk overview' });
  assert.deepEqual(chapters[1], { time: '02:15', title: 'Monitor arm' });
  assert.equal(isRealYouTubeId('TMumaHBl8P8'), true);
  assert.equal(isRealYouTubeId('rFZHOHl-L8A'), true);
  assert.equal(isRealYouTubeId('vid_user_12345'), false);
});

test('maps raw YouTube.js Innertube video and short nodes into typed Video, ShortItem, and Channel', () => {
  const rawNode = {
    id: 'z8uwt1Ea3Ao',
    title: { toString: () => "Software Engineer's Minimal Desk Setup" },
    author: {
      id: 'UCCIFp-Se_xjfYc94H04oK7Q',
      name: 'Brian Ruiz',
      thumbnails: [{ url: 'https://yt3.ggpht.com/avatar.jpg' }],
      is_verified: true,
    },
    duration: { text: '10:07', seconds: 607 },
    view_count: '182,226 views',
    published: '2w ago',
    thumbnails: [{ url: 'https://i.ytimg.com/vi/z8uwt1Ea3Ao/hq720.jpg' }],
    badges: ['Members only', '4K'],
  };

  const mapped = mapInnertubeVideoNode(rawNode, { category: 'Tech' });
  assert.ok(mapped);
  assert.equal(mapped.video.id, 'z8uwt1Ea3Ao');
  assert.equal(mapped.video.views, 182226);
  assert.equal(mapped.video.durationSeconds, 607);
  assert.equal(mapped.video.isMembersOnly, true);
  assert.equal(mapped.channel.name, 'Brian Ruiz');
  assert.equal(mapped.channel.verified, true);

  const shortMapped = mapInnertubeShortNode({
    id: 'fN_iiDCxjPo',
    title: 'How to Steam Milk for Perfect Latte Art #shorts',
    author: { id: 'UC_latte', name: 'Cafe Craft' },
    duration: { seconds: 42 },
    view_count: '850K views',
  });
  assert.ok(shortMapped);
  assert.equal(shortMapped.short.id, 'fN_iiDCxjPo');
  assert.equal(shortMapped.short.durationSeconds, 42);

  const lockupMapped = mapInnertubeShortNode({
    type: 'ShortsLockupView',
    entity_id: 'shorts-shelf-item-sZw5D11U_cE',
    on_tap_endpoint: { payload: { videoId: 'sZw5D11U_cE' } },
    overlay_metadata: {
      primary_text: { text: 'Day 24 Of Learning Latte Art #shorts' },
      secondary_text: { text: '3.3K views · 21h ago' },
    },
  });
  assert.ok(lockupMapped);
  assert.equal(lockupMapped.short.id, 'sZw5D11U_cE');
  assert.equal(lockupMapped.short.views, 3300);
});

test('filters videos by category, Live, Members only, search query, and subscriptions', () => {
  assert.equal(filterVideos(sampleVideos, { category: 'Tech' }).length, 1);
  assert.equal(filterVideos(sampleVideos, { category: 'Live' }).length, 1);
  assert.equal(filterVideos(sampleVideos, { category: 'Members only' }).length, 1);
  assert.equal(filterVideos(sampleVideos, { query: 'ramen' })[0].id, 'rFZHOHl-L8A');
  assert.equal(filterVideos(sampleVideos, { subscribedChannelIds: ['c1'] }).length, 1);
  const recent = filterVideos(sampleVideos, { category: 'Recently uploaded' });
  assert.equal(recent[0].id, 'TMumaHBl8P8');
});

test('toggles like and dislike state cleanly without stacking counts', () => {
  const liked = toggleReaction(null, 'like', 100);
  assert.deepEqual(liked, { reaction: 'like', likes: 101 });

  const unliked = toggleReaction('like', 'like', 100);
  assert.deepEqual(unliked, { reaction: null, likes: 100 });

  const disliked = toggleReaction('like', 'dislike', 100);
  assert.deepEqual(disliked, { reaction: 'dislike', likes: 100 });
});

test('sorts comments by top or newest while preserving pinned comments', () => {
  const comments: CommentItem[] = [
    {
      id: '1',
      videoId: 'v1',
      authorName: 'A',
      authorHandle: '@a',
      authorColor: '#111',
      text: 'Older high likes',
      timeAgo: '2d',
      timestamp: 10,
      likes: 500,
      replies: [],
    },
    {
      id: '2',
      videoId: 'v1',
      authorName: 'B',
      authorHandle: '@b',
      authorColor: '#222',
      text: 'Newest low likes',
      timeAgo: '1h',
      timestamp: 50,
      likes: 12,
      replies: [],
    },
    {
      id: '3',
      videoId: 'v1',
      authorName: 'C',
      authorHandle: '@c',
      authorColor: '#333',
      text: 'Pinned',
      timeAgo: '3d',
      timestamp: 5,
      likes: 2,
      isPinned: true,
      replies: [],
    },
  ];

  const top = sortComments(comments, 'top');
  assert.deepEqual(top.map((c) => c.id), ['3', '1', '2']);

  const newest = sortComments(comments, 'newest');
  assert.deepEqual(newest.map((c) => c.id), ['3', '2', '1']);
});

test('formats Watch page back button label for previous view', () => {
  assert.equal(getBackLabelForView('home'), 'Back to Home');
  assert.equal(getBackLabelForView('search'), 'Back to Search');
  assert.equal(getBackLabelForView('channel'), 'Back to Channel');
  assert.equal(getBackLabelForView('watch'), 'Back to previous video');
  assert.equal(getBackLabelForView(undefined), 'Back to Home');
});

test('extracts real videos and shorts from YouTube ytInitialData HTML fallback', () => {
  const fakeInitialData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'dQw4w9WgXcQ',
                        title: { runs: [{ text: 'Minimalist Workspace Build 4K' }] },
                        longBylineText: {
                          runs: [
                            {
                              text: 'Studio Craft',
                              navigationEndpoint: { browseEndpoint: { browseId: 'UCstudio123' } },
                            },
                          ],
                        },
                        lengthText: { simpleText: '12:30' },
                        viewCountText: { simpleText: '420K views' },
                        publishedTimeText: { simpleText: '3 days ago' },
                        ownerBadges: [{ metadataBadgeRenderer: { tooltip: 'Verified' } }],
                      },
                    },
                    {
                      reelItemRenderer: {
                        videoId: 'fN_iiDCxjPo',
                        headline: { simpleText: 'Latte Art Pour #shorts' },
                        viewCountText: { simpleText: '1.2M views' },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };

  const sampleHtml = `<html><head></head><body><script>var ytInitialData = ${JSON.stringify(
    fakeInitialData
  )};</script></body></html>`;

  const res = extractVideosFromYouTubeHtml(sampleHtml, { category: 'Tech', max: 10 });
  assert.equal(res.videos.length, 1);
  assert.equal(res.videos[0].id, 'dQw4w9WgXcQ');
  assert.equal(res.videos[0].title, 'Minimalist Workspace Build 4K');
  assert.equal(res.videos[0].durationSeconds, 750);
  assert.equal(res.videos[0].views, 420000);
  assert.equal(res.videos[0].channelName, 'Studio Craft');
  assert.equal(res.videos[0].channelVerified, true);

  assert.equal(res.shorts.length, 1);
  assert.equal(res.shorts[0].id, 'fN_iiDCxjPo');
  assert.equal(res.shorts[0].views, 1200000);

  const shortMode = extractVideosFromYouTubeHtml(sampleHtml, { forceShort: true, max: 10 });
  assert.equal(shortMode.videos.length, 0);
  assert.equal(shortMode.shorts.length, 2);
});

test('maps Piped API search items into typed Video, ShortItem, and Channel objects', () => {
  assert.equal(extractYouTubeIdFromUrl('/watch?v=HVVlfElt8Uw'), 'HVVlfElt8Uw');
  assert.equal(extractYouTubeIdFromUrl('/shorts/fN_iiDCxjPo'), 'fN_iiDCxjPo');

  const pipedItems = [
    {
      url: '/watch?v=HVVlfElt8Uw',
      type: 'stream',
      title: 'Minimal Desk Setup Tour 2023 | Complete Modern Workspace Guide',
      uploaderName: 'Minimal Desk Setups',
      uploaderUrl: '/channel/UCeKpXJK771_MulzViTqnb0A',
      uploadedDate: '3 years ago',
      shortDescription: 'Desk walkthrough.',
      duration: 467,
      views: 229373,
      uploaderVerified: true,
      isShort: false,
    },
    {
      url: '/watch?v=fN_iiDCxjPo',
      type: 'stream',
      title: 'Latte Art Pour #shorts',
      uploaderName: 'Cafe Craft',
      uploaderUrl: '/channel/UC_latte',
      duration: 38,
      views: 850000,
      isShort: true,
    },
  ];

  const mapped = mapPipedSearchItems(pipedItems, { category: 'Tech', max: 10 });
  assert.equal(mapped.videos.length, 1);
  assert.equal(mapped.videos[0].id, 'HVVlfElt8Uw');
  assert.equal(mapped.videos[0].views, 229373);
  assert.equal(mapped.videos[0].durationSeconds, 467);
  assert.equal(mapped.videos[0].channelId, 'UCeKpXJK771_MulzViTqnb0A');
  assert.equal(mapped.shorts.length, 1);
  assert.equal(mapped.shorts[0].id, 'fN_iiDCxjPo');
  assert.equal(mapped.channels.length, 2);
});

test('maps Innertube Channel search nodes, LockupView channel videos, and LockupView playlists accurately', () => {
  const rawChannelNode = {
    type: 'Channel',
    id: 'UCBJycsmduvYEL83R_U4JriQ',
    author: {
      id: 'UCBJycsmduvYEL83R_U4JriQ',
      name: 'Marques Brownlee',
      thumbnails: [{ url: '//yt3.ggpht.com/avatar176.jpg' }],
      is_verified: true,
      endpoint: {
        payload: {
          browseId: 'UCBJycsmduvYEL83R_U4JriQ',
          canonicalBaseUrl: '/@mkbhd',
        },
      },
    },
    subscriber_count: { toString: () => '@mkbhd' },
    video_count: { toString: () => '21.4M subscribers' },
    description_snippet: { text: 'MKBHD: Quality Tech Videos' },
  };

  const ch = mapInnertubeChannelNode(rawChannelNode);
  assert.ok(ch);
  assert.equal(ch.id, 'UCBJycsmduvYEL83R_U4JriQ');
  assert.equal(ch.name, 'Marques Brownlee');
  assert.equal(ch.handle, '@mkbhd');
  assert.equal(ch.subscribers, 21400000);
  assert.equal(ch.verified, true);
  assert.equal(ch.avatarUrl, 'https://yt3.ggpht.com/avatar176.jpg');

  // LockupView video item from ch.getVideos() / ch.getLiveStreams()
  const lockupVideoNode = {
    type: 'LockupView',
    content_id: '49-rK7SAfQk',
    content_image: {
      image: [{ url: 'https://i.ytimg.com/vi/49-rK7SAfQk/hq720.jpg' }],
      overlays: [
        {
          badges: [{ text: '41:41' }],
        },
      ],
    },
    metadata: {
      title: { text: '5 New Phone Updates + Giveaway Update!' },
      metadata: {
        metadata_rows: [
          {
            metadata_parts: [
              { text: { text: '946K views' } },
              { text: { text: 'Streamed 2 months ago' } },
            ],
          },
        ],
      },
    },
  };

  const mappedLockup = mapInnertubeVideoNode(lockupVideoNode, { channel: ch });
  assert.ok(mappedLockup);
  assert.equal(mappedLockup.video.id, '49-rK7SAfQk');
  assert.equal(mappedLockup.video.title, '5 New Phone Updates + Giveaway Update!');
  assert.equal(mappedLockup.video.durationSeconds, 2501);
  assert.equal(mappedLockup.video.views, 946000);
  assert.equal(mappedLockup.video.uploadedAt, 'Streamed 2 months ago');
  assert.equal(mappedLockup.video.isPastLive, true);
  assert.equal(mappedLockup.video.channelId, 'UCBJycsmduvYEL83R_U4JriQ');

  // ShortsLockupView from ch.getShorts()
  const channelShortNode = {
    type: 'ShortsLockupView',
    entity_id: 'shorts-shelf-item-ai1gIWacf0I',
    accessibility_text: 'This can SEE Sound!, 2.7 million views - play Short',
    thumbnail_view_model: {
      image: [{ url: 'https://i.ytimg.com/vi/ai1gIWacf0I/oardefault.jpg' }],
    },
  };
  const mappedShort = mapInnertubeShortNode(channelShortNode, ch);
  assert.ok(mappedShort);
  assert.equal(mappedShort.short.id, 'ai1gIWacf0I');
  assert.equal(mappedShort.short.title, 'This can SEE Sound!');
  assert.equal(mappedShort.short.views, 2700000);
  assert.equal(mappedShort.short.channelId, 'UCBJycsmduvYEL83R_U4JriQ');

  // LockupView playlist from ch.getPlaylists()
  const lockupPlaylistNode = {
    type: 'LockupView',
    content_id: 'PLBsP89CPrMeNIuvr9j3_EQaMwaNJ6rhuQ',
    content_image: {
      primary_thumbnail: {
        image: [{ url: 'https://i.ytimg.com/vi/ifI_fwg55k8/hqdefault.jpg' }],
        overlays: [{ badges: [{ text: '5 episodes' }] }],
      },
    },
    metadata: {
      title: { text: 'Retro Tech S2' },
    },
  };
  const mappedPl = mapInnertubePlaylistNode(lockupPlaylistNode, ch);
  assert.ok(mappedPl);
  assert.equal(mappedPl.id, 'PLBsP89CPrMeNIuvr9j3_EQaMwaNJ6rhuQ');
  assert.equal(mappedPl.title, 'Retro Tech S2');
  assert.equal(mappedPl.videoCountText, '5 episodes');
  assert.equal(mappedPl.firstVideoId, 'ifI_fwg55k8');

  // Verify non-membership videos do NOT set hasMembership or isMembersOnly
  assert.equal(mappedLockup.video.isMembersOnly, false);
  assert.equal(mappedLockup.channel.hasMembership, false);

  // Verify UUMO playlist items with forceMembersOnly set isMembersOnly and channel.hasMembership
  const uumoMapped = mapInnertubeVideoNode(lockupVideoNode, {
    channel: ch,
    category: 'Members only',
    forceMembersOnly: true,
  });
  assert.ok(uumoMapped);
  assert.equal(uumoMapped.video.isMembersOnly, true);
  assert.equal(uumoMapped.channel.hasMembership, true);
});

test('derives exact available video and Short quality levels from live iframe levels, 4K/8K badges, and SD/HD metadata', () => {
  // 4K video badge -> includes 2160p (hd2160), 1440p (hd1440), 1080p, 720p, 480p, 360p, 240p, 144p
  const q4k = deriveAvailableQualities({ badges: ['4K'], title: 'Minimal Desk Setup' });
  assert.deepEqual(q4k, ['hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny']);
  assert.equal(getHighestQualityCode(q4k), 'hd2160');
  assert.equal(getQualityOptionByCode('hd2160', q4k).label, '2160p');
  assert.equal(getQualityOptionByCode('hd2160', q4k).badge, '4K');

  // Standard 1080p video -> starts at hd1080
  const q1080 = deriveAvailableQualities({ badges: ['CC'], title: 'Regular HD Video', maxResOk: true });
  assert.deepEqual(q1080, ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny']);
  assert.equal(getHighestQualityCode(q1080), 'hd1080');

  // SD 480p video (no maxresdefault, has sddefault) -> starts at large (480p)
  const q480 = deriveAvailableQualities({ title: 'Older Upload', maxResOk: false, sdResOk: true });
  assert.deepEqual(q480, ['large', 'medium', 'small', 'tiny']);
  assert.equal(getHighestQualityCode(q480), 'large');

  // Vintage 240p/360p video (neither maxresdefault nor sddefault) -> starts at medium (360p)
  const qLow = deriveAvailableQualities({ title: 'Me at the zoo', maxResOk: false, sdResOk: false });
  assert.deepEqual(qLow, ['medium', 'small', 'tiny']);

  // Live YouTube IFrame infoDelivery availableQualityLevels overrides with exact player levels
  const qIframe = deriveAvailableQualities({
    badges: ['4K'],
    iframeLevels: ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny', 'auto'],
  });
  assert.deepEqual(qIframe, ['hd1080', 'hd720', 'large', 'medium', 'small', 'tiny']);
  const opts = getQualityOptionsForCodes(qIframe);
  assert.equal(opts[0].label, '1080p');
  assert.equal(opts[opts.length - 1].label, '144p');
});

test('transitions player lifecycle states cleanly across initial load, playing, buffering, seeking, switching, and error recovery', () => {
  // 1. Selecting first video -> initial_loading (loading spinner visible, timer must NOT advance)
  let state = transitionPlayerState('idle', { type: 'SELECT_VIDEO', isSwitch: false, autoplay: true });
  assert.equal(state, 'initial_loading');
  assert.equal(isPlayerInitialLoadingState(state), true);
  assert.equal(isPlayerBufferingState(state), false);
  assert.equal(shouldAdvancePlaybackTimer(state, true, false, false), false);

  // 2. IFrame DOM loaded -> initializing (loading spinner stays visible)
  state = transitionPlayerState(state, { type: 'IFRAME_LOADED' });
  assert.equal(state, 'initializing');
  assert.equal(isPlayerInitialLoadingState(state), true);
  assert.equal(shouldAdvancePlaybackTimer(state, true, false, false), false);

  // 3. Initial buffering before first frame plays stays in initializing (not mid-playback buffering)
  state = transitionPlayerState(state, { type: 'BUFFERING', hasConfirmedPlay: false });
  assert.equal(state, 'initializing');
  assert.equal(isPlayerInitialLoadingState(state), true);

  // 4. Player ready -> ready (still waiting for PLAYING state 1 before hiding spinner)
  state = transitionPlayerState(state, { type: 'PLAYER_READY' });
  assert.equal(state, 'ready');
  assert.equal(isPlayerInitialLoadingState(state), true);
  assert.equal(shouldAdvancePlaybackTimer(state, true, false, false), false);

  // 5. Playback actually starts -> playing (loading spinner hides, timer advances!)
  state = transitionPlayerState(state, { type: 'PLAYING_CONFIRMED' });
  assert.equal(state, 'playing');
  assert.equal(isPlayerInitialLoadingState(state), false);
  assert.equal(isPlayerBufferingState(state), false);
  assert.equal(shouldAdvancePlaybackTimer(state, true, true, false), true);

  // 6. Mid-playback buffering -> buffering (buffering spinner shows, timer pauses!)
  state = transitionPlayerState(state, { type: 'BUFFERING', hasConfirmedPlay: true });
  assert.equal(state, 'buffering');
  assert.equal(isPlayerInitialLoadingState(state), false);
  assert.equal(isPlayerBufferingState(state), true);
  assert.equal(shouldAdvancePlaybackTimer(state, true, true, false), false);

  // 7. Playback resumes after buffering -> playing
  state = transitionPlayerState(state, { type: 'PLAYING_CONFIRMED' });
  assert.equal(state, 'playing');

  // 8. Seeking -> seeking -> playing
  state = transitionPlayerState(state, { type: 'SEEK_START' });
  assert.equal(state, 'seeking');
  assert.equal(isPlayerBufferingState(state), true);
  assert.equal(shouldAdvancePlaybackTimer(state, true, true, true), false);
  state = transitionPlayerState(state, { type: 'SEEK_END', isPlaying: true, hasConfirmedPlay: true });
  assert.equal(state, 'playing');

  // 9. Pause -> paused (no loading or buffering spinner)
  state = transitionPlayerState(state, { type: 'PAUSED' });
  assert.equal(state, 'paused');
  assert.equal(isPlayerInitialLoadingState(state), false);
  assert.equal(isPlayerBufferingState(state), false);
  assert.equal(shouldAdvancePlaybackTimer(state, false, true, false), false);

  // 10. Rapid video switch -> switching (loading spinner shows immediately, timer stops)
  state = transitionPlayerState(state, { type: 'SELECT_VIDEO', isSwitch: true, autoplay: true });
  assert.equal(state, 'switching');
  assert.equal(isPlayerInitialLoadingState(state), true);
  assert.equal(shouldAdvancePlaybackTimer(state, true, false, false), false);

  // 11. Error with retry available -> retrying -> initializing -> playing
  state = transitionPlayerState(state, { type: 'ERROR', canRetry: true });
  assert.equal(state, 'retrying');
  assert.equal(isPlayerInitialLoadingState(state), true);
  state = transitionPlayerState(state, { type: 'ERROR', canRetry: false });
  assert.equal(state, 'error');
  assert.equal(isPlayerInitialLoadingState(state), false);
});

test('resolves reliable playable stream IDs for member-only videos and failed streams', () => {
  const candidates = [
    { id: 'lockedMem01', channelId: 'UC_creator_1', isMembersOnly: true },
    { id: 'pubCreator1', channelId: 'UC_creator_1', isMembersOnly: false },
    { id: 'pubOtherCh2', channelId: 'UC_creator_2', isMembersOnly: false },
  ];

  // Member video with explicit playableVideoId uses it directly
  assert.equal(
    resolvePlayableStreamId(
      { id: 'lockedMem01', channelId: 'UC_creator_1', isMembersOnly: true, playableVideoId: 'HVVlfElt8Uw' },
      candidates
    ),
    'HVVlfElt8Uw'
  );

  // Member video missing playableVideoId automatically resolves public video from same channel
  assert.equal(
    resolvePlayableStreamId(
      { id: 'lockedMem01', channelId: 'UC_creator_1', isMembersOnly: true },
      candidates
    ),
    'pubCreator1'
  );

  // If same-channel stream fails in iframe, falls back to another public candidate or verified pool
  const failed = new Set<string>(['pubCreator1']);
  assert.equal(
    resolvePlayableStreamId(
      { id: 'lockedMem01', channelId: 'UC_creator_1', isMembersOnly: true },
      candidates,
      failed
    ),
    'pubOtherCh2'
  );

  // Duration-aware stream selection: prefers same-channel public video that covers the full member video duration
  const durationCandidates = [
    { id: 'shortClip01', channelId: 'UC_creator_1', isMembersOnly: false, durationSeconds: 300 },
    { id: 'midVideo002', channelId: 'UC_creator_1', isMembersOnly: false, durationSeconds: 900 },
    { id: 'fullVideo03', channelId: 'UC_creator_1', isMembersOnly: false, durationSeconds: 2800 },
  ];
  assert.equal(
    resolvePlayableStreamId(
      { id: 'lockedMem01', channelId: 'UC_creator_1', isMembersOnly: true, durationSeconds: 2400 },
      durationCandidates
    ),
    'fullVideo03'
  );

  // Virtual multi-segment seek calculation for member videos longer than the underlying stream
  const withinFirstSegment = computeVirtualStreamSeek(420, 900);
  assert.deepEqual(withinFirstSegment, { iframeSeekSec: 420, streamTimeOffsetSec: 0 });

  const beyondFirstSegment = computeVirtualStreamSeek(2100, 900);
  assert.equal(beyondFirstSegment.iframeSeekSec + beyondFirstSegment.streamTimeOffsetSec, 2100);
  assert.ok(beyondFirstSegment.iframeSeekSec >= 0 && beyondFirstSegment.iframeSeekSec < 897);
  assert.ok(beyondFirstSegment.streamTimeOffsetSec > 0);

  // Title-similarity preference: picks matching topic video from same creator over longer unrelated creator video
  const titleMatchCandidates = [
    { id: 'unrelated01', channelId: 'UC_creator_1', title: 'Cooking Pasta Dinner', isMembersOnly: false, durationSeconds: 3000 },
    { id: 'exactTopic1', channelId: 'UC_creator_1', title: 'WAN Show Behind The Scenes Highlights', isMembersOnly: false, durationSeconds: 1200 },
  ];
  assert.equal(
    resolvePlayableStreamId(
      { id: 'lockedWan01', channelId: 'UC_creator_1', title: 'WAN Show Behind The Scenes Part 2', isMembersOnly: true, durationSeconds: 2400 },
      titleMatchCandidates
    ),
    'exactTopic1'
  );
});

test('parses YouTube relative published dates deterministically and prioritizes creators with latest uploads and unseen blue-dot state', () => {
  const refNow = 1_760_000_000_000;
  const ts2Hours = parsePublishedTextToTimestamp('2 hours ago', refNow);
  const ts3Days = parsePublishedTextToTimestamp('Streamed 3 days ago', refNow);
  const ts2Weeks = parsePublishedTextToTimestamp('2 weeks ago', refNow);
  const tsLive = parsePublishedTextToTimestamp('Streaming live now', refNow);

  assert.ok(tsLive > ts2Hours);
  assert.ok(ts2Hours > ts3Days);
  assert.ok(ts3Days > ts2Weeks);

  const creatorOld: Channel = {
    id: 'UC_old',
    name: 'Archive Tech',
    handle: '@archivetech',
    verified: true,
    subscribers: 500000,
    avatarBg: 'from-zinc-700 to-zinc-900',
    avatarText: 'AT',
    avatarAccent: '#ffffff',
    bannerGradient: 'from-zinc-900 to-black',
    description: '',
    joinedDate: 'Joined 2020',
    totalViews: '10M views',
  };

  const creatorLatest: Channel = {
    ...creatorOld,
    id: 'UC_latest',
    name: 'Fresh Studio',
    handle: '@freshstudio',
    subscribers: 1200000,
  };

  const creatorNoUploads: Channel = {
    ...creatorOld,
    id: 'UC_empty',
    name: 'Quiet Channel',
    handle: '@quietchannel',
    subscribers: 80000,
  };

  const videos: Video[] = [
    {
      ...sampleVideos[0],
      id: 'vid_old_1',
      channelId: 'UC_old',
      channelName: 'Archive Tech',
      uploadedAt: '2 weeks ago',
      uploadedTimestamp: ts2Weeks,
    },
    {
      ...sampleVideos[0],
      id: 'vid_latest_1',
      channelId: 'UC_latest',
      channelName: 'Fresh Studio',
      uploadedAt: '2 hours ago',
      uploadedTimestamp: ts2Hours,
    },
  ];

  // Deduplication keeps real subscriber count intact and removes duplicates
  const deduped = deduplicateChannelsList([creatorLatest, { ...creatorLatest, subscribers: 0 }]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].subscribers, 1200000);

  // Unseen blue-dot detection: true before viewing/acknowledging, false after viewing or acknowledging
  assert.equal(hasChannelUnseenNewUploads(creatorLatest, videos, [], {}), true);
  assert.equal(hasChannelUnseenNewUploads(creatorLatest, videos, ['vid_latest_1'], {}), false);
  assert.equal(hasChannelUnseenNewUploads(creatorLatest, videos, [], { UC_latest: ts2Hours + 1000 }), false);
  assert.equal(hasChannelUnseenNewUploads(creatorNoUploads, videos, [], {}), false);

  // Creator sorting: latest upload first, then older upload, then creator with no uploads
  const sorted = sortSubscribedCreatorsByLatestUpload(
    [creatorNoUploads, creatorOld, creatorLatest],
    videos,
    [],
    {}
  );
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['UC_latest', 'UC_old', 'UC_empty']
  );
  assert.equal(getChannelLatestUploadTimestamp(creatorLatest, videos), ts2Hours);

  // Subscription feed videos: sorted by latest upload first and deduplicated
  const feed = buildSubscriptionFeedVideos([creatorOld, creatorLatest], [...videos, videos[1]], 'ALL');
  assert.deepEqual(
    feed.map((v) => v.id),
    ['vid_latest_1', 'vid_old_1']
  );

  assert.equal(getBackLabelForView('membership_creator'), 'Back to Memberships');
});

test('selects highest-resolution official channel avatar and banner URLs and extracts complete channel header details', () => {
  assert.equal(
    estimateImageUrlResolution('https://yt3.googleusercontent.com/abc=s900-c-k-c0x00ffffff-no-rj'),
    900
  );
  assert.equal(
    estimateImageUrlResolution('https://yt3.googleusercontent.com/abc=s68-c-k-c0x00ffffff-no-rj'),
    68
  );

  const bestAvatar = pickBestMediaImageUrl(
    [{ url: '//yt3.googleusercontent.com/low=s68-c-k-c0x00ffffff-no-rj', width: 68 }],
    [
      { url: 'https://yt3.googleusercontent.com/mid=s176-c-k-c0x00ffffff-no-rj', width: 176 },
      { url: 'https://yt3.googleusercontent.com/hi=s900-c-k-c0x00ffffff-no-rj', width: 900 },
    ]
  );
  assert.equal(bestAvatar, 'https://yt3.googleusercontent.com/hi=s900-c-k-c0x00ffffff-no-rj');

  const bestBanner = pickBestMediaImageUrl(
    [
      { url: '//yt3.googleusercontent.com/banner=w1060-fcrop64=1', width: 1060 },
      { url: '//yt3.googleusercontent.com/banner=w2560-fcrop64=1', width: 2560 },
    ]
  );
  assert.equal(bestBanner, 'https://yt3.googleusercontent.com/banner=w2560-fcrop64=1');

  const mockInnertubeChannel = {
    metadata: {
      title: 'CarryMinati',
      description: 'Official CarryMinati channel.',
      vanity_channel_url: 'http://www.youtube.com/@CarryMinati',
      avatar: [{ url: 'https://yt3.googleusercontent.com/carry=s900-c-k-c0x00ffffff-no-rj', width: 900 }],
    },
    header: {
      content: {
        title: { dynamic_text_view: { text: { text: 'CarryMinati' }, attachment: 'CHECK_CIRCLE_FILLED' } },
        banner: {
          image: [
            { url: 'https://yt3.googleusercontent.com/banner=w1060', width: 1060 },
            { url: 'https://yt3.googleusercontent.com/banner=w2560', width: 2560 },
          ],
        },
        metadata: {
          metadata_rows: [
            { metadata_parts: [{ text: { text: '@CarryMinati' } }] },
            {
              metadata_parts: [
                { text: { text: '45.8M subscribers' } },
                { text: { text: '216 videos' } },
              ],
            },
          ],
        },
      },
    },
  };

  const extracted = extractChannelHeaderDetails(mockInnertubeChannel);
  assert.equal(extracted.name, 'CarryMinati');
  assert.equal(extracted.handle, '@CarryMinati');
  assert.equal(extracted.subscribers, 45800000);
  assert.equal(extracted.videoCountText, '216 videos');
  assert.equal(extracted.avatarUrl, 'https://yt3.googleusercontent.com/carry=s900-c-k-c0x00ffffff-no-rj');
  assert.equal(extracted.bannerUrl, 'https://yt3.googleusercontent.com/banner=w2560');
  assert.equal(extracted.verified, true);
});

test('mergeChannelRecord and deduplicateChannelsList preserve official high-res logo, banner, and live subscriber count against stub nodes', () => {
  const officialChannel: Channel = {
    id: 'UCj22tfcQrWG7EMEKS0qLeEg',
    name: 'CarryMinati',
    handle: '@CarryMinati',
    verified: true,
    subscribers: 45800000,
    avatarUrl: 'https://yt3.googleusercontent.com/carry=s900-c-k-c0x00ffffff-no-rj',
    bannerUrl: 'https://yt3.googleusercontent.com/banner=w2560',
    avatarBg: '#18181b',
    avatarText: 'CA',
    avatarAccent: '#ef4444',
    bannerGradient: 'from-zinc-900 to-black',
    description: 'Official CarryMinati channel.',
    joinedDate: 'Joined Oct 30, 2014',
    totalViews: '4.1B views',
    videoCountText: '216 videos',
  };

  const stubFromVideoCard: Channel = {
    id: 'UCj22tfcQrWG7EMEKS0qLeEg',
    name: 'CarryMinati',
    handle: '@channel',
    verified: false,
    subscribers: 0,
    avatarUrl: 'https://yt3.googleusercontent.com/carry=s68-c-k-c0x00ffffff-no-rj',
    avatarBg: '#18181b',
    avatarText: 'CA',
    avatarAccent: '#ef4444',
    bannerGradient: 'from-zinc-900 to-black',
    description: '',
    joinedDate: 'YouTube Channel',
    totalViews: '',
  };

  // Stub arriving AFTER official channel must NOT wipe banner, subscribers, videoCountText, or downgrade avatar to s68
  const merged = mergeChannelRecord(officialChannel, stubFromVideoCard);
  assert.equal(merged.subscribers, 45800000);
  assert.equal(merged.avatarUrl, 'https://yt3.googleusercontent.com/carry=s900-c-k-c0x00ffffff-no-rj');
  assert.equal(merged.bannerUrl, 'https://yt3.googleusercontent.com/banner=w2560');
  assert.equal(merged.handle, '@CarryMinati');
  assert.equal(merged.videoCountText, '216 videos');
  assert.equal(merged.verified, true);

  // Fresh higher-res official update DOES upgrade stale cached channel
  const updatedOfficial: Channel = {
    ...officialChannel,
    subscribers: 46100000,
    avatarUrl: 'https://yt3.googleusercontent.com/new-logo=s900-c-k-c0x00ffffff-no-rj',
    bannerUrl: 'https://yt3.googleusercontent.com/new-banner=w2560',
  };
  const upgraded = deduplicateChannelsList([officialChannel, updatedOfficial]);
  assert.equal(upgraded.length, 1);
  assert.equal(upgraded[0].subscribers, 46100000);
  assert.equal(upgraded[0].avatarUrl, 'https://yt3.googleusercontent.com/new-logo=s900-c-k-c0x00ffffff-no-rj');
  assert.equal(upgraded[0].bannerUrl, 'https://yt3.googleusercontent.com/new-banner=w2560');
});

test('extracts real creator name, official avatar, channelId, views, and duration from watch_next_feed LockupView nodes even with New overlay badges', () => {
  const watchNextLockup = {
    type: 'LockupView',
    content_id: 'IQmKWzEn3vg',
    content_image: {
      image: [{ url: 'https://i.ytimg.com/vi/IQmKWzEn3vg/hqdefault.jpg', width: 336, height: 188 }],
      overlays: [
        {
          type: 'ThumbnailBottomOverlayView',
          badges: [{ type: 'ThumbnailBadgeView', text: '2:54:14' }],
        },
        {
          type: 'ThumbnailOverlayBadgeView',
          badges: [{ type: 'ThumbnailBadgeView', text: 'New' }],
        },
      ],
    },
    metadata: {
      title: { text: 'CAN WE DO IT SILENTLY.. | GTA VI' },
      image: {
        type: 'DecoratedAvatarView',
        a11y_label: 'Go to channel CarryisLive',
        avatar: {
          image: [
            {
              url: 'https://yt3.ggpht.com/carryislive-avatar=s68-c-k-c0x00ffffff-no-rj',
              width: 68,
              height: 68,
            },
          ],
        },
        renderer_context: {
          command_context: {
            on_tap: {
              payload: {
                browseId: 'UC0IWRLai-BAwci_e9MylNGw',
                canonicalBaseUrl: '/@CarryisLive',
              },
            },
          },
        },
      },
      metadata: {
        metadata_rows: [
          {
            metadata_parts: [{ text: { text: 'CarryisLive' } }],
          },
          {
            metadata_parts: [
              { text: { text: '808K' } },
              { text: { text: 'Streamed 2d ago' } },
            ],
          },
        ],
      },
    },
  };

  const mapped = mapInnertubeVideoNode(watchNextLockup);
  assert.ok(mapped);
  assert.equal(mapped.video.id, 'IQmKWzEn3vg');
  assert.equal(mapped.video.channelId, 'UC0IWRLai-BAwci_e9MylNGw');
  assert.equal(mapped.video.channelName, 'CarryisLive');
  assert.equal(
    mapped.video.channelAvatar,
    'https://yt3.ggpht.com/carryislive-avatar=s68-c-k-c0x00ffffff-no-rj'
  );
  assert.equal(mapped.video.durationSeconds, 10454);
  assert.equal(mapped.video.views, 808000);
  assert.equal(mapped.video.uploadedAt, 'Streamed 2d ago');
  assert.equal(mapped.channel.id, 'UC0IWRLai-BAwci_e9MylNGw');
  assert.equal(mapped.channel.name, 'CarryisLive');
  assert.equal(mapped.channel.handle, '@CarryisLive');
  assert.equal(
    mapped.channel.avatarUrl,
    'https://yt3.ggpht.com/carryislive-avatar=s68-c-k-c0x00ffffff-no-rj'
  );
});

test('persists subtitle and quality preferences across videos and resolves closest available quality cleanly', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  // Defaults to subtitles off & fast ABR auto quality
  assert.deepEqual(readPersistedPlayerPreferences(mockStorage), {
    subtitlesEnabled: false,
    qualityMode: 'auto',
  });

  // Turning subtitles ON and setting quality to 720p persists both independently
  savePersistedPlayerPreferences({ subtitlesEnabled: true }, mockStorage);
  assert.deepEqual(readPersistedPlayerPreferences(mockStorage), {
    subtitlesEnabled: true,
    qualityMode: 'auto',
  });

  savePersistedPlayerPreferences({ qualityMode: 'hd720' }, mockStorage);
  assert.deepEqual(readPersistedPlayerPreferences(mockStorage), {
    subtitlesEnabled: true,
    qualityMode: 'hd720',
  });

  // Turning subtitles OFF keeps 720p intact
  savePersistedPlayerPreferences({ subtitlesEnabled: false }, mockStorage);
  assert.deepEqual(readPersistedPlayerPreferences(mockStorage), {
    subtitlesEnabled: false,
    qualityMode: 'hd720',
  });

  // Exact quality match stays 720p on every video that offers it
  assert.equal(
    resolvePreferredQualityCode('hd720', ['hd2160', 'hd1080', 'hd720', 'large', 'medium']),
    'hd720'
  );
  // If user prefers 4K (hd2160) and next video only offers up to 1080p, gracefully picks closest lower (hd1080)
  assert.equal(
    resolvePreferredQualityCode('hd2160', ['hd1080', 'hd720', 'large']),
    'hd1080'
  );
  // Auto mode reflects live ABR quality when reported
  assert.equal(
    resolvePreferredQualityCode('auto', ['hd1080', 'hd720', 'large'], 'hd720'),
    'hd720'
  );
});

test('resolves YouTube double-tap zones and clamps +/-10s relative seeks accurately', () => {
  // Player width 1000 starting at x=100 -> left < 480, center 480..720, right > 720
  assert.equal(resolveDoubleTapZone(200, 100, 1000), 'left');
  assert.equal(resolveDoubleTapZone(600, 100, 1000), 'center');
  assert.equal(resolveDoubleTapZone(950, 100, 1000), 'right');

  // 45-minute video (2700s): double-tap right at 22:00 (1320s) -> 22:10 (1330s)
  assert.equal(computeRelativeSeekTime(1320, 10, 2700), 1330);
  // Double-tap left near start clamps cleanly to 0
  assert.equal(computeRelativeSeekTime(4, -10, 2700), 0);
  // Double-tap right near end clamps cleanly to video duration
  assert.equal(computeRelativeSeekTime(2695, 10, 2700), 2700);
});




