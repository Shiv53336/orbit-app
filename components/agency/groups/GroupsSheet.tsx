"use client";

/**
 * Groups on a big trip: buses that are counted on their own, families and pairs who share a room, and lists to
 * pick from. The organiser names a group, gives a bus its leader, and fills it by picking people, by pasting a
 * list of names, or by splitting everyone evenly. Nothing here is needed: a trip with no groups works as before.
 */
import { useMemo, useState, type FormEvent } from "react";
import { guests, travellers } from "@/lib/agency";
import { GROUP_KINDS, GROUP_NAME_MAX, addGroup, assign, groupOf, groupsOf, leaderOf, leadersOf, matchPasted, nextGroupName, removeGroup, renameGroup, setLeader, sizesLine, splitEvenly, unassign, ungrouped, type GroupKind } from "@/lib/groups/groups";
import { newId } from "@/lib/ids";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import { stepOf } from "@/lib/takeBack";
import type { SubGroup } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Segmented } from "../../ui/Segmented";
import { PaperButton } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Select, TextArea, TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { Chev, Glyph, SheetEnd, SheetTitle, many } from "../manage/bits";
import { undoing, useLatest } from "../people/records";
import { Block, Face, LINK, Note, PeoplePicker } from "./parts";

const PLURAL: Record<GroupKind, string> = { bus: "Buses", family: "Fami\u00ADlies", list: "Lists" };
const ADD: Record<GroupKind, string> = { bus: "Add a bus", family: "Add a family or pair", list: "Add a list" };

const people = (n: number) => many(n, "person", "people");

export function GroupsSheet({ start = "bus", onClose }: { start?: GroupKind; onClose: () => void }) {
  const { trip } = useTripData();
  const live = useLatest(trip);
  const [kind, setKind] = useState<GroupKind>(start);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [leader, setLeaderId] = useState("");
  // A bus holds the travellers who are counted; tour leaders are not, so they are not split between buses
  const all = useMemo(() => (kind === "bus" ? guests(trip) : travellers(trip)), [trip, kind]);
  const groups = useMemo(() => groupsOf(trip), [trip]);
  const mine = groups.filter((g) => g.kind === kind);
  const leaders = leadersOf(trip);
  const free = ungrouped(trip, kind, all);
  const meta = GROUP_KINDS.find((k) => k.key === kind)!;
  const open = groups.find((g) => g.id === openId) ?? null;

  const save = (next: SubGroup[]) =>
    repo()
      .updateTrip(trip.id, { groups: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the groups"));

  function startAdding() {
    setName(nextGroupName(groups, kind));
    setLeaderId("");
    setAdding(true);
  }

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = newId();
    void save(addGroup(groups, id, name, kind, leader || null));
    setAdding(false);
    // A family is filled straight away; buses are usually made first and split after
    if (kind !== "bus") setOpenId(id);
  }

  function even() {
    const next = splitEvenly(groups, all, kind);
    const was = live.current;
    void save(next);
    toast(sizesLine(next, all, kind), { label: "Undo", run: undoing(was.id, [stepOf(was, { groups: next })]) });
  }

  if (open) return <GroupEditor group={open} groups={groups} onSave={save} onBack={() => setOpenId(null)} onClose={onClose} />;

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Groups and buses</SheetTitle>} snapPoints={["half", "full"]} initialSnap="full">
      <div className="space-y-3">
        <p className="mg-say">Split a big group into buses, families and lists. You do not have to.</p>
        <Segmented label="Kind of group" value={kind} onChange={(k) => (setKind(k), setAdding(false))} options={GROUP_KINDS.map((k) => ({ key: k.key, label: PLURAL[k.key] }))} />
        <p className="t-label text-muted">{meta.hint}</p>

        {mine.length > 0 && (
          <div className={"pp-card mg-list"}>
            {mine.map((g) => {
              const lead = leaderOf(trip, g);
              return (
                <button key={g.id} type="button" onClick={() => setOpenId(g.id)} className="mg-p press">
                  <span aria-hidden className="mg-do mg-do-round">
                    {kind === "bus" ? <Glyph name="bus" /> : <Icon name={kind === "family" ? "users" : "tag"} className="w-5 h-5" strokeWidth={1.9} />}
                  </span>
                  <span className="mg-row-t">
                    <b>{g.name}</b>
                    <small>{kind === "bus" ? (lead ? `Leader: ${lead.name}` : "No leader yet") : g.members.length < 2 && kind === "family" ? "Add the people who share a room" : people(g.members.length)}</small>
                  </span>
                  {kind === "bus" && <span className="t-body font-bold text-ink tabular-nums shrink-0">{g.members.filter((id) => all.some((m) => m.id === id)).length}</span>}
                  <Chev />
                </button>
              );
            })}
          </div>
        )}

        {kind === "bus" && mine.length > 0 && (
          <div className={"pp-card p-4 space-y-2.5"}>
            <Note tone={free.length ? "warn" : "muted"}>{free.length ? `${people(free.length)} not on a bus yet.` : `Everyone is on a bus: ${people(all.length)}.`}</Note>
            {free.length > 0 && (
              <>
                <PaperButton className="w-full" onClick={even}>
                  Split {free.length === all.length ? "everyone" : `these ${free.length}`} evenly
                </PaperButton>
                <p className="t-label text-muted">Fills the emptier bus first and keeps each family on one bus. You can move people afterwards.</p>
              </>
            )}
          </div>
        )}

        {adding ? (
          <form onSubmit={add} className="pp-card p-4 space-y-3">
            <h3 className="t-title text-ink">{ADD[kind]}</h3>
            <TextField id="gr-name" label="Name" required maxLength={GROUP_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder={meta.example} autoFocus />
            {kind === "bus" && (
              <Select
                id="gr-leader"
                label="Leader"
                value={leader}
                onChange={(e) => setLeaderId(e.target.value)}
                helper={leaders.length < 2 ? "Name tour leaders on the Manage tab to give each bus its own." : "Counts this bus at roll call, on their own phone."}
              >
                <option value="">No leader yet</option>
                {leaders.map((l) => (
                  <option key={l.uid} value={l.uid}>
                    {l.name}
                  </option>
                ))}
              </Select>
            )}
            <div className="pp-acts">
              <PaperButton type="submit" tone="navy" disabled={!name.trim()}>
                Add
              </PaperButton>
              <PaperButton onClick={() => setAdding(false)}>Cancel</PaperButton>
            </div>
          </form>
        ) : (
          <PaperButton tone={mine.length ? "line" : "navy"} className="w-full" icon="plus" onClick={startAdding}>
            {ADD[kind]}
          </PaperButton>
        )}
      </div>
    </Sheet>
  );
}

type Adding = null | "pick" | "paste";

/** One group: its name, its leader, who is in it, and the three ways to add people. */
function GroupEditor({ group, groups, onSave, onBack, onClose }: { group: SubGroup; groups: SubGroup[]; onSave: (next: SubGroup[]) => Promise<unknown>; onBack: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const live = useLatest(trip);
  const [name, setName] = useState(group.name);
  const [adding, setAdding] = useState<Adding>(group.members.length ? null : "pick");
  const [picked, setPicked] = useState<string[]>([]);
  const [pasted, setPasted] = useState("");
  const all = useMemo(() => (group.kind === "bus" ? guests(trip) : travellers(trip)), [trip, group.kind]);
  const leaders = leadersOf(trip);
  const byId = new Map(all.map((m) => [m.id, m]));
  const inside = group.members.flatMap((id) => byId.get(id) ?? []);
  const outside = all.filter((m) => !group.members.includes(m.id));
  // People in no group of this kind come first: they are the ones still to place
  const elsewhere = (id: string) => (group.kind === "list" ? null : groupOf(groups, group.kind, id));
  const candidates = [...outside.filter((m) => !elsewhere(m.id)), ...outside.filter((m) => elsewhere(m.id))];
  const match = useMemo(() => matchPasted(pasted, outside), [pasted, outside]);

  function addPicked(ids: string[]) {
    if (!ids.length) return;
    const was = live.current;
    const next = assign(groups, group.id, ids);
    void onSave(next);
    toast(`${people(ids.length)} added to ${group.name}`, { label: "Undo", run: undoing(was.id, [stepOf(was, { groups: next })]) });
    setPicked([]);
    setPasted("");
    setAdding(null);
  }

  /** People picked or pasted that are in no group yet: closing asks before it drops them */
  const unsaved = (adding === "pick" && picked.length > 0) || (adding === "paste" && !!pasted.trim());

  async function remove() {
    if (!(await confirmAction({ title: `Remove ${group.name}?`, message: group.members.length ? `Its ${people(group.members.length)} stay on the trip. Only the group goes.` : "Only the group goes.", confirmLabel: "Remove", danger: true })))
      return;
    void onSave(removeGroup(groups, group.id));
    onBack();
  }

  return (
    <Sheet open onClose={onClose} guard={unsaved} dirty={unsaved} title={<SheetTitle>{group.name}</SheetTitle>} snapPoints={["half", "full"]} initialSnap="full">
      <div className="space-y-3">
        <button type="button" onClick={onBack} className={LINK}>
          <Icon name="chevronLeft" className="w-4 h-4" strokeWidth={2.4} />
          All groups
        </button>

        <div className="pp-card p-4 space-y-3">
          <TextField id="ge-name" label="Name" maxLength={GROUP_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== group.name && void onSave(renameGroup(groups, group.id, name))} />
          {group.kind === "bus" && (
            <Select
              id="ge-leader"
              label="Leader"
              value={leaderOf(trip, group)?.uid ?? ""}
              onChange={(e) => void onSave(setLeader(groups, group.id, e.target.value || null))}
              helper={leaders.length < 2 ? "Name tour leaders on the Manage tab to give each bus its own." : "Counts this bus at roll call, on their own phone."}
            >
              <option value="">No leader yet</option>
              {leaders.map((l) => (
                <option key={l.uid} value={l.uid}>
                  {l.name}
                </option>
              ))}
            </Select>
          )}
        </div>

        {adding === null && (
          <div className="pp-acts">
            <PaperButton tone="navy" icon="plus" onClick={() => setAdding("pick")} disabled={!outside.length}>
              Pick people
            </PaperButton>
            <PaperButton icon="copy" onClick={() => setAdding("paste")} disabled={!outside.length}>
              Paste a list
            </PaperButton>
          </div>
        )}

        {adding === "pick" && (
          <div className="pp-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="t-title text-ink">Pick people</h3>
              <button type="button" onClick={() => setAdding("paste")} className={LINK}>
                Paste a list instead
              </button>
            </div>
            <PeoplePicker
              people={candidates}
              picked={picked}
              onChange={setPicked}
              label={`People to add to ${group.name}`}
              phoneOf={(m) => recordOf(trip, m.id).phone}
              note={(m) => {
                const g = elsewhere(m.id);
                return g ? `Now in ${g.name}: picking moves them` : undefined;
              }}
              empty="Everyone on the trip is already in this group."
            />
          </div>
        )}

        {adding === "paste" && (
          <div className="pp-card p-4 space-y-3">
            <h3 className="t-title text-ink">Paste a list of names</h3>
            <TextArea
              id="ge-paste"
              label="Names, one per line"
              rows={5}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={"Siti Aminah binti Yusof\nMuhammad Hafiz bin Abdullah"}
              helper="From your sheet or a message. Numbers in front and phone numbers are ignored."
              autoFocus
            />
            {pasted.trim() && (
              <div className="space-y-1">
                <Note tone={match.found.length ? "muted" : "warn"}>{match.found.length ? `${people(match.found.length)} found on this trip.` : "None of these names are on this trip."}</Note>
                {match.unknown.length > 0 && (
                  <Note tone="warn">
                    Not found, or could be two people: {match.unknown.slice(0, 6).join(", ")}
                    {match.unknown.length > 6 ? ` and ${match.unknown.length - 6} more` : ""}. Pick them by hand.
                  </Note>
                )}
              </div>
            )}
            <div className="pp-acts">
              <PaperButton tone="navy" disabled={!match.found.length} onClick={() => addPicked(match.found.map((m) => m.id))}>
                {match.found.length ? `Add ${match.found.length}` : "Add"}
              </PaperButton>
              <PaperButton onClick={() => (setPasted(""), setAdding(null))}>Cancel</PaperButton>
            </div>
          </div>
        )}

        <Block title={`In ${group.name}`} count={people(inside.length)}>
          {inside.length === 0 && <p className="px-4 py-3 t-label text-muted">Nobody yet.</p>}
          {inside.map((m) => (
            <div key={m.id} className="min-h-14 pl-4 pr-1.5 py-1.5 flex items-center gap-3">
              <Face name={m.name} />
              <span className="flex-1 min-w-0 t-body font-semibold text-ink break-words">{m.name}</span>
              <button
                type="button"
                onClick={() => void onSave(unassign(groups, group.id, [m.id]))}
                aria-label={`Take ${m.name} out of ${group.name}`}
                className="press w-12 h-12 rounded-full text-muted flex items-center justify-center shrink-0"
              >
                <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
              </button>
            </div>
          ))}
        </Block>

        <button type="button" onClick={() => void remove()} className="press w-full min-h-12 t-label font-semibold text-danger">
          Remove this group
        </button>
        {adding === "pick" && (
          <SheetEnd>
            <div className="pp-acts">
              <PaperButton tone="navy" disabled={!picked.length} onClick={() => addPicked(picked)}>
                {picked.length ? `Add ${picked.length} to ${group.name}` : "Pick people to add"}
              </PaperButton>
              <PaperButton onClick={() => (setPicked([]), setAdding(null))}>Cancel</PaperButton>
            </div>
          </SheetEnd>
        )}
      </div>
    </Sheet>
  );
}
