import React, { useId } from 'react';

interface NovaMusicLogoProps {
  size?: number;
  className?: string;
}

export const NovaMusicLogo: React.FC<NovaMusicLogoProps> = ({
  size = 40,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `nova-bg-${uid}`;
  const accentId = `nova-accent-${uid}`;
  const coreId = `nova-core-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#19133D" />
          <stop offset="55%" stopColor="#0E0B24" />
          <stop offset="100%" stopColor="#080716" />
        </linearGradient>
        <linearGradient id={accentId} x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="52%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#E879F9" />
        </linearGradient>
        <radialGradient id={coreId} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="65%" stopColor="#8B5CF6" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#080716" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Deep Nocturnal Squircle Base */}
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        stroke="white"
        strokeOpacity="0.12"
        strokeWidth="1.25"
      />
      <circle cx="32" cy="32" r="26" fill={`url(#${coreId})`} />

      {/* Outer Resonance Orbit */}
      <circle
        cx="32"
        cy="32"
        r="21.5"
        stroke={`url(#${accentId})`}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray="48 14 24 14"
        strokeOpacity="0.82"
      />

      {/* Sculpted Acoustic Wave Bars + Central Prism Crest */}
      <rect x="17.5" y="27" width="3.5" height="10" rx="1.75" fill={`url(#${accentId})`} opacity="0.85" />
      <rect x="23.5" y="20" width="3.5" height="24" rx="1.75" fill={`url(#${accentId})`} />
      <rect x="30.25" y="14.5" width="3.5" height="35" rx="1.75" fill="#FFFFFF" />
      <rect x="37" y="21" width="3.5" height="22" rx="1.75" fill={`url(#${accentId})`} />
      <rect x="43" y="26.5" width="3.5" height="11" rx="1.75" fill={`url(#${accentId})`} opacity="0.85" />

      {/* Subtle Nova Crest Spark */}
      <path
        d="M45 14L46.1 17.4L49.5 18.5L46.1 19.6L45 23L43.9 19.6L40.5 18.5L43.9 17.4L45 14Z"
        fill="#67E8F9"
      />
    </svg>
  );
};
