"use client";

import { useEffect, useId, useRef, useState } from "react";
import { leadOn, type CrewLeader, type TripLead } from "@/lib/crew";
import { fmtSpan, hasDates, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { tripDialCountries, whatsappUrl } from "@/lib/people";
import { deviceRegion, dialCountries } from "@/lib/phone";
import type { AppUser } from "@/lib/types";
import { AgencyLogo } from "../AgencyLogo";
import { PaperButton, RoundButton } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { toast } from "../../ui/Toast";
import { initialOf } from "../../ui/Avatar";
import { Glyph, hueOf, many } from "../manage/bits";
import { send, useDevice } from "../share";
import { firstName, saveLeads, type Crew } from "./actions";
import { LeaderForm } from "./LeaderForm";

/** One tour leader's badge: who they are, their number and their trips, with the ways to reach them under it. */
export function LeaderBadge({ leader, crewing, agency, onTrips, onClose }: { leader: CrewLeader; crewing: Crew; user: AppUser; agency: { name: string; logo?: string | null }; onTrips: () => void; onClose: () => void }) {
  const { crew, trips, saveCrew } = crewing;
  const [editing, setEditing] = useState(false);
  const now = useNow(60_000);
  const device = useDevice();
  const titleId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  // The page under the badge is out of reach until it closes, and the focus goes back to the row that opened it
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const host = document.getElementById(OVERLAY_ROOT_ID);
    const marked = [...(host?.children ?? [])].filter((el) => el !== root.current && !el.hasAttribute("inert"));
    for (const el of marked) el.setAttribute("inert", "");
    head.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => opener?.isConnected && opener.focus({ preventScroll: true }));
    };
  }, []);

  const mine = trips.flatMap((t) => {
    const lead = leadOn(t, leader, crew);
    return lead ? [{ t, lead }] : [];
  });
  const first = firstName(leader.name);
  const countries = mine[0] ? tripDialCountries(mine[0].t) : dialCountries({ region: deviceRegion() });
  const chat = leader.phone ? whatsappUrl(leader.phone, "", countries, device === "computer") : null;
  const at = (state: TripLead["state"]) => mine.some((x) => x.lead.state === state);
  const standing = leader.uid || at("leads") ? "In the app" : at("joined") ? "Joined, waits for your yes" : at("asked") ? "Asks to join, waits for your yes" : mine.length ? "Invited, not joined yet" : "Not on a trip yet";
  const digits = leader.phone.replace(/[^\d+]/g, "");

  async function remove() {
    const leading = mine.filter((x) => x.lead.state === "leads");
    const ok = await confirmAction({
      title: `Remove ${first} from your tour leaders?`,
      message: mine.length
        ? `${first} no longer leads ${many(mine.length, "trip")}. ${leading.length ? "Payments, phone numbers and roll call close for them there, and they leave those trips. " : ""}They can still open trips that are over, until you take them off those.`
        : "You can add them again at any time.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    for (const x of mine) if (!(await saveLeads(x.t, [], [x.lead], { off: "leave", crewing }))) return;
    saveCrew(
      crew.filter((l) => l.id !== leader.id),
      mine.length > 0,
    );
    onClose();
    toast(`${first} is no longer a tour leader`, mine.length ? undefined : { label: "Undo", run: () => saveCrew(crew) });
  }

  return (
    <Overlay>
      <div ref={root} role="dialog" aria-modal="true" aria-labelledby={titleId} className="mg-badge animate-fade-up motion-reduce:animate-none">
        <div className="mg-badge-top">
          <h1 ref={head} id={titleId} tabIndex={-1} className="outline-none">
            Tour leader
          </h1>
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </div>
        <div className="mg-badge-mid">
          <div className="mg-card">
            <u className="mg-lan" aria-hidden />
            <div className="mg-card-top">
              <div className="mg-card-band">
                <u className="mg-slot" aria-hidden />
                <div className="flex-1 min-w-0">
                  <h2>Tour leader</h2>
                  <small>{agency.name}</small>
                </div>
                <AgencyLogo name={agency.name} logo={agency.logo} className="w-11 h-11 rounded-xl t-title" />
              </div>
              <div className="mg-card-who">
                <i aria-hidden className={`mg-h${hueOf(leader.name)}`}>
                  {initialOf(leader.name)}
                </i>
                <div>
                  <b>{leader.name}</b>
                  <small>{standing}</small>
                </div>
              </div>
              <dl>
                <div>
                  <dt>Mobile</dt>
                  <dd className={leader.phone ? undefined : "mg-none"}>{leader.phone || "Not added"}</dd>
                </div>
                {mine.length ? (
                  mine.map(({ t, lead }) => (
                    <div key={t.id}>
                      <dt>{!hasDates(t) ? "No dates yet" : tripPhase(t, now).phase === "live" ? "Now" : fmtSpan(t.startDate, t.startDate)}</dt>
                      <dd>
                        {t.name}
                        {lead.state === "waiting" && <small>Waiting for them to join</small>}
                        {(lead.state === "joined" || lead.state === "asked") && <small>To confirm</small>}
                      </dd>
                    </div>
                  ))
                ) : (
                  <div>
                    <dt>Trips</dt>
                    <dd className="mg-none">None yet</dd>
                  </div>
                )}
              </dl>
            </div>
            <div className="mg-card-foot">
              <PaperButton tone="gold" className="w-full" onClick={onTrips}>
                <Glyph name="flag" />
                Choose trips
              </PaperButton>
            </div>
          </div>
        </div>
        <div className="mg-badge-foot">
          <p>Sees only the trips you choose.</p>
          <div>
            {chat && (
              <button type="button" className="press" onClick={() => void send({ way: "whatsapp", url: chat }, { title: leader.name, text: "" })}>
                <Glyph name="chat" />
                WhatsApp
              </button>
            )}
            {digits && (
              <a href={`tel:${digits}`} className="press">
                <Glyph name="phone" />
                Call
              </a>
            )}
            <button type="button" className="press" onClick={() => setEditing(true)}>
              <Icon name="pencil" className="w-5 h-5" strokeWidth={1.9} />
              Edit
            </button>
            <button type="button" className="press" onClick={() => void remove()}>
              <Icon name="trash" className="w-5 h-5" strokeWidth={1.9} />
              Remove
            </button>
          </div>
        </div>
        {editing && (
          <LeaderForm
            crew={crew}
            leader={leader}
            onClose={() => setEditing(false)}
            onSave={(next) => {
              const was = crew;
              // It has said why not: what was typed stays on screen
              if (!saveCrew(next)) return;
              setEditing(false);
              toast("Saved", { label: "Undo", run: () => saveCrew(was) });
            }}
          />
        )}
      </div>
    </Overlay>
  );
}
