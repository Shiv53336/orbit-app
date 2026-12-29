"use client";

import { useEffect, useMemo, useState } from "react";
import { findsPerson } from "@/lib/names";
import { recordOf } from "@/lib/people";
import { restoreDefaultForm } from "@/lib/safetyFile/cloud";
import { readDefaultForm } from "@/lib/safetyFile/phone";
import { allHere, countedBy, countedByGroup, nameIn, rollHistory, rollLine } from "@/lib/safetyFile/rolls";
import { filledByLabel, signOverview, versionsOf, type SignRow } from "@/lib/safetyFile/signed";
import type { RollEntry, SafetyData, SafetyForm } from "@/lib/safetyFile/types";
import { PaperButton, PaperHead, PaperPage, People as Faces, Ticket } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { Chip, IconTile, Progress, firstName } from "../kit";
import { useListSearch } from "../People";
import { Face, SheetTitle, datesOf, many } from "../people/parts";
import { FormEditor, StartForm } from "./FormEditor";
import { HandOver } from "./HandOver";
import { IncidentList, IncidentSheet } from "./Incidents";
import { CARD, Drawing, DrawnCard, Note, SignedPaper, fmtWhen } from "./parts";
import { SignRemindSheet } from "./Remind";
import { SignFlow } from "./SignFlow";

/**
 * The trip's safety file, for the people who run it: the form travellers sign, who has signed and whose
 * answers need a look, every roll call, the incident log, and the one file that holds all of it.
 */
export function SafetyPage({ data, onClose }: { data: SafetyData; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [editing, setEditing] = useState<{ form: SafetyForm; isNew: boolean } | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [reminding, setReminding] = useState<SignRow[] | null>(null);
  const [filling, setFilling] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [incident, setIncident] = useState(false);
  const [file, setFile] = useState(false);
  const [own, setOwn] = useState<SafetyForm | null>(null);
  const owner = trip.agency?.ownerId === user.id;

  // The agency's own saved form, for a trip that has none yet (the owner's account holds it)
  useEffect(() => {
    if (!owner) return;
    setOwn(readDefaultForm(user.id));
    let live = true;
    void restoreDefaultForm(user.id).then((f) => live && f && setOwn(f));
    return () => {
      live = false;
    };
  }, [owner, user.id]);

  const form = data.form;
  const o = useMemo(() => signOverview(trip, form, data.signed), [trip, form, data.signed]);
  const rolls = useMemo(() => rollHistory(trip, data.rolls), [trip, data.rolls]);
  const toAsk = [...o.notSigned, ...o.old];
  const row = person ? o.rows.find((r) => r.member.id === person) : null;

  return (
    <>
      <PaperPage className="ag-page" title="Safety file" onClose={onClose} trip={trip} pill={<span className="truncate max-w-[70vw]">{trip.name}</span>} heading="Safety file" sub={datesOf(trip)} side={o.total ? <Faces trip={trip} /> : undefined}>
        <Ticket
          live
          label="The form travellers sign"
          stub={
            form && data.loaded ? (
              <div className="pp-acts">
                {toAsk.length > 0 && (
                  <PaperButton tone="gold" icon="bell" onClick={() => setReminding(toAsk)} aria-label={toAsk.length === 1 ? `Remind ${firstName(toAsk[0].member.name)} to sign` : `Remind the ${toAsk.length} who have not signed`}>
                    Remind {toAsk.length === 1 ? firstName(toAsk[0].member.name) : toAsk.length}
                  </PaperButton>
                )}
                <PaperButton icon="pencil" onClick={() => setEditing({ form, isNew: false })}>
                  Edit form
                </PaperButton>
              </div>
            ) : undefined
          }
        >
          <div className="tv-side sf-side">
            <div>
              {!data.loaded ? (
                <h2 className="tv-h">Opening the file…</h2>
              ) : !form ? (
                <>
                  <h2 className="tv-h">No form yet</h2>
                  <p className="pp-note">Pick one below and make it yours. Every traveller then signs it on their own phone before the trip.</p>
                </>
              ) : (
                <>
                  <h2 className="tv-h tabular-nums">{o.total ? `${o.signed.length} of ${o.total} signed` : "No travellers yet"}</h2>
                  <p className="pp-note">{o.total === 0 ? "Add travellers to the trip: each one is asked to sign." : toAsk.length ? "Travellers sign from the card at the top of their Plan." : "Everyone on your list has signed the form as it stands."}</p>
                </>
              )}
            </div>
            <Drawing name="form" />
          </div>
          {form && data.loaded && (
            <div className="space-y-2.5 pt-3">
              {o.total > 0 && <Progress value={o.signed.length} total={o.total} height="h-1.5" label={`${o.signed.length} of ${o.total} travellers have signed`} />}
              {o.look.length > 0 && <Chip tone="warn">{o.look.length === 1 ? "1 needs a look" : `${o.look.length} need a look`}</Chip>}
              <p role="group" aria-label="The form" className="pp-note">
                <b className="text-ink">{form.title}</b>, {many(form.parts.length, "part")}. Last changed <span className="tabular-nums">{fmtWhen(form.updatedAt)}</span>
              </p>
            </div>
          )}
        </Ticket>

        {data.loaded && !form && (
          <section aria-label="Set up the form" className="sf-part">
            <StartForm own={own} onPick={(f) => setEditing({ form: f, isNew: true })} />
          </section>
        )}
        {data.loaded && form && <People overview={o} unsent={data.unsent} onOpen={setPerson} />}

        <section aria-labelledby="sf-rolls" className="sf-part">
          <PaperHead id="sf-rolls" title="Roll calls" side={rolls.length ? `${rolls.length} kept` : undefined} />
          {rolls.length === 0 ? (
            <DrawnCard pic="lead" title="None yet" text="Every roll call you take on this trip is kept here with its time, the place, who counted and who was missing." />
          ) : (
            <ul className={cn(CARD, "sf-rows")}>
              {rolls.map((e) => (
                <RollRow key={e.id} entry={e} unsent={data.unsent.includes(e.id)} />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="sf-log" className="sf-part">
          <PaperHead id="sf-log" title="Incident log" />
          <IncidentList items={data.incidents} unsent={data.unsent} />
          <PaperButton className="w-full" icon="plus" onClick={() => setIncident(true)}>
            Write down an incident
          </PaperButton>
        </section>

        <section aria-labelledby="sf-file" className="sf-part">
          <PaperHead id="sf-file" title="Hand-over file" />
          <div className={cn(CARD, "p-4 space-y-3.5")}>
            <p className="pp-note">One file with the trip, the traveller list, every signed form with its signature and time, every roll call and the incident log. It is made on this phone, with or without signal.</p>
            <PaperButton tone="navy" className="w-full" icon="file" onClick={() => setFile(true)}>
              Make the hand-over file
            </PaperButton>
          </div>
        </section>

        <div className="sf-part">
          <Note icon="lock">Only your agency and this trip&apos;s tour leaders can read travellers&apos; answers, the roll calls and the incident log. A traveller sees only their own signed form.</Note>
          <Note icon="info" tone="gold">
            This is a record you keep. Orbit does not check it, and it has not been checked against any law or registration rule. A “yes” is the traveller&apos;s own answer for you to read; Orbit does not say who is fit to travel.
          </Note>
        </div>
      </PaperPage>

      {row && (
        <PersonSheet
          row={row}
          hasForm={!!form}
          onClose={() => setPerson(null)}
          onView={() => {
            setViewing(row.member.id);
            setPerson(null);
          }}
          onFill={() => {
            setFilling(row.member.id);
            setPerson(null);
          }}
          onRemind={() => {
            setReminding([row]);
            setPerson(null);
          }}
        />
      )}
      {viewing && <SignedSheet memberId={viewing} data={data} onClose={() => setViewing(null)} />}
      {reminding && form && <SignRemindSheet rows={reminding} formTitle={form.title} onClose={() => setReminding(null)} />}
      {filling && <SignFlow memberId={filling} onClose={() => setFilling(null)} />}
      {editing && <FormEditor initial={editing.form} isNew={editing.isNew} signedCount={o.signed.length} onClose={() => setEditing(null)} />}
      {incident && <IncidentSheet onClose={() => setIncident(false)} />}
      {file && <HandOver data={data} onClose={() => setFile(false)} />}
    </>
  );
}

type Filter = "look" | "todo" | "signed";

/** The list of travellers: whose answers need a look, who still has to sign, who has. */
function People({ overview: o, unsent, onOpen }: { overview: ReturnType<typeof signOverview>; unsent: string[]; onOpen: (memberId: string) => void }) {
  const { trip } = useTripData();
  const todo = [...o.old, ...o.notSigned];
  const [filter, setFilter] = useState<Filter>(o.look.length ? "look" : todo.length ? "todo" : "signed");
  const rows = filter === "look" ? o.look : filter === "todo" ? todo : o.signed;
  const search = useListSearch(rows.length, `Search ${rows.length} travellers`);
  const listed = rows.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone));
  if (!o.total) return null;
  const empty: Record<Filter, string> = { look: "Nobody has answered yes to a question.", todo: "Nobody is left to sign.", signed: "Nobody has signed yet." };
  return (
    <section aria-label="Travellers and the form" className="sf-part">
      <div role="group" aria-label="Which travellers to show" className="pp-tabs sf-tabs">
        {(
          [
            ["look", "Need a look", o.look.length],
            ["todo", "To sign", todo.length],
            ["signed", "Signed", o.signed.length],
          ] as const
        ).map(([key, word, n]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {word}, {n}
          </button>
        ))}
      </div>
      {search.box}
      {listed.length === 0 ? (
        <p className={cn(CARD, "px-4 py-3.5 t-label text-muted")}>{search.query ? "No one by that name in this list." : empty[filter]}</p>
      ) : (
        <ul className={cn(CARD, "sf-rows")}>
          {listed.map((r) => (
            <li key={r.member.id}>
              <button type="button" onClick={() => onOpen(r.member.id)} className="sf-row press">
                <Face name={r.member.name} />
                <span className="flex-1 min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="t-body font-semibold text-ink [overflow-wrap:anywhere]">{r.member.name}</span>
                    {r.state === "old" && <Chip tone="warn">Earlier wording</Chip>}
                    {r.state === "none" && <Chip tone="navy">Not signed</Chip>}
                  </span>
                  {filter === "look" ? (
                    r.flags.map((f, i) => (
                      <span key={i} className="block t-label text-ink mt-1 [overflow-wrap:anywhere]">
                        <span className="font-semibold text-muted">{f.question}</span> <span className="font-bold text-gold-800">Yes{f.details ? `: ${f.details}` : ""}</span>
                      </span>
                    ))
                  ) : (
                    <span className="block t-caption font-medium text-muted [overflow-wrap:anywhere]">
                      {r.latest ? (
                        <>
                          Signed <span className="tabular-nums">{fmtWhen(r.latest.signedAt)}</span>
                          {r.filledBy ? ` · filled in by ${r.filledBy}` : ""}
                          {unsent.includes(r.latest.id) ? " · on this phone, not sent yet" : ""}
                        </>
                      ) : r.member.userId ? (
                        "In the app"
                      ) : (
                        "Not in the app yet: they can sign on your phone"
                      )}
                    </span>
                  )}
                </span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What can be done for one traveller: read what they signed, let them sign on this phone, remind them. */
export function PersonSheet({ row, hasForm, onClose, onView, onFill, onRemind }: { row: SignRow; hasForm: boolean; onClose: () => void; onView: () => void; onFill: () => void; onRemind: () => void }) {
  const first = firstName(row.member.name);
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>{row.member.name}</SheetTitle>}>
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">
          {row.latest ? (
            <>
              {row.state === "old" ? "Signed an earlier wording of the form, " : "Signed "}
              <span className="tabular-nums">{fmtWhen(row.latest.signedAt)}</span>
              {row.versions > 1 ? ` · ${row.versions} signed versions kept` : ""}
              {row.filledBy ? ` · filled in by ${row.filledBy}` : ""}
            </>
          ) : (
            `Has not signed yet${row.member.userId ? "" : " · not in the app yet"}`
          )}
        </p>
        {row.flags.length > 0 && (
          <div className="rounded-2xl bg-gold-50 border border-gold-200 p-3.5 space-y-2">
            <p className="t-label font-bold text-gold-800">Answered yes</p>
            {row.flags.map((f, i) => (
              <p key={i} className="t-label text-ink [overflow-wrap:anywhere]">
                <span className="font-semibold">{f.question}</span>
                <span className="block whitespace-pre-line">{f.details || "No details given."}</span>
              </p>
            ))}
          </div>
        )}
        <div className="space-y-2">
          {row.latest && (
            <PaperButton tone="navy" className="w-full" icon="file" onClick={onView}>
              Read the signed form
            </PaperButton>
          )}
          {hasForm && (
            <PaperButton className="w-full" icon="pencil" onClick={onFill}>
              {row.latest ? `${first} signs again on this phone` : "Fill in on this phone"}
            </PaperButton>
          )}
          {hasForm && row.state !== "signed" && (
            <PaperButton className="w-full" icon="bell" onClick={onRemind}>
              Send {first} a reminder
            </PaperButton>
          )}
        </div>
        {hasForm && <p className="t-label text-muted">A form filled in on your phone says so, with your name.</p>}
      </div>
    </Sheet>
  );
}

/** One traveller's signed form, with every earlier version still there to read. */
export function SignedSheet({ memberId, data, onClose }: { memberId: string; data: SafetyData; onClose: () => void }) {
  const { trip } = useTripData();
  const versions = versionsOf(data.signed, memberId);
  const [at, setAt] = useState(versions.length - 1);
  const shown = versions[Math.min(at, versions.length - 1)];
  const name = trip.members.find((m) => m.id === memberId)?.name ?? shown?.memberName ?? "Signed form";
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>{name}</SheetTitle>} snapPoints={["half", "full"]} initialSnap="full">
      {!shown ? (
        <p className="t-body text-muted">Nothing signed yet.</p>
      ) : (
        <div className="space-y-3">
          <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">
            {shown.form.title} · version {versions.indexOf(shown) + 1} of {versions.length}
            {versions.indexOf(shown) === versions.length - 1 ? (versions.length > 1 ? ", the one that stands" : "") : ", replaced by a later one"}
          </p>
          {versions.length > 1 && (
            <div role="group" aria-label="Signed versions" className="flex flex-wrap gap-1.5">
              {versions.map((v, i) => (
                <button key={v.id} type="button" aria-pressed={v.id === shown.id} onClick={() => setAt(i)} className={cn("press min-h-12 px-3.5 rounded-xl border t-label font-bold tabular-nums", v.id === shown.id ? "bg-navy border-navy text-white dark:bg-orbit-600 dark:border-orbit-600" : "bg-well border-line text-muted")}>
                  {i + 1}: {fmtWhen(v.signedAt)}
                </button>
              ))}
            </div>
          )}
          <SignedPaper signed={shown} filledBy={filledByLabel(trip, shown)} unsent={data.unsent.includes(shown.id)} />
        </div>
      )}
    </Sheet>
  );
}

function RollRow({ entry: e, unsent }: { entry: RollEntry; unsent: boolean }) {
  const [open, setOpen] = useState(false);
  const who = countedBy(e);
  const span = e.at - e.startedAt >= 60_000 ? `${fmtWhen(e.startedAt)} to ${fmtWhen(e.at)}` : fmtWhen(e.startedAt);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="sf-row press">
        <IconTile icon="flag" tone={e.missing.length ? "gold" : "navy"} />
        <span className="flex-1 min-w-0">
          <span className="block t-body font-semibold text-ink [overflow-wrap:anywhere]">{e.label}</span>
          <span className="block t-caption font-medium text-muted tabular-nums [overflow-wrap:anywhere]">
            {span} · {rollLine(e)}
          </span>
        </span>
        <Icon name="chevronDown" className={cn("w-4 h-4 text-muted shrink-0 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} strokeWidth={2.2} />
      </button>
      {open && (
        <div className="px-4 pb-3.5 space-y-2 t-label">
          {e.missing.length > 0 ? (
            <p className="text-ink [overflow-wrap:anywhere]">
              <span className="font-bold text-gold-800">Missing: </span>
              {e.missing.map((id) => nameIn(e, id)).join(", ")}
            </p>
          ) : (
            <p className="font-bold text-success">{allHere(e)}</p>
          )}
          {e.here.length > 0 && (
            <p className="text-muted [overflow-wrap:anywhere]">
              <span className="font-bold">Here: </span>
              {e.here.map((id) => nameIn(e, id)).join(", ")}
            </p>
          )}
          {!!e.away?.length && (
            <p className="text-muted [overflow-wrap:anywhere]">
              <span className="font-bold">Not coming: </span>
              {e.away.map((id) => nameIn(e, id)).join(", ")}
            </p>
          )}
          <p className="text-muted [overflow-wrap:anywhere]">
            {who ? `Counted by ${who}.` : ""} {countedByGroup(e) ? `By bus: ${countedByGroup(e)}.` : ""} {e.legacy ? "This is the latest count saved on the trip; counts from before roll calls were kept are not in the file." : unsent ? "On this phone, sends when you have signal." : ""}
          </p>
        </div>
      )}
    </li>
  );
}
