import React from 'react';

export function ForumMark({ className = 'w-5 h-5', muted = false }) {
  return (
    <svg
      viewBox="0 0 36 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M3 2H34L30.5 7.5H7.2L3 2Z"
        fill={muted ? 'rgba(255,255,255,0.035)' : 'currentColor'}
      />
      <path
        d="M8.5 11H28L24.5 16.5H12.7L8.5 11Z"
        fill={muted ? 'rgba(255,255,255,0.035)' : 'currentColor'}
      />
      <path
        d="M14 20H21.5L18.2 25.5H17.5L14 20Z"
        fill={muted ? 'rgba(255,255,255,0.035)' : 'currentColor'}
      />
    </svg>
  );
}

export function ForumLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-2 select-none text-[#F5F5F5]">
      <ForumMark className="w-6 h-5 shrink-0" />
      {!compact && (
        <span className="text-[15px] font-bold tracking-[0.06em] uppercase">
          ФОРУМ
        </span>
      )}
    </div>
  );
}
