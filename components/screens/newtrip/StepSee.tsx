"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ArrangeMode } from "@/lib/arrange";
import { ownSights, shortAbout } from "@/lib/newTrip";
import type { Scene } from "@/lib/silhouette";
import { sightCard } from "@/lib/stopArt";
import type { LatLng } from "@/lib/types";
import type { Sight } from "@/lib/wikiPlaces";
import { useSights } from "../../trip/useSights";
import { PaperButton } from "../../paper";
import { PicCard, TwoWays, WaitingCards } from "./pieces";

/** Sights shown before "Show all": three rows, so a second place is not a long way down */
const FIRST = 6;

export interface SeePlace {
  id: string;
  name: string;
  at: LatLng | null;
  /** The place's own drawing: it stands for the sights no other one fits */
  scene: Scene;
  /** Whether the map is still being asked where it is, or couldn't be. Null: it is known, or not on the map */
  look?: "looking" | "failed" | null;
  /** The route comes back here: its sights are shown where it is first */
  again?: boolean;
  /** "Days 1 to 2", in a trip to several places */
  days?: string;
}

/** Sights to tick, with a way to see the rest of a long list. Ticked ones always show. */
export function SightCards({ list, picked, onToggle, scene, inPlan }: { list: Sight[]; picked: string[]; onToggle: (s: Sight) => void; /** The scene of the place they are in */ scene: Scene; inPlan?: (s: Sight) => boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.filter((s, i) => i < FIRST || picked.includes(s.title));
  return (
    <>
      <div className="nt-cards">
        {shown.map((s) => (
          <PicCard key={s.title} sources={[sightCard({ name: s.title, about: s.about, coords: s.at }, scene)]} title={s.title} sub={shortAbout(s.about)} on={picked.includes(s.title)} inPlan={inPlan?.(s)} onToggle={() => onToggle(s)} />
        ))}
      </div>
      {list.length > shown.length && (
        <button type="button" className="nt-all" onClick={() => setAll(true)}>
          Show all {list.length}
        </button>
      )}
    </>
  );
}

/** One place with its sights, or why there are none to show. */
function PlaceSights({ place, own, online, picked, onToggle, onList, onLookAgain }: { place: SeePlace; /** Its sights without the ones that are nearer to another place */ own?: Sight[]; online: boolean; picked: string[]; onToggle: (s: Sight) => void; onList: (id: string, list: Sight[]) => void; onLookAgain: () => void }) {
  const { list: all, failed, retry } = useSights(place.name, place.at, online);
  useEffect(() => {
    if (all) onList(place.id, all);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, place.id]);
  // One that was ticked here before the other place's list came stays here
  const list = all && own ? all.filter((s) => own.includes(s) || picked.includes(s.title)) : all;
  return (
    <section aria-label={place.name}>
      <h3 className="nt-h">
        <span className="min-w-0">{place.name}</span>
        {place.days && <small>{place.days}</small>}
      </h3>
      {list?.length ? (
        <SightCards list={list} picked={picked} onToggle={onToggle} scene={place.scene} />
      ) : list ? (
        <p className="nt-note !mt-0">No well-known places found near {place.name}. Add your own stops on the plan.</p>
      ) : !online ? (
        <p className="nt-note !mt-0">You&apos;re offline. Orbit shows sights here with a connection, and you can pick them later on the plan.</p>
      ) : !place.at && place.look === "failed" ? (
        <div className="nt-box" role="alert">
          <div className="nt-sorry">
            <b>Couldn&apos;t look up {place.name}</b>
            <p>Check your connection, or go on and pick sights later.</p>
            <PaperButton className="w-full" onClick={onLookAgain}>
              Try again
            </PaperButton>
          </div>
        </div>
      ) : !place.at && place.look ? (
        <>
          <p className="nt-note !mt-0 !mb-2.5">Looking for {place.name} on the map</p>
          <WaitingCards label={`Looking for ${place.name}`} />
        </>
      ) : !place.at ? (
        <p className="nt-note !mt-0">{place.name} isn&apos;t on the map yet, so there are no sights to show. Add your own stops on the plan.</p>
      ) : failed ? (
        <div className="nt-box" role="alert">
          <div className="nt-sorry">
            <b>Couldn&apos;t load sights</b>
            <p>Check your connection, or go on and pick them later.</p>
            <PaperButton className="w-full" onClick={retry}>
              Try again
            </PaperButton>
          </div>
        </div>
      ) : (
        <WaitingCards label={`Finding sights in ${place.name}`} />
      )}
    </section>
  );
}

/** Step 3: what to see, place by place, and who puts it on the days. */
export function StepSee({
  places: route,
  online,
  picked,
  onToggle,
  mode,
  onMode,
  days,
  onLookAgain,
  onSeen,
  more,
}: {
  places: SeePlace[];
  online: boolean;
  picked: Record<string, Sight[]>;
  onToggle: (id: string, s: Sight) => void;
  mode: ArrangeMode;
  onMode: (m: ArrangeMode) => void;
  days: number;
  /** Looks up the places again that couldn't be found on the map */
  onLookAgain: () => void;
  /** The answer about sights has come, whatever it was */
  onSeen: () => void;
  /** The row that leads to "More options" */
  more: ReactNode;
}) {
  const places = route.filter((p) => !p.again);
  const [lists, setLists] = useState<Record<string, Sight[]>>({});
  const own = useMemo(() => ownSights(places, lists), [places, lists]);
  const sights = places.flatMap((p) => own[p.id] ?? []);
  return (
    <>
      {places.map((p) => (
        <PlaceSights
          key={p.id}
          place={p}
          own={own[p.id]}
          online={online}
          onLookAgain={onLookAgain}
          picked={(picked[p.id] ?? []).map((s) => s.title)}
          onToggle={(s) => onToggle(p.id, s)}
          onList={(id, list) => {
            setLists((l) => ({ ...l, [id]: list }));
            onSeen();
          }}
        />
      ))}
      {!places.length && <p className="nt-note !mt-5">Add a place in the first step and its sights show here. You can also add your own stops on the plan.</p>}
      {sights.length > 0 && days > 1 && (
        <>
          <h3 className="nt-h">Who plans the days?</h3>
          <TwoWays
            label="Who plans the days"
            value={mode}
            onChange={onMode}
            options={[
              { key: "spread", title: "Orbit, day by day", sub: "Spreads your sights over the days. You can change anything." },
              { key: "day1", title: "I'll do it myself", sub: places.length > 1 ? "Puts them on the first day in each place, to move where you like." : "Puts them all on day 1, to move where you like." },
            ]}
          />
        </>
      )}
      {more}
    </>
  );
}
