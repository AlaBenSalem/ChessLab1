/** Hand-drawn SVG chess art. No image files, no dependencies. */

export function KnightArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 128" className={className} role="img" aria-label="Chess knight" fill="none">
      <defs>
        <linearGradient id="cl-knight-fill" x1="24" y1="6" x2="100" y2="124" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#D8CCFF" />
          <stop offset="0.42" stopColor="#A855F7" />
          <stop offset="1" stopColor="#6B2BD9" />
        </linearGradient>
      </defs>
      {/* head, neck and chest */}
      <path
        d="M33 101 C31 85 35 73 46 64 C39 64 32 67 25 64 C16 60 14 51 18 45 C23 32 34 19 49 11 L53 1 L62 10 C83 16 99 40 98 73 C97 85 95 94 94 101 Z"
        fill="url(#cl-knight-fill)"
      />
      {/* mane */}
      <path d="M63 14 C80 24 90 46 87 76" stroke="#0D0C18" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" />
      <path d="M55 24 C70 34 77 52 74 78" stroke="#0D0C18" strokeOpacity="0.2" strokeWidth="3" strokeLinecap="round" />
      {/* jaw line, eye, nostril */}
      <path d="M46 64 C42 58 40 52 42 46" stroke="#0D0C18" strokeOpacity="0.25" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="40" cy="36" r="3.2" fill="#0D0C18" />
      <circle cx="41" cy="35" r="1" fill="#F5F3FF" />
      <circle cx="21" cy="52" r="2" fill="#0D0C18" fillOpacity="0.45" />
      {/* base */}
      <rect x="27" y="101" width="74" height="11" rx="4" fill="url(#cl-knight-fill)" />
      <rect x="21" y="112" width="86" height="11" rx="4.5" fill="url(#cl-knight-fill)" />
    </svg>
  );
}

const FILL = 'currentColor';

/** A quiet row of silhouettes for the bottom of the intro panel. */
export function PieceRow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 110" className={className} aria-hidden="true" fill={FILL}>
      {/* rook */}
      <g transform="translate(18 14)">
        <path d="M14 0h10v10h10V0h12v10h10V0h10v26H14z" />
        <path d="M18 26h52l-4 10 3 40H19l3-40z" />
        <rect x="10" y="76" width="68" height="12" rx="4" />
      </g>
      {/* bishop */}
      <g transform="translate(130 4)">
        <circle cx="44" cy="6" r="5" />
        <path d="M44 12 C62 26 68 42 60 56 C57 62 55 64 56 70 H32 C33 64 31 62 28 56 C20 42 26 26 44 12z" />
        <path d="M38 38 L50 26" stroke="#171629" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M30 70h28l8 12H22z" />
        <rect x="16" y="82" width="56" height="12" rx="4" />
      </g>
      {/* pawn */}
      <g transform="translate(248 18)">
        <circle cx="44" cy="14" r="13" />
        <rect x="28" y="28" width="32" height="7" rx="3.5" />
        <path d="M32 36 C34 52 26 60 22 74 H66 C62 60 54 52 56 36z" />
        <rect x="12" y="74" width="64" height="12" rx="4" />
      </g>
    </svg>
  );
}
