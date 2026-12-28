"use client";

import { useRef, useState } from "react";
import { LOGO_COLOURS, LOGO_KINDS, LOGO_MARKS, logoInitials, type LogoPick } from "@/lib/agencySetup";
import { cn } from "../../ui/cn";
import { Icon } from "../../ui/Icon";
import { photoLogo } from "./logoImage";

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

/** Picks the logo: a photo of their own, or initials or a drawing in a colour. The colour is also the shop's. */
export function LogoPicker({ pick, name, onPick: use }: { pick: LogoPick; name: string; onPick: (next: LogoPick) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [unread, setUnread] = useState(false);
  const own = pick.kind === "photo";

  function onPick(next: LogoPick) {
    setUnread(false);
    use(next);
  }
  async function read(f: File | undefined) {
    if (!f) return;
    setUnread(false);
    try {
      onPick({ kind: "photo", colour: pick.colour, src: await photoLogo(f) });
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
