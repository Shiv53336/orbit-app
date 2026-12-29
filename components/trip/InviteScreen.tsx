"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { guestsJoined } from "@/lib/crew";
import { tripSpan } from "@/lib/dates";
import { greetName } from "@/lib/names";
import { qrPath } from "@/lib/qr";
import { inviteLink } from "@/lib/router";
import { canShareText, shareLabel } from "@/lib/share";
import type { Member, Trip } from "@/lib/types";
import { PaperButton, PaperPage, Ticket } from "../paper";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";
import { sharedCode, shareInvite, useCopyCode } from "./actions";
import { Face, InfoRow, InviteCode, SheetTitle, useOverPage } from "./info/rows";
import { ViewLink } from "./info/ViewLink";
import { useShareLink } from "./ShareLinkCard";

const ASK = "Ask your group to scan";

/**
 * "Ask your group to scan": the trip's invite link as a QR code on a ticket, which builds itself from a cloud
 * of dots with the Orbit O in the middle. While it's open, anyone who joins pops into the centre of the code
 * ("Asha joined") and drops into the row of faces below. The people who run the trip also get the view-only
 * link here ("See the plan, no sign-in").
 */
export function InviteScreen({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  // The view-only link, for the people who run the trip: its own sheet over this screen
  const plan = useShareLink(trip);
  const uid = plan.uid;
  const [planOpen, setPlanOpen] = useState(false);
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
  // On an agency trip the agency itself isn't one of them.
  const joined = trip.members.filter((m) => m.userId && m.userId !== trip.agency?.ownerId);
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

  const stage = useRef<HTMLDivElement>(null);
  const qrBox = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const [arriving, setArriving] = useState<Member | null>(null);
  const [heading, setHeading] = useState(ASK);
  // The next friend who looks at this phone reads what to do again
  useEffect(() => {
    if (heading === ASK || arriving || queue.length) return;
    const back = setTimeout(() => setHeading(ASK), 4000);
    return () => clearTimeout(back);
  }, [heading, arriving, queue]);
  useOverPage(stage, false);
  useEffect(() => {
    if (arriving || !queue.length) return;
    const [m, ...rest] = queue;
    setQueue(rest);
    setHeading(`${greetName(m.name)} joined`);
    setArriving(m);
  }, [queue, arriving]);
  // Their face rests in the code for a moment, then drops into the row. With reduced motion it is in the row at once.
  useEffect(() => {
    if (!arriving) return;
    const land = () => {
      setShown((s) => (s.some((x) => x.id === arriving.id) ? s : [...s, arriving]));
      setArriving(null);
    };
    const base = stage.current?.getBoundingClientRect();
    const from = qrBox.current?.getBoundingClientRect();
    const to = row.current?.getBoundingClientRect();
    if (reducedMotion() || !base || !from || !to || !face.current?.animate) return land();
    const a = `translate(${from.left - base.left + from.width / 2 - 28}px, ${from.top - base.top + from.height / 2 - 28}px)`;
    const b = `translate(${to.right - base.left - 34}px, ${to.bottom - base.top - 48}px) scale(.71)`;
    const run = face.current.animate(
      [
        { transform: `${a} scale(.4)`, opacity: 0 },
        { transform: `${a} scale(1.08)`, opacity: 1, offset: 0.14 },
        { transform: a, opacity: 1, offset: 0.2 },
        { transform: a, opacity: 1, offset: 0.62, easing: "cubic-bezier(.5,0,.2,1)" },
        { transform: b, opacity: 1 },
      ],
      { duration: 1850, fill: "forwards" },
    );
    run.onfinish = land;
    return () => {
      run.onfinish = null;
      run.cancel();
    };
  }, [arriving]);

  // An agency's clients are counted as everywhere else, the leaders not among them; friends are simply "in"
  const clients = trip.agency ? guestsJoined(trip) : null;
  const count = clients ? `${clients.joined} of ${clients.total} ${clients.total === 1 ? "traveller" : "travellers"} joined` : shown.length <= 1 ? "Just you so far" : `${shown.length} in the trip`;
  const shares = canShareText();
  const [copying, copy] = useCopyCode(trip);
  // Someone who scans is not in yet: they, and the one holding this phone, should know why
  const owner = trip.members.find((m) => m.userId === trip.ownerId);
  const asks = (trip.joinPolicy ?? "open") !== "approval" ? "" : trip.ownerId === uid ? "You say yes before they are in." : `${trip.agency?.name || (owner ? greetName(owner.name) : "The organiser")} says yes before they are in.`;
  // A big group's faces would fill the page: the first ones, and how many more
  const faces = shown.length > 9 ? shown.slice(-8) : shown;

  return (
    <>
      <PaperPage
        title={trip.name}
        onClose={onClose}
        backLabel="Close the invite"
        trip={trip}
        pill={`${trip.name}, ${tripSpan(trip)}`}
        heading={
          <span key={heading} aria-live="polite" className="block animate-fade-up motion-reduce:animate-none">
            {heading}
          </span>
        }
        sub="Their phone camera opens the trip in Orbit"
        className="in-invite"
      >
        <div ref={stage} className="relative">
          <Ticket
            label="Invite to the trip"
            stub={
              <div className="pp-acts">
                {/* A laptop browser with no share sheet can only copy the invite: the button says so */}
                <PaperButton tone="gold" icon={shares ? "share" : "copy"} onClick={() => void shareInvite(trip, { planLinkId: plan.state?.id })}>
                  {shareLabel("Share invite", "Copy invite", shares)}
                </PaperButton>
                <PaperButton icon="copy" loading={copying} onClick={copy}>
                  Copy code
                </PaperButton>
              </div>
            }
          >
            <div ref={qrBox} className="in-qr" role="img" aria-label={`QR code for ${inviteLink(code)}`}>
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
              <span className={cn("in-qr-o", built && !arriving && "in-qr-on")} aria-hidden>
                <svg viewBox="0 0 40 40">
                  <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#E9C46A" strokeWidth="3.84" strokeLinecap="round" />
                  <circle cx="20" cy="20" r="10.17" fill="#E9C46A" />
                  <circle cx="29.04" cy="4.34" r="3.39" fill="#1F3A68" />
                </svg>
              </span>
            </div>
            <InviteCode code={code} />
            <p className="pp-note">They scan this, or type the code in Orbit.{asks ? ` ${asks}` : ""}</p>
          </Ticket>

          <div className="in-in">
            <div ref={row} className="in-faces" role="img" aria-label={`In the trip: ${shown.map((m) => m.name).join(", ")}`}>
              {faces.length < shown.length && <Face member={{ name: `+${shown.length - faces.length}`, color: "indigo" }} text={`+${shown.length - faces.length}`} className="in-more" />}
              {faces.map((m) => (
                <Face key={m.id} member={m} className="in-face-in" />
              ))}
            </div>
            <p>{count}</p>
          </div>
          {arriving && (
            <div ref={face} className="in-av in-arrive" aria-hidden>
              <Face member={arriving} className="absolute inset-0 !w-full !h-full" />
            </div>
          )}
        </div>
        {plan.allowed && (
          <div className="in-box pp-card mt-4">
            <InfoRow icon="link" title="See the plan, no sign-in" sub={plan.state ? "The view-only link is on" : plan.state === null ? "Share a view-only link" : "A link that only shows the plan"} onClick={() => setPlanOpen(true)} />
          </div>
        )}
      </PaperPage>
      <Sheet open={planOpen} onClose={() => setPlanOpen(false)} title={<SheetTitle>See the plan, no sign-in</SheetTitle>}>
        <p className="in-p">The invite lets people join the trip. This link only shows them the plan.</p>
        <div className="pp-card in-sheet-box">
          <ViewLink trip={trip} />
        </div>
      </Sheet>
    </>
  );
}
