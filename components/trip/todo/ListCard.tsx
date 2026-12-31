"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useNow } from "@/lib/hooks";
import { doneByWords, lineToSave, mayChangeLine, tickedApart } from "@/lib/checklist";
import { repo } from "@/lib/repo";
import { dayLong } from "@/lib/soon";
import type { ChecklistItem } from "@/lib/types";
import { paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { useFlip } from "../../ui/motion";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { StopPickerSheet, dayPick, parsePick } from "../StopPicker";
import { useTripData } from "../TripContext";
import { useShownStops } from "../useShownStops";
import { SheetLine, SwitchLine, useSteady } from "./bits";
import { GroupCard } from "./GroupCard";
import { Face, WhoPicker } from "./Who";

/** "Tuesday 29 December, Ramnagar Fort" for an item tied to a stop, the day alone for a whole day, "" when it isn't linked. */
export function useItemLink(): (item: ChecklistItem) => string {
  const { trip } = useTripData();
  const stops = useShownStops();
  const now = useNow(60_000);
  return (item) => {
    const at = item.stopId ? stops.get(item.stopId) : undefined;
    if (at) return `${dayLong(trip, at.day, now)}, ${at.stop.place}`;
    return item.day && item.day <= trip.days.length ? dayLong(trip, item.day, now) : "";
  };
}

/** Words typed into "Add to this list" and not added yet, by trip and list: they are still there after a look at another tab */
const drafts = new Map<string, string>();

/**
 * A checklist: tick what is done, tap the words for more, and the last row adds the next thing. `only`: the lines to
 * show ("Just me", and not the urgent ones, which have a red card: `hasCard`). The count is of everybody's lines here,
 * without those on a red card.
 */
export function ListCard({ name, items, only, hasCard, none, unfold, onTick, onAdd, onOpen, onManage }: { name: string; items: ChecklistItem[]; only: (i: ChecklistItem) => boolean; hasCard: (i: ChecklistItem) => boolean; /** What to say when nothing is left to show */ none: string; /** See GroupCard */ unfold?: number; onTick: (item: ChecklistItem, done: boolean) => void; onAdd: (text: string) => void; onOpen: (item: ChecklistItem) => void; /** Rename or remove the list; not for someone whose list it isn't */ onManage?: () => void }) {
  const { trip, canEdit: editsPlan } = useTripData();
  const canEdit = editsPlan || !trip.agency;
  const link = useItemLink();
  const key = `${trip.id}|${name}`;
  const [text, setWords] = useState(() => drafts.get(key) ?? "");
  const [typing, setTyping] = useState(() => !!text);
  // Opened again with words in it: the keyboard stays down until the field is tapped
  const [fresh, setFresh] = useState(false);
  function setText(t: string) {
    setWords(t);
    if (t.trim()) drafts.set(key, t);
    else drafts.delete(key);
  }
  const list = useRef<HTMLUListElement>(null);
  const done = items.filter((i) => i.done).length;
  const above = items.filter(hasCard).length;
  // What is done goes to the end; within that, the order it was added
  const sorted = useMemo(() => [...items].sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt), [items]);
  const [steady, hold] = useSteady(sorted);
  const shown = steady.filter(only);
  useFlip(list, [shown.map((i) => i.id).join("|")]);

  return (
    <GroupCard title={name} done={done} total={items.length - above} above={above} startFolded={done === items.length} unfold={unfold}>
      <ul ref={list}>
        {shown.map((item) => {
          const sub = [canEdit ? doneByWords(trip, item) : "", item.staff ? "Only for us" : "", link(item)].filter(Boolean).join(", ");
          return (
            <li key={item.id} data-flip={item.id} className={cn("td-tr", item.done && "td-done")}>
              <button type="button" role="checkbox" aria-checked={item.done} aria-label={item.text} onClick={() => (hold(), onTick(item, !item.done))} className="td-ck">
                <i aria-hidden>
                  <Icon name="check" className="w-[15px] h-[15px]" strokeWidth={3} />
                </i>
              </button>
              <button type="button" onClick={() => onOpen(item)} className="td-main">
                <span>
                  <b>{item.text}</b>
                  {sub && <small>{sub}</small>}
                </span>
                <Face trip={trip} id={item.who} />
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="td-none">{none}</p>}
      {typing ? (
        <form
          className="td-more"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onAdd(text);
            setText("");
          }}
        >
          <span aria-hidden>
            <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
          </span>
          <input autoFocus={fresh} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} onBlur={() => !text.trim() && setTyping(false)} onKeyDown={(e) => e.key === "Escape" && (setText(""), setTyping(false))} placeholder="What else?" aria-label={`Add to ${name}`} enterKeyHint="done" />
          <button type="submit" disabled={!text.trim()} className="disabled:opacity-45">
            Add
          </button>
        </form>
      ) : (
        <div className="td-more">
          <button
            type="button"
            onClick={() => {
              setFresh(true);
              setTyping(true);
            }}
            aria-label={`Add to ${name}`}
            className="td-more-add"
          >
            <span aria-hidden>
              <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
            </span>
            Add to this list
          </button>
          {onManage && (
            <button type="button" onClick={onManage} aria-label={`Rename or remove ${name}`} className="td-more-dots">
              <Icon name="more" className="w-5 h-5" strokeWidth={2} />
            </button>
          )}
        </div>
      )}
    </GroupCard>
  );
}

/** One thing on a checklist: tick it, change its words, say what day or stop it is for, or take it off. */
export function ItemSheet({ item, onTick, onClose }: { item: ChecklistItem; onTick: (item: ChecklistItem, done: boolean) => void; onClose: () => void }) {
  const { trip, user, canEdit: editsPlan } = useTripData();
  const canEdit = editsPlan || !trip.agency;
  const stops = useShownStops();
  const link = useItemLink()(item);
  /** A traveller ticks what the agency put on the list, and changes only their own */
  const mine = mayChangeLine(trip, item, user.id, canEdit);
  const words = canEdit ? doneByWords(trip, item) : "";
  const [draft, setDraft] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  /** Saves the words as they stand, and gives them back. However the sheet is left, nothing typed is lost. */
  function rename(say: boolean): string {
    const text = draft?.trim().slice(0, 120);
    setDraft(null);
    if (!text || text === item.text) return item.text;
    void repo().update(trip.id, "checklist", item.id, { text });
    if (say) toast(`Changed to “${text}”`, { label: "Undo", run: () => void repo().update(trip.id, "checklist", item.id, { text: item.text }) });
    return text;
  }
  async function remove() {
    onClose();
    await repo().remove(trip.id, "checklist", item.id);
    toast(`Removed “${item.text}”`, { label: "Undo", run: () => void repo().add(trip.id, "checklist", lineToSave(trip, item, user.id)) });
  }

  return (
    <>
      <Sheet
        open
        onClose={() => {
          rename(true);
          onClose();
        }}
        title={item.group}
      >
        {draft === null ? (
          <div className="td-sh">
            <span>
              <b>{item.text}</b>
              {link && <small>{link}</small>}
              {words && <small>{words}</small>}
              {!mine && <small>From the agency. Your tick is only yours</small>}
            </span>
          </div>
        ) : (
          <form
            className="td-rename"
            onSubmit={(e) => {
              e.preventDefault();
              rename(true);
            }}
          >
            <input autoFocus value={draft} maxLength={240} onChange={(e) => setDraft(e.target.value)} aria-label="The words" className="td-wf min-w-0" />
            <button type="submit" disabled={!draft.trim()} className={paperBtn("navy")}>
              Save
            </button>
          </form>
        )}
        <button
          type="button"
          onClick={() => {
            const text = rename(false);
            onClose();
            onTick({ ...item, text }, !item.done);
          }}
          className={paperBtn(item.done ? "line" : "navy", "w-full")}
        >
          {!item.done && <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2} />}
          {item.done ? "Not done yet" : "Mark done"}
        </button>
        {mine && (!trip.agency || canEdit) && <WhoPicker trip={trip} value={item.who ?? null} onChange={(who) => void repo().update(trip.id, "checklist", item.id, { who })} />}
        {mine && (
        <div>
          <SwitchLine red label="Urgent" checked={!!item.urgent} onChange={(urgent) => void repo().update(trip.id, "checklist", item.id, { urgent })} />
          {trip.agency && canEdit && (item.staff || tickedApart(trip, item)) && <SwitchLine label="Only for us, not the travellers" checked={!!item.staff} onChange={(staff) => void repo().update(trip.id, "checklist", item.id, { staff })} />}
          <SheetLine icon="pencil" label="Change the words" onClick={() => setDraft((d) => d ?? item.text)} />
          <SheetLine icon="calendar" label={link ? "Change its day or stop" : "Link it to a day or stop"} sub={link || "Shows when it is needed"} onClick={() => setLinking(true)} />
          <SheetLine icon="trash" label="Remove from the list" red onClick={() => void remove()} />
        </div>
        )}
      </Sheet>
      {linking && (
        <StopPickerSheet
          trip={trip}
          value={item.stopId && stops.has(item.stopId) ? item.stopId : item.day ? dayPick(item.day) : ""}
          onPick={(v) => {
            const { stopId, day } = parsePick(trip, v);
            void repo().update(trip.id, "checklist", item.id, { stopId, day });
            toast(day ? `“${item.text}” is now for ${stopId ? (stops.get(stopId)?.stop.place ?? `day ${day}`) : `day ${day}`}` : `“${item.text}” is no longer linked`);
          }}
          onClose={() => setLinking(false)}
          generalLabel="Not linked (whole trip)"
          allowDays
          title="What is this for?"
        />
      )}
    </>
  );
}

/** A list's own page: a new name for it, or the whole list gone. Undo brings back either. */
export function ListSheet({ name, items, others, onClose }: { name: string; items: ChecklistItem[]; others: string[]; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [draft, setDraft] = useState(name);
  const same = others.find((o) => o.toLowerCase() === draft.trim().toLowerCase());
  const move = (to: string) => Promise.all(items.map((i) => repo().update(trip.id, "checklist", i.id, { group: to })));

  function rename(e: FormEvent) {
    e.preventDefault();
    const to = same ?? draft.trim().slice(0, 40);
    onClose();
    if (!to || to === name) return;
    void move(to);
    toast(same ? `${name} is now part of ${same}` : `${name} is now ${to}`, { label: "Undo", run: () => void move(name) });
  }
  function remove() {
    onClose();
    const kept = items.map((i) => lineToSave(trip, i, user.id));
    void Promise.all(items.map((i) => repo().remove(trip.id, "checklist", i.id)));
    toast(`Removed ${name}, ${items.length} ${items.length === 1 ? "thing" : "things"}`, { label: "Undo", run: () => kept.forEach((i) => void repo().add(trip.id, "checklist", i)) });
  }

  return (
    <Sheet open guard onClose={onClose} title={name}>
      <form onSubmit={rename}>
        <label className="td-lab" htmlFor="td-list-name">
          Name of the list
        </label>
        <div className="td-rename">
          <input id="td-list-name" value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} className="td-wf min-w-0" />
          <button type="submit" disabled={!draft.trim() || draft.trim() === name} className={paperBtn("navy")}>
            Save
          </button>
        </div>
        {same && <p className="td-hint mt-2">There is a list with this name already. What is on this one goes there.</p>}
      </form>
      <SheetLine icon="trash" label="Remove the whole list" sub={`${items.length} ${items.length === 1 ? "thing" : "things"} on it`} red onClick={remove} />
    </Sheet>
  );
}
