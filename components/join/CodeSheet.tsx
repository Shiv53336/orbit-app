"use client";

import { useState, type ReactNode } from "react";
import { isNative } from "@/lib/native";
import { codeFromInput } from "@/lib/router";
import { PaperButton, Ticket } from "../paper";
import { Sheet } from "../ui/Sheet";
import { CodeInput } from "./CodeInput";

/** The button is only there where it can paste: the Android app is never let near what was copied, and Firefox isn't either */
const mayPaste = () => !isNative() && typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";

/** "Join a trip": the box for a code or a pasted invite, on a ticket whose stub is the button. The same before signing in and on Home. */
export function CodeSheet({ initial = "", note, error, busy, onError, onCode, onClose }: { initial?: string; /** What comes after the code, where that isn't plain */ note?: string; error: ReactNode; busy?: boolean; onError: (e: ReactNode) => void; /** What was typed or pasted, as it is */ onCode: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [canPaste] = useState(mayPaste);

  async function paste() {
    let copied: string;
    try {
      copied = await navigator.clipboard.readText();
    } catch {
      // Said under the box, not in a note that would lie over it
      return onError("Your browser didn't let Orbit read what you copied. Hold the box and tap Paste.");
    }
    if (!copied.trim()) return onError("Nothing copied yet. Copy your invite first.");
    setText(codeFromInput(copied) || copied.trim());
    onError(null);
    onCode(copied);
  }

  return (
    <Sheet open onClose={onClose} title={<span className="t-headline">Join a trip</span>}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onCode(text);
        }}
        className="space-y-1"
      >
        <p className="t-body text-muted">Type the code, or paste the invite you were sent.{note && ` ${note}`}</p>
        <Ticket
          flat
          className="!mx-0"
          stub={
            <PaperButton tone="navy" type="submit" loading={busy} disabled={text.trim().length < 3} className="w-full">
              Continue
            </PaperButton>
          }
        >
          <CodeInput
            id="join-code"
            label="Invite code"
            value={text}
            onChange={(v) => {
              setText(v);
              onError(null);
            }}
            errorId={error ? "join-code-error" : undefined}
          />
          {error && (
            <p id="join-code-error" role="alert" className="nt-err mt-2">
              {error}
            </p>
          )}
        </Ticket>
        {canPaste && (
          <PaperButton tone="text" icon="copy" className="w-full" disabled={busy} onClick={() => void paste()}>
            Paste from my invite
          </PaperButton>
        )}
      </form>
    </Sheet>
  );
}
