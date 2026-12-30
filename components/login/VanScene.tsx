"use client";

import { useEffect, useRef, type CSSProperties } from "react";

export type Rider = "trip" | "agency";

/** Who pulls in: a van loaded for a trip, with its four friends beside it, or an agency's coach with the guide */
const PARTY = {
  trip: { car: "van", wheels: [112, 352] },
  agency: { car: "coach", wheels: [120, 432] },
} as const;
const RIDERS = Object.keys(PARTY) as Rider[];

type Spot = "out" | "here" | "gone";
/** The painting is waited for before the van sets off, but not for long on a slow connection */
const WAIT_AT_MOST = 1500;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
async function painted(src: string) {
  const img = new Image();
  img.src = src;
  await Promise.race([img.decode?.().catch(() => {}) ?? wait(0), wait(WAIT_AT_MOST)]);
}

/**
 * The painted road behind sign-in. The van drives in and its party gets out to wave; when `who` changes it drives
 * off and the other one pulls in. The wheels turn as far as the road goes by. `still` ("reduce motion"): each is
 * simply there. The styles are in app/globals.css (.lg-*).
 */
export function VanScene({ who, still }: { who: Rider; still: boolean }) {
  const cars = useRef<Partial<Record<Rider, HTMLDivElement | null>>>({});
  const folk = useRef<Partial<Record<Rider, HTMLDivElement | null>>>({});
  const spots = useRef<Record<Rider, Spot>>({ trip: "out", agency: "out" });
  /** One drive at a time: a second tap waits for the road to clear */
  const road = useRef<Promise<void>>(Promise.resolve());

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

    road.current = road.current.then(async () => {
      if (!current) return;
      for (const id of RIDERS) {
        if (id === who || spots.current[id] !== "here") continue;
        folk.current[id]?.classList.remove("lg-out");
        if (!still) await wait(260);
        await drive(id, "gone");
      }
      if (spots.current[who] === "here") return;
      if (!still) await painted(`/welcome/${PARTY[who].car}.webp`);
      const there = drive(who, "here");
      if (!still) await wait(1150);
      folk.current[who]?.classList.add("lg-out");
      await there;
    });
    return () => {
      current = false;
    };
  }, [who, still]);

  return (
    <div className="lg-picture" aria-hidden>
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
