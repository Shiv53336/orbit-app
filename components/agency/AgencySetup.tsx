"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { openAgencySetup, patchAgency, saveAgency, tripsToRefresh, type Agency } from "@/lib/agency";
import { needsNoPicture, readLogo, type LogoPick } from "@/lib/agencySetup";
import { useMyTrips } from "@/lib/hooks";
import { callableProblem } from "@/lib/phone";
import { repo } from "@/lib/repo";
import { parseHash } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, PaperPage, Ticket, type TripPicture } from "../paper";
import { cn } from "../ui/cn";
import { confirmAction } from "../ui/Confirm";
import { reducedMotion } from "../ui/motion";
import { OVERLAY_ROOT_ID } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { AgencyHowSheet } from "./pay/HowSheet";
import { Details, Seen } from "./setup/Details";
import { CodeFix, DETAILS, Field, nameProblem, type DetailKey } from "./setup/fields";
import { LogoPicker } from "./setup/Logo";
import { logoToSave, textWidth } from "./setup/logoImage";
import { Opened } from "./setup/Opened";
import { ShopFront } from "./setup/ShopFront";
import "./setup.css";

const drawing = (name: string): TripPicture => ({ sources: [`/art/${name}.jpg`], photo: false, credit: null });
const HILLS = drawing("hills");
const CITY = drawing("city");

interface Draft {
  name: string;
  city: string;
  phone: string;
  pick: LogoPick;
}
const BLANK: Draft = { name: "", city: "", phone: "", pick: { kind: "initials", colour: 0 } };

/** About as much as fits on one line of the picture, in letter heights. A longer name is written smaller, on two. */
const ONE_LINE = 12;

const cloud = () => repo().kind === "firebase";
const many = (n: number) => `${n} trip${n === 1 ? "" : "s"}`;

/** The agency's name, number and logo on its trips that are coming up or under way; finished ones keep theirs. */
function refreshTrips(trips: Trip[], uid: string, agency: Agency): { count: number; undo: () => void } {
  const stale = tripsToRefresh(trips, uid, agency, new Date());
  const write = (trip: Trip, next: Trip["agency"]) => void repo().updateTrip(trip.id, { agency: next }, trip).catch(() => undefined);
  for (const s of stale) write(s.trip, s.agency);
  return { count: stale.length, undo: () => stale.forEach((s) => write({ ...s.trip, agency: s.agency }, s.trip.agency)) };
}

/**
 * The agency's own page: a small shop with its name over the door. The first time, the shop fills in while its
 * details are typed, and "Open my agency" rolls up the shutter. After that every detail is a row to change.
 */
export function AgencySetup({ user, agency }: { user: AppUser; agency: Agency | null }) {
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [trying, setTrying] = useState<LogoPick | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phoneSeen, setPhoneSeen] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLInputElement>(null);
  const trips = useMyTrips(user.id);
  const latest = useRef({ agency, trips });
  useLayoutEffect(() => {
    latest.current = { agency, trips };
  });

  // Leaving for a trip (the first one, or "As a traveller") closes this page, so Home is there on the way back
  const isAgency = !!agency;
  // Someone who signed in as an agency lands here on the app's first draw, before the layer for full pages is there
  const [ready, setReady] = useState(() => !!document.getElementById(OVERLAY_ROOT_ID));
  useLayoutEffect(() => setReady(true), []);
  useEffect(
    () => () => {
      if (isAgency && parseHash(window.location.hash).name !== "hub") openAgencySetup(user.id, false);
    },
    [isAgency, user.id],
  );
  // The next picture is ready before the shutter goes up
  useEffect(() => {
    if (!isAgency) new Image().src = CITY.sources[0];
  }, [isAgency]);
  // Just opened: back to the top, and a screen reader hears the new heading
  useEffect(() => {
    if (!opened) return;
    const dialog = page.current?.closest<HTMLElement>("[role=dialog]");
    dialog?.querySelector("[data-paper-scroll]")?.scrollTo({ top: 0 });
    dialog?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [opened]);

  async function leave() {
    const typed = !agency && (draft.name.trim() || draft.city.trim() || draft.phone.trim() || draft.pick !== BLANK.pick);
    if (typed && !(await confirmAction({ title: "Discard what you typed?", message: "Your agency has not been opened yet.", confirmLabel: "Discard", danger: true }))) return;
    openAgencySetup(user.id, false);
  }

  const phoneProblem = callableProblem(draft.phone);
  async function openShop(e: FormEvent) {
    e.preventDefault();
    if (busy || nameProblem(draft.name)) return;
    if (phoneProblem) {
      setPhoneSeen(true);
      phone.current?.focus({ preventScroll: true });
      phone.current?.scrollIntoView({ block: "center" });
      return;
    }
    setBusy(true);
    try {
      const name = draft.name.trim();
      const next: Agency = { name, city: draft.city.trim(), phone: draft.phone.trim(), logo: await logoToSave(draft.pick, name), createdAt: Date.now() };
      // Saved on this phone at once; the account's copy follows when it can (lib/agency.ts). Saving closes this
      // page, and here it stays open to show the shop
      void saveAgency(user.id, next, cloud());
      openAgencySetup(user.id, true);
      // Someone who was an agency before has trips from then
      refreshTrips(latest.current.trips ?? [], user.id, next);
      setOpened(true);
      window.setTimeout(() => toast(`${name} is open`), reducedMotion() ? 0 : 900);
    } catch {
      toastError("Couldn't open your agency. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Saves a change here and on the trips, with an Undo for both. What is set elsewhere (pay, reminder wording) is kept. */
  function save(patch: Partial<Agency>, say: (trips: number) => string) {
    const was = latest.current.agency;
    if (!was) return;
    const back = Object.fromEntries(Object.keys(patch).map((k) => [k, was[k as keyof Agency] ?? null])) as Partial<Agency>;
    const next = { ...was, ...patch };
    void patchAgency(user.id, patch, cloud());
    const { count, undo } = refreshTrips(latest.current.trips ?? [], user.id, next);
    toast(say(count), {
      label: "Undo",
      run: () => {
        void patchAgency(user.id, back, cloud());
        undo();
      },
    });
  }
  async function saveDetail(field: DetailKey, value: string) {
    const patch: Partial<Agency> = { [field]: value };
    // Initials drawn into a picture follow the new name
    const pick = readLogo(agency?.logo);
    if (field === "name" && pick.kind === "initials" && (agency?.logo || !needsNoPicture(pick, value))) patch.logo = await logoToSave(pick, value).catch(() => null);
    save(patch, (n) => (!value ? `${DETAILS[field].label} removed` : n ? `Saved, and changed on ${many(n)}` : "Saved"));
  }
  async function saveLogo(pick: LogoPick) {
    try {
      const logo = await logoToSave(pick, latest.current.agency?.name ?? "");
      save({ logo }, (n) => (n ? `Your logo is on ${many(n)} now` : "Logo saved"));
    } catch {
      toastError("Couldn't save that logo. Try again.");
    }
    setTrying(null);
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const pick = trying ?? readLogo(agency?.logo);
  const picture = agency && opened ? CITY : HILLS;

  if (!ready) return null;
  return (
    <PaperPage
      title={agency ? "Agency details" : "Set up your agency"}
      onClose={() => void leave()}
      // It takes Home's place, so it does not slide in over it. "isolate": sheets then lie over the ticket
      className="!animate-none isolate"
      picture={picture}
      pill={!agency ? "Takes 1 minute" : opened ? "You are open" : "Your agency"}
      heading={agency ? <span className={cn("su-name", textWidth(agency.name) > ONE_LINE && "su-name-long")}>{agency.name}</span> : "Set up your agency"}
      sub={!agency ? "Travellers see this on every trip you run" : <span className="su-under">{[agency.city, agency.phone].filter(Boolean).join(", ") || "No city or number yet"}</span>}
      dock={
        agency ? undefined : (
          <PaperButton type="submit" form="su-form" tone="navy" className="su-go" disabled={!!nameProblem(draft.name)} loading={busy}>
            Open my agency
          </PaperButton>
        )
      }
    >
      <div ref={page}>
        {!agency ? (
          <>
            <Ticket label="Your shop so far">
              <ShopFront name={draft.name} pick={draft.pick} open={false} />
            </Ticket>
            <form id="su-form" onSubmit={(e) => void openShop(e)} noValidate>
              <div className="su-fields">
                {(Object.keys(DETAILS) as DetailKey[]).map((k) => (
                  <div key={k}>
                    <label htmlFor={`su-${k}`}>
                      {DETAILS[k].label} {k !== "name" && <small>optional</small>}
                    </label>
                    <Field
                      ref={k === "phone" ? phone : undefined}
                      id={`su-${k}`}
                      {...DETAILS[k].input}
                      required={k === "name"}
                      value={draft[k]}
                      onChange={(e) => set({ [k]: e.target.value })}
                      onBlur={k === "phone" ? () => setPhoneSeen(!!draft.phone.trim()) : undefined}
                      hint={k === "phone" ? DETAILS.phone.hint : undefined}
                      problem={k === "phone" && phoneSeen ? phoneProblem : null}
                      after={k === "phone" && phoneSeen && phoneProblem && <CodeFix phone={draft.phone} onFix={(p) => set({ phone: p })} />}
                    />
                  </div>
                ))}
              </div>
              <div className="su-head">
                <h2>Your logo</h2>
              </div>
              <div className="pp-card su-logos">
                <LogoPicker pick={draft.pick} name={draft.name} onPick={(p) => set({ pick: p })} />
              </div>
            </form>
            <Seen trip={null} name={draft.name} pick={draft.pick} />
          </>
        ) : opened ? (
          <Opened user={user} agency={agency} trips={trips} pick={pick} onHow={() => setHowOpen(true)} />
        ) : (
          <Details user={user} agency={agency} trips={trips} pick={pick} onPick={setTrying} onSaveLogo={(p) => void saveLogo(p)} onSave={(f, v) => void saveDetail(f, v)} onHow={() => setHowOpen(true)} />
        )}
      </div>
      {howOpen && agency && <AgencyHowSheet uid={user.id} agency={agency} onClose={() => setHowOpen(false)} />}
    </PaperPage>
  );
}
