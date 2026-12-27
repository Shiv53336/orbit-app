"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { qrPath } from "@/lib/qr";
import { fmtTripRange } from "@/lib/dates";
import { inviteLink } from "@/lib/router";
import { canShareText, shareLabel } from "@/lib/share";
import type { Member, Trip } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { Overlay, Sheet, useEscape } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { copyInvite, sharedCode, shareInvite } from "./actions";
import { ShareLinkCard, useShareLink } from "./ShareLinkCard";

/**
 * "Ask your group to scan": the trip's invite link as a QR code that builds
 * itself from a cloud of dots, with the Orbit O in the middle. While it's open,
 * anyone who joins pops into the centre of the code ("Asha joined") and drops
 * into the row of faces below. Share link and the code sit at the bottom; under them, the people
 * who run the trip get the view-only link ("See the plan, no sign-in").
 */
export function InviteScreen({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  // The view-only link, for the people who run the trip: its own sheet over this screen
  const plan = useShareLink(trip);
  const [planOpen, setPlanOpen] = useState(false);
  useEscape(true, onClose);
  useEffect(() => track("invite_opened"), []);
  const [code, setCode] = useState(trip.code);
  useEffect(() => {
    let alive = true;
    sharedCode(trip).then((c) => alive && setCode(c));
    return () => {
      alive = false;
    };
  }, [trip]);

  const qr = useMemo(() => qrPath(inviteLink(code), "H"), [code]);
  const n = qr.size;
  // The dark modules, minus a square in the middle for the O (error correction H covers it)
  const cells = useMemo(() => {
    const hole = Math.max(4, Math.round(n * 0.15));
    const mid = (n - 1) / 2;
    const out: { r: number; c: number; dx: number; dy: number; delay: number }[] = [];
    let seed = n * 7919;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const m of qr.d.matchAll(/M(\d+) (\d+)/g)) {
      const c = +m[1];
      const r = +m[2];
      if (Math.abs(r - mid) <= hole && Math.abs(c - mid) <= hole) continue;
      out.push({ r, c, dx: (rnd() - 0.5) * 60 - (c - n / 2) * 0.4, dy: 30 + rnd() * 40, delay: rnd() * 0.18 });
    }
    return out;
  }, [qr, n]);
  const [built, setBuilt] = useState(false);
  useEffect(() => {
    setBuilt(false);
    let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => setBuilt(true))));
    return () => cancelAnimationFrame(raf);
  }, [cells]);

  // Who's in. Anyone new since the screen opened gets the "joined" moment.
  const joined = trip.members.filter((m) => m.userId);
  const seen = useRef(new Set(joined.map((m) => m.id)));
  const [queue, setQueue] = useState<Member[]>([]);
  const [shown, setShown] = useState<Member[]>(joined);
  useEffect(() => {
    const fresh = joined.filter((m) => !seen.current.has(m.id));
    if (!fresh.length) return;
    fresh.forEach((m) => seen.current.add(m.id));
    setQueue((q) => [...q, ...fresh]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined.map((m) => m.id).join()]);

  const screen = useRef<HTMLDivElement>(null);
  const qrBox = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const [arriving, setArriving] = useState<{ m: Member; x: number; y: number; small: boolean } | null>(null);
  const [heading, setHeading] = useState("Ask your group to scan");
  useEffect(() => {
    if (arriving || !queue.length) return;
    const [m, ...rest] = queue;
    const base = screen.current?.getBoundingClientRect();
    const box = qrBox.current?.getBoundingClientRect();
    if (!base || !box) return;
    setQueue(rest);
    setHeading(`${m.name.split(/\s+/)[0]} joined`);
    setArriving({ m, x: box.left - base.left + box.width / 2 - 28, y: box.top - base.top + box.height / 2 - 28, small: false });
  }, [queue, arriving]);
  // Their face rests in the code for a moment, then drops into the row
  const arrivingId = arriving?.m.id;
  useEffect(() => {
    if (!arrivingId) return;
    const t1 = setTimeout(() => {
      const base = screen.current?.getBoundingClientRect();
      const row = stack.current?.getBoundingClientRect();
      if (base && row) setArriving((a) => a && { ...a, x: row.right - base.left - 6, y: row.top - base.top, small: true });
    }, 1100);
    const t2 = setTimeout(() => {
      setArriving((a) => {
        if (a) setShown((s) => (s.some((x) => x.id === a.m.id) ? s : [...s, a.m]));
        return null;
      });
    }, 1850);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [arrivingId]);

  const count = shown.length;
  const shares = canShareText();

  return (
    <Overlay>
      <div ref={screen} role="dialog" aria-modal="true" aria-labelledby="iv-head" className="iv-screen">
        <button type="button" onClick={onClose} aria-label="Close" className="iv-close">
          <Icon name="x" className="w-[18px] h-[18px]" strokeWidth={2.4} />
        </button>
        <div className="iv-chip">
          <i aria-hidden />
          <span className="truncate">
            {trip.name} · {fmtTripRange(trip)}
          </span>
        </div>
        <div className="iv-head">
          <h2 id="iv-head" key={heading} aria-live="polite">
            {heading}
          </h2>
          <p>Their phone camera opens the trip in Orbit</p>
        </div>

        <div ref={qrBox} className="iv-qr" role="img" aria-label={`QR code for ${inviteLink(code)}`}>
          <svg viewBox={`0 0 ${n} ${n}`} aria-hidden>
            {cells.map((q) => (
              <rect
                key={`${q.r}-${q.c}`}
                x={q.c}
                y={q.r}
                width={1.04}
                height={1.04}
                style={built ? { transitionDelay: `${q.delay}s` } : { transform: `translate(${q.dx}px, ${q.dy}px) scale(.6)`, opacity: 0, transition: "none" }}
              />
            ))}
          </svg>
          <span className={cn("iv-badge", built && !arriving && "iv-on")} aria-hidden>
            <svg viewBox="0 0 40 40">
              <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#E9C46A" strokeWidth="3.84" strokeLinecap="round" />
              <circle cx="20" cy="20" r="10.17" fill="#E9C46A" />
              <circle cx="29.04" cy="4.34" r="3.39" fill="#1F3A68" />
            </svg>
          </span>
        </div>

        <div ref={stack} className="iv-stack" aria-label={shown.map((m) => m.name).join(", ")}>
          {shown.map((m) => (
            <Avatar key={m.id} member={m} className="w-10 h-10 t-label iv-face-in" />
          ))}
        </div>
        <p className="iv-count">{count <= 1 ? "Just you so far" : `${count} in the trip`}</p>

        {arriving && (
          <span className={cn("iv-arrive", arriving.small && "iv-small")} style={{ left: arriving.x, top: arriving.y }} aria-hidden>
            <Avatar member={arriving.m} className="w-full h-full text-[inherit]" />
          </span>
        )}

        <div className="iv-foot">
          {/* A laptop browser with no share sheet can only copy the invite: say so */}
          <p>{shares ? "Or send the link on WhatsApp" : "Or copy the invite and send it yourself"}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void shareInvite(trip, { planLinkId: plan.state?.id })} className="iv-btn iv-primary flex-1">
              <Icon name={shares ? "share" : "copy"} className="w-[18px] h-[18px]" strokeWidth={2.2} />
              {shareLabel("Share invite link", "Copy the invite", shares)}
            </button>
            <button type="button" onClick={() => void copyInvite(trip)} aria-label={`Copy invite code ${code}`} className="iv-btn iv-code">
              {code}
              <Icon name="copy" className="w-3.5 h-3.5" strokeWidth={2.3} />
            </button>
          </div>
          {plan.allowed && (
            <button type="button" onClick={() => setPlanOpen(true)} className="iv-btn iv-plan">
              <Icon name="link" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span className="min-w-0 flex-1 text-left">
                See the plan, no sign-in
                <small>{plan.state ? "View-only link is on" : "Share a view-only link"}</small>
              </span>
              <Icon name="chevronRight" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title="See the plan, no sign-in">
        <div className="space-y-3">
          <p className="t-label text-muted">The invite lets people join the trip. This link only shows them the plan.</p>
          <ShareLinkCard trip={trip} id="invite-share" />
        </div>
      </Sheet>
    </Overlay>
  );
}
