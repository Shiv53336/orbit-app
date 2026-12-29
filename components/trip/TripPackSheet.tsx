"use client";

import { useCallback, useState } from "react";
import { tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { packProgress, packSummary, partTrouble, type PartState } from "@/lib/tripPack/machine";
import { packBytes } from "@/lib/tripPack/records";
import type { MarkedPlace, PartId } from "@/lib/tripPack/types";
import { removePack, useKeptSafe, usePackPlaces, usePastPacks, useTripPack } from "@/lib/tripPack/usePack";
import type { Stop } from "@/lib/types";
import { Button } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { SwitchRow } from "../ui/Toggle";
import { cn } from "../ui/cn";
import { shortPlace } from "./placeName";
import { useTripData } from "./TripContext";

/**
 * The trip pack: the trip's map, plan, tickets and contacts saved on this phone for when there is no
 * signal. The sheet only draws the pack's state (lib/tripPack/machine.ts) and passes on what the person
 * taps; saving, checking and resuming live in lib/tripPack/pack.ts.
 *
 * "Marked near your stops" lists what the leader added near a stop and the nearest cash machines and clinics
 * this phone has already looked up (lib/tripPack/marked.ts). With none there is no list.
 */
export function TripPackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trip pack">
      {open && <PackBody />}
    </Sheet>
  );
}

const ICON: Record<PartId, IconName> = { map: "map", plan: "calendar", tickets: "ticket", contacts: "phone" };

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

const MARKED_ICON: Record<MarkedPlace["kind"], IconName> = { cash: "wallet", clinic: "heart", stay: "bed", water: "pin", toilet: "pin", fuel: "fuel", other: "star" };
/** How many are listed before "Show all" */
const MARKED_FIRST = 5;

function PackBody() {
  const { trip, docs, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  const name = useCallback((s: Stop) => shortPlace(stopPlace(s, en)), [en]);
  const places = usePackPlaces(trip, name);
  const { state, pack } = useTripPack({ trip, docs, user, ...places }, !!places);
  const marked = places?.marked ?? [];
  const [allMarked, setAllMarked] = useState(false);
  const lookedNear = Object.values(places?.nearby ?? {}).filter((r) => r.places.length > 0).length;
  const online = useOnline();
  const kept = useKeptSafe();
  const past = usePastPacks(trip.id);
  const now = useNow();
  const over = tripPhase(trip, now).phase === "done";
  const sum = packSummary(state);
  // What a part's own row says is not said a second time in the box above it
  const told = (["plan", "contacts", "tickets", "map"] as PartId[]).filter((id) => rowSays(state.parts[id])).map((id) => partTrouble(state.parts[id]));
  const missing = sum.missing.filter((line) => !told.includes(line));
  const progress = packProgress(state);
  const { parts } = state;
  const started = state.phase !== "idle";
  const toSave = (["plan", "contacts", "tickets", "map"] as PartId[]).reduce((n, id) => n + (parts[id].status === "todo" || parts[id].status === "failed" ? Math.max(0, (parts[id].total ?? 0) - parts[id].done) : 0), 0);
  const routes = pack.routes();
  // Trying again helps when something failed or is still to come; not when the only gap is a map nobody serves yet
  const canRetry = (["plan", "contacts", "tickets", "map"] as PartId[]).some((id) => parts[id].status === "failed" || parts[id].status === "todo");

  const title: Record<PartId, string> = {
    map: "Map of the trip's area",
    plan: `Plan for ${plural(trip.days.length, "day")}`,
    tickets: parts.tickets.count ? plural(parts.tickets.count, "ticket or document", "tickets and documents") : "Tickets and documents",
    contacts: trip.agency ? "Contacts and leader's pack" : "Emergency contacts",
  };
  const detail: Record<PartId, string> = {
    map: parts.map.status === "none" ? "No stop has a map location yet" : `Roads, paths and place names${parts.map.total != null && parts.map.status !== "unavailable" ? ` · ${parts.map.estimated ? "about " : ""}${formatBytes(parts.map.total)}` : ""}`,
    plan: `${routes.legs ? `Every stop, with ${routes.saved} of ${plural(routes.legs, "drive")} drawn on the map` : "Every day and stop"}${lookedNear ? ` · places near ${plural(lookedNear, "stop")}` : ""}`,
    tickets: parts.tickets.status === "none" ? "Nothing in the vault yet" : `From the vault · ${formatBytes(parts.tickets.total ?? 0)}`,
    contacts: parts.contacts.status === "none" ? "None added yet" : plural(parts.contacts.count ?? 0, "number") + " to call",
  };

  async function remove() {
    const ok = await confirmAction({
      title: "Remove this trip pack?",
      message: `The saved map and the pack's copy of the plan leave this phone${packBytes({ tripId: trip.id, tripName: trip.name, endISO: "", state }) > 0 ? `, freeing ${formatBytes(packBytes({ tripId: trip.id, tripName: trip.name, endISO: "", state }))}` : ""}. Your trip, tickets and photos stay as they are.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    await pack.remove();
    toast("Trip pack removed from this phone");
  }

  async function removeOther(tripId: string, name: string) {
    await removePack(tripId);
    toast(`Removed the pack for ${name}`);
  }

  return (
    <div className="space-y-4">
      <p className="t-label text-muted -mt-1">{trip.name}</p>

      <div className={cn("rounded-3xl p-4 flex gap-3.5", sum.tone === "ready" ? "bg-hero text-white" : "bg-card border border-line")} role="status" aria-live="polite">
        <span className={cn("w-12 h-12 rounded-2xl flex items-center justify-center shrink-0", sum.tone === "ready" ? "bg-white/10 text-gold-400" : sum.tone === "warn" ? "bg-gold-50 text-gold-800" : "bg-well text-orbit-700")}>
          <Icon name={sum.tone === "ready" ? "wifiOff" : sum.tone === "warn" ? "alert" : sum.tone === "working" ? "download" : "wifiOff"} className="w-6 h-6" strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className={cn("t-title", sum.tone === "ready" ? "text-white" : "text-ink")}>{sum.title}</h3>
          <p className={cn("t-label mt-0.5", sum.tone === "ready" ? "text-hero-muted" : "text-muted")}>{sum.body}</p>
          {(state.phase === "saving" || state.phase === "paused") && progress.total > 0 && (
            <div className="mt-3">
              <div className="h-2 rounded-full bg-well overflow-hidden" role="progressbar" aria-label="Trip pack saved so far" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.share * 100)}>
                <div className={cn("h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none", state.phase === "paused" ? "bg-gold-400" : "bg-orbit-600")} style={{ width: `${Math.max(2, progress.share * 100)}%` }} />
              </div>
              <p className="t-label text-muted mt-1.5 tabular-nums">
                {formatBytes(progress.done)} of {formatBytes(progress.total)}
              </p>
            </div>
          )}
        </div>
      </div>

      {missing.length > 0 && (
        <ul className="rounded-2xl bg-gold-50 border border-gold-200 px-4 py-3 space-y-1.5" aria-label="What is missing">
          {missing.map((line) => (
            <li key={line} className="t-label text-gold-800 flex gap-2">
              <Icon name="alert" className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{line}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="bg-card rounded-3xl border border-line divide-y divide-line overflow-hidden">
        {(["map", "plan", "tickets", "contacts"] as PartId[]).map((id) => (
          <PartRow key={id} part={parts[id]} icon={ICON[id]} title={title[id]} detail={detail[id]} started={started} />
        ))}
      </div>

      {marked.length > 0 && (
        <section aria-label="Marked near your stops">
          <h3 className="t-title text-ink mb-2">Marked near your stops</h3>
          <ul className="bg-card rounded-3xl border border-line divide-y divide-line overflow-hidden">
            {(allMarked ? marked : marked.slice(0, MARKED_FIRST)).map((p) => (
              <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                <span className="w-10 h-10 rounded-xl bg-well text-orbit-700 dark:text-orbit-300 flex items-center justify-center shrink-0" aria-hidden>
                  <Icon name={MARKED_ICON[p.kind]} className="w-5 h-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block t-body font-semibold text-ink break-words">{p.title}</span>
                  <span className="block t-label text-muted break-words">{p.sub}</span>
                </span>
              </li>
            ))}
          </ul>
          {marked.length > MARKED_FIRST && !allMarked && (
            <Button variant="ghost" full onClick={() => setAllMarked(true)}>
              Show all {marked.length}
            </Button>
          )}
          {marked.some((p) => p.id.includes("/")) && <p className="t-label text-muted mt-2">Places from the open map can be out of date. Ask locally before you count on one.</p>}
        </section>
      )}

      {parts.map.status !== "none" && parts.map.status !== "unavailable" && (
        <div className="bg-card rounded-2xl border border-line px-4 py-3.5">
          <SwitchRow id="pack-wifi" title="Download the map on Wi-Fi only" description="The plan, tickets and contacts are small and save on any connection." checked={state.wifiOnly} onChange={(on) => pack.setWifiOnly(on)} />
        </div>
      )}

      <div className="space-y-2">
        {state.phase === "idle" && (
          <Button full size="lg" icon="download" onClick={() => void pack.save()}>
            Save for no signal{toSave > 0 ? ` · ${parts.map.estimated && parts.map.status === "todo" ? "about " : ""}${formatBytes(toSave)}` : ""}
          </Button>
        )}
        {state.phase === "saving" && (
          <Button full size="lg" variant="secondary" onClick={() => pack.pause()}>
            Pause
          </Button>
        )}
        {state.phase === "checking" && (
          <Button full size="lg" variant="secondary" loading>
            Checking
          </Button>
        )}
        {state.phase === "paused" && state.pause === "wifi" && (
          <Button full size="lg" variant="secondary" onClick={() => pack.setWifiOnly(false)} disabled={!online}>
            Download now on mobile data{toSave > 0 ? ` · ${formatBytes(toSave)}` : ""}
          </Button>
        )}
        {state.phase === "paused" && state.pause !== "wifi" && (
          <Button full size="lg" icon="download" onClick={() => void pack.save()} disabled={!online}>
            Carry on
          </Button>
        )}
        {state.phase === "incomplete" && canRetry && (
          <Button full size="lg" icon="rotate" onClick={() => void pack.save()} disabled={!online}>
            Try again
          </Button>
        )}
        {(state.phase === "ready" || (state.phase === "incomplete" && !canRetry)) && (
          <Button full size="lg" variant="secondary" icon="shield" onClick={() => void pack.check()}>
            Check again
          </Button>
        )}
        {!online && state.phase !== "ready" && <p className="t-label text-muted text-center">You are offline. What is saved stays saved.</p>}
        {started && state.phase !== "saving" && state.phase !== "checking" && (
          <Button full variant="ghost" icon="trash" onClick={() => void remove()}>
            Remove from this phone
          </Button>
        )}
      </div>

      {over && started && <p className="t-label text-muted">This trip is over. Removing its pack frees {formatBytes(packBytes({ tripId: trip.id, tripName: trip.name, endISO: "", state }))} on this phone.</p>}
      {kept === false && started && <p className="t-label text-muted">Saved in this browser. A browser can clear saved files when the phone runs low on space; the Android app does not.</p>}

      {past.length > 0 && (
        <div className="space-y-2">
          <h3 className="t-label font-semibold text-muted px-1">Packs from finished trips</h3>
          <div className="bg-card rounded-3xl border border-line divide-y divide-line overflow-hidden">
            {past.map((r) => (
              <div key={r.tripId} className="min-h-16 px-4 py-3 flex items-center gap-3">
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink truncate">{r.tripName}</span>
                  <span className="block t-label text-muted">Still on this phone · {formatBytes(packBytes(r))}</span>
                </span>
                <Button variant="secondary" size="md" onClick={() => void removeOther(r.tripId, r.tripName)} aria-label={`Remove the pack for ${r.tripName}`} className="min-h-12 shrink-0">
                  Remove
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A part's row says itself what is wrong when it failed or can't be saved */
const rowSays = (part: PartState) => part.status === "unavailable" || part.status === "failed";

function PartRow({ part, icon, title, detail, started }: { part: PartState; icon: IconName; title: string; detail: string; started: boolean }) {
  // A sentence about what is wrong replaces the detail only when the part is in trouble, not while it is still on its way
  const trouble = rowSays(part) ? partTrouble(part) : null;
  const pct = part.total ? Math.round((Math.min(part.done, part.total) / part.total) * 100) : 0;
  return (
    <div className="min-h-16 px-4 py-3.5 flex items-center gap-3">
      <span className="w-11 h-11 rounded-xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0">
        <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-label text-muted break-words">{trouble ?? detail}</span>
      </span>
      <PartBadge part={part} pct={pct} started={started} />
    </div>
  );
}

function PartBadge({ part, pct, started }: { part: PartState; pct: number; started: boolean }) {
  const pill = "shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full t-label font-semibold border";
  if (part.status === "saved")
    return (
      <span className={cn(pill, "bg-success-tint border-success-line text-success")}>
        <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />
        Saved
      </span>
    );
  if (part.status === "none") return <span className={cn(pill, "bg-well border-transparent text-muted")}>Nothing yet</span>;
  if (part.status === "unavailable") return <span className={cn(pill, "bg-gold-50 border-gold-200 text-gold-800")}>Not yet</span>;
  if (part.status === "failed") return <span className={cn(pill, "bg-gold-50 border-gold-200 text-gold-800")}>Missing</span>;
  if (part.status === "saving") return <span className={cn(pill, "bg-well border-transparent text-ink tabular-nums")}>{pct}%</span>;
  // todo
  if (started && part.done > 0 && part.total) return <span className={cn(pill, "bg-well border-transparent text-ink tabular-nums")}>{pct}%</span>;
  return <span className={cn(pill, "bg-well border-transparent text-muted")}>{started ? "Waiting" : "Not saved"}</span>;
}
