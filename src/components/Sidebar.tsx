import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Flag,
  HelpCircle,
  History,
  Home,
  ListVideo,
  MessageSquarePlus,
  Settings,
  ThumbsUp,
  Tv,
  X,
} from 'lucide-react';
import { ShortsOutlineIcon, YouTubeLogo } from './YouTubeIcons';
import { ChannelAvatar } from './ChannelAvatar';
import type { Channel, NavView } from '../types/youtube';

interface SidebarProps {
  activeView: NavView;
  isExpanded: boolean;
  isOverlayMode: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: NavView) => void;
  onOpenChannel: (channelId: string) => void;
  onOpenFeedback: () => void;
  subscribedChannels: Channel[];
  unseenChannelIds?: string[];
}

export function Sidebar({
  activeView,
  isExpanded,
  isOverlayMode,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onOpenChannel,
  onOpenFeedback,
  subscribedChannels,
  unseenChannelIds = [],
}: SidebarProps) {
  const [showAllSubs, setShowAllSubs] = useState(false);
  const unseenSet = new Set(unseenChannelIds);

  const visibleSubs = showAllSubs ? subscribedChannels : subscribedChannels.slice(0, 5);

  const navItemClass = (isActive: boolean) =>
    `w-full h-10 px-3 rounded-[10px] flex items-center gap-6 text-sm transition-colors ${
      isActive
        ? 'bg-[#f2f2f2] dark:bg-[#272727] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]'
        : 'text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#f2f2f2] dark:hover:bg-[#272727] font-normal'
    }`;

  const renderExpandedContent = () => (
    <div className="flex flex-col h-full overflow-y-auto px-3 py-3 select-none">
      {/* Primary Section */}
      <nav aria-label="Main navigation" className="space-y-0.5">
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'home')}
        >
          <Home className="w-5 h-5 shrink-0" strokeWidth={activeView === 'home' ? 2.25 : 1.75} />
          <span className="truncate">Home</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('shorts');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'shorts')}
        >
          <ShortsOutlineIcon active={activeView === 'shorts'} className="w-5 h-5 shrink-0" />
          <span className="truncate">Shorts</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('subscriptions');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'subscriptions')}
        >
          <Tv className="w-5 h-5 shrink-0" strokeWidth={activeView === 'subscriptions' ? 2.25 : 1.75} />
          <span className="truncate">Subscriptions</span>
        </button>
      </nav>

      <hr className="my-3 border-black/10 dark:border-white/10" />

      {/* You Section */}
      <div className="space-y-0.5">
        <button
          type="button"
          onClick={() => {
            onNavigate('channel');
            onCloseMobile();
          }}
          className="w-full h-10 px-3 rounded-[10px] flex items-center gap-2 text-base font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#f2f2f2] dark:hover:bg-[#272727]"
        >
          <span>You</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('history');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'history')}
        >
          <History className="w-5 h-5 shrink-0" strokeWidth={activeView === 'history' ? 2.25 : 1.75} />
          <span className="truncate">History</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('playlists');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'playlists')}
        >
          <ListVideo className="w-5 h-5 shrink-0" strokeWidth={activeView === 'playlists' ? 2.25 : 1.75} />
          <span className="truncate">Playlists</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('watch_later');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'watch_later')}
        >
          <Clock className="w-5 h-5 shrink-0" strokeWidth={activeView === 'watch_later' ? 2.25 : 1.75} />
          <span className="truncate">Watch later</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('liked');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'liked')}
        >
          <ThumbsUp className="w-5 h-5 shrink-0" strokeWidth={activeView === 'liked' ? 2.25 : 1.75} />
          <span className="truncate">Liked videos</span>
        </button>
      </div>

      <hr className="my-3 border-black/10 dark:border-white/10" />

      {/* Subscriptions Channel List */}
      <div className="space-y-0.5">
        <p className="px-3 py-1.5 text-base font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">Subscriptions</p>
        {subscribedChannels.length === 0 ? (
          <p className="px-3 py-2 text-xs text-[#606060] dark:text-[#aaa]">
            Subscribe to channels to see them here.
          </p>
        ) : (
          <>
            {visibleSubs.map((ch) => {
              const hasNew = unseenSet.has(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  data-testid={`sidebar-sub-item-${ch.id}`}
                  onClick={() => {
                    onOpenChannel(ch.id);
                    onCloseMobile();
                  }}
                  className="w-full h-10 px-3 rounded-[10px] flex items-center justify-between gap-3 text-sm text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#f2f2f2] dark:hover:bg-[#272727] transition-colors text-left"
                >
                  <span className="flex items-center gap-4 min-w-0 flex-1">
                    <ChannelAvatar channel={ch} size="xs" />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  {hasNew && (
                    <span
                      data-testid="sidebar-new-video-blue-dot"
                      title="New uploads available"
                      className="w-1.5 h-1.5 rounded-full bg-[#065fd4] dark:bg-[#3ea6ff] shrink-0"
                    />
                  )}
                </button>
              );
            })}
            {subscribedChannels.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllSubs((v) => !v)}
                className="w-full h-10 px-3 rounded-[10px] flex items-center gap-6 text-sm text-[#0f0f0f] dark:text-[#f1f1f1] hover:bg-[#f2f2f2] dark:hover:bg-[#272727]"
              >
                {showAllSubs ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                <span>{showAllSubs ? 'Show less' : `Show ${subscribedChannels.length - 5} more`}</span>
              </button>
            )}
          </>
        )}
      </div>

      <hr className="my-3 border-black/10 dark:border-white/10" />

      {/* System Controls (Strictly NO Explore, NO YouTube Music, NO YouTube Studio, NO App Download) */}
      <div className="space-y-0.5">
        <button
          type="button"
          onClick={() => {
            onNavigate('settings');
            onCloseMobile();
          }}
          className={navItemClass(activeView === 'settings')}
        >
          <Settings className="w-5 h-5 shrink-0" strokeWidth={1.75} />
          <span className="truncate">Settings</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenFeedback();
            onCloseMobile();
          }}
          className={navItemClass(false)}
        >
          <Flag className="w-5 h-5 shrink-0" strokeWidth={1.75} />
          <span className="truncate">Report history</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenFeedback();
            onCloseMobile();
          }}
          className={navItemClass(false)}
        >
          <HelpCircle className="w-5 h-5 shrink-0" strokeWidth={1.75} />
          <span className="truncate">Help</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenFeedback();
            onCloseMobile();
          }}
          className={navItemClass(false)}
        >
          <MessageSquarePlus className="w-5 h-5 shrink-0" strokeWidth={1.75} />
          <span className="truncate">Send feedback</span>
        </button>
      </div>

      {/* Authentic Quiet YouTube Footer */}
      <footer className="mt-4 pt-3 px-3 pb-4 border-t border-black/10 dark:border-white/10 text-[12px] leading-[18px] font-medium text-[#606060] dark:text-[#aaaaaa] space-y-3">
        <div className="flex flex-wrap gap-x-2 gap-y-0.5">
          <span>About</span>
          <span>Press</span>
          <span>Copyright</span>
          <span>Contact us</span>
          <span>Creators</span>
          <span>Advertise</span>
          <span>Developers</span>
        </div>
        <div className="flex flex-wrap gap-x-2 gap-y-0.5">
          <span>Terms</span>
          <span>Privacy</span>
          <span>Policy &amp; Safety</span>
          <span>How YouTube works</span>
          <span>Test new features</span>
        </div>
        <p className="text-[11px] text-[#909090] font-normal">© 2026 Google LLC</p>
      </footer>
    </div>
  );

  // Overlay Drawer (Watch Page or Mobile)
  if (isOverlayMode) {
    if (!mobileOpen) return null;
    return (
      <div className="fixed inset-0 z-50 flex">
        <div
          className="fixed inset-0 bg-black/50 transition-opacity"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <aside className="relative z-10 w-[240px] h-full bg-white dark:bg-[#0f0f0f] flex flex-col shadow-2xl">
          <div className="h-14 px-4 flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close guide"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
            <YouTubeLogo />
          </div>
          <div className="flex-1 overflow-hidden">{renderExpandedContent()}</div>
        </aside>
      </div>
    );
  }

  // Standard Persistent Desktop Guide (Expanded 240px vs Mini 72px)
  if (!isExpanded) {
    const miniItems: { id: NavView; label: string; renderIcon: (active: boolean) => React.ReactNode }[] = [
      {
        id: 'home',
        label: 'Home',
        renderIcon: (active) => <Home className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />,
      },
      {
        id: 'shorts',
        label: 'Shorts',
        renderIcon: (active) => <ShortsOutlineIcon active={active} className="w-5 h-5" />,
      },
      {
        id: 'subscriptions',
        label: 'Subscriptions',
        renderIcon: (active) => <Tv className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />,
      },
      {
        id: 'channel',
        label: 'You',
        renderIcon: (active) => <ListVideo className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />,
      },
    ];

    return (
      <aside className="hidden md:flex flex-col w-[72px] shrink-0 sticky top-14 h-[calc(100vh-56px)] px-1 py-1 bg-white dark:bg-[#0f0f0f]">
        {miniItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`w-full py-4 px-1 rounded-[10px] flex flex-col items-center justify-center gap-1.5 text-[10px] hover:bg-[#f2f2f2] dark:hover:bg-[#272727] transition-colors ${
                isActive ? 'font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]' : 'text-[#0f0f0f] dark:text-[#f1f1f1]'
              }`}
            >
              {item.renderIcon(isActive)}
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="hidden lg:block w-[240px] shrink-0 sticky top-14 h-[calc(100vh-56px)] bg-white dark:bg-[#0f0f0f]">
      {renderExpandedContent()}
    </aside>
  );
}
