"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { changeOver, RIDERS, type Rider, type Spot } from "@/lib/signInRoad";
import { cn } from "../ui/cn";

export type { Rider };

/** Who pulls in: a van loaded for a trip, with its four friends beside it, or an agency's coach with the guide */
const PARTY = {
  trip: { car: "van", folk: "crew-wave", wheels: [112, 352] },
  agency: { car: "coach", folk: "guide", wheels: [120, 432] },
} as const;

/** The painting is waited for before the van sets off, but not for long on a slow connection */
const WAIT_AT_MOST = 1500;
/** The place itself is waited for longer: the sky, the words and the buttons are there without it, and in loose pieces it looks broken */
const PLACE_AT_MOST = 4000;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** `names` are ready to be shown, or `most` ms have gone by. One that can't be had is not waited for. */
async function painted(names: string[], most: number) {
  const all = names.map((name) => {
    const img = new Image();
    img.src = `/welcome/${name}.webp`;
    return img.decode?.().catch(() => {});
  });
  await Promise.race([Promise.all(all), wait(most)]);
}
const PLACE = ["place", "clouds", "wheel"];
const partyOf = (id: Rider) => [PARTY[id].car, PARTY[id].folk];

/** While the welcome is on show: what sign-in opens with, so that it is there at once. After everything the welcome needs itself. */
export function fetchVanScene() {
  for (const name of [...PLACE, ...partyOf("trip")]) {
    const img = new Image();
    img.fetchPriority = "low";
    img.src = `/welcome/${name}.webp`;
  }
}

/**
 * The painted road behind sign-in. The van drives in and its party gets out to wave; when `who` changes it drives
 * off and the other one pulls in (lib/signInRoad.ts). The wheels turn as far as the road goes by. `still` ("reduce motion"): each is
 * simply there. The styles are in app/globals.css (.lg-*).
 */
export function VanScene({ who, still }: { who: Rider; still: boolean }) {
  const cars = useRef<Partial<Record<Rider, HTMLDivElement | null>>>({});
  const folk = useRef<Partial<Record<Rider, HTMLDivElement | null>>>({});
  const spots = useRef<Record<Rider, Spot>>({ trip: "out", agency: "out" });
  /** One drive at a time: a second tap waits for the road to clear */
  const road = useRef<Promise<void>>(Promise.resolve());
  /** The place is all there: it comes in once, whole, and the van after it */
  const [whole, setWhole] = useState(false);
  const first = useRef(who);
  useEffect(() => {
    let here = true;
    road.current = painted([...PLACE, PARTY[first.current].car], PLACE_AT_MOST).then(() => void (here && setWhole(true)));
    return () => {
      here = false;
    };
  }, []);

  useEffect(() => {
    let current = true;

    async function drive(id: Rider, to: Spot) {
      const car = cars.current[id];
      if (!car) return;
      const far = window.innerWidth * 0.5 + car.offsetWidth * 1.6;
      const at: Record<Spot, number> = { out: -far, here: 0, gone: far * 1.25 };
      // Come round again from the left, not backwards from where it left
      const was = spots.current[id] === "gone" && to === "here" ? "out" : spots.current[id];
      spots.current[id] = to;
      car.classList.remove("lg-parked");
      car.style.transform = `translateX(${at[to]}px)`;
      if (still || !car.animate) return void car.classList.toggle("lg-parked", to === "here");
      const timing = to === "here" ? { duration: 1500, easing: "cubic-bezier(.15,.6,.25,1)" } : { duration: 1050, easing: "cubic-bezier(.6,0,.85,.4)" };
      for (const wheel of car.querySelectorAll<HTMLElement>(".lg-wheel")) {
        wheel.animate([{ transform: "rotate(0)" }, { transform: `rotate(${(at[to] - at[was]) / (wheel.offsetWidth / 2 || 20)}rad)` }], timing);
      }
      car.animate([{ transform: `translateX(${at[was]}px)` }, { transform: `translateX(${at[to]}px)` }], timing);
      await wait(timing.duration);
      car.classList.toggle("lg-parked", to === "here");
    }

    road.current = road.current.then(() =>
      changeOver(
        {
          spots: spots.current,
          isOut: (id) => !!folk.current[id]?.classList.contains("lg-out"),
          party: (id, out) => void folk.current[id]?.classList.toggle("lg-out", out),
          painted: (id) => (still ? wait(0) : painted(partyOf(id), WAIT_AT_MOST)),
          drive,
          wait: (ms) => wait(still ? 0 : ms),
        },
        who,
        () => current,
      ),
    );
    return () => {
      current = false;
    };
  }, [who, still]);

  return (
    <div className={cn("lg-picture", whole && "lg-whole")} aria-hidden>
      <div className="lg-clouds" />
      <div className="lg-road">
        <div className="lg-place" />
        {RIDERS.map((id) => (
          <div key={id} className="contents">
            <div
              ref={(el) => {
                cars.current[id] = el;
              }}
              className={`lg-car lg-${PARTY[id].car}`}
            >
              <div className="lg-body" />
              {PARTY[id].wheels.map((at) => (
                <i key={at} className="lg-wheel" style={{ "--at": at } as CSSProperties} />
              ))}
            </div>
            <div
              ref={(el) => {
                folk.current[id] = el;
              }}
              className={`lg-folk lg-folk-${id}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
