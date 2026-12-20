"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "./Icon";

interface ToastItem {
  id: number;
  msg: string;
  action?: { label: string; run: () => void };
  /** Errors stay until dismissed, so there's time to read them */
  error?: boolean;
}

let current: ToastItem | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(item: Omit<ToastItem, "id">, ms: number | null) {
  current = { id: ++seq, ...item };
  emit();
  clearTimeout(timer);
  if (ms !== null)
    timer = setTimeout(() => {
      current = null;
      emit();
    }, ms);
}

/** A short note at the bottom (2.6 s), or 5 s when it carries an action such as Undo. */
export function toast(msg: string, action?: ToastItem["action"]) {
  show({ msg, action }, action ? 5000 : 2600);
}

/** Something went wrong: stays on screen until the person closes it. */
export function toastError(msg: string) {
  show({ msg, error: true }, null);
}

function dismiss() {
  clearTimeout(timer);
  current = null;
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function ToastHost() {
  const t = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return (
    <div className="absolute bottom-[calc(max(var(--safe-b),1.5rem)+4.5rem)] inset-x-0 z-[80] flex justify-center px-4 pointer-events-none" role="status" aria-live="polite">
      {t && (
        <div key={t.id} role={t.error ? "alert" : undefined} className="pointer-events-auto max-w-full bg-stone-900 dark:bg-card dark:border dark:border-line text-white dark:text-ink t-label pl-4 pr-1.5 py-1.5 rounded-2xl shadow-xl animate-toast flex items-center gap-2">
          {t.error && <Icon name="x" className="w-4 h-4 shrink-0 text-danger-bright" strokeWidth={2.6} />}
          <span className="py-1 pr-1 leading-snug">{t.msg}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action?.run();
                dismiss();
              }}
              className="min-h-11 px-3.5 rounded-full bg-white/15 hover:bg-white/25 dark:bg-orbit-50 text-orbit-200 dark:text-orbit-700 font-semibold shrink-0"
            >
              {t.action.label}
            </button>
          )}
          {t.error && (
            <button type="button" onClick={dismiss} aria-label="Dismiss" className="w-11 h-11 rounded-full hover:bg-white/15 flex items-center justify-center shrink-0">
              <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
