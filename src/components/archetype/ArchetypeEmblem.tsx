import React from 'react';
import { ArchetypeEmblemId } from '../../data/archetypeThemes';

interface ArchetypeEmblemProps {
  emblemId: ArchetypeEmblemId;
  primaryHex: string;
  secondaryHex: string;
  highlightHex: string;
  idSuffix: string;
  className?: string;
}

export const ArchetypeEmblem: React.FC<ArchetypeEmblemProps> = ({
  emblemId,
  primaryHex,
  secondaryHex,
  highlightHex,
  idSuffix,
  className = 'w-24 h-24',
}) => {
  const gradMain = `emblem-grad-${idSuffix}`;
  const gradSoft = `emblem-soft-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id={gradMain} x1="12" y1="10" x2="108" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={highlightHex} />
          <stop offset="52%" stopColor={primaryHex} />
          <stop offset="100%" stopColor={secondaryHex} />
        </linearGradient>
        <radialGradient id={gradSoft} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor={primaryHex} stopOpacity="0.32" />
          <stop offset="70%" stopColor={secondaryHex} stopOpacity="0.08" />
          <stop offset="100%" stopColor={secondaryHex} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Halo & Subtle Etched Frame */}
      <circle cx="60" cy="60" r="54" fill={`url(#${gradSoft})`} />
      <circle
        cx="60"
        cy="60"
        r="49"
        stroke={`url(#${gradMain})`}
        strokeOpacity="0.35"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      <circle
        cx="60"
        cy="60"
        r="43"
        stroke={`url(#${gradMain})`}
        strokeOpacity="0.55"
        strokeWidth="1.25"
      />

      {emblemId === 'cartographer' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Astrolabe rings & Stepwell compass */}
          <polygon points="60,22 98,60 60,98 22,60" strokeWidth="1.4" strokeOpacity="0.5" />
          <polygon
            points="60,27 68,52 93,60 68,68 60,93 52,68 27,60 52,52"
            fill={`url(#${gradMain})`}
            fillOpacity="0.18"
            strokeWidth="2"
          />
          <polygon points="60,33 65,55 60,60 55,55" fill={highlightHex} stroke="none" />
          <circle cx="60" cy="60" r="5" fill="#1d1b19" stroke={`url(#${gradMain})`} strokeWidth="2.2" />
          <circle cx="60" cy="17" r="2" fill={highlightHex} stroke="none" />
          <circle cx="103" cy="60" r="2" fill={highlightHex} stroke="none" />
          <circle cx="60" cy="103" r="2" fill={highlightHex} stroke="none" />
          <circle cx="17" cy="60" r="2" fill={highlightHex} stroke="none" />
        </g>
      )}

      {emblemId === 'solitude' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Crescent moon & Twin Himalayan Peaks */}
          <path
            d="M78 29a11 11 0 1 0 11 15 9 9 0 0 1-11-15Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.85"
            stroke="none"
          />
          <circle cx="38" cy="36" r="1.8" fill={highlightHex} stroke="none" />
          <circle cx="48" cy="29" r="1.4" fill={highlightHex} stroke="none" />
          <path
            d="M23 82 L47 45 L62 66 L76 49 L97 82 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.18"
            strokeWidth="2.2"
          />
          <path d="M47 45 L41 59 L49 56 L55 63" strokeWidth="1.6" />
          <path d="M27 88 H93" strokeWidth="1.5" strokeOpacity="0.65" />
        </g>
      )}

      {emblemId === 'adrenaline' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Summit Ridge + Rising Trail Arrow */}
          <path
            d="M24 84 L51 39 L65 59 L79 44 L96 84 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.18"
            strokeWidth="2.2"
          />
          <path d="M51 39 V21" strokeWidth="2.2" />
          <path d="M44 28 L51 20 L58 28" strokeWidth="2.2" />
          <path d="M35 84 C46 72, 62 74, 78 60" strokeWidth="1.8" strokeDasharray="3 3" />
          <circle cx="79" cy="44" r="3" fill={highlightHex} stroke="none" />
        </g>
      )}

      {emblemId === 'slow' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Steaming Chai Kulhad + Banyan Leaf Curves */}
          <path
            d="M41 53 H79 L74 83 C73 87, 69 90, 60 90 C51 90, 47 87, 46 83 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.2"
            strokeWidth="2.2"
          />
          <path d="M49 45 C47 39, 53 35, 50 28" strokeWidth="1.8" />
          <path d="M60 44 C58 37, 64 33, 61 25" strokeWidth="2" />
          <path d="M71 45 C69 39, 75 35, 72 28" strokeWidth="1.8" />
          <path d="M33 95 H87" strokeWidth="1.4" strokeOpacity="0.6" />
          <path d="M79 59 C87 59, 89 72, 77 74" strokeWidth="1.8" />
        </g>
      )}

      {emblemId === 'social' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Bonfire Flame + Gathering Sparks */}
          <path
            d="M60 26 C69 38, 79 48, 79 62 C79 74, 70 83, 60 83 C50 83, 41 74, 41 62 C41 51, 49 44, 52 38 C53 46, 58 47, 60 26 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.22"
            strokeWidth="2.2"
          />
          <path
            d="M60 49 C65 56, 68 61, 68 68 C68 74, 64 78, 60 78 C56 78, 52 74, 52 68 C52 61, 56 56, 60 49 Z"
            fill={highlightHex}
            fillOpacity="0.7"
            stroke="none"
          />
          <path d="M38 89 L82 84" strokeWidth="2.2" />
          <path d="M38 84 L82 89" strokeWidth="2.2" />
          <circle cx="34" cy="48" r="2.2" fill={highlightHex} stroke="none" />
          <circle cx="86" cy="44" r="2" fill={highlightHex} stroke="none" />
          <circle cx="77" cy="29" r="1.6" fill={highlightHex} stroke="none" />
        </g>
      )}

      {emblemId === 'luxury' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Heritage Jharokha Arch & Faceted Star */}
          <path
            d="M34 88 V54 C34 40, 48 33, 60 23 C72 33, 86 40, 86 54 V88 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.16"
            strokeWidth="2"
          />
          <path
            d="M44 88 V58 C44 49, 52 43, 60 36 C68 43, 76 49, 76 58 V88"
            strokeWidth="1.5"
            strokeOpacity="0.75"
          />
          <polygon
            points="60,48 64,58 74,62 64,66 60,76 56,66 46,62 56,58"
            fill={highlightHex}
            fillOpacity="0.85"
            stroke="none"
          />
          <path d="M28 88 H92" strokeWidth="1.8" />
        </g>
      )}

      {emblemId === 'flavour' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Spice Star Mandala & Brass Bowl */}
          <path
            d="M32 64 H88 C86 80, 74 88, 60 88 C46 88, 34 80, 32 64 Z"
            fill={`url(#${gradMain})`}
            fillOpacity="0.22"
            strokeWidth="2.2"
          />
          <path d="M46 88 L43 93 H77 L74 88" strokeWidth="1.8" />
          <path d="M60 26 V46 M46 33 L60 46 L74 33" strokeWidth="2" />
          <circle cx="60" cy="24" r="2.5" fill={highlightHex} stroke="none" />
          <circle cx="44" cy="31" r="2" fill={highlightHex} stroke="none" />
          <circle cx="76" cy="31" r="2" fill={highlightHex} stroke="none" />
          <path d="M39 58 C45 53, 53 53, 60 58 C67 53, 75 53, 81 58" strokeWidth="1.8" />
        </g>
      )}

      {emblemId === 'surprise' && (
        <g stroke={`url(#${gradMain})`} strokeLinecap="round" strokeLinejoin="round">
          {/* Celestial Wind Rose & Orbital Ring */}
          <ellipse
            cx="60"
            cy="60"
            rx="38"
            ry="15"
            transform="rotate(-28 60 60)"
            strokeWidth="1.5"
            strokeOpacity="0.65"
          />
          <polygon
            points="60,24 67,52 95,60 67,68 60,96 53,68 25,60 53,52"
            fill={`url(#${gradMain})`}
            fillOpacity="0.22"
            strokeWidth="2.1"
          />
          <circle cx="60" cy="60" r="6" fill={highlightHex} stroke="none" />
          <circle cx="88" cy="37" r="2.8" fill={highlightHex} stroke="none" />
          <circle cx="33" cy="83" r="2.3" fill={primaryHex} stroke="none" />
        </g>
      )}
    </svg>
  );
};
