"use client";

import { useEffect, useMemo, useState } from "react";
import { isDayLine } from "@/lib/import/review";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { MAX_LINES, type Source } from "./model";

/** How a line that became a stop is marked: understood, worth a look, or left out */
export type LineMark = "clear" | "check" | "out";

/** The addresses of the photos that were chosen, for as long as they are shown. */
function usePhotoUrls(source: Source | null): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    if (source?.kind !== "image") return setUrls([]);
    const made = source.files.map((f) => URL.createObjectURL(f));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [source]);
  return urls;
}

/**
 * The plan as it came in: a message as a chat bubble, a PDF's text as a page, a photo as the photo. The lines that
 * became stops are marked. `lines` is empty when there is no text to show (a photo, a scan).
 */
export function SourcePaper({ source, lines, marks, cut }: { source: Source | null; lines: string[]; marks?: (LineMark | null)[]; cut?: boolean }) {
  const photos = usePhotoUrls(source);
  // Cells of a table's row are set apart by tabs
  const shown = useMemo(() => lines.slice(0, MAX_LINES).map((l) => l.replace(/\t+/g, "   ")), [lines]);
  if (source?.kind === "image")
    return (
      <div className={cn("im-paper im-photo", cut && "im-cut")}>
        {photos.map((u, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={u} src={u} alt={photos.length > 1 ? `Page ${i + 1} of your plan` : "Your plan"} />
        ))}
      </div>
    );
  if (!shown.length)
    return (
      <div className="im-paper">
        <div className="im-file">
          <Icon name="file" className="w-6 h-6" strokeWidth={1.9} />
          <b>{source?.kind === "pdf" ? source.name : "Your plan"}</b>
        </div>
        <div className="im-lines" aria-hidden />
      </div>
    );
  let n = 0;
  return (
    <div className={cn("im-paper", source?.kind === "text" && "im-chat", cut && "im-cut")}>
      {shown.map((line, i) => {
        const mark = marks?.[i];
        return (
          <p key={i}>
            {mark ? (
              <mark className={mark === "check" ? "im-q" : mark === "out" ? "im-s" : undefined} style={{ "--i": Math.min(n++, 8) } as React.CSSProperties}>
                {line}
              </mark>
            ) : isDayLine(line) || i === 0 ? (
              <b>{line}</b>
            ) : (
              line
            )}
          </p>
        );
      })}
      {lines.length > MAX_LINES && <p className="text-muted">And {lines.length - MAX_LINES} more lines.</p>}
    </div>
  );
}
