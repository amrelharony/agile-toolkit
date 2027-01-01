/**
 * Picking stories for a sprint. One implementation for the Sprint Planning
 * page's "Fill to capacity" and the agent's `intent.plan_sprint`, so a plan
 * proposed by either is the same plan.
 */

import type { BacklogItem, Story } from "@/lib/stores/workspace-types";

/** Where a story pulled from the backlog came from (its sourceRef.tool). */
export const BACKLOG_SOURCE_TOOL = "prioritizer";

/**
 * A backlog item's decided rank (BacklogItem.rank, set by the Prioritizer's
 * Decide order: 1 first), or undefined while it is "Not ordered yet".
 */
export function backlogItemRank(item: Pick<BacklogItem, "rank">): number | undefined {
  const r = item.rank;
  return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : undefined;
}

/** A story pulled from a backlog item: the only kind Decide order can place. */
export const isFromBacklog = <T extends Pick<Story, "sourceRef">>(
  s: T
): s is T & { sourceRef: NonNullable<Story["sourceRef"]> } =>
  s.sourceRef?.tool === BACKLOG_SOURCE_TOOL;

/**
 * The stories with the decided rank their backlog item holds now. A story
 * keeps the rank it was pulled in with (Story.backlogRank), but every
 * Decide order renumbers the items, so stories pulled under different
 * orders would compare ranks from different orders. A story pulled from
 * an item still in `backlogItems` reads that item's rank instead (none once
 * it is "Not ordered yet"); a story whose item is gone, or that wasn't
 * pulled from the backlog, keeps what it holds. Only the stories whose rank
 * changes are copied; the stored stories are never touched.
 */
export function withLiveBacklogRank(
  stories: readonly Story[],
  backlogItems: readonly Pick<BacklogItem, "id" | "rank">[] | undefined
): Story[] {
  if (!backlogItems || backlogItems.length === 0) return stories.slice();
  const items = new Map(backlogItems.map((b) => [b.id, b]));
  return stories.map((s) => {
    const item = isFromBacklog(s) ? items.get(s.sourceRef.id) : undefined;
    if (!item) return s;
    const live = backlogItemRank(item);
    if (live === s.backlogRank) return s;
    const next: Story = { ...s };
    if (live === undefined) delete next.backlogRank;
    else next.backlogRank = live;
    return next;
  });
}

/** Remove floating point noise without rounding a quarter point to a tenth. */
export const normalizedPoints = (value: number): number => Number(value.toPrecision(15));

/** Add (or subtract) at the precision of the entered values. Rounding just
 * the result to 15 significant digits still leaves 1.2 - 1.1 short of 0.1.
 * No fixed increment: a quarter point, a tenth and smaller estimates all fit. */
export function addPoints(a: number, b: number): number {
  const sum = a + b;
  if (Number.isInteger(a) && Number.isInteger(b)) return sum;
  const digits = Math.max(decimalPlaces(a), decimalPlaces(b));
  // Extremely small values beyond toFixed's range are better kept as is.
  return digits > 100 ? sum : Number(sum.toFixed(digits));
}

function decimalPlaces(n: number): number {
  const [base, exponent] = String(n).split("e");
  const dot = base.indexOf(".");
  return Math.max(0, (dot < 0 ? 0 : base.length - dot - 1) - Number(exponent ?? 0));
}

/**
 * Keep the usual tenth for averages of whole points. A more precise
 * history (for example, 7.96 or 0.04 points each sprint) needs at least
 * its own precision so the headline agrees with the forecasts below it.
 */
export function roundedVelocity(value: number, samples: readonly number[]): number {
  const places = samples.reduce((n, point) => Math.max(n, decimalPlaces(point)), 1);
  if (places > 12) return normalizedPoints(value);
  // For a fraction of one point the next decimal can change the
  // recommendation materially, especially after a change of sprint length.
  if (value > 0 && value < 1) return Number(value.toPrecision(Math.max(3, places)));
  const scale = 10 ** places;
  return Math.round(normalizedPoints(value * scale)) / scale;
}

/** An explicit zero is sized. Blank, negative or non-finite isn't. */
export function hasStoryPoints(story: Pick<Story, "points">): boolean {
  return typeof story.points === "number" && Number.isFinite(story.points) && story.points >= 0;
}

/** Points of a story, 0 when unestimated. */
export function storyPoints(story: Pick<Story, "points">): number {
  return hasStoryPoints(story) ? (story.points as number) : 0;
}

/** Sum of the stories' points. */
export function totalStoryPoints(stories: readonly Pick<Story, "points">[]): number {
  return stories.reduce((sum, s) => addPoints(sum, storyPoints(s)), 0);
}

const finiteOr = (n: number | undefined, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? n : fallback;

/**
 * The one backlog order, shared by Sprint Planning, "Fill to capacity", the
 * agent's plan and Refinement: the backlog's decided order first
 * (`backlogRank`, 1 first, read live through `withLiveBacklogRank`; a story
 * without one comes after every ranked one), then the priority score,
 * highest first (unscored last). Returns 0 for a tie, so a stable sort
 * keeps the stored order.
 */
export function compareBacklogOrder(
  a: Pick<Story, "backlogRank" | "priorityScore">,
  b: Pick<Story, "backlogRank" | "priorityScore">
): number {
  const ra = finiteOr(a.backlogRank, Infinity);
  const rb = finiteOr(b.backlogRank, Infinity);
  if (ra !== rb) return ra < rb ? -1 : 1;
  const pa = finiteOr(a.priorityScore, -Infinity);
  const pb = finiteOr(b.priorityScore, -Infinity);
  if (pa !== pb) return pa > pb ? -1 : 1;
  return 0;
}

/** A story pulled with its backlog item's decided rank (Story.backlogRank). */
export const isRankedStory = (s: Pick<Story, "backlogRank">): s is { backlogRank: number } =>
  typeof s.backlogRank === "number" && Number.isFinite(s.backlogRank);

/** A story pulled with its item's WSJF score (Story.priorityScore). */
const isScoredStory = (s: Pick<Story, "priorityScore">): boolean =>
  typeof s.priorityScore === "number" && Number.isFinite(s.priorityScore);

/** Something says which of these stories matters more: a decided order, or a WSJF score. */
export const hasBacklogOrder = (
  stories: readonly Pick<Story, "backlogRank" | "priorityScore">[]
): boolean => stories.some((s) => isRankedStory(s) || isScoredStory(s));

/**
 * How the backlog is ordered, for a heading or a toast: the decided order
 * when any story carries one (compareBacklogOrder puts ranked stories
 * first), else the WSJF score, else as they were added. Stories nobody has
 * put in order used to read "highest priority first".
 */
export function backlogOrderText(
  stories: readonly Pick<Story, "backlogRank" | "priorityScore">[]
): string {
  const scored = stories.filter(isScoredStory).length;
  if (stories.some(isRankedStory)) {
    return `in the backlog's decided order${scored > 0 ? ", then by priority" : ""}`;
  }
  if (scored === 0) return "in the order they were added";
  return scored < stories.length
    ? "highest priority first, those without a WSJF score last"
    : "highest priority first";
}

/**
 * Backlog stories in the backlog order (compareBacklogOrder); ties keep their
 * stored order. A story already in a sprint isn't in the backlog, whatever
 * its status says: an agent can set only the sprint.
 */
export function backlogByPriority(stories: readonly Story[]): Story[] {
  return stories
    .filter((s) => !s.sprintId && s.status === "backlog")
    .slice()
    .sort(compareBacklogOrder);
}

export interface CapacitySelection {
  selected: Story[];
  totalPoints: number;
  /** Capacity left after the selection. */
  remaining: number;
}

/**
 * Greedy by priority: take each backlog story in priority order while it
 * fits in what's left of `capacityPoints`. Unestimated stories are skipped —
 * they can't be weighed against a capacity.
 */
export function selectStoriesForCapacity(
  stories: readonly Story[],
  capacityPoints: number
): CapacitySelection {
  const selected: Story[] = [];
  const limit = Number.isFinite(capacityPoints) ? Math.max(0, capacityPoints) : 0;
  let totalPoints = 0;
  for (const story of backlogByPriority(stories)) {
    const pts = storyPoints(story);
    if (!hasStoryPoints(story) || limit === 0) continue;
    const next = addPoints(totalPoints, pts);
    if (next > limit) continue;
    selected.push(story);
    totalPoints = next;
  }
  return {
    selected,
    totalPoints,
    remaining: addPoints(limit, -totalPoints),
  };
}
