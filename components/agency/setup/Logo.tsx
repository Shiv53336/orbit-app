"use client";

import { useRef, useState } from "react";
import { LOGO_COLOURS, LOGO_KINDS, LOGO_MARKS, logoInitials, type LogoPick } from "@/lib/agencySetup";
import { fillAt, placeLogo, startPlace, type LogoPlace } from "@/lib/logoPlace";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/Icon";
import { openPhoto, placedPhoto, type LogoPhoto } from "./logoImage";

/** The logo as it will look, drawn live from what is picked. Its size comes from the class. */
export function LogoTile({ pick, name, className }: { pick: LogoPick; name: string; className?: string }) {
  const { bg, fg } = LOGO_COLOURS[pick.colour] ?? LOGO_COLOURS[0];
  return (
    <span aria-hidden className={cn("su-logo", pick.kind === "photo" && "su-logo-photo", className)} style={pick.kind === "photo" ? undefined : { background: bg, color: fg }}>
      {pick.kind === "photo" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pick.src} alt="" />
      ) : pick.kind === "initials" ? (
        logoInitials(name)
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path fillRule="evenodd" d={LOGO_MARKS[pick.kind].d} />
        </svg>
      )}
    </span>
  );
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Under a photo that was just picked: how much of it shows on the tile, and which part. The tile above is the preview. */
function PlaceLogo({ photo, place, onPlace }: { photo: LogoPhoto; place: LogoPlace; onPlace: (next: LogoPlace) => void }) {
  const { width: w, height: h } = photo.picture;
  const fill = fillAt(w, h);
  const { wide, high } = placeLogo(w, h, place, 128);
  const slider = (label: string, key: keyof LogoPlace, text?: string) => (
    <label className="su-slide">
      <span>{label}</span>
      <input type="range" min={0} max={1} step={0.01} value={place[key]} aria-valuetext={text} onChange={(e) => onPlace({ ...place, [key]: +e.target.value })} />
    </label>
  );
  return (
    <div className="su-place" role="group" aria-label="How your logo sits">
      {/* On a square logo the two are the same */}
      {fill > 0.02 && (
        <div className="su-fits">
          <button type="button" aria-pressed={near(place.size, 0)} onClick={() => onPlace({ size: 0, x: 0.5, y: 0.5 })}>
            Whole logo
          </button>
          <button type="button" aria-pressed={near(place.size, fill)} onClick={() => onPlace({ ...place, size: fill })}>
            Fill the square
          </button>
        </div>
      )}
      {slider("Size", "size", near(place.size, 0) ? "Whole logo" : `${Math.round(place.size * 100)}%`)}
      {wide && slider("Left or right", "x")}
      {high && slider("Up or down", "y")}
    </div>
  );
}

/** Picks the logo: a photo of their own, or initials or a drawing in a colour. The colour is also the shop's. */
export function LogoPicker({ pick, name, onPick: use }: { pick: LogoPick; name: string; onPick: (next: LogoPick) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [unread, setUnread] = useState(false);
  /** The photo picked just now, still whole: it can be placed until another logo is picked. A saved one is only its small square. */
  const [placing, setPlacing] = useState<{ photo: LogoPhoto; place: LogoPlace } | null>(null);
  const own = pick.kind === "photo";

  function onPick(next: LogoPick) {
    setUnread(false);
    use(next);
  }
  function put(photo: LogoPhoto, place: LogoPlace) {
    setPlacing({ photo, place });
    onPick({ kind: "photo", colour: pick.colour, src: placedPhoto(photo, place) });
  }
  async function read(f: File | undefined) {
    if (!f) return;
    setUnread(false);
    try {
      const photo = await openPhoto(f);
      put(photo, startPlace(photo.picture.width, photo.picture.height));
    } catch {
      setUnread(true);
    }
  }

  return (
    <>
      <div className="su-own">
        <button type="button" onClick={() => file.current?.click()} aria-label={own ? "Change the photo of your logo" : "Add a photo of your logo"} className="su-own-tile">
          <LogoTile pick={pick} name={name} />
          <i aria-hidden>
            <Icon name="camera" strokeWidth={1.9} />
          </i>
        </button>
        <span className="min-w-0">
          <b>{own ? "Your own logo" : "Have a logo?"}</b>
          <button type="button" onClick={() => file.current?.click()} className="su-link">
            {own ? "Change the photo" : "Add a photo of it"}
          </button>
        </span>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          aria-label="Photo of your logo"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            // So the same file can be picked again
            e.target.value = "";
          }}
        />
      </div>
      {unread && (
        <p role="alert" className="su-problem">
          Couldn&apos;t read that picture. Try another one, or pick a logo below.
        </p>
      )}
      {own && placing && <PlaceLogo photo={placing.photo} place={placing.place} onPlace={(next) => put(placing.photo, next)} />}
      <div className="su-kinds" role="group" aria-label="Pick a logo">
        {LOGO_KINDS.map((kind) => (
          <button key={kind} type="button" aria-pressed={pick.kind === kind} aria-label={kind === "initials" ? "Your initials" : LOGO_MARKS[kind].name} onClick={() => onPick({ kind, colour: pick.colour })}>
            <LogoTile pick={{ kind, colour: pick.colour }} name={name} />
          </button>
        ))}
      </div>
      <div className="su-colours" role="group" aria-label="Pick a colour">
        {LOGO_COLOURS.map((c, i) => (
          <button key={c.name} type="button" aria-pressed={pick.colour === i} aria-label={c.name} onClick={() => onPick({ ...pick, colour: i })}>
            <i style={{ background: c.bg }} />
          </button>
        ))}
      </div>
    </>
  );
}
