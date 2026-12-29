"use client";

import { useId } from "react";
import Link from "@/components/motion/transition-link";
import { StatCard } from "@/components/shared/stat-card";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import * as art from "@/lib/ink/drawings/options/sprints";
import type { InkDrawing } from "@/lib/ink/types";
import type { Tile } from "@/lib/sprints/hub-view";

/** What each figure counts, drawn; by the tile's id. */
export const TILE_ART: Record<string, InkDrawing | undefined> = {
  committed: art.COMMITTED,
  scope: art.SCOPE,
  done: art.DONE,
  remaining: art.REMAINING,
  gap: art.PACE,
  finish: art.FINISH,
  average: art.AVERAGE,
  rating: art.RATING,
  blockers: BARRIER,
  interrupts: art.INTERRUPTS,
};

/**
 * The sprint's numbers: plan, scope, progress, pace and history. A tile
 * with an `href` (the cockpit's interrupt buffer) links as a whole to the
 * tool that holds its numbers: the link covers the card, and its name says
 * where it goes while the card's text is read as it is.
 */
export function SprintTiles({ tiles }: { tiles: Tile[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="sr-only">
        Where the sprint stands
      </h2>
      <KpiGrid
        className={
          tiles.length === 5
            ? "[&>:last-child]:col-span-2 @md:[&>:last-child]:col-span-1"
            : undefined
        }
        cols={tiles.length === 5 ? [2, 3, 3, 5] : tiles.length === 9 ? [1, 3, 3, 3] : [2, 2, 3, 4]}
        marginBottom="none"
      >
        {tiles.map((t) => (
          <div key={t.id} data-tile={t.id} className="relative min-w-0">
            <StatCard
              variant="compact"
              label={t.label}
              value={
                t.id === "gap" && typeof t.value === "string"
                  ? t.value.replace(/ (points?)$/, "")
                  : t.value
              }
              unit={
                t.id === "gap" && typeof t.value === "string"
                  ? t.value.match(/ (points?)$/)?.[1]
                  : t.unit
              }
              hint={t.hint}
              tone={t.tone}
              art={TILE_ART[t.id]}
              className="h-full"
              valueClassName={
                t.empty
                  ? "font-sans text-base text-sub"
                  : t.id === "gap"
                    ? "font-sans !text-base font-semibold"
                    : undefined
              }
            />
            {t.href && (
              <Link
                href={t.href}
                data-tile-link={t.id}
                className="absolute inset-0 rounded-lg hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="sr-only">{t.linkLabel ?? `Open ${t.label}`}</span>
              </Link>
            )}
          </div>
        ))}
      </KpiGrid>
    </section>
  );
}
