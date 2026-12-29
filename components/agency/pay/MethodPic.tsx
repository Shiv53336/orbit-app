"use client";

import { useId } from "react";
import { currencyMeta } from "@/lib/money";
import type { CurrencyCode, PayMethod } from "@/lib/types";

/**
 * The little pictures for how someone paid: a phone, notes and coins, a bank, a card, an envelope. Orbit's own
 * drawings, the same as the approved design, but drawn here so that the notes and the bank carry the sign of the
 * trip's currency, not always the rupee. Decoration: the word is always under or beside it.
 */
export function MethodPic({ kind, currency, className }: { kind: PayMethod; currency: CurrencyCode; className?: string }) {
  // Two pictures on one screen must not share the names of their colours
  const id = useId().replace(/[^\w-]/g, "");
  const u = (name: string) => `url(#${id}${name})`;
  const symbol = currencyMeta(currency).symbol.trim();
  // "AED" and "CHF" do not fit on a coin: it stays plain
  const sign = symbol.length <= 2 ? symbol : "";
  const text = (x: number, y: number, size: number, fill: string) =>
    sign && (
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={sign.length > 1 ? size * 0.72 : size} fontWeight="800" fill={fill}>
        {sign}
      </text>
    );
  return (
    <svg viewBox="0 0 300 300" className={className} aria-hidden focusable="false">
      {kind === "upi" && (
        <>
          <defs>
            <Fade id={`${id}bg`} from="#5b8fd0" to="#24457e" />
            <Fade id={`${id}ps`} from="#fffdf6" to="#e6ecf7" />
            <Fade id={`${id}ok`} from="#38a474" to="#1a6b4a" />
            <Glow id={`${id}gl`} color="#fff" strength={0.5} />
          </defs>
          <rect width="300" height="300" fill={u("bg")} />
          <circle cx="90" cy="70" r="170" fill={u("gl")} />
          <ellipse cx="158" cy="262" rx="74" ry="12" fill="#0b1328" opacity=".28" />
          <g transform="translate(150 150) rotate(8)">
            <rect x="-64" y="-114" width="128" height="228" rx="24" fill="#101a33" />
            <rect x="-55" y="-104" width="110" height="208" rx="16" fill={u("ps")} />
            <rect x="-20" y="-98" width="40" height="9" rx="4.5" fill="#101a33" />
            <circle cy="-22" r="38" fill={u("ok")} />
            <path d="M-17 -21l12 13 23 -26" stroke="#fff" strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M-13 38h28M-13 50h28M-11 38q22 0 22 12t-22 12l20 20" stroke="#14213d" strokeWidth="6.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g fill="none" stroke="#e9c46a" strokeWidth="8" strokeLinecap="round">
            <path d="M246 96q22 30 8 66" />
            <path d="M268 78q34 46 12 102" />
          </g>
        </>
      )}
      {kind === "cash" && (
        <>
          <defs>
            <Fade id={`${id}bg`} from="#2a4580" to="#14213d" />
            <Glow id={`${id}gl`} color="#ffd98a" strength={0.5} />
            <linearGradient id={`${id}co`} x2="1">
              <stop stopColor="#fff0b0" />
              <stop offset=".5" stopColor="#f0bd4c" />
              <stop offset="1" stopColor="#c98a24" />
            </linearGradient>
          </defs>
          <rect width="300" height="300" fill={u("bg")} />
          <circle cx="150" cy="140" r="170" fill={u("gl")} />
          <ellipse cx="150" cy="238" rx="116" ry="16" fill="#0b1328" opacity=".32" />
          {(
            [
              [-16, 136, 120, "#8fc3a6", "#4f9474"],
              [7, 160, 152, "#f1d9a6", "#c79a4c"],
            ] as const
          ).map(([turn, x, y, paper, ink]) => (
            <g key={turn} transform={`translate(${x} ${y}) rotate(${turn})`}>
              <rect x="-92" y="-50" width="184" height="100" rx="9" fill={paper} />
              <rect x="-82" y="-40" width="164" height="80" rx="5" fill="none" stroke={ink} strokeWidth="3" />
              <circle r="25" fill={ink} opacity=".75" />
              {text(0, 1, 32, "#fff")}
              <path d="M-70 -26h20M-70 26h20M50 -26h20M50 26h20" stroke={ink} strokeWidth="5" strokeLinecap="round" />
            </g>
          ))}
          {(
            [
              [98, 226],
              [98, 212],
              [98, 198],
              [196, 228],
              [204, 212],
            ] as const
          ).map(([x, y]) => (
            <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
              <ellipse cy="9" rx="40" ry="14" fill="#9c6416" />
              <rect x="-40" width="80" height="9" fill="#9c6416" />
              <ellipse rx="40" ry="14" fill={u("co")} />
              <ellipse rx="31" ry="10" fill="none" stroke="#a86f1c" strokeWidth="2.5" />
            </g>
          ))}
        </>
      )}
      {kind === "bank" && (
        <>
          <defs>
            <linearGradient id={`${id}bg`} x2="0" y2="1">
              <stop stopColor="#7fb2c4" />
              <stop offset=".6" stopColor="#f1cf9f" />
            </linearGradient>
            <Fade id={`${id}st`} from="#fffaf0" to="#d9cbb2" />
            <Fade id={`${id}rf`} from="#2c4a86" to="#1a2b54" />
            <Glow id={`${id}su`} color="#fff1c8" strength={1} />
          </defs>
          <rect width="300" height="300" fill={u("bg")} />
          <circle cx="232" cy="78" r="80" fill={u("su")} />
          <circle cx="232" cy="78" r="20" fill="#fffaea" />
          <rect y="238" width="300" height="62" fill="#8d9c74" />
          <path d="M36 118L150 46l114 72z" fill={u("rf")} stroke="#e9c46a" strokeWidth="6" strokeLinejoin="round" />
          <circle cx="150" cy="92" r="17" fill="#e9c46a" />
          {text(150, 93, 24, "#14213d")}
          <rect x="44" y="118" width="212" height="16" fill={u("st")} />
          <rect x="52" y="134" width="196" height="82" fill="#c9b795" />
          <g fill={u("st")}>
            {[58, 104, 172, 218].map((x) => (
              <path key={x} d={`M${x - 4} 134h32v8h-4v66h4v8h-32v-8h4v-66h-4z`} />
            ))}
          </g>
          <path d="M135 216v-46q15 -16 30 0v46z" fill="#7a4a2c" />
          <rect x="42" y="216" width="216" height="12" fill={u("st")} />
          <rect x="32" y="228" width="236" height="14" fill="#e9dcc2" />
        </>
      )}
      {kind === "card" && (
        <>
          <defs>
            <Fade id={`${id}bg`} from="#f6cf9b" to="#d98f63" />
            <Glow id={`${id}gl`} color="#fff3d2" strength={0.9} />
            <linearGradient id={`${id}cd`} x2="1" y2="1">
              <stop stopColor="#33538f" />
              <stop offset="1" stopColor="#14213d" />
            </linearGradient>
          </defs>
          <rect width="300" height="300" fill={u("bg")} />
          <circle cx="90" cy="70" r="150" fill={u("gl")} />
          <ellipse cx="152" cy="232" rx="110" ry="15" fill="#0b1328" opacity=".28" />
          <g transform="translate(150 150) rotate(-9)">
            <rect x="-114" y="-72" width="228" height="146" rx="18" fill={u("cd")} />
            <path d="M-114 20Q-20 -40 114 -18v74a18 18 0 0 1 -18 18h-192a18 18 0 0 1 -18 -18z" fill="#fff" opacity=".08" />
            <rect x="-92" y="-34" width="44" height="34" rx="7" fill="#e9c46a" />
            <path d="M-92 -17h44M-70 -34v34" stroke="#a8782a" strokeWidth="3" />
            <path d="M-92 28h34M-46 28h34M0 28h34M46 28h34" stroke="#fff" strokeOpacity=".85" strokeWidth="9" strokeLinecap="round" />
            <path d="M-92 52h62" stroke="#fff" strokeOpacity=".5" strokeWidth="7" strokeLinecap="round" />
            <circle cx="74" cy="-40" r="18" fill="#e9c46a" />
            <circle cx="92" cy="-40" r="18" fill="#d9705a" opacity=".85" />
          </g>
        </>
      )}
      {kind === "other" && (
        <>
          <defs>
            <Fade id={`${id}bg`} from="#8fc3cc" to="#2d6f7d" />
            <Glow id={`${id}gl`} color="#fff" strength={0.55} />
            <Fade id={`${id}en`} from="#fffdf6" to="#e6dcc6" />
          </defs>
          <rect width="300" height="300" fill={u("bg")} />
          <circle cx="96" cy="76" r="170" fill={u("gl")} />
          <ellipse cx="150" cy="238" rx="108" ry="14" fill="#0b1328" opacity=".28" />
          <g transform="translate(150 150) rotate(-4)">
            <rect x="-78" y="-92" width="156" height="110" rx="9" fill="#8fc3a6" />
            <rect x="-67" y="-81" width="134" height="80" rx="5" fill="none" stroke="#4f9474" strokeWidth="3" />
            <circle cy="-52" r="21" fill="#4f9474" opacity=".7" />
            <rect x="-104" y="-38" width="208" height="122" rx="14" fill={u("en")} />
            <path d="M-100 -30L-8 34q8 6 16 0L100 -30" fill="none" stroke="#c7ba9d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <circle cy="38" r="17" fill="#b83a29" />
          </g>
        </>
      )}
    </svg>
  );
}

/** Top to bottom, one colour into another */
function Fade({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <linearGradient id={id} x2="0" y2="1">
      <stop stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
}

function Glow({ id, color, strength }: { id: string; color: string; strength: number }) {
  return (
    <radialGradient id={id}>
      <stop stopColor={color} stopOpacity={strength} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}
