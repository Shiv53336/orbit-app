"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { Chips, EmptyCard, FilterPill, HeaderButton, Segmented, stopChips, TabBody, TripHeader, useStopIndex } from "./parts";
import { VAULT_STYLE } from "@/lib/theme";
import { useTripData } from "./TripContext";

const KIND_STYLE = {
  PDF: "bg-[#f6e3da] dark:bg-rose-500/15 text-[#8a3a1f] dark:text-rose-300 border-transparent",
  IMG: "bg-orbit-50 text-orbit-700 border-transparent",
  ID: "bg-hero text-gold-400 border-transparent",
  REF: "bg-orbit-50 text-orbit-700 border-transparent",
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
  const [query, setQuery] = useState("");
  const [needsOpen, setNeedsOpen] = useState(true);
  const [unmasked, setUnmasked] = useState<Set<string>>(new Set());
  const [add, setAdd] = useState<DocPreset | null>(null);
  const [edit, setEdit] = useState<TripDoc | null>(null);
  const [view, setView] = useState<TripDoc | null>(null);
  const [stopSheet, setStopSheet] = useState<TripDoc | null>(null);
  const [persisted, persist] = usePersisted();

  const fileKeys = useMemo(() => docs.filter((d) => d.file).map((d) => d.file!.blobKey), [docs]);
  const cached = useCachedKeys(fileKeys);
  const isCached = (d: TripDoc) => !d.file || !cached || cached.has(d.file.blobKey);
  const cachedCount = docs.filter(isCached).length;
  const totalBytes = docs.reduce((s, d) => s + (d.file?.bytes ?? 0), 0);
  const allCached = cachedCount === docs.length;
  const needsLink = bookings.filter((b) => !b.docId);
  const spotlightDoc = useMemo(() => {
    const linked = docs
      .map((d) => ({ doc: d, at: d.stopId ? stops.get(d.stopId) : undefined }))
      .filter((x) => x.at && !x.at.stop.done)
      .sort((a, b) => (a.at!.day - b.at!.day) || a.at!.stop.time.localeCompare(b.at!.stop.time));
    return linked[0] ?? null;
  }, [docs, stops]);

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

  const scopes: { key: VaultScope; label: ReactNode }[] = [
    { key: "all", label: `All · ${counts.all}` },
    { key: "shared", label: `Shared · ${counts.shared}` },
    {
      key: "private",
      label: (
        <>
          <Icon name="lock" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
          Private · {counts.private}
        </>
      ),
    },
  ];

  return (
    <>
      <TripHeader
        title="Vault"
        meta="Tickets, stays and IDs. Opens offline."
        action={
          <HeaderButton onClick={() => setAdd({})}>
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
            <span>Add document</span>
          </HeaderButton>
        }
      >
        <div className="relative">
          <Icon name="search" className="w-4.5 h-4.5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={2.2} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, PNR or stop"
            aria-label="Search title, PNR or stop"
            className="w-full min-h-11 pl-10 pr-11 py-2 rounded-2xl bg-card border border-line text-base font-medium text-ink placeholder:text-muted focus:outline-none focus:border-orbit-500"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-muted hover:text-ink">
              <Icon name="x" className="w-4 h-4" />
            </button>
          )}
        </div>
      </TripHeader>

      <TabBody>
        <div className="px-3.5 pt-3 space-y-3.5">
          {/* Offline status means something once there's a document; the empty state below covers zero. */}
          {docs.length > 0 && (
            <section className="bg-card rounded-2xl p-3.5 border border-line shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="t-label text-ink truncate">
                    {allCached ? `All ${docs.length} saved offline` : `${cachedCount} of ${docs.length} saved offline`}
                    {totalBytes > 0 ? ` · ${formatBytes(totalBytes)}` : ""}
                  </p>
                  <p className="t-caption font-medium text-muted">Ready for gates with no signal</p>
                </div>
                {allCached ? (
                  <span className="shrink-0 px-2.5 py-1 rounded-xl bg-orbit-50 text-orbit-800 border border-orbit-200 t-caption inline-flex items-center gap-1">
                    <Icon name="cloudCheck" className="w-4 h-4" strokeWidth={1.9} />
                    Ready
                  </span>
                ) : (
                  <span className="shrink-0 px-2.5 py-1 rounded-xl bg-terracotta-50 text-terracotta-700 border border-terracotta-200 t-caption">{docs.length - cachedCount} missing</span>
                )}
              </div>
              <div className="w-full h-1.5 bg-well rounded-full overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-300", allCached ? "bg-orbit-600" : "bg-terracotta-600")} style={{ width: `${docs.length ? Math.round((cachedCount / docs.length) * 100) : 100}%` }} />
              </div>
              {persisted === false && docs.some((d) => d.file) && (
                <button type="button" onClick={persist} className="min-h-10 t-label font-bold text-orbit-700 hover:underline inline-flex items-center gap-1">
                  Protect vault files from browser cleanup
                  <Icon name="chevronRight" className="w-4 h-4" />
                </button>
              )}
            </section>
          )}

          {spotlightDoc && (
            <section className="rounded-3xl p-4 text-white shadow-md bg-hero space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="t-eyebrow text-hero-muted">Next ticket · Day {spotlightDoc.at!.day}</span>
                <span className="t-caption text-hero-muted">{fmtTime(spotlightDoc.at!.stop.time)}</span>
              </div>
              <div className="min-w-0">
                <h3 className="t-title font-extrabold text-white line-clamp-2">{spotlightDoc.doc.title}</h3>
                <p className="t-label font-medium text-hero-muted truncate mt-0.5">
                  {spotlightDoc.at!.stop.place}
                  {spotlightDoc.doc.code ? ` · Ref ${spotlightDoc.doc.code}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setView(spotlightDoc.doc)}
                  className="flex-1 min-h-11 px-3 rounded-xl bg-white text-hero hover:bg-white/90 t-label font-bold transition inline-flex items-center justify-center gap-1.5"
                >
                  <Icon name="ticket" className="w-4 h-4" strokeWidth={1.9} />
                  Open ticket
                </button>
                {spotlightDoc.doc.code && (
                  <button
                    type="button"
                    onClick={() => copyWithToast(spotlightDoc.doc.code)}
                    className="flex-1 min-h-11 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white t-label font-bold transition inline-flex items-center justify-center gap-1.5"
                  >
                    <Icon name="copy" className="w-4 h-4" strokeWidth={1.9} />
                    Copy PNR
                  </button>
                )}
              </div>
            </section>
          )}

          {needsLink.length > 0 && (
            <section className="rounded-2xl bg-gold-50 dark:bg-amber-500/15 border border-gold-200 dark:border-amber-500/30 overflow-hidden">
              <button type="button" onClick={() => setNeedsOpen((o) => !o)} aria-expanded={needsOpen} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-gold-400/30 text-gold-800 dark:text-amber-200 flex items-center justify-center shrink-0">
                    <Icon name="link" className="w-4 h-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold text-gold-800 dark:text-amber-200 truncate">{needsLink.length} booking{needsLink.length === 1 ? " needs" : "s need"} a ticket</span>
                    <span className="block text-xs text-gold-800 dark:text-amber-200/80">From your Plan → To-do bookings</span>
                  </span>
                </span>
                <Icon name="chevronDown" className={cn("w-4 h-4 text-gold-800 transition-transform", !needsOpen && "-rotate-90")} strokeWidth={2.4} />
              </button>
              {needsOpen && (
                <div className="px-3.5 pb-3 space-y-2 border-t border-gold-200 dark:border-amber-500/30 pt-2.5">
                  {needsLink.map((b) => {
                    const at = b.stopId ? stops.get(b.stopId) : undefined;
                    return (
                      <div key={b.id} className="bg-card rounded-xl p-2.5 border border-gold-200 dark:border-amber-500/30 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-ink truncate">{b.title}</p>
                          <p className="text-xs font-semibold text-gold-800 truncate">
                            {at ? `Day ${at.day} · ${fmtMonthDay(dayDate(trip, at.day))}` : "Whole trip"} · {b.category}
                          </p>
                        </div>
                        <button type="button" onClick={() => setAdd({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className="shrink-0 min-h-10 px-3.5 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white t-label font-bold shadow-xs transition">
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
            <Segmented options={scopes} value={ui.vaultScope} onChange={(v) => setUI({ vaultScope: v })} />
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
                    className="bg-card rounded-2xl p-3.5 border border-line shadow-xs hover:border-orbit-400 cursor-pointer transition space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className={cn("w-10 h-10 rounded-xl border font-extrabold text-xs flex items-center justify-center shrink-0", KIND_STYLE[kind])}>
                        {/* A reference with no file shows what it is (ticket, hotel, car…) rather than "REF" */}
                        {kind === "REF" ? <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-5 h-5" strokeWidth={1.9} /> : kind}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="t-label font-extrabold text-ink leading-snug line-clamp-2">{d.title}</h3>
                          {isCached(d) ? (
                            <span className="shrink-0 text-xs font-bold text-orbit-600 inline-flex items-center gap-1">
                              <Icon name="cloudCheck" className="w-3.5 h-3.5" />
                              Saved offline
                            </span>
                          ) : (
                            <span className="shrink-0 text-xs font-bold text-gold-800 dark:text-amber-300">File missing</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {priv ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-hero text-gold-400 t-caption inline-flex items-center gap-1">
                              <Icon name="lock" className="w-3 h-3" />
                              Private
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-md bg-well text-muted t-caption font-medium">Shared</span>
                          )}
                          <span className="text-xs text-muted font-semibold">
                            {d.category}
                            {d.file ? ` · ${formatBytes(d.file.bytes)}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-line">
                      <div className="flex items-center gap-1">
                        {d.code && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyWithToast(d.code);
                            }}
                            className="min-h-9 px-2.5 py-1 rounded-lg bg-well hover:bg-orbit-50 text-ink text-xs font-bold tabular-nums flex items-center gap-1 transition"
                          >
                            <span>{masked ? maskRef(d.code) : d.code}</span>
                            <Icon name="copy" className="w-3 h-3 text-muted" />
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
                            className="px-1.5 py-1 rounded-lg bg-orbit-50 text-orbit-700 t-caption"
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
                        className={cn("min-h-9 px-2.5 rounded-lg text-xs font-extrabold transition truncate max-w-[220px]", at ? "bg-orbit-50 text-orbit-700 hover:bg-orbit-100" : "bg-well text-muted hover:text-orbit-600")}
                      >
                        {at ? (
                          <>
                            <Icon name="link" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                            Day {at.day} · {at.stop.place}
                          </>
                        ) : (
                          "+ Link to a stop"
                        )}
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
            setUI({ importDocId: d.id });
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
    toast(to ? `Linked to Day ${to.day} · ${to.stop.place}` : "Linked to the whole trip");
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block t-eyebrow text-orbit-600">{at ? "Linked Plan stop" : "Link to a Plan stop"}</span>
          <span className="block">{at ? at.stop.place : live.title}</span>
        </span>
      }
    >
      {at ? (
        <>
          <p className="text-xs font-semibold text-muted -mt-2">
            Day {at.day} · {fmtMonthDay(dayDate(trip, at.day))} · {fmtTime(at.stop.time)}
            {trip.days[at.day - 1]?.stay ? ` · stay: ${trip.days[at.day - 1].stay}` : ""}
          </p>
          <Chips chips={stopChips(at.stop)} />
          <div className="space-y-2">
            <p className="t-eyebrow text-muted">Documents for this stop</p>
            {attached.map((d) => (
              <button key={d.id} type="button" onClick={() => onOpenDoc(d)} className="w-full p-2.5 rounded-xl bg-well border border-line flex items-center justify-between gap-2 hover:border-orbit-400 transition text-left">
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-ink truncate">{d.title}</span>
                  <span className="block text-xs text-muted">
                    {fileKind(d.file, d.category)} · {d.code || "No ref"}
                  </span>
                </span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-xs text-muted -mt-2">Pick the stop this document is for — it shows up on that stop in the Schedule.</p>
      )}
      <div className="space-y-1.5 pt-1 border-t border-line">
        <label htmlFor="relink" className="block t-eyebrow text-muted pt-2">
          {at ? "Change the linked stop" : "Link to a stop"}
        </label>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <StopPickerField id="relink" value={target} onChange={setTarget} />
          </div>
          <button type="button" onClick={relink} disabled={(target || null) === (live.stopId ?? null)} className="px-3.5 rounded-xl bg-orbit-600 hover:bg-orbit-700 disabled:opacity-40 text-white text-xs font-extrabold transition">
            Save
          </button>
        </div>
      </div>
      {at && (
        <button
          type="button"
          onClick={async () => {
            await linkDoc(trip, live, null);
            toast("Linked to the whole trip");
            onClose();
          }}
          className="w-full py-2.5 rounded-xl bg-well hover:bg-rose-50 text-muted hover:text-rose-600 text-xs font-bold transition"
        >
          Link to the whole trip instead
        </button>
      )}
    </Sheet>
  );
}
