import { agencyInitials } from "@/lib/agency";
import { cn } from "../ui/cn";

/** Navy under the gold initials, in both themes, with a faint edge where it stands on navy (the desk's rail, the dark theme). */
const TILE = { background: "var(--color-navy)", color: "var(--color-gold-400)", boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.14)" } as const;

/** The agency's logo, or its initials in gold on a navy tile until one is added. */
export function AgencyLogo({ name, logo, className = "w-11 h-11 t-title" }: { name: string; logo?: string | null; className?: string }) {
  // A caller's own corner radius wins (cn doesn't merge classes)
  const round = /\brounded-/.test(className) ? "" : "rounded-xl";
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" className={cn(round, "object-cover shrink-0 bg-well", className)} />;
  }
  return (
    <span aria-hidden style={TILE} className={cn(round, "font-extrabold flex items-center justify-center shrink-0", className)}>
      {agencyInitials(name || "?")}
    </span>
  );
}
