import { memo } from "react";
import { InkCircle } from "@/components/ink/ink-circle";
import { initialsOf } from "@/components/ink/person-badge";
import { seedFrom } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * People on a board of teams, in the paint of the team they come from: a team is
 * one colour all over its page, so who moved shows by the colour alone. All
 * decorative: the names and teams are written beside them.
 */

/** One person as a dot, inside an svg. High contrast has no paint, so there it is filled in ink. */
export function PersonDot({ tone, ...at }: { tone?: InkTone; cx: number; cy: number; r: number }) {
  return (
    <>
      {tone && (
        <>
          <circle className={`ink-paint ink-fill-${tone}`} {...at} />
          <circle className={`hidden [.hc_&]:inline ink-fill-${tone}`} {...at} />
        </>
      )}
      <circle className="ink-rule ink-tone-ink" strokeWidth={Math.min(1.6, at.r * 0.32)} {...at} />
    </>
  );
}

/** A team's paint before its name: whose colour is whose. */
export function TeamDot({ tone, className }: { tone?: InkTone; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("pointer-events-none h-4 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-team-dot={tone ?? "none"}
    >
      <PersonDot tone={tone} cx={8} cy={8} r={6} />
    </svg>
  );
}

/** What stands on a person's badge: 7 for "Person 7", D2 for "Developer 2", SL for "Sam Lee". */
export function markOf(label: string): string {
  const numbered = /^(.*?)\s*(\d{1,3})$/.exec(label.trim());
  if (!numbered) return initialsOf(label);
  const [, word, n] = numbered;
  return !word || /^person$/i.test(word) || n.length > 2 ? n : `${initialsOf(word)[0]}${n}`;
}

/** A person as they stand on the board, in the paint of the team they come from. */
export const PersonMark = memo(function PersonMark({
  label,
  tone,
  className,
}: {
  label: string;
  tone?: InkTone;
  className?: string;
}) {
  return (
    <InkCircle
      decorative
      seed={seedFrom(label)}
      paint={tone}
      className={cn("h-8 w-8 font-data", className)}
    >
      {markOf(label)}
      {tone && (
        <svg
          viewBox="0 0 16 16"
          className="absolute -bottom-0.5 -right-1 hidden h-3 w-3 [.hc_&]:block"
          focusable="false"
        >
          <PersonDot tone={tone} cx={8} cy={8} r={7} />
        </svg>
      )}
    </InkCircle>
  );
});
