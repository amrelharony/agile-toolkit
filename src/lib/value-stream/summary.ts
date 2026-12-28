/**
 * The value stream map's numbers, for the Value Stream page and its agent
 * actions (tool.value_stream.*), so both read one definition of the totals,
 * the bottleneck and the current-versus-future comparison.
 *
 * A map is the stages of one state ("current" or "future"), in `order`.
 * Stages saved before reordering have no `order`: they keep their stored
 * position, after the numbered ones. Stored order alone isn't enough: a
 * device that pulls the rows (and the MCP server) gets them sorted by id,
 * so a map without `order` comes back shuffled there. Only the device that
 * built the map holds its true order, and nothing can tell which device
 * that is, so a map is numbered only when someone looks at it and says so:
 * a reorder on the page, or its "Keep this order". An add never numbers a
 * map whose order isn't known (`orderKnown`): the new stage simply goes
 * last, which every device agrees on.
 *
 * Stored values aren't always what the types say (a hand edit, an agent
 * write from before the bounds), so every number is read clamped: times
 * at 0 or more, %C/A from 0 to 100, flow efficiency capped at 100.
 */

import type { ValueStreamStage, ValueStreamState } from "@/lib/stores/workspace-types";
import { fmt } from "@/lib/charts/chart-text";

export type { ValueStreamState };

export const VALUE_STREAM_STATES: readonly ValueStreamState[] = ["current", "future"];

export const STATE_LABEL: Record<ValueStreamState, string> = {
  current: "Current state",
  future: "Future state",
};

/** Which map a stage is on; absent (or anything unknown) reads as the current one. */
export function stageState(stage: Pick<ValueStreamStage, "state">): ValueStreamState {
  return stage.state === "future" ? "future" : "current";
}

const nonNegative = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0;

/** Days of work on the item in the stage. */
export const processOf = (s: Pick<ValueStreamStage, "processTime">): number =>
  nonNegative(s.processTime);

/** Days from arriving in the stage to leaving it, waiting included. */
export const leadOf = (s: Pick<ValueStreamStage, "leadTime">): number => nonNegative(s.leadTime);

/** A sum or difference of typed days without the binary noise (1.2 − 1 is 0.2, not 0.19999999999999996). */
const tidy = (n: number): number => Math.round(n * 1e6) / 1e6;

/** Days the item waits in the stage: lead minus process, never below 0. */
export const waitOf = (s: Pick<ValueStreamStage, "processTime" | "leadTime">): number =>
  tidy(Math.max(0, leadOf(s) - processOf(s)));

/** The stage's percent complete and accurate, 0–100. */
export const accuracyOf = (s: Pick<ValueStreamStage, "completeAccurate">): number =>
  Math.min(100, nonNegative(s.completeAccurate));

const hasOrder = (s: ValueStreamStage): boolean =>
  typeof s.order === "number" && Number.isFinite(s.order) && s.order >= 0;

/** The stored stages that are objects (a list that isn't one reads as empty). */
function rows(stages: readonly ValueStreamStage[] | null | undefined): ValueStreamStage[] {
  const raw: unknown = stages;
  return Array.isArray(raw)
    ? raw.filter((s): s is ValueStreamStage => typeof s === "object" && s !== null)
    : [];
}

/**
 * The stages of one map in order: by `order`, then the unnumbered ones in
 * their stored order. Ties keep the stored order (two devices that each
 * moved a stage can leave two at one position until the next move).
 */
export function orderedStages(
  stages: readonly ValueStreamStage[] | null | undefined,
  state: ValueStreamState = "current"
): ValueStreamStage[] {
  const inMap = rows(stages)
    .map((stage, index) => ({ stage, index }))
    .filter(({ stage }) => stageState(stage) === state);
  const numbered = inMap
    .filter(({ stage }) => hasOrder(stage))
    .sort((a, b) => (a.stage.order as number) - (b.stage.order as number) || a.index - b.index);
  const rest = inMap.filter(({ stage }) => !hasOrder(stage));
  return [...numbered, ...rest].map(({ stage }) => stage);
}

/**
 * Whether every device shows this map in the same order: at most one of
 * its stages has no saved `order` (one alone can only go last). With two
 * or more, their order is the device's own: the one that built the map
 * has it, one that pulled the rows got them by id. Until then, the server
 * mustn't renumber the map from what it reads.
 */
export function orderKnown(
  stages: readonly ValueStreamStage[] | null | undefined,
  state: ValueStreamState = "current"
): boolean {
  return rows(stages).filter((s) => stageState(s) === state && !hasOrder(s)).length <= 1;
}

export interface VsmSummary {
  stageCount: number;
  /** Days of work, summed over the stages. */
  totalProcess: number;
  /** Days from the first stage's start to the last one's end, summed over the stages. */
  totalLead: number;
  /** Days spent waiting: lead minus process, per stage. */
  totalWait: number;
  /** Process as a percentage of lead, capped at 100; null without any lead time. */
  flowEfficiency: number | null;
  /** The share of work that passes every stage without rework: the product of the %C/A; null without stages. */
  rolledCA: number | null;
}

/** The headline numbers of one map's stages. */
export function vsmSummary(stages: readonly ValueStreamStage[]): VsmSummary {
  const list = rows(stages);
  const totalProcess = tidy(list.reduce((sum, s) => sum + processOf(s), 0));
  const totalLead = tidy(list.reduce((sum, s) => sum + leadOf(s), 0));
  const totalWait = tidy(list.reduce((sum, s) => sum + waitOf(s), 0));
  return {
    stageCount: list.length,
    totalProcess,
    totalLead,
    totalWait,
    // Process above lead is impossible; capped so bad input can't read "183% efficient".
    flowEfficiency: totalLead > 0 ? Math.min(100, (totalProcess / totalLead) * 100) : null,
    rolledCA:
      list.length > 0 ? list.reduce((acc, s) => acc * (accuracyOf(s) / 100), 1) * 100 : null,
  };
}

export interface Bottleneck {
  stage: ValueStreamStage;
  /** Days work waits in it. */
  waitDays: number;
  /** That wait as a percentage of the map's whole lead time. */
  sharePct: number;
}

/**
 * The stage where work waits longest, in one map's ordered stages. A tie
 * goes to the longer lead time, then to the earlier stage. Null with fewer
 * than 2 stages (nothing to compare) or when nothing waits anywhere.
 */
export function bottleneck(stages: readonly ValueStreamStage[]): Bottleneck | null {
  const list = rows(stages);
  if (list.length < 2) return null;
  let best: ValueStreamStage | null = null;
  for (const s of list) {
    if (
      !best ||
      waitOf(s) > waitOf(best) ||
      (waitOf(s) === waitOf(best) && leadOf(s) > leadOf(best))
    ) {
      best = s;
    }
  }
  if (!best || waitOf(best) <= 0) return null;
  const totalLead = list.reduce((sum, s) => sum + leadOf(s), 0);
  return {
    stage: best,
    waitDays: waitOf(best),
    sharePct: totalLead > 0 ? (waitOf(best) / totalLead) * 100 : 0,
  };
}

export interface StateComparison {
  current: VsmSummary;
  future: VsmSummary;
  /** Future minus current; negative is shorter. */
  leadDelta: number;
  processDelta: number;
  waitDelta: number;
  /** Percentage points, future minus current; null when either has no lead time. */
  flowEfficiencyDelta: number | null;
  rolledCADelta: number | null;
}

/** The two maps side by side; null until the future map has a stage. */
export function compareStates(
  current: readonly ValueStreamStage[],
  future: readonly ValueStreamStage[]
): StateComparison | null {
  if (rows(future).length === 0) return null;
  const a = vsmSummary(current);
  const b = vsmSummary(future);
  const delta = (x: number | null, y: number | null) => (x === null || y === null ? null : y - x);
  return {
    current: a,
    future: b,
    leadDelta: b.totalLead - a.totalLead,
    processDelta: b.totalProcess - a.totalProcess,
    waitDelta: b.totalWait - a.totalWait,
    flowEfficiencyDelta: delta(a.flowEfficiency, b.flowEfficiency),
    rolledCADelta: delta(a.rolledCA, b.rolledCA),
  };
}

/** `stages` with the given map numbered 0..n-1 in `order` (its stages replaced, the rest untouched). */
function renumber(
  stages: readonly ValueStreamStage[],
  state: ValueStreamState,
  ordered: readonly ValueStreamStage[]
): ValueStreamStage[] {
  const position = new Map(ordered.map((s, i) => [s.id, i]));
  return rows(stages).map((s) => {
    const at = stageState(s) === state ? position.get(s.id) : undefined;
    return at === undefined || s.order === at ? s : { ...s, order: at };
  });
}

/**
 * Move a stage to `toIndex` in its map (clamped to the map), numbering the
 * whole map so every device shows the same order. Returns the stages with
 * the move made (the same array when nothing moved or the id is unknown):
 * pass the result to `changedStages` for the rows to write.
 */
export function moveStage(
  stages: readonly ValueStreamStage[],
  id: string,
  toIndex: number
): ValueStreamStage[] {
  const all = rows(stages);
  const stage = all.find((s) => s.id === id);
  if (!stage || !Number.isFinite(toIndex)) return stages as ValueStreamStage[];
  const state = stageState(stage);
  const ordered = orderedStages(all, state);
  const from = ordered.findIndex((s) => s.id === id);
  const to = Math.max(0, Math.min(ordered.length - 1, Math.trunc(toIndex)));
  const numberedAlready = ordered.every((s, i) => s.order === i);
  if (from === to && numberedAlready) return stages as ValueStreamStage[];
  const next = [...ordered];
  next.splice(from, 1);
  next.splice(to, 0, stage);
  return renumber(all, state, next);
}

/**
 * `stages` with one map numbered in the order it reads here: the page's
 * "Keep this order", for a map saved before stages kept a position. Only
 * from a person looking at the map, never on load: a device that pulled
 * the rows by id would pin a shuffled order for good.
 */
export function pinOrder(
  stages: readonly ValueStreamStage[],
  state: ValueStreamState
): ValueStreamStage[] {
  return renumber(stages, state, orderedStages(stages, state));
}

/**
 * `stages` with `stage` added at the end of its map. A map whose order is
 * known is numbered (a lone stage saved before reordering gets its
 * position written down, so the new one can't jump ahead of it). Otherwise
 * the new stage gets no `order` either: it is stored last, and a device
 * appends a row it pulls, so it reads last everywhere without writing
 * down this device's order of the rest.
 */
export function appendStage(
  stages: readonly ValueStreamStage[],
  stage: ValueStreamStage
): ValueStreamStage[] {
  const state = stageState(stage);
  const rest = rows(stages).filter((s) => s.id !== stage.id);
  if (!orderKnown(rest, state)) {
    const added: ValueStreamStage = { ...stage };
    delete added.order;
    return [...rest, added];
  }
  const ordered = orderedStages(rest, state);
  return [...renumber(rest, state, ordered), { ...stage, order: ordered.length }];
}

/**
 * The future map's first draft: a copy of the current stages in order,
 * with new ids from `makeId`, as stages to add. Empty when the future map
 * already has stages, so a second click can't double it.
 */
export function copyToFuture(
  stages: readonly ValueStreamStage[],
  makeId: (index: number) => string
): ValueStreamStage[] {
  if (orderedStages(stages, "future").length > 0) return [];
  return orderedStages(stages, "current").map((s, i) => {
    const copy: ValueStreamStage = {
      id: makeId(i),
      name: s.name,
      processTime: processOf(s),
      leadTime: leadOf(s),
      completeAccurate: accuracyOf(s),
      order: i,
      state: "future",
    };
    if (s.description) copy.description = s.description;
    return copy;
  });
}

/** The stages in `after` that are new or changed since `before` (by reference): the rows to write. */
export function changedStages(
  before: readonly ValueStreamStage[],
  after: readonly ValueStreamStage[]
): ValueStreamStage[] {
  const old = new Map(rows(before).map((s) => [s.id, s]));
  return rows(after).filter((s) => old.get(s.id) !== s);
}

const days = (n: number) => `${fmt(n)} ${fmt(n) === "1" ? "day" : "days"}`;
const pct = (n: number) => `${fmt(n, 0)}%`;

/** Below this %C/A a stage passes on more rework than the page calls normal (its red line). */
export const LOW_ACCURACY = 60;

/**
 * The stage whose work the next one can use as it is least often, when that
 * is under LOW_ACCURACY: " 50% of what Build passes on needs rework." A low
 * figure for the whole map isn't one: five stages at 90% already make 59%.
 */
function reworkText(stages: readonly ValueStreamStage[]): string {
  const worst = rows(stages).reduce<ValueStreamStage | null>(
    (low, s) => (!low || accuracyOf(s) < accuracyOf(low) ? s : low),
    null
  );
  if (!worst || accuracyOf(worst) >= LOW_ACCURACY) return "";
  return ` ${pct(100 - accuracyOf(worst))} of what ${worst.name.trim() || "an unnamed stage"} passes on needs rework.`;
}

/**
 * What a map says first: how much of the lead time is waiting, where work
 * waits longest, and a stage that passes on mostly rework.
 *
 *   "Waiting is 75% of the 20-day lead time; Code review waits longest (6 days)."
 */
export function vsmVerdict(stages: readonly ValueStreamStage[]): string {
  const list = rows(stages);
  if (list.length === 0) return "No stages mapped yet.";
  const s = vsmSummary(list);
  if (s.flowEfficiency === null)
    return "No lead times yet: add how long work spends in each stage.";
  const waiting = 100 - s.flowEfficiency;
  const lead = `${fmt(s.totalLead)}-day lead time`;
  const head =
    waiting <= 0 ? `Nothing waits in the ${lead}` : `Waiting is ${pct(waiting)} of the ${lead}`;
  const b = bottleneck(list);
  if (b)
    return `${head}; ${b.stage.name.trim() || "An unnamed stage"} waits longest (${days(b.waitDays)}).${reworkText(list)}`;
  return list.length === 1
    ? `${head}; map the next stage to see where work waits.`
    : `${head}.${reworkText(list)}`;
}

/**
 * The page's headline (and list_state's verdict): the current map's
 * verdict, or, when only the future map has stages (the current one was
 * cleared, or never mapped), what's missing to compare it with.
 */
export function headlineVerdict(
  current: readonly ValueStreamStage[],
  future: readonly ValueStreamStage[]
): string {
  if (rows(current).length === 0 && rows(future).length > 0) {
    return "No current state mapped: add the stages work goes through today to compare with the future state.";
  }
  return vsmVerdict(current);
}

/** Points the share right first time falls by before it is said: the %C/A are estimates. */
const CA_DROP = 5;

/**
 * One sentence comparing the maps, or null without a future map.
 *
 *   "The future state cuts lead time from 20 to 12 days and lifts flow efficiency from 25% to 42%."
 *
 * When less work would get through right first time it says that too, with a
 * "but" after good news: dropping a test stage and rushing the build looks
 * faster on its own. The figure is every stage's share multiplied, so a
 * stage more lowers it and a stage less lifts it by itself, however good the
 * work is. That is why a better figure isn't claimed, and a worse one only
 * when the future map has no more stages than today's.
 */
export function comparisonVerdict(comparison: StateComparison | null): string | null {
  if (!comparison) return null;
  const { current: a, future: b } = comparison;
  // The totals as shown: 12.04 against 12.01 days reads as the same 12.
  const [from, to] = [a.totalLead, b.totalLead].map((n) => Number(fmt(n)));
  const lead =
    to < from
      ? `cuts lead time from ${fmt(a.totalLead)} to ${days(b.totalLead)}`
      : to > from
        ? `lengthens lead time from ${fmt(a.totalLead)} to ${days(b.totalLead)}`
        : `keeps lead time at ${days(a.totalLead)}`;
  const { rolledCA: was } = a;
  const { rolledCA: willBe } = b;
  const rework =
    was !== null && willBe !== null && b.stageCount <= a.stageCount && was - willBe >= CA_DROP
      ? `only ${pct(willBe)} of work would pass every stage right first time, down from ${pct(was)}`
      : "";
  const longer = b.totalLead > a.totalLead;
  const worse = (afterBadNews: boolean) => rework && `, ${afterBadNews ? "and" : "but"} ${rework}`;
  if (a.flowEfficiency === null || b.flowEfficiency === null)
    return `The future state ${lead}${worse(longer)}.`;
  const lift = Math.round(b.flowEfficiency) - Math.round(a.flowEfficiency);
  const fe =
    lift > 0
      ? `lifts flow efficiency from ${pct(a.flowEfficiency)} to ${pct(b.flowEfficiency)}`
      : lift < 0
        ? `lowers flow efficiency from ${pct(a.flowEfficiency)} to ${pct(b.flowEfficiency)}`
        : `keeps flow efficiency at ${pct(a.flowEfficiency)}`;
  const badNews = (longer && lift <= 0) || (lift < 0 && b.totalLead >= a.totalLead);
  return `The future state ${lead} and ${fe}${worse(badNews)}.`;
}
