"use client";

import { useEffect, useId, useRef, useState } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtSpan, toISODate } from "@/lib/dates";
import { hasLow, leadersOf, LOW, mayWeText, publicName, replyText, reviewText, type Answer } from "@/lib/feedback";
import { greetName } from "@/lib/names";
import { recordOf } from "@/lib/people";
import type { Trip } from "@/lib/types";
import { Img, PaperButton, Facts, RoundButton, type TripPicture } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon, type IconName } from "../../ui/Icon";
import { Overlay, Sheet, useEscape } from "../../ui/Sheet";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { toast, toastError } from "../../ui/Toast";
import { outgoing, send, useDevice, useDialCountries, useShares } from "../share";
import { StarRow } from "./stars";

/** What someone wrote, as a card from the trip: a stamp with its picture, their first name and their stars. */
export function Postcard({ answer, picture, onOpen }: { answer: Answer; picture: TripPicture; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="fb-card">
      <span className="fb-stamp" aria-hidden>
        <Img sources={picture.sources} />
      </span>
      <p className="pp-hand">{answer.f.text.trim()}</p>
      <span className="fb-who">
        <b>{answer.who}</b>
        <StarRow value={answer.f.overall} size={16} />
      </span>
    </button>
  );
}

/** "Sent today", "Sent yesterday", "Sent 24 December" */
function sentWhen(at: number, now: number): string {
  const day = toISODate(new Date(at));
  if (day === toISODate(new Date(now))) return "Sent today";
  if (day === toISODate(new Date(now - 86_400_000))) return "Sent yesterday";
  return `Sent ${fmtSpan(day, day)}`;
}

/** A message to one traveller, their way: their WhatsApp chat, the share sheet, or a copy to paste. */
function useWriteTo(trip: Trip) {
  const device = useDevice();
  const countries = useDialCountries(trip);
  const outFor = (a: Answer, text: string) => outgoing(recordOf(trip, a.member.id).phone, text, countries, device);
  return {
    wayFor: (a: Answer) => outFor(a, "").way,
    /** True when it went out, or is ready to paste */
    write: async (a: Answer, text: string): Promise<boolean> => {
      const r = await send(outFor(a, text), { title: `${trip.name}: your feedback`, text });
      if (r === "copied") toast(`Message copied: paste it in your chat with ${a.who}`);
      if (r === "failed") toastError("Couldn't copy the message");
      return r !== "failed" && r !== "closed";
    },
  };
}

/**
 * One traveller's answer held up over a dark page: their words, every score, and what to do about it. An unhappy
 * traveller gets a reply; words worth showing can be shared, with a first name only and after asking them.
 * `list`: the answers Before and Next go through. `replied`: who was written back to; `onReplied`: one more was.
 */
export function PostcardView({ start, list, picture, replied, onReplied, onClose }: { start: string; list: Answer[]; picture: TripPicture; replied: (a: Answer) => boolean; onReplied: (a: Answer) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const [id, setId] = useState(start);
  const [sharing, setSharing] = useState(false);
  const shares = useShares();
  const { wayFor, write } = useWriteTo(trip);
  useOverlayStatusIcons("light");
  useEscape(true, onClose);
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const hold = useRef<HTMLDivElement>(null);
  // Behaves like a dialog: the page under it (a sibling in the overlay layer) can't be reached, and focus goes back to it
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const marked: Element[] = [];
    for (let el = box.current?.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      marked.push(el);
    }
    head.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);

  const at = Math.max(0, list.findIndex((a) => a.member.id === id));
  const a = list[at];
  // The answer was taken away while it was open (the traveller left the trip)
  useEffect(() => {
    if (!a) onClose();
  }, [a, onClose]);
  if (!a) return null;
  const { f } = a;
  const words = f.text.trim();
  const showable = !!words && !hasLow(f);
  const way = wayFor(a);
  const step = (by: number) => {
    setId(list[(at + by + list.length) % list.length].member.id);
    if (hold.current) hold.current.scrollTop = 0;
  };
  const reply = async () => {
    if (await write(a, replyText(trip, a))) onReplied(a);
  };
  const done = replied(a);
  // One tour leader goes by name, as on the page behind
  const leaders = leadersOf(trip);
  const chat: { icon: IconName; label: string } = way === "whatsapp" ? { icon: "chat", label: "WhatsApp" } : way === "share" ? { icon: "chat", label: "Message" } : { icon: "copy", label: "Copy a reply" };

  return (
    <Overlay>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fb-view animate-fade-up motion-reduce:animate-none"
        onKeyDown={(e) => {
          if (sharing || list.length < 2) return;
          if (e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowRight") step(1);
        }}
      >
        <header>
          <h2 ref={head} id={titleId} tabIndex={-1}>
            {sentWhen(f.at, Date.now())}
          </h2>
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </header>
        <div ref={hold} className="fb-hold">
          <div className="fb-held">
            <div className="fb-held-top">
              <div className="fb-pic">
                <Img sources={picture.sources} eager />
                <span className="fb-place">{trip.name}</span>
              </div>
              <div className="fb-say" aria-live="polite">
                <p className="pp-hand">{words || "No words, only stars."}</p>
                <div className="fb-who">
                  <b>{a.who}</b>
                  <StarRow value={f.overall} size={22} />
                </div>
              </div>
            </div>
            <div className="fb-held-foot">
              <Facts items={([["Stay", f.stay], ["Food", f.food], [leaders.length === 1 ? greetName(leaders[0].name) : "Tour leader", f.leader]] as [string, number][]).map(([label, n]) => ({ label, value: n ? `${n} of 5` : "No rating" }))} />
              {showable ? (
                <PaperButton tone="gold" icon={shares ? "share" : "copy"} onClick={() => setSharing(true)}>
                  {shares ? "Share this review" : "Copy this review"}
                </PaperButton>
              ) : (
                <PaperButton tone={f.overall <= LOW && !done ? "gold" : "line"} icon={done ? "check" : "chat"} onClick={() => void reply()}>
                  {done ? "You replied to" : "Reply to"} {a.who}
                </PaperButton>
              )}
            </div>
          </div>
        </div>
        <div className="fb-under">
          <p>{showable ? `Only you and your tour leaders see this. Ask ${a.who} before you share it.` : "Private. Only you and your tour leaders see it."}</p>
          <div>
            {list.length > 1 && (
              <button type="button" onClick={() => step(-1)}>
                <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={1.9} />
                Before
              </button>
            )}
            <button type="button" onClick={() => void reply()} aria-label={`${chat.label === "Copy a reply" ? "Copy a reply for" : `${chat.label} to`} ${a.who}`}>
              <Icon name={chat.icon} className="w-5 h-5" strokeWidth={1.9} />
              {chat.label}
            </button>
            {list.length > 1 && (
              <button type="button" onClick={() => step(1)}>
                <Icon name="chevronRight" className="w-5 h-5" strokeWidth={1.9} />
                Next
              </button>
            )}
          </div>
        </div>
      </div>
      {sharing && <ShareSheet answer={a} shares={shares} onAsk={() => void write(a, mayWeText(trip, a))} onClose={() => setSharing(false)} />}
    </Overlay>
  );
}

/**
 * Before someone's words leave the app. The form promised them that only the agency reads their answer, and Orbit
 * keeps no yes or no from them, so whoever shares says that they asked. Their first name goes with it, nothing else.
 */
function ShareSheet({ answer, shares, onAsk, onClose }: { answer: Answer; shares: boolean; onAsk: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const text = reviewText(trip, answer);
  const name = publicName(answer.member.name);
  return (
    <Sheet
      open
      onClose={onClose}
      title={<span className="[overflow-wrap:anywhere]">Did {answer.who} say yes?</span>}
      footer={
        <div className="pp-acts">
          <PaperButton tone="line" onClick={onAsk}>
            Ask first
          </PaperButton>
          <PaperButton
            tone="navy"
            icon={shares ? "share" : "copy"}
            onClick={async () => {
              const r = await shareOrCopy({ title: `${trip.name}: a review`, text });
              if (r === "copied") toast("Review copied: paste it where you like");
              if (r === "failed") return toastError("Couldn't copy the review");
              onClose();
            }}
          >
            {shares ? "Yes, share it" : "Yes, copy it"}
          </PaperButton>
        </div>
      }
    >
      <p className="fb-tell !mt-0">
        Orbit told {answer.who} that only you and your tour leaders read this. Share it only if they agreed. {name === "A traveller" ? "It goes out with no name." : `It goes out with “${name}”, never the full name.`}
      </p>
      <p className="pp-card p-4 t-body text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    </Sheet>
  );
}
