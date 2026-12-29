"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "./Icon";
import { useSheetOpen } from "./Sheet";
import { cn } from "./cn";

interface ToastItem {
  id: number;
  msg: string;
  action?: { label: string; run: () => void };
  /** Errors stay until dismissed, so there's time to read them */
  error?: boolean;
  /** How far a long job is: `label` is said once to a screen reader, not every count */
  progress?: { label: string };
}

let current: ToastItem | null = null;
/** An error that nobody has closed yet, while another note stands in its place: it comes back after that one */
let unread: ToastItem | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(item: Omit<ToastItem, "id">, ms: number | null) {
  if (item.error) unread = null;
  else if (current?.error) unread = current;
  current = { id: ++seq, ...item };
  emit();
  clearTimeout(timer);
  if (ms !== null) timer = setTimeout(next, ms);
}

/** The note that stood there is over */
function next() {
  current = unread;
  unread = null;
  emit();
}

/** A short note at the bottom (2.6 s), or 5 s when it carries an action such as Undo. */
export function toast(msg: string, action?: ToastItem["action"]) {
  show({ msg, action }, action ? 5000 : 2600);
}

/** Something went wrong: stays until the person closes it. Another note may stand in its place meanwhile, then it is back. */
export function toastError(msg: string) {
  show({ msg, error: true }, null);
}

/**
 * A long job, with its count and a way to stop it, on whatever screen the person goes to meanwhile. Another note may
 * take its place for a moment; an error stays until it is closed. `done` takes it away.
 */
export function toastProgress(label: string, action?: ToastItem["action"]): { step: (msg: string) => void; done: () => void } {
  let id = 0;
  return {
    step(msg) {
      if (current && current.id !== id) return;
      if (current) {
        current = { ...current, msg };
        emit();
      } else {
        show({ msg, action, progress: { label } }, null);
        id = seq;
      }
    },
    done() {
      if (current?.id === id) dismiss();
    },
  };
}

function dismiss() {
  clearTimeout(timer);
  next();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** How long a new note lets taps through to what it covers: a second tap on the row under it must not land on "Undo" */
const LETS_THROUGH_MS = 700;

export function ToastHost() {
  const t = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  // Over a sheet its place at the foot is where the choices are: it stands at the top then, over the dimmed page
  const sheet = useSheetOpen();
  return (
    <div
      className={cn("absolute inset-x-0 z-[80] flex justify-center px-4 pointer-events-none", sheet ? "top-[calc(var(--safe-t)+0.375rem)]" : "bottom-[calc(max(var(--safe-b),1.5rem)+4.5rem)]")}
      role="status"
      aria-live="polite"
    >
      {t && <Note key={t.id} t={t} />}
    </div>
  );
}

function Note({ t }: { t: ToastItem }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const w = setTimeout(() => setSolid(true), LETS_THROUGH_MS);
    return () => clearTimeout(w);
  }, []);
  return (
    <div
      role={t.error ? "alert" : undefined}
      className={cn("pp-toast animate-toast", solid && "pointer-events-auto")}
    >
      {t.error && (
        <Icon name="alert" className="w-5 h-5 shrink-0 text-danger-bright" />
      )}
      {t.progress && <b className="sr-only">{t.progress.label}</b>}
      <span aria-hidden={t.progress ? true : undefined}>{t.msg}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.action?.run();
            dismiss();
          }}
          className="pp-toast-act"
        >
          {t.action.label}
        </button>
      )}
      {t.error && (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="w-11 h-11 rounded-full hover:bg-white/15 flex items-center justify-center shrink-0"
        >
          <Icon name="x" className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
