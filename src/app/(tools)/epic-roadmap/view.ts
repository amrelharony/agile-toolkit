import type { Epic, Story, StrategyMap } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/components/tool-frame/example-data";
import { sourcePath } from "@/lib/strategy-map/path";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { EXAMPLE_STORIES } from "./example";
import type { QuarterOutlook } from "@/lib/roadmap/outlook";
import { epicColorKey, type EpicColorKey } from "@/lib/roadmap/palette";
import {
  normalizeQuarter,
  quarterIndex,
  quarterLabel,
  currentQuarterIndex,
} from "@/lib/roadmap/quarters";
import {
  epicRollup,
  epicSchedule,
  linkedStories,
  type EpicRollup,
  type EpicSchedule,
} from "@/lib/roadmap/rollup";

/**
 * The epic's name as the page shows and announces it. The old blur editor
 * saved a blank title, which left rows, bars and button names ("Edit ")
 * with nothing to say.
 */
export function epicName(epic: Pick<Epic, "title">): string {
  return (epic.title ?? "").trim() || "Untitled epic";
}

/** Whether the epic's quarters can be read and run forwards, so it can be drawn. */
export function hasValidQuarters(epic: Pick<Epic, "startQuarter" | "endQuarter">): boolean {
  const s = quarterIndex(epic.startQuarter);
  const e = quarterIndex(epic.endQuarter);
  return s !== 0 && e !== 0 && e >= s;
}

/** An epic with everything the page shows about it. */
export interface EpicView {
  epic: Epic;
  /** Its stories: the workspace's, or the example's read-only preview. */
  linked: Story[];
  rollup: EpicRollup;
  schedule: EpicSchedule;
  color: EpicColorKey;
}

export function epicViews(
  epics: readonly Epic[],
  stories: readonly Story[],
  now: Date = new Date()
): EpicView[] {
  return epics.map((epic, i) => {
    const linked = linkedStories(epic.id, isExampleId(epic.id) ? EXAMPLE_STORIES : stories);
    const rollup = epicRollup(epic, linked);
    return {
      epic,
      linked,
      rollup,
      schedule: epicSchedule(epic, rollup.done, now),
      color: epicColorKey(epic, i),
    };
  });
}

/** Earliest start first, then earliest end; epics without valid quarters last. */
export function byStart(a: EpicView, b: EpicView): number {
  const key = (q: string) => quarterIndex(q) || Number.MAX_SAFE_INTEGER;
  return (
    key(a.epic.startQuarter) - key(b.epic.startQuarter) ||
    key(a.epic.endQuarter) - key(b.epic.endQuarter)
  );
}

/**
 * The quarters that show every epic: the earliest start to the latest end,
 * at least a year wide. This year when there are no dated epics.
 */
export function fitRange(
  epics: readonly Epic[],
  now: Date = new Date()
): { from: string; to: string } {
  let start = Infinity;
  let end = -Infinity;
  for (const e of epics) {
    if (!hasValidQuarters(e)) continue;
    start = Math.min(start, quarterIndex(e.startQuarter));
    end = Math.max(end, quarterIndex(e.endQuarter));
  }
  if (!Number.isFinite(start)) {
    const year = now.getFullYear();
    return { from: `${year} Q1`, to: `${year} Q4` };
  }
  return { from: quarterLabel(start), to: quarterLabel(Math.max(end, start + 3)) };
}

/** Whether any of the epic's quarters fall inside `from`–`to`. */
export function inView(epic: Epic, from: string, to: string): boolean {
  const vs = quarterIndex(from);
  const ve = quarterIndex(to);
  return (
    hasValidQuarters(epic) &&
    quarterIndex(epic.endQuarter) >= vs &&
    quarterIndex(epic.startQuarter) <= ve
  );
}

/**
 * The notes under the view picker: epics with valid quarters that fall
 * outside the view, and epics with no valid quarters at all. Counted from
 * the quarters, not the schedule, which says "Done" before it looks at
 * them: a finished epic dated "next spring" was told it fell outside the
 * view, which no view could fix.
 */
export function placementCounts(
  views: readonly EpicView[],
  from: string,
  to: string
): { outside: number; unplaced: number } {
  const unplaced = views.filter((v) => !hasValidQuarters(v.epic)).length;
  const outside = views.filter((v) => hasValidQuarters(v.epic) && !inView(v.epic, from, to)).length;
  return { outside, unplaced };
}

const named = (v: EpicView) => `“${epicName(v.epic)}”`;

/** "12 May 2027" for a YYYY-MM-DD day. */
function longDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** The stories of the epics that end this quarter, for `quarterOutlook`. */
export function endingStories(views: readonly EpicView[]): Story[] {
  return views.filter((v) => v.schedule === "ending").flatMap((v) => v.linked);
}

/**
 * "36 stories left and 1 working day to go", and the day the team's own
 * pace needs when that is past the quarter.
 */
function outlookText(o: QuarterOutlook): string {
  const days = o.daysLeft === 0 ? "no working days" : plural(o.daysLeft, "working day");
  const late = o.until
    ? ` At the team's pace ${o.storiesLeft === 1 ? "it takes" : "they take"} until about ${longDay(o.until)}, even with nothing else to do.`
    : "";
  return `${plural(o.storiesLeft, "story", "stories")} left and ${days} to go.${late}`;
}

/**
 * Whose stories the outlook counts: "Together they have", or, when an epic
 * has none linked, that first, since what it needs isn't in the count.
 */
function whoseWork(ending: readonly EpicView[]): string {
  const bare = ending.filter((v) => v.linked.length === 0);
  if (bare.length === 0) return "Together they have";
  const rest = ending.length - bare.length === 1 ? "the other has" : "the others have";
  return `${listAnd(bare.map(named))} ${bare.length === 1 ? "has" : "have"} no stories linked; ${rest}`;
}

/**
 * The sentence above the roadmap: what is late, else what ends this quarter
 * (with what it still needs, `outlook`), else what finishes next. Progress
 * is the rolled-up figure.
 */
export function roadmapVerdict(
  views: readonly EpicView[],
  outlook: QuarterOutlook | null = null
): string {
  if (views.length === 0) return "No epics on the roadmap yet.";

  const overdue = views.filter((v) => v.schedule === "overdue");
  if (overdue.length === 1) {
    const [v] = overdue;
    return `${named(v)} is past its end quarter (${normalizeQuarter(v.epic.endQuarter)}) at ${v.rollup.pct}%.`;
  }
  if (overdue.length > 1) {
    return `${overdue.length} epics are past their end quarter and not done: ${listAnd(overdue.map(named))}.`;
  }

  const ending = views.filter((v) => v.schedule === "ending");
  if (ending.length === 1) {
    const head = `${named(ending[0])} ends this quarter at ${ending[0].rollup.pct}%`;
    return outlook ? `${head}: ${outlookText(outlook)}` : `${head}.`;
  }
  if (ending.length > 1) {
    const head = `${ending.length} epics end this quarter: ${listAnd(
      ending.map((v) => `${named(v)} at ${v.rollup.pct}%`)
    )}.`;
    return outlook ? `${head} ${whoseWork(ending)} ${outlookText(outlook)}` : head;
  }

  const open = views.filter((v) => v.schedule !== "done");
  if (open.length === 0)
    return views.length === 1 ? "The epic is done." : `All ${views.length} epics are done.`;
  const dated = open
    .filter((v) => v.schedule !== "unscheduled")
    .sort((a, b) => quarterIndex(a.epic.endQuarter) - quarterIndex(b.epic.endQuarter));
  if (dated.length === 0)
    return `${plural(open.length, "epic")} still ${open.length === 1 ? "needs" : "need"} valid quarters.`;
  const next = dated[0];
  return `No epic is overdue; next to finish is ${named(next)} in ${normalizeQuarter(
    next.epic.endQuarter
  )}, at ${next.rollup.pct}%.`;
}

/** What the timeline shows, for its figure description. */
export function timelineSummary(
  views: readonly EpicView[],
  from: string,
  to: string,
  now: Date = new Date()
): string {
  const shown = views.filter((v) => inView(v.epic, from, to)).length;
  const nowIndex = currentQuarterIndex(now);
  const here =
    nowIndex >= quarterIndex(from) && nowIndex <= quarterIndex(to)
      ? ` This quarter is ${quarterLabel(nowIndex)}.`
      : "";
  return `${plural(shown, "epic")} from ${from} to ${to}.${here}`;
}

/* ── The Now, Next, Later board ─────────────────────────────────────── */

/** An epic as the board places it (lib/roadmap/horizons reads `epic` and `done`). */
export interface BoardItem {
  epic: Epic;
  done: boolean;
  view: EpicView;
}

/** The views as board items, earliest start first, as the Epics list orders them. */
export function boardItems(views: readonly EpicView[]): BoardItem[] {
  return [...views]
    .sort(byStart)
    .map((view) => ({ epic: view.epic, done: view.rollup.done, view }));
}

/**
 * An epic's "Why:" line when it came from an Impact Map or a Strategy Tree:
 * the parts above it on its map, root first ("Fewer refund calls → Shop
 * owners → Refund without calling"). Null for any other epic, or when the
 * map or its part is gone.
 */
export function whyLine(
  epic: Pick<Epic, "sourceRef">,
  maps: readonly StrategyMap[]
): string | null {
  const found = sourcePath(maps, epic.sourceRef);
  if (!found) return null;
  const above = found.path
    .slice(0, -1)
    .map((n) => (n.text ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return above.length > 0 ? above.join(" → ") : null;
}
