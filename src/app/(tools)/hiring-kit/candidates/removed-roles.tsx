"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { countText, dayText, type HiringCandidate } from "@/lib/hiring/candidates/model";
import { HIRING_REMOVED_ROLE_LINE } from "@/lib/site/hiring-disclosure";

/**
 * Each row's name. A code is unique only within its role, so two removed
 * roles can each have a C-01: a code that repeats here gets the day it was
 * added ("C-01, added 3 Dec 2026"), and a number when that still repeats,
 * so the rows and their Remove buttons can be told apart.
 */
function removedRoleNames(candidates: readonly HiringCandidate[]): string[] {
  const counts = (names: readonly string[]) => {
    const out = new Map<string, number>();
    for (const n of names) out.set(n.toLowerCase(), (out.get(n.toLowerCase()) ?? 0) + 1);
    return out;
  };
  const labels = counts(candidates.map((c) => c.label.trim()));
  const dated = candidates.map((c) => {
    if ((labels.get(c.label.trim().toLowerCase()) ?? 0) < 2) return c.label;
    const day = dayText(c.createdAt);
    return day ? `${c.label}, added ${day}` : c.label;
  });
  const still = counts(dated);
  const seen = new Map<string, number>();
  return dated.map((name) => {
    const key = name.toLowerCase();
    if ((still.get(key) ?? 0) < 2) return name;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return `${name} (${n})`;
  });
}

/**
 * "Candidates of a removed role": candidates whose plan was deleted (by
 * Amr or over MCP, in another tab, or before the workspace loaded), each
 * with Remove (with Undo). They still expire at 90 days.
 */
export function RemovedRoles({
  candidates,
  onRemove,
}: {
  candidates: readonly HiringCandidate[];
  onRemove: (c: HiringCandidate) => void;
}) {
  if (candidates.length === 0) return null;
  const names = removedRoleNames(candidates);
  return (
    <section aria-labelledby="hiring-removed-roles" className="min-w-0 space-y-2">
      <h3
        id="hiring-removed-roles"
        tabIndex={-1}
        className="font-display text-base text-text outline-none"
      >
        Candidates of a removed role
      </h3>
      <p className="text-sm text-sub">{HIRING_REMOVED_ROLE_LINE}</p>
      <ul className="space-y-2">
        {candidates.map((c, i) => (
          <li
            key={c.id}
            className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
          >
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm text-text">{names[i]}</p>
              <p className="text-xs text-sub">{countText(c.scorecards.length, "scorecard")}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-removed-role={c.id}
              aria-label={`Remove ${names[i]}`}
              onClick={() => onRemove(c)}
            >
              <Trash2 aria-hidden="true" />
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
