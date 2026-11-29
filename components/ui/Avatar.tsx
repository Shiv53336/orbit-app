import { MEMBER_COLOR_CLASS } from "@/lib/theme";
import type { Member } from "@/lib/types";
import { cn } from "./cn";

export function initialOf(name: string): string {
  return (name.trim()[0] ?? "?").toUpperCase();
}

export function Avatar({ member, className = "w-7 h-7 text-[10px]", ring = false }: { member: Member; className?: string; ring?: boolean }) {
  return (
    <span
      title={member.name}
      className={cn(
        "rounded-full font-bold flex items-center justify-center shrink-0 select-none",
        MEMBER_COLOR_CLASS[member.color],
        ring && "ring-2 ring-white",
        className,
      )}
    >
      {initialOf(member.name)}
    </span>
  );
}
