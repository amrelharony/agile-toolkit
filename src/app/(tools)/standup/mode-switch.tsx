"use client";

import Link from "@/components/motion/transition-link";
import { InkArt } from "@/components/ink/ink-art";
import { PIGEONHOLES, STANDING_RING } from "@/lib/ink/drawings/options/standup";
import type { StandupMode } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** Each mode keeps its own URL, so a bookmark or a link opens the right one. */
export const MODE_HREF: Record<StandupMode, string> = {
  live: "/standup",
  async: "/async-standup",
};

const MODES = [
  { mode: "live", label: "Live", drawing: STANDING_RING, hint: "Walk the board together" },
  { mode: "async", label: "Async", drawing: PIGEONHOLES, hint: "Post written updates" },
] as const;

/**
 * Live | Async. Links rather than tabs: each mode is its own page, and the
 * switch replaces the history entry (router.replace) so Back leaves the
 * standup instead of flipping between its modes.
 */
export function ModeSwitch({ mode }: { mode: StandupMode }) {
  return (
    <nav
      aria-label="Standup mode"
      className="inline-flex shrink-0 rounded-lg border border-border bg-surface-deep p-1"
    >
      {MODES.map((m) => {
        const active = m.mode === mode;
        return (
          <Link
            key={m.mode}
            href={MODE_HREF[m.mode]}
            replace
            aria-current={active ? "page" : undefined}
            title={m.hint}
            className={cn(
              "min-touch-coarse inline-flex items-center gap-2 rounded-md border-[1.75px] py-1 pl-2 pr-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              active
                ? "border-text bg-surface font-medium text-text"
                : "border-transparent text-sub hover:text-text"
            )}
          >
            <InkArt drawing={m.drawing} still className="h-7 w-7 shrink-0" />
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
