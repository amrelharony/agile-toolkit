/**
 * Scoring: how right one answer is, its points, and the leaderboard's order.
 *
 * Every pick here is in bank indexes (game.ts `bankPick`).
 *  - single, true or false: right or not;
 *  - multi: partial credit, max(0, (right picks − wrong picks) / right options);
 *  - order: the share of options in their right place;
 *  - poll: no right answer, no points.
 * Points are `QUIZ_POINTS.base` × the share right, plus up to
 * `QUIZ_POINTS.speed` for a fully right answer when speed scoring is on and
 * the question has a time limit (never without one).
 *
 * Pure: no React, no realtime code, no AI.
 */

import type { QuizItem } from "@/lib/stores/workspace-types";

export const QUIZ_POINTS = { base: 1000, speed: 500 } as const;

export interface QuizScore {
  /** 0 to 1: how much of the answer is right. */
  fraction: number;
  /** Fully right (never for a poll). */
  right: boolean;
  points: number;
}

export interface ScoreTiming {
  /** Faster answers score more. */
  speed?: boolean;
  /** From the question opening to the answer arriving, on one clock. */
  elapsedMs?: number;
  /** The question's time limit; 0 or absent is no limit (and no speed points). */
  limitMs?: number;
}

function shareRight(
  q: Pick<QuizItem, "kind" | "answer" | "options">,
  pick: readonly number[]
): number {
  const n = q.options.length;
  switch (q.kind) {
    case "single":
    case "truefalse":
      return pick.length === 1 && pick[0] === q.answer[0] ? 1 : 0;
    case "multi": {
      const right = new Set(q.answer);
      if (right.size === 0) return 0;
      let hits = 0;
      let wrong = 0;
      new Set(pick).forEach((p) => {
        if (right.has(p)) hits++;
        else wrong++;
      });
      return Math.max(0, (hits - wrong) / right.size);
    }
    case "order": {
      if (n === 0) return 0;
      let placed = 0;
      for (let k = 0; k < n; k++) if (pick[k] === q.answer[k]) placed++;
      return placed / n;
    }
    default:
      return 0;
  }
}

/** How right a pick (bank indexes) is, and its points. */
export function scoreAnswer(
  q: Pick<QuizItem, "kind" | "answer" | "options">,
  pick: readonly number[],
  timing: ScoreTiming = {}
): QuizScore {
  if (q.kind === "poll") return { fraction: 0, right: false, points: 0 };
  const fraction = shareRight(q, pick);
  const right = fraction === 1;
  let points = Math.round(QUIZ_POINTS.base * fraction);
  const limit = timing.limitMs ?? 0;
  if (right && timing.speed && limit > 0) {
    const elapsed = Math.max(0, timing.elapsedMs ?? limit);
    points += Math.round(QUIZ_POINTS.speed * Math.max(0, 1 - elapsed / limit));
  }
  return { fraction, right, points };
}

/** A player's line before ranking. */
export interface RankablePlayer {
  name: string;
  points: number;
  /** Questions fully right. */
  right: number;
  id?: string;
}

/**
 * Players in leaderboard order: most points, then most right answers, then
 * by name (English order). Players level on points and right answers share
 * a rank, and the next rank skips: 1, 1, 3.
 */
export function rankRows<T extends RankablePlayer>(
  players: readonly T[]
): (T & { rank: number })[] {
  const sorted = players
    .slice()
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.right - a.right ||
        a.name.localeCompare(b.name, "en") ||
        (a.id ?? "").localeCompare(b.id ?? "", "en")
    );
  let rank = 0;
  return sorted.map((p, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.points !== p.points || prev.right !== p.right) rank = i + 1;
    return { ...p, rank };
  });
}

const nameKey = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A name for the board that no one else there has: the name itself, or with
 * " (2)", " (3)" … when it's taken (case and spaces don't count).
 */
export function boardName(name: string, taken: readonly string[] | ReadonlySet<string>): string {
  const used = new Set<string>();
  taken.forEach((t) => used.add(nameKey(t)));
  if (!used.has(nameKey(name))) return name;
  for (let n = 2; ; n++) {
    const next = `${name} (${n})`;
    if (!used.has(nameKey(next))) return next;
  }
}
