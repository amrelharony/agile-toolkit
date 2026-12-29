"use client";

/**
 * The Celebration Grid tab. The grid is a Retro format, so its retros are
 * Retro boards: this tab explains the grid (three kinds of behaviour by
 * whether each worked), links to the Retro Board to start one, and shows
 * the newest Celebration Grid retro, current or archived, read only,
 * through the Retro's own summary (each cell's cards, its zone note and its
 * top cards). Older grid retros are listed by date with their cell counts.
 *
 * Read only: it writes nothing and logs nothing. The practice's credit
 * shows once: with the grid when there is one (the summary carries it),
 * else at the foot of this tab.
 */

import Link from "@/components/motion/transition-link";
import { useMemo } from "react";
import { ArrowRight, Grid2X2 } from "lucide-react";
import { CelebrationGridSummary } from "@/components/retro/celebration-grid-summary";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { getToolById } from "@/lib/constants/tools";
import { CELEBRATION_GRID_CREDIT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import { gridHistory, type GridRetro } from "@/lib/management-kit/grid";
import { dayLabel } from "@/lib/management-kit/model";
import { AMR_STICKY_NOTE } from "@/lib/mascot/pictures/sticky-note";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { GridThumb } from "./grid-thumb";

const NONE: readonly unknown[] = [];

/** "Current retro", or the day it was archived. */
const when = (g: GridRetro) =>
  g.archivedAt ? `Archived on ${dayLabel(g.archivedAt)}` : "Current retro";

export function GridTab() {
  const stored = useWorkspaceStore((s) => s.retroBoards) ?? NONE;
  const grids = useMemo(() => gridHistory(stored), [stored]);
  const retro = getToolById("retro");
  const retroName = retro?.name ?? "Retro Board";
  const newest = grids[0] ?? null;
  const older = grids.slice(1);

  return (
    <div className="space-y-5">
      <SectionCard title={PRACTICE_NAMES.grid} icon={Grid2X2} contentClassName="space-y-3">
        <p className="text-sm text-text">
          Sort what happened into three kinds of behaviour, mistakes, experiments and everyday
          practices, and by whether each one worked. Experiments are where most learning happens, so
          celebrate what you learned, not only what went well.
        </p>
        {retro && (
          <div className="min-w-0 space-y-1">
            <Link
              href={retro.path}
              className="min-touch-coarse inline-flex items-center gap-1 text-sm text-accent underline-offset-2 hover:underline"
            >
              Start one in the {retroName}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <p className="text-xs text-sub">Pick {PRACTICE_NAMES.grid} as the format.</p>
          </div>
        )}
        {!newest ? (
          <>
            <EmptyState picture={AMR_STICKY_NOTE} icon={Grid2X2} padding="md">
              No {PRACTICE_NAMES.grid} retro yet. Start one in the {retroName}.
            </EmptyState>
            <SectionCreditLine credit={CELEBRATION_GRID_CREDIT} />
          </>
        ) : (
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium text-text">
              The newest: {when(newest)}, {newest.cards} {newest.cards === 1 ? "card" : "cards"}
            </p>
            <CelebrationGridSummary board={newest.board} />
          </div>
        )}
      </SectionCard>
      {older.length > 0 && (
        <SectionCard title="Earlier grids" icon={Grid2X2} contentClassName="space-y-2">
          <ul className="space-y-2">
            {older.map((g) => (
              <li
                key={g.id}
                className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-surface p-3"
              >
                <GridThumb cells={g.cells} className="w-24" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text">{when(g)}</p>
                  <p className="break-words text-xs text-sub">
                    {g.cells.map((c) => `${c.label}: ${c.count}`).join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
