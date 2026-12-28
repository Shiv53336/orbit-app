"use client";

import { useEffect, useId, useRef } from "react";
import { LOGO_COLOURS, LOGO_MARKS, fitSign, logoInitials, type LogoPick } from "@/lib/agencySetup";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { textWidth } from "./logoImage";

/** Orbit's drawings of places, in the shop's window: the file, where it hangs, and which part of it shows */
const WINDOW = [
  { art: "river", x: 38, shift: -14 },
  { art: "coast", x: 88, shift: -8 },
  { art: "temple", x: 138, shift: -46 },
];

/**
 * The agency as a small shop. Its sign, awning and logo follow what is typed and picked. The shutter is down until
 * the agency is opened; `opening` rolls it up. A drawing with its own colours, the same in both themes.
 */
export function ShopFront({ name, pick, open, opening }: { name: string; pick: LogoPick; open: boolean; opening?: boolean }) {
  const id = useId().replace(/:/g, "");
  const shutter = useRef<SVGGElement>(null);
  const plate = useRef<SVGGElement>(null);
  const said = name.trim() || "Your agency";
  const { bg, fg } = LOGO_COLOURS[pick.colour] ?? LOGO_COLOURS[0];
  const sign = fitSign(said, textWidth, 218, 18, 9.5);
  const letters = logoInitials(said);

  useEffect(() => {
    if (!opening || reducedMotion() || !shutter.current?.animate) return;
    // The shutter gives a little, then goes up, and the plate on the door swings
    shutter.current.animate([{ transform: "none" }, { transform: "translateY(4px)", offset: 0.12 }, { transform: "translateY(-84px)" }], { duration: 1050, easing: "cubic-bezier(.45,0,.2,1)" });
    plate.current?.animate(
      [{ transform: "rotate(0)" }, { transform: "rotate(0)", offset: 0.55 }, { transform: "rotate(14deg)", offset: 0.68 }, { transform: "rotate(-9deg)", offset: 0.8 }, { transform: "rotate(4deg)", offset: 0.91 }, { transform: "none" }],
      { duration: 1900, easing: "ease-out" },
    );
  }, [opening]);

  return (
    <div role="img" aria-label={`A shop with the sign ${said}, ${open ? "open" : "shutter down"}`}>
      <svg aria-hidden="true" className={cn("su-shop", open && "su-shop-open")} viewBox="0 0 300 156">
        <defs>
          <clipPath id={`${id}front`}>
            <rect x="25" y="64" width="250" height="80" />
          </clipPath>
          <clipPath id={`${id}logo`}>
            <rect x="25" y="14" width="24" height="24" rx="7" />
          </clipPath>
        </defs>
        <rect x="4" y="144" width="292" height="4" rx="2" fill="#d9d2c0" />
        <rect x="18" y="30" width="264" height="114" fill="#f6ecd6" />
        <rect x="25" y="64" width="250" height="80" fill="#22396a" />
        <rect x="32" y="70" width="154" height="62" rx="3" fill="#ffe9b0" />
        {WINDOW.map(({ art, x, shift }) => (
          <g key={art}>
            <rect x={x - 2} y="76" width="46" height="50" rx="3" fill="#fff" />
            <svg x={x} y="78" width="42" height="46" viewBox="0 0 42 46">
              <image href={`/art/${art}.jpg`} width="104" height="46" x={shift} preserveAspectRatio="xMidYMid slice" />
            </svg>
          </g>
        ))}
        <rect x="28" y="132" width="162" height="12" fill="#8a4b2c" />
        <rect x="204" y="70" width="50" height="74" rx="3" fill="#8a4b2c" />
        <rect x="210" y="76" width="38" height="50" rx="2" fill="#ffe9b0" />
        <circle cx="246" cy="112" r="2.6" fill="#e9c46a" />
        <g ref={plate} className="su-plate">
          <path d="M229 84l-11 9M229 84l11 9" stroke="#14213d" strokeWidth="1.3" />
          <rect x="213" y="92" width="32" height="15" rx="4" fill="#1d6b4a" />
          <text x="229" y="103" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#fff">
            OPEN
          </text>
        </g>
        <g clipPath={`url(#${id}front)`}>
          <g ref={shutter} className="su-shutter">
            <rect x="25" y="64" width="250" height="80" fill="#b9bfca" />
            {Array.from({ length: 10 }, (_, i) => (
              <rect key={i} x="25" y={64 + i * 8} width="250" height="2" fill="#98a0af" />
            ))}
            <rect x="25" y="138" width="250" height="6" fill="#7f8898" />
            <rect x="104" y="88" width="92" height="28" rx="4" fill="#fffdf6" />
            <text x="150" y="106.5" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#14213d">
              Opening soon
            </text>
          </g>
        </g>
        {Array.from({ length: 11 }, (_, i) => (
          <path key={i} className={i % 2 ? undefined : "su-paint"} d={`M${(14 + i * 24.73).toFixed(2)} 46h24.73v12a12.365 9 0 0 1 -24.73 0z`} fill={i % 2 ? "#fffaf0" : bg} />
        ))}
        <rect className="su-paint" x="14" y="6" width="272" height="41" rx="9" fill={bg} />
        <rect x="18" y="10" width="264" height="33" rx="6" fill="none" stroke={fg} strokeOpacity=".45" strokeWidth="1.2" />
        {pick.kind === "photo" ? (
          <image href={pick.src} x="25" y="14" width="24" height="24" clipPath={`url(#${id}logo)`} preserveAspectRatio="xMidYMid slice" />
        ) : (
          <>
            <rect x="25" y="14" width="24" height="24" rx="7" fill={fg} />
            {pick.kind === "initials" ? (
              <text x="37" y="30.3" textAnchor="middle" fontSize={Math.min(11, 20 / Math.max(0.1, textWidth(letters)))} fontWeight="800" fill={bg}>
                {letters}
              </text>
            ) : (
              <svg x="29" y="18" width="16" height="16" viewBox="0 0 24 24" fill={bg}>
                <path fillRule="evenodd" d={LOGO_MARKS[pick.kind].d} />
              </svg>
            )}
          </>
        )}
        <text x="165" y={26.5 + sign.size * 0.35} textAnchor="middle" fontSize={sign.size.toFixed(1)} fontWeight="800" letterSpacing="-.2" fill={fg}>
          {sign.text}
        </text>
      </svg>
    </div>
  );
}
