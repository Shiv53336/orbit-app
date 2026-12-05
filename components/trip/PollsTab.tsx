"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { fmtTime } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { ideasInPoll, pollDraft, type PollDraft } from "@/lib/ideas";
import { newId } from "@/lib/ids";
import { applyPin, castVote, closesLabel, leaders, nudgeText, pinPlan, pinText, pollState, tally, undoPin, voterIds, votersFor, type PinPlan } from "@/lib/polls";
import { repo } from "@/lib/repo";
import { navigate, inviteLink } from "@/lib/router";
import { POLL_CATEGORY_STYLE } from "@/lib/theme";
import { POLL_CATEGORIES, type Poll, type PollCategory, type PollNote, type Trip } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { IdeaSheet, IdeasBoard, PromoteSheet } from "./IdeasView";
import { EmptyCard, FilterPill, HeaderButton, Segmented, TabBody, TripHeader } from "./parts";
import { parsePick, StopPickerField, type StopPick } from "./StopPicker";
import { memberName, useTripData } from "./TripContext";

/** "Day 2 · Tirupati Check-in", "Day 2 — whole day", or null when the poll isn't linked. */
function linkLabel(trip: Trip, poll: Poll): string | null {
  if (!poll.day || poll.day > trip.days.length) return null;
  const stop = poll.stopId ? trip.days[poll.day - 1].stops.find((s) => s.id === poll.stopId) : undefined;
  return stop ? `Day ${poll.day} · ${stop.place}` : `Day ${poll.day} — whole day`;
}

type SheetState =
  | { kind: "new"; draft?: PollDraft }
  | { kind: "lock"; pollId: string }
  | { kind: "nudge"; pollId: string }
  | { kind: "idea"; ideaId?: string }
  | { kind: "promote"; ideaId: string }
  | null;

export function PollsTab() {
  const { trip, polls, pollNotes, ideas } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const now = useNow(30_000).getTime();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const showIdeas = ui.pollsView === "ideas";

  const { active, decided } = useMemo(() => {
    const byNew = [...polls].sort((a, b) => b.createdAt - a.createdAt);
    return {
      active: byNew.filter((p) => !p.decision),
      decided: byNew.filter((p) => p.decision).sort((a, b) => (b.decision?.at ?? 0) - (a.decision?.at ?? 0)),
    };
  }, [polls]);
  const list = ui.pollFilter === "active" ? active : ui.pollFilter === "decided" ? decided : [...active, ...decided];
  const sheetPoll = sheet && (sheet.kind === "lock" || sheet.kind === "nudge") ? polls.find((p) => p.id === sheet.pollId) : undefined;
  const sheetIdea = sheet && (sheet.kind === "idea" || sheet.kind === "promote") && sheet.ideaId ? ideas.find((i) => i.id === sheet.ideaId) : undefined;

  // "View Poll" on an idea: switch to the poll and scroll it into view
  useEffect(() => {
    if (!flash || showIdeas) return;
    const t = setTimeout(() => document.getElementById(`poll-${flash}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
    const off = setTimeout(() => setFlash(null), 1800);
    return () => {
      clearTimeout(t);
      clearTimeout(off);
    };
  }, [flash, showIdeas]);

  function openPoll(pollId: string) {
    const p = polls.find((x) => x.id === pollId);
    if (!p) return;
    setUI({ pollsView: "polls", pollFilter: p.decision ? "decided" : "active" });
    setFlash(pollId);
  }

  function makePoll(ideaId: string) {
    const idea = ideas.find((i) => i.id === ideaId);
    if (!idea) return;
    const open = polls.filter((p) => !p.decision).map((p) => p.id);
    setSheet({ kind: "new", draft: pollDraft(idea, ideas, trip.days, (id) => memberName(trip, id), open) });
  }

  return (
    <>
      <TripHeader
        title="Polls"
        meta={showIdeas ? "Shared wishlist — vote, then add the winners to a day" : `${trip.members.length} member${trip.members.length === 1 ? "" : "s"} vote on stays, food and timings`}
        action={
          showIdeas ? (
            <HeaderButton onClick={() => setSheet({ kind: "idea" })}>
              <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
              <span>Add idea</span>
            </HeaderButton>
          ) : (
            <HeaderButton onClick={() => setSheet({ kind: "new" })}>
              <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
              <span>New poll</span>
            </HeaderButton>
          )
        }
      >
        <Segmented
          value={ui.pollsView}
          onChange={(v) => setUI({ pollsView: v })}
          options={[
            { key: "polls", label: `Polls · ${polls.length}` },
            { key: "ideas", label: `Ideas · ${ideas.length}` },
          ]}
        />
      </TripHeader>

      <TabBody className="px-3.5 pt-3 space-y-3.5">
        {showIdeas ? (
          <IdeasBoard
            onAdd={() => setSheet({ kind: "idea" })}
            onEdit={(id) => setSheet({ kind: "idea", ideaId: id })}
            onPromote={(id) => setSheet({ kind: "promote", ideaId: id })}
            onMakePoll={makePoll}
            onOpenPoll={openPoll}
          />
        ) : (
          <>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5" role="group" aria-label="Filter polls">
              <FilterPill active={ui.pollFilter === "active"} onClick={() => setUI({ pollFilter: "active" })}>
                Active · {active.length}
              </FilterPill>
              <FilterPill active={ui.pollFilter === "decided"} onClick={() => setUI({ pollFilter: "decided" })}>
                Decided · {decided.length}
              </FilterPill>
              <FilterPill active={ui.pollFilter === "all"} onClick={() => setUI({ pollFilter: "all" })}>
                All · {polls.length}
              </FilterPill>
            </div>
            {list.length ? (
              list.map((p) => (
                <PollCard
                  key={p.id}
                  poll={p}
                  notes={pollNotes.filter((n) => n.pollId === p.id)}
                  now={now}
                  highlight={flash === p.id}
                  onLock={() => setSheet({ kind: "lock", pollId: p.id })}
                  onNudge={() => setSheet({ kind: "nudge", pollId: p.id })}
                />
              ))
            ) : (
              <EmptyCard
                title={ui.pollFilter === "decided" ? "No decisions yet" : ui.pollFilter === "active" ? "No open polls" : "No polls yet"}
                hint="Tap New Poll to settle stays, food stops and timings with a quick group vote — or turn a wishlist idea into one."
              />
            )}
          </>
        )}
      </TabBody>

      {sheet?.kind === "new" && (
        <NewPollSheet
          draft={sheet.draft}
          onClose={() => setSheet(null)}
          onCreated={async (poll, notify) => {
            if (sheet.draft) for (const i of ideasInPoll(poll, ideas, sheet.draft.ideaIds)) await repo().update(trip.id, "ideas", i.id, { pollId: poll.id });
            setUI({ pollsView: "polls", pollFilter: "active" });
            setSheet(notify ? { kind: "nudge", pollId: poll.id } : null);
          }}
        />
      )}
      {sheet?.kind === "lock" && sheetPoll && <LockSheet poll={sheetPoll} onClose={() => setSheet(null)} />}
      {sheet?.kind === "nudge" && sheetPoll && <NudgeSheet poll={sheetPoll} onClose={() => setSheet(null)} />}
      {sheet?.kind === "idea" && (!sheet.ideaId || sheetIdea) && <IdeaSheet idea={sheetIdea} onClose={() => setSheet(null)} />}
      {sheet?.kind === "promote" && sheetIdea && <PromoteSheet idea={sheetIdea} onClose={() => setSheet(null)} />}
    </>
  );
}

function fmtNoteTime(ts: number): string {
  const d = new Date(ts);
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const today = new Date().toDateString() === d.toDateString();
  return today ? fmtTime(hhmm) : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${fmtTime(hhmm)}`;
}

function PollCard({ poll, notes, now, highlight, onLock, onNudge }: { poll: Poll; notes: PollNote[]; now: number; highlight?: boolean; onLock: () => void; onNudge: () => void }) {
  const { trip, me, user, isOwner } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const [whoOpen, setWhoOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [draft, setDraft] = useState("");

  const state = pollState(poll, now);
  const decided = state === "decided";
  const style = POLL_CATEGORY_STYLE[poll.category] ?? POLL_CATEGORY_STYLE.Other;
  const voters = voterIds(poll, trip.members);
  const counts = tally(poll, trip.members);
  const waiting = trip.members.filter((m) => !voters.includes(m.id));
  const link = linkLabel(trip, poll);
  const closes = closesLabel(poll, now);
  const canManage = isOwner || poll.createdBy === user.id;
  const sortedNotes = [...notes].sort((a, b) => a.createdAt - b.createdAt);

  async function vote(optionId: string) {
    if (decided) return toast(isOwner ? "Poll is decided — tap Reopen to change votes" : "This poll is decided");
    if (state === "closed") return toast("Voting closed — waiting for the admin to lock");
    await repo().update(trip.id, "polls", poll.id, { votes: castVote(poll, me.id, optionId) });
  }

  async function reopen() {
    const pin = poll.decision?.pin ?? null;
    const restored = pin ? undoPin(trip.days, pin) : null;
    if (restored) await repo().updateTrip(trip.id, { days: restored });
    await repo().update(trip.id, "polls", poll.id, { decision: null });
    toast(restored ? "Poll reopened · schedule change undone" : pin ? "Poll reopened · schedule kept (it was edited since)" : "Poll reopened for voting");
  }

  async function remove() {
    const ok = await confirmAction({
      title: "Delete this poll?",
      message: `"${poll.question}" and its ${notes.length} note${notes.length === 1 ? "" : "s"} are removed for everyone. The schedule stays as it is.`,
      confirmLabel: "Delete Poll",
      danger: true,
    });
    if (!ok) return;
    await repo().remove(trip.id, "polls", poll.id);
    for (const n of notes) await repo().remove(trip.id, "pollNotes", n.id);
    toast("Poll deleted");
  }

  async function sendNote(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || decided) return;
    await repo().add(trip.id, "pollNotes", { id: newId(), tripId: trip.id, pollId: poll.id, memberId: me.id, text, createdAt: Date.now(), createdBy: user.id });
    setDraft("");
  }

  function openStop() {
    if (!poll.day) return;
    setUI({ itinView: "schedule", day: poll.day });
    navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
  }

  return (
    <article
      id={`poll-${poll.id}`}
      className={cn("bg-card rounded-3xl p-4 border shadow-xs space-y-3 animate-fade-up [animation-duration:0.2s] scroll-mt-3 transition-shadow", highlight ? "border-orbit-400 ring-4 ring-orbit-500/20" : "border-line")}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("px-2 py-0.5 rounded-lg t-caption", style.chip)}>
            <Icon name={style.icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
            {poll.category}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-well text-muted t-caption font-medium">{poll.multi ? "Pick any" : "Pick one"}</span>
        </div>
        <span className="flex items-center gap-1.5">
          {decided ? (
            <span className="px-2.5 py-0.5 rounded-full bg-orbit-50 text-orbit-700 border border-orbit-200 t-caption inline-flex items-center gap-1">
              <Icon name="lock" className="w-3.5 h-3.5" />
              Decided
            </span>
          ) : (
            <span className={cn("t-caption tabular-nums", state === "closed" ? "text-terracotta-700" : "text-muted")}>
              {voters.length} of {trip.members.length} voted{closes ? ` · ${closes}` : ""}
            </span>
          )}
          {canManage && (
            <button type="button" onClick={remove} aria-label="Delete poll" title="Delete poll" className="w-10 h-10 -mr-2 -my-2 rounded-lg text-muted hover:text-rose-600 flex items-center justify-center">
              <Icon name="trash" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </button>
          )}
        </span>
      </div>

      <div className="space-y-1.5">
        <h2 className="t-title text-ink leading-snug">{poll.question}</h2>
        {(link || poll.decision?.pin) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {link && (
              <button type="button" onClick={openStop} className="px-2 py-0.5 rounded-lg bg-orbit-50 hover:bg-orbit-100 text-orbit-700 t-caption transition max-w-full truncate">
                <Icon name="link" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {link}
              </button>
            )}
            {poll.decision?.pin && <span className="px-2 py-0.5 rounded-lg bg-orbit-50 text-orbit-700 t-caption">{pinText(poll.decision.pin, trip)}</span>}
          </div>
        )}
      </div>

      <div className="space-y-2">
        {poll.options.map((o, i) => {
          const mine = (poll.votes[me.id] ?? []).includes(o.id);
          const winner = poll.decision?.optionId === o.id;
          const who = votersFor(poll, o.id, trip.members);
          const { count, pct } = counts[i];
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => vote(o.id)}
              aria-pressed={mine}
              className={cn(
                "relative w-full text-left rounded-2xl p-3 border overflow-hidden transition",
                winner ? "border-emerald-500 bg-emerald-50/40 dark:bg-emerald-500/10" : mine ? "border-orbit-500 bg-orbit-50/60" : "border-line bg-well/60 hover:border-orbit-400",
              )}
            >
              <span className={cn("absolute inset-y-0 left-0 transition-all duration-300 pointer-events-none", winner ? "bg-emerald-500/15" : mine ? "bg-orbit-500/15" : "bg-well")} style={{ width: `${pct}%` }} aria-hidden />
              <span className="relative flex items-start justify-between gap-2">
                <span className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={cn(
                      "mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center border-2 transition",
                      poll.multi ? "rounded-md" : "rounded-full",
                      winner ? "bg-emerald-500 border-emerald-500 text-white" : mine ? "bg-orbit-600 border-orbit-600 text-white" : "border-muted/40",
                    )}
                    aria-hidden
                  >
                    {(mine || winner) && <Icon name="check" className="w-2.5 h-2.5" strokeWidth={3.5} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block t-label text-ink leading-snug">
                      {o.text}
                      {winner && <Icon name="trophy" className="w-3.5 h-3.5 inline-block align-[-2px] ml-1 text-amber-600" />}
                    </span>
                    {o.note && <span className="block t-caption font-medium text-muted mt-0.5">{o.note}</span>}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className={cn("block t-label tabular-nums", winner ? "text-emerald-600 dark:text-emerald-400" : mine ? "text-orbit-700" : "text-ink")}>{pct}%</span>
                  <span className="block t-caption font-medium text-muted tabular-nums">
                    {count} {count === 1 ? "vote" : "votes"}
                  </span>
                </span>
              </span>
              {who.length > 0 && (
                <span className="relative flex items-center gap-1 mt-2 pl-6 min-w-0">
                  <span className="flex -space-x-1 shrink-0">
                    {who.map((id) => {
                      const m = trip.members.find((x) => x.id === id)!;
                      return <Avatar key={id} member={m} className="w-5 h-5 text-xs" ring />;
                    })}
                  </span>
                  <span className="t-caption font-medium text-muted ml-1 truncate">{who.map((id) => memberName(trip, id)).join(", ")}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {whoOpen && (
        <div className="rounded-2xl p-3 bg-well border border-line space-y-2 t-label animate-fade-up [animation-duration:0.15s]">
          <div className="flex items-start justify-between gap-3">
            <span className="text-ink shrink-0">
              Voted ({voters.length}/{trip.members.length})
            </span>
            <span className="t-caption text-orbit-700 text-right">{voters.map((id) => memberName(trip, id)).join(", ") || "None yet"}</span>
          </div>
          <div className="flex items-start justify-between gap-3 pt-1.5 border-t border-line">
            <span className="text-muted shrink-0">Waiting on</span>
            <span className={cn("t-caption text-right", waiting.length ? "text-terracotta-700" : "text-orbit-700")}>{waiting.length ? waiting.map((m) => m.name).join(", ") : "Everyone voted"}</span>
          </div>
        </div>
      )}

      {notesOpen && (
        <div className="rounded-2xl bg-well border border-line p-3 space-y-2.5 animate-fade-up [animation-duration:0.15s]">
          {sortedNotes.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar">
              {sortedNotes.map((n) => (
                <div key={n.id} className="bg-card rounded-xl p-2.5 border border-line space-y-0.5">
                  <p className="t-caption text-ink">
                    {n.memberId === me.id ? "You" : memberName(trip, n.memberId)} <span className="font-medium text-muted">• {fmtNoteTime(n.createdAt)}</span>
                  </p>
                  <p className="t-label font-medium text-ink leading-snug break-words">{n.text}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted text-center">No notes yet — add parking, prices or a reason for your pick.</p>
          )}
          {decided ? (
            <div className="px-3 py-2 rounded-xl bg-well text-muted text-xs font-bold text-center inline-flex w-full items-center justify-center gap-1.5">
              <Icon name="lock" className="w-3.5 h-3.5" />
              Notes are closed — the decision is locked
            </div>
          ) : (
            <form onSubmit={sendNote} className="flex items-center gap-1.5">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200} placeholder="Add a note..." aria-label="Add a note" className={cn(inputCls, "flex-1 min-w-0 py-2 bg-card")} />
              <button type="submit" disabled={!draft.trim()} className="min-h-11 px-4 rounded-xl bg-orbit-600 hover:bg-orbit-700 disabled:opacity-40 text-white text-xs font-bold shrink-0 transition">
                Send
              </button>
            </form>
          )}
        </div>
      )}

      <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setWhoOpen((v) => !v)} aria-expanded={whoOpen} className="min-h-10 t-label text-ink hover:text-orbit-600 transition inline-flex items-center gap-1">
            {whoOpen ? "Hide voters" : "Who voted"}
            <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", whoOpen && "rotate-180")} />
          </button>
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            aria-expanded={notesOpen}
            className="min-h-10 px-3 rounded-lg bg-well hover:bg-orbit-50 text-ink hover:text-orbit-700 t-label transition inline-flex items-center gap-1.5"
          >
            <Icon name="chat" className="w-4 h-4" strokeWidth={1.9} />
            {notes.length} {notes.length === 1 ? "note" : "notes"}
            <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", notesOpen && "rotate-180")} />
          </button>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          {!decided && (
            <button type="button" onClick={onNudge} className="min-h-10 px-3 rounded-xl bg-orbit-50 hover:bg-orbit-100 text-orbit-700 t-label font-bold transition inline-flex items-center gap-1.5">
              <Icon name="send" className="w-4 h-4" strokeWidth={1.9} />
              Nudge on WhatsApp
            </button>
          )}
          {isOwner &&
            (decided ? (
              <button type="button" onClick={reopen} className="min-h-10 px-3 rounded-xl bg-well hover:bg-line text-ink t-label font-bold transition">
                Reopen poll
              </button>
            ) : (
              <button
                type="button"
                onClick={() => (voters.length ? onLock() : toast("No votes yet — nudge the group first"))}
                className="min-h-10 px-3 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white t-label font-bold shadow-xs transition"
              >
                Lock decision
              </button>
            ))}
        </div>
      </div>
    </article>
  );
}

const DEADLINES = [
  { key: "none", label: "No deadline" },
  { key: "1h", label: "In 1 hour" },
  { key: "3h", label: "In 3 hours" },
  { key: "tonight", label: "Tonight, 9 PM" },
  { key: "tomorrow", label: "Tomorrow, 9 AM" },
] as const;
type DeadlineKey = (typeof DEADLINES)[number]["key"];

export function deadlineAt(key: DeadlineKey, now: Date): number | null {
  if (key === "none") return null;
  if (key === "1h") return now.getTime() + 3_600_000;
  if (key === "3h") return now.getTime() + 3 * 3_600_000;
  const d = new Date(now);
  if (key === "tonight") {
    d.setHours(21, 0, 0, 0);
    // after 9 PM "tonight" means in an hour or so, not tomorrow night
    return d.getTime() > now.getTime() ? d.getTime() : now.getTime() + 3_600_000;
  }
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

/** What Lock Decision will do for this category, shown while creating the poll. */
function lockHint(category: PollCategory, linked: { stopId: string | null; day: number | null }): string {
  if (!linked.day) return "Not linked to a day — locking just records the decision.";
  if (category === "Stay") return `Locking sets the winner as Day ${linked.day}'s stay.`;
  if (category === "Timing") return linked.stopId ? "Locking moves the stop to the time in the winning option (e.g. “5:30 AM”)." : "Link a stop so locking can move it to the winning time.";
  if (category === "Food" || category === "Activity") return `Locking adds the winner to the Day ${linked.day} schedule.`;
  return "Locking just records the decision.";
}

function NewPollSheet({ draft, onClose, onCreated }: { draft?: PollDraft; onClose: () => void; onCreated: (poll: Poll, notify: boolean) => void | Promise<void> }) {
  const { trip, user } = useTripData();
  const [question, setQuestion] = useState(draft?.question ?? "");
  const [category, setCategory] = useState<PollCategory>(draft?.category ?? "Stay");
  const [where, setWhere] = useState<StopPick>("");
  const [options, setOptions] = useState(
    draft?.options ?? [
      { text: "", note: "" },
      { text: "", note: "" },
    ],
  );
  const [multi, setMulti] = useState(false);
  const [deadline, setDeadline] = useState<DeadlineKey>("none");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const filled = options.filter((o) => o.text.trim());
  const valid = !!question.trim() && filled.length >= 2;
  const linked = parsePick(trip, where);

  function setOption(i: number, patch: Partial<{ text: string; note: string }>) {
    setOptions((list) => list.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!valid) return toast("Add a question and at least 2 options");
    setBusy(true);
    try {
      const id = newId();
      const poll: Poll = {
        id,
        tripId: trip.id,
        question: question.trim(),
        category,
        stopId: linked.stopId,
        day: linked.day,
        multi,
        options: filled.map((o) => ({ id: newId(), text: o.text.trim(), ...(o.note.trim() ? { note: o.note.trim() } : {}) })),
        votes: {},
        closesAt: deadlineAt(deadline, new Date()),
        decision: null,
        createdAt: Date.now(),
        createdBy: user.id,
      };
      await repo().add(trip.id, "polls", poll);
      toast("Poll created");
      await onCreated(poll, notify);
    } catch (err) {
      toast(`Couldn't create the poll: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Create a poll</span>
          <span className="block text-xs font-medium text-muted tracking-normal mt-0.5">{draft ? "Pre-filled from the wishlist — edit anything" : "Fast 1-tap voting for your trip crew"}</span>
        </span>
      }
      footer={
        <button type="submit" form="poll-form" disabled={busy || !valid} className={primaryBtn}>
          {busy ? "Creating…" : "Create poll"}
        </button>
      }
    >
      <form id="poll-form" onSubmit={create} className="space-y-3.5">
        <div>
          <label className={labelCls} htmlFor="poll-q">
            Poll Question
          </label>
          <input id="poll-q" required maxLength={120} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g., Where should we stop for Day 2 lunch?" className={inputCls} />
        </div>
        <div>
          <span className={labelCls}>Category</span>
          <div className="flex flex-wrap gap-1.5">
            {POLL_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={cn("px-2.5 py-1.5 rounded-xl text-xs font-bold border transition", category === c ? "bg-ink text-warmbg border-ink shadow-xs" : "bg-well text-muted border-line")}
              >
                <Icon name={POLL_CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {c}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="poll-stop">
            Link to a day or stop
          </label>
          <StopPickerField id="poll-stop" value={where} onChange={setWhere} allowDays />
          <p className="text-xs font-semibold text-muted mt-1 pl-0.5 flex items-start gap-1.5">
            <Icon name="lock" className="w-3.5 h-3.5 mt-px shrink-0" />
            {lockHint(category, linked)}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted">Options (2–5)</span>
            {options.length < 5 && (
              <button type="button" onClick={() => setOptions((o) => [...o, { text: "", note: "" }])} className="text-xs font-extrabold text-orbit-600 hover:underline">
                + Add an option
              </button>
            )}
          </div>
          {options.map((o, i) => (
            <div key={i} className="p-2.5 rounded-2xl bg-well border border-line space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  value={o.text}
                  onChange={(e) => setOption(i, { text: e.target.value })}
                  maxLength={80}
                  placeholder={category === "Timing" ? `Option ${i + 1}, e.g. 5:30 AM — beat the queue` : `Option ${i + 1}`}
                  aria-label={`Option ${i + 1}`}
                  className={cn(inputCls, "flex-1 min-w-0 py-2 bg-card")}
                />
                {options.length > 2 && (
                  <button type="button" onClick={() => setOptions((list) => list.filter((_, j) => j !== i))} aria-label={`Remove option ${i + 1}`} className="w-10 h-10 rounded-lg text-muted hover:text-rose-600 flex items-center justify-center">
                    <Icon name="x" className="w-4 h-4" />
                  </button>
                )}
              </div>
              <input
                value={o.note}
                onChange={(e) => setOption(i, { note: e.target.value })}
                maxLength={80}
                placeholder="Optional price or note (e.g., ₹3,500/room)"
                aria-label={`Option ${i + 1} note`}
                className="w-full px-3 py-1.5 rounded-xl bg-card border border-line text-base md:text-xs font-medium text-ink placeholder:text-muted focus:outline-none focus:border-orbit-500"
              />
            </div>
          ))}
        </div>

        <div className="bg-well rounded-2xl p-3 border border-line space-y-2.5">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span>
              <span className="block text-xs font-bold text-ink">Allow multiple choices</span>
              <span className="block text-xs text-muted">Members can pick more than one option</span>
            </span>
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} className="w-4 h-4 accent-orbit-600 rounded shrink-0" />
          </label>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-2.5">
            <span>
              <span className="block text-xs font-bold text-ink">Voting closes</span>
              <span className="block text-xs text-muted">The admin locks the decision after</span>
            </span>
            <select value={deadline} onChange={(e) => setDeadline(e.target.value as DeadlineKey)} aria-label="Voting closes" className="shrink-0 px-2.5 py-1.5 rounded-xl bg-card border border-line text-base md:text-xs font-bold text-ink">
              {DEADLINES.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center justify-between gap-3 border-t border-line pt-2.5 cursor-pointer">
            <span>
              <span className="block text-xs font-bold text-ink">Notify group on WhatsApp</span>
              <span className="block text-xs text-muted">Opens a message to share right after creating</span>
            </span>
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="w-4 h-4 accent-orbit-600 rounded shrink-0" />
          </label>
        </div>
      </form>
    </Sheet>
  );
}

function pinSentence(plan: PinPlan): string {
  if (plan.kind === "stay") return `Day ${plan.day} stay: ${plan.from ?? "not set"} → ${plan.to}`;
  if (plan.kind === "time") return `${plan.place}: ${fmtTime(plan.from)} → ${fmtTime(plan.to)}`;
  return `Adds “${plan.place}” to Day ${plan.day} at`;
}

function LockSheet({ poll, onClose }: { poll: Poll; onClose: () => void }) {
  const { trip, user } = useTripData();
  const top = leaders(poll, trip.members);
  const counts = tally(poll, trip.members);
  const [choice, setChoice] = useState(top[0] ?? poll.options[0].id);
  const plan = pinPlan(trip, poll, choice);
  const [pin, setPin] = useState(true);
  const [time, setTime] = useState(plan?.kind === "stop" ? plan.time : "");
  const [busy, setBusy] = useState(false);
  const winner = poll.options.find((o) => o.id === choice)!;
  const timingWithoutTime = poll.category === "Timing" && poll.stopId && !plan;

  function pick(id: string) {
    setChoice(id);
    const p = pinPlan(trip, poll, id);
    if (p?.kind === "stop") setTime(p.time);
  }

  async function lock() {
    setBusy(true);
    try {
      let record = null;
      if (plan && pin) {
        const applied = applyPin(trip.days, plan, time);
        await repo().updateTrip(trip.id, { days: applied.days });
        record = applied.pin;
      }
      await repo().update(trip.id, "polls", poll.id, { decision: { optionId: choice, at: Date.now(), by: user.id, pin: record } });
      toast(`Locked “${winner.text}”${record ? " · Pinned to Schedule" : ""}`);
      onClose();
    } catch (err) {
      toast(`Couldn't lock: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Lock Decision</span>
          <span className="block text-xs font-medium text-muted tracking-normal mt-0.5 truncate">{poll.question}</span>
        </span>
      }
      footer={
        <button type="button" onClick={lock} disabled={busy} className={primaryBtn}>
          {busy ? "Locking…" : plan && pin ? "Lock & Pin to Schedule" : "Lock Decision"}
        </button>
      }
    >
      {top.length > 1 && <p className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-bold text-amber-900 dark:text-amber-200">It&apos;s a tie — pick the winner.</p>}
      <div className="space-y-1.5" role="radiogroup" aria-label="Winning option">
        {poll.options.map((o, i) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={choice === o.id}
            onClick={() => pick(o.id)}
            className={cn("w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition", choice === o.id ? "bg-emerald-50/70 border-emerald-500" : "bg-well border-line")}
          >
            <span className="min-w-0">
              <span className="block text-xs font-extrabold text-ink">
                {o.text}
                {top.includes(o.id) && <Icon name="trophy" className="w-3.5 h-3.5 inline-block align-[-2px] ml-1 text-amber-600" />}
              </span>
              {o.note && <span className="block text-xs text-muted truncate">{o.note}</span>}
            </span>
            <span className="text-xs font-extrabold tabular-nums text-muted shrink-0">
              {counts[i].count} {counts[i].count === 1 ? "vote" : "votes"}
            </span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl p-3 border border-line bg-card space-y-2">
        {plan ? (
          <>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs font-extrabold text-ink">Pin to Day {plan.day} schedule</span>
              <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} className="w-4 h-4 accent-orbit-600 rounded shrink-0" />
            </label>
            <div className={cn("flex items-center gap-2 text-xs font-semibold", pin ? "text-muted" : "text-muted line-through")}>
              <span className="min-w-0">{pinSentence(plan)}</span>
              {plan.kind === "stop" && <input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!pin} aria-label="Time for the new stop" className="shrink-0 w-[118px] px-2 py-1 rounded-lg bg-well border border-line text-base md:text-xs font-bold text-ink" />}
            </div>
            <p className="text-xs text-muted">Reopening the poll puts this back.</p>
          </>
        ) : (
          <p className="text-xs font-semibold text-muted">{timingWithoutTime ? "No time found in this option — the schedule stays as it is." : "Not linked to the schedule — this just records the decision."}</p>
        )}
      </div>
      <p className="text-xs text-muted text-center">Voting and notes freeze once it&apos;s locked.</p>
    </Sheet>
  );
}

function NudgeSheet({ poll, onClose }: { poll: Poll; onClose: () => void }) {
  const { trip } = useTripData();
  const text = nudgeText(trip, poll, linkLabel(trip, poll), inviteLink(trip.code));

  async function copy() {
    toast((await copyText(text)) ? "WhatsApp reminder copied" : "Couldn't copy — select the text instead");
    onClose();
  }

  async function share() {
    const r = await shareOrCopy({ title: poll.question, text });
    if (r === "copied") toast("Reminder copied — paste it in WhatsApp");
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Nudge on WhatsApp</span>
          <span className="block text-xs font-medium text-muted tracking-normal mt-0.5">Ready to paste into your trip group</span>
        </span>
      }
    >
      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed bg-emerald-50/75 text-ink p-3.5 rounded-2xl border border-emerald-200/80 max-h-60 overflow-y-auto no-scrollbar select-text">{text}</pre>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="min-h-12 rounded-2xl bg-card border border-line hover:bg-well text-ink t-body font-semibold transition flex items-center justify-center gap-2">
          <Icon name="chat" className="w-[18px] h-[18px] text-orbit-600" strokeWidth={1.9} />
          Copy for WhatsApp
        </button>
        <button type="button" onClick={share} className="min-h-12 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white t-body font-bold transition flex items-center justify-center gap-2">
          <Icon name="share" className="w-[18px] h-[18px]" strokeWidth={2} />
          Share…
        </button>
      </div>
    </Sheet>
  );
}
