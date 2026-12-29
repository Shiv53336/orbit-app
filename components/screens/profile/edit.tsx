"use client";

import { useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { NAME_MAX } from "@/lib/names";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { isValidUpi, normalizeUpi } from "@/lib/upi";
import { PaperButton } from "../../paper";
import { SheetTitle } from "../../trip/info/rows";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";

const TOO_LONG = 10_000;

/** Saves to the profile, then to every trip this person is on. Says so when the trips could not be reached. */
function useSave(onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(patch: { name?: string; upiId?: string | null }, done: string) {
    setBusy(true);
    setError("");
    try {
      const user = await auth().updateProfile(patch);
      await Promise.race([repo().syncMemberProfile(user), new Promise((_, no) => setTimeout(() => no(new Error("slow")), TOO_LONG))]);
      toast(done);
      onClose();
    } catch {
      setError("It's saved in your profile, but your trips couldn't be updated. Check your connection and tap Try again.");
      setBusy(false);
    }
  }
  return { busy, error, setError, save };
}

export function NameSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [empty, setEmpty] = useState(false);
  const { busy, error, setError, save } = useSave(onClose);
  const bad = empty ? "Type your name." : error;
  function submit(e: FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (!next) return setEmpty(true);
    if (next === user.name && !error) return onClose();
    void save({ name: next }, "Name changed on all your trips");
  }
  return (
    <Sheet open onClose={onClose} guard title={<SheetTitle>Your name</SheetTitle>}>
      <form noValidate onSubmit={submit} className="space-y-3.5">
        <input
          autoFocus
          id="ps-name"
          value={name}
          maxLength={NAME_MAX}
          autoComplete="name"
          onChange={(e) => {
            setName(e.target.value);
            setEmpty(false);
            setError("");
          }}
          aria-label="Your name"
          aria-invalid={empty}
          aria-describedby={bad ? "ps-name-note ps-name-err" : "ps-name-note"}
          className="in-field"
        />
        <p id="ps-name-note" className="in-p">
          Everyone on your trips sees this.
        </p>
        {bad && (
          <p id="ps-name-err" role="alert" className="in-err">
            {bad}
          </p>
        )}
        <PaperButton type="submit" tone="navy" loading={busy} className="in-full">
          {busy ? "Saving" : error ? "Try again" : "Save"}
        </PaperButton>
      </form>
    </Sheet>
  );
}

const WRONG = "A UPI ID looks like name@bank, for example yourname@upi.";

export function UpiSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [upi, setUpi] = useState(user.upiId ?? "");
  /** Only once the box was left or Save was tapped: the first letters of an ID are never a whole one */
  const [checked, setChecked] = useState(false);
  const { busy, error, setError, save } = useSave(onClose);
  const wrong = !!upi.trim() && !isValidUpi(upi);
  const bad = checked && wrong ? WRONG : error;
  function submit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (wrong) return;
    const next = upi.trim() ? normalizeUpi(upi) : null;
    if (next === (user.upiId ?? null) && !error) return onClose();
    void save({ upiId: next }, next ? "UPI ID saved" : "UPI ID removed");
  }
  return (
    <Sheet open onClose={onClose} guard title={<SheetTitle>UPI ID</SheetTitle>}>
      <form noValidate onSubmit={submit} className="space-y-3.5">
        <input
          autoFocus
          id="ps-upi"
          value={upi}
          maxLength={100}
          onChange={(e) => {
            setUpi(e.target.value);
            // Corrected: the message goes at once, and comes back only when the box is left again
            if (isValidUpi(e.target.value) || !e.target.value.trim()) setChecked(false);
            setError("");
          }}
          onBlur={() => setChecked(true)}
          placeholder="yourname@upi"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          aria-label="UPI ID"
          aria-invalid={checked && wrong}
          aria-describedby={bad ? "ps-upi-note ps-upi-err" : "ps-upi-note"}
          className="in-field"
        />
        <p id="ps-upi-note" className="in-p">
          Friends in India can pay you back in one tap from Expenses. Leave it empty if you don&apos;t want this.
        </p>
        {bad && (
          <p id="ps-upi-err" role="alert" className="in-err">
            {bad}
          </p>
        )}
        <PaperButton type="submit" tone="navy" loading={busy} className="in-full">
          {busy ? "Saving" : error ? "Try again" : "Save"}
        </PaperButton>
      </form>
    </Sheet>
  );
}
