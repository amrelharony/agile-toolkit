/**
 * Flow Games' AI task, the lite half pages import (no zod; the def, with
 * its schemas, is `flow-games.ts` and loads on first AI use): the caps, the
 * metric keys, the no-AI fallback and the task's ref.
 *
 * The input is a game's rounds as numbers: each row's label is built by
 * the page from numbers ("Batches of 5", "Round 2: one at a time",
 * "Team 1"), never from a player's or a team's name. The only free text is
 * a round's note the person typed (lib/flow-games/model `debriefInputFor`).
 */

import { lazyAiTask } from "../task-ref";
import { fmt, plural } from "@/lib/charts/chart-text";
import { FLOW_GAME_IDS } from "@/lib/flow-games/games";
import type { FlowDebriefInput, FlowDebriefOutput } from "./flow-games";
export type { FlowDebriefInput, FlowDebriefOutput } from "./flow-games";

/** The caps both halves share. */
export const FLOW_GAMES_AI = {
  /** Rows: a batch size, a round or a team. */
  rounds: 12,
  /** A row's label ("Batches of 5"). */
  label: 40,
  /** Numbers on one row. */
  numbers: 8,
  /** The largest number sent, either way. */
  value: 100_000,
  /** A round's note, as typed. */
  note: 140,
  /** Questions one ask returns. */
  questions: 5,
  question: 160,
  takeaway: 200,
} as const;

/** What a row's numbers can be, by game (26 keys). */
export const FLOW_METRIC_KEYS = [
  // penny: one row per batch size
  "first_out_s",
  "all_done_s",
  "idle_s",
  "real_first_out_s",
  "real_all_done_s",
  // dots: one row per round
  "done",
  "in_progress",
  "rejected",
  "minutes",
  "batch",
  "wip_limit",
  // coin-flip kanban: one row per round
  "throughput",
  "avg_wip",
  "lead_days",
  "unfinished",
  "unfinished_age",
  "median_cycle",
  // debt dice: one row per team
  "total_value",
  "baseline_value",
  "final_debt",
  "tidy_count",
  "automate_sprint",
  "rush_count",
  // ball pass: one row per round
  "estimate",
  "actual",
  "dropped",
] as const;
export type FlowMetricKey = (typeof FLOW_METRIC_KEYS)[number];

type Row = FlowDebriefInput["rounds"][number];

const value = (row: Row, key: FlowMetricKey): number | undefined =>
  row.numbers.find((n) => n.key === key)?.value;

/** The row where `score` is highest (lowest with `low`), among rows that have it. */
function pick(rows: readonly Row[], score: (r: Row) => number | undefined, low = false) {
  let best: Row | undefined;
  let bestScore = 0;
  for (const r of rows) {
    const s = score(r);
    if (s === undefined || !Number.isFinite(s)) continue;
    if (best === undefined || (low ? s < bestScore : s > bestScore)) {
      best = r;
      bestScore = s;
    }
  }
  return best;
}

const sum = (rows: readonly Row[], key: FlowMetricKey) =>
  rows.reduce((t, r) => t + (value(r, key) ?? 0), 0);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

/** Questions and a takeaway for a penny game: batch sizes compared. */
function penny(rows: readonly Row[]): FlowDebriefOutput {
  const fast = pick(rows, (r) => value(r, "first_out_s"), true);
  const slow = pick(rows, (r) => value(r, "first_out_s"));
  const q: string[] = [];
  let takeaway = "";
  if (fast && slow && fast !== slow) {
    const f = value(fast, "first_out_s")!;
    const s = value(slow, "first_out_s")!;
    const times = f > 0 ? fmt(s / f) : null;
    q.push(
      times
        ? `With ${lower(fast.label)} the first coins came out ${times} times sooner. Where do we still pass work on in big batches?`
        : `With ${lower(fast.label)} the first coins came out sooner. Where do we still pass work on in big batches?`
    );
    takeaway = `${fast.label} got the first coins out after ${fmt(f)} s; ${lower(slow.label)} took ${fmt(s)} s.`;
  }
  const idle = pick(rows, (r) => value(r, "idle_s"));
  if (idle && (value(idle, "idle_s") ?? 0) > 0)
    q.push(
      `With ${lower(idle.label)} the stations waited ${fmt(value(idle, "idle_s")!)} s in all. Where does our own work wait for a whole batch?`
    );
  if (rows.some((r) => value(r, "real_all_done_s") !== undefined))
    q.push("How close were the real coins to the page's numbers, and what slowed us down?");
  q.push("What would a batch of one look like in our next sprint?");
  if (!takeaway) takeaway = "Smaller batches get work to the customer sooner.";
  return { questions: q, takeaway };
}

/** Questions and a takeaway for a dot game: the rules compared. */
function dots(rows: readonly Row[]): FlowDebriefOutput {
  const rate = (r: Row) => {
    const done = value(r, "done");
    const minutes = value(r, "minutes");
    return done === undefined || !minutes ? undefined : done / minutes;
  };
  const first = rows[0];
  const best = pick(rows, rate);
  const q: string[] = [];
  let takeaway = "";
  if (best && first && best !== first && rate(first) !== undefined) {
    q.push(
      `${best.label} finished ${fmt(rate(best)!)} notes a minute against ${fmt(rate(first)!)} in ${lower(first.label)}. What made the difference?`
    );
    takeaway = `${best.label} finished the most notes a minute: ${fmt(rate(best)!)} against ${fmt(rate(first)!)}.`;
  }
  const piled = pick(rows, (r) => value(r, "in_progress"));
  if (piled && (value(piled, "in_progress") ?? 0) > 0)
    q.push(
      `${piled.label} left ${plural(value(piled, "in_progress")!, "note")} in progress. Where does our own work pile up half done?`
    );
  if (sum(rows, "rejected") > 0)
    q.push("Rejected notes were found at the end. How soon do we find our own mistakes?");
  q.push("Which rule is closest to how we work today, and which would we try next?");
  if (!takeaway) takeaway = "Passing work on one piece at a time, with a limit, keeps it moving.";
  return { questions: q, takeaway };
}

/** Questions and a takeaway for a ball pass game: rounds compared. */
function ballPoint(rows: readonly Row[]): FlowDebriefOutput {
  const counted = rows.filter((r) => value(r, "actual") !== undefined);
  const first = counted[0];
  const best = pick(counted, (r) => value(r, "actual"));
  const q: string[] = [];
  let takeaway = "";
  if (best && first && best !== first) {
    q.push(
      `We went from ${plural(value(first, "actual")!, "ball")} in ${lower(first.label)} to ${fmt(value(best, "actual")!)} in ${lower(best.label)}. Which change helped most?`
    );
    takeaway = `${best.label} passed ${plural(value(best, "actual")!, "ball")}, up from ${fmt(value(first, "actual")!)} in ${lower(first.label)}.`;
  }
  const misses = rows
    .map((r) => {
      const e = value(r, "estimate");
      const a = value(r, "actual");
      return e === undefined || a === undefined ? undefined : Math.abs(a - e);
    })
    .filter((m): m is number => m !== undefined);
  if (misses.length > 0) {
    const avg = misses.reduce((t, m) => t + m, 0) / misses.length;
    q.push(
      fmt(avg) === "0"
        ? "Our estimates were right every round. What made them easy to get right?"
        : `Our estimates were off by about ${plural(avg, "ball")} a round. What made them hard to get right?`
    );
  }
  if (sum(rows, "dropped") > 0)
    q.push(`${plural(sum(rows, "dropped"), "ball")} fell. What did going faster cost us?`);
  q.push("Did everyone's idea get heard when we planned each round?");
  if (!takeaway) takeaway = "Small changes between rounds add up.";
  return { questions: q, takeaway };
}

/** Questions and a takeaway for a coin-flip kanban game: limits compared. */
function featureban(rows: readonly Row[]): FlowDebriefOutput {
  const quick = pick(rows, (r) => value(r, "lead_days"), true);
  const slow = pick(rows, (r) => value(r, "lead_days"));
  const q: string[] = [];
  let takeaway = "";
  if (quick && slow && quick !== slow) {
    // "Round 1: no limits": two rounds under the same limits differ by the coins alone.
    const limits = (r: Row) => r.label.slice(r.label.indexOf(":"));
    const ask =
      limits(quick) === limits(slow)
        ? "What made the difference?"
        : "What did the limits make us do differently?";
    q.push(
      `Lead time was about ${fmt(value(slow, "lead_days")!)} days in ${lower(slow.label)} and ${fmt(value(quick, "lead_days")!)} in ${lower(quick.label)}. ${ask}`
    );
    takeaway = `${quick.label} finished cards in about ${fmt(value(quick, "lead_days")!)} days, against ${fmt(value(slow, "lead_days")!)}.`;
  }
  q.push("How did it feel to stop starting new cards and help someone finish?");
  const left = pick(rows, (r) => value(r, "unfinished"));
  if (left && (value(left, "unfinished") ?? 0) > 0)
    q.push(
      `${left.label} left ${plural(value(left, "unfinished")!, "card")} unfinished. What work of ours is started and waiting?`
    );
  q.push("Where would a work in progress limit help our own board?");
  if (!takeaway) takeaway = "Limiting work in progress finishes work sooner.";
  return { questions: q, takeaway };
}

/** Questions and a takeaway for a debt dice game: teams compared with the never-invest line. */
function debt(rows: readonly Row[]): FlowDebriefOutput {
  const q: string[] = [];
  const best = pick(rows, (r) => value(r, "total_value"));
  let takeaway = "";
  if (best && value(best, "baseline_value") !== undefined) {
    const more = value(best, "total_value")! - value(best, "baseline_value")!;
    const ask =
      more > 0
        ? "When did investing start to pay off?"
        : more === 0
          ? "What would investing have changed?"
          : "What kept us from doing better?";
    q.push(
      `${best.label} delivered ${fmt(value(best, "total_value")!)} against ${fmt(value(best, "baseline_value")!)} without investing. ${ask}`
    );
    takeaway = `${best.label} delivered ${fmt(value(best, "total_value")!)}; never investing would have delivered ${fmt(value(best, "baseline_value")!)}.`;
  }
  if (sum(rows, "rush_count") > 0)
    q.push("Rushing added debt every time. Where do we take shortcuts today?");
  q.push("Which of our own debt would we tidy up first, and what would it cost?");
  q.push("What would automating our tests take, and what would it free up?");
  if (!takeaway) takeaway = "Debt left alone slows every later sprint.";
  return { questions: q, takeaway };
}

/**
 * Debrief questions and a takeaway without AI, from our own templates for
 * each game with the round numbers filled in. Throws on input the task
 * can't take (no rows, an unknown game), so the button says why.
 */
export function fallbackFlowDebrief(input: FlowDebriefInput): FlowDebriefOutput {
  if (!(FLOW_GAME_IDS as readonly string[]).includes(input.game))
    throw new Error("Choose a game first.");
  if (!Array.isArray(input.rounds) || input.rounds.length === 0)
    throw new Error("Play or simulate a round first.");
  const rows = input.rounds;
  const out =
    input.game === "penny"
      ? penny(rows)
      : input.game === "dots"
        ? dots(rows)
        : input.game === "ball-point"
          ? ballPoint(rows)
          : input.game === "featureban"
            ? featureban(rows)
            : debt(rows);
  return {
    questions: out.questions
      .slice(0, FLOW_GAMES_AI.questions)
      .map((x) => cut(x, FLOW_GAMES_AI.question)),
    takeaway: cut(out.takeaway ?? "", FLOW_GAMES_AI.takeaway),
  };
}

export const flowGamesDebriefTask = lazyAiTask<FlowDebriefInput, FlowDebriefOutput>(
  { id: "flow-games.debrief", toolId: "flow-games", fallback: fallbackFlowDebrief },
  () => import("./flow-games").then((m) => m.flowGamesDebriefTask)
);
