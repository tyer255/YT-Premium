import type { MembershipTier } from '../types/youtube';

export const CATEGORY_CHIPS: string[] = [
  'All',
  'Live',
  'Members only',
  'Tech',
  'Coding',
  'Gaming',
  'Podcasts',
  'Science',
  'Cooking',
  'Travel',
  'Cars',
  'Filmmaking',
  'Recently uploaded',
  'Watched',
];

export const MEMBERSHIP_TIERS: MembershipTier[] = [
  {
    id: 'tier_supporter',
    name: 'Channel Supporter',
    priceMonthly: '$2.99/month',
    badgeColor: '#10b981',
    perks: [
      'Loyalty badges next to your name in comments and live chat',
      'Custom channel emoji in Live Chat and comments',
      'Members-only community updates',
    ],
  },
  {
    id: 'tier_insider',
    name: 'Studio Insider (All Access)',
    priceMonthly: '$6.99/month',
    badgeColor: '#065fd4',
    perks: [
      'Full access to all Members-only extended documentaries & deep dives',
      'Early access to new videos before public release',
      'Members-only live streams and Q&A replays',
      'All Channel Supporter loyalty badges and custom emoji',
    ],
  },
  {
    id: 'tier_producer',
    name: 'Executive Producer',
    priceMonthly: '$19.99/month',
    badgeColor: '#8b5cf6',
    perks: [
      'Project files, raw camera LUTs, and engineering schematics',
      'Name credited at the end of every long-form documentary',
      'All Studio Insider & Supporter perks included',
    ],
  },
];
