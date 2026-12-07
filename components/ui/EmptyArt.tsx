/**
 * Illustrations for the empty screens: Home with no trips, and each trip tab before anything is added.
 * Colours come from the art-* theme tokens (globals.css) so they follow dark mode; gold stays gold.
 * One small piece of each drifts gently (.art-float), and stops when the phone asks for reduced motion.
 */
import type { ReactNode } from "react";

function Art({ width, height, viewBox, children }: { width: number; height: number; viewBox: string; children: ReactNode }) {
  return (
    <svg width={width} height={height} viewBox={viewBox} fill="none" aria-hidden="true" className="block mx-auto max-w-full h-auto">
      {children}
    </svg>
  );
}

/** Home, no trips yet: a sun at the centre of an empty orbit, over rolling hills. */
export function HomeArt() {
  return (
    <Art width={210} height={153} viewBox="0 0 220 160">
      <circle cx="110" cy="78" r="64" className="fill-art-halo" />
      <ellipse cx="110" cy="78" rx="86" ry="30" transform="rotate(-14 110 78)" className="stroke-art-line" strokeOpacity="0.3" strokeWidth="1.6" strokeDasharray="4 4" />
      <circle cx="110" cy="78" r="46" className="stroke-art-line" strokeOpacity="0.22" strokeWidth="1.5" />
      <circle cx="110" cy="74" r="20" className="fill-gold-400" />
      <circle cx="110" cy="74" r="26" className="stroke-gold-400" strokeOpacity="0.45" strokeWidth="2" />
      <g className="art-float">
        <circle cx="42" cy="94" r="6" className="fill-art-solid" />
        <circle cx="42" cy="94" r="2.2" className="fill-gold-400" />
      </g>
      <circle cx="176" cy="58" r="5" className="art-float fill-gold-400 stroke-art-line" strokeWidth="2" />
      <path d="M26 124 Q68 96 112 118 T194 110 L194 134 C194 138 190 142 186 142 L34 142 C30 142 26 138 26 134 Z" className="fill-art-solid" />
      <path d="M26 130 Q84 112 140 128 T194 124 L194 136 C194 140 190 142 186 142 L34 142 C30 142 26 140 26 136 Z" className="fill-art-soft" />
    </Art>
  );
}

/** Plan with no stops: three arches, a winding route and a map pin. */
export function PlanArt() {
  return (
    <Art width={226} height={155} viewBox="0 0 240 165">
      <circle cx="120" cy="76" r="62" className="fill-art-halo" />
      <circle cx="120" cy="66" r="22" className="fill-gold-400" />
      <path d="M48 112 V82 C48 72 56 64 66 64 C76 64 84 72 84 82 V112" className="stroke-art-line fill-art-fill" strokeWidth="2.5" />
      <path d="M96 112 V72 C96 58 107 48 120 48 C133 48 144 58 144 72 V112" className="stroke-art-line fill-art-fill" strokeWidth="2.8" />
      <path d="M156 112 V82 C156 72 164 64 174 64 C184 64 192 72 192 82 V112" className="stroke-art-line fill-art-fill" strokeWidth="2.5" />
      <circle cx="120" cy="42" r="3" className="fill-gold-400" />
      <path d="M32 112 H208" className="stroke-art-line" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M62 146 C86 134 152 136 136 122 C124 112 94 116 116 102" className="stroke-gold-400" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M62 146 C86 134 152 136 136 122 C124 112 94 116 116 102" className="stroke-card" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
      <g className="art-float">
        <path d="M164 46 C156 46 150 52 150 60 C150 70 164 82 164 82 C164 82 178 70 178 60 C178 52 172 46 164 46 Z" className="fill-art-solid" />
        <circle cx="164" cy="60" r="5" className="fill-gold-400" />
      </g>
    </Art>
  );
}

/** To-do with nothing added: a clipboard checklist and a booking card. */
export function TodoArt() {
  return (
    <Art width={200} height={145} viewBox="0 0 220 160">
      <circle cx="110" cy="80" r="62" className="fill-art-halo" />
      <rect x="122" y="34" width="56" height="82" rx="10" transform="rotate(11 122 34)" className="fill-gold-400 stroke-art-line" strokeWidth="2" />
      <rect x="64" y="28" width="76" height="104" rx="14" className="fill-art-fill stroke-art-line" strokeWidth="2.5" />
      <rect x="86" y="21" width="32" height="13" rx="6.5" className="fill-art-solid" />
      <rect x="78" y="48" width="12" height="12" rx="3.5" className="fill-art-solid" />
      <path d="M81 54L83.2 56.2L87.5 51.8" className="stroke-gold-400" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="96" y1="54" x2="126" y2="54" className="stroke-art-line" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="78" y="69" width="12" height="12" rx="3.5" className="fill-art-halo stroke-art-line" strokeWidth="1.8" />
      <line x1="96" y1="75" x2="122" y2="75" className="stroke-art-grey" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="78" y="90" width="12" height="12" rx="3.5" className="fill-art-halo stroke-art-line" strokeWidth="1.8" />
      <line x1="96" y1="96" x2="118" y2="96" className="stroke-art-grey" strokeWidth="2.2" strokeLinecap="round" />
      <g className="art-float">
        <circle cx="144" cy="112" r="18" className="fill-art-solid stroke-card" strokeWidth="2.5" />
        <polygon points="144,101 147.5,109.5 155,112 147.5,114.5 144,123 140.5,114.5 133,112 140.5,109.5" className="fill-gold-400" />
      </g>
    </Art>
  );
}

/** Photos with nothing uploaded: three fanned prints and a sparkle. */
export function PhotosArt() {
  return (
    <Art width={220} height={160} viewBox="0 0 220 160">
      <circle cx="110" cy="80" r="64" className="fill-art-halo" />
      <g transform="rotate(-14 78 86)">
        <rect x="44" y="42" width="66" height="80" rx="10" className="fill-art-fill stroke-art-line" strokeWidth="2.2" />
        <rect x="51" y="49" width="52" height="50" rx="6" fill="#f0dfae" />
        <path d="M51 88 L66 72 L78 84 L88 76 L103 88 V99 H51 Z" className="fill-art-soft" />
      </g>
      <g transform="rotate(13 142 86)">
        <rect x="110" y="42" width="66" height="80" rx="10" className="fill-art-fill stroke-art-line" strokeWidth="2.2" />
        <rect x="117" y="49" width="52" height="50" rx="6" className="fill-art-solid" />
        <circle cx="152" cy="64" r="7" className="fill-gold-400" />
        <path d="M117 88 Q140 76 169 86 V99 H117 Z" className="fill-gold-400" />
      </g>
      <rect x="74" y="34" width="72" height="88" rx="12" className="fill-art-fill stroke-art-line" strokeWidth="2.6" />
      <rect x="82" y="42" width="56" height="56" rx="7" className="fill-art-solid" />
      <circle cx="110" cy="66" r="12" className="fill-gold-400" />
      <path d="M82 88 L98 72 L112 84 L123 75 L138 88 V98 H82 Z" fill="#f7f5f0" />
      <path d="M164 32 L167 40 L175 43 L167 46 L164 54 L161 46 L153 43 L161 40 Z" className="art-float fill-gold-400 stroke-art-line" strokeWidth="1.5" strokeLinejoin="round" />
    </Art>
  );
}

/** Expenses with nothing logged: a bill and a rupee coin. */
export function ExpensesArt() {
  return (
    <Art width={210} height={153} viewBox="0 0 220 160">
      <circle cx="110" cy="80" r="62" className="fill-art-halo" />
      <rect x="68" y="30" width="84" height="98" rx="14" className="fill-art-fill stroke-art-line" strokeWidth="2.5" />
      <line x1="84" y1="54" x2="136" y2="54" className="stroke-art-line" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="84" y1="70" x2="122" y2="70" className="stroke-art-grey" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="84" y1="86" x2="128" y2="86" className="stroke-art-grey" strokeWidth="2.2" strokeLinecap="round" />
      <g className="art-float">
        <circle cx="146" cy="108" r="20" className="fill-gold-400 stroke-art-line" strokeWidth="2.5" />
        <text x="146" y="115.5" textAnchor="middle" className="fill-ongold" fontSize="21" fontWeight="800" fontFamily="inherit">
          ₹
        </text>
      </g>
    </Art>
  );
}

/** Vault with no documents: a shield over a ticket, with an "offline" check tag. */
export function VaultArt() {
  return (
    <Art width={196} height={143} viewBox="0 0 220 160">
      <circle cx="110" cy="80" r="64" className="fill-art-halo" />
      <g transform="rotate(-8 110 56)">
        <rect x="76" y="24" width="68" height="48" rx="8" className="fill-art-fill stroke-art-line" strokeWidth="2.3" />
        <line x1="86" y1="38" x2="118" y2="38" className="stroke-art-line" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="86" y1="48" x2="132" y2="48" className="stroke-gold-400" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <path d="M110 46 L68 62 V94 C68 118 86 136 110 142 C134 136 152 118 152 94 V62 L110 46 Z" className="fill-art-solid stroke-card" strokeWidth="2.5" />
      <path d="M110 54 L76 67 V93 C76 112 91 127 110 133 C129 127 144 112 144 93 V67 L110 54 Z" className="stroke-gold-400" strokeOpacity="0.55" strokeWidth="1.5" />
      <path d="M96 94 L106 104 L126 83" className="stroke-gold-400" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <g className="art-float">
        <rect x="132" y="112" width="32" height="22" rx="11" className="fill-gold-400 stroke-card" strokeWidth="2" />
        <path d="M142 125 L146 128 L154 119" className="stroke-ongold" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Art>
  );
}
