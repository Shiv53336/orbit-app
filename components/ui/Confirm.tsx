"use client";

import { useSyncExternalStore } from "react";
import { CenterModal } from "./Sheet";
import { cn } from "./cn";

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

let pending: ConfirmRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** In-app confirm dialog (window.confirm is blocked in some webviews/frames). */
export function confirmAction(opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { confirmLabel: "Confirm", danger: false, ...opts, resolve };
    emit();
  });
}

function settle(ok: boolean) {
  const p = pending;
  pending = null;
  emit();
  p?.resolve(ok);
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => pending,
    () => null,
  );
  return (
    <CenterModal open={!!req} onClose={() => settle(false)}>
      {req && (
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-base font-extrabold text-slate-900">{req.title}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{req.message}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => settle(false)} className="py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">
              Cancel
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => settle(true)}
              className={cn(
                "py-3 rounded-2xl text-white font-bold text-sm",
                req.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-orbit-600 hover:bg-orbit-700",
              )}
            >
              {req.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </CenterModal>
  );
}
