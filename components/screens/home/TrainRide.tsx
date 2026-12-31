"use client";

import { useEffect, useRef, useState } from "react";
import { useMedia } from "@/lib/hooks";

const STILL = "/art/home-train.webp";
const FILM = "/art/home-train.mp4";

/** Asked for less data: the still does */
const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * The train that crosses the picture on Home while there is no trip: a short film without sound that goes round and round.
 *
 * Its still is there first and stays wherever the film can't play: with "reduce motion" on, on a phone that saves data, with
 * no signal before the film was ever fetched, or when the phone won't start it. The film is fetched whole, so it also plays
 * offline (it is inside the Android app, and the website's service worker keeps it). It stands still while something covers
 * Home (`covered`), while it is scrolled away, and while Orbit is in the background.
 */
export function TrainRide({ covered }: { covered: boolean }) {
  const quiet = useMedia("(prefers-reduced-motion: reduce)");
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [seen, setSeen] = useState(true);
  const [front, setFront] = useState(true);
  const [rolling, setRolling] = useState(false);

  useEffect(() => {
    if (quiet || savesData()) return;
    const stop = new AbortController();
    let url: string | null = null;
    fetch(FILM, { signal: stop.signal })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`${res.status}`))))
      .then((film) => {
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(film.type ? film : new Blob([film], { type: "video/mp4" }));
        setSrc(url);
      })
      .catch(() => {
        // the still stays
      });
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
      setSrc(null);
      setRolling(false);
    };
  }, [quiet]);

  useEffect(() => {
    const look = () => setFront(document.visibilityState === "visible");
    look();
    document.addEventListener("visibilitychange", look);
    if (!box.current || typeof IntersectionObserver === "undefined") return () => document.removeEventListener("visibilitychange", look);
    const watch = new IntersectionObserver((at) => setSeen(at[at.length - 1].isIntersecting));
    watch.observe(box.current);
    return () => {
      document.removeEventListener("visibilitychange", look);
      watch.disconnect();
    };
  }, []);

  const go = seen && front && !covered;
  useEffect(() => {
    const el = film.current;
    if (!el || !src) return;
    el.muted = true; // React leaves the attribute out, and a phone only starts a film by itself when it is silent
    if (go) void el.play()?.catch(() => {});
    else el.pause();
  }, [go, src]);

  return (
    <div ref={box} className="hm-train" aria-hidden>
      <img src={STILL} alt="" />
      {src && <video ref={film} src={src} muted loop playsInline disablePictureInPicture disableRemotePlayback preload="auto" className={rolling ? "hm-rolling" : undefined} onPlaying={() => setRolling(true)} onError={() => setRolling(false)} />}
    </div>
  );
}
