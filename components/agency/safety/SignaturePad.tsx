"use client";

import { useRef, useState, type PointerEvent } from "react";
import { SIG_H, SIG_W, pathToStrokes, strokesToPath, type Stroke } from "@/lib/safetyFile/signature";
import type { Signature } from "@/lib/safetyFile/types";
import { cn } from "../../ui/cn";

/** A signature as it was drawn: black ink on the pale pad, in the file and on screen alike. */
export function SignatureInk({ signature, className }: { signature: Signature; className?: string }) {
  if (signature.kind === "typed")
    return (
      <span className={cn("block italic font-semibold t-headline text-ink [overflow-wrap:anywhere]", className)}>
        {signature.name}
        <span className="block not-italic font-medium t-caption text-muted mt-0.5">Typed name, in place of a drawn signature</span>
      </span>
    );
  return (
    <svg viewBox={`0 0 ${SIG_W} ${SIG_H}`} role="img" aria-label="Drawn signature" className={cn("block w-full h-auto text-ink", className)}>
      <path d={signature.path} fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Sign with a finger (or a mouse, or a pen). The drawing is kept as lines, not as a picture: small, sharp
 * at any size, and nothing but lines can come out of it. `onChange("")` means the pad is empty.
 */
export function SignaturePad({ value, onChange, label }: { value: string; onChange: (path: string) => void; label: string }) {
  const box = useRef<SVGSVGElement>(null);
  /** In the units of the box, not of the screen: the drawing outlives this pad and may go on at another size */
  const strokes = useRef<Stroke[]>([]);
  const drawing = useRef<number | null>(null);
  /** The stroke under the finger, as a path in the box's own units, for drawing while it moves */
  const [live, setLive] = useState("");

  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / (r.width || 1)) * SIG_W, y: ((e.clientY - r.top) / (r.height || 1)) * SIG_H };
  };
  const pathNow = () => strokesToPath(strokes.current, { w: SIG_W, h: SIG_H });

  function down(e: PointerEvent<SVGSVGElement>) {
    if (drawing.current !== null) return;
    // Goes on from what the pad shows: nothing after Clear, and the strokes so far when the pad was away and came back
    strokes.current = pathToStrokes(value);
    drawing.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    strokes.current.push([at(e)]);
    setLive(pathNow());
    e.preventDefault();
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (drawing.current !== e.pointerId) return;
    strokes.current[strokes.current.length - 1].push(at(e));
    setLive(pathNow());
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (drawing.current !== e.pointerId) return;
    drawing.current = null;
    setLive("");
    onChange(pathNow());
  }

  const shown = live || value;
  return (
    <div className="relative rounded-2xl border-[1.5px] border-dashed border-control bg-card overflow-hidden">
      <svg
        ref={box}
        viewBox={`0 0 ${SIG_W} ${SIG_H}`}
        role="img"
        aria-label={shown ? `${label}: signed` : `${label}: empty. Draw your signature here with your finger`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="block w-full h-auto touch-none select-none cursor-crosshair text-ink"
      >
        <line x1={30} y1={SIG_H - 44} x2={SIG_W - 30} y2={SIG_H - 44} stroke="var(--color-line)" strokeWidth={2} />
        {shown && <path d={shown} fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
      {!shown && <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center t-body font-semibold text-muted pointer-events-none">Sign here with your finger</p>}
    </div>
  );
}
