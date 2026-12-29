"use client";

/**
 * Asking the people who are missing something, one chat each: a photo ID, or to join the trip. The message opens
 * in their own WhatsApp chat when their number says where it is from, else in the share sheet, or is copied.
 * Orbit cannot see whether a chat's message was sent, so a row says "Sent" only when the share sheet reported it
 * or the person says so.
 */
import { useEffect, useMemo, useState } from "react";
import { signOff } from "@/lib/agency";
import { twinNotes } from "@/lib/groups/twins";
import { useNow } from "@/lib/hooks";
import { findsPerson } from "@/lib/names";
import { LONG_LIST, recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { inviteSent, inviteShare } from "../../trip/actions";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { SearchBox } from "../People";
import { paperOf } from "@/lib/paperAsked";
import { firstName } from "../kit";
import { deliver, outgoing, shareOut, useDevice, useDialCountries, useShares } from "../share";
import { Face, SheetTitle, SoftButton, people, type SentLog } from "./parts";

type Invite = Awaited<ReturnType<typeof inviteShare>>;

/** The trip's invite, ready before a button is pressed: a chat opened only after a wait is blocked by some browsers. */
export function useInvite(): Invite | null {
  const { trip } = useTripData();
  const [invite, setInvite] = useState<Invite | null>(null);
  useEffect(() => {
    let on = true;
    void inviteShare(trip).then((i) => on && setInvite(i));
    return () => {
      on = false;
    };
    // The same invite however often the trip changes while this is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, trip.code]);
  return invite;
}

/** Asks one person for their photo ID; someone who has not joined gets the invite with it. */
export function useAskId(log: SentLog) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  const invite = useInvite();
  return async (m: Member) => {
    const text = `Hi ${firstName(m.name)}, please send us ${paperOf(trip).please} for ${trip.name}. Thank you!${!m.userId && invite ? `\n\n${invite.text}` : ""}${signOff(trip)}`;
    const r = await deliver(outgoing(recordOf(trip, m.id).phone, text, countries, device), { title: paperOf(trip).One, text });
    if (r === "failed") return toastError("Couldn't open the message. Try again.");
    log.mark(m.id, r);
    if (r === "copied") toast("Message copied: paste it in your chat");
  };
}

/** What the button says once it has been tapped. A tap opens the message again. */
const HOW = { sent: "Sent", opened: "Opened", copied: "Copied" } as const;

export function AskSheet({ what, list, log, onClose }: { what: "id" | "invite"; list: Member[]; log: SentLog; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const now = useNow(60_000);
  const invite = useInvite();
  const askId = useAskId(log);
  const paper = paperOf(trip);
  const [query, setQuery] = useState("");
  // Whoever is asked stays on the list while it is open, also when their ID comes in meanwhile
  const [ids] = useState(() => list.map((m) => m.id));
  const all = useMemo(() => ids.flatMap((id) => trip.members.find((m) => m.id === id) ?? []), [ids, trip.members]);
  const twins = useMemo(() => twinNotes(trip), [trip]);
  const long = all.length > LONG_LIST;
  const shown = long ? all.filter((m) => findsPerson(query, m.name, recordOf(trip, m.id).phone)) : all;

  async function sendInvite(m: Member) {
    const i = invite ?? (await inviteShare(trip));
    const r = await deliver(outgoing(recordOf(trip, m.id).phone, i.text, countries, device), i);
    if (r !== "closed") inviteSent(r === "opened" || r === "sent" ? "shared" : r, i.code);
    log.mark(m.id, r);
  }

  /** One message for the trip's own chat group: no names in it, so nobody is pointed out in front of the others */
  async function group() {
    if (what === "invite") {
      const i = invite ?? (await inviteShare(trip));
      inviteSent(await shareOut(device, i), i.code);
      return;
    }
    const text = `Hello everyone, if you have not sent us your ${paper.one} for ${trip.name} yet, please send it to us, not to the group. Thank you!${signOff(trip)}`;
    if ((await shareOut(device, { title: paperOf(trip).One, text })) === "copied") toast("Message copied: paste it in your group");
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{what === "id" ? `Ask ${people(all.length)}` : `Invite ${people(all.length)} again`}</SheetTitle>}
      headerExtra={long ? <SearchBox value={query} onChange={setQuery} label={`Search ${all.length} people`} placeholder="Find a traveller" /> : undefined}
      footer={
        <div className="pp-acts">
          <PaperButton tone="navy" onClick={onClose}>
            Done
          </PaperButton>
          {all.length > 1 && (
            <PaperButton icon={shares ? "users" : "copy"} onClick={() => void group()}>
              {shares ? "Ask the group" : "Copy for all"}
            </PaperButton>
          )}
        </div>
      }
    >
      <p className="tv-p">{what === "id" ? "They send it to your chat. When it comes in, tap Received beside their name." : "They won't see your updates or their tickets until they join."}</p>
      <div className="pp-card tv-in">
        {shown.map((m) => {
          const phone = recordOf(trip, m.id).phone;
          const how = log.of(m.id)?.how;
          const word = how ? HOW[how] : outgoing(phone, "", countries, device).way === "copy" ? "Copy" : "Send";
          const hasId = what === "id" && recordOf(trip, m.id).idReceived;
          const unsure = !!how && how !== "sent" && !hasId;
          return (
            <div key={m.id} className="tv-row">
              <Face name={m.name} />
              <span className="flex-1 min-w-0">
                <b className="tv-name">{m.name}</b>
                <span className="tv-sub">{[hasId ? `${paper.One} is in` : what === "invite" && m.userId ? "Joined" : (log.words(m.id, now) ?? (what === "invite" ? "Not joined yet" : m.userId ? `${paper.One} missing` : "Also gets the invite")), twins.get(m.id) ?? (phone ? "" : "no number")].filter(Boolean).join(", ")}</span>
                {unsure && (
                  <button type="button" className="tv-lnk tv-said" onClick={() => log.mark(m.id, "sent")} aria-label={`I sent it to ${m.name}`}>
                    I sent it
                  </button>
                )}
              </span>
              <SoftButton solid={!how} ok={how === "sent"} aria-label={`${word}, ${m.name}`} onClick={() => void (what === "id" ? askId(m) : sendInvite(m))}>
                {word}
              </SoftButton>
            </div>
          );
        })}
        {!shown.length && <p className="tv-p p-4">Nobody here by that name.</p>}
      </div>
    </Sheet>
  );
}
