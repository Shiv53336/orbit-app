"use client";

import { useSyncExternalStore } from "react";

interface ToastItem {
  id: number;
  msg: string;
  action?: { label: string; run: () => void };
}

let current: ToastItem | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(msg: string, action?: ToastItem["action"]) {
  current = { id: ++seq, msg, action };
  emit();
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, action ? 5000 : 2600);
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
  if (!t) return null;
  return (
    <div className="absolute bottom-24 inset-x-0 z-[80] flex justify-center px-4 pointer-events-none" role="status" aria-live="polite">
      <div key={t.id} className="pointer-events-auto max-w-full bg-stone-900 dark:bg-card dark:border dark:border-line text-white t-label pl-4 pr-1.5 py-1.5 rounded-2xl shadow-xl animate-toast flex items-center gap-2">
        <span className="py-1 pr-2.5 leading-snug">{t.msg}</span>
        {t.action && (
          <button
            type="button"
            onClick={() => {
              t.action?.run();
              current = null;
              emit();
            }}
            className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-orbit-200 font-bold shrink-0"
          >
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
