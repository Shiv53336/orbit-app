"use client";

import { useEffect, useState } from "react";
import { Icon } from "../../ui/Icon";

/** A file being read: what it is, and what the reader says it is doing */
export interface Reading {
  label: string;
  detail: string;
}

/** Seconds before the row starts to count: a short plan is read by then */
const COUNT_FROM = 5;

export function ReadingRow({ reading, onCancel }: { reading: Reading; onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const clock = seconds >= COUNT_FROM ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
  return (
    <div className="ah-imq ah-reading">
      <Icon name="file" strokeWidth={1.9} />
      <span>
        <b role="status">Reading your itinerary</b>
        <small>
          {reading.detail || "This takes a few seconds"}
          {clock && <span className="tabular-nums"> ({clock})</span>}
        </small>
      </span>
      <button type="button" onClick={onCancel} className="ah-imq-stop">
        Cancel
      </button>
    </div>
  );
}
