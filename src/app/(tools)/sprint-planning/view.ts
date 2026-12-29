/**
 * Sprint Planning's reading of the workspace: which stories are in the
 * sprint, which were left over by a closed sprint, which backlog items could
 * be imported, the priority score used to order the backlog, the capacity
 * forecast, what the last retro and the impediments log leave to plan in,
 * and the warnings shown before committing. Pure.
 */

import type {
  BacklogItem,
  CapacityPlan,
  Impediment,
  PrioritizationItem,
  Sprint,
  Story,
} from "@/lib/stores/workspace-types";
import { IMPEDIMENT_SEVERITY_LABEL, daysOverdue, impedimentAgeDays } from "@/lib/impediments/model";
import type { RetroAction } from "@/lib/retro/actions";
import type { Improvements, StoryPlace } from "@/lib/retro/improvement";
import {
  BACKLOG_SOURCE_TOOL,
  backlogByPriority,
  backlogItemRank,
  compareBacklogOrder,
  selectStoriesForCapacity,
  storyPoints,
  totalStoryPoints,
  withLiveBacklogRank,
  type CapacitySelection,
} from "@/lib/sprints/plan";
import { carryOver } from "@/lib/sprints/progress";
import { evaluateItemIn } from "@/lib/prioritization/methods";
import { decidedOrder, isWont } from "@/lib/prioritization/rank";
import { sprintsNewestFirst } from "@/lib/sprints/series";
import type { StoryRoom } from "@/lib/sprints/interrupts";
import { byLengthText, rangeText, type NextSprint } from "@/lib/sprints/next-sprint";
import {
  countedPlan,
  findCapacityPlan,
  forecastHint,
  normalSprintText,
  planCapacity,
  pointsForecast,
  type ForecastContext,
  type NormalSprint,
} from "@/lib/sprints/capacity";
import { hasExampleItems, isExampleId } from "@/components/tool-frame/example-data";
import { isExampleOnly } from "@/app/(tools)/capacity-planner/model";
import { orderPlaces } from "@/app/(tools)/prioritizer/order";
import { listAnd } from "@/lib/charts/chart-text";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { storyNotes } from "@/lib/stories/fields";
import { parseNumber, type Validation } from "@/lib/utils/form";
import { pastedLines } from "@/lib/utils/paste-lines";

/** Trimmed, case-insensitive, single-spaced: how two names count as the same story. */
export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** A number for display: whole numbers as is, others to one decimal. */
export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "1 story", "3 stories" */
export const storiesCount = (n: number) => plural(n, "story", "stories");

/** "1 point", "2.5 points" */
export const pointsCount = (n: number) => `${fmt(n)} ${n === 1 ? "point" : "points"}`;

/**
 * One priority number from the shared backlog's inputs: WSJF (business
 * value + time criticality + risk reduction, over job size), from the
 * method registry, so it is the number the Prioritizer, the WSJF tool and
 * the agent show for the item. Null when the item isn't WSJF-scored. A
 * story keeps the score it was imported with (to 2 decimal places, as the
 * board shows it). With the workspace's method `rows`, a WSJF row linked
 * before Phase 7 scores the item where its old defaults hide the parts
 * (methods withLegacyLinks), as the Prioritizer and the WSJF tool read it.
 */
export function priorityScore(
  item: BacklogItem,
  rows: readonly PrioritizationItem[] = []
): number | null {
  return evaluateItemIn(item, rows, "wsjf").score;
}

/** Stories planned into `sprintId`, done last so the open work reads first. */
export function sprintStories(stories: readonly Story[], sprintId: string): Story[] {
  const inSprint = stories.filter((s) => s.sprintId === sprintId);
  const rank = (s: Story) => (s.status === "done" ? 1 : 0);
  return inSprint.slice().sort((a, b) => rank(a) - rank(b));
}

/**
 * Stories not in any sprint, in the shared backlog order: the decided rank
 * their backlog item holds now (`withLiveBacklogRank`, so a later Decide
 * order reorders stories pulled earlier), then priority score, highest
 * first (unscored last).
 */
export function backlogStories(
  stories: readonly Story[],
  backlogItems?: readonly BacklogItem[]
): Story[] {
  return withLiveBacklogRank(
    stories.filter((s) => !s.sprintId && s.status === "backlog"),
    backlogItems
  ).sort(compareBacklogOrder);
}

/**
 * The place each backlog story shows, by its id: its item's place in the
 * decided order as the Prioritizer counts it (`orderPlaces`), not the stored
 * rank the list is sorted by. A story whose item was deleted shows none, as
 * its number may be another row's now. With no backlog items to read, each
 * shows the rank it holds.
 */
export function backlogPlaces(
  stories: readonly Story[],
  backlogItems: readonly BacklogItem[]
): ReadonlyMap<string, number> {
  const places = orderPlaces(backlogItems);
  const out = new Map<string, number>();
  for (const s of stories) {
    const itemId = s.sourceRef?.tool === BACKLOG_SOURCE_TOOL ? s.sourceRef.id : undefined;
    const place = backlogItems.length === 0 ? s.backlogRank : itemId && places.get(itemId);
    if (typeof place === "number" && Number.isFinite(place)) out.set(s.id, place);
  }
  return out;
}

/* ── Left over from a closed sprint ──────────────────────────────────── */

/** A sprint that is over: its unfinished stories wait to be carried over. */
export function isClosed(sprint: Pick<Sprint, "status">): boolean {
  return sprint.status === "completed" || sprint.status === "cancelled";
}

export interface LeftoverGroup {
  /** The closed sprint they are from. None: they are in no sprint at all (`strayStories`). */
  sprint?: Sprint;
  /** The stories that aren't done, in stored order. */
  stories: Story[];
  points: number;
}

/**
 * Unfinished stories that no sprint and no backlog list shows: planned or
 * started but in no sprint, or in a sprint that is no longer stored.
 * Removing a sprint used to leave its stories like this (and an agent's
 * delete kept the dead sprint's id on them), so people still have some.
 * Shown to be settled here, never rewritten on their own: a story an agent
 * tracks without sprints looks the same, and the backlog clears its start.
 */
export function strayStories(sprints: readonly Sprint[], stories: readonly Story[]): Story[] {
  const known = new Set(sprints.map((s) => s.id));
  return stories.filter(
    (s) => s.status !== "done" && (s.sprintId ? !known.has(s.sprintId) : s.status !== "backlog")
  );
}

/**
 * What closed sprints left unfinished. Closing a sprint leaves its open
 * stories pointing at it, so they showed in neither the sprint being
 * planned nor the backlog; here each closed sprint with open stories gets
 * a group, newest first, until they are carried over or sent back. The
 * sprint being planned is never its own leftover. Stories in no sprint at
 * all come last, in a group of their own.
 */
export function leftoverGroups(
  sprints: readonly Sprint[],
  stories: readonly Story[],
  planningId?: string
): LeftoverGroup[] {
  const strays = strayStories(sprints, stories);
  return [
    ...sprintsNewestFirst(sprints)
      .filter((s) => isClosed(s) && s.id !== planningId)
      .map((sprint) => ({ sprint, ...carryOver(sprint, stories) })),
    { stories: strays, points: totalStoryPoints(strays) },
  ].filter((g) => g.stories.length > 0);
}

/** The group's heading: "Left over from Sprint 4", or "In no sprint". */
export function leftoverTitle(group: Pick<LeftoverGroup, "sprint">): string {
  return group.sprint ? `Left over from ${group.sprint.name}` : "In no sprint";
}

/** Why its stories are left over: "Not done when Sprint 4 closed, so they are". */
export function leftoverReason(group: Pick<LeftoverGroup, "sprint" | "stories">): string {
  const one = group.stories.length === 1;
  const soItIs = one ? "so it is" : "so they are";
  if (group.sprint) return `Not done when ${group.sprint.name} closed, ${soItIs}`;
  return one
    ? `Planned or started, but its sprint was removed or it never had one, ${soItIs}`
    : `Planned or started, but their sprint was removed or they never had one, ${soItIs}`;
}

/** "Carry over 2 stories (8 points)" */
export function carryOverLabel(group: Pick<LeftoverGroup, "stories" | "points">): string {
  return `Carry over ${storiesCount(group.stories.length)} (${pointsCount(group.points)})`;
}

/* ── From the last retro ─────────────────────────────────────────────── */

export {
  improvementsFor,
  type Improvements,
  type PlannedAction,
  type PlannedImpediment,
  type StoryPlace,
} from "@/lib/retro/improvement";

/** Whether the panel has anything to list: an open action, an open impediment. */
export function hasImprovements(i: Improvements): boolean {
  return i.actions.length > 0 || i.impediments.length > 0 || i.earlierOpen > 0;
}

/**
 * The panel's heading: "From the last retro" and "2 open actions, 1 open
 * impediment". A team that has never agreed a retro action has no last
 * retro to name, so its open impediments are headed by where they do come
 * from.
 */
export function improvementsHeading(
  i: Pick<Improvements, "actions" | "impediments" | "retroLabel">
): { lead: string; counts: string } {
  const blockers = plural(i.impediments.length, "open impediment");
  return i.retroLabel === undefined
    ? { lead: "From the impediments log", counts: blockers }
    : {
        lead: "From the last retro",
        counts: `${plural(i.actions.length, "open action")}, ${blockers}`,
      };
}

/**
 * What "Add to this sprint" does for a row, from where its story is: make a
 * new story ("new"), move the one waiting in the backlog in ("move"), or
 * nothing (null: it is planned already). A story that is done no longer
 * stands for the row, so a new one can be made, unless it was done in this
 * very sprint.
 */
export function addMode(place: StoryPlace): "new" | "move" | null {
  if (place.where === "none") return "new";
  if (place.story.status === "done") return place.where === "sprint" ? null : "new";
  return place.where === "backlog" ? "move" : null;
}

/** Where a row's story is, in words; null when it has none. */
export function placeText(place: StoryPlace): string | null {
  if (place.where === "none") return null;
  const done = place.story.status === "done";
  if (place.where === "sprint") return done ? "Done in this sprint" : "In this sprint";
  if (place.where === "backlog") return done ? "Its story is done" : "Its story is in the backlog";
  const name = place.sprintName ?? "another sprint";
  return done ? `Its story was done in ${name}` : `In ${name}`;
}

/** "30 Oct": a due date, short. The raw text when it isn't a date. */
function shortDay(day: string): string {
  const d = new Date(`${day.slice(0, 10)}T12:00:00`);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : day;
}

/** "Sam · due 30 Oct", or "No owner": who has a retro action, and by when. */
export function actionMeta(action: Pick<RetroAction, "assignee" | "dueDate">): string {
  const owner = action.assignee.trim() || "No owner";
  return action.dueDate ? `${owner} · due ${shortDay(action.dueDate)}` : owner;
}

/** "High · open 6 days · Bo": how bad an impediment is, how old, and who has it. */
export function impedimentMeta(impediment: Impediment, today: string): string {
  const age = impedimentAgeDays(impediment, today);
  const parts = [
    IMPEDIMENT_SEVERITY_LABEL[impediment.severity] ?? impediment.severity,
    age === null ? "" : age === 0 ? "raised today" : `open ${plural(age, "day")}`,
    impediment.owner?.trim() ?? "",
  ];
  return parts.filter(Boolean).join(" · ");
}

/** Whether an impediment is past the day it should be gone by. */
export const impedimentOverdue = (impediment: Impediment, today: string) =>
  daysOverdue(impediment, today) > 0;

/* ── Fill to capacity ────────────────────────────────────────────────── */

export interface FillPlan extends CapacitySelection {
  /** Sized stories that didn't fit in what was left when their turn came. */
  tooBig: Story[];
  /** Stories with no points: they can't be weighed against a capacity. */
  unestimated: Story[];
}

/**
 * "Fill to capacity" over the backlog: the shared greedy pick
 * (`selectStoriesForCapacity`), plus the stories it passed over and why, so
 * the toast can name them instead of leaving the user to guess.
 */
export function planFill(backlog: readonly Story[], room: number): FillPlan {
  const selection = selectStoriesForCapacity(backlog, room);
  const picked = new Set(selection.selected.map((s) => s.id));
  const rest = backlogByPriority(backlog).filter((s) => !picked.has(s.id));
  return {
    ...selection,
    tooBig: rest.filter((s) => storyPoints(s) > 0),
    unestimated: rest.filter((s) => storyPoints(s) <= 0),
  };
}

const shortTitle = (t: string, max = 40) => {
  const s = t.trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

/** Up to three titles, then "and N more". */
function named(stories: readonly Story[], withPoints: boolean): string {
  const shown = stories.slice(0, 3).map((s) => {
    const title = `“${shortTitle(s.title)}”`;
    return withPoints ? `${title} (${fmt(storyPoints(s))})` : title;
  });
  const more = stories.length - shown.length;
  return listAnd(more > 0 ? [...shown, `${more} more`] : shown);
}

/** "Too big for the points left: “Apple Pay” (13). Not estimated: “Fraud checks”." */
export function skippedText(fill: Pick<FillPlan, "tooBig" | "unestimated">): string | undefined {
  const parts: string[] = [];
  if (fill.tooBig.length > 0) {
    parts.push(`Too big for the points left: ${named(fill.tooBig, true)}.`);
  }
  if (fill.unestimated.length > 0) {
    parts.push(`Not estimated: ${named(fill.unestimated, false)}.`);
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

/**
 * "Not refined yet: “Story b” and “Story c”." Fill to capacity takes the
 * backlog in its order, refined or not; for a team that checks readiness,
 * the toast names the stories it added that aren't ready, so the plan isn't
 * kept without knowing. Nothing when they all are, or the team doesn't check.
 */
export function notRefinedText(
  selected: readonly Story[],
  checkReadiness: boolean
): string | undefined {
  if (!checkReadiness) return undefined;
  const notReady = selected.filter((s) => !isReady(s));
  return notReady.length > 0 ? `Not refined yet: ${named(notReady, false)}.` : undefined;
}

/* ── Capacity forecast ───────────────────────────────────────────────── */

export interface CapacityRead {
  /** The plan the sprint uses: its own, else the general fallback. */
  plan?: CapacityPlan;
  /** True when it is the sprint's own plan (not the general fallback). */
  perSprint: boolean;
  /** Effective hours, or null when there is no plan with people in it. */
  hours: number | null;
  people: number;
  /** This sprint's capacity as a share of a normal sprint. */
  ratio: number | null;
  /** What `ratio` is a share of (lib/sprints/capacity); null without a ratio. */
  normal: NormalSprint | null;
  /** This sprint's person-days, which `ratio` compares with `normal`'s; null without a ratio. */
  personDays: number | null;
  /** Velocity scaled by that share; null without both. */
  points: number | null;
  /** What the forecast makes of the plan's length and availability, when that can be misread. */
  hint: string | null;
  /** The plan still holds example members (Capacity Planner's "Load an example"). */
  example: boolean;
}

/**
 * The capacity side of the plan: the sprint's capacity plan (or the general
 * one every team had before plans were per sprint) and the points it
 * suggests, recent velocity scaled by how much of a normal sprint the team
 * has (`pointsForecast` in lib/sprints/capacity, as the Capacity Planner
 * reads it, so both tools say the same). A normal sprint is what the sprints
 * behind the velocity had, when each has a capacity plan, else the same
 * people over the team's usual sprint, so days off, a holiday, a short
 * sprint or someone away lower the suggestion. The counting is the planner's too: a
 * blank row is nobody, and a plan holding only the example team ("Load an
 * example") doesn't plan a real sprint: a sprint's own is passed over for
 * the general plan, and an example-only general plan counts as none.
 */
export function readCapacity(
  plans: readonly CapacityPlan[] | undefined,
  sprintId: string,
  velocity: number | null,
  context: ForecastContext = {}
): CapacityRead {
  const usable = isExampleId(sprintId) ? plans : plans?.filter((p) => !isExampleOnly(p));
  const found = findCapacityPlan(usable, sprintId);
  const plan = found?.plan;
  const counted = plan ? countedPlan(plan) : undefined;
  const people = counted?.members.length ?? 0;
  // Which plan was read is known here: an example-only one was passed over.
  const measured = { plans, ...context, general: found?.perSprint === false };
  const forecast = pointsForecast(counted, velocity, measured);
  return {
    plan,
    perSprint: found?.perSprint ?? false,
    hours: counted && people > 0 ? planCapacity(counted).totalHours : null,
    people,
    ratio: forecast.ratio,
    normal: forecast.normal,
    personDays: forecast.personDays,
    points: forecast.points,
    hint: forecastHint(counted, velocity, measured),
    example: hasExampleItems(plan?.members),
  };
}

/** The points to suggest: the capacity forecast, else plain velocity, else none. */
export function suggestedPoints(read: CapacityRead, velocity: number | null): number | null {
  return read.points ?? velocity;
}

/**
 * How far off the velocity a sprint may land, for the tile that shows it:
 * the 80% range from 4 finished sprints on, the lowest and highest before
 * that, and a caution on one or two. The average alone reads as a promise,
 * and a steady team finishes less than it in half its sprints.
 */
export function velocityRangeText(
  expected: NextSprint | null,
  recent: readonly number[]
): string | null {
  if (!expected || recent.length === 0) return null;
  const range = rangeText(expected);
  if (range) return `A sprint this long lands ${range}.`;
  if (recent.length < MIN_SAMPLE.average) {
    return `${recent.length === 1 ? "One sprint isn't" : "Two sprints aren't"} a pattern yet: plan with care.`;
  }
  const low = Math.min(...recent);
  const high = Math.max(...recent);
  return low === high ? null : `They finished between ${fmt(low)} and ${fmt(high)}.`;
}

/**
 * The low and the high that `velocityRangeText` says, for the ruler over it; null where the
 * words give no range.
 */
export function velocityRange(
  expected: NextSprint | null,
  recent: readonly number[]
): readonly [number, number] | null {
  if (!expected || recent.length === 0) return null;
  if (expected.low80 !== null && expected.high80 !== null && rangeText(expected)) {
    return [expected.low80, expected.high80];
  }
  if (recent.length < MIN_SAMPLE.average) return null;
  const low = Math.min(...recent);
  const high = Math.max(...recent);
  return low === high ? null : [low, high];
}

const pct = (ratio: number) => `${Math.round(ratio * 100)}%`;

/**
 * The capacity verdict in one sentence, always comparing points with
 * points: "Capacity is 90% of a normal sprint, so plan about 27 points."
 * Says plainly when there is no capacity plan or no velocity to go on.
 */
export function forecastText(
  read: CapacityRead,
  velocity: number | null,
  expected?: NextSprint | null
): string {
  if (read.ratio === null) {
    const why = !read.plan
      ? "There's no capacity plan for this sprint"
      : read.people === 0
        ? "The capacity plan has nobody in it yet"
        : "The capacity plan's settings leave no working hours";
    const byLength = expected && byLengthText(expected, "this one's");
    if (byLength) {
      return `${why}, so the suggestion is the velocity at this sprint's length: about ${pointsCount(expected.points)} (${byLength}).`;
    }
    return velocity === null
      ? `${why}, and no finished sprint has points yet. Type a capacity target.`
      : `${why}, so the suggestion is plain velocity: about ${pointsCount(velocity)}.`;
  }
  if (read.ratio === 0) {
    return "Nobody is available this sprint (0% of a normal sprint), so there is no room to plan.";
  }
  if (velocity === null) {
    return `Capacity is ${pct(read.ratio)} of a normal sprint, but no finished sprint has points yet, so there's no velocity to scale. Type a capacity target.`;
  }
  return `Capacity is ${pct(read.ratio)} of ${normalSprintText(read.normal)}${
    read.normal?.from === "past"
      ? ` (${fmt(read.personDays ?? 0)} of ${fmt(read.normal.personDays)} person-days${
          read.normal.lastDay ? ", counting the last day" : ""
        })`
      : ""
  }, so plan about ${pointsCount(
    read.points ?? 0
  )} (velocity ${fmt(velocity)} × ${pct(read.ratio)}).`;
}

/* ── Typed points ────────────────────────────────────────────────────── */

/**
 * Why a typed "Capacity target" can't be used, or undefined. Blank is fine (the
 * suggestion is used); anything else must be a number, 0 or more, and says
 * so instead of quietly dropping the comparison. `badInput` is the field's
 * own verdict: a number field reports "3e" or "-" as blank.
 */
export function targetError(raw: string, badInput = false): string | undefined {
  const fix = "Leave it blank to use the suggestion.";
  if (badInput) return `Points are a number. ${fix}`;
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? undefined : `Points are 0 or more. ${fix}`;
}

/**
 * A story's points as typed in its row: blank clears them (not sized yet),
 * a number 0 or more is kept, and anything else is an error that names what
 * still counts, never a silent revert or a silent clear.
 */
export function checkStoryPoints(
  raw: string,
  saved: number,
  badInput = false
): { ok: true; points: number | undefined } | { ok: false; error: string } {
  const still = saved > 0 ? `Still counting ${pointsCount(saved)}.` : "Still not sized.";
  if (badInput) return { ok: false, error: `Points are a number. ${still}` };
  const t = raw.trim();
  if (t === "") return { ok: true, points: undefined };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: `Points are 0 or more. ${still}` };
  return { ok: true, points: n };
}

/* ── Readiness ───────────────────────────────────────────────────────── */

/** Ready by the team's Definition of Ready (as last checked in Refinement). */
export const isReady = (story: Pick<Story, "readiness">) => story.readiness?.ready === true;

/** Whether the team checks readiness at all: any story has been through Refinement. */
export const usesReadiness = (stories: readonly Story[]) => stories.some((s) => s.readiness);

/* ── The add-story form ──────────────────────────────────────────────── */

export interface StoryDraft {
  title: string;
  /** As typed: blank means "not sized yet". */
  points: string;
  /** The number field holds text it can't read ("5-"), which it gives as blank. */
  pointsBad?: boolean;
}

export type StoryField = "title" | "points";
export interface StoryValues {
  title: string;
  points?: number;
}

export const EMPTY_STORY_DRAFT: StoryDraft = { title: "", points: "" };

/** A title is required; points are optional, but a typed value must be a number, 0 or more. */
export function validateStory(d: StoryDraft): Validation<StoryValues, StoryField> {
  const errors: Partial<Record<StoryField, string>> = {};
  const title = d.title.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!title) errors.title = "Enter the story's title.";
  const points = parseNumber(d.points);
  if (d.pointsBad || (points !== undefined && (!Number.isFinite(points) || points < 0))) {
    errors.points = "Points are a number, 0 or more. Leave it blank if it isn't sized yet.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: points === undefined ? { title } : { title, points } };
}

/* ── Paste stories ───────────────────────────────────────────────────── */

/** Most stories one paste adds here. The other tools' add boxes keep 30. */
export const PASTE_STORIES_CAP = 200;

/** A story title's limit, as in the add form. */
const STORY_TITLE_CAP = 200;

export interface PastedStories {
  /** The titles to add, one per pasted line, in the pasted order. */
  titles: string[];
  /** Non-empty lines left out because of the cap. */
  dropped: number;
  /** Titles cut to the 200-character limit. */
  cut: number;
}

/**
 * A pasted list as story titles: one per non-empty line, list markers
 * ("- ", "1. ") removed, at most `cap` lines, each title cut to 200
 * characters like a typed one.
 */
export function pastedStories(text: string, cap: number = PASTE_STORIES_CAP): PastedStories {
  const { lines, dropped } = pastedLines(text, cap);
  const whole = lines.map((line) => line.replace(/\s+/g, " "));
  return {
    titles: whole.map((title) => title.slice(0, STORY_TITLE_CAP).trimEnd()),
    dropped,
    cut: whole.filter((title) => title.length > STORY_TITLE_CAP).length,
  };
}

export interface PasteDraft {
  text: string;
  /** Plan them into the sprint, instead of leaving them in the backlog. */
  intoSprint: boolean;
}

export type PasteField = "text";
export interface PasteValues extends PastedStories {
  intoSprint: boolean;
}

/** A paste needs at least one title. */
export function validatePaste(d: PasteDraft): Validation<PasteValues, PasteField> {
  const pasted = pastedStories(d.text);
  if (pasted.titles.length === 0) {
    return { ok: false, errors: { text: "Paste or type at least one story title, one per line." } };
  }
  return { ok: true, values: { ...pasted, intoSprint: d.intoSprint } };
}

/**
 * What a paste will do, said under the box while the list is typed: how
 * many stories, and what the caps leave out. "" for an empty box.
 */
export function pasteSummary(pasted: PastedStories): string {
  if (pasted.titles.length === 0) return "";
  const parts = [`${storiesCount(pasted.titles.length)} to add.`];
  if (pasted.dropped > 0) {
    parts.push(
      `${pasted.dropped} more ${pasted.dropped === 1 ? "line is" : "lines are"} over the limit of ${PASTE_STORIES_CAP} and will be left out.`
    );
  }
  if (pasted.cut > 0) {
    parts.push(
      `${pasted.cut} ${pasted.cut === 1 ? "title is" : "titles are"} longer than ${STORY_TITLE_CAP} characters and will be cut.`
    );
  }
  return parts.join(" ");
}

/** Where a story pulled from the backlog came from. */
export { BACKLOG_SOURCE_TOOL };

/**
 * Backlog items to import: with no story yet (none pulled from them, none of
 * the same name) and not a Won't, in the backlog's decided order: ranked
 * items by rank, then the ones not ordered yet in stored order.
 */
export function importCandidates(
  backlogItems: readonly BacklogItem[],
  stories: readonly Story[],
  rows: readonly PrioritizationItem[] = []
): BacklogItem[] {
  return notImported(backlogItems, stories).filter((b) => !isLeftOut(b, rows));
}

/** The Won'ts an import leaves behind, to say so. */
export function importWonts(
  backlogItems: readonly BacklogItem[],
  stories: readonly Story[],
  rows: readonly PrioritizationItem[] = []
): BacklogItem[] {
  return notImported(backlogItems, stories).filter((b) => isLeftOut(b, rows));
}

/**
 * The Won'ts an import does bring in, as they have a place in the saved
 * order: placed on purpose, marked Won't after the order was saved, or in an
 * order from before Won'ts were left out. Named, so the team decides.
 */
export function placedWonts(
  candidates: readonly BacklogItem[],
  rows: readonly PrioritizationItem[] = []
): BacklogItem[] {
  return candidates.filter((b) => isWont(b, rows));
}

/**
 * MoSCoW's "Won't have (this time)", unless it has a place in the decided
 * order: then it's wanted after all, as far as this can tell (placedWonts).
 */
const isLeftOut = (item: BacklogItem, rows: readonly PrioritizationItem[]) =>
  backlogItemRank(item) === undefined && isWont(item, rows);

/** The items with no story yet, in the decided order. */
function notImported(
  backlogItems: readonly BacklogItem[],
  stories: readonly Story[]
): BacklogItem[] {
  const taken = new Set(stories.map((s) => nameKey(s.title)));
  const pulled = new Set(
    stories.filter((s) => s.sourceRef?.tool === BACKLOG_SOURCE_TOOL).map((s) => s.sourceRef?.id)
  );
  return decidedOrder(backlogItems).filter(
    (b) => b.name.trim() && !taken.has(nameKey(b.name)) && !pulled.has(b.id)
  );
}

/**
 * A story from a backlog item: its name, its description as the story's
 * notes, the shared priority score (left off when the item isn't
 * WSJF-scored), the decided rank it was pulled in with (read live while the
 * item exists: `withLiveBacklogRank`) and a link back to the item. `rows` as
 * priorityScore.
 */
export function storyFromBacklogItem(
  item: BacklogItem,
  id: string,
  rows: readonly PrioritizationItem[] = []
): Story {
  const score = priorityScore(item, rows);
  const story: Story = {
    id,
    title: item.name.trim().slice(0, 200),
    status: "backlog",
    sourceRef: { tool: BACKLOG_SOURCE_TOOL, id: item.id },
  };
  const notes = storyNotes(item.description);
  if (notes) story.notes = notes;
  if (score !== null) story.priorityScore = Math.round(score * 100) / 100;
  const rank = backlogItemRank(item);
  if (rank !== undefined) story.backlogRank = rank;
  return story;
}

/* ── Warnings ────────────────────────────────────────────────────────── */

export interface PlanWarning {
  id:
    | "no-goal"
    | "over-capacity"
    | "buffer-spent"
    | "unestimated"
    | "empty"
    | "another-active"
    | "not-ready";
  text: string;
}

export interface PlanCheckInput {
  sprint: Sprint;
  stories: readonly Story[];
  /** The capacity target: typed, or the suggestion (the commitment is the stories' points). */
  targetPoints: number | null;
  /** What fits beside the interrupt buffer; null or absent without one. */
  room?: StoryRoom | null;
  otherActive: readonly Sprint[];
  /** Flag open stories that aren't ready (only for teams that check readiness). */
  checkReadiness?: boolean;
}

/** What to look at before starting the sprint, in the order shown. */
export function planWarnings(input: PlanCheckInput): PlanWarning[] {
  const { sprint, stories, targetPoints, room, otherActive, checkReadiness = false } = input;
  const out: PlanWarning[] = [];
  const total = totalStoryPoints(stories);
  const unestimated = stories.filter((s) => storyPoints(s) <= 0).length;
  if (stories.length === 0) {
    out.push({ id: "empty", text: "No stories are planned into this sprint yet." });
  }
  if (!sprint.goal?.trim()) {
    out.push({
      id: "no-goal",
      text: "The sprint has no goal yet. Teams commit to a goal, not a list.",
    });
  }
  if (targetPoints !== null && targetPoints > 0 && total > targetPoints * 1.1) {
    out.push({
      id: "over-capacity",
      text: `${total} points planned against a capacity of ${targetPoints}: more than 10% over.`,
    });
  }
  if (unestimated > 0) {
    out.push({
      id: "unestimated",
      text: `${unestimated} ${unestimated === 1 ? "story has" : "stories have"} no points, so the commitment can't be weighed.`,
    });
  }
  // The buffer's own check: over the room it leaves, though not over the target.
  if (room && targetPoints !== null && total > room.room * 1.1 && total <= targetPoints * 1.1) {
    const left = Math.max(0, Math.min(room.kept, targetPoints + room.logged - total));
    out.push({
      id: "buffer-spent",
      text: `${total} points planned leaves ${
        left === 0 ? "none" : `only ${fmt(left)}`
      } of the ${pointsCount(room.kept)} kept for interrupts: about ${fmt(room.room)} fit beside them.`,
    });
  }
  if (checkReadiness) {
    const notReady = stories.filter((s) => s.status !== "done" && !isReady(s)).length;
    if (notReady > 0) {
      out.push({
        id: "not-ready",
        text: `${notReady} ${notReady === 1 ? "story isn't" : "stories aren't"} refined yet: check ${notReady === 1 ? "it" : "them"} against the Definition of Ready before committing.`,
      });
    }
  }
  if (otherActive.length > 0) {
    out.push({
      id: "another-active",
      text: `${otherActive.map((s) => s.name).join(", ")} ${otherActive.length === 1 ? "is" : "are"} still active; starting this one leaves ${otherActive.length === 1 ? "it" : "them"} open.`,
    });
  }
  return out;
}

/** "9 stories · 34 points" */
export function planLine(stories: readonly Story[]): string {
  const n = stories.length;
  return `${n} ${n === 1 ? "story" : "stories"} · ${totalStoryPoints(stories)} points`;
}
