/**
 * The Release Planner's "count items" mode, as plain data: where the weekly
 * throughput comes from (finished stories on the Sprint board, cards on the
 * Flow board, or typed), how many items are left (the open backlog stories,
 * or typed), the features in order for the cut line (a typed count, or an
 * epic whose open stories are counted live), and the forecast itself
 * (lib/sprints/throughput-forecast). Pure, so the page, its export and the
 * tests read the same numbers.
 */

import type { Epic, KanbanCard, Sprint, Story } from "@/lib/stores/workspace-types";
import { cardItems, storyItems, type ThroughputPoint } from "@/lib/flow";
import { MIN_SAMPLE, coverageText } from "@/lib/analytics/min-sample";
import { fmt, listAnd, plural } from "@/lib/charts/chart-text";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import { formatDay } from "@/lib/sprints/release-forecast";
import {
  DEFAULT_WINDOW,
  FEATURE_ITEMS_MAX,
  FEATURES_MAX,
  THROUGHPUT_ITERATIONS,
  THROUGHPUT_WINDOWS,
  cappedWeeksNote,
  featuresAfterChange,
  parseWeeklyCounts,
  perWeekText,
  throughputForecast,
  validItems,
  weeklyThroughput,
  itemsAfterChange,
  type ForecastCache,
  type ThroughputForecast,
  type ThroughputWindow,
} from "@/lib/sprints/throughput-forecast";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { isExampleId } from "@/lib/utils/example-id";
import { typedNumber } from "@/lib/utils/typed-number";
import { startText } from "./describe";
import { signedPct } from "./plan";
import type { BacklogScope } from "./scope-source";
import type { PlanStart } from "./velocity-source";

/** What the forecast counts: story points (velocity, the default) or items (throughput). */
export type ForecastMode = "points" | "items";

export type ThroughputSource = "stories" | "cards" | "typed";

export const THROUGHPUT_SOURCE_LABEL: Record<ThroughputSource, string> = {
  stories: "Sprint board",
  cards: "Flow board",
  typed: "Type them",
};

export type ItemsSource = "backlog" | "typed";

export const ITEMS_SOURCE_LABEL: Record<ItemsSource, string> = {
  backlog: "Open backlog stories",
  typed: "Type a number",
};

/**
 * A feature on the cut line: a typed item count, or an epic counted live
 * (its open stories, as the Items left count reads the backlog). An epic
 * taken off the roadmap counts nothing: the page says so.
 */
export interface ReleaseFeature {
  id: string;
  name: string;
  /** Items in it, typed. */
  items?: number;
  /** An Epic Roadmap epic: its open stories are the count. */
  epicId?: string;
}

/** The Epic Roadmap's document (MUST match ER_ID in the Epic Roadmap). */
export const EPIC_ROADMAP_ID = "epicRoadmap:current";

/** A feature name's cap. */
export const FEATURE_NAME_MAX = 120;

export { DEFAULT_WINDOW, FEATURES_MAX, THROUGHPUT_WINDOWS };

/* ── Throughput ──────────────────────────────────────────────────────── */

/** Finished items on each board, as lib/flow reads them (example rows left out). */
export function finishedOn(
  stories: readonly Story[],
  cards: readonly KanbanCard[]
): { stories: { doneOn: string | null }[]; cards: { doneOn: string | null }[] } {
  return {
    stories: storyItems(stories).filter((i) => i.doneOn !== null),
    cards: cardItems(cards).filter((i) => i.doneOn !== null),
  };
}

/** The source picked, else the board with finished work (the Sprint board first), else typed. */
export function resolveThroughputSource(
  picked: ThroughputSource | undefined,
  finished: { stories: readonly unknown[]; cards: readonly unknown[] }
): ThroughputSource {
  if (picked) return picked;
  if (finished.stories.length > 0) return "stories";
  if (finished.cards.length > 0) return "cards";
  return "typed";
}

export interface ThroughputSample {
  source: ThroughputSource;
  /** One point per week, oldest first ("2026-W42", or "Week 3" when typed). */
  weeks: ThroughputPoint[];
  values: number[];
  /** The history window used for a board, in weeks. */
  window: ThroughputWindow;
}

/** The weekly counts the forecast replays. */
export function throughputSample(
  source: ThroughputSource,
  input: {
    finished: {
      stories: readonly { doneOn: string | null }[];
      cards: readonly { doneOn: string | null }[];
    };
    typed: string;
    window?: ThroughputWindow;
    today: string;
    /** The team's working week and holidays: a week it mostly had off isn't one of the weeks. */
    calendar?: WorkingCalendar;
  }
): ThroughputSample {
  const window = input.window ?? DEFAULT_WINDOW;
  if (source === "typed") {
    const values = parseWeeklyCounts(input.typed).values;
    return {
      source,
      window,
      values,
      weeks: values.map((value, i) => ({ label: `Week ${i + 1}`, value })),
    };
  }
  const weeks = weeklyThroughput(
    source === "stories" ? input.finished.stories : input.finished.cards,
    input.today,
    window,
    input.calendar
  );
  return { source, window, weeks, values: weeks.map((w) => w.value) };
}

/* ── Items left ──────────────────────────────────────────────────────── */

/** The source picked, else the backlog when it has open stories, else typed. */
export function resolveItemsSource(
  picked: ItemsSource | undefined,
  backlog: Pick<BacklogScope, "stories">
): ItemsSource {
  return picked ?? (backlog.stories > 0 ? "backlog" : "typed");
}

/**
 * The stories the epics on the cut line are sized for and nobody has written
 * yet, each epic once. The backlog doesn't hold them, so counting it alone
 * said "7 items are done by Nov 27" above an epic of 20 with one story, below
 * the line.
 */
export function storiesToWrite(features: readonly FeatureRow[]): number {
  const byEpic = new Map<string, number>();
  for (const { epicId, count, items, unwritten = 0 } of features) {
    if (!epicId) continue;
    const missing = count === "estimate" ? items : unwritten;
    byEpic.set(epicId, Math.max(byEpic.get(epicId) ?? 0, missing));
  }
  return Array.from(byEpic.values()).reduce((a, b) => a + b, 0);
}

/**
 * The items to finish: the open backlog stories and those the `features`
 * still have to be split into, or the typed count; null when not set.
 */
export function itemsLeft(
  source: ItemsSource,
  backlog: Pick<BacklogScope, "stories">,
  typed: number | undefined,
  features: readonly FeatureRow[] = []
): number | null {
  if (source === "typed") return validItems(typed ?? null);
  const items = backlog.stories + storiesToWrite(features);
  return items > 0 ? items : null;
}

/* ── Features ────────────────────────────────────────────────────────── */

/**
 * Where a feature's count comes from. "typed": its own number. "open": the
 * epic's open stories (0: every one is done). "estimate": a number typed for
 * an epic that has no stories yet. "part": that number still, once the epic
 * has some stories but fewer: the open ones, and those still to write. Its
 * first story used to stand for the whole epic, so describing work brought
 * the release two weeks forward. "unsplit": no stories and no number, so
 * nobody knows how big it is; it used to count as nothing left to do, and an
 * epic nobody had split was "done by the target in 85% of runs". "gone": the
 * epic is off the roadmap, so nothing is counted for it, and the page says so.
 */
export type FeatureCount = "typed" | "open" | "estimate" | "part" | "unsplit" | "gone";

export interface FeatureRow {
  id: string;
  name: string;
  /** The items counted for it; 0 when it isn't known (`count`). */
  items: number;
  count: FeatureCount;
  epicId?: string;
  /** Of `items`, the stories still to write ("part"). */
  unwritten?: number;
}

/** Whether nobody has counted the feature yet: it can't be dated. */
export const isUnknown = (row: Pick<FeatureRow, "count">): boolean => row.count === "unsplit";

/** Which stories count as left, the way Items left reads the backlog (scope-source backlogScope). */
export interface OpenStoryRules {
  /** The sprints, so stories in a completed or cancelled sprint don't count. */
  sprints?: readonly Pick<Sprint, "id" | "status">[];
  /** The running sprint when the forecast starts after it: its stories are its own work. */
  skipSprintId?: string;
}

/**
 * Open stories of each epic, by epic id, counted as Items left counts the
 * backlog: example stories, stories in a closed sprint and the stories of
 * the sprint the forecast starts after are left out.
 */
export function openStoriesByEpic(
  stories: readonly Story[],
  { sprints = [], skipSprintId }: OpenStoryRules = {}
): Map<string, number> {
  const status = new Map(sprints.map((s) => [s.id, s.status]));
  const out = new Map<string, number>();
  for (const s of stories) {
    if (!s.epicId || s.status === "done" || isExampleId(s.id)) continue;
    const sprintStatus = s.sprintId ? status.get(s.sprintId) : undefined;
    if (sprintStatus === "completed" || sprintStatus === "cancelled") continue;
    if (skipSprintId && s.sprintId === skipSprintId) continue;
    out.set(s.epicId, (out.get(s.epicId) ?? 0) + 1);
  }
  return out;
}

/** Stories written for each epic, done ones and any sprint's too; the example's don't count. */
function storiesByEpic(stories: readonly Story[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of stories) {
    if (s.epicId && !isExampleId(s.id)) out.set(s.epicId, (out.get(s.epicId) ?? 0) + 1);
  }
  return out;
}

/**
 * The features as the cut line reads them: an epic's count is live, and a
 * typed one is its own. An epic nobody has split into stories has no count,
 * unless the feature carries an estimate for it, which holds until the epic
 * has that many stories.
 */
export function featureRows(
  features: readonly ReleaseFeature[] | undefined,
  stories: readonly Story[],
  epics: readonly Pick<Epic, "id" | "title">[],
  rules: OpenStoryRules = {}
): FeatureRow[] {
  const open = openStoriesByEpic(stories, rules);
  const written = storiesByEpic(stories);
  const byId = new Map(epics.map((e) => [e.id, e]));
  return (features ?? []).slice(0, FEATURES_MAX).map((f): FeatureRow => {
    if (!f.epicId) {
      return { id: f.id, name: f.name.trim() || "Feature", items: f.items ?? 0, count: "typed" };
    }
    const epic = byId.get(f.epicId);
    const row = { id: f.id, name: f.name.trim() || epic?.title || "Epic", epicId: f.epicId };
    if (!epic) return { ...row, items: 0, count: "gone" };
    const stories = written.get(f.epicId) ?? 0;
    if (stories > 0) {
      const left = open.get(f.epicId) ?? 0;
      const unwritten = Math.max(0, (f.items ?? 0) - stories);
      return unwritten > 0
        ? { ...row, items: left + unwritten, count: "part", unwritten }
        : { ...row, items: left, count: "open" };
    }
    return f.items
      ? { ...row, items: f.items, count: "estimate" }
      : { ...row, items: 0, count: "unsplit" };
  });
}

/**
 * How many stories the team's finished epics took: the median of those whose
 * stories are all done, from 3 of them on (a starting point for an epic
 * nobody has split yet). Null with fewer.
 */
export function usualEpicSize(
  stories: readonly Story[]
): { stories: number; epics: number } | null {
  const sizes = new Map<string, { all: number; done: number }>();
  for (const s of stories) {
    if (!s.epicId || isExampleId(s.id)) continue;
    const size = sizes.get(s.epicId) ?? { all: 0, done: 0 };
    sizes.set(s.epicId, { all: size.all + 1, done: size.done + (s.status === "done" ? 1 : 0) });
  }
  const finished = Array.from(sizes.values())
    .filter((e) => e.done === e.all)
    .map((e) => e.all)
    .sort((a, b) => a - b);
  if (finished.length < MIN_SAMPLE.average) return null;
  return { stories: finished[Math.floor((finished.length - 1) / 2)], epics: finished.length };
}

export interface FeatureDraft {
  name: string;
  /** Typed, as text. */
  items: string;
  /** "" for a typed count. */
  epicId: string;
}

export const EMPTY_FEATURE_DRAFT: FeatureDraft = { name: "", items: "", epicId: "" };

type FeatureField = "name" | "items";

/**
 * A feature to add: a name (an epic's title when one is picked) and, unless
 * an epic is counted, a whole number of items from 1.
 */
export function validateFeatureDraft(
  draft: FeatureDraft,
  epics: readonly Pick<Epic, "id" | "title">[],
  count: number
): Validation<Omit<ReleaseFeature, "id">, FeatureField> {
  const errors: Partial<Record<FeatureField, string>> = {};
  if (count >= FEATURES_MAX) errors.name = `The cut line holds up to ${FEATURES_MAX} features.`;
  const epic = draft.epicId ? epics.find((e) => e.id === draft.epicId) : undefined;
  // A roadmap title can be longer than a feature's name: cut, not refused
  // under a name box the user left empty.
  const name = draft.name.trim() || cutText(epic?.title.trim() ?? "", FEATURE_NAME_MAX);
  if (!errors.name && !name) errors.name = "Name the feature, or pick an epic.";
  if (name.length > FEATURE_NAME_MAX) {
    errors.name = `Keep the name to ${FEATURE_NAME_MAX} characters.`;
  }
  let items: number | undefined;
  if (!epic) {
    const n = typedNumber(draft.items);
    if (!draft.items.trim() || !Number.isInteger(n) || n < 1 || n > FEATURE_ITEMS_MAX) {
      errors.items = `Use a whole number of items from 1 to ${FEATURE_ITEMS_MAX}.`;
    } else items = n;
  }
  if (errors.name || errors.items) return { ok: false, errors };
  return {
    ok: true,
    values: epic ? { name, epicId: epic.id } : { name, items: items as number },
  };
}

/** The features moved: `from` swaps with its neighbour in `direction`. */
export function movedFeature(
  features: readonly ReleaseFeature[],
  id: string,
  direction: -1 | 1
): ReleaseFeature[] {
  const list = [...features];
  const at = list.findIndex((f) => f.id === id);
  const to = at + direction;
  if (at < 0 || to < 0 || to >= list.length) return list;
  [list[at], list[to]] = [list[to], list[at]];
  return list;
}

/* ── The plan ────────────────────────────────────────────────────────── */

export interface ItemsPlan {
  sample: ThroughputSample;
  itemsSource: ItemsSource;
  /** Counted or typed, before the expected change. */
  items: number | null;
  /** The expected scope change, in percent; null or 0: none. Both modes read the same one. */
  changePct: number | null;
  /** As counted; the forecast has them after the change. */
  features: FeatureRow[];
  start: PlanStart;
  target: string | null;
  /** Its items are after the expected change. */
  forecast: ThroughputForecast;
}

/**
 * The item plan and its forecast. A page passes its own `cache`, so an edit
 * reruns only the simulations that read what changed (lib's ForecastCache).
 */
export function planItems(
  input: {
    sample: ThroughputSample;
    itemsSource: ItemsSource;
    items: number | null;
    changePct?: number | null;
    features: FeatureRow[];
    start: ItemsPlan["start"];
    target: string | null;
    calendar?: WorkingCalendar;
  },
  cache?: ForecastCache
): ItemsPlan {
  const { calendar, changePct = null, ...plan } = input;
  const own = featuresAfterChange(
    input.features.map((f) => f.items),
    changePct
  );
  return {
    ...plan,
    changePct,
    forecast: throughputForecast(
      {
        samples: input.sample.values,
        items: input.items === null ? null : itemsAfterChange(input.items, changePct),
        start: input.start.date,
        target: input.target,
        features: input.features.map((f, i) => ({
          id: f.id,
          name: f.name,
          items: own[i],
          unknown: isUnknown(f),
        })),
        ...(calendar ? { calendar } : {}),
      },
      cache
    ),
  };
}

/** "52 items (40 with a +30% change)", or "40 items" with none. */
export function itemsText(plan: Pick<ItemsPlan, "items" | "changePct">): string {
  const before = plan.items ?? 0;
  const after = itemsAfterChange(before, plan.changePct);
  return after === before
    ? plural(before, "item")
    : `${plural(after, "item")} (${fmt(before)} with a ${signedPct(plan.changePct)} change)`;
}

/** "the last 12 complete weeks on the Sprint board" / "8 typed weeks". */
export function sampleLine(sample: ThroughputSample): string {
  const n = sample.values.length;
  if (sample.source === "typed") return `${plural(n, "typed week")}`;
  return `${plural(n, "complete week")} of the ${THROUGHPUT_SOURCE_LABEL[sample.source]}${
    n >= sample.window ? ` (the last ${sample.window})` : ""
  }`;
}

/**
 * The item forecast's chance as a whole percent, rounded down as the chance
 * itself is: "85%" only when the P85 date is on or before the target.
 * Counted in thousandths first, so float error never turns 0.29 into 28%.
 */
export const chanceText = (chance: number) => `${Math.floor(Math.round(chance * 1000) / 10)}%`;

/** The one sentence over the item forecast. */
export function itemsVerdict(plan: ItemsPlan): string {
  const f = plan.forecast;
  if (!f.enough) {
    return f.notEnough === "nothing-finished"
      ? "No item was finished in the weeks used, so there is no pace to forecast from."
      : `Not enough history yet: ${plural(f.weeksUsed, "week")} of throughput, and a forecast needs 4.`;
  }
  const when = f.when;
  if (when) {
    const at85 = when.dates.p85;
    const one = when.items === 1;
    const lead = at85
      ? `${itemsText(plan)} ${one ? "is" : "are"} done by ${formatDay(at85)} in 85% of runs`
      : `${itemsText(plan)} ${one ? "isn't" : "aren't"} done within ten years in 15% of runs or more`;
    const chance =
      when.chance !== null && plan.target
        ? `; the chance by ${formatDay(plan.target)} is ${chanceText(when.chance)}`
        : "";
    return `${lead}${chance}.`;
  }
  if (f.howMany) {
    const { target, cappedAt } = f.howMany;
    const atLeast = `the team finishes at least ${plural(f.howMany.p85, "item")} in 85% of runs.`;
    return cappedAt !== undefined
      ? `The forecast stops at ${cappedAt} weeks, before ${formatDay(target)}: in those weeks ${atLeast}`
      : `By ${formatDay(target)} ${atLeast}`;
  }
  return `The team finishes about ${perWeekText(f.average ?? 0)}. Set the items left or a target date to see a forecast.`;
}

/* ── Markdown ────────────────────────────────────────────────────────── */

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const dayOr = (d: string | null) => (d ? formatDay(d) : "Not within ten years");

/** "open backlog stories, 19 of them still to write for the epics below"; "type a number" for a typed count. */
function itemsSourceText({ itemsSource, features }: ItemsPlan): string {
  const more = itemsSource === "backlog" ? storiesToWrite(features) : 0;
  const from = ITEMS_SOURCE_LABEL[itemsSource].toLowerCase();
  return more > 0 ? `${from}, ${fmt(more)} of them still to write for the epics below` : from;
}

/** The item forecast as Markdown, for a release update. */
export function itemsMarkdown(plan: ItemsPlan, now: Date = new Date()): string {
  const f = plan.forecast;
  const lines = [
    `# Release forecast by items — ${now.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`,
    "",
    `**${itemsVerdict(plan)}**`,
    "",
    "## Inputs",
    "",
    "| Input | Value |",
    "|---|---|",
    `| Items left | ${plan.items === null ? "—" : `${plan.items} (${itemsSourceText(plan)})`} |`,
    `| Throughput | ${md(sampleLine(plan.sample))}${f.average === null ? "" : `, ${perWeekText(f.average)}`} |`,
    `| Weekly counts | ${plan.sample.values.length ? plan.sample.values.join(", ") : "—"} |`,
    `| Expected scope change | ${plan.changePct ? signedPct(plan.changePct) : "None included"} |`,
    `| Start | ${startText(plan.start)} |`,
    `| Target date | ${plan.target ? formatDay(plan.target) : "—"} |`,
    ...(f.daysOff ? [`| Holidays ahead | ${f.daysOff.text}, taken out |`] : []),
    "",
  ];
  const coverage = coverageText(f.weeksUsed, ["week", "weeks"]);
  if (f.when) {
    const w = f.when;
    lines.push(
      `## When ${plural(w.items, "item")} are done (${THROUGHPUT_ITERATIONS.toLocaleString("en-US")} simulated runs)`,
      "",
      "| Confidence | Weeks | Done by |",
      "|---:|---:|---|",
      `| 50% | ${w.weeks.p50 ?? "—"} | ${dayOr(w.dates.p50)} |`,
      `| 85% | ${w.weeks.p85 ?? "—"} | ${dayOr(w.dates.p85)} |`,
      `| 95% | ${w.weeks.p95 ?? "—"} | ${dayOr(w.dates.p95)} |`,
      "",
      ...(coverage ? [coverage, ""] : [])
    );
    if (w.chance !== null && plan.target) {
      lines.push(`Chance of finishing by ${formatDay(plan.target)}: ${chanceText(w.chance)}.`, "");
    }
  }
  if (f.howMany) {
    const h = f.howMany;
    lines.push(
      `## How many items by ${formatDay(h.target)} (${plural(h.weeks, "week")})`,
      "",
      ...(h.cappedAt !== undefined ? [cappedWeeksNote(h.cappedAt), ""] : []),
      `- Coin flip (P50): at least ${fmt(h.p50, 0)} items in half the runs`,
      `- Commit (P85): at least ${fmt(h.p85, 0)} items in 85% of runs`,
      `- Safe (P95): at least ${fmt(h.p95, 0)} items in 95% of runs`,
      ""
    );
  }
  if (f.cutLine && f.cutLine.rows.length > 0) {
    const cut = f.cutLine;
    lines.push("## Features in order", "");
    const gone = new Set(plan.features.filter((r) => r.count === "gone").map((r) => r.id));
    const isGone = (id: string | undefined) => id !== undefined && gone.has(id);
    // Of the feature itself: a cut can leave one of its last items to another.
    const empty = new Set(plan.features.filter((r) => r.items === 0).map((r) => r.id));
    const isEmpty = (id: string | undefined) => id !== undefined && empty.has(id);
    if (cut.target && cut.above !== null) {
      const fits = cut.rows.filter((r) => r.inByTarget && !isGone(r.id)).length;
      const unknown = cut.rows.filter((r) => r.unknown).map((r) => md(r.name));
      const above =
        unknown.length > 0
          ? `${fits} of ${plural(cut.rows.length - gone.size, "feature")}`
          : plural(fits, "feature");
      lines.push(
        `The cut line at ${formatDay(cut.target)}: ${above} done by then in 85% of runs.${
          unknown.length > 0
            ? ` No item count yet for ${listAnd(unknown)}, so nothing from there on has a sure date.`
            : ""
        }`,
        ""
      );
    }
    lines.push(
      "| # | Feature | Items | Coin flip (P50) | Commit (P85) | By the target |",
      "|---:|---|---:|---|---|---|"
    );
    cut.rows.forEach((r, i) => {
      // A feature with nothing left has no date of its own, nor has one nobody counted.
      const not = r.notBefore ? "Not before " : "";
      const p50 = isGone(r.id)
        ? "Off the roadmap"
        : r.unknown
          ? "Not counted yet"
          : isEmpty(r.id)
            ? "Nothing left"
            : `${not}${dayOr(r.p50Date)}`;
      const p85 = isEmpty(r.id) ? "—" : `${not}${dayOr(r.p85Date)}`;
      const line = cut.target === null || isGone(r.id) ? "—" : "Not known";
      lines.push(
        `| ${i + 1} | ${md(r.name)} | ${r.unknown ? "—" : r.items} | ${p50} | ${p85} | ${
          r.inByTarget === null || isGone(r.id)
            ? line
            : r.inByTarget
              ? "Above the line"
              : "Below the line"
        } |`
      );
    });
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
