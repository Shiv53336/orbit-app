"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { copyExtras, openAgencySetup } from "@/lib/agency";
import { PaymentRequired, useEntitlement } from "@/lib/billing";
import { PAY_DATES_LATER, dateName, lastCurrency, lastDay, leftOut, newTripPay, payDatesAhead, payDatesNote, payWithoutDates, planDays, planName, planStart, readSeats, seatsTaken, stopsOf, willSave } from "@/lib/clientTrip";
import { NO_DATES, fmtSpan, hasDates, parseISODate, toISODate } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import type { ImportDraft } from "@/lib/import/draft";
import { PdfReadError } from "@/lib/import/pdf";
import { matchPins, townsOf } from "@/lib/import/pins";
import { planProblem } from "@/lib/pay/plan";
import { phoneCurrency, paiseToInput, parseRupees } from "@/lib/money";
import { readPeople } from "@/lib/people";
import { navigate } from "@/lib/router";
import { knownScene } from "@/lib/silhouette";
import { useNamedPlace } from "@/lib/useTripSpot";
import type { AppUser, CurrencyCode, Day, Trip, TripAgency, TripPay } from "@/lib/types";
import { DayBars, PaperButton, PaperPage, Ticket, useTripPicture } from "../../paper";
import { PaywallSheet } from "../../screens/PaywallSheet";
import { useQuiet } from "../../screens/newtrip/useQuiet";
import { confirmAction } from "../../ui/Confirm";
import { reducedMotion } from "../../ui/motion";
import { toast } from "../../ui/Toast";
import "../home.css";
import "./newtrip.css";
import { HILLS } from "../home/Hero";
import { CheckStops, type CheckStop } from "./CheckStops";
import { createClientTrip, type NewPlan } from "./createTrip";
import { ImportSheet, sampleSource } from "./ImportSheet";
import { forgetClientTrip, goOn, hasClientWork, keepClientTrip, keptClientTrip, type ClientTripInMaking } from "./kept";
import { PlanStep } from "./PlanStep";
import { pinSearchMs, readPlan, ReadProblem, type PlanSource } from "./readPlan";
import type { Reading } from "./ReadingRow";
import { ReadyTicket } from "./ReadyTicket";
import { Stamp } from "./Stamp";
import { WhenStep } from "./WhenStep";
import { WhoStep } from "./WhoStep";

/** What the first question is already answered with: a trip to copy, or one of the other ways in. */
export interface NewTripStart {
  copy?: string;
  how?: "import" | "sample" | "blank";
}

export type Step = "plan" | "when" | "who";
const STEPS: Step[] = ["plan", "when", "who"];
const QUESTION: Record<Step, string> = { plan: "Start with a plan", when: "When does it start?", who: "Who is coming?" };
const NEXT: Record<Step, string> = { plan: "Next: dates", when: "Next: travellers", who: "Create trip" };

/** What the trip will be made from. An itinerary's stops are kept apart, since their map pins arrive one by one. */
export type Plan =
  | { src: "import"; label: string; draft: ImportDraft; byAi: boolean; pdf: File | null; /** Its text, to read again with the trip's own AI imports */ source: PlanSource; aiProblem: string }
  | { src: "copy"; trip: Trip }
  | { src: "blank" }
  /** It waits for the trip. `days`: how long the trip is until then; "ask": the agency says; null: nothing is known yet */
  | { src: "later"; source: PlanSource; days: number | "ask" | null };

const NAME_MAX = 60;
const NO_DAYS: Day[] = [];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const monthOf = (iso: string) => {
  const d = parseISODate(iso);
  return { year: d.getFullYear(), month: d.getMonth() };
};

/** `value`, once it has stood still for a moment: a name is looked up when it is typed, not at every letter. */
function useSettled(value: string, ms = 700): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * New client trip: three questions (the plan, the dates, the people) under a ticket that fills in as they are
 * answered, then the finished ticket with its stamp. Nothing is saved until "Create trip". Closed half way, it is
 * all there the next time (kept.ts). `onAgain` opens the page anew with what is kept, or empty when nothing is.
 */
export function NewClientTrip({ user, stamp, trips, start = {}, onAgain, onClose }: { user: AppUser; stamp: TripAgency; /** The agency's own trips: to copy from, and to see which dates are taken */ trips: Trip[]; start?: NewTripStart; onAgain: () => void; onClose: () => void }) {
  const now = useNow(60_000);
  const today = toISODate(now);
  const first = trips.find((t) => t.id === start.copy);
  /** Opened as it is, it goes on with the trip that was half made; opened for another one, that one is a tap away */
  const plainly = !start.copy && !start.how;
  const [before] = useState(() => keptClientTrip(user.id));
  const [was] = useState(() => (plainly && before ? goOn(before, today, trips) : null));
  // Opened from a trip ("Copy this trip"): the first question is answered, the dates come next
  const [step, setStep] = useState<Step>(was ? was.step : first ? "when" : "plan");
  const [plan, setPlan] = useState<Plan | null>(was ? was.plan : first ? { src: "copy", trip: first } : start.how === "blank" ? { src: "blank" } : null);
  const [name, setName] = useState(was?.name ?? first?.name ?? "");
  /** The name was typed here, so picking another plan leaves it alone */
  const [own, setOwn] = useState(was?.own ?? false);
  const [startDate, setStartDate] = useState<string | null>(was?.startDate ?? null);
  /** "I don't have dates yet": the trip is made without them (lib/dates.ts NO_DATES), and the agency picks them later */
  const [unsure, setUnsure] = useState(was?.unsure ?? false);
  /** What is saved as the trip's first day; null: still to be answered */
  const begins = unsure ? NO_DATES : startDate;
  const [view, setView] = useState(() => monthOf(was?.startDate ?? today));
  const [days, setDays] = useState(was?.days ?? 3);
  const [names, setNames] = useState(was?.names ?? "");
  /** How many can come, as typed. A copy is sold for as many as the trip before it. */
  const [seats, setSeats] = useState(was ? was.seats : first?.agency?.seats ? String(first.agency.seats) : "");
  const usual = useMemo(() => lastCurrency(trips) ?? phoneCurrency(), [trips]);
  const [currency, setCurrency] = useState<CurrencyCode>(was?.currency ?? first?.pay?.currency ?? usual);
  const [price, setPrice] = useState(was ? was.price : first?.pay ? paiseToInput(first.pay.price) : "");
  /** Pay by, asked only when the date a copy brought along has gone */
  const [payBy, setPayBy] = useState(was?.payBy ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [made, setMade] = useState<{ trip: Trip; pay: TripPay | null; plan: Plan; notes: string[] } | null>(null);
  /** A date, a length or a price was chosen here: work that is worth keeping */
  const [touched, setTouched] = useState(was?.touched ?? false);

  // Reading an itinerary
  const [importing, setImporting] = useState<"ways" | "paste" | null>(start.how === "import" ? "ways" : null);
  /** The pasted text stays: after a failed read, a Cancel, or the sheet pulled down */
  const [pasted, setPasted] = useState(was?.pasted ?? "");
  const [reading, setReading] = useState<Reading | null>(null);
  const [problem, setProblem] = useState<{ text: string; later: PlanSource | null; /** It was pasted text, which can be put right */ pasted: boolean } | null>(null);
  const [stops, setStops] = useState<CheckStop[]>(was?.stops ?? []);
  const [keepPdf, setKeepPdf] = useState(was?.keepPdf ?? true);
  const [checking, setChecking] = useState(false);
  const run = useRef<AbortController | null>(null);
  const { settle, onClickCapture } = useQuiet();
  useEffect(() => () => run.current?.abort(), []);

  /* ---------- Kept while the app is open ---------- */

  const filled: ClientTripInMaking = { step, plan, name, own, startDate, unsure, days, names, seats, currency, price, payBy, pasted, stops, keepPdf, touched };
  const work = hasClientWork(filled, start.copy);
  /** What is kept is this trip, not one from before that is still waiting */
  const mine = useRef(!!was);
  /** Made, or started over: nothing of this page is kept any more */
  const over = useRef(false);
  useEffect(() => {
    if (over.current) return;
    if (work) keepClientTrip(user.id, filled);
    else if (mine.current) forgetClientTrip(user.id);
    if (work) mine.current = true;
  });
  function startOver() {
    over.current = true;
    forgetClientTrip(user.id);
    onAgain();
    toast("All cleared", {
      label: "Undo",
      run: () => {
        keepClientTrip(user.id, filled);
        onAgain();
      },
    });
  }
  useEffect(() => {
    if (plainly || !before) return;
    toast(`${before.name.trim() || "The trip you started"} is still here`, {
      label: "Go back to it",
      run: () => {
        over.current = true;
        keepClientTrip(user.id, before);
        onAgain();
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entitlement = useEntitlement(user.id);
  const nameBox = useRef<HTMLTextAreaElement>(null);
  // The name's box is as high as the name. Newer browsers do it by themselves (field-sizing, newtrip.css)
  useLayoutEffect(() => {
    const el = nameBox.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [name, made]);
  const ticket = useRef<HTMLDivElement>(null);
  const { people, skipped } = useMemo(() => readPeople(names, [user.name]), [names, user.name]);

  /* ---------- What the ticket shows ---------- */

  const asks = plan?.src === "blank" || (plan?.src === "later" && plan.days === "ask");
  const count = asks ? days : plan?.src === "import" ? planDays(plan.draft).count : plan?.src === "copy" ? plan.trip.days.length : plan?.src === "later" && typeof plan.days === "number" ? plan.days : 0;
  const picked = stops.filter((s) => s.included);
  // What the trip will really hold: never a stop that is left out when it is saved
  const keep = useMemo(() => (plan?.src === "import" ? willSave(plan.draft, stops) : null), [plan, stops]);
  const stopCount = plan?.src === "import" ? (keep?.saved ?? 0) : plan?.src === "copy" ? plan.trip.days.reduce((n, d) => n + d.stops.length, 0) : 0;
  const looked = useSettled(name.trim());
  // Where a trip built by hand goes: its empty plan then opens with places to pick there (createTrip.ts)
  useNamedPlace(plan?.src === "blank" ? looked : "", useOnline());
  // The new trip's own picture: the copied trip's, the itinerary's, or the place it is named after
  const from = plan?.src === "copy" ? plan.trip : null;
  const draftDays = useMemo(() => (plan?.src === "import" ? plan.draft.days.map((d) => ({ title: d.title, stops: d.stops.map((s) => ({ id: "", time: s.time, place: s.place, note: s.note, done: false })) })) : NO_DAYS), [plan]);
  const drawn = useTripPicture({ name: from ? from.name : looked, days: from?.days ?? draftDays, badge: from?.badge?.kind === "icon" ? from.badge : undefined, destinations: from?.destinations });
  // A name that says nothing about where it goes has no stamp yet
  const picture = from || plan?.src === "import" || (plan && looked && knownScene({ name: looked })) ? drawn : null;
  const where = !plan ? "Your clients see this name" : plan.src === "copy" ? "Copied from an earlier trip" : plan.src === "import" || plan.src === "later" ? "From your itinerary" : "You build the days";

  /** The stamp comes down on the ticket, and the ticket gives a little */
  const stick = useCallback(() => {
    if (reducedMotion()) return;
    requestAnimationFrame(() => {
      const el = ticket.current;
      el?.querySelector(".ah-stamp:not(.ah-stamp-none)")?.animate([{ transform: "translateY(-46px) scale(1.7) rotate(14deg)", opacity: 0 }, { transform: "scale(.93)", opacity: 1, offset: 0.7 }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.4,0,.6,1)" });
      el?.querySelector(".pp-tk")?.animate([{ transform: "none" }, { transform: "translateY(3px)" }, { transform: "none" }], { duration: 200, delay: 220 });
    });
  }, []);
  // Each time there is another picture to put on it
  const stampKey = picture?.sources[0] ?? "";
  const lastStamp = useRef(stampKey);
  useEffect(() => {
    if (stampKey && stampKey !== lastStamp.current) stick();
    lastStamp.current = stampKey;
  }, [stampKey, stick]);

  /* ---------- Question 1 ---------- */

  function stopReading() {
    run.current?.abort();
    setReading(null);
  }

  function pickCopy(t: Trip) {
    stopReading();
    setProblem(null);
    setError("");
    setPlan({ src: "copy", trip: t });
    setPayBy("");
    if (!own) setName(t.name.slice(0, NAME_MAX));
    setSeats(t.agency?.seats ? String(t.agency.seats) : "");
    if (t.pay) {
      setCurrency(t.pay.currency);
      setPrice(paiseToInput(t.pay.price));
    } else setPrice("");
  }

  function pickBlank() {
    stopReading();
    setProblem(null);
    setError("");
    if (plan?.src === "copy") {
      setPrice("");
      setSeats("");
    }
    if (!own) setName("");
    setPlan({ src: "blank" });
  }
  // Straight to the name, once the ticket is there: when it is picked, and when Home opened it this way
  const blank = plan?.src === "blank";
  const wasBlank = useRef(was?.plan?.src === "blank");
  useEffect(() => {
    // It is as it was left: nothing to type first
    if (!blank) wasBlank.current = false;
    if (!blank || wasBlank.current || step !== "plan") return;
    nameBox.current?.closest("[data-paper-scroll]")?.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    nameBox.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blank]);

  /** Finds the stops on the map while the other questions are answered; what is not found by then is looked for on the trip */
  async function findPins(list: CheckStop[], days: ImportDraft["days"], ctrl: AbortController) {
    const cap = setTimeout(() => ctrl.abort(), pinSearchMs(list.length));
    await matchPins(
      list.map((s) => ({ key: s.key, query: s.mapQuery ?? "", place: s.placeEn || s.place, around: townsOf(days[s.dayIdx]) })),
      null,
      (key, coords, _unsure, town) => setStops((all) => all.map((s) => (s.key === key ? { ...s, coords, town, looking: false } : s))),
      ctrl.signal,
    ).catch(() => undefined);
    clearTimeout(cap);
    setStops((all) => all.map((s) => (s.looking ? { ...s, looking: false } : s)));
  }

  // The page was closed while its stops were still being looked for
  useEffect(() => {
    const left = was?.stops.filter((s) => s.looking) ?? [];
    if (!left.length || was?.plan?.src !== "import") return;
    const ctrl = new AbortController();
    run.current = ctrl;
    if (!navigator.onLine) ctrl.abort();
    void findPins(left, was.plan.draft.days, ctrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function read(source: PlanSource) {
    run.current?.abort();
    const ctrl = new AbortController();
    run.current = ctrl;
    settle();
    setImporting(null);
    setError("");
    setProblem(null);
    if (plan?.src !== "copy") setPlan(null);
    setReading({ label: source.name, detail: "" });
    try {
      const got = await readPlan(source, { signal: ctrl.signal, onDetail: (detail) => !ctrl.signal.aborted && setReading({ label: source.name, detail }) });
      if (ctrl.signal.aborted) return;
      const online = navigator.onLine;
      const list: CheckStop[] = stopsOf(got.draft).map((s) => ({ ...s, key: newId(), included: true, looking: online }));
      const said = planStart(got.draft, today);
      setStops(list);
      setPlan({ src: "import", label: source.name, draft: got.draft, byAi: got.by === "ai", pdf: source.kind === "pdf" ? source.file : null, source, aiProblem: got.aiProblem ?? "" });
      setPrice((p) => (plan?.src === "copy" ? "" : p));
      if (!own) setName((planName(got.draft, said.start) || (source.kind === "text" && source.title) || "").slice(0, NAME_MAX));
      // The itinerary's own dates, when they are still to come
      if (said.start) {
        setUnsure(false);
        setStartDate(said.start);
        setView(monthOf(said.start));
      }
      setReading(null);
      if (got.aiProblem) toast(`${got.aiProblem} Orbit read it on this device instead.`);
      if (online) void findPins(list, got.draft.days, ctrl);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setReading(null);
      // No AI reads left for a plan without a trip: it is read as soon as there is one, with nothing to press for it
      if (e instanceof ReadProblem && e.full) return readLater(source, null);
      setProblem({ text: (e as Error).message || "Orbit couldn't read that file.", later: (e instanceof ReadProblem && e.later) || (e instanceof PdfReadError && e.code === "load") ? source : null, pasted: source.kind === "text" && source.text === pasted });
    }
  }
  // "Try a sample itinerary" on Home
  const sampled = useRef(false);
  useEffect(() => {
    if (start.how !== "sample" || sampled.current) return;
    sampled.current = true;
    void read(sampleSource());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keeps the itinerary with the trip that is made, where there are more AI reads in a day (waiting.ts) */
  function readLater(source: PlanSource, length: number | "ask" | null) {
    setProblem(null);
    setError("");
    setStops([]);
    setPlan({ src: "later", source, days: length });
    if (plan?.src === "copy") setPrice("");
    // The copied trip's name goes with its plan; what the phone's reader found in this itinerary stays
    if (!own && length !== planLength) setName((source.kind === "text" && source.title) || "");
  }
  const planLength = plan?.src === "import" ? planDays(plan.draft).count : undefined;

  /* ---------- Going on, and going back ---------- */

  const body = useRef<HTMLDivElement>(null);
  function go(to: Step) {
    settle();
    setError("");
    setStep(to);
    requestAnimationFrame(() => {
      const page = body.current?.closest('[role="dialog"]');
      page?.querySelector("[data-paper-scroll]")?.scrollTo({ top: 0 });
      page?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    });
  }

  /** What is still missing, said above the button; the name box is shown and focused when it is that */
  function missing(text: string, box?: HTMLElement | null) {
    setError(text);
    if (!box) return;
    box.closest("[data-paper-scroll]")?.scrollTo({ top: 0 });
    box.focus({ preventScroll: true });
  }

  const amount = parseRupees(price, currency);
  // A copy brings the earlier trip's payment plan with its dates moved, and none of what people paid
  const copiedPay = useMemo(() => {
    if (!from || !begins) return null;
    // Without dates on either trip there is nothing to move the pay dates by
    const pay = copyExtras(unsure || !hasDates(from) ? { ...from, startDate: begins } : from, begins).pay;
    if (!pay) return null;
    return unsure ? { pay: payWithoutDates(pay).pay, last: null, steps: 0, later: payWithoutDates(pay).had } : { ...payDatesAhead(pay, today), later: false };
  }, [from, begins, unsure, today]);
  // The date for the whole price had gone: the agency picks another here, or leaves it out
  const askPayBy = !!amount && !!copiedPay?.last;
  const priced = newTripPay(amount, currency, copiedPay && (askPayBy && payBy ? { ...copiedPay.pay, due: payBy } : copiedPay.pay));
  const stepsKept = !!priced.pay?.parts?.length;
  /** Why the picked date can't be used, or "" */
  const payByWrong = askPayBy && payBy ? (payBy < today ? "That day has gone. Pick a later one, or leave it empty." : (planProblem(amount, copiedPay!.pay.parts ?? [], payBy) && !planProblem(amount, copiedPay!.pay.parts ?? [], null) && currency === copiedPay!.pay.currency ? "Each date has to come after the one before it." : "")) : "";

  function next() {
    if (step === "plan") {
      if (reading) return missing("Orbit is still reading your itinerary.");
      if (!plan) return missing(trips.length ? "Import a plan, copy a trip or start from blank." : "Import a plan or start from blank.");
      if (plan.src === "import" && !keep?.saved) return missing("Every stop is left out. Keep at least one, or start from blank.");
      if (!name.trim()) return missing("Give the trip a name.", nameBox.current);
      return go("when");
    }
    if (step === "when") return begins ? go("who") : missing("Tap the first day, or say that you don't have dates yet.");
    if (!name.trim()) return missing("Give the trip a name.", nameBox.current);
    if (price.trim() && !amount) return missing("Check the price, or leave it empty.");
    if (payByWrong) return missing(payByWrong);
    void create();
  }

  // One trip is made at a time, and the page shows it as soon as it is there: a second tap makes no second trip
  const making = useRef(false);
  async function create() {
    if (!plan || !begins || making.current || made) return;
    making.current = true;
    setError("");
    setBusy(true);
    try {
      const make: NewPlan =
        plan.src === "import"
          ? { src: "import", label: plan.label, draft: plan.draft, stops: picked.map(({ key: _key, included: _included, looking: _looking, ...s }) => s), pdf: keepPdf ? plan.pdf : null }
          : plan.src === "copy"
            ? plan
            : plan.src === "later"
              ? { ...plan, days: Math.max(1, count) }
              : { src: "blank", days };
      const { trip, notes } = await createClientTrip(user, stamp, { name, startDate: begins, plan: make, people, seats: readSeats(seats), pay: priced.pay });
      run.current?.abort();
      // Made: the next new trip starts empty
      over.current = true;
      if (mine.current) forgetClientTrip(user.id);
      // Dates that had gone and were not picked again: said on the ticket too, before anyone waits for a reminder
      const undated = priced.pay && copiedPay ? (copiedPay.later ? PAY_DATES_LATER : payDatesNote(askPayBy && !payBy, stepsKept ? copiedPay.steps : 0)) : "";
      setMade({ trip, pay: priced.pay, plan, notes: undated ? [...notes, undated] : notes });
    } catch (e) {
      if (e instanceof PaymentRequired) setPaywall(true);
      else setError((e as Error).message || "Orbit couldn't make that trip. Try again.");
    } finally {
      making.current = false;
      setBusy(false);
    }
  }

  async function back() {
    const i = STEPS.indexOf(step);
    if (i > 0) return go(STEPS[i - 1]);
    // What is filled in stays (kept.ts); only an itinerary that is being read would have to be read again
    if (reading && !(await confirmAction({ title: "Stop reading?", message: "Orbit is still reading your itinerary. Anything else you filled in stays here.", confirmLabel: "Stop" }))) return;
    onClose();
  }

  if (made) {
    // A trip with nothing on its days opens on its plan, to build them; the others where the people are
    const tab = made.plan.src === "blank" || made.plan.src === "later" ? "itinerary" : "manage";
    return (
      <ReadyTicket
        trip={made.trip}
        pay={made.pay}
        notes={made.notes}
        uid={user.id}
        onOpen={() => {
          onClose();
          navigate({ name: "trip", tripId: made.trip.id, tab });
        }}
        onHome={() => {
          onClose();
          // It may have been started from the agency's set-up page, which stands in Home's place
          openAgencySetup(user.id, false);
          navigate({ name: "hub" });
          // Home may have been scrolled when this began: the new trip is near its top
          document.querySelector("[data-agency-home]")?.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const at = STEPS.indexOf(step);
  const said = plan?.src === "import" ? planStart(plan.draft, today).said : null;
  const dateHint = said ? `Your itinerary says ${fmtSpan(said.from, said.to)}${said.to.slice(0, 4) === today.slice(0, 4) ? "" : ` ${said.to.slice(0, 4)}`}.` : plan?.src === "later" ? (plan.days === null ? "Orbit fills in the days when it reads your itinerary, right after the trip is made." : "The stops are filled in when Orbit reads your itinerary.") : "";
  return (
    // No box of its own: it only hears the taps on the page and its sheets, which are drawn elsewhere
    <div className="contents" onClickCapture={onClickCapture}>
      <PaperPage
        className="ah-page ah-new"
        title="New client trip"
        backLabel={at ? `Back to ${QUESTION[STEPS[at - 1]].toLowerCase()}` : "Back"}
        onClose={() => void back()}
        action={
          <span className="ah-step">
            <span className="sr-only">Step </span>
            {at + 1} of {STEPS.length}
          </span>
        }
        picture={picture ?? HILLS}
        heading={QUESTION[step]}
        under={<DayBars done={STEPS.map((_, i) => (i <= at ? 1 : 0))} />}
        dock={
          <div className="ah-dock">
            {error && <p role="alert">{error}</p>}
            {at > 0 && <PaperButton className="ah-back" icon="chevronLeft" aria-label="Back" disabled={busy} onClick={() => void back()} />}
            <PaperButton tone="navy" loading={busy} onClick={next}>
              {NEXT[step]}
            </PaperButton>
          </div>
        }
      >
        <div ref={ticket}>
          <Ticket
            className="ah-ntk"
            label="The trip so far"
            stub={
              <>
                <b>{startDate && plan && !unsure ? fmtSpan(startDate, lastDay(startDate, count)) : "No dates yet"}</b>
                {count > 0 && <span>{plural(count, "day")}</span>}
                {step === "who" && people.length > 0 ? <span>{readSeats(seats) ? `${seatsTaken(people.length, readSeats(seats))} seats` : plural(people.length, "traveller")}</span> : step === "who" && readSeats(seats) ? <span>{plural(readSeats(seats)!, "seat")}</span> : stopCount > 0 && <span>{plural(stopCount, "stop")}</span>}
              </>
            }
          >
            <div>
              {/* It takes a second line: "Kashi Yatra, December group" is told from "January group" by its end */}
              <textarea
                ref={nameBox}
                rows={1}
                value={name}
                maxLength={NAME_MAX}
                autoComplete="off"
                enterKeyHint="done"
                placeholder="Name this trip"
                aria-label="Trip name"
                onChange={(e) => {
                  setName(e.target.value.replace(/\s*\n\s*/g, " "));
                  setOwn(!!e.target.value.trim());
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
              />
              <p>{where}</p>
            </div>
            <div className="ah-stamps">
              <Stamp picture={picture} />
            </div>
          </Ticket>
        </div>
        <div ref={body} className="ah-nbody">
          {step === "plan" && (
            <PlanStep
              trips={trips}
              read={
                plan?.src === "import"
                  ? { label: plan.label, found: [`${plural(count, "day")} and ${plural(stopCount, "stop")} ${picked.length === stops.length ? "found" : "kept"}`, leftOut(keep?.twice.size ?? 0, keep?.unnamed.size ?? 0)].filter(Boolean).join(", ") }
                  : plan?.src === "later"
                    ? { label: plan.source.name, found: plan.days === null ? "Orbit reads it as soon as the trip is made" : "Orbit reads it after the trip is made" }
                    : null
              }
              reading={reading}
              problem={problem?.text ?? ""}
              copy={plan?.src === "copy" ? plan.trip.id : null}
              blank={blank}
              now={now}
              onImport={() => setImporting("ways")}
              onCancel={stopReading}
              onLater={problem?.later ? () => readLater(problem.later!, "ask") : plan?.src === "import" && plan.aiProblem ? () => readLater(plan.source, count) : null}
              onText={problem?.pasted ? () => setImporting("paste") : null}
              note={plan?.src === "later" && plan.days === null ? "The AI reads for plans without a trip are used up for today. Give the trip a name and go on: Orbit reads this one into it, and you can check every stop there." : ""}
              onCheck={plan?.src === "import" ? { label: `Check the ${plural(stops.length, "stop")}`, run: () => setChecking(true) } : null}
              onCopy={pickCopy}
              onBlank={pickBlank}
              onStartOver={work ? startOver : null}
            />
          )}
          {step === "when" && (
            <WhenStep
              now={now}
              start={startDate}
              unsure={unsure}
              onUnsure={(on) => {
                setUnsure(on);
                setTouched(true);
                setError("");
              }}
              days={Math.max(1, count)}
              askDays={asks}
              hint={dateHint}
              view={view}
              trips={trips}
              onView={setView}
              onStart={(iso) => {
                // A name that only says when the trip starts goes along with the new day
                if (!own && startDate && name === dateName(startDate)) setName(dateName(iso));
                setStartDate(iso);
                setTouched(true);
                setError("");
              }}
              onDays={(n) => {
                setDays(n);
                setTouched(true);
              }}
            />
          )}
          {step === "who" && (
            <WhoStep
              names={names}
              onNames={setNames}
              people={people}
              skipped={skipped}
              seats={seats}
              onSeats={(n) => {
                setSeats(n);
                setTouched(true);
              }}
              price={price}
              onPrice={(p) => {
                if (p !== price) setTouched(true);
                setPrice(p);
                setError("");
              }}
              currency={currency}
              onCurrency={(c) => {
                setCurrency(c);
                setTouched(true);
              }}
              payBy={
                askPayBy
                  ? {
                      value: payBy,
                      today,
                      gone: `${fmtSpan(copiedPay!.last!, copiedPay!.last!)} has gone`,
                      hint: payByWrong || (payBy ? `After ${fmtSpan(payBy, payBy)}, whoever still owes shows as overdue.` : "Nobody shows as overdue without a date."),
                      onChange: (iso) => {
                        setPayBy(iso);
                        setTouched(true);
                        setError("");
                      },
                    }
                  : null
              }
              note={[
                copiedPay?.later && amount ? PAY_DATES_LATER : "",
                priced.stepsDropped && !payByWrong ? "The payment steps of the earlier trip don't fit this price, so they are left out." : "",
                stepsKept && copiedPay?.steps ? `${copiedPay.steps === 1 ? "The date of 1 payment step has" : `The dates of ${copiedPay.steps} payment steps have`} gone, so ${copiedPay.steps === 1 ? "it is" : "they are"} left out. You can set ${copiedPay.steps === 1 ? "it" : "them"} in Payments.` : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          )}
        </div>
      </PaperPage>
      {importing && <ImportSheet start={importing} text={pasted} onText={setPasted} onRead={(s) => void read(s)} onClose={() => setImporting(null)} />}
      {checking && plan?.src === "import" && keep && (
        <CheckStops
          draft={plan.draft}
          stops={stops}
          keep={keep}
          byAi={plan.byAi}
          keepPdf={plan.pdf ? keepPdf : null}
          onKeepPdf={setKeepPdf}
          update={(key, p) => setStops((all) => all.map((s) => (s.key === key ? { ...s, ...p } : s)))}
          onClose={() => {
            // Its "Done" lay right over "Next"
            settle();
            setChecking(false);
          }}
        />
      )}
      {paywall && (
        <PaywallSheet
          user={user}
          reason="new-trip"
          big
          entitlement={entitlement}
          onClose={() => setPaywall(false)}
          onDone={() => {
            setPaywall(false);
            // Bought a pass: make the trip the person was making
            void create();
          }}
        />
      )}
    </div>
  );
}
