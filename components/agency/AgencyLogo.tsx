import { agencyInitials } from "@/lib/agency";
import { cn } from "../ui/cn";

/** The agency's logo, or its initials in gold on navy until one is added. */
export function AgencyLogo({ name, logo, className = "w-11 h-11 t-title" }: { name: string; logo?: string | null; className?: string }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" className={cn("rounded-xl object-cover shrink-0 bg-well", className)} />;
  }
  return (
    <span aria-hidden className={cn("rounded-xl bg-navy text-gold-400 flex items-center justify-center shrink-0", className)}>
      {agencyInitials(name || "?")}
    </span>
  );
}
