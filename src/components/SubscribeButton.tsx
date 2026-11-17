import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, Check, ChevronDown, Sparkles, UserMinus } from 'lucide-react';
import type { SubscriptionNotificationPref } from '../types/youtube';

interface SubscribeButtonProps {
  channelId: string;
  channelName?: string;
  isSubscribed: boolean;
  notificationPref?: SubscriptionNotificationPref;
  onToggleSubscribe: (channelId: string) => void;
  onChangeNotificationPref?: (channelId: string, pref: SubscriptionNotificationPref) => void;
  size?: 'sm' | 'md';
  testId?: string;
  className?: string;
}

export function SubscribeButton({
  channelId,
  channelName,
  isSubscribed,
  notificationPref = 'personalized',
  onToggleSubscribe,
  onChangeNotificationPref,
  size = 'md',
  testId = 'subscribe-button',
  className = '',
}: SubscribeButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmUnsubscribe, setConfirmUnsubscribe] = useState(false);
  const [justSubscribedAnim, setJustSubscribedAnim] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmUnsubscribe(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuOpen]);

  useEffect(() => {
    if (!isSubscribed) {
      setMenuOpen(false);
      setConfirmUnsubscribe(false);
    }
  }, [isSubscribed]);

  const handleMainClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isSubscribed) {
      setJustSubscribedAnim(true);
      onToggleSubscribe(channelId);
      setTimeout(() => setJustSubscribedAnim(false), 950);
    } else {
      setMenuOpen((prev) => !prev);
      setConfirmUnsubscribe(false);
    }
  };

  const renderBellIcon = () => {
    const iconClass = `w-4 h-4 shrink-0 transition-transform duration-300 ${
      justSubscribedAnim ? 'scale-125 -rotate-12 text-[#065fd4] dark:text-[#3ea6ff]' : ''
    }`;
    if (notificationPref === 'all') return <BellRing className={iconClass} />;
    if (notificationPref === 'none') return <BellOff className={iconClass} />;
    return <Bell className={iconClass} />;
  };

  const heightClass = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm';

  return (
    <div ref={containerRef} className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        type="button"
        data-testid={testId}
        data-subscribed={isSubscribed ? 'true' : 'false'}
        onClick={handleMainClick}
        aria-expanded={isSubscribed ? menuOpen : undefined}
        className={`${heightClass} rounded-full font-medium flex items-center gap-1.5 transition-all duration-200 whitespace-nowrap select-none ${
          isSubscribed
            ? `yt-liquid-glass-pill text-[#0f0f0f] dark:text-[#f1f1f1] ${
                justSubscribedAnim ? 'ring-2 ring-[#065fd4]/50 dark:ring-[#3ea6ff]/60 scale-[1.03]' : ''
              }`
            : 'bg-[#0f0f0f] dark:bg-[#f1f1f1] text-white dark:text-[#0f0f0f] hover:bg-[#272727] dark:hover:bg-[#d9d9d9] active:scale-95'
        }`}
      >
        {isSubscribed ? (
          <>
            {renderBellIcon()}
            <span>Subscribed</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-75 ml-0.5" />
          </>
        ) : (
          <>
            {justSubscribedAnim && <Sparkles className="w-3.5 h-3.5 animate-spin" />}
            <span>Subscribe</span>
          </>
        )}
      </button>

      {/* Subscribed Notification & Unsubscribe Popover */}
      {isSubscribed && menuOpen && (
        <div
          data-testid={`${testId}-menu`}
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full mt-2 w-56 yt-liquid-glass-popover rounded-2xl py-2 z-50 text-[#0f0f0f] dark:text-[#f1f1f1] shadow-xl"
        >
          {!confirmUnsubscribe ? (
            <>
              <div className="px-3.5 py-1.5 border-b border-black/10 dark:border-white/10">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#606060] dark:text-[#aaa]">
                  Notifications
                </p>
              </div>
              {(
                [
                  { id: 'all', label: 'All', icon: BellRing },
                  { id: 'personalized', label: 'Personalized', icon: Bell },
                  { id: 'none', label: 'None', icon: BellOff },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = notificationPref === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`${testId}-notif-${opt.id}`}
                    onClick={() => {
                      onChangeNotificationPref?.(channelId, opt.id);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{opt.label}</span>
                    </span>
                    {active && <Check className="w-4 h-4 text-[#065fd4] dark:text-[#3ea6ff]" />}
                  </button>
                );
              })}

              <div className="my-1 border-t border-black/10 dark:border-white/10" />

              <button
                type="button"
                data-testid={`${testId}-unsubscribe-option`}
                onClick={() => setConfirmUnsubscribe(true)}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-[#cc0000] dark:text-[#ff6b6b] hover:bg-[#cc0000]/10 text-left transition-colors"
              >
                <UserMinus className="w-4 h-4 shrink-0" />
                <span>Unsubscribe</span>
              </button>
            </>
          ) : (
            <div className="px-3.5 py-2.5 space-y-2.5">
              <p className="text-xs font-medium text-[#0f0f0f] dark:text-[#f1f1f1] leading-snug">
                Unsubscribe from <span className="font-bold">{channelName || 'this channel'}</span>?
              </p>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmUnsubscribe(false)}
                  className="px-3 py-1.5 rounded-full text-xs font-medium hover:bg-black/10 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid={`${testId}-confirm-unsubscribe`}
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmUnsubscribe(false);
                    onToggleSubscribe(channelId);
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-[#065fd4] hover:bg-[#0553ba] text-white text-xs font-semibold"
                >
                  Unsubscribe
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
