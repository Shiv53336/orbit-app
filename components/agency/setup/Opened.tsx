"use client";

import { useState, type ReactNode } from "react";
import { agencyTrips, openAgencySetup, type Agency } from "@/lib/agency";
import { payWays, type LogoPick } from "@/lib/agencySetup";
import { currencyForLocale } from "@/lib/money";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, PaperHead, Ticket } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { LeadersPage } from "../leaders/LeadersPage";
import { useNewTrip } from "../AgencyHome";
import { ShopFront } from "./ShopFront";

function Next({ icon, title, text, onClick }: { icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <Icon name="chevronRight" strokeWidth={1.9} />
    </button>
  );
}

/** Right after "Open my agency": the shutter is up, and what an agency usually does next. */
export function Opened({ user, agency, trips, pick, notice, onHow }: { user: AppUser; agency: Agency; trips: Trip[] | null; pick: LogoPick; notice: ReactNode; onHow: () => void }) {
  // The person's own trips are not the agency's
  const mine = agencyTrips(trips ?? [], user.id);
  const newTrip = useNewTrip(user, agency, mine);
  const { start } = newTrip;
  const [leaders, setLeaders] = useState(false);
  const ways = payWays(agency.how);
  const rupees = currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language) === "INR";
  return (
    <>
      <Ticket
        label="Your agency"
        stub={
          <div className="pp-acts su-acts">
            <PaperButton tone="gold" icon="plus" onClick={start}>
              {mine.length ? "New trip" : "First trip"}
            </PaperButton>
            <PaperButton onClick={() => openAgencySetup(user.id, false)}>Look around</PaperButton>
          </div>
        }
      >
        <ShopFront name={agency.name} pick={pick} open opening />
      </Ticket>
      {notice}
      <section className="pp-blk" style={{ paddingTop: 22 }}>
        <PaperHead title="Next, when you are ready" />
        <div className="su-next">
          <Next icon="file" title="Import an itinerary" text="A PDF, a photo or a WhatsApp message" onClick={() => newTrip.startFrom("import")} />
          <Next icon="flag" title="Add your tour leaders" text="As many as you need" onClick={() => setLeaders(true)} />
          <Next icon="wallet" title="How travellers pay you" text={ways.length ? ways.join(". ") : rupees ? "UPI or bank details" : "Your pay page or bank details"} onClick={onHow} />
        </div>
      </section>
      {leaders && <LeadersPage user={user} onClose={() => setLeaders(false)} />}
      {newTrip.sheets}
    </>
  );
}
