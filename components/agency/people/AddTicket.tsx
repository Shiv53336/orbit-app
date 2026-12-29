"use client";

import { useState } from "react";
import { guests, travellers } from "@/lib/agency";
import { twinNotes } from "@/lib/groups/twins";
import { recordOf } from "@/lib/people";
import type { DocPreset } from "../../trip/DocSheet";
import { useTripData } from "../../trip/TripContext";
import { PaperButton, paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { PersonPicker } from "../People";
import { firstName } from "../kit";
import { SheetTitle, many } from "./parts";

type Who = "all" | "each" | "one";

/** Who the ticket is for, before its file is chosen: the whole group, one file for each person, or one traveller. */
export function AddTicket({ about, onPick, onFiles, onClose }: { /** What it is a ticket for, when that is known: a booking, or "Train tickets" */ about: DocPreset; onPick: (preset: DocPreset) => void; onFiles: (files: File[]) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const all = travellers(trip);
  const clients = guests(trip).length;
  const twins = twinNotes(trip, all);
  const [who, setWho] = useState<Who>("all");
  const [memberId, setMemberId] = useState("");
  const one = all.find((m) => m.id === memberId);
  const preset: DocPreset = { category: "Tickets & Darshan", ...about };

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{about.title || "Add ticket"}</SheetTitle>}
      footer={
        who === "each" ? (
          <label className={paperBtn("navy", cn("w-full cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-orbit-600", !all.length && "opacity-45 pointer-events-none"))}>
            <input
              type="file"
              accept="application/pdf,image/*"
              multiple
              disabled={!all.length}
              className="sr-only"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) onFiles(files);
              }}
            />
            <Icon name="upload" className="w-5 h-5" strokeWidth={1.9} />
            Choose the files
          </label>
        ) : (
          <PaperButton tone="navy" icon="upload" className="w-full" disabled={who === "one" && !one} onClick={() => onPick(who === "one" && one ? { ...preset, forMemberId: one.id, forName: one.name } : preset)}>
            {who === "one" ? (one ? `Add a ticket for ${firstName(one.name)}` : "Pick a traveller") : "Add the ticket"}
          </PaperButton>
        )
      }
    >
      <div>
        <p className="tv-label" id="tx-who">
          Who gets it
        </p>
        <div className="pp-tabs" role="group" aria-labelledby="tx-who">
          {(
            [
              ["all", "Everyone"],
              ["each", "One each"],
              ["one", "One person"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {who === "all" ? (
        <p className="tv-p">{clients ? `${clients === 1 ? "Your 1 traveller" : `All ${many(clients, "traveller")}`}. Anyone who joins later gets it too.` : "Everyone who joins this trip will find it in their Vault."}</p>
      ) : !all.length ? (
        <p className="tv-p">Add travellers first, then share a ticket with each of them.</p>
      ) : who === "each" ? (
        <p className="tv-p">Choose one file for each person, all at once. Orbit looks for their names in the names of the files, on this phone only. When it is not sure, it asks you. You check the list before anything is sent.</p>
      ) : (
        <>
          <p className="tv-p">Nobody else can see it in the app. It waits for them if they have not joined yet.</p>
          <PersonPicker
            people={all}
            value={memberId}
            onChange={setMemberId}
            label="Traveller"
            phoneOf={(m) => recordOf(trip, m.id).phone}
            note={(m) => {
              const words = [twins.get(m.id), m.userId ? "" : "not joined"].filter(Boolean).join(", ");
              return words ? <span className="font-medium opacity-80">, {words}</span> : null;
            }}
          />
        </>
      )}
    </Sheet>
  );
}
