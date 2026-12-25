import React from 'react';

interface SurpriseGlobePlaceholderProps {
  className?: string;
  label?: string;
}

/**
 * Lightweight inline SVG matte terracotta globe with brushed brass orbital
 * rings shown during first paint before the 3D scene hydrates and reused inside
 * the low-end / reduced-motion card-flip fallback.
 */
export const SurpriseGlobePlaceholder: React.FC<
  SurpriseGlobePlaceholderProps
> = ({ className = '', label = 'Illustrated matte terracotta globe' }) => (
  <svg
    viewBox="0 0 280 280"
    role="img"
    aria-label={label}
    className={`w-full h-full select-none ${className}`}
  >
    <defs>
      <radialGradient id="karvaan-terra-sphere" cx="36%" cy="32%" r="68%">
        <stop offset="0%" stopColor="#d97d52" />
        <stop offset="48%" stopColor="#b85b35" />
        <stop offset="100%" stopColor="#7c341d" />
      </radialGradient>
      <radialGradient id="karvaan-terra-glow" cx="50%" cy="50%" r="50%">
        <stop offset="68%" stopColor="#ff9b52" stopOpacity="0" />
        <stop offset="92%" stopColor="#ff9b52" stopOpacity="0.18" />
        <stop offset="100%" stopColor="#ff9b52" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="karvaan-brass-ring" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#f3d5a5" />
        <stop offset="50%" stopColor="#c88d4b" />
        <stop offset="100%" stopColor="#8c5a28" />
      </linearGradient>
      <clipPath id="karvaan-globe-clip">
        <circle cx="140" cy="140" r="82" />
      </clipPath>
    </defs>

    {/* Warm ambient halo */}
    <circle cx="140" cy="140" r="118" fill="url(#karvaan-terra-glow)" />

    {/* Back half of tilted orbital rings */}
    <g transform="rotate(-18 140 140)">
      <path
        d="M 28 140 A 112 34 0 0 1 252 140"
        fill="none"
        stroke="url(#karvaan-brass-ring)"
        strokeWidth="2.5"
        opacity="0.52"
      />
    </g>
    <g transform="rotate(24 140 140)">
      <path
        d="M 16 140 A 124 26 0 0 1 264 140"
        fill="none"
        stroke="#c98042"
        strokeWidth="1.6"
        opacity="0.4"
      />
    </g>

    {/* Polar axis brass finials */}
    <rect x="135" y="48" width="10" height="8" rx="3" fill="#c99352" />
    <rect x="135" y="224" width="10" height="8" rx="3" fill="#9a6830" />

    {/* Matte terracotta sphere */}
    <circle cx="140" cy="140" r="82" fill="url(#karvaan-terra-sphere)" />

    {/* Subtle graticule & dotted land impression clipped to sphere */}
    <g clipPath="url(#karvaan-globe-clip)">
      <ellipse
        cx="140"
        cy="140"
        rx="82"
        ry="24"
        fill="none"
        stroke="#ffe5cd"
        strokeOpacity="0.16"
        strokeWidth="1"
      />
      <ellipse
        cx="140"
        cy="140"
        rx="38"
        ry="82"
        fill="none"
        stroke="#ffe5cd"
        strokeOpacity="0.14"
        strokeWidth="1"
      />
      <ellipse
        cx="140"
        cy="140"
        rx="68"
        ry="82"
        fill="none"
        stroke="#ffe5cd"
        strokeOpacity="0.1"
        strokeWidth="1"
      />
      {/* Stylized dotted India silhouette */}
      <g fill="#fff0dc" opacity="0.9">
        <circle cx="136" cy="112" r="2.1" />
        <circle cx="143" cy="113" r="2.1" />
        <circle cx="131" cy="120" r="2.2" />
        <circle cx="139" cy="121" r="2.2" />
        <circle cx="147" cy="120" r="2.1" />
        <circle cx="155" cy="121" r="1.9" />
        <circle cx="129" cy="129" r="2.2" />
        <circle cx="137" cy="129" r="2.2" />
        <circle cx="145" cy="129" r="2.1" />
        <circle cx="153" cy="129" r="2.0" />
        <circle cx="161" cy="126" r="1.9" />
        <circle cx="133" cy="138" r="2.2" />
        <circle cx="141" cy="138" r="2.2" />
        <circle cx="149" cy="137" r="2.0" />
        <circle cx="135" cy="147" r="2.1" />
        <circle cx="143" cy="147" r="2.0" />
        <circle cx="138" cy="156" r="2.0" />
        <circle cx="140" cy="164" r="1.8" />
      </g>
      {/* Surrounding landmass dots */}
      <g fill="#f0cdb0" opacity="0.5">
        <circle cx="98" cy="116" r="1.6" />
        <circle cx="106" cy="112" r="1.6" />
        <circle cx="114" cy="108" r="1.6" />
        <circle cx="122" cy="104" r="1.6" />
        <circle cx="162" cy="112" r="1.6" />
        <circle cx="171" cy="114" r="1.6" />
        <circle cx="180" cy="118" r="1.6" />
        <circle cx="174" cy="127" r="1.6" />
        <circle cx="183" cy="129" r="1.6" />
        <circle cx="102" cy="134" r="1.6" />
        <circle cx="94" cy="144" r="1.6" />
        <circle cx="101" cy="153" r="1.6" />
        <circle cx="108" cy="162" r="1.6" />
        <circle cx="176" cy="158" r="1.6" />
        <circle cx="184" cy="165" r="1.6" />
      </g>

      {/* Glowing Karvaan destination beacons */}
      <g>
        <circle cx="137" cy="117" r="5" fill="#ff7a1a" opacity="0.35" />
        <circle cx="137" cy="117" r="2.6" fill="#ffd9a8" />
        <circle cx="161" cy="126" r="4.5" fill="#ff7a1a" opacity="0.35" />
        <circle cx="161" cy="126" r="2.4" fill="#ffd9a8" />
        <circle cx="135" cy="143" r="5" fill="#ff7a1a" opacity="0.4" />
        <circle cx="135" cy="143" r="2.6" fill="#ffd9a8" />
        <circle cx="139" cy="159" r="4.5" fill="#ff7a1a" opacity="0.35" />
        <circle cx="139" cy="159" r="2.3" fill="#ffd9a8" />
      </g>
    </g>

    {/* Subtle warm rim highlight */}
    <circle
      cx="140"
      cy="140"
      r="82"
      fill="none"
      stroke="#ffe3c4"
      strokeOpacity="0.32"
      strokeWidth="1.2"
    />

    {/* Front half of tilted orbital rings */}
    <g transform="rotate(-18 140 140)">
      <path
        d="M 28 140 A 112 34 0 0 0 252 140"
        fill="none"
        stroke="url(#karvaan-brass-ring)"
        strokeWidth="2.8"
      />
      <circle cx="212" cy="165" r="4.2" fill="#ffd99a" />
    </g>
    <g transform="rotate(24 140 140)">
      <path
        d="M 16 140 A 124 26 0 0 0 264 140"
        fill="none"
        stroke="#cf884a"
        strokeWidth="1.8"
      />
      <circle cx="64" cy="161" r="3.4" fill="#ffb86b" />
    </g>
  </svg>
);
