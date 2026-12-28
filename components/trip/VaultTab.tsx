"use client";

import { useEffect, useMemo, useState } from "react";
import { needsTicket } from "@/lib/bookings";
import { dayDate, fmtMonthDay, fmtTime } from "@/lib/dates";
import { formatBytes } from "@/lib/money";
import { isNative } from "@/lib/native";
import { linkDoc } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import { VAULT_CATEGORIES, type TripDoc, type VaultCategory } from "@/lib/types";
import { useTripUI, type VaultScope } from "@/lib/ui-state";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyWithToast } from "./actions";
import { DocSheet, fileKind, type DocPreset } from "./DocSheet";
import { StopPickerField } from "./StopPicker";
import { DocViewer } from "./DocViewer";
import { VaultArt } from "../ui/EmptyArt";
import { AddButton, Chips, EmptyCard, FilterPill, stopChips, TabBody, TripHeader, useStopIndex } from "./parts";
import { VAULT_STYLE, vaultCategoryLabel } from "@/lib/theme";
import { useTripData } from "./TripContext";
import { shortPlace } from "./placeName";

const KIND_STYLE = {
  PDF: "bg-well text-ink border-transparent",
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

const SCOPE_NEXT: Record<VaultScope, VaultScope> = { all: "shared", shared: "private", private: "all" };
const SCOPE_SPOKEN: Record<VaultScope, string> = { all: "Showing all documents", shared: "Showing shared documents", private: "Showing your private documents" };

/** The empty vault: what it's for, and one tap to add each kind of document. */
function VaultEmpty({ onStart }: { onStart: (p: DocPreset) => void }) {
  const starters: { label: string; hint: string; category: VaultCategory; priv?: boolean }[] = [
    { label: "Ticket / pass", hint: "Flights, trains, entry passes", category: "Tickets & Darshan" },
    { label: "Hotel voucher", hint: "Check-in and booking ID", category: "Hotels & Stays" },
    { label: "Car papers", hint: "Registration, permit, cab details", category: "Car & Road" },
    { label: "Personal ID", hint: "Private · only you see it", category: "Personal IDs", priv: true },
  ];
  return (
    <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-5 pb-5 text-center">
      <VaultArt />
      <span className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-50 text-gold-800 t-label font-semibold">
        <span className="w-1.5 h-1.5 rounded-full bg-gold-400" aria-hidden />
        Works offline · No signal needed
      </span>
      <h2 className="mt-3 t-headline text-ink">Your offline trip vault</h2>
      <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px]">Tickets, hotel vouchers, car papers and IDs, ready at every checkpoint.</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
        {starters.map((st) => (
          <button
            key={st.label}
            type="button"
            onClick={() => onStart({ category: st.category })}
            className={cn("min-h-16 p-3 rounded-2xl text-left active:scale-[0.98] transition", st.priv ? "bg-gold-50 border border-gold-200 hover:border-gold-400" : "bg-warmbg border border-line hover:border-orbit-400")}
          >
            <span className="flex items-center gap-1 t-label font-semibold text-ink">
              {st.label}
              {st.priv && <Icon name="lock" className="w-3.5 h-3.5 text-gold-800" />}
            </span>
            <span className={cn("block t-label mt-0.5", st.priv ? "text-gold-800" : "text-muted")}>{st.hint}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function VaultTab() {
  const { trip, docs, bookings, canEdit } = useTripData();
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
  // Until the check is back (files not yet on this phone are being fetched meanwhile), nothing is claimed:
  // a file counts as saved only once it is really here. It used to count as saved while still on its way.
  const checking = cached === null && fileKeys.length > 0;
  const isCached = (d: TripDoc) => !d.file || (!!cached && cached.has(d.file.blobKey));
  const cachedCount = docs.filter(isCached).length;
  const totalBytes = docs.reduce((s, d) => s + (d.file?.bytes ?? 0), 0);
  const allCached = cachedCount === docs.length;
  const needsLink = bookings.filter((b) => needsTicket(b, docs));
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
        const hay = `${d.title} ${d.code} ${d.category} ${vaultCategoryLabel(d.category)} ${d.details} ${at ? `day ${at.day} ${at.stop.place}` : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <TripHeader
        title="Vault"
        action={<AddButton onClick={() => setAdd({})} label="Add document" />}
      >
        {docs.length > 0 && (
        <div className="relative">
          <Icon name="search" className="w-4.5 h-4.5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={2.2} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tickets"
            aria-label="Search title, PNR or stop"
            className="w-full min-h-11 pl-10 pr-11 py-2 rounded-2xl bg-card border border-control text-base font-medium text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-500"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-muted hover:text-ink">
              <Icon name="x" className="w-4 h-4" />
            </button>
          )}
        </div>
        )}
      </TripHeader>

      <TabBody>
        <div className="px-3.5 pt-3 space-y-3.5">
          {/* Offline status means something once there's a document; the empty state below covers zero. */}
          {docs.length > 0 && (
            <section className="bg-card rounded-2xl p-3.5 border border-line shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="t-label text-ink truncate">
                    {checking ? `Saving ${fileKeys.length} ${fileKeys.length === 1 ? "file" : "files"} to this phone…` : allCached ? `All ${docs.length} saved offline` : `${cachedCount} of ${docs.length} saved offline`}
                    {totalBytes > 0 ? ` · ${formatBytes(totalBytes)}` : ""}
                  </p>
                  <p className="t-label text-muted">{checking ? "Stay connected until this says Ready" : allCached ? "Ready for gates with no signal" : "Open the missing ones with a connection to save them"}</p>
                </div>
                {checking ? (
                  <span role="status" className="shrink-0 px-2.5 py-1 rounded-xl bg-well text-muted border border-line t-label">Saving…</span>
                ) : allCached ? (
                  <span className="shrink-0 px-2.5 py-1 rounded-xl bg-orbit-50 text-orbit-800 border border-orbit-200 t-label inline-flex items-center gap-1">
                    <Icon name="cloudCheck" className="w-4 h-4" strokeWidth={1.9} />
                    Ready
                  </span>
                ) : (
                  <span className="shrink-0 px-2.5 py-1 rounded-xl bg-gold-50 text-gold-800 border border-gold-200 t-label">{docs.length - cachedCount} missing</span>
                )}
              </div>
              <div className="w-full h-1.5 bg-well rounded-full overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-300", allCached ? "bg-orbit-600" : "bg-orbit-600")} style={{ width: `${docs.length ? Math.round((cachedCount / docs.length) * 100) : 100}%` }} />
              </div>
              {persisted === false && docs.some((d) => d.file) && (
                <button type="button" onClick={persist} className="min-h-10 t-label font-semibold text-orbit-700 hover:underline inline-flex items-center gap-1">
                  Protect vault files from browser cleanup
                  <Icon name="chevronRight" className="w-4 h-4" />
                </button>
              )}
            </section>
          )}

          {spotlightDoc && (
            <section className="rounded-3xl p-4 text-white shadow-md bg-hero space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="t-label font-semibold text-hero-muted">Next ticket · Day {spotlightDoc.at!.day}</span>
                <span className="t-label text-hero-muted">{fmtTime(spotlightDoc.at!.stop.time)}</span>
              </div>
              <div className="min-w-0">
                <h3 className="t-title text-white line-clamp-2">{spotlightDoc.doc.title}</h3>
                <p className="t-label text-hero-muted line-clamp-2 mt-0.5">
                  {shortPlace(spotlightDoc.at!.stop.place)}
                  {spotlightDoc.doc.code ? ` · Ref ${spotlightDoc.doc.code}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setView(spotlightDoc.doc)}
                  className="flex-1 min-h-11 px-3 rounded-xl bg-white text-hero hover:bg-white/90 t-label font-semibold transition inline-flex items-center justify-center gap-1.5"
                >
                  <Icon name="ticket" className="w-4 h-4" strokeWidth={1.9} />
                  Open ticket
                </button>
                {spotlightDoc.doc.code && (
                  <button
                    type="button"
                    onClick={() => copyWithToast(spotlightDoc.doc.code)}
                    className="flex-1 min-h-11 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white t-label font-semibold transition inline-flex items-center justify-center gap-1.5"
                  >
                    <Icon name="copy" className="w-4 h-4" strokeWidth={1.9} />
                    Copy PNR
                  </button>
                )}
              </div>
            </section>
          )}

          {needsLink.length > 0 && (
            <section className="rounded-2xl bg-gold-50 border border-gold-200 overflow-hidden">
              <button type="button" onClick={() => setNeedsOpen((o) => !o)} aria-expanded={needsOpen} className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-gold-400/30 text-gold-800 flex items-center justify-center shrink-0">
                    <Icon name="link" className="w-4 h-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0">
                    <span className="block t-label font-semibold text-gold-800 truncate">{needsLink.length} booking{needsLink.length === 1 ? " needs" : "s need"} a ticket</span>
                    <span className="block t-label text-gold-800">Booked in To-do, but not saved here yet</span>
                  </span>
                </span>
                <Icon name="chevronDown" className={cn("w-4 h-4 text-gold-800 transition-transform", !needsOpen && "-rotate-90")} strokeWidth={2.4} />
              </button>
              {needsOpen && (
                <div className="px-3.5 pb-3 space-y-2 border-t border-gold-200 pt-2.5">
                  {needsLink.map((b) => {
                    const at = b.stopId ? stops.get(b.stopId) : undefined;
                    return (
                      <div key={b.id} className="bg-card rounded-xl p-2.5 border border-gold-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="t-label font-semibold text-ink line-clamp-2">{b.title}</p>
                          <p className="t-label font-semibold text-gold-800">
                            {at ? `Day ${at.day} · ${fmtMonthDay(dayDate(trip, at.day))}` : "Whole trip"} · {vaultCategoryLabel(b.category)}
                          </p>
                        </div>
                        <button type="button" onClick={() => setAdd({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className={buttonCls({ variant: "primary", size: "md", className: "shrink-0" })}>
                          Attach
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {docs.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -ml-3.5 pl-3.5 pr-4 [mask-image:linear-gradient(to_right,#000_calc(100%-1.25rem),transparent)]">
                {(["All", ...VAULT_CATEGORIES] as const).map((c) => (
                  <FilterPill key={c} active={ui.vaultCategory === c} onClick={() => setUI({ vaultCategory: c })}>
                    {c === "All" ? "All" : vaultCategoryLabel(c)}
                  </FilterPill>
                ))}
              </div>
              {/* One button instead of a row: All → Shared → Private */}
              <button
                type="button"
                onClick={() => setUI({ vaultScope: SCOPE_NEXT[ui.vaultScope] })}
                aria-label={`${SCOPE_SPOKEN[ui.vaultScope]} (${counts[ui.vaultScope]}). Tap to show ${SCOPE_SPOKEN[SCOPE_NEXT[ui.vaultScope]].toLowerCase()}`}
                className={cn(
                  "relative shrink-0 min-h-9 px-3 rounded-full border t-label font-semibold inline-flex items-center gap-1 transition before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']",
                  ui.vaultScope === "private" ? "bg-gold-50 border-gold-400 text-gold-800" : ui.vaultScope === "shared" ? "bg-orbit-50 border-orbit-200 text-orbit-700" : "bg-card border-line text-muted",
                )}
              >
                {ui.vaultScope === "private" && <Icon name="lock" className="w-3.5 h-3.5" strokeWidth={2.2} />}
                {ui.vaultScope === "all" ? "Filter" : ui.vaultScope === "shared" ? `Shared · ${counts.shared}` : `Private · ${counts.private}`}
              </button>
            </div>
          )}

          {docs.length === 0 ? (
            <VaultEmpty onStart={setAdd} />
          ) : filtered.length === 0 ? (
            <EmptyCard title="No matching documents" hint="Try clearing your search or filter." />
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
                    className="relative bg-card rounded-2xl p-3.5 border border-line shadow-xs hover:border-orbit-400 transition space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className={cn("w-10 h-10 rounded-xl border t-label font-semibold flex items-center justify-center shrink-0", KIND_STYLE[kind])}>
                        {/* A reference with no file shows what it is (ticket, hotel, car…) rather than "REF" */}
                        {kind === "REF" ? <Icon name={VAULT_STYLE[d.category]?.icon ?? "ticket"} className="w-5 h-5" strokeWidth={1.9} /> : kind}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="t-body font-semibold text-ink [overflow-wrap:anywhere]">
                            {/* The title opens the document; its tap area covers the card, under the buttons below */}
                            <button type="button" onClick={() => setView(d)} className="text-left after:absolute after:inset-0 after:rounded-2xl after:content-['']">
                              {d.title}
                            </button>
                          </h3>
                          {priv && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-gold-50 text-gold-800 t-label font-semibold inline-flex items-center gap-1">
                              <Icon name="lock" className="w-3 h-3" />
                              Private
                            </span>
                          )}
                        </div>
                        <p className="t-label text-muted mt-0.5 line-clamp-2">
                          {vaultCategoryLabel(d.category)}
                          {at ? ` · Day ${at.day} · ${shortPlace(at.stop.place)}` : ""}
                          {d.file ? ` · ${formatBytes(d.file.bytes)}` : ""}
                        </p>
                      </div>
                    </div>
                    {/* A saved file is the normal case and says nothing; only a reference to copy or a missing file adds this row */}
                    {(d.code || !isCached(d)) && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        {d.code && (
                          <button
                            type="button"
                            onClick={() => copyWithToast(d.code)}
                            aria-label={`Copy ${masked ? "reference" : d.code}`}
                            className="relative z-[1] before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] min-h-9 px-3 rounded-full bg-gold-50 hover:bg-gold-400 text-gold-800 hover:text-ongold t-label font-semibold tabular-nums inline-flex items-center gap-1.5 min-w-0 transition"
                          >
                            <span className="truncate">{masked ? maskRef(d.code) : d.code}</span>
                            <Icon name="copy" className="w-3 h-3 shrink-0" strokeWidth={2.3} />
                          </button>
                        )}
                        {priv && d.code && (
                          <button
                            type="button"
                            onClick={() =>
                              setUnmasked((s) => {
                                const n = new Set(s);
                                if (n.has(d.id)) n.delete(d.id);
                                else n.add(d.id);
                                return n;
                              })
                            }
                            className="relative z-[1] before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] min-h-9 px-2.5 rounded-full bg-orbit-50 text-orbit-700 t-label font-semibold"
                          >
                            {masked ? "Reveal" : "Mask"}
                          </button>
                        )}
                      </div>
                      {!checking && !isCached(d) && <span className="shrink-0 t-label font-semibold text-gold-800">File missing</span>}
                    </div>
                    )}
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
          onImport={
            canEdit
              ? (d) => {
                  setView(null);
                  setUI({ importDocId: d.id });
                  switchTab(trip.id, "itinerary");
                }
              : undefined
          }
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
          <span className="block t-label font-semibold text-orbit-600">{at ? "Linked Plan stop" : "Link to a Plan stop"}</span>
          <span className="block">{at ? at.stop.place : live.title}</span>
        </span>
      }
    >
      {at ? (
        <>
          <p className="t-label font-semibold text-muted -mt-2">
            Day {at.day} · {fmtMonthDay(dayDate(trip, at.day))} · {fmtTime(at.stop.time)}
            {trip.days[at.day - 1]?.stay ? ` · stay: ${trip.days[at.day - 1].stay}` : ""}
          </p>
          <Chips chips={stopChips(at.stop)} />
          <div className="space-y-2">
            <p className="t-label font-semibold text-muted">Documents for this stop</p>
            {attached.map((d) => (
              <button key={d.id} type="button" onClick={() => onOpenDoc(d)} className="w-full p-2.5 rounded-xl bg-well border border-line flex items-center justify-between gap-2 hover:border-orbit-400 transition text-left">
                <span className="min-w-0">
                  <span className="block t-label font-semibold text-ink [overflow-wrap:anywhere]">{d.title}</span>
                  <span className="block t-label text-muted">
                    {fileKind(d.file, d.category)} · {d.code || "No ref"}
                  </span>
                </span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="t-label text-muted -mt-2">Pick the stop this document is for — it shows up on that stop in the Schedule.</p>
      )}
      <div className="space-y-1.5 pt-1 border-t border-line">
        <label htmlFor="relink" className="block t-label font-semibold text-muted pt-2">
          {at ? "Change the linked stop" : "Link to a stop"}
        </label>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <StopPickerField id="relink" value={target} onChange={setTarget} />
          </div>
          <button type="button" onClick={relink} disabled={(target || null) === (live.stopId ?? null)} className={buttonCls({ variant: "primary", size: "md" })}>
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
          className="w-full py-2.5 rounded-xl bg-well hover:bg-danger-line/50 text-muted hover:text-danger t-label font-semibold transition"
        >
          Link to the whole trip instead
        </button>
      )}
    </Sheet>
  );
}
