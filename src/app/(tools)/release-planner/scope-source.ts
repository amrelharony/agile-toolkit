/**
 * What the release still has to deliver, from one of three places:
 *
 *   "backlog"  the open stories (not done) outside closed sprints: the
 *              backlog plus whatever the running and planned sprints still
 *              hold. A story left behind in a completed or cancelled sprint
 *              is history, not release scope; the running sprint's own
 *              stories are left out too when the forecast starts after it.
 *   "slice"    one release slice of the Story Mapper's map (its example
 *              while none is saved), adding up its cards' numeric
 *              estimates. The Story Mapper's "Plan release" opens this
 *              page on it with ?slice=<id>.
 *   "typed"    a number the user types: the fallback.
 *
 * Each source also counts its items without a numeric estimate. Their
 * points are missing from the total, so the forecast is optimistic by
 * however big they turn out to be, and the page says so.
 */

import {
  STORY_MAP_ID,
  type Sprint,
  type Story,
  type StoryMap,
  type StoryMapCard,
} from "@/lib/stores/workspace-types";
import { plural } from "@/lib/charts/chart-text";
import { formatPoints } from "@/lib/utils/formatters";
import { findLink } from "@/lib/handoffs/links";
import { estimatePoints, sliceCards, sliceTotals } from "@/lib/story-map/points";
import { isExampleId } from "@/lib/utils/example-id";
import { buildExampleSlices, buildExampleSteps } from "@/app/(tools)/story-mapper/example";

export type ScopeSource = "backlog" | "slice" | "typed";

export const SCOPE_SOURCE_LABEL: Record<ScopeSource, string> = {
  backlog: "Backlog",
  slice: "Story-map slice",
  typed: "Type it",
};

/** The query parameter the Story Mapper links with. */
export const SLICE_PARAM = "slice";

/** `?slice=<id>` from a query string, or null. */
export function readSliceParam(search: string): string | null {
  const v = new URLSearchParams(search).get(SLICE_PARAM);
  return v && v.length <= 128 ? v : null;
}

import { addPoints } from "@/lib/sprints/plan";

/* ── Backlog ─────────────────────────────────────────────────────────── */

export interface BacklogScope {
  /** Points of the open stories that have them. */
  points: number;
  /** Open stories counted. */
  stories: number;
  /** Of those, how many have no points. */
  unestimated: number;
  /** Of those, how many sit in a sprint that is still running or planned. */
  inOpenSprints: number;
  /** Open stories of the running sprint the forecast starts after: left out (see `backlogScope`). */
  skipped: number;
}

const isEstimated = (s: Pick<Story, "points">) =>
  typeof s.points === "number" && Number.isFinite(s.points) && s.points >= 0;

/**
 * The open stories outside closed sprints. Example stories are left out:
 * a fake story mustn't move a real release date.
 *
 * `skipSprintId` is the running sprint when the forecast starts after it
 * ends. Its open stories are that sprint's own work: counting them while
 * the forecast's first sprint comes after it made every mid-sprint
 * forecast late by the sprint's remaining work.
 */
export function backlogScope(
  stories: readonly Story[],
  sprints: readonly Sprint[],
  skipSprintId?: string
): BacklogScope {
  const status = new Map(sprints.map((s) => [s.id, s.status]));
  let points = 0;
  let count = 0;
  let unestimated = 0;
  let inOpenSprints = 0;
  let skipped = 0;
  for (const story of stories) {
    if (story.status === "done" || isExampleId(story.id)) continue;
    const sprintStatus = story.sprintId ? status.get(story.sprintId) : undefined;
    if (sprintStatus === "completed" || sprintStatus === "cancelled") continue;
    if (skipSprintId && story.sprintId === skipSprintId) {
      skipped++;
      continue;
    }
    count++;
    if (sprintStatus === "active" || sprintStatus === "planned") inOpenSprints++;
    if (isEstimated(story)) points = addPoints(points, story.points as number);
    else unestimated++;
  }
  return { points, stories: count, unestimated, inOpenSprints, skipped };
}

/* ── Story-map slices ────────────────────────────────────────────────── */

export interface SliceScope {
  id: string;
  name: string;
  points: number;
  cards: number;
  unestimated: number;
  /**
   * What `sliceLeft` took out: cards whose backlog story is done, or is in
   * the sprint the forecast starts after. Absent when nothing was.
   */
  done?: { points: number; cards: number };
  skipped?: number;
  /**
   * The cards counted at their backlog story's points and not at their own
   * estimate, and what that adds to the map's total. Absent when none is.
   */
  resized?: { cards: number; points: number };
}

/**
 * The map the Story Mapper shows: the saved one, else its built-in example
 * (story-mapper/example), which it shows until an edit saves a map. Its
 * "Plan this release" works on the example's slices too, so this page
 * finds them here; their `example-` ids mark them "(example)". Read only:
 * the example is never written to the workspace from here.
 */
export function shownStoryMap(saved: StoryMap | undefined): StoryMap {
  if (saved) return saved;
  const steps = buildExampleSteps();
  return { id: STORY_MAP_ID, steps, slices: buildExampleSlices(steps) };
}

/** Every slice of the map with its point total, in map order. */
export function storyMapSlices(map: StoryMap | undefined): SliceScope[] {
  if (!map) return [];
  return (map.slices ?? []).map((slice) => {
    // The Story Mapper's own totals (lib/story-map/points), so "Plan this
    // release" opens on the number the slice header shows. A custom
    // estimate ("XL", "?") has no points to add, so it counts as unestimated.
    const t = sliceTotals(slice, map.steps ?? []);
    return {
      id: slice.id,
      name: slice.name.trim() || "Untitled slice",
      points: t.points,
      cards: t.cards,
      unestimated: t.cards - t.estimated,
    };
  });
}

/**
 * The size a card was given on the map since its story took the old one
 * (Planning Poker, opened from the card, saves the agreed size there): the
 * story still has what it was sent. Undefined once the story was sized again
 * itself, or the user kept the two separate: then the story's own counts.
 */
function newerOnMap(card: StoryMapCard, story: Story): number | undefined {
  const link = findLink(card.sentTo, "backlog-story");
  const points = estimatePoints(card.estimate);
  if (!link?.sent || points === undefined || points === link.sent.points) return undefined;
  return story.points === link.sent.points && link.seen?.points !== points ? points : undefined;
}

/**
 * What is left of each slice. A card sent to the backlog follows its story:
 * a done one is finished, and one in the sprint the forecast starts after is
 * that sprint's own work, as in `backlogScope`. A card never sent, or whose
 * story was deleted, still counts. The forecast used to run on the whole
 * slice to the end: 24 points for a release with 8 to go.
 *
 * Its size follows the story too, once that has points: the team refined it
 * there. By the card's old estimate a slice had 3 points left where the
 * backlog, on the same page, had 21 for the same two stories. The exception
 * is a card sized again on the map since (`newerOnMap`).
 */
export function sliceLeft(
  slices: readonly SliceScope[],
  map: StoryMap | undefined,
  stories: readonly Story[],
  skipSprintId?: string
): SliceScope[] {
  const byId = new Map(stories.map((s) => [s.id, s]));
  const raw = new Map((map?.slices ?? []).map((s) => [s.id, s]));
  return slices.map((slice) => {
    const cards = raw.get(slice.id);
    if (!cards) return slice;
    const left = { ...slice };
    const done = { points: 0, cards: 0 };
    const resized = { cards: 0, points: 0 };
    let skipped = 0;
    for (const card of sliceCards(cards, map?.steps ?? [])) {
      const story = byId.get(findLink(card.sentTo, "backlog-story")?.targetId ?? "");
      if (!story) continue;
      const typed = estimatePoints(card.estimate);
      const points =
        newerOnMap(card, story) ?? (isEstimated(story) ? (story.points as number) : typed);
      const finished = story.status === "done";
      const elsewhere = !finished && skipSprintId !== undefined && story.sprintId === skipSprintId;
      if (points !== typed) {
        const more = addPoints(points ?? 0, -(typed ?? 0));
        left.points = addPoints(left.points, more);
        if (typed === undefined) left.unestimated--;
        if (!elsewhere) {
          resized.cards++;
          resized.points = addPoints(resized.points, more);
        }
      }
      if (!finished && !elsewhere) continue;
      left.cards--;
      if (points === undefined) left.unestimated--;
      else left.points = addPoints(left.points, -points);
      if (finished) {
        done.cards++;
        done.points = addPoints(done.points, points ?? 0);
      } else skipped++;
    }
    if (done.cards > 0) left.done = done;
    if (skipped > 0) left.skipped = skipped;
    if (resized.cards > 0) left.resized = resized;
    return left;
  });
}

/**
 * "2 cards count at their backlog story's points, 10 more than on the story
 * map", or null: why the slice's total isn't the one its header shows there.
 */
export function resizedText({ resized }: SliceScope): string | null {
  if (!resized) return null;
  const { cards, points } = resized;
  const by =
    points === 0
      ? "not at the story map's"
      : `${formatPoints(Math.abs(points))} ${points > 0 ? "more" : "fewer"} than on the story map`;
  return cards === 1
    ? `1 card counts at its backlog story's points, ${by}`
    : `${plural(cards, "card")} count at their backlog story's points, ${by}`;
}

/* ── Choosing ─────────────────────────────────────────────────────────── */

/**
 * The source in use: the user's choice; else a typed number (an old config
 * typed one, so its forecast stays the same); else the backlog when it holds
 * open stories; else typing.
 */
export function resolveScopeSource(
  config: { scopeSource?: ScopeSource; backlogSize: number | null },
  backlog: Pick<BacklogScope, "stories">
): ScopeSource {
  if (config.scopeSource) return config.scopeSource;
  if (config.backlogSize !== null && config.backlogSize > 0) return "typed";
  return backlog.stories > 0 ? "backlog" : "typed";
}

export interface ResolvedScope {
  source: ScopeSource;
  /** Points to deliver before any expected change; null when there's nothing to count yet. */
  points: number | null;
  /** Items behind the number (stories or cards); 0 when typed. */
  items: number;
  unestimated: number;
  /** The slice planned, when the source is a slice and it exists. */
  slice?: SliceScope;
  /** True when the config names a slice the map no longer has. */
  sliceMissing?: boolean;
}

/** The scope the forecast runs on, for the chosen source. */
export function resolveScope(
  source: ScopeSource,
  config: { backlogSize: number | null; sliceId?: string },
  backlog: BacklogScope,
  slices: readonly SliceScope[]
): ResolvedScope {
  if (source === "backlog") {
    return {
      source,
      points: backlog.stories > 0 ? backlog.points : null,
      items: backlog.stories,
      unestimated: backlog.unestimated,
    };
  }
  if (source === "slice") {
    const slice = config.sliceId ? slices.find((s) => s.id === config.sliceId) : undefined;
    if (!slice) {
      return {
        source,
        points: null,
        items: 0,
        unestimated: 0,
        sliceMissing: Boolean(config.sliceId),
      };
    }
    return {
      source,
      points: slice.cards > 0 ? slice.points : null,
      items: slice.cards,
      unestimated: slice.unestimated,
      slice,
    };
  }
  return {
    source,
    points: config.backlogSize !== null && config.backlogSize > 0 ? config.backlogSize : null,
    items: 0,
    unestimated: 0,
  };
}
