"use client";

import { useMemo, useState, type ClipboardEvent, type FormEvent } from "react";
import { dayDate, fmtMonthDay, fmtTime, sortStops, todayIndex } from "@/lib/dates";
import { coordsFromLink, defaultIdeaTime, findDuplicate, ideaSource, parseShared, promoteIdea, promotedDay, retitlePromoted, sortIdeas, sourceLabel, titleFromLink, toggleUpvote, type IdeaSource } from "@/lib/ideas";
import { newId } from "@/lib/ids";
import { deleteStop } from "@/lib/ops";
import { undoPin } from "@/lib/polls";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { IDEA_CATEGORY_STYLE } from "@/lib/theme";
import { IDEA_CATEGORIES, type Idea, type IdeaCategory, type Trip } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { EmptyCard, FilterPill } from "./parts";
import { memberName, useTripData } from "./TripContext";

/**
 * Shared wishlist: drop Maps links, reels and spots before the days are locked,
 * upvote favourites, then Promote to Day or Make Poll.
 */

const SOURCE_CHIP: Record<IdeaSource, string> = {
  maps: "bg-sky-50 text-sky-700 hover:bg-sky-100",
  reel: "bg-pink-50 text-pink-700 hover:bg-pink-100",
  instagram: "bg-pink-50 text-pink-700 hover:bg-pink-100",
  youtube: "bg-rose-50 text-rose-700 hover:bg-rose-100",
  link: "bg-slate-100 text-slate-600 hover:bg-slate-200",
};

function openScheduleDay(trip: Trip, day: number, setUI: ReturnType<typeof useTripUI>[1]) {
  setUI({ itinView: "schedule", day });
  navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
}

export function IdeasBoard({
  onAdd,
  onEdit,
  onPromote,
  onMakePoll,
  onOpenPoll,
}: {
  onAdd: () => void;
  onEdit: (id: string) => void;
  onPromote: (id: string) => void;
  onMakePoll: (id: string) => void;
  onOpenPoll: (pollId: string) => void;
}) {
  const { trip, ideas } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const list = useMemo(() => sortIdeas(ui.ideaFilter === "All" ? ideas : ideas.filter((i) => i.category === ui.ideaFilter)), [ideas, ui.ideaFilter]);

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5" role="group" aria-label="Filter ideas by category">
        <FilterPill active={ui.ideaFilter === "All"} onClick={() => setUI({ ideaFilter: "All" })}>
          All ({ideas.length})
        </FilterPill>
        {IDEA_CATEGORIES.map((c) => {
          const n = ideas.filter((i) => i.category === c).length;
          return (
            <FilterPill key={c} active={ui.ideaFilter === c} onClick={() => setUI({ ideaFilter: c })}>
              {IDEA_CATEGORY_STYLE[c].emoji} {c}
              {n ? ` (${n})` : ""}
            </FilterPill>
          );
        })}
      </div>

      {list.length ? (
        list.map((i) => <IdeaCard key={i.id} idea={i} onEdit={() => onEdit(i.id)} onPromote={() => onPromote(i.id)} onMakePoll={() => onMakePoll(i.id)} onOpenPoll={onOpenPoll} />)
      ) : (
        <EmptyCard
          title={ideas.length ? `No ${ui.ideaFilter} ideas yet` : "Your wishlist is empty"}
          hint="Paste a Google Maps link or an Instagram reel the group saw. Upvote favourites, then promote the winners to a day."
        >
          <button type="button" onClick={onAdd} className="mt-2 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-extrabold">
            + Add an idea
          </button>
        </EmptyCard>
      )}
    </>
  );
}

function IdeaCard({ idea, onEdit, onPromote, onMakePoll, onOpenPoll }: { idea: Idea; onEdit: () => void; onPromote: () => void; onMakePoll: () => void; onOpenPoll: (pollId: string) => void }) {
  const { trip, me, user, isOwner, polls } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const day = promotedDay(trip.days, idea);
  const poll = idea.pollId ? polls.find((p) => p.id === idea.pollId) : undefined;
  const mine = idea.votes.includes(me.id);
  const suggester = trip.members.find((m) => m.id === idea.memberId);
  const canManage = isOwner || idea.createdBy === user.id;
  const style = IDEA_CATEGORY_STYLE[idea.category] ?? IDEA_CATEGORY_STYLE.Sightseeing;
  const isStay = idea.category === "Stay";
  const n = idea.votes.length;

  async function upvote() {
    await repo().update(trip.id, "ideas", idea.id, { votes: toggleUpvote(idea, me.id) });
  }

  async function remove() {
    const ok = await confirmAction({
      title: "Delete this idea?",
      message: day ? `"${idea.title}" leaves the wishlist for everyone. It stays on the Day ${day} schedule.` : `"${idea.title}" leaves the wishlist for everyone.`,
      confirmLabel: "Delete Idea",
      danger: true,
    });
    if (!ok) return;
    await repo().remove(trip.id, "ideas", idea.id);
    toast("Idea deleted");
  }

  return (
    <article className="bg-white rounded-3xl p-3.5 border border-slate-200/80 shadow-xs space-y-3 animate-fade-up [animation-duration:0.2s]">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-extrabold">
              {style.emoji} {idea.category}
            </span>
            {idea.link && (
              <a
                href={idea.link}
                target="_blank"
                rel="noopener noreferrer"
                title={idea.link}
                className={cn("px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition max-w-[160px] truncate", SOURCE_CHIP[ideaSource(idea.link)])}
              >
                {sourceLabel(idea.link)} ↗
              </a>
            )}
            {day && (
              <button type="button" onClick={() => openScheduleDay(trip, day, setUI)} className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-extrabold transition">
                {isStay ? `Day ${day} stay ✓` : `Added to Day ${day} ✓`}
              </button>
            )}
          </div>
          <h3 className="text-sm font-extrabold text-slate-900 leading-snug break-words">{idea.title}</h3>
        </div>
        <button
          type="button"
          onClick={upvote}
          aria-pressed={mine}
          aria-label={`Upvote ${idea.title} (${n})`}
          className={cn(
            "min-w-[46px] shrink-0 flex flex-col items-center rounded-2xl border px-2 py-1.5 transition active:scale-95",
            mine ? "bg-indigo-600 border-indigo-600 text-white shadow-sm shadow-indigo-600/25" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300",
          )}
        >
          <span className="text-[11px] leading-none" aria-hidden>
            ▲
          </span>
          <span className="text-sm font-extrabold tabular-nums leading-tight">{n}</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 min-w-0 text-[11px] font-semibold text-slate-400">
          {suggester && <Avatar member={suggester} className="w-5 h-5 text-[8px]" />}
          <span className="truncate">Suggested by {suggester?.id === me.id ? "you" : (suggester?.name ?? "Former member")}</span>
        </span>
        {canManage && (
          <span className="flex items-center gap-0.5 shrink-0">
            <button type="button" onClick={onEdit} className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-400 hover:text-indigo-600">
              Edit
            </button>
            <button type="button" onClick={remove} aria-label={`Delete idea ${idea.title}`} title="Delete idea" className="w-6 h-6 -mr-1 rounded-lg text-slate-300 hover:text-rose-500 flex items-center justify-center">
              <Icon name="trash" className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onPromote}
          className={cn("py-2 rounded-xl text-[11px] font-extrabold transition", day ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100")}
        >
          {day ? `Day ${day} ✓ (Change)` : isStay ? "Set as Day Stay" : "Promote to Day"}
        </button>
        <button
          type="button"
          onClick={() => (poll ? onOpenPoll(poll.id) : onMakePoll())}
          className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-extrabold transition flex items-center justify-center gap-1"
        >
          <Icon name="poll" className="w-3.5 h-3.5" />
          {poll ? (poll.decision ? "Poll Decided ✓" : "View Poll") : "Make Poll"}
        </button>
      </div>
    </article>
  );
}

/** Add Trip Idea, or Edit when `idea` is given. Pasting a share ("Name\nhttps://…") fills both fields. */
export function IdeaSheet({ idea, onClose }: { idea?: Idea; onClose: () => void }) {
  const { trip, me, user, ideas } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [title, setTitle] = useState(idea?.title ?? "");
  const [link, setLink] = useState(idea?.link ?? "");
  const [category, setCategory] = useState<IdeaCategory>(idea?.category ?? (ui.ideaFilter !== "All" ? ui.ideaFilter : "Sightseeing"));
  const [busy, setBusy] = useState(false);
  const parsed = parseShared(link);
  const badLink = !!link.trim() && !parsed.link;
  const valid = !!title.trim() && !badLink;
  // a promoted idea can't flip between a stay and a stop — remove it from the day first
  const day = idea ? promotedDay(trip.days, idea) : null;
  const locked = (c: IdeaCategory) => !!day && (c === "Stay") !== (idea?.category === "Stay");

  function absorb(text: string): boolean {
    const p = parseShared(text);
    if (!p.link) return false;
    setLink(p.link);
    if (!title.trim()) {
      const guess = titleFromLink(p.link) ?? (p.rest.length <= 80 ? p.rest : "");
      if (guess) setTitle(guess);
    }
    return true;
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (text && parseShared(text).link) {
      e.preventDefault();
      absorb(text);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!valid) return toast(badLink ? "That link doesn't look right" : "Give the idea a name");
    const name = title.trim().replace(/\s+/g, " ");
    const url = parsed.link;
    setBusy(true);
    try {
      if (idea) {
        const dup = findDuplicate(ideas, name, url, idea.id);
        if (dup) return toast(`“${dup.title}” is already on the wishlist`);
        const renamed = retitlePromoted(trip.days, idea, name);
        if (renamed) await repo().updateTrip(trip.id, { days: renamed.days });
        await repo().update(trip.id, "ideas", idea.id, { title: name, link: url, category, ...(renamed ? { promoted: renamed.pin } : {}) });
        toast(renamed ? `Idea updated • Day ${day} renamed too` : "Idea updated ✓");
        return onClose();
      }
      const dup = findDuplicate(ideas, name, url);
      if (dup) {
        const had = dup.votes.includes(me.id);
        if (!had) await repo().update(trip.id, "ideas", dup.id, { votes: [...dup.votes, me.id] });
        toast(had ? "Already on the wishlist — you've upvoted it" : "Already on the wishlist — added your upvote ▲");
        return onClose();
      }
      await repo().add(trip.id, "ideas", {
        id: newId(),
        tripId: trip.id,
        title: name,
        category,
        link: url,
        memberId: me.id,
        votes: [me.id],
        promoted: null,
        pollId: null,
        createdAt: Date.now(),
        createdBy: user.id,
      });
      if (ui.ideaFilter !== "All" && ui.ideaFilter !== category) setUI({ ideaFilter: "All" });
      toast("Added to the wishlist ✓");
      onClose();
    } catch (err) {
      toast(`Couldn't save the idea: ${(err as Error).message}`);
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
          <span className="block">{idea ? "Edit Idea" : "Add Trip Idea"}</span>
          <span className="block text-[11px] font-medium text-slate-400 tracking-normal mt-0.5">The group upvotes — winners go on the schedule</span>
        </span>
      }
      footer={
        <button type="submit" form="idea-form" disabled={busy || !valid} className={primaryBtn}>
          {busy ? "Saving…" : idea ? "Save Changes" : "Add to Wishlist"}
        </button>
      }
    >
      <form id="idea-form" onSubmit={save} className="space-y-3.5">
        <div>
          <label className={labelCls} htmlFor="idea-name">
            Place or idea
          </label>
          <input id="idea-name" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Place name (e.g., Dhanushkodi Ghost Town)" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="idea-link">
            Link
          </label>
          <input
            id="idea-link"
            type="text"
            inputMode="url"
            autoComplete="off"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onPaste={onPaste}
            onBlur={() => link.trim() && absorb(link)}
            placeholder="Paste Google Maps or IG Reel link (optional)"
            className={cn(inputCls, badLink && "border-rose-300")}
          />
          {parsed.link ? (
            <p className="text-[10px] font-semibold text-slate-400 mt-1 pl-0.5">
              Detected: <span className="text-slate-600">{sourceLabel(parsed.link)}</span>
              {coordsFromLink(parsed.link) ? " • map pin included" : ""}
            </p>
          ) : badLink ? (
            <p className="text-[10px] font-semibold text-rose-500 mt-1 pl-0.5">That doesn&apos;t look like a link — paste the full share link</p>
          ) : null}
        </div>
        <div>
          <span className={labelCls}>Category</span>
          <div className="grid grid-cols-4 gap-1.5">
            {IDEA_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                disabled={locked(c)}
                aria-pressed={category === c}
                className={cn(
                  "py-2 rounded-xl border transition disabled:opacity-40",
                  category === c ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-slate-50 text-slate-600 border-slate-200",
                )}
              >
                <span className="block text-base leading-none" aria-hidden>
                  {IDEA_CATEGORY_STYLE[c].emoji}
                </span>
                <span className="block text-[10px] font-bold mt-1">{c}</span>
              </button>
            ))}
          </div>
          <p className="text-[10px] font-semibold text-slate-400 mt-1 pl-0.5">
            {day && idea ? (idea.category === "Stay" ? `Day ${day}'s stay — remove it from the day to change it into a stop.` : `On Day ${day} — remove it from the day to make it a stay.`) : IDEA_CATEGORY_STYLE[category].hint}
          </p>
        </div>
      </form>
    </Sheet>
  );
}

/** Promote to Itinerary Day: pick a day (and a time, for anything but a stay); shows where it lands. */
export function PromoteSheet({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const { trip, docs, photos, expenses, bookings, polls } = useTripData();
  const [, setUI] = useTripUI(trip.id);
  const current = promotedDay(trip.days, idea);
  const pin = idea.promoted;
  const currentStop = pin?.kind === "stop" && current ? trip.days[current - 1].stops.find((s) => s.id === pin.stopId) : undefined;
  const isStay = idea.category === "Stay";
  const [day, setDay] = useState(() => current ?? Math.min(Math.max(todayIndex(trip, new Date()), 1), trip.days.length));
  const [time, setTime] = useState(currentStop?.time ?? defaultIdeaTime(idea.category));
  const [busy, setBusy] = useState(false);
  const d = trip.days[day - 1];

  const preview = useMemo(() => {
    if (!d || isStay) return [];
    const others = d.stops.filter((s) => s.id !== currentStop?.id);
    return sortStops([...others, { id: "__idea", time: /^\d{2}:\d{2}$/.test(time) ? time : defaultIdeaTime(idea.category), place: idea.title, note: "" }]);
  }, [d, isStay, currentStop?.id, time, idea.category, idea.title]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = promoteIdea(trip.days, idea, day, time, memberName(trip, idea.memberId));
      await repo().updateTrip(trip.id, { days: r.days });
      await repo().update(trip.id, "ideas", idea.id, { promoted: r.pin });
      toast(isStay ? `Set as Day ${day} stay ✓` : `Added to Day ${day} at ${fmtTime(time)} ✓`, { label: "View", run: () => openScheduleDay(trip, day, setUI) });
      onClose();
    } catch (err) {
      toast(`Couldn't update the schedule: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function unpromote() {
    if (!pin || !current) return;
    if (pin.kind === "stop") {
      const linked = [...docs, ...photos, ...expenses, ...bookings].filter((x) => x.stopId === pin.stopId).length;
      if (linked) {
        const ok = await confirmAction({
          title: `Remove from Day ${current}?`,
          message: `${linked} ticket${linked === 1 ? "" : "s"}, photo${linked === 1 ? "" : "s"} or expense${linked === 1 ? "" : "s"} point at this stop. They keep Day ${current} but lose the stop.`,
          confirmLabel: "Remove Stop",
          danger: true,
        });
        if (!ok) return;
      }
      await deleteStop(trip, pin.stopId, { docs, photos, expenses, bookings, polls });
    } else {
      const restored = undoPin(trip.days, pin);
      if (restored) await repo().updateTrip(trip.id, { days: restored });
    }
    await repo().update(trip.id, "ideas", idea.id, { promoted: null });
    toast(`Removed from Day ${current}`);
    onClose();
  }

  const label = isStay ? (current === day ? `Day ${day} Stay ✓` : `Set as Day ${day} Stay`) : current ? (current === day ? `Update Day ${day} Time` : `Move to Day ${day}`) : `Add to Day ${day}`;

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Promote to Itinerary Day</span>
          <span className="block text-[12px] font-bold text-indigo-600 tracking-normal mt-0.5 truncate">{idea.title}</span>
        </span>
      }
      footer={
        <div className="space-y-1.5">
          <button type="submit" form="promote-form" disabled={busy || (isStay && current === day)} className={primaryBtn}>
            {busy ? "Saving…" : label}
          </button>
          {current && (
            <button type="button" onClick={unpromote} className="w-full py-1.5 text-[12px] font-bold text-rose-600 hover:text-rose-700">
              Remove from Day {current}
            </button>
          )}
        </div>
      }
    >
      <form id="promote-form" onSubmit={save} className="space-y-3.5">
        <div>
          <span className={labelCls}>Which day?</span>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Day">
            {trip.days.map((_, i) => {
              const n = i + 1;
              const on = n === day;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setDay(n)}
                  className={cn("py-2 rounded-xl border text-center transition", on ? "bg-indigo-600 border-indigo-600 text-white shadow-xs" : "bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300")}
                >
                  <span className="block text-xs font-extrabold">
                    Day {n}
                    {n === current ? " ✓" : ""}
                  </span>
                  <span className={cn("block text-[10px] font-semibold", on ? "text-indigo-100" : "text-slate-400")}>{fmtMonthDay(dayDate(trip, n))}</span>
                </button>
              );
            })}
          </div>
        </div>

        {d && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
            <p className="text-[11px] font-extrabold text-slate-700 truncate">{d.title || `Day ${day}`}</p>
            {isStay ? (
              <p className="text-xs text-slate-600">
                🏨 Stay tonight: <span className={cn("font-bold", current !== day && "line-through text-slate-400")}>{d.stay || "not set"}</span>
                {current !== day && (
                  <>
                    {" "}
                    → <span className="font-bold text-indigo-700">{idea.title}</span>
                  </>
                )}
              </p>
            ) : (
              <>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-700">Time</span>
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required aria-label="Time" className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-base md:text-xs font-bold text-slate-700" />
                </label>
                <ol className="space-y-1 border-t border-slate-200/70 pt-2" aria-label={`Day ${day} with the idea added`}>
                  {preview.map((s) => {
                    const mine = s.id === "__idea";
                    return (
                      <li key={s.id} className={cn("flex items-center gap-2 text-[11px] rounded-lg px-1.5 py-0.5", mine ? "bg-indigo-100/70 text-indigo-800 font-extrabold" : "text-slate-500 font-semibold")}>
                        <span className="w-14 shrink-0 tabular-nums">{fmtTime(s.time)}</span>
                        <span className="truncate">{s.place}</span>
                        {mine && <span className="ml-auto shrink-0 text-[9px] uppercase tracking-wide">{current ? "Moved" : "New"}</span>}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        )}
      </form>
    </Sheet>
  );
}
