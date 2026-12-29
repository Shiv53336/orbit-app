"use client";

import { useMemo, useRef, useState } from "react";
import { guests, payState, travellers } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { toISODate } from "@/lib/dates";
import { namesCsv } from "@/lib/groups/nameList";
import { twinNotes } from "@/lib/groups/twins";
import { useNow } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import { findsPerson } from "@/lib/names";
import { saveFile } from "@/lib/native";
import { fileStem } from "@/lib/pay/export";
import { LONG_LIST, idsMissing, recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { PageAction, PaperButton, PaperPage, People, Ticket } from "../paper";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { paperOf } from "@/lib/paperAsked";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { reducedMotion, useFlip } from "../ui/motion";
import { LinkHints } from "./Linking";
import { SearchBox } from "./People";
import { AddPeople } from "./people/AddPeople";
import { AskSheet } from "./people/AskSheet";
import { LeadersPage } from "./leaders/LeadersPage";
import { TripLeaders } from "./leaders/LeadSheet";
import { FIRST_ROWS, Face, MenuLine, SheetTitle, SoftButton, datesOf, many, nameLine, useSentLog } from "./people/parts";
import { PaperSheet } from "./people/PaperSheet";
import { saveRecord, undoing, useLatest } from "./people/records";
import { outgoing, sendInvite, useDevice, useDialCountries, useShares } from "./share";
import { TravellerPage } from "./TravellerPage";

export type Show = "all" | "in" | "out" | "owes" | "ids";
/** Part of the list, from the menu or from the screen that opened this one */
type Only = Extract<Show, "in" | "out" | "owes">;
type Open = null | "add" | "ask" | "invite" | "menu" | "only" | "leads" | "leaders" | "paper";

/**
 * Everyone on the agency's list: whose photo ID has come in, who is in the app, and one page for each of them.
 * The travellers here are the clients. Tour leaders are the agency's own people: they stand in a small group of
 * their own, are not counted, and nobody asks them for an ID or for money.
 */
export function TravellersPage({ start, onClose }: { start: Show; onClose: () => void }) {
  const { trip, user } = useTripData();
  const live = useLatest(trip);
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const now = useNow(60_000);
  const asked = useSentLog(trip.id, "id");
  const invited = useSentLog(trip.id, "invite");
  const [only, setOnly] = useState<Only | null>(start === "in" || start === "out" || start === "owes" ? start : null);
  const [tab, setTab] = useState<"miss" | "every">(only ? "every" : "miss");
  const [viewing, setViewing] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [whole, setWhole] = useState(false);
  const [query, setQuery] = useState("");
  /** IDs just ticked off, while their rows slide away */
  const [going, setGoing] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const all = useMemo(() => guests(trip), [trip]);
  const leaders = useMemo(() => travellers(trip).filter((m) => !all.includes(m)).sort((a, b) => a.name.localeCompare(b.name)), [trip, all]);
  const missing = useMemo(() => idsMissing(trip), [trip]);
  const twins = useMemo(() => twinNotes(trip, travellers(trip)), [trip]);
  const { joined, out } = guestsJoined(trip);
  const noId = new Set(missing.map((m) => m.id));
  const pay = useMemo(() => (trip.pay ? payState(trip, toISODate(now)) : null), [trip, now]);
  const owing = useMemo(() => new Map([...(pay?.overdue ?? []), ...(pay?.pending ?? [])].map((r) => [r.member.id, r])), [pay]);
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");

  /** What each of them sends: a photo ID, a passport or a consent form */
  const paper = paperOf(trip);
  const none = all.length === 0;
  const every = !none && missing.length === 0;
  const showing = every || none ? "every" : tab;
  const group: Record<Only, { label: string; list: Member[]; empty: string }> = {
    out: { label: "Not joined yet", list: out, empty: "Everyone has joined." },
    in: { label: "Joined", list: all.filter((m) => m.userId), empty: "Nobody has joined yet." },
    owes: { label: "Still to pay", list: all.filter((m) => owing.has(m.id)), empty: "Nobody owes anything." },
  };
  const from = only ? group[only].list : all;
  const list = useMemo(() => {
    const fits = (m: Member) => findsPerson(query, m.name, recordOf(trip, m.id).phone);
    return showing === "miss" ? missing.filter(fits) : [...from].sort((a, b) => a.name.localeCompare(b.name)).filter(fits);
  }, [showing, missing, from, query, trip]);
  const rows = whole || query ? list : list.slice(0, FIRST_ROWS);
  const searches = showing === "miss" ? missing.length > LONG_LIST : all.length > FIRST_ROWS;
  const crew = showing === "every" && !only ? leaders.filter((m) => findsPerson(query, m.name, recordOf(trip, m.id).phone)) : [];
  useFlip(box, [rows.map((m) => m.id).join()], `${showing}|${only}|${query}|${whole}`);

  function go(next: "miss" | "every") {
    setTab(next);
    setWhole(false);
    setQuery("");
    setOnly(null);
  }

  /** Ticked off in the list: the row says so, slides away, and can be put back. */
  function received(m: Member) {
    if (going.includes(m.id)) return;
    const save = () => {
      setGoing((g) => g.filter((id) => id !== m.id));
      void saveRecord(live.current, m.id, { idReceived: true }).then((step) => step && toast(`${m.name}: ${paper.one} is in`, { label: "Undo", run: undoing(trip.id, [step]) }));
    };
    if (reducedMotion()) return save();
    setGoing((g) => [...g, m.id]);
    setTimeout(save, 520);
  }

  async function saveList() {
    const r = await saveFile(new Blob([namesCsv(trip)], { type: "text/csv;charset=utf-8" }), `${fileStem(trip.name)}-travellers.csv`, `${trip.name}: travellers`);
    if (r === "failed") toastError("Couldn't save the list");
    else if (r === "downloaded") toast("List saved. Names only.");
  }

  const pick = (what: Open) => () => setOpen(what);
  const show = (o: Only | null) => () => {
    setOnly(o);
    setTab("every");
    setWhole(false);
    setQuery("");
    setOpen(null);
  };

  /** What stands under a name in the full list */
  function under(m: Member): string {
    const phone = recordOf(trip, m.id).phone;
    return [m.userId ? "Joined" : ((only === "out" && invited.words(m.id, now)) || "Not joined yet"), twins.get(m.id) ?? (/\d{3}/.test(query) ? phone : "")].filter(Boolean).join(", ");
  }

  return (
    <>
      <PaperPage
        className="tv-page ag-page"
        title="Travellers"
        backLabel="Back to Manage"
        onClose={onClose}
        trip={trip}
        pill={<span className="truncate max-w-[70vw]">{trip.name}</span>}
        heading={none ? "Nobody yet" : many(all.length, "traveller")}
        sub={datesOf(trip)}
        side={none ? undefined : <People trip={trip} />}
        action={none ? undefined : <PageAction label="Add travellers" onClick={pick("add")}>Add</PageAction>}
        onMenu={pick("menu")}
        menuLabel="More for travellers"
      >
        <Ticket
          live
          label="Where the group stands"
          stub={
            <div className="pp-acts">
              {none ? (
                <PaperButton tone="gold" icon={shares ? "chat" : "copy"} onClick={() => void sendInvite(trip, device)}>
                  {shares ? "Send invite" : "Copy invite"}
                </PaperButton>
              ) : every ? (
                <PaperButton tone="gold" icon="download" onClick={() => void saveList()}>
                  Save the list
                </PaperButton>
              ) : (
                <PaperButton tone="gold" icon="chat" onClick={pick("ask")} aria-label={`Ask ${many(missing.length, "person", "people")} for their ${paper.one}`}>
                  Ask {missing.length}
                </PaperButton>
              )}
              <PaperButton icon="plus" onClick={pick("add")}>
                {none ? "Add names" : "Add traveller"}
              </PaperButton>
            </div>
          }
        >
          {none ? (
            <>
              <h2 className="tv-h">Who is coming?</h2>
              <p className="pp-note">Send the invite and people add themselves, or add their names here.</p>
            </>
          ) : every ? (
            <div className="tv-sq">
              <i aria-hidden>
                <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
              </i>
              <div>
                <h2 className="tv-h">Every {paper.one} is in</h2>
                <p className="pp-note">{joined < all.length ? `${joined} of ${all.length} have joined.` : all.length === 1 ? "They have joined." : `All ${all.length} travellers have joined.`}</p>
              </div>
            </div>
          ) : (
            <dl className="tv-two">
              <div>
                <dt>{paper.More}</dt>
                <dd>
                  <b className="tv-neg">{missing.length}</b>
                  <small>still missing</small>
                </dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>
                  <b className={joined ? "tv-pos" : "tv-nil"}>{joined}</b>
                  <small>of {many(all.length, "traveller")}</small>
                </dd>
              </div>
            </dl>
          )}
        </Ticket>

        {!none && (
          <div>
            <div className="tv-hints">
              <LinkHints />
            </div>
            {!every && (
              <div className="tv-tabs">
                <div role="group" aria-label="Which travellers" className="pp-tabs">
                  <button type="button" aria-pressed={showing === "miss"} onClick={() => go("miss")}>
                    Missing, {missing.length}
                  </button>
                  <button type="button" aria-pressed={showing === "every"} onClick={() => go("every")}>
                    Everyone, {all.length}
                  </button>
                </div>
              </div>
            )}
            {showing === "miss" && (
              <p className="tv-line pt-2">Tap Received when it comes in</p>
            )}
            {searches && (
              <div className={cn("px-4", every ? "pt-5" : "pt-2")}>
                <SearchBox value={query} onChange={setQuery} label={showing === "miss" ? `Find one of ${missing.length} travellers whose ${paper.one} is missing` : `Find one of ${all.length} travellers by name or number`} placeholder="Find a traveller" />
              </div>
            )}
            {showing === "every" && only && (
              <div className="tv-line pt-2">
                <span>
                  {group[only].label}, {group[only].list.length}
                </span>
                <button type="button" onClick={show(null)} className="min-h-11 px-1 font-bold text-orbit-600">
                  Show everyone
                </button>
              </div>
            )}
            {rows.length > 0 ? (
              <div ref={box} className={cn("pp-card tv-box", showing === "every" && !only && "mt-3.5", every && !query && all.length <= FIRST_ROWS && "mt-5")}>
                {rows.map((m) =>
                  showing === "miss" ? (
                    <div key={m.id} data-flip={m.id} className={cn("tv-row", going.includes(m.id) && "tv-gone [transition-delay:0.3s]")}>
                      <button type="button" onClick={() => setViewing(m.id)} className="tv-who">
                        <Face name={m.name} />
                        <span>
                          <b className="tv-name">{m.name}</b>
                          <span className="tv-sub">{[asked.words(m.id, now) ?? (m.userId ? "Not asked yet" : "Not joined yet"), twins.get(m.id)].filter(Boolean).join(", ")}</span>
                        </span>
                      </button>
                      <SoftButton ok={going.includes(m.id)} onClick={() => received(m)} aria-label={`${paper.One} of ${m.name} received`}>
                        {going.includes(m.id) ? "In" : "Received"}
                      </SoftButton>
                    </div>
                  ) : only === "out" ? (
                    <div key={m.id} data-flip={m.id} className="tv-row">
                      <button type="button" onClick={() => setViewing(m.id)} className="tv-who">
                        <Face name={m.name} />
                        <span>
                          <b className="tv-name">{m.name}</b>
                          <span className="tv-sub">{under(m)}</span>
                        </span>
                      </button>
                      <InviteButton m={m} way={outgoing(recordOf(trip, m.id).phone, "", countries, device).way} onSend={() => void sendInvite(trip, device, recordOf(trip, m.id).phone, countries).then((went) => invited.mark(m.id, went))} />
                    </div>
                  ) : (
                    <button key={m.id} data-flip={m.id} type="button" onClick={() => setViewing(m.id)} className="tv-ex">
                      <Face name={m.name} large />
                      <span>
                        <b className="tv-name">{m.name}</b>
                        <span className="tv-sub">{under(m)}</span>
                      </span>
                      {only === "owes" ? (
                        <span className={cn("tv-end", owing.get(m.id)?.late ? "tv-neg" : "text-gold-800")}>
                          {fmt(owing.get(m.id)?.owes ?? 0)}
                          <br />
                          {owing.get(m.id)?.late ? "overdue" : "to pay"}
                        </span>
                      ) : (
                        <span className={cn("tv-end tv-end-id", noId.has(m.id) ? "tv-neg" : "tv-pos")}>{noId.has(m.id) ? `${paper.One} missing` : `${paper.One} in`}</span>
                      )}
                    </button>
                  ),
                )}
                {rows.length < list.length && (
                  <button type="button" onClick={() => setWhole(true)} className="tv-more">
                    Show {list.length - rows.length} more
                  </button>
                )}
              </div>
            ) : (
              !crew.length && <p className="tv-line pt-4">{query ? "Nobody here by that name." : only ? group[only].empty : "Nobody here yet."}</p>
            )}
          </div>
        )}
        {crew.length > 0 && (
          <section aria-labelledby="tv-crew">
            <h2 id="tv-crew" className="tv-crew">
              Tour leaders, {crew.length}
            </h2>
            <div className="pp-card tv-box">
              {crew.map((m) => (
                <button key={m.id} type="button" onClick={() => setViewing(m.id)} className="tv-ex">
                  <Face name={m.name} large />
                  <span>
                    <b className="tv-name">{m.name}</b>
                    <span className="tv-sub">{under(m)}</span>
                  </span>
                  <Icon name="chevronRight" className="w-5 h-5 shrink-0 text-muted" strokeWidth={1.9} />
                </button>
              ))}
            </div>
          </section>
        )}
        <p className="tv-foot">Only your agency and its tour leaders see this. Orbit never keeps the {paper.one} itself, only that it came in.</p>
      </PaperPage>

      {viewing && <TravellerPage memberId={viewing} onClose={() => setViewing(null)} asked={asked} />}
      {open === "add" && <AddPeople onClose={pick(null)} />}
      {open === "ask" && <AskSheet what="id" list={missing} log={asked} onClose={pick(null)} />}
      {open === "invite" && <AskSheet what="invite" list={out} log={invited} onClose={pick(null)} />}
      {open === "menu" && (
        <Sheet open onClose={pick(null)} title={<SheetTitle>Travellers</SheetTitle>}>
          <div className="tv-menu">
            <MenuLine icon={shares ? "chat" : "copy"} onClick={() => (setOpen(null), void sendInvite(trip, device))}>
              {shares ? "Send the invite again" : "Copy the invite"}
            </MenuLine>
            {out.length > 0 && (
              <MenuLine icon="users" onClick={pick("invite")} note={`${out.length} not joined yet`}>
                Remind who has not joined
              </MenuLine>
            )}
            <MenuLine icon="flag" onClick={pick("leads")} note={leaders.length ? nameLine(leaders.map((m) => m.name)) : "Nobody chosen yet"}>
              Tour leaders
            </MenuLine>
            {trip.agency?.ownerId === user.id && (
              <MenuLine icon="idCard" onClick={pick("paper")} note={paper.One}>
                What you ask them for
              </MenuLine>
            )}
            {!none && (
              <MenuLine icon="download" onClick={() => (setOpen(null), void saveList())} note="Names only, for a hotel or a bus">
                Save the list
              </MenuLine>
            )}
            {!none && (
              <MenuLine icon="search" onClick={pick("only")} note={`Joined, not joined${pay ? ", still to pay" : ""}`}>
                Show only some
              </MenuLine>
            )}
          </div>
        </Sheet>
      )}
      {open === "paper" && <PaperSheet onClose={pick(null)} />}
      {open === "leads" && <TripLeaders onAll={trip.agency?.ownerId === user.id ? pick("leaders") : undefined} onClose={pick(null)} />}
      {open === "leaders" && <LeadersPage user={user} onClose={pick(null)} backLabel="Back to Travellers" />}
      {open === "only" && (
        <Sheet open onClose={pick(null)} title={<SheetTitle>Show only</SheetTitle>}>
          <div className="tv-menu">
            <MenuLine icon="users" onClick={show(null)}>
              Everyone, {all.length}
            </MenuLine>
            {!every && (
              <MenuLine icon="idCard" onClick={() => (go("miss"), setOpen(null))}>
                {paper.One} missing, {missing.length}
              </MenuLine>
            )}
            {(["in", "out", ...(pay ? (["owes"] as const) : [])] as const).map((k) => (
              <MenuLine key={k} icon={k === "in" ? "check" : k === "out" ? "clock" : "wallet"} onClick={show(k)}>
                {group[k].label}, {group[k].list.length}
              </MenuLine>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Their own chat when the number says where it is from; else the share sheet, or a copy on a computer: the word says which. */
function InviteButton({ m, way, onSend }: { m: Member; way: "whatsapp" | "share" | "copy"; onSend: () => void }) {
  return (
    <SoftButton onClick={onSend} aria-label={way === "copy" ? `Copy the invite for ${m.name}` : `Send ${m.name} the invite`}>
      {way === "copy" ? "Copy invite" : "Remind"}
    </SoftButton>
  );
}
