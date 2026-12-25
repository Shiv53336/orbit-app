"use client";

import { Button } from "./Button";
import { Icon } from "./Icon";

/** Nothing on this phone and no answer from the server: say that, instead of looking like an empty account. */
export function Unreachable({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert" className="bg-card rounded-3xl border border-line shadow-xs px-5 py-6 text-center">
      <span className="w-12 h-12 mx-auto rounded-2xl bg-well text-muted flex items-center justify-center" aria-hidden>
        <Icon name="wifiOff" className="w-5 h-5" />
      </span>
      <p className="mt-3 t-title text-ink">{title}</p>
      <p className="t-label text-muted mt-1 mx-auto max-w-[280px]">Check your connection. Nothing is lost: your trips are safe in your account.</p>
      <Button variant="secondary" onClick={onRetry} className="mt-4">
        Try again
      </Button>
    </div>
  );
}
