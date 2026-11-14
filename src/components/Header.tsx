import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  History,
  Menu,
  Mic,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Upload,
  User,
  UserCircle2,
  Video,
  X,
  HelpCircle,
  MessageSquarePlus,
} from 'lucide-react';
import { YouTubeLogo } from './YouTubeIcons';
import { ChannelAvatar } from './ChannelAvatar';
import type { Channel, NavView, NotificationItem, ThemeMode } from '../types/youtube';

interface HeaderProps {
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  suggestions: string[];
  recentSearches: string[];
  onRemoveRecentSearch: (term: string) => void;
  onToggleSidebar: () => void;
  onNavigate: (view: NavView) => void;
  onOpenVideo: (videoId: string) => void;
  onOpenUpload: () => void;
  onOpenVoiceSearch: () => void;
  onOpenFeedback: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  notifications: NotificationItem[];
  channels: Channel[];
  onMarkAllNotificationsRead: () => void;
  onMarkNotificationRead: (id: string) => void;
}

export function Header({
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  suggestions,
  recentSearches,
  onRemoveRecentSearch,
  onToggleSidebar,
  onNavigate,
  onOpenVideo,
  onOpenUpload,
  onOpenVoiceSearch,
  onOpenFeedback,
  theme,
  onToggleTheme,
  notifications,
  channels,
  onMarkAllNotificationsRead,
  onMarkNotificationRead,
}: HeaderProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'create' | 'notifications' | 'account' | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    setMobileSearchOpen(false);
    onSubmitSearch(searchQuery);
  };

  const filteredDropdownItems = searchQuery.trim()
    ? suggestions.slice(0, 7).map((text) => ({ text, isRecent: false }))
    : recentSearches.slice(0, 6).map((text) => ({ text, isRecent: true }));

  if (mobileSearchOpen) {
    return (
      <header className="sticky top-0 z-40 h-14 px-2 bg-white dark:bg-[#0f0f0f] flex items-center gap-2 border-b border-black/10 dark:border-white/10">
        <button
          type="button"
          onClick={() => setMobileSearchOpen(false)}
          aria-label="Back from search"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <form onSubmit={handleFormSubmit} className="flex-1 flex items-center">
          <div className="flex flex-1 items-center h-10 rounded-l-full border border-[#ccc] dark:border-[#303030] bg-white dark:bg-[#121212] px-4 focus-within:border-[#1c62b9]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search"
              aria-label="Search YouTube"
              autoFocus
              className="w-full bg-transparent text-sm outline-none placeholder:text-[#606060] dark:placeholder:text-[#888]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search"
                className="p-1 text-[#606060] dark:text-[#aaa] hover:text-[#0f0f0f] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            aria-label="Search"
            className="h-10 px-4 rounded-r-full border border-l-0 border-[#ccc] dark:border-[#303030] bg-[#f8f8f8] dark:bg-[#222222] hover:bg-[#f0f0f0] dark:hover:bg-[#303030]"
          >
            <Search className="w-5 h-5" />
          </button>
        </form>
        <button
          type="button"
          onClick={onOpenVoiceSearch}
          aria-label="Search with your voice"
          className="w-10 h-10 rounded-full bg-[#f2f2f2] dark:bg-[#222222] flex items-center justify-center shrink-0"
        >
          <Mic className="w-5 h-5" />
        </button>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 h-14 px-2 sm:px-4 bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-sm flex items-center justify-between gap-2 sm:gap-4">
      {/* Left: Hamburger + YouTube Logo */}
      <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Guide"
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
        >
          <Menu className="w-5 h-5 text-[#0f0f0f] dark:text-[#f1f1f1]" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="Premium Home"
          className="py-1 pr-1 sm:pr-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#065fd4]"
        >
          <YouTubeLogo />
        </button>
      </div>

      {/* Center: Search Bar + Voice Mic */}
      <div ref={searchBoxRef} className="hidden sm:flex items-center flex-1 max-w-[660px] mx-2 relative">
        <form onSubmit={handleFormSubmit} className="flex flex-1 items-center">
          <div
            className={`flex flex-1 items-center h-10 rounded-l-full border bg-white dark:bg-[#121212] transition-colors ${
              searchFocused
                ? 'border-[#1c62b9] pl-4 pr-2 shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]'
                : 'border-[#ccc] dark:border-[#303030] pl-4 pr-2'
            }`}
          >
            {searchFocused && <Search className="w-4 h-4 text-[#606060] dark:text-[#aaa] mr-3 shrink-0" />}
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                onSearchQueryChange(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search"
              aria-label="Search"
              className="w-full bg-transparent text-[15px] text-[#0f0f0f] dark:text-[#f1f1f1] outline-none placeholder:text-[#737373] dark:placeholder:text-[#888]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label="Clear search query"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-[#606060] dark:text-[#aaa] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            aria-label="Search"
            className="h-10 w-16 rounded-r-full border border-l-0 border-[#ccc] dark:border-[#303030] bg-[#f8f8f8] dark:bg-[#222222] hover:bg-[#f0f0f0] dark:hover:bg-[#303030] flex items-center justify-center transition-colors shrink-0"
          >
            <Search className="w-5 h-5 text-[#0f0f0f] dark:text-[#f1f1f1]" strokeWidth={1.75} />
          </button>
        </form>

        <button
          type="button"
          onClick={onOpenVoiceSearch}
          aria-label="Search with your voice"
          title="Search with your voice"
          className="ml-3 w-10 h-10 rounded-full bg-[#f2f2f2] dark:bg-[#222222] hover:bg-[#e5e5e5] dark:hover:bg-[#303030] flex items-center justify-center transition-colors shrink-0"
        >
          <Mic className="w-5 h-5 text-[#0f0f0f] dark:text-[#f1f1f1]" />
        </button>

        {/* Search Suggestions Popover */}
        {searchFocused && filteredDropdownItems.length > 0 && (
          <div className="absolute left-0 right-14 top-11 bg-white dark:bg-[#212121] rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.16)] border border-black/10 dark:border-white/10 py-2 z-50">
            {filteredDropdownItems.map((item) => (
              <div
                key={item.text}
                className="flex items-center justify-between px-4 py-1.5 hover:bg-[#f2f2f2] dark:hover:bg-[#383838]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSearchQueryChange(item.text);
                    setSearchFocused(false);
                    onSubmitSearch(item.text);
                  }}
                  className="flex items-center gap-3 flex-1 text-left text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] py-0.5 truncate"
                >
                  {item.isRecent ? (
                    <History className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                  ) : (
                    <Search className="w-4 h-4 text-[#606060] dark:text-[#aaa] shrink-0" />
                  )}
                  <span className="truncate">{item.text}</span>
                </button>
                {item.isRecent && (
                  <button
                    type="button"
                    onClick={() => onRemoveRecentSearch(item.text)}
                    className="text-xs text-[#065fd4] dark:text-[#3ea6ff] hover:underline ml-2 shrink-0"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Mobile Search + Create + Notifications + Neutral Account Menu */}
      <div ref={menuContainerRef} className="flex items-center gap-0.5 sm:gap-2 shrink-0 relative">
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          aria-label="Open search"
          className="sm:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
        >
          <Search className="w-5 h-5" />
        </button>

        {/* Create Button (NO YouTube Studio) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'create' ? null : 'create')}
            aria-label="Create"
            aria-expanded={openMenu === 'create'}
            className="h-9 w-9 sm:w-auto sm:px-3.5 rounded-full bg-[#f2f2f2] dark:bg-[#272727] hover:bg-[#e5e5e5] dark:hover:bg-[#3f3f3f] flex items-center justify-center sm:gap-1.5 text-sm font-medium text-[#0f0f0f] dark:text-[#f1f1f1] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-5 h-5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Create</span>
          </button>

          {openMenu === 'create' && (
            <div className="absolute right-0 top-11 w-52 bg-white dark:bg-[#282828] rounded-xl shadow-[0_4px_24px_rgba(0,0,0,0.18)] border border-black/10 dark:border-white/10 py-2 z-50">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenUpload();
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
              >
                <Upload className="w-4 h-4" />
                <span>Upload video</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onNavigate('playlists');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
              >
                <Video className="w-4 h-4" />
                <span>Your playlists</span>
              </button>
            </div>
          )}
        </div>

        {/* Notifications Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'notifications' ? null : 'notifications')}
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            aria-expanded={openMenu === 'notifications'}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors relative"
          >
            <Bell className="w-5 h-5 text-[#0f0f0f] dark:text-[#f1f1f1]" strokeWidth={1.75} />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#cc0000] text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {openMenu === 'notifications' && (
            <div className="absolute right-0 top-11 w-[360px] max-w-[92vw] bg-white dark:bg-[#282828] rounded-xl shadow-[0_6px_28px_rgba(0,0,0,0.2)] border border-black/10 dark:border-white/10 z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
                <h2 className="text-base font-medium">Notifications</h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="text-xs font-medium text-[#065fd4] dark:text-[#3ea6ff] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-black/5 dark:divide-white/5">
                {notifications.length === 0 ? (
                  <div className="py-12 px-6 text-center">
                    <Bell className="w-10 h-10 mx-auto text-[#606060] dark:text-[#aaa] opacity-60 mb-3" />
                    <p className="text-sm font-medium">Your notifications live here</p>
                    <p className="text-xs text-[#606060] dark:text-[#aaa] mt-1">
                      Subscribe to channels to see new uploads and live broadcasts.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const ch = channels.find((c) => c.id === item.channelId);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onMarkNotificationRead(item.id);
                          setOpenMenu(null);
                          onOpenVideo(item.videoId);
                        }}
                        className={`w-full px-4 py-3 flex items-start gap-3 text-left hover:bg-[#f2f2f2] dark:hover:bg-[#3a3a3a] transition-colors ${
                          !item.read ? 'bg-[#065fd4]/[0.04] dark:bg-[#3ea6ff]/[0.06]' : ''
                        }`}
                      >
                        {ch ? (
                          <ChannelAvatar channel={ch} size="md" />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0">
                            <User className="w-4 h-4" />
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2 leading-snug">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#606060] dark:text-[#aaa] mt-1">{item.timeAgo}</p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Neutral Account Menu (NO profile picture, NO S / Suneeta Meena, NO Studio/Music/Download) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
            aria-label="Account menu"
            aria-expanded={openMenu === 'account'}
            className="w-9 h-9 rounded-full flex items-center justify-center ml-1 hover:bg-black/10 dark:hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#065fd4]"
          >
            <UserCircle2 className="w-6 h-6 text-[#0f0f0f] dark:text-[#f1f1f1]" strokeWidth={1.75} />
          </button>

          {openMenu === 'account' && (
            <div className="absolute right-0 top-11 w-64 bg-white dark:bg-[#282828] rounded-xl shadow-[0_6px_28px_rgba(0,0,0,0.22)] border border-black/10 dark:border-white/10 py-2 z-50">
              <div className="py-1.5 border-b border-black/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    onToggleTheme();
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                    <span>Appearance: {theme === 'dark' ? 'Dark' : 'Light'}</span>
                  </span>
                  <Check className="w-4 h-4 text-[#065fd4] dark:text-[#3ea6ff]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('playlists');
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                >
                  <User className="w-4 h-4" />
                  <span>Your library</span>
                </button>
              </div>

              <div className="py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('settings');
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenFeedback();
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span>Help</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenFeedback();
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-sm hover:bg-[#f2f2f2] dark:hover:bg-[#3e3e3e] text-left"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  <span>Send feedback</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
