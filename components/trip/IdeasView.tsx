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
  link: "bg-well text-muted hover:bg-line",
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
              <Icon name={IDEA_CATEGORY_STYLE[c].icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
              {c}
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
          <button type="button" onClick={onAdd} className="mt-2 px-3.5 py-2 rounded-xl bg-orbit-50 text-orbit-700 text-xs font-extrabold">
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
    <article className="bg-card rounded-3xl p-3.5 border border-line shadow-xs space-y-3 animate-fade-up [animation-duration:0.2s]">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-lg bg-well text-muted text-xs font-extrabold">
              <Icon name={style.icon} className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
              {idea.category}
            </span>
            {idea.link && (
              <a
                href={idea.link}
                target="_blank"
                rel="noopener noreferrer"
                title={idea.link}
                className={cn("px-2 py-0.5 rounded-lg text-xs font-extrabold transition max-w-[160px] truncate", SOURCE_CHIP[ideaSource(idea.link)])}
              >
                {sourceLabel(idea.link)}
                <Icon name="external" className="w-3 h-3 inline-block align-[-1px] ml-1" />
              </a>
            )}
            {day && (
              <button type="button" onClick={() => openScheduleDay(trip, day, setUI)} className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold transition">
                <Icon name="check" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                {isStay ? `Day ${day} stay` : `Added to Day ${day}`}
              </button>
            )}
          </div>
          <h3 className="text-sm font-extrabold text-ink leading-snug break-words">{idea.title}</h3>
        </div>
        <button
          type="button"
          onClick={upvote}
          aria-pressed={mine}
          aria-label={`Upvote ${idea.title} (${n})`}
          className={cn(
            "min-w-12 min-h-12 shrink-0 flex flex-col items-center justify-center rounded-2xl border px-2 py-1.5 transition active:scale-95",
            mine ? "bg-orbit-600 border-orbit-600 text-white shadow-sm shadow-orbit-600/25" : "bg-well border-line text-muted hover:border-orbit-300",
          )}
        >
          <Icon name="chevronDown" className="w-4 h-4 rotate-180" strokeWidth={2.6} />
          <span className="text-sm font-extrabold tabular-nums leading-tight">{n}</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-muted">
          {suggester && <Avatar member={suggester} className="w-5 h-5 text-xs" />}
          <span className="truncate">Suggested by {suggester?.id === me.id ? "you" : (suggester?.name ?? "Former member")}</span>
        </span>
        {canManage && (
          <span className="flex items-center gap-0.5 shrink-0">
            <button type="button" onClick={onEdit} className="min-h-10 px-3 rounded-lg t-label text-ink hover:text-orbit-600">
              Edit
            </button>
            <button type="button" onClick={remove} aria-label={`Delete idea ${idea.title}`} title="Delete idea" className="w-10 h-10 -mr-2 rounded-lg text-muted hover:text-rose-600 flex items-center justify-center">
              <Icon name="trash" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </button>
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onPromote}
          className={cn("min-h-11 rounded-xl t-label font-bold transition", day ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100" : "bg-orbit-50 text-orbit-700 hover:bg-orbit-100")}
        >
          {day ? `Day ${day} · change` : isStay ? "Set as a day's stay" : "Add to a day"}
        </button>
        <button
          type="button"
          onClick={() => (poll ? onOpenPoll(poll.id) : onMakePoll())}
          className="min-h-11 rounded-xl bg-well hover:bg-line text-ink t-label font-bold transition flex items-center justify-center gap-1.5"
        >
          <Icon name="poll" className="w-4 h-4" />
          {poll ? (poll.decision ? "Poll decided" : "View poll") : "Make a poll"}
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
        toast(renamed ? `Idea updated · Day ${day} renamed too` : "Idea updated");
        return onClose();
      }
      const dup = findDuplicate(ideas, name, url);
      if (dup) {
        const had = dup.votes.includes(me.id);
        if (!had) await repo().update(trip.id, "ideas", dup.id, { votes: [...dup.votes, me.id] });
        toast(had ? "Already on the wishlist — you've upvoted it" : "Already on the wishlist — added your upvote");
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
      toast("Added to the wishlist");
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
          <span className="block text-xs font-medium text-muted tracking-normal mt-0.5">The group upvotes — winners go on the schedule</span>
        </span>
      }
      footer={
        <button type="submit" form="idea-form" disabled={busy || !valid} className={primaryBtn}>
          {busy ? "Saving…" : idea ? "Save changes" : "Add to the wishlist"}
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
            <p className="text-xs font-semibold text-muted mt-1 pl-0.5">
              Detected: <span className="text-muted">{sourceLabel(parsed.link)}</span>
              {coordsFromLink(parsed.link) ? " · map pin included" : ""}
            </p>
          ) : badLink ? (
            <p className="text-xs font-semibold text-rose-500 mt-1 pl-0.5">That doesn&apos;t look like a link — paste the full share link</p>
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
                  category === c ? "bg-ink text-warmbg border-ink shadow-xs" : "bg-well text-muted border-line",
                )}
              >
                <Icon name={IDEA_CATEGORY_STYLE[c].icon} className="w-5 h-5 mx-auto" strokeWidth={1.9} />
                <span className="block text-xs font-bold mt-1">{c}</span>
              </button>
            ))}
          </div>
          <p className="text-xs font-semibold text-muted mt-1 pl-0.5">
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
      toast(isStay ? `Set as Day ${day} stay` : `Added to Day ${day} at ${fmtTime(time)}`, { label: "View", run: () => openScheduleDay(trip, day, setUI) });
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

  const label = isStay ? (current === day ? `Day ${day} stay is set` : `Set as Day ${day} stay`) : current ? (current === day ? `Update the Day ${day} time` : `Move to Day ${day}`) : `Add to Day ${day}`;

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Promote to Itinerary Day</span>
          <span className="block text-xs font-bold text-orbit-600 tracking-normal mt-0.5 truncate">{idea.title}</span>
        </span>
      }
      footer={
        <div className="space-y-1.5">
          <button type="submit" form="promote-form" disabled={busy || (isStay && current === day)} className={primaryBtn}>
            {busy ? "Saving…" : label}
          </button>
          {current && (
            <button type="button" onClick={unpromote} className="w-full py-1.5 text-xs font-bold text-rose-600 hover:text-rose-700">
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
                  className={cn("py-2 rounded-xl border text-center transition", on ? "bg-orbit-600 border-orbit-600 text-white shadow-xs" : "bg-well border-line text-ink hover:border-orbit-300")}
                >
                  <span className="block text-xs font-extrabold">
                    Day {n}
                    {n === current ? " · now" : ""}
                  </span>
                  <span className={cn("block text-xs font-semibold", on ? "text-orbit-100" : "text-muted")}>{fmtMonthDay(dayDate(trip, n))}</span>
                </button>
              );
            })}
          </div>
        </div>

        {d && (
          <div className="rounded-2xl bg-well border border-line p-3 space-y-2.5">
            <p className="text-xs font-extrabold text-ink truncate">{d.title || `Day ${day}`}</p>
            {isStay ? (
              <p className="text-xs text-muted">
                <Icon name="bed" className="w-3.5 h-3.5 inline-block align-[-2px] mr-1" />
                Stay tonight: <span className={cn("font-bold", current !== day && "line-through text-muted")}>{d.stay || "not set"}</span>
                {current !== day && (
                  <>
                    {" "}
                    → <span className="font-bold text-orbit-700">{idea.title}</span>
                  </>
                )}
              </p>
            ) : (
              <>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-ink">Time</span>
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required aria-label="Time" className="px-2.5 py-1.5 rounded-xl bg-card border border-line text-base md:text-xs font-bold text-ink" />
                </label>
                <ol className="space-y-1 border-t border-line pt-2" aria-label={`Day ${day} with the idea added`}>
                  {preview.map((s) => {
                    const mine = s.id === "__idea";
                    return (
                      <li key={s.id} className={cn("flex items-center gap-2 text-xs rounded-lg px-1.5 py-0.5", mine ? "bg-orbit-100/70 text-orbit-800 font-extrabold" : "text-muted font-semibold")}>
                        <span className="w-14 shrink-0 tabular-nums">{fmtTime(s.time)}</span>
                        <span className="truncate">{s.place}</span>
                        {mine && <span className="ml-auto shrink-0 text-xs uppercase tracking-wide">{current ? "Moved" : "New"}</span>}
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
