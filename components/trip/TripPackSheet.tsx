"use client";

import { tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { packProgress, packSummary, partFine, partTrouble, type PackState, type PartState } from "@/lib/tripPack/machine";
import { packBytes } from "@/lib/tripPack/records";
import type { MarkedPlace, PartId } from "@/lib/tripPack/types";
import { removePack, useKeptSafe, usePastPacks, useTripPack } from "@/lib/tripPack/usePack";
import { Button } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { SwitchRow } from "../ui/Toggle";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";

/**
 * The trip pack: the trip's map, plan, tickets and contacts saved on this phone for when there is no
 * signal. The sheet only draws the pack's state (lib/tripPack/machine.ts) and passes on what the person
 * taps; saving, checking and resuming live in lib/tripPack/pack.ts.
 *
 * `marked` is the slot for the "Marked on your map" list in the mock-up (last cash machine, clinic, tea
 * houses). The places work fills it; until then nothing is passed and nothing is shown.
 */
export function TripPackSheet({ open, onClose, marked }: { open: boolean; onClose: () => void; marked?: MarkedPlace[] }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trip pack">
      {open && <PackBody marked={marked} />}
    </Sheet>
  );
}

const ICON: Record<PartId, IconName> = { map: "map", plan: "calendar", tickets: "ticket", contacts: "phone" };

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function PackBody({ marked }: { marked?: MarkedPlace[] }) {
  const { trip, docs, user } = useTripData();
  const { state, pack } = useTripPack({ trip, docs, user, marked });
  const online = useOnline();
  const kept = useKeptSafe();
  const past = usePastPacks(trip.id);
  const now = useNow();
  const over = tripPhase(trip, now).phase === "done";
  const sum = packSummary(state);
  const progress = packProgress(state);
  const { parts } = state;
  const started = state.phase !== "idle";
  const toSave = (["plan", "contacts", "tickets", "map"] as PartId[]).reduce((n, id) => n + (parts[id].status === "todo" || parts[id].status === "failed" ? Math.max(0, (parts[id].total ?? 0) - parts[id].done) : 0), 0);
  const routes = pack.routes();

  const title: Record<PartId, string> = {
    map: "Map of the trip's area",
    plan: `Plan for ${plural(trip.days.length, "day")}`,
    tickets: parts.tickets.count ? plural(parts.tickets.count, "ticket or document", "tickets and documents") : "Tickets and documents",
    contacts: trip.agency ? "Contacts and leader's pack" : "Emergency contacts",
  };
  const detail: Record<PartId, string> = {
    map: parts.map.status === "none" ? "No stop has a map location yet" : `Roads, paths and place names${parts.map.total != null && parts.map.status !== "unavailable" ? ` · ${parts.map.estimated ? "about " : ""}${formatBytes(parts.map.total)}` : ""}`,
    plan: routes.legs ? `Every stop, and ${routes.saved} of ${plural(routes.legs, "route")} drawn` : "Every day and stop",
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

      {sum.missing.length > 0 && (
        <ul className="rounded-2xl bg-gold-50 border border-gold-200 px-4 py-3 space-y-1.5" aria-label="What is missing">
          {sum.missing.map((line) => (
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

      {/* "Marked on your map" (last cash machine, clinic, tea houses) goes here once the places work passes `marked`. */}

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
        {state.phase === "incomplete" && (
          <Button full size="lg" icon="rotate" onClick={() => void pack.save()} disabled={!online && parts.map.status !== "unavailable"}>
            Try again
          </Button>
        )}
        {state.phase === "ready" && (
          <Button full size="lg" variant="secondary" icon="shield" onClick={() => void pack.check()}>
            Check again
          </Button>
        )}
        {!online && state.phase !== "ready" && <p className="t-label text-muted text-center">You are offline. What is saved stays saved.</p>}
        {started && state.phase !== "saving" && state.phase !== "checking" && (
          <Button full variant="ghost" icon="trash" onClick={() => void remove()} className="text-danger">
            Remove from this phone
          </Button>
        )}
      </div>

      {over && started && <p className="t-label text-muted">This trip is over. Removing its pack frees {formatBytes(packBytes({ tripId: trip.id, tripName: trip.name, endISO: "", state }))} on this phone.</p>}
      {kept === false && started && <p className="t-label text-muted">Saved in this browser. A browser can clear saved files when the phone runs low on space: install Orbit to your home screen, or use the Android app, to be sure it keeps them.</p>}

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

function PartRow({ part, icon, title, detail, started }: { part: PartState; icon: IconName; title: string; detail: string; started: boolean }) {
  const trouble = started ? partTrouble(part) : part.status === "unavailable" || part.status === "failed" ? partTrouble(part) : null;
  const pct = part.total ? Math.round((Math.min(part.done, part.total) / part.total) * 100) : 0;
  return (
    <div className="min-h-16 px-4 py-3.5 flex items-center gap-3">
      <span className="w-11 h-11 rounded-xl bg-gold-50 text-gold-800 flex items-center justify-center shrink-0">
        <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-label text-muted break-words">{part.status === "saved" || part.status === "none" || !trouble ? detail : trouble}</span>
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

/** For the trip menu's row: one line that says where the pack stands. */
export function packLine(state: PackState): string {
  if (state.phase === "ready") return "Ready for no signal";
  if (state.phase === "idle") return "Map, plan, tickets and contacts with no signal";
  if (state.phase === "saving" || state.phase === "checking") return "Saving…";
  const missing = (["map", "plan", "tickets", "contacts"] as PartId[]).filter((id) => !partFine(state.parts[id])).length;
  return state.phase === "paused" ? "Paused: open to carry on" : `${missing} ${missing === 1 ? "part" : "parts"} missing`;
}
