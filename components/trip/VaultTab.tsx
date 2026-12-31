"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { isNative } from "@/lib/native";
import { nextPaper, stopOf, walletOrder } from "@/lib/papers";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import { vaultCategoryLabel } from "@/lib/theme";
import type { TripDoc, VaultCategory } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { PaperButton, PaperHead, PaperRow } from "../paper";
import { Icon } from "../ui/Icon";
import { reducedMotion } from "../ui/motion";
import { toast } from "../ui/Toast";
import { toHeading, useKeepPlace } from "../ui/useKeepPlace";
import { DocSheet, type DocPreset } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { AddButton, TabBody, TripHeader } from "./parts";
import "./todo/todo.css";
import { useTripData } from "./TripContext";
import { useShownStops } from "./useShownStops";
import { FindPapers } from "./vault/FindPapers";
import { LinkedStopSheet } from "./vault/LinkedStopSheet";
import { MissingTickets } from "./vault/MissingTickets";
import { NextPaperTicket, QuietTicket } from "./vault/NextPaperTicket";
import { Wallet } from "./vault/Wallet";
import "./vault/vault.css";

/** Which vault files are actually on this device (IndexedDB): the offline guarantee. */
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
    toast(ok ? "Protected. The browser won't clear your papers to free space" : "The browser said no. Add Orbit to your home screen and try again");
  };
  return [p, ask];
}

/** One tap to add each kind of paper most trips have */
const STARTERS: { label: string; category: VaultCategory }[] = [
  { label: "Train tickets", category: "Tickets & Darshan" },
  { label: "Flight tickets", category: "Tickets & Darshan" },
  { label: "Hotel booking", category: "Hotels & Stays" },
  { label: "ID card", category: "Personal IDs" },
  { label: "Car papers", category: "Car & Road" },
  { label: "Travel insurance", category: "Other" },
];

/** With more papers than this the search and the kinds are open from the start; fewer are quicker to look through */
const MANY = 8;

/** The trip's papers: the one needed next on the ticket, and the rest in a wallet. All of it works with no signal. */
export function VaultTab() {
  const { trip, docs, canEdit } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useShownStops();
  const now = useNow(60_000);
  const [query, setQuery] = useState("");
  const filtering = ui.vaultScope !== "all" || ui.vaultCategory !== "All";
  const [findOpen, setFindOpen] = useState<boolean | null>(null);
  const wallet = useRef<HTMLElement>(null);
  // Opened by a tap: the search comes up under the bar with the cursor in it, so what it finds is on the screen
  useEffect(() => {
    if (!findOpen) return;
    wallet.current?.querySelector<HTMLInputElement>("input[type=search]")?.focus({ preventScroll: true });
    wallet.current?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [findOpen]);
  const [add, setAdd] = useState<DocPreset | null>(null);
  const [edit, setEdit] = useState<TripDoc | null>(null);
  const [view, setView] = useState<TripDoc | null>(null);
  const [stopSheet, setStopSheet] = useState<TripDoc | null>(null);
  const [persisted, persist] = usePersisted();
  // A line in Notifications about one paper opens that one, once the papers are here
  useEffect(() => {
    const d = ui.openDoc && docs.find((x) => x.id === ui.openDoc);
    if (!d) return;
    setView(d);
    setUI({ openDoc: null });
  }, [ui.openDoc, docs, setUI]);

  const fileKeys = useMemo(() => docs.filter((d) => d.file).map((d) => d.file!.blobKey), [docs]);
  const cached = useCachedKeys(fileKeys);
  // Until the check is back (files not yet on this phone are being fetched meanwhile), nothing is claimed:
  // a file counts as saved only once it is really here. It used to count as saved while still on its way.
  const checking = cached === null && fileKeys.length > 0;
  const isHere = (d: TripDoc) => !d.file || checking || !!cached?.has(d.file.blobKey);
  const missing = checking ? 0 : docs.filter((d) => !isHere(d)).length;
  const n = docs.length;
  // A paper that was deleted takes its row along: a screen reader goes to the page's heading, which says how many are left
  useKeepPlace(n, toHeading);
  const papers = (x: number) => `${x} ${x === 1 ? "paper" : "papers"}`;
  const heading = !n ? "Nothing here yet" : checking ? papers(n) : missing ? `${n - missing} of ${papers(n)} safe` : `${papers(n)} safe`;
  const sub = checking ? "Saving to this phone" : missing ? `${missing} not on this phone yet` : "Works with no internet";

  const next = useMemo(() => nextPaper(trip, docs, stops, now), [trip, docs, stops, now]);
  const linkedSome = docs.some((d) => !!stopOf(d, stops));

  const find = findOpen ?? (n > MANY || filtering);
  const q = find ? query.trim().toLowerCase() : "";
  const looking = !!q || filtering;
  // The next paper is on the ticket already, so it only joins the wallet when someone is looking for a paper
  const inWallet = walletOrder(trip, docs, stops, now).filter((d) => {
    if (!looking) return d.id !== next?.doc.id;
    if (ui.vaultScope === "shared" && d.visibility === "private") return false;
    if (ui.vaultScope === "private" && d.visibility !== "private") return false;
    if (ui.vaultCategory !== "All" && d.category !== ui.vaultCategory) return false;
    if (!q) return true;
    const at = d.stopId ? stops.get(d.stopId) : undefined;
    const hay = `${d.title} ${d.code} ${d.code.replace(/\s+/g, "")} ${d.category} ${vaultCategoryLabel(d.category)} ${d.details} ${at ? `day ${at.day} ${at.stop.place} ${at.stop.placeEn ?? ""}` : ""}`.toLowerCase();
    return hay.includes(q);
  });
  function stopLooking() {
    setQuery("");
    setUI({ vaultScope: "all", vaultCategory: "All" });
  }

  // Nobody needs a train ticket any more
  const over = tripPhase(trip, now).phase === "done";

  return (
    <>
      <TabBody>
        <TripHeader title="Vault" bar="Vault" pill={trip.name} heading={<span className="td-big">{heading}</span>} sub={sub} people={false} action={<AddButton onClick={() => setAdd({})} label="Add a paper" />} />
        {!n ? (
          <QuietTicket title="Keep your papers close" note={over ? "This trip is over. Papers you want to keep from it can go here." : "Tickets, hotel bookings and IDs, ready to show even with no signal."} action={over ? "Add a paper" : "Add the first one"} onAdd={() => setAdd({})} />
        ) : next ? (
          <NextPaperTicket key={next.doc.id} next={next} now={now} here={isHere(next.doc)} onShow={setView} />
        ) : linkedSome ? (
          <QuietTicket title="No tickets left to show" note="Your other papers are below." action="Add a ticket" onAdd={() => setAdd({})} />
        ) : (
          <QuietTicket title="No ticket to show next" note="Link a paper to a stop on the plan, and it comes up here when you need it." action="Add a ticket" onAdd={() => setAdd({})} />
        )}

        <MissingTickets stops={stops} now={now} onAdd={(b) => setAdd({ title: b.title, category: b.category, stopId: b.stopId && stops.has(b.stopId) ? b.stopId : null, day: b.day, bookingId: b.id })} />

        {!n && !over && (
          <>
            <div className="td-sec">
              <PaperHead title="Good to keep here" />
            </div>
            <div className="td-sug">
              {STARTERS.map((st) => (
                <button key={st.label} type="button" onClick={() => setAdd({ title: st.label, category: st.category })}>
                  <Icon name="plus" className="w-[17px] h-[17px]" strokeWidth={1.9} />
                  {st.label}
                </button>
              ))}
            </div>
          </>
        )}

        {(n > 1 || (n === 1 && !next)) && (
          <section ref={wallet} aria-label="In your wallet" className="vt-wallet">
            <div className="vt-sec">
              <PaperHead
                title="In your wallet"
                side={
                  <button
                    type="button"
                    aria-expanded={find}
                    onClick={() => {
                      if (find) stopLooking();
                      setFindOpen(!find);
                    }}
                    className="vt-find-btn"
                  >
                    <Icon name={find ? "x" : "search"} className="w-[18px] h-[18px]" strokeWidth={2} />
                    {find ? "Close search" : "Search"}
                  </button>
                }
              />
            </div>
            {find && <FindPapers docs={docs} query={query} onQuery={setQuery} category={ui.vaultCategory} onCategory={(c) => setUI({ vaultCategory: c })} scope={ui.vaultScope} onScope={(s) => setUI({ vaultScope: s })} />}
            {inWallet.length ? (
              <Wallet docs={inWallet} stops={stops} now={now} isHere={isHere} saved={{ checking, files: fileKeys.length, missing, bytes: docs.reduce((s, d) => s + (d.file?.bytes ?? 0), 0) }} onOpen={setView} />
            ) : (
              <div className="pp-card vt-nothing">
                <p className="t-title">No paper matches</p>
                <PaperButton onClick={stopLooking} className="mt-3">
                  Show all of them
                </PaperButton>
              </div>
            )}
          </section>
        )}
        {persisted === false && fileKeys.length > 0 && (
          <div className="vt-end">
            <PaperRow onClick={() => void persist()}>Protect these files from browser cleanup</PaperRow>
          </div>
        )}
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
