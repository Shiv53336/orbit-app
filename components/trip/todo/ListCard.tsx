"use client";

import { useRef, useState } from "react";
import { useNow } from "@/lib/hooks";
import { repo } from "@/lib/repo";
import { dayLong } from "@/lib/soon";
import type { ChecklistItem } from "@/lib/types";
import { paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { useFlip } from "../../ui/motion";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useStopIndex } from "../parts";
import { StopPickerSheet, dayPick, parsePick } from "../StopPicker";
import { useTripData } from "../TripContext";
import { SheetLine } from "./bits";
import { GroupCard } from "./GroupCard";

/** "Tuesday 29 December, Ramnagar Fort" for an item tied to a stop, the day alone for a whole day, "" when it isn't linked. */
function useItemLink(): (item: ChecklistItem) => string {
  const { trip } = useTripData();
  const stops = useStopIndex();
  const now = useNow(60_000);
  return (item) => {
    const at = item.stopId ? stops.get(item.stopId) : undefined;
    if (at) return `${dayLong(trip, at.day, now)}, ${at.stop.place}`;
    return item.day && item.day <= trip.days.length ? dayLong(trip, item.day, now) : "";
  };
}

/** A checklist: tick what is done, tap the words for more, and the last row adds the next thing. */
export function ListCard({ name, items, unfold, onTick, onAdd }: { name: string; items: ChecklistItem[]; /** See GroupCard */ unfold?: number; onTick: (item: ChecklistItem, done: boolean) => void; onAdd: (text: string) => void }) {
  const link = useItemLink();
  const [openId, setOpenId] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const done = items.filter((i) => i.done).length;
  // What is done goes to the end; within that, the order it was added
  const shown = [...items].sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt);
  useFlip(list, [shown.map((i) => i.id).join("|")]);
  const open = items.find((i) => i.id === openId);

  return (
    <GroupCard title={name} done={done} total={items.length} startFolded={done === items.length} unfold={unfold}>
      <ul ref={list}>
        {shown.map((item) => {
          const sub = link(item);
          return (
            <li key={item.id} data-flip={item.id} className={cn("td-tr", item.done && "td-done")}>
              <button type="button" role="checkbox" aria-checked={item.done} aria-label={item.text} onClick={() => onTick(item, !item.done)} className="td-ck">
                <i aria-hidden>
                  <Icon name="check" className="w-[15px] h-[15px]" strokeWidth={3} />
                </i>
              </button>
              <button type="button" onClick={() => setOpenId(item.id)} className="td-main">
                <span>
                  <b>{item.text}</b>
                  {sub && <small>{sub}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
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
          <input autoFocus value={text} maxLength={120} onChange={(e) => setText(e.target.value)} onBlur={() => !text.trim() && setTyping(false)} onKeyDown={(e) => e.key === "Escape" && setTyping(false)} placeholder="What else?" aria-label={`Add to ${name}`} enterKeyHint="done" />
          <button type="submit" disabled={!text.trim()} className="disabled:opacity-45">
            Add
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => setTyping(true)} aria-label={`Add to ${name}`} className="td-more">
          <span aria-hidden>
            <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
          </span>
          Add to this list
        </button>
      )}
      {open && <ItemSheet name={name} item={open} link={link(open)} onTick={onTick} onClose={() => setOpenId(null)} />}
    </GroupCard>
  );
}

/** One thing on a checklist: tick it, change its words, say what day or stop it is for, or take it off. */
function ItemSheet({ name, item, link, onTick, onClose }: { name: string; item: ChecklistItem; link: string; onTick: (item: ChecklistItem, done: boolean) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const stops = useStopIndex();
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
    toast(`Removed “${item.text}”`, { label: "Undo", run: () => void repo().add(trip.id, "checklist", item) });
  }

  return (
    <>
      <Sheet
        open
        onClose={() => {
          rename(true);
          onClose();
        }}
        title={name}
      >
        {draft === null ? (
          <div className="td-sh">
            <span>
              <b>{item.text}</b>
              {link && <small>{link}</small>}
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
        <div>
          <SheetLine icon="pencil" label="Change the words" onClick={() => setDraft((d) => d ?? item.text)} />
          <SheetLine icon="calendar" label={link ? "Change its day or stop" : "Link it to a day or stop"} sub={link || "Shows when it is needed"} onClick={() => setLinking(true)} />
          <SheetLine icon="trash" label="Remove from the list" red onClick={() => void remove()} />
        </div>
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
