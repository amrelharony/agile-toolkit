import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A key of the keyboard, or a gesture named like one: a small paper cap, its front edge the heavier line. */
export function KeyCap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-block rounded-[5px_4px_5px_4px/4px_5px_4px_5px] border-[1.5px] border-b-[3px] border-[color:color-mix(in_srgb,var(--text)_62%,var(--surface))] bg-surface px-1.5 font-mono text-xs leading-[1.125rem] text-text",
        className
      )}
    >
      {children}
    </kbd>
  );
}
