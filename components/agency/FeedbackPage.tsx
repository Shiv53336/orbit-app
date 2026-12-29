"use client";

/** What travellers said after the trip, for the agency and its tour leaders. The form a traveller fills in is in ./feedback/FeedbackForm. */
import { useEffect, useMemo, useRef, useState } from "react";
import { feedbackOpen, feedbackSummary, type FeedbackKey } from "@/lib/agency";
import { fmtSpan, hasDates, tripEndISO, tripPhase } from "@/lib/dates";
import { answersOf, bestReview, feedbackCsv, lastAnswerDay, leadersOf, LOW, type Answer } from "@/lib/feedback";
import { keepReply, readReplies, replied } from "@/lib/feedbackReplies";
import { useNow } from "@/lib/hooks";
import { greetName } from "@/lib/names";
import { saveFile } from "@/lib/native";
import { fileStem } from "@/lib/pay/export";
import { PaperButton, PaperPage, Ticket, useTripPicture } from "../paper";
import { useTripData } from "../trip/TripContext";
import { sendInvite, useDevice } from "./share";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AskSheet, type Asked } from "./feedback/AskSheet";
import { FeedbackForm } from "./feedback/FeedbackForm";
import { Postcard, PostcardView } from "./feedback/Postcard";
import { RowSheet } from "./feedback/RowSheet";
import { StarRow } from "./feedback/stars";

export { FeedbackForm };

/** How many postcards, and how many unhappy travellers, are shown before "Show more" */
const FIRST = 3;
/** A question scoring under this is the one to look at first, and its bar says so */
const WEAK = 4.3;

const ROWS: { key: FeedbackKey; label: string; pic: string }[] = [
  { key: "stay", label: "Stay", pic: "/art/m-room.jpg" },
  { key: "food", label: "Food", pic: "/art/s-thali.jpg" },
  { key: "leader", label: "Tour leader", pic: "/art/m-lead.jpg" },
];

export function FeedbackSheet({ onClose, onCopy }: { onClose: () => void; onCopy?: () => void }) {
  const { trip } = useTripData();
  const now = useNow(60_000);
  const device = useDevice();
  const picture = useTripPicture(trip);
  const s = useMemo(() => feedbackSummary(trip), [trip]);
  const { list, waiting, noApp } = useMemo(() => answersOf(trip), [trip]);
  const [asked, setAsked] = useState<Asked>({});
  const [replies, setReplies] = useState(() => readReplies(trip.id));
  /** Who had been written to when the page opened: they go last, and nobody moves while the page is open */
  const [before] = useState(replies);
  const words = useShowMore();
  const unhappy = useShowMore();
  const [open, setOpen] = useState<null | "ask" | "menu" | "form">(null);
  const [row, setRow] = useState<FeedbackKey | null>(null);
  const [reading, setReading] = useState<{ id: string; list: Answer[] } | null>(null);

  const end = tripEndISO(trip);
  const phase = tripPhase(trip, now).phase;
  const taking = feedbackOpen(trip, now);
  const over = phase === "done" && !taking;
  const last = lastAnswerDay(trip);
  const canAsk = taking && waiting.length > 0;
  const said = list.filter((a) => a.f.text.trim());
  const sad = list.filter((a) => a.f.overall <= LOW).sort((a, b) => Number(replied(before, a.member.id, a.f)) - Number(replied(before, b.member.id, b.f)) || a.f.overall - b.f.overall || b.f.at - a.f.at);
  const best = bestReview(list);
  const leaders = leadersOf(trip);
  const rows = ROWS.map((r) => ({ ...r, ...(r.key === "leader" && leaders.length === 1 ? { label: greetName(leaders[0].name), note: "Tour leader" } : { note: "" }), avg: s.avg[r.key] }));
  const weak = rows.filter((r) => r.avg > 0).sort((a, b) => a.avg - b.avg)[0];
  const picked = rows.find((r) => r.key === row);

  /** Before and Next go through what people wrote; someone who only gave stars is read on their own */
  const read = (a: Answer) => setReading({ id: a.member.id, list: a.f.text.trim() ? said : [a] });
  /** From the unhappy ones they go through all of those, with words or without */
  const readSad = (a: Answer) => (sad.length > 1 ? setReading({ id: a.member.id, list: sad }) : read(a));

  async function save() {
    setOpen(null);
    const file = new Blob([feedbackCsv(trip)], { type: "text/csv;charset=utf-8" });
    const r = await saveFile(file, `${fileStem(trip.name)}-feedback.csv`, `${trip.name}: feedback`);
    if (r === "failed") toastError("Couldn't save the file");
    else if (r === "downloaded") toast("Answers saved as a file");
  }

  const total = list.length + waiting.length;
  const formButton = (
    <PaperButton onClick={() => setOpen("form")}>
      <Eye />
      {canAsk ? "See the form" : "See what they fill in"}
    </PaperButton>
  );
  /** Asked on the last day, but nobody was in the app to be asked */
  const nobodyIn = waiting.length === 0 && noApp.length > 0 && !list.length;
  const inviteButton = nobodyIn && taking && (
    <PaperButton tone="gold" icon="users" onClick={() => void sendInvite(trip, device)}>
      Invite travellers
    </PaperButton>
  );
  const askButton = canAsk && (
    <PaperButton tone="gold" icon="chat" onClick={() => setOpen("ask")}>
      Ask {waiting.length}
    </PaperButton>
  );
  const again = onCopy && !canAsk && (
    <PaperButton tone={best ? "line" : "gold"} icon="copy" onClick={onCopy}>
      Copy this trip
    </PaperButton>
  );

  return (
    <PaperPage
      className="ag-page"
      title="Feedback"
      backLabel="Back to Manage"
      onClose={onClose}
      onMenu={() => setOpen("menu")}
      menuLabel="More for feedback"
      picture={picture}
      pill="Feedback"
      heading={<span className="line-clamp-2">{trip.name}</span>}
      sub={hasDates(trip) ? `${phase === "done" ? "Ended" : "Ends"} ${fmtSpan(end, end)}` : "No dates yet"}
    >
      {list.length === 0 ? (
        <Ticket label="Answers" live stub={<div className="pp-acts fb-acts">{askButton}{inviteButton}{formButton}</div>}>
          <h2 className="pp-tk-title !mt-0">{over && !nobodyIn ? "Nobody answered" : "No answers yet"}</h2>
          <p className="pp-note">
            {over
              ? nobodyIn
                ? "Nobody on this trip was in Orbit, so nobody could answer."
                : `They could answer until ${fmtSpan(last, last)}.`
              : nobodyIn
                ? taking
                  ? `Nobody was asked: no traveller is in Orbit yet. Whoever joins can answer until ${fmtSpan(last, last)}.`
                  : `No traveller is in Orbit yet. Whoever has joined by the last day is asked then.`
              : taking
                ? `They ${phase === "done" ? `were asked on ${fmtSpan(end, end)}` : "are asked from today"}, and can answer until ${fmtSpan(last, last)}.`
                : `${waiting.length === 0 ? "Travellers are" : noApp.length ? `The ${waiting.length} in the app ${waiting.length === 1 ? "is" : "are"}` : waiting.length === 1 ? "Your traveller is" : `All ${waiting.length} travellers are`} asked on ${hasDates(trip) ? `${fmtSpan(end, end)}, ` : ""}the last day.`}
          </p>
        </Ticket>
      ) : (
        <>
          <Ticket
            label="Answers"
            live
            stub={
              canAsk || best || again ? (
                <div className="pp-acts fb-acts">
                  {askButton}
                  {best && (
                    <PaperButton tone={canAsk ? "line" : "gold"} icon="share" onClick={() => read(best)}>
                      Share a review
                    </PaperButton>
                  )}
                  {again}
                </div>
              ) : undefined
            }
          >
            <div className="fb-big">
              <b>{s.avg.overall.toFixed(1)}</b>
              <div>
                <StarRow value={s.avg.overall} size={27} />
                <p className="pp-note">
                  {waiting.length ? `${list.length} of ${total} answered` : total === 1 ? "1 answered" : noApp.length ? `All ${total} in Orbit answered` : `All ${total} answered`}
                  {over && waiting.length ? `. Closed on ${fmtSpan(last, last)}` : ""}
                  {noApp.length > 0 && `. ${noApp.length === 1 ? "1 more is" : `${noApp.length} more are`} not in Orbit, so they were not asked`}
                </p>
              </div>
            </div>
          </Ticket>

          {sad.length > 0 && (
            <section ref={unhappy.box} aria-label="Not happy">
              {(unhappy.all ? sad : sad.slice(0, FIRST)).map((a) => {
                const done = replied(replies, a.member.id, a.f);
                return (
                  <div key={a.member.id} className={cn("fb-sad", done && "fb-sad-ok")}>
                    <span>
                      <b>{done ? `You replied to ${a.who}` : `${a.who} was not happy`}</b>
                      <small>
                        {a.f.overall} star{a.f.overall === 1 ? "" : "s"}
                      </small>
                    </span>
                    <button type="button" className="fb-soft" onClick={() => readSad(a)} aria-label={`Read ${a.who}'s answer`}>
                      Read it
                    </button>
                  </div>
                );
              })}
              {!unhappy.all && sad.length > FIRST && (
                <button type="button" className="fb-more" onClick={unhappy.show} aria-label={`Show ${sad.length - FIRST} more who were not happy`}>
                  Show {sad.length - FIRST} more
                </button>
              )}
            </section>
          )}

          <section aria-label="What they rated" className="pp-card fb-box">
            {rows.map((r) => (
              <button key={r.key} type="button" className="fb-row" onClick={() => setRow(r.key)} disabled={!r.avg}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.pic} alt="" width={48} height={48} />
                <span>
                  <b>
                    {r.label}
                    {r.note && <small> {r.note}</small>}
                  </b>
                  <i className={cn("fb-bar", r.key === weak?.key && r.avg < WEAK && "fb-bar-low")} aria-hidden>
                    <u style={{ width: `${(r.avg / 5) * 100}%` }} />
                  </i>
                </span>
                <em>
                  {r.avg ? r.avg.toFixed(1) : "–"}
                  <span className="sr-only">{r.avg ? " out of 5" : "No ratings"}</span>
                </em>
              </button>
            ))}
          </section>

          {said.length > 0 && (
            <section ref={words.box} aria-labelledby="fb-said">
              <div className="fb-sec">
                <h2 id="fb-said">In their words</h2>
              </div>
              <div className="fb-cards">
                {(words.all ? said : said.slice(0, FIRST)).map((a) => (
                  <Postcard key={a.member.id} answer={a} picture={picture} onOpen={() => read(a)} />
                ))}
              </div>
              {!words.all && said.length > FIRST && (
                <button type="button" className="fb-more" onClick={words.show} aria-label={`Show ${said.length - FIRST} more postcards`}>
                  Show {said.length - FIRST} more
                </button>
              )}
            </section>
          )}
        </>
      )}
      <p className="fb-end">Only you and your tour leaders see this.</p>

      {open === "menu" && (
        <Sheet open onClose={() => setOpen(null)} title="Feedback">
          <div>
            <Option eye onClick={() => setOpen("form")}>
              See the form travellers fill in
            </Option>
            {list.length > 0 && (
              <Option icon="download" onClick={() => void save()}>
                Save all answers
              </Option>
            )}
            {onCopy && (
              <Option icon="copy" onClick={onCopy}>
                Copy this trip
              </Option>
            )}
          </div>
        </Sheet>
      )}
      {open === "form" && <FeedbackForm look onClose={() => setOpen(null)} />}
      {open === "ask" && <AskSheet waiting={waiting} noApp={noApp.length} asked={asked} onAsked={(id, how) => setAsked((x) => ({ ...x, [id]: how }))} onClose={() => setOpen(null)} />}
      {picked && !reading && (
        <RowSheet title={`${picked.label}, ${picked.avg.toFixed(1)}`} field={picked.key} list={list} picture={picture} onOpen={(a) => setReading({ id: a.member.id, list: said })} onClose={() => setRow(null)} />
      )}
      {reading && <PostcardView start={reading.id} list={reading.list.flatMap((x) => list.find((y) => y.member.id === x.member.id) ?? [])} picture={picture} replied={(a) => replied(replies, a.member.id, a.f)} onReplied={(a) => setReplies(keepReply(trip.id, a.member.id, Date.now()))} onClose={() => setReading(null)} />}
    </PaperPage>
  );
}

/**
 * "Show 19 more": the rest comes in under what is there, so nothing on the screen moves, and the keyboard goes on
 * from the first new one (the button it was on is gone).
 */
function useShowMore() {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!all || !asked.current) return;
    asked.current = false;
    box.current?.querySelectorAll<HTMLElement>("button")[FIRST]?.focus({ preventScroll: true });
  }, [all]);
  return {
    all,
    box,
    show: () => {
      asked.current = true;
      setAll(true);
    },
  };
}

/** Not in ui/Icon yet: an eye, for "see what they see" */
function Eye() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 shrink-0">
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Option({ icon, eye, onClick, children }: { icon?: IconName; eye?: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className="fb-opt" onClick={onClick}>
      {eye && <Eye />}
      {icon && <Icon name={icon} className="w-5 h-5 shrink-0" strokeWidth={1.9} />}
      {children}
    </button>
  );
}
