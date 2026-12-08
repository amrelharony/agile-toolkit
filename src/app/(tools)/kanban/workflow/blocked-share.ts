/**
 * The blocked share of cycle time on one side of a version's compare: the
 * blocked time inside the cycles of the items finished in that window,
 * over their cycle time. It reads each row through lib/flow/blocks
 * `blockedInCycle`, as Flow Insights' "Blocked share of cycle time" tile
 * does, so a blocked day counts the same way in both places: an item
 * started before BLOCK_TRACKING_SINCE isn't read (its blocks weren't
 * recorded), and the share shows from MIN_SAMPLE.distribution read items.
 * Pure: no store, no React.
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { blockedInCycle, type BlockRow } from "@/lib/flow/blocks";
import { finishedItems } from "@/lib/flow/cycle";
import type { FlowItem } from "@/lib/flow/types";

/** The rows behind a board's items, as stored: they hold the blocked spells. */
export interface BlockRows {
  stories: readonly BlockRow[];
  cards: readonly BlockRow[];
}

/** The blocked share of one window. */
export interface CompareBlocked {
  /** Items finished in the window whose cycle could be read. */
  items: number;
  /** Blocked time ÷ cycle time as a whole-number percent, from MIN_SAMPLE.distribution items; else null. */
  pct: number | null;
}

/**
 * The blocked share of the cycles of `items` finished between `from` and
 * `to` (local "YYYY-MM-DD", both included), each read from its stored row
 * in `rows` (a story or a card, by its kind and id). An item whose row is
 * gone, or whose cycle can't be read, is left out.
 */
export function blockedShareIn(
  items: readonly FlowItem[],
  rows: BlockRows,
  window: { from: string; to: string },
  now: number | Date
): CompareBlocked {
  const stories = new Map(rows.stories.map((s) => [s.id, s]));
  const cards = new Map(rows.cards.map((c) => [c.id, c]));
  let read = 0;
  let blockedMs = 0;
  let cycleMs = 0;
  for (const f of finishedItems(items, window)) {
    const row = f.kind === "story" ? stories.get(f.id) : cards.get(f.id);
    const r = row ? blockedInCycle(row, now) : null;
    if (!r || r.cycleMs <= 0) continue;
    read++;
    blockedMs += r.blockedMs;
    cycleMs += r.cycleMs;
  }
  const pct =
    read >= MIN_SAMPLE.distribution && cycleMs > 0 ? Math.round((blockedMs / cycleMs) * 100) : null;
  return { items: read, pct };
}
