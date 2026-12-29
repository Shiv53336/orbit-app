"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { agencyNow, openAgencySetup, saveAgency, type Agency } from "@/lib/agency";
import { changeDetails, sayDetails, showOnTrips } from "@/lib/agencyDetails";
import { needsNoPicture, readLogo, type LogoPick } from "@/lib/agencySetup";
import { useMyTrips } from "@/lib/hooks";
import { callableProblem } from "@/lib/phone";
import { repo } from "@/lib/repo";
import { parseHash } from "@/lib/router";
import type { AppUser } from "@/lib/types";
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
import { NotSaved } from "./setup/NotSaved";
import { logoToSave, textWidth } from "./setup/logoImage";
import { Opened } from "./setup/Opened";
import { ShopFront } from "./setup/ShopFront";
import "./setup.css";

const drawing = (name: string): TripPicture => ({ sources: [`/art/${name}.jpg`], photo: false });
const HILLS = drawing("hills");
const PALACE = drawing("palace");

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
const offline = () => cloud() && navigator.onLine === false;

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
  const latestTrips = useRef(trips);
  useLayoutEffect(() => {
    latestTrips.current = trips;
  });
  /** Changes still being sent: only after them is a trip with other details one that did not take them */
  const [sending, setSending] = useState(0);
  /** The latest change: an earlier one that took longer does not put its words over it */
  const last = useRef<object | null>(null);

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
    if (!isAgency) new Image().src = PALACE.sources[0];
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
      const saving = saveAgency(user.id, next, cloud());
      openAgencySetup(user.id, true);
      // Someone who was an agency before has trips from then
      const onTrips = showOnTrips(repo(), latestTrips.current ?? [], user.id, next).saved;
      setOpened(true);
      // Said once the shutter is up; not over the note that it could not be saved to the account
      window.setTimeout(() => void saving.then((account) => account !== "failed" && toast(`${name} is open`)), reducedMotion() ? 0 : 900);
      void watch(onTrips);
    } catch {
      toastError("Couldn't open your agency. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function watch<T>(saved: Promise<T>): Promise<T> {
    setSending((n) => n + 1);
    try {
      return await saved;
    } finally {
      setSending((n) => n - 1);
    }
  }
  /** Saves a change here, on the account and on the trips. It shows at once; the words come when it is known where it got to. */
  async function save(patch: Partial<Agency>, done = "Saved") {
    const change = changeDetails(repo(), latestTrips.current ?? [], user.id, patch);
    if (!change) return;
    last.current = change;
    const say = sayDetails(await watch(change.saved), done, offline());
    if (!say || (last.current !== change && !say.problem)) return;
    if (say.problem) toastError(say.text);
    else
      toast(say.text, {
        label: "Undo",
        run: () => {
          void watch(change.undo()).then((back) => {
            const said = sayDetails(back, "Changed back", offline());
            if (said?.problem) toastError(said.text);
          });
        },
      });
  }
  async function saveDetail(field: DetailKey, value: string) {
    const patch: Partial<Agency> = { [field]: value };
    // Initials drawn into a picture follow the new name
    const logo = agencyNow(user.id)?.logo;
    const pick = readLogo(logo);
    if (field === "name" && pick.kind === "initials" && (logo || !needsNoPicture(pick, value))) patch.logo = await logoToSave(pick, value).catch(() => null);
    await save(patch, value ? "Saved" : `${DETAILS[field].label} removed`);
  }
  async function saveLogo(pick: LogoPick) {
    try {
      const logo = await logoToSave(pick, agencyNow(user.id)?.name ?? "");
      // The page shows it from here on, so what was tried can go
      const saved = save({ logo }, "Logo saved");
      setTrying(null);
      await saved;
    } catch {
      setTrying(null);
      toastError("Couldn't save that logo. Try again.");
    }
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const pick = trying ?? readLogo(agency?.logo);
  const picture = agency && opened ? PALACE : HILLS;
  const notice = agency && <NotSaved user={user} agency={agency} trips={trips} sending={sending > 0} watch={watch} />;

  if (!ready) return null;
  return (
    <PaperPage
      title={agency ? "Agency details" : "Set up your agency"}
      onClose={() => void leave()}
      // It takes Home's place, so it does not slide in over it
      className="!animate-none ag-page"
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
          <Opened user={user} agency={agency} trips={trips} pick={pick} notice={notice} onHow={() => setHowOpen(true)} />
        ) : (
          <Details user={user} agency={agency} trips={trips} pick={pick} notice={notice} onPick={setTrying} onSaveLogo={(p) => void saveLogo(p)} onSave={(f, v) => void saveDetail(f, v)} onHow={() => setHowOpen(true)} />
        )}
      </div>
      {howOpen && agency && <AgencyHowSheet uid={user.id} agency={agency} onClose={() => setHowOpen(false)} />}
    </PaperPage>
  );
}
