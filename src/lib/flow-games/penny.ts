/**
 * The penny game, worked out: coins flow through a line of stations, each
 * station flipping every coin of a batch before the batch moves on. The
 * page's simulation and Amr's `compare_batches` use the same schedule, with
 * no randomness:
 *
 *   start[w][b]  = max(finish[w − 1][b], finish[w][b − 1])
 *   finish[w][b] = start[w][b] + size[b] × flipSeconds[w]
 *
 * where the last batch may be smaller than the rest. With 4 stations at 2 s
 * and 20 coins, batches of 20 get the first coins out after 160 s and
 * finish after 160 s; batches of 1, after 8 s and 46 s.
 *
 * Pure: no store, no React.
 */

import { fmt } from "@/lib/charts/chart-text";
import type { Validation } from "@/lib/utils/form";
import { latinCommas } from "@/lib/utils/typed-list";
import {
  FLOW_GAMES_LIMITS,
  cleanBatches,
  flipSecondsOf,
  secondsOf,
  wholeIn,
  type PennyPlay,
  type PennyReal,
} from "./state";

export interface PennyScheduleInput {
  /** Seconds each station takes to flip one coin, in station order. */
  flipSeconds: readonly number[];
  coins: number;
  /** Coins a batch. */
  batch: number;
}

export interface PennySchedule {
  /** When the first batch left the last station. */
  firstOutSeconds: number;
  /** When the last coin left the last station. */
  allDoneSeconds: number;
  /** Seconds each station spent flipping. */
  busy: number[];
  /** Seconds each station waited, from the start to the end of the job. */
  idle: number[];
  /** Each station's [start, finish] for each batch, for the timeline. */
  spans: [number, number][][];
}

const tenth = (n: number) => Math.round(n * 10) / 10;

/** The batches' sizes: `batch` coins each, the last one smaller when it doesn't divide. */
export function batchSizes(coins: number, batch: number): number[] {
  const size = Math.max(1, Math.min(Math.floor(batch), coins));
  const out: number[] = [];
  for (let left = coins; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
}

/** When each station starts and finishes each batch. */
export function pennySchedule({ flipSeconds, coins, batch }: PennyScheduleInput): PennySchedule {
  const sizes = batchSizes(coins, batch);
  const spans: [number, number][][] = [];
  flipSeconds.forEach((flip, w) => {
    const row: [number, number][] = [];
    sizes.forEach((size, b) => {
      const start = Math.max(spans[w - 1]?.[b]?.[1] ?? 0, row[b - 1]?.[1] ?? 0);
      row.push([start, start + size * flip]);
    });
    spans.push(row);
  });
  const last = spans[spans.length - 1] ?? [];
  const firstOutSeconds = tenth(last[0]?.[1] ?? 0);
  const allDoneSeconds = tenth(last[last.length - 1]?.[1] ?? 0);
  const busy = flipSeconds.map((flip) => tenth(coins * flip));
  return {
    firstOutSeconds,
    allDoneSeconds,
    busy,
    idle: busy.map((b) => tenth(Math.max(0, allDoneSeconds - b))),
    spans,
  };
}

/** One batch size's figures: the schedule's, and the real round's when there is one. */
export interface PennyResult {
  batch: number;
  firstOutSeconds: number;
  allDoneSeconds: number;
  idleSeconds: number[];
  real?: PennyReal;
}

/** Every batch size of a play, largest first, with its real round. */
export function pennyResults(play: PennyPlay): PennyResult[] {
  return play.batches.map((batch) => {
    const s = pennySchedule({ flipSeconds: play.flipSeconds, coins: play.coins, batch });
    const real = play.real.find((r) => r.batch === batch);
    return {
      batch,
      firstOutSeconds: s.firstOutSeconds,
      allDoneSeconds: s.allDoneSeconds,
      idleSeconds: s.idle,
      ...(real ? { real } : {}),
    };
  });
}

/** "8 s", "1.5 s". */
export const secondsText = (s: number) => `${fmt(s)} s`;

/**
 * Why the first coins out move far more than all done (under the results,
 * on the page and in the export): queueing, said once.
 */
export const PENNY_QUEUE_NOTE =
  "Smaller batches bring the first coins out much sooner, because the next station can start as soon as a small batch reaches it. All done falls less: every coin still needs a flip at every station, and coins queue behind the slowest one.";

/**
 * What changed, in a sentence: the smallest batch against the largest.
 * "With batches of 1 the first coins reached the customer after 8 s instead
 * of 160 s, and the whole job took 46 s instead of 160 s." Empty when there
 * is nothing to compare.
 */
export function pennyTakeaway(results: readonly PennyResult[]): string {
  if (results.length === 0) return "";
  const small = results.reduce((a, b) => (b.batch < a.batch ? b : a));
  const big = results.reduce((a, b) => (b.batch > a.batch ? b : a));
  if (small.batch === big.batch) {
    return `With batches of ${small.batch} the first coins reached the customer after ${secondsText(small.firstOutSeconds)}, and the whole job took ${secondsText(small.allDoneSeconds)}.`;
  }
  return `With batches of ${small.batch} the first coins reached the customer after ${secondsText(small.firstOutSeconds)} instead of ${secondsText(big.firstOutSeconds)}, and the whole job took ${secondsText(small.allDoneSeconds)} instead of ${secondsText(big.allDoneSeconds)}.`;
}

/* ── Forms ───────────────────────────────────────────────────────────── */

export interface PennySettingsDraft {
  coins: string;
  /** Batch sizes, separated by commas or spaces. */
  batches: string;
  /** Seconds a flip, one per station. */
  flipSeconds: string[];
}

export interface PennySettings {
  coins: number;
  batches: number[];
  flipSeconds: number[];
}

type SettingsField = "coins" | "batches" | "flipSeconds";

/** Check the settings a person typed: coins 4–40, 1–6 batch sizes, a flip time per station. */
export function validatePennySettings(
  d: PennySettingsDraft
): Validation<PennySettings, SettingsField> {
  const errors: Partial<Record<SettingsField, string>> = {};
  const coins = wholeIn(Number(d.coins.trim()), 4, FLOW_GAMES_LIMITS.coins);
  if (d.coins.trim() === "" || coins === undefined)
    errors.coins = `Coins are a whole number from 4 to ${FLOW_GAMES_LIMITS.coins}.`;
  const parts = latinCommas(d.batches)
    .split(/[\s,;]+/)
    .filter(Boolean);
  const nums = parts.map((p) => Number(p));
  const cap = coins ?? FLOW_GAMES_LIMITS.coins;
  if (parts.length === 0) errors.batches = "Give at least one batch size, such as 20, 5, 1.";
  else if (parts.length > FLOW_GAMES_LIMITS.batches)
    errors.batches = `Compare at most ${FLOW_GAMES_LIMITS.batches} batch sizes.`;
  else if (nums.some((n) => wholeIn(n, 1, cap) === undefined))
    errors.batches = `Each batch size is a whole number from 1 to ${cap}.`;
  const flips = d.flipSeconds.map((f) => (f.trim() === "" ? undefined : flipSecondsOf(Number(f))));
  if (flips.some((f) => f === undefined))
    errors.flipSeconds = "Each station's flip takes 0.5 to 10 seconds, in halves.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      coins: coins!,
      batches: cleanBatches(nums, coins!),
      flipSeconds: flips as number[],
    },
  };
}

/** The settings as the form shows them. */
export const pennySettingsDraft = (play: PennyPlay): PennySettingsDraft => ({
  coins: String(play.coins),
  batches: play.batches.join(", "),
  flipSeconds: play.flipSeconds.map((f) => String(f)),
});

/**
 * A real round, checked: a batch size the game compares, times from 0 to
 * 3,600 s (the first coins out no later than all done), and at least one
 * time. Station times, when given, one per station.
 */
export function validatePennyReal(
  raw: PennyReal,
  play: Pick<PennyPlay, "batches" | "flipSeconds">
): { ok: true; real: PennyReal } | { ok: false; reason: string } {
  if (!play.batches.includes(raw.batch))
    return {
      ok: false,
      reason: `Batches of ${raw.batch} aren't in this game. It compares ${play.batches.join(", ")}.`,
    };
  const real: PennyReal = { batch: raw.batch };
  const check = (v: number | undefined, name: string) => {
    if (v === undefined) return undefined;
    const s = secondsOf(v);
    if (s === undefined)
      throw new Error(`${name} is from 0 to ${FLOW_GAMES_LIMITS.seconds} seconds.`);
    return s;
  };
  try {
    const first = check(raw.firstOutSeconds, "First coins out");
    const all = check(raw.allDoneSeconds, "All done");
    if (first !== undefined) real.firstOutSeconds = first;
    if (all !== undefined) real.allDoneSeconds = all;
    if (first !== undefined && all !== undefined && first > all)
      return { ok: false, reason: "The first coins can't come out after all of them are done." };
    if (raw.stationSeconds !== undefined) {
      if (raw.stationSeconds.length !== play.flipSeconds.length)
        return {
          ok: false,
          reason: `Give one time for each of the ${play.flipSeconds.length} stations.`,
        };
      real.stationSeconds = raw.stationSeconds.map((s, i) => check(s, `Station ${i + 1}`)!);
    }
  } catch (err) {
    return { ok: false, reason: (err as Error).message };
  }
  if (
    real.firstOutSeconds === undefined &&
    real.allDoneSeconds === undefined &&
    real.stationSeconds === undefined
  )
    return { ok: false, reason: "Give at least one time." };
  return { ok: true, real };
}
