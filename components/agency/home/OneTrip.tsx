"use client";

import type { CrewLeader } from "@/lib/crew";
import { toISODate } from "@/lib/dates";
import { leadStand, payStand, type Stand } from "@/lib/manage";
import { formatMoney } from "@/lib/money";
import type { Trip } from "@/lib/types";
import { PaperHead } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { openDoToday } from "./Needs";

function Row({ icon, title, stand, onClick }: { icon: IconName; title: string; stand: Stand; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        <b>{title}</b>
        <small>{[stand.text, stand.pill].filter(Boolean).join(", ")}</small>
      </span>
      <Icon name="chevronRight" strokeWidth={1.9} />
    </button>
  );
}

/** The agency's only trip: who leads it and how much is paid, which "See all trips" says once there are more. */
export function OneTrip({ trip, crew, now, onOpen }: { trip: Trip; crew?: CrewLeader[]; now: Date; onOpen: () => void }) {
  const lead = leadStand(trip, crew);
  const pay = payStand(trip, toISODate(now), (n) => formatMoney(n, trip.pay?.currency ?? "INR"));
  return (
    <section aria-labelledby="ah-one" className="pp-blk">
      <PaperHead id="ah-one" title="This trip" />
      <div className="ah-ways">
        <Row icon="flag" title={lead.title} stand={lead} onClick={onOpen} />
        <Row icon="wallet" title="Payments" stand={pay} onClick={() => openDoToday({ trip, kind: "pay" })} />
      </div>
    </section>
  );
}
