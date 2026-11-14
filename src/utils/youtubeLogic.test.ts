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
  mapInnertubeVideoNode,
  mapInnertubeShortNode,
  filterVideos,
  sortComments,
  toggleReaction,
  getBackLabelForView,
  extractVideosFromYouTubeHtml,
  extractYouTubeIdFromUrl,
  mapPipedSearchItems,
} from './youtubeLogic';
import type { CommentItem, Video } from '../types/youtube';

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
