import React from 'react';

export function YouTubeLogo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 select-none ${className}`}>
      <svg
        width="29"
        height="20"
        viewBox="0 0 29 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M28.39 3.12a3.63 3.63 0 0 0-2.55-2.57C23.59 0 14.5 0 14.5 0S5.41 0 3.16.55A3.63 3.63 0 0 0 .61 3.12C0 5.39 0 10 0 10s0 4.61.61 6.88a3.63 3.63 0 0 0 2.55 2.57C5.41 20 14.5 20 14.5 20s9.09 0 11.34-.55a3.63 3.63 0 0 0 2.55-2.57C29 14.61 29 10 29 10s0-4.61-.61-6.88Z"
          fill="#FF0000"
        />
        <path d="M11.6 14.28 19.16 10 11.6 5.72v8.56Z" fill="#FFFFFF" />
      </svg>
      <span className="yt-wordmark text-[21px] font-bold leading-none tracking-tight text-[#0f0f0f] dark:text-[#f1f1f1]">
        Premium
      </span>
    </span>
  );
}

export function ShortsLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M17.77 10.32c-.77-.32-1.2-.5-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L6 6.94c-1.29.68-2.07 2.04-2 3.49.07 1.42.93 2.67 2.22 3.25.03.01 1.2.5 1.2.5L6 14.93c-1.83.97-2.53 3.24-1.56 5.07.97 1.83 3.24 2.53 5.07 1.56l8.5-4.5c1.29-.68 2.06-2.04 1.99-3.49-.07-1.42-.94-2.68-2.23-3.25Z"
        fill="#FF0000"
      />
      <path d="M10 14.65v-5.3L15 12l-5 2.65Z" fill="#FFFFFF" />
    </svg>
  );
}

export function ShortsOutlineIcon({
  active = false,
  className = 'w-6 h-6',
}: {
  active?: boolean;
  className?: string;
}) {
  if (active) {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M17.77 10.32c-.77-.32-1.2-.5-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L6 6.94c-1.29.68-2.07 2.04-2 3.49.07 1.42.93 2.67 2.22 3.25.03.01 1.2.5 1.2.5L6 14.93c-1.83.97-2.53 3.24-1.56 5.07.97 1.83 3.24 2.53 5.07 1.56l8.5-4.5c1.29-.68 2.06-2.04 1.99-3.49-.07-1.42-.94-2.68-2.23-3.25ZM10 14.65v-5.3L15 12l-5 2.65Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17.2 10.3 15.8 9.7l1.8-.95a3.35 3.35 0 0 0-3.1-5.93L6.4 7.1a3.35 3.35 0 0 0 .35 6.08l1.4.58-1.8.96a3.35 3.35 0 0 0 3.1 5.93l8.1-4.28a3.35 3.35 0 0 0-.35-6.07Z"
      />
      <path d="M10.2 9.4v5.2l4.6-2.6-4.6-2.6Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function VerifiedBadgeIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-label="Verified channel"
    >
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-1.9 14.7L6 12.6l1.5-1.5 2.6 2.6 6.4-6.4 1.5 1.5-7.9 7.9z" />
    </svg>
  );
}

export function YouTubeMemberStarIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.24 14.83L12 14.27l-4.24 2.56 1.12-4.82-3.74-3.24 4.93-.42L12 3.8l1.93 4.55 4.93.42-3.74 3.24 1.12 4.82z" />
    </svg>
  );
}

