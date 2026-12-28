"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copyExtras, openAgencySetup } from "@/lib/agency";
import { PaymentRequired, useEntitlement } from "@/lib/billing";
import { lastCurrency, lastDay, newTripPay, planDays, planName, planStart } from "@/lib/clientTrip";
import { fmtSpan, parseISODate, toISODate } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import type { ImportDraft } from "@/lib/import/draft";
import { PdfReadError } from "@/lib/import/pdf";
import { matchPins } from "@/lib/import/pins";
import { currencyForLocale, paiseToInput, parseRupees } from "@/lib/money";
import { readPeople } from "@/lib/people";
import { navigate } from "@/lib/router";
import type { SharedIn } from "@/lib/shareIn";
import type { AppUser, CurrencyCode, Day, Trip, TripAgency, TripPay } from "@/lib/types";
import { DayBars, PaperButton, PaperPage, Ticket, useTripPicture } from "../../paper";
import { PaywallSheet } from "../../screens/PaywallSheet";
import { confirmAction } from "../../ui/Confirm";
import { reducedMotion } from "../../ui/motion";
import { toast } from "../../ui/Toast";
import "../home.css";
import "./newtrip.css";
import { PhotoCreditsLine, PictureCredits, usePicture } from "../home/credits";
import { HILLS } from "../home/Hero";
import { CheckStops, type CheckStop } from "./CheckStops";
import { createClientTrip, type NewPlan } from "./createTrip";
import { ImportSheet, sampleSource } from "./ImportSheet";
import { PlanStep } from "./PlanStep";
import { asShared, pinSearchMs, readPlan, ReadProblem, type PlanSource } from "./readPlan";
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

type Step = "plan" | "when" | "who";
const STEPS: Step[] = ["plan", "when", "who"];
const QUESTION: Record<Step, string> = { plan: "Start with a plan", when: "When does it start?", who: "Who is coming?" };
const NEXT: Record<Step, string> = { plan: "Next: dates", when: "Next: travellers", who: "Create trip" };

/** What the trip will be made from. An itinerary's stops are kept apart, since their map pins arrive one by one. */
type Plan =
  | { src: "import"; label: string; draft: ImportDraft; byAi: boolean; pdf: File | null; /** Its text, to read again with the trip's own AI imports */ source: PlanSource; aiProblem: string }
  | { src: "copy"; trip: Trip }
  | { src: "blank" }
  | { src: "later"; label: string; shared: SharedIn };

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
 * answered, then the finished ticket with its stamp. Nothing is saved until "Create trip".
 */
export function NewClientTrip(props: { user: AppUser; stamp: TripAgency; /** The agency's own trips: to copy from, and to see which dates are taken */ trips: Trip[]; start?: NewTripStart; onClose: () => void }) {
  return (
    <PictureCredits>
      <Flow {...props} />
    </PictureCredits>
  );
}

function Flow({ user, stamp, trips, start = {}, onClose }: { user: AppUser; stamp: TripAgency; trips: Trip[]; start?: NewTripStart; onClose: () => void }) {
  const now = useNow(60_000);
  const today = toISODate(now);
  const first = trips.find((t) => t.id === start.copy);
  // Opened from a trip ("Copy as a new trip"): the first question is answered, the dates come next
  const [step, setStep] = useState<Step>(first ? "when" : "plan");
  const [plan, setPlan] = useState<Plan | null>(first ? { src: "copy", trip: first } : start.how === "blank" ? { src: "blank" } : null);
  const [name, setName] = useState(first?.name ?? "");
  /** The name was typed here, so picking another plan leaves it alone */
  const [own, setOwn] = useState(false);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [view, setView] = useState(() => monthOf(today));
  const [days, setDays] = useState(3);
  const [names, setNames] = useState("");
  const usual = useMemo(() => lastCurrency(trips) ?? currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language), [trips]);
  const [currency, setCurrency] = useState<CurrencyCode>(first?.pay?.currency ?? usual);
  const [price, setPrice] = useState(first?.pay ? paiseToInput(first.pay.price) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [made, setMade] = useState<{ trip: Trip; pay: TripPay | null; plan: Plan } | null>(null);

  // Reading an itinerary
  const [importing, setImporting] = useState(start.how === "import");
  const [reading, setReading] = useState<Reading | null>(null);
  const [problem, setProblem] = useState<{ text: string; later: PlanSource | null } | null>(null);
  const [stops, setStops] = useState<CheckStop[]>([]);
  const [keepPdf, setKeepPdf] = useState(true);
  const [checking, setChecking] = useState(false);
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);

  const entitlement = useEntitlement(user.id);
  const nameBox = useRef<HTMLInputElement>(null);
  const ticket = useRef<HTMLDivElement>(null);
  const { people, skipped } = useMemo(() => readPeople(names, [user.name]), [names, user.name]);

  /* ---------- What the ticket shows ---------- */

  const count = plan?.src === "import" ? planDays(plan.draft).count : plan?.src === "copy" ? plan.trip.days.length : plan ? days : 0;
  const picked = stops.filter((s) => s.included);
  const stopCount = plan?.src === "import" ? picked.length : plan?.src === "copy" ? plan.trip.days.reduce((n, d) => n + d.stops.length, 0) : 0;
  const looked = useSettled(name.trim());
  // The new trip's own picture: the copied trip's, or the place it is named after (never a guess from two letters)
  const from = plan?.src === "copy" ? plan.trip : null;
  const found = usePicture({ name: from ? from.name : plan ? looked : "", days: from?.days ?? NO_DAYS, badge: from?.badge?.kind === "icon" ? from.badge : undefined, destinations: from?.destinations });
  const draftDays = useMemo(() => (plan?.src === "import" ? plan.draft.days.map((d) => ({ title: d.title, stops: d.stops.map((s) => ({ id: "", time: s.time, place: s.place, note: s.note, done: false })) })) : NO_DAYS), [plan]);
  const drawn = useTripPicture({ name: "", days: draftDays });
  const picture = found.credit || from ? found : plan?.src === "import" ? drawn : null;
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
    if (!own) setName(t.name.slice(0, NAME_MAX));
    if (t.pay) {
      setCurrency(t.pay.currency);
      setPrice(paiseToInput(t.pay.price));
    } else setPrice("");
  }

  function pickBlank() {
    stopReading();
    setProblem(null);
    setError("");
    if (plan?.src === "copy") setPrice("");
    if (!own) setName("");
    setPlan({ src: "blank" });
  }
  // Straight to the name, once the ticket is there: when it is picked, and when Home opened it this way
  const blank = plan?.src === "blank";
  useEffect(() => {
    if (!blank || step !== "plan") return;
    nameBox.current?.closest("[data-paper-scroll]")?.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    nameBox.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blank]);

  /** Finds the stops on the map while the other questions are answered; what is not found by then is looked for on the trip */
  async function findPins(list: CheckStop[], ctrl: AbortController) {
    const cap = setTimeout(() => ctrl.abort(), pinSearchMs(list.length));
    await matchPins(
      list.map((s) => ({ key: s.key, query: s.mapQuery ?? "", place: s.placeEn || s.place })),
      null,
      (key, coords) => setStops((all) => all.map((s) => (s.key === key ? { ...s, coords, looking: false } : s))),
      ctrl.signal,
    ).catch(() => undefined);
    clearTimeout(cap);
    setStops((all) => all.map((s) => (s.looking ? { ...s, looking: false } : s)));
  }

  async function read(source: PlanSource) {
    run.current?.abort();
    const ctrl = new AbortController();
    run.current = ctrl;
    setImporting(false);
    setError("");
    setProblem(null);
    if (plan?.src !== "copy") setPlan(null);
    setReading({ label: source.name, detail: "" });
    try {
      const got = await readPlan(source, { signal: ctrl.signal, onDetail: (detail) => !ctrl.signal.aborted && setReading({ label: source.name, detail }) });
      if (ctrl.signal.aborted) return;
      const online = navigator.onLine;
      const list: CheckStop[] = got.draft.days.flatMap((d, dayIdx) => d.stops.map((s) => ({ ...s, dayIdx, coords: null, key: newId(), included: true, looking: online })));
      const said = planStart(got.draft, today);
      setStops(list);
      setPlan({ src: "import", label: source.name, draft: got.draft, byAi: got.by === "ai", pdf: source.kind === "pdf" ? source.file : null, source, aiProblem: got.aiProblem ?? "" });
      setPrice((p) => (plan?.src === "copy" ? "" : p));
      if (!own) setName((planName(got.draft, said.start) || (source.kind === "text" && source.title) || "").slice(0, NAME_MAX));
      // The itinerary's own dates, when they are still to come
      if (said.start) {
        setStartDate(said.start);
        setView(monthOf(said.start));
      }
      setReading(null);
      if (got.aiProblem) toast(`${got.aiProblem}. Orbit read it on this device instead.`);
      if (online) void findPins(list, ctrl);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setReading(null);
      setProblem({ text: (e as Error).message || "Orbit couldn't read that file.", later: (e instanceof ReadProblem && e.later) || (e instanceof PdfReadError && e.code === "load") ? source : null });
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

  /** Keeps the file and reads it on the trip itself, where there are more AI imports in a day */
  function readLater(source: PlanSource) {
    setProblem(null);
    setError("");
    setStops([]);
    setPlan({ src: "later", label: source.name, shared: asShared(source) });
  }

  /* ---------- Going on, and going back ---------- */

  const body = useRef<HTMLDivElement>(null);
  function go(to: Step) {
    setError("");
    setStep(to);
    requestAnimationFrame(() => {
      const page = body.current?.closest('[role="dialog"]');
      page?.querySelector("[data-paper-scroll]")?.scrollTo({ top: 0 });
      page?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    });
  }

  /** What is still missing, said above the button; the name box is shown and focused when it is that */
  function missing(text: string, box?: HTMLInputElement | null) {
    setError(text);
    if (!box) return;
    box.closest("[data-paper-scroll]")?.scrollTo({ top: 0 });
    box.focus({ preventScroll: true });
  }

  const amount = parseRupees(price, currency);
  // A copy brings the earlier trip's payment plan with its dates moved, and none of what people paid
  const copiedPay = useMemo(() => (from && startDate ? (copyExtras(from, startDate).pay ?? null) : null), [from, startDate]);
  const priced = newTripPay(amount, currency, copiedPay);

  function next() {
    if (step === "plan") {
      if (reading) return missing("Orbit is still reading your itinerary.");
      if (!plan) return missing(trips.length ? "Import a plan, copy a trip or start from blank." : "Import a plan or start from blank.");
      if (plan.src === "import" && !picked.length) return missing("Every stop is left out. Keep at least one, or start from blank.");
      if (!name.trim()) return missing("Give the trip a name.", nameBox.current);
      return go("when");
    }
    if (step === "when") return startDate ? go("who") : missing("Tap the first day.");
    if (!name.trim()) return missing("Give the trip a name.", nameBox.current);
    if (price.trim() && !amount) return missing("Check the price, or leave it empty.");
    void create();
  }

  async function create() {
    if (!plan || !startDate) return;
    setError("");
    setBusy(true);
    try {
      const make: NewPlan =
        plan.src === "import"
          ? { src: "import", label: plan.label, draft: plan.draft, stops: picked.map(({ key: _key, included: _included, looking: _looking, ...s }) => s), pdf: keepPdf ? plan.pdf : null }
          : plan.src === "copy"
            ? plan
            : plan.src === "later"
              ? { ...plan, days }
              : { src: "blank", days };
      const trip = await createClientTrip(user, stamp, { name, startDate, plan: make, people, pay: priced.pay });
      run.current?.abort();
      setMade({ trip, pay: priced.pay, plan });
    } catch (e) {
      if (e instanceof PaymentRequired) setPaywall(true);
      else setError((e as Error).message || "Orbit couldn't make that trip. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function back() {
    const i = STEPS.indexOf(step);
    if (i > 0) return go(STEPS[i - 1]);
    // An itinerary, a typed name or a list of people is work: asked about once before it goes
    if (plan?.src === "import" || plan?.src === "later" || names.trim() || (own && name.trim())) {
      const leave = await confirmAction({ title: "Leave this trip?", message: "It is not made yet. What you filled in will be gone.", confirmLabel: "Leave" });
      if (!leave) return;
    }
    onClose();
  }

  if (made) {
    // A trip with nothing on its days opens on its plan, to build them; the others where the people are
    const tab = made.plan.src === "blank" || made.plan.src === "later" ? "itinerary" : "manage";
    return (
      <ReadyTicket
        trip={made.trip}
        pay={made.pay}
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
  const dateHint = said ? `Your itinerary says ${fmtSpan(said.from, said.to)}.` : plan?.src === "later" ? "The days are filled in when Orbit reads your itinerary." : "";
  return (
    <>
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
                <b>{startDate && count ? fmtSpan(startDate, lastDay(startDate, count)) : "No dates yet"}</b>
                {count > 0 && <span>{plural(count, "day")}</span>}
                {step === "who" && people.length > 0 ? <span>{plural(people.length, "traveller")}</span> : stopCount > 0 && <span>{plural(stopCount, "stop")}</span>}
              </>
            }
          >
            <div>
              <input
                ref={nameBox}
                value={name}
                maxLength={NAME_MAX}
                autoComplete="off"
                enterKeyHint="done"
                placeholder="Name this trip"
                aria-label="Trip name"
                onChange={(e) => {
                  setName(e.target.value);
                  setOwn(!!e.target.value.trim());
                  setError("");
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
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
                  ? { label: plan.label, found: `${plural(count, "day")} and ${plural(picked.length, "stop")} ${picked.length === stops.length ? "found" : "kept"}` }
                  : plan?.src === "later"
                    ? { label: plan.label, found: "Orbit reads it when you open the trip" }
                    : null
              }
              reading={reading}
              problem={problem?.text ?? ""}
              copy={plan?.src === "copy" ? plan.trip.id : null}
              blank={blank}
              onImport={() => setImporting(true)}
              onCancel={stopReading}
              onLater={problem?.later ? () => readLater(problem.later!) : plan?.src === "import" && plan.aiProblem ? () => readLater(plan.source) : null}
              onCheck={plan?.src === "import" ? { label: `Check the ${plural(stops.length, "stop")}`, run: () => setChecking(true) } : null}
              onCopy={pickCopy}
              onBlank={pickBlank}
            />
          )}
          {step === "when" && (
            <WhenStep
              now={now}
              start={startDate}
              days={Math.max(1, count)}
              askDays={blank || plan?.src === "later"}
              hint={dateHint}
              view={view}
              trips={trips}
              onView={setView}
              onStart={(iso) => {
                setStartDate(iso);
                setError("");
              }}
              onDays={setDays}
            />
          )}
          {step === "who" && (
            <WhoStep
              names={names}
              onNames={setNames}
              people={people}
              skipped={skipped}
              price={price}
              onPrice={(p) => {
                setPrice(p);
                setError("");
              }}
              currency={currency}
              onCurrency={setCurrency}
              note={priced.stepsDropped ? "The payment steps of the earlier trip don't fit this price, so they are left out." : ""}
            />
          )}
          <PhotoCreditsLine />
        </div>
      </PaperPage>
      {importing && <ImportSheet onRead={(s) => void read(s)} onClose={() => setImporting(false)} />}
      {checking && plan?.src === "import" && (
        <CheckStops
          draft={plan.draft}
          stops={stops}
          byAi={plan.byAi}
          keepPdf={plan.pdf ? keepPdf : null}
          onKeepPdf={setKeepPdf}
          update={(key, p) => setStops((all) => all.map((s) => (s.key === key ? { ...s, ...p } : s)))}
          onClose={() => setChecking(false)}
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
    </>
  );
}
