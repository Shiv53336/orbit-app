import { agencyInitials } from "@/lib/agency";
import { cn } from "../ui/cn";

/** Gold tile behind the initials. Colour variables only, so dark mode follows the tokens. */
const GOLD_TILE = { background: "linear-gradient(140deg, var(--color-gold-400), var(--color-gold-500))" } as const;

/** The agency's logo, or its initials in navy on a gold tile until one is added. */
export function AgencyLogo({ name, logo, className = "w-11 h-11 t-title" }: { name: string; logo?: string | null; className?: string }) {
  // A caller's own corner radius wins (cn doesn't merge classes)
  const round = /\brounded-/.test(className) ? "" : "rounded-xl";
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" className={cn(round, "object-cover shrink-0 bg-well", className)} />;
  }
  return (
    <span aria-hidden style={GOLD_TILE} className={cn(round, "text-ongold font-extrabold flex items-center justify-center shrink-0", className)}>
      {agencyInitials(name || "?")}
    </span>
  );
}
