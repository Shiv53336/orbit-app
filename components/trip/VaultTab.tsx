"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dayDate, fmtMonthDay, fmtTime } from "@/lib/dates";
import { formatBytes } from "@/lib/money";
import { isNative } from "@/lib/native";
import { linkDoc } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { VAULT_CATEGORIES, type TripDoc } from "@/lib/types";
import { useTripUI, type VaultScope } from "@/lib/ui-state";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyWithToast } from "./actions";
import { DocSheet, fileKind, type DocPreset } from "./DocSheet";
import { StopPickerField } from "./StopPicker";
import { DocViewer } from "./DocViewer";
import { Chips, EmptyCard, FilterPill, HeaderButton, IconButton, Segmented, stopChips, TabBody, TripHeader, useStopIndex } from "./parts";
import { useTripData } from "./TripContext";

const KIND_STYLE = {
  PDF: "bg-rose-50 text-rose-600 border-rose-200/70",
  IMG: "bg-sky-50 text-sky-600 border-sky-200/70",
  ID: "bg-violet-50 text-violet-600 border-violet-200/70",
  REF: "bg-slate-50 text-slate-500 border-slate-200/70",
} as const;

export function maskRef(ref: string): string {
  const clean = ref.replace(/\s+/g, "");
  if (clean.length <= 8) return ref.replace(/.(?=.{2})/g, "•");
  return `${clean.slice(0, 4)} •••• ${clean.slice(-4)}`;
}

/** Which vault files are actually on this device (IndexedDB) — the offline guarantee. */
function useCachedKeys(keys: string[]): Set<string> | null {
  const [present, setPresent] = useState<Set<string> | null>(null);
  const sig = keys.join("|");
  useEffect(() => {
    let alive = true;
    Promise.all(keys.map(async (k) => ((await repo().getBlob(k).catch(() => undefined)) ? k : null))).then((r) => alive && setPresent(new Set(r.filter(Boolean) as string[])));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return present;
}

/** Browsers may clear site storage when the disk is full unless it's marked persistent. */
function usePersisted(): [boolean | null, () => Promise<void>] {
  const [p, setP] = useState<boolean | null>(null);
  useEffect(() => {
    if (isNative() || !navigator.storage?.persisted) return;
    navigator.storage
      .persisted()
      .then(setP)
      .catch(() => undefined);
  }, []);
  const ask = async () => {
    const ok = await navigator.storage?.persist?.().catch(() => false);
    setP(!!ok);
    toast(ok ? "Vault protected — the browser won't clear it to free space" : "The browser didn't allow it — install Orbit to the home screen and try again");
  };
  return [p, ask];
}

export function VaultTab() {
  const { trip, docs, bookings } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useStopIndex();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [needsOpen, setNeedsOpen] = useState(true);
  const [unmasked, setUnmasked] = useState<Set<string>>(new Set());
  const [add, setAdd] = useState<DocPreset | null>(null);
  const [edit, setEdit] = useState<TripDoc | null>(null);
  const [view, setView] = useState<TripDoc | null>(null);
  const [stopSheet, setStopSheet] = useState<TripDoc | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [persisted, persist] = usePersisted();

  const fileKeys = useMemo(() => docs.filter((d) => d.file).map((d) => d.file!.blobKey), [docs]);
  const cached = useCachedKeys(fileKeys);
  const isCached = (d: TripDoc) => !d.file || !cached || cached.has(d.file.blobKey);
  const cachedCount = docs.filter(isCached).length;
  const totalBytes = docs.reduce((s, d) => s + (d.file?.bytes ?? 0), 0);
  const allCached = cachedCount === docs.length;
  const needsLink = bookings.filter((b) => !b.docId);

  const counts = { all: docs.length, shared: docs.filter((d) => d.visibility !== "private").length, private: docs.filter((d) => d.visibility === "private").length };
  const q = query.trim().toLowerCase();
  const filtered = docs
    .filter((d) => {
      if (ui.vaultScope === "shared" && d.visibility === "private") return false;
      if (ui.vaultScope === "private" && d.visibility !== "private") return false;
      if (ui.vaultCategory !== "All" && d.category !== ui.vaultCategory) return false;
      if (q) {
        const at = d.stopId ? stops.get(d.stopId) : undefined;
        const hay = `${d.title} ${d.code} ${d.category} ${d.details} ${at ? `day ${at.day} ${at.stop.place}` : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  const scopes: { key: VaultScope; label: string }[] = [
    { key: "all", label: `All (${counts.all})` },
    { key: "shared", label: `Shared (${counts.shared})` },
    { key: "private", label: `🔒 Private (${counts.private})` },
  ];

  return (
    <>
      <TripHeader
        align="left"
        subtitle="Document Vault"
        right={
          <>
            <IconButton
              onClick={() => {
                setSearchOpen((o) => !o);
                if (searchOpen) setQuery("");
                else setTimeout(() => searchRef.current?.focus(), 30);
              }}
              label="Search vault"
            >
              <Icon name="search" className="w-4 h-4" strokeWidth={2.3} />
            </IconButton>
            <HeaderButton onClick={() => setAdd({})}>
              <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.6} />
              <span>Add Doc</span>
            </HeaderButton>
          </>
        }
      >
        {searchOpen && (
          <div className="relative animate-fade-up [animation-duration:0.15s]">
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, PNR, or stop..."
              aria-label="Search title, PNR, or stop"
              className="w-full pl-3.5 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-base md:text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold">
                ✕
              </button>
            )}
          </div>
        )}
      </TripHeader>

      <TabBody>
        <div className="px-3.5 pt-3 space-y-3.5">
          <section className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">
                  {cachedCount} of {docs.length} Cached Offline{totalBytes > 0 ? ` • ${formatBytes(totalBytes)}` : ""}
                </p>
                <p className="text-[10px] font-semibold text-slate-500">Stored on this device for zero-signal temple gates</p>
              </div>
              {allCached ? (
                <span className="shrink-0 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-extrabold">{docs.length ? "Gate-Ready Offline ✓" : "Ready"}</span>
              ) : (
                <span className="shrink-0 px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-extrabold">{docs.length - cachedCount} missing</span>
              )}
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={cn("h-full rounded-full transition-all duration-300", allCached ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${docs.length ? Math.round((cachedCount / docs.length) * 100) : 100}%` }} />
            </div>
            {persisted === false && docs.some((d) => d.file) && (
              <button type="button" onClick={persist} className="text-[10px] font-bold text-indigo-600 hover:underline">
                Protect vault files from browser cleanup →
              </button>
            )}
          </section>

          {needsLink.length > 0 && (
            <section className="rounded-2xl bg-amber-50/90 border border-amber-200 overflow-hidden">
              <button type="button" onClick={() => setNeedsOpen((o) => !o)} aria-expanded={needsOpen} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-lg bg-amber-500/20 text-[11px] flex items-center justify-center shrink-0">🔗</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold text-amber-950 truncate">Needs Ticket Linked ({needsLink.length})</span>
                    <span className="block text-[10px] text-amber-800/80">From Itinerary → Prep bookings</span>
                  </span>
                </span>
                <Icon name="chevronDown" className={cn("w-4 h-4 text-amber-700 transition-transform", !needsOpen && "-rotate-90")} strokeWidth={2.4} />
              </button>
              {needsOpen && (
                <div className="px-3.5 pb-3 space-y-2 border-t border-amber-200/60 pt-2.5">
                  {needsLink.map((b) => {
                    const at = b.stopId ? stops.get(b.stopId) : undefined;
                    return (
                      <div key={b.id} className="bg-white rounded-xl p-2.5 border border-amber-200/80 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold text-slate-900 truncate">{b.title}</p>
                          <p className="text-[10px] font-semibold text-amber-700 truncate">
                            {at ? `Day ${at.day} • ${fmtMonthDay(dayDate(trip, at.day))}` : "Whole trip"} • {b.category}
                          </p>
                        </div>
                        <button type="button" onClick={() => setAdd({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className="shrink-0 px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-extrabold shadow-xs transition">
                          Attach
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          <section className="space-y-2">
            <Segmented options={scopes} value={ui.vaultScope} onChange={(v) => setUI({ vaultScope: v })} className="text-[10px]" />
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-3.5 px-3.5">
              {(["All", ...VAULT_CATEGORIES] as const).map((c) => (
                <FilterPill key={c} active={ui.vaultCategory === c} onClick={() => setUI({ vaultCategory: c })}>
                  {c}
                </FilterPill>
              ))}
            </div>
          </section>

          {filtered.length === 0 ? (
            <EmptyCard title={docs.length ? "No matching documents" : "Your vault is empty"} hint={docs.length ? "Try clearing filters or tap + Add Doc." : "Add tickets, hotel vouchers, car papers and IDs — they open with no signal."} />
          ) : (
            <section className="space-y-2.5">
              {filtered.map((d) => {
                const at = d.stopId ? stops.get(d.stopId) : undefined;
                const kind = fileKind(d.file, d.category);
                const priv = d.visibility === "private";
                const masked = priv && d.code && !unmasked.has(d.id);
                return (
                  <div
                    key={d.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setView(d)}
                    onKeyDown={(e) => e.key === "Enter" && setView(d)}
                    className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs hover:border-indigo-400 cursor-pointer transition space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className={cn("w-10 h-10 rounded-xl border font-extrabold text-[10px] flex items-center justify-center shrink-0", KIND_STYLE[kind])}>{kind}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-extrabold text-slate-900 leading-snug truncate">{d.title}</h3>
                          {isCached(d) ? (
                            <span className="shrink-0 text-[10px] font-extrabold text-emerald-600">Offline ✓</span>
                          ) : (
                            <span className="shrink-0 text-[10px] font-extrabold text-amber-600">File missing</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {priv ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[9px] font-extrabold">🔒 Private (Only Me)</span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[9px] font-bold">Shared</span>
                          )}
                          <span className="text-[10px] text-slate-400 font-semibold">
                            {d.category}
                            {d.file ? ` • ${formatBytes(d.file.bytes)}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1">
                        {d.code && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyWithToast(d.code);
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 text-[10px] font-bold tabular-nums flex items-center gap-1 transition"
                          >
                            <span>{masked ? maskRef(d.code) : d.code}</span>
                            <Icon name="copy" className="w-3 h-3 text-slate-400" />
                          </button>
                        )}
                        {priv && d.code && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUnmasked((s) => {
                                const n = new Set(s);
                                if (n.has(d.id)) n.delete(d.id);
                                else n.add(d.id);
                                return n;
                              });
                            }}
                            className="px-1.5 py-1 rounded-lg bg-violet-50 text-violet-700 text-[9px] font-extrabold"
                          >
                            {masked ? "Reveal" : "Mask"}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setStopSheet(d);
                        }}
                        className={cn("px-2 py-1 rounded-lg text-[10px] font-extrabold transition truncate max-w-[190px]", at ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100" : "bg-slate-100 text-slate-500 hover:text-indigo-600")}
                      >
                        {at ? `🔗 Day ${at.day} • ${at.stop.place}` : "+ Link to Stop"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      </TabBody>

      {add && <DocSheet doc={null} preset={add} onClose={() => setAdd(null)} />}
      {edit && <DocSheet doc={edit} onClose={() => setEdit(null)} />}
      {view && (
        <DocViewer
          doc={view}
          onClose={() => setView(null)}
          onOpenStop={(d) => {
            setView(null);
            setStopSheet(d);
          }}
          onEdit={(d) => {
            setView(null);
            setEdit(d);
          }}
          onImport={(d) => {
            setView(null);
            setUI({ importDocId: d.id, itinView: "schedule" });
            navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
          }}
        />
      )}
      {stopSheet && (
        <LinkedStopSheet
          doc={stopSheet}
          onClose={() => setStopSheet(null)}
          onOpenDoc={(d) => {
            setStopSheet(null);
            setView(d);
          }}
        />
      )}
    </>
  );
}

function LinkedStopSheet({ doc, onClose, onOpenDoc }: { doc: TripDoc; onClose: () => void; onOpenDoc: (d: TripDoc) => void }) {
  const { trip, docs } = useTripData();
  const stops = useStopIndex();
  const live = docs.find((d) => d.id === doc.id) ?? doc;
  const at = live.stopId ? stops.get(live.stopId) : undefined;
  const [target, setTarget] = useState(live.stopId ?? "");
  const attached = at ? docs.filter((d) => d.stopId === at.stop.id) : [];

  async function relink() {
    await linkDoc(trip, live, target || null);
    const to = target ? stops.get(target) : undefined;
    toast(to ? `Linked to Day ${to.day} • ${to.stop.place} ✓` : "Unlinked — moved to General Trip");
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">{at ? "Linked Itinerary Stop" : "Link to Itinerary"}</span>
          <span className="block">{at ? at.stop.place : live.title}</span>
        </span>
      }
    >
      {at ? (
        <>
          <p className="text-[11px] font-semibold text-slate-500 -mt-2">
            Day {at.day} • {fmtMonthDay(dayDate(trip, at.day))} • {fmtTime(at.stop.time)}
            {trip.days[at.day - 1]?.stay ? ` • 🏨 ${trip.days[at.day - 1].stay}` : ""}
          </p>
          <Chips chips={stopChips(at.stop)} />
          <div className="space-y-2">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Documents Attached to This Stop</p>
            {attached.map((d) => (
              <button key={d.id} type="button" onClick={() => onOpenDoc(d)} className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 hover:border-indigo-400 transition text-left">
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900 truncate">{d.title}</span>
                  <span className="block text-[10px] text-slate-500">
                    {fileKind(d.file, d.category)} • {d.code || "No ref"}
                  </span>
                </span>
                <span className="text-[10px] font-extrabold text-indigo-600 shrink-0">View →</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-[11px] text-slate-500 -mt-2">Pick the stop this document is for — it shows up on that stop in the Schedule.</p>
      )}
      <div className="space-y-1.5 pt-1 border-t border-slate-100">
        <label htmlFor="relink" className="block text-[10px] font-bold uppercase text-slate-400 pt-2">
          {at ? "Change Linked Stop" : "Link to Stop"}
        </label>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <StopPickerField id="relink" value={target} onChange={setTarget} />
          </div>
          <button type="button" onClick={relink} disabled={(target || null) === (live.stopId ?? null)} className="px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold transition">
            Save
          </button>
        </div>
      </div>
      {at && (
        <button
          type="button"
          onClick={async () => {
            await linkDoc(trip, live, null);
            toast("Unlinked — moved to General Trip");
            onClose();
          }}
          className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-xs font-bold transition"
        >
          Unlink from Stop (Move to General Trip)
        </button>
      )}
    </Sheet>
  );
}
