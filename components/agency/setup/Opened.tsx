"use client";

import { useState } from "react";
import { agencyTrips, openAgencySetup, type Agency } from "@/lib/agency";
import { payWays, type LogoPick } from "@/lib/agencySetup";
import { currencyForLocale } from "@/lib/money";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, PaperHead, Ticket } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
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

/** Leaders belong to a trip, and to have joined it first: so this says how, and offers the trip to start with. */
function LeadersHow({ onTrip, onClose }: { onTrip: () => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Your tour leaders">
      <ol className="su-steps">
        <li>Make a trip and send its invite link to your leader.</li>
        <li>When they have joined, open the trip&apos;s Manage tab, then Leader&apos;s pack.</li>
        <li>Tap Make a tour leader. They can then run that trip with you.</li>
      </ol>
      <PaperButton tone="navy" className="w-full" onClick={onTrip}>
        First trip
      </PaperButton>
    </Sheet>
  );
}

/** Right after "Open my agency": the shutter is up, and what an agency usually does next. */
export function Opened({ user, agency, trips, pick, onHow }: { user: AppUser; agency: Agency; trips: Trip[] | null; pick: LogoPick; onHow: () => void }) {
  const newTrip = useNewTrip(user, agency, agencyTrips(trips ?? [], user.id));
  const { start } = newTrip;
  const [leaders, setLeaders] = useState(false);
  const ways = payWays(agency.how);
  const rupees = currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language) === "INR";
  // The new-trip pages can open right at the import; the older sheet lists it first
  const importPlan = () => ("startFrom" in newTrip && typeof newTrip.startFrom === "function" ? newTrip.startFrom("import") : start());
  return (
    <>
      <Ticket
        label="Your agency"
        stub={
          <div className="pp-acts su-acts">
            <PaperButton tone="gold" icon="plus" onClick={start}>
              {trips?.length ? "New trip" : "First trip"}
            </PaperButton>
            <PaperButton onClick={() => openAgencySetup(user.id, false)}>Look around</PaperButton>
          </div>
        }
      >
        <ShopFront name={agency.name} pick={pick} open opening />
      </Ticket>
      <section className="pp-blk" style={{ paddingTop: 22 }}>
        <PaperHead title="Next, when you are ready" />
        <div className="su-next">
          <Next icon="file" title="Import an itinerary" text="A PDF, a photo or a WhatsApp message" onClick={importPlan} />
          <Next icon="flag" title="Add your tour leaders" text="As many as you need" onClick={() => setLeaders(true)} />
          <Next icon="wallet" title="How travellers pay you" text={ways.length ? ways.join(". ") : rupees ? "UPI or bank details" : "Your pay page or bank details"} onClick={onHow} />
        </div>
      </section>
      {leaders && (
        <LeadersHow
          onClose={() => setLeaders(false)}
          onTrip={() => {
            setLeaders(false);
            start();
          }}
        />
      )}
      {newTrip.sheets}
    </>
  );
}
