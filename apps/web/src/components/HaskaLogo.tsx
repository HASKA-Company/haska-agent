import React from 'react';

export function HaskaLogo({
  size = 28,
  active = false,
}: {
  size?: number;
  active?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={active ? 'haska-mark haska-mark-active' : 'haska-mark'}
      aria-hidden="true"
    >
      <polygon
        points="15,4 49,4 60,15 60,49 49,60 15,60 4,49 4,15"
        fill="var(--accent)"
        fillOpacity="0.12"
        stroke="var(--accent)"
        strokeWidth="2.6"
      />
      <path
        d="M21 17V47M43 17V47M21 32H43M21 17H28M36 47H43"
        stroke="var(--accent)"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21" cy="17" r="2.7" fill="var(--text-primary)" />
      <circle cx="43" cy="17" r="2.7" fill="var(--text-primary)" />
      <circle cx="21" cy="47" r="2.7" fill="var(--text-primary)" />
      <circle cx="43" cy="47" r="2.7" fill="var(--text-primary)" />
      <circle cx="32" cy="32" r="3" fill="var(--accent-hover)" className="haska-mark-core" />
    </svg>
  );
}
