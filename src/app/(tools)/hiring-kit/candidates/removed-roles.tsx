"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { countText, type HiringCandidate } from "@/lib/hiring/candidates/model";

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
  return (
    <section aria-labelledby="hiring-removed-roles" className="min-w-0 space-y-2">
      <h3
        id="hiring-removed-roles"
        tabIndex={-1}
        className="font-display text-base text-text outline-none"
      >
        Candidates of a removed role
      </h3>
      <p className="text-sm text-sub">
        Their plan was deleted. They stay here until you remove them, or until 90 days after their
        last change.
      </p>
      <ul className="space-y-2">
        {candidates.map((c) => (
          <li
            key={c.id}
            className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
          >
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-sm text-text">{c.label}</p>
              <p className="text-xs text-sub">{countText(c.scorecards.length, "scorecard")}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-removed-role={c.id}
              aria-label={`Remove ${c.label}`}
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
