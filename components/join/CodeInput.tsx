"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { EXAMPLE_CODE } from "@/lib/ids";
import { codeFromInput } from "@/lib/router";
import { cn } from "../ui/cn";
import "../screens/newtrip/newtrip.css";

/**
 * The box for an invite code, on Home and before signing in. A pasted link or message becomes its code. The letters
 * are as large as the whole code allows, also with the phone's largest text: what is typed has to be readable to the end.
 */
export function CodeInput({ id, value, onChange, errorId, label }: { id: string; value: string; onChange: (v: string) => void; /** The message under the box, when there is one */ errorId?: string; /** For a box without a label of its own */ label?: string }) {
  const box = useRef<HTMLInputElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(1);
  const words = value.length > 16;
  useLayoutEffect(() => {
    const el = box.current;
    const r = ruler.current;
    if (!el || !r) return;
    const measure = () => {
      const pad = parseFloat(getComputedStyle(el).paddingLeft) * 2 + 4;
      const room = el.clientWidth - pad;
      if (room > 0 && r.offsetWidth) setFit(Math.min(1, room / r.offsetWidth));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(r);
    return () => ro.disconnect();
  }, [value]);
  return (
    <span className="relative block">
      <span aria-hidden className="absolute inset-0 overflow-hidden invisible">
        <span ref={ruler} className="nt-code-ruler">
          {words ? "" : value || EXAMPLE_CODE}
        </span>
      </span>
      <input
        ref={box}
        id={id}
        autoFocus
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          // A pasted message or link: only its code is worth showing
          const code = v.length > value.length + 3 && v.length > 16 ? codeFromInput(v) : "";
          onChange(code && code.length <= 16 ? code : v);
        }}
        placeholder={EXAMPLE_CODE}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        aria-invalid={!!errorId}
        aria-describedby={errorId}
        style={{ "--fit": fit.toFixed(3) } as CSSProperties}
        className={cn("nt-code", words && "nt-code-text")}
      />
    </span>
  );
}

/** What is said when there is no code in what was typed */
export const NO_CODE = (
  <>
    There&apos;s no invite code in that. It looks like <span className="whitespace-nowrap">{EXAMPLE_CODE}</span>.
  </>
);
