"use client";

/**
 * Asking the people who are missing something, one chat each: a photo ID, or to join the trip. The message opens
 * in their own WhatsApp chat when their number says where it is from, else in the share sheet, or is copied.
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
import { firstName } from "../kit";
import { outgoing, send, shareOut, useDevice, useDialCountries, useShares } from "../share";
import { Face, SheetTitle, SoftButton, dayWord, people, type useSentLog } from "./parts";

type Log = ReturnType<typeof useSentLog>;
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
export function useAskId(log: Log) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  const invite = useInvite();
  return async (m: Member) => {
    const text = `Hi ${firstName(m.name)}, please send us a photo of your photo ID for ${trip.name}. Thank you!${!m.userId && invite ? `\n\n${invite.text}` : ""}${signOff(trip)}`;
    const r = await send(outgoing(recordOf(trip, m.id).phone, text, countries, device), { title: "Photo ID", text });
    if (r === "failed") return toastError("Couldn't open the message. Try again.");
    log.mark(m.id);
    if (r === "copied") toast("Message copied: paste it in your chat");
  };
}

export function AskSheet({ what, list, log, onClose }: { what: "id" | "invite"; list: Member[]; log: Log; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const now = useNow(60_000);
  const invite = useInvite();
  const askId = useAskId(log);
  const [query, setQuery] = useState("");
  // Whoever is asked stays on the list while it is open, also when their ID comes in meanwhile
  const [ids] = useState(() => list.map((m) => m.id));
  const all = useMemo(() => ids.flatMap((id) => trip.members.find((m) => m.id === id) ?? []), [ids, trip.members]);
  const twins = useMemo(() => twinNotes(trip), [trip]);
  const long = all.length > LONG_LIST;
  const shown = long ? all.filter((m) => findsPerson(query, m.name, recordOf(trip, m.id).phone)) : all;

  async function sendInvite(m: Member) {
    const i = invite ?? (await inviteShare(trip));
    const r = await send(outgoing(recordOf(trip, m.id).phone, i.text, countries, device), i);
    inviteSent(r === "opened" ? "shared" : r, i.code);
    if (r !== "failed") log.mark(m.id);
  }

  /** One message for the trip's own chat group: no names in it, so nobody is pointed out in front of the others */
  async function group() {
    if (what === "invite") {
      const i = invite ?? (await inviteShare(trip));
      inviteSent(await shareOut(device, i), i.code);
      return;
    }
    const text = `Hello everyone, if you have not sent us your photo ID for ${trip.name} yet, please send a photo of it to us, not to the group. Thank you!${signOff(trip)}`;
    if ((await shareOut(device, { title: "Photo ID", text })) === "copied") toast("Message copied: paste it in your group");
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
      <p className="tv-p">{what === "id" ? "They send a photo to your chat. When it comes in, tap Received here." : "They won't see your updates or their tickets until they join."}</p>
      <div className="pp-card tv-in">
        {shown.map((m) => {
          const phone = recordOf(trip, m.id).phone;
          const at = log.at(m.id);
          const copies = outgoing(phone, "", countries, device).way === "copy";
          const word = at ? (copies ? "Copied" : "Sent") : copies ? "Copy" : "Send";
          return (
            <div key={m.id} className="tv-row">
              <Face name={m.name} />
              <span className="flex-1 min-w-0">
                <b className="tv-name">{m.name}</b>
                <span className="tv-sub">{[at ? `Asked ${dayWord(at, now)}` : what === "invite" ? "Not joined yet" : m.userId ? "Photo ID missing" : "Also gets the invite", twins.get(m.id) ?? (phone ? "" : "no number")].filter(Boolean).join(", ")}</span>
              </span>
              <SoftButton solid ok={!!at} aria-label={`${word}, ${m.name}`} onClick={() => void (what === "id" ? askId(m) : sendInvite(m))}>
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
