"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { drawJourney, JOURNEY_H, JOURNEY_W } from "@/lib/journey/draw";
import type { Journey } from "@/lib/journey/model";
import { saveFile } from "@/lib/native";
import { tripHasPro } from "@/lib/plans";
import { appFont, fontsReady } from "@/lib/video/encode";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { useTripData } from "./TripContext";

/** A finished trip's route as one picture, drawn on this phone and shared only from the button. */
export function JourneySheet({ journey, onVideo, onClose }: { journey: Journey; onVideo: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const mark = !tripHasPro(trip);
  const said = useMemo(() => `${journey.title}, ${journey.when}: ${journey.places.map((p) => p.name).join(", ")}. ${journey.stats.map((s) => `${s.value} ${s.label}`).join(", ")}.`, [journey]);

  useEffect(() => {
    let gone = false;
    const font = appFont();
    void fontsReady(font).then(() => {
      const ctx = canvas.current?.getContext("2d");
      if (gone || !ctx) return;
      drawJourney(ctx, journey, font, { mark });
      setReady(true);
    });
    return () => {
      gone = true;
    };
  }, [journey, mark]);

  async function share() {
    setBusy(true);
    try {
      const blob = await new Promise<Blob | null>((done) => (canvas.current ? canvas.current.toBlob(done, "image/png") : done(null)));
      if (!blob) return toastError("Couldn't make the picture. Try again.");
      const r = await saveFile(blob, `${trip.name} route.png`, `${trip.name}: our route`);
      if (r === "downloaded") toast("Picture saved");
      else if (r === "failed") toastError("Couldn't share the picture. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Our journey"
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" size="lg" icon="video" className="flex-1 whitespace-nowrap" onClick={onVideo}>
            Make a video
          </Button>
          <Button variant="accent" size="lg" icon="share" className="flex-1 whitespace-nowrap" loading={busy} disabled={!ready} onClick={() => void share()}>
            Share the map
          </Button>
        </div>
      }
    >
      <canvas ref={canvas} width={JOURNEY_W} height={JOURNEY_H} role="img" aria-label={said} className="block mx-auto w-full max-w-sm h-auto rounded-2xl border border-line shadow-xs" />
      <p className="t-label text-muted text-center">The route and place names only. No photos and no traveller&apos;s name. Nobody sees it until you share it.</p>
    </Sheet>
  );
}
