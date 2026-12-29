import { z } from "zod";
import {
  isIsoDate,
  normalizeCalendar,
  MAX_HOLIDAYS,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import { wholeChance, itemRows, sprintRows, shareText } from "./finish-evidence";
import type { ReleasePlan } from "./plan";
import type { ItemsPlan } from "./throughput";

const day = z.string().length(10).refine(isIsoDate);
const integer = z.number().int().nonnegative();
const measurements = z.array(z.number().nonnegative()).min(4).max(10000);
const snapshot = z
  .object({
    version: z.literal(1),
    slot: z.enum(["A", "B"]),
    // Free text is local only. No labels or titles from other tools are stored here.
    name: z.string().max(70),
    assumption: z.string().max(360),
    captured: day,
    decision: day.nullable(),
    unit: z.enum(["items", "points"]),
    source: z.enum(["typed", "stories", "cards", "sprints", "manual"]),
    frame: z.union([z.number().int().positive(), z.enum(["all", "change", "typed"])]),
    values: measurements,
    weights: measurements.optional(),
    scope: z.enum(["typed", "backlog", "slice"]),
    before: z.number().positive(),
    effective: z.number().positive(),
    change: z.number(),
    missing: integer,
    length: z.number().int().positive().max(90),
    start: day,
    target: day.nullable(),
    calendar: z.object({
      workingDays: z.array(integer.max(6)).min(1).max(7),
      holidays: z.array(day).max(MAX_HOLIDAYS),
    }),
    p85: day.nullable(),
    done: integer,
    total: integer.positive(),
    unfinished: integer,
    targetDone: integer.nullable(),
  })
  .refine(
    (s) =>
      s.unfinished + s.done <= s.total &&
      (s.targetDone ?? 0) <= s.total - s.unfinished &&
      (s.p85 === null ? s.done * 100 < s.total * 85 : s.done * 100 >= s.total * 85) &&
      (s.target === null) === (s.targetDone === null) &&
      (!s.weights || s.weights.length === s.values.length) &&
      (s.unit === "items"
        ? s.length === 7 && ["typed", "stories", "cards"].includes(s.source) && s.scope !== "slice"
        : ["sprints", "manual"].includes(s.source))
  );

export type Scenario = z.infer<typeof snapshot>;
export type Slot = Scenario["slot"];

export function readScenarios(input: unknown): Scenario[] {
  if (!Array.isArray(input)) return [];
  const result: Scenario[] = [];
  for (const raw of input.slice(0, 2)) {
    const parsed = snapshot.safeParse(raw);
    if (parsed.success && !result.some((r) => r.slot === parsed.data.slot))
      result.push(parsed.data);
  }
  return result;
}

export function freezeScenario({
  plan,
  items,
  calendar,
  pointWindow,
  ...draft
}: {
  plan: ReleasePlan;
  items: ItemsPlan | null;
  calendar: WorkingCalendar;
  pointWindow: number | "all" | "change";
  captured: string;
  decision: string | null;
  slot: Slot;
  name: string;
  assumption: string;
}): Scenario | null {
  const when = items?.forecast.when;
  if (items && !when) return null;
  const rows =
    items && when ? itemRows(when, items.forecast.howMany, items.target) : sprintRows(plan);
  const p85 = rows.find((r) => r.thresholds.includes(85));
  if (!p85) return null;
  const target = rows.find((r) => r.target);
  const result = snapshot.safeParse({
    ...draft,
    version: 1,
    unit: items ? "items" : "points",
    source: items ? items.sample.source : plan.velocitySource,
    frame: items
      ? items.sample.source === "typed"
        ? "typed"
        : items.sample.window
      : plan.velocitySource === "manual"
        ? "typed"
        : pointWindow,
    values: items ? items.sample.values : plan.sample.points,
    ...(!items && plan.sample.weights ? { weights: plan.sample.weights } : {}),
    scope: items ? items.itemsSource : plan.scope.source,
    before: items ? items.items : plan.scope.points,
    effective: items ? when?.items : plan.effective,
    change: (items ? items.changePct : plan.scopeChangePct) ?? 0,
    missing: items
      ? items.features.filter((f) => f.count === "unsplit").length
      : plan.scope.unestimated,
    length: items ? 7 : plan.lengthDays,
    start: items ? items.start.date : plan.start.date,
    target: target?.date ?? null,
    calendar: normalizeCalendar(calendar),
    p85: p85.date,
    done: p85.done,
    total: p85.total,
    unfinished: items ? when?.unfinished : plan.forecast?.unfinished,
    targetDone: target?.done ?? null,
  });
  return result.success ? result.data : null;
}
const sources = {
  manual: "typed sprints",
  typed: "typed weeks",
  stories: "Sprint board",
  cards: "Flow board",
  sprints: "closed sprints",
};
export function snapshotLine(s: Scenario) {
  const target =
    s.target && s.targetDone !== null
      ? ` ${shareText({ done: s.targetDone, total: s.total })} finish by the target of ${s.target}.`
      : " No target set.";
  const period = s.unit === "items" ? "weeks" : "sprints";
  const label = s.p85
    ? `P85 falls on ${s.p85} with ${shareText(s)} finished`
    : `P85 was not reached. ${shareText(s)} finished by the horizon`;
  return `${s.before} ${s.unit} (${s.scope}) become ${s.effective} after ${s.change}% scope change. Start ${s.start}. History covers ${s.values.length} ${period} from ${sources[s.source]} (window ${s.frame}, ${s.length} days per period). ${label}.${target} ${s.unfinished} unfinished runs.${s.missing ? ` Check ${s.missing} missing estimates.` : ""}${s.decision ? ` Decide on ${s.decision}.` : ""}`;
}
export function comparison(a: Scenario, b: Scenario) {
  if (a.unit !== b.unit)
    return "Different units. Compare each forecast with its own target. A difference in points and items has no shared scale.";
  const history =
    a.source !== b.source ||
    a.frame !== b.frame ||
    JSON.stringify([a.values, a.weights]) !== JSON.stringify([b.values, b.weights]);
  const calendar =
    a.start !== b.start ||
    a.length !== b.length ||
    JSON.stringify(a.calendar) !== JSON.stringify(b.calendar);
  const reasons = [
    history ? "The history window, data or weights changed." : "",
    calendar ? "The start, period length or calendar changed." : "",
    a.scope !== b.scope || a.missing !== b.missing ? "The work being counted changed." : "",
    a.assumption !== b.assumption ? "The private assumptions differ." : "",
  ].filter(Boolean);
  const scope = b.effective - a.effective;
  const dates = a.target !== b.target;
  const difference = scope
    ? `B covers ${Number(Math.abs(scope).toFixed(3))} ${scope > 0 ? "more" : "fewer"} ${a.unit}.`
    : "Same scope size.";
  const target = dates
    ? "The target dates differ."
    : a.target
      ? "Same target date."
      : "Neither has a target date.";
  const shift =
    !reasons.length && !dates && a.targetDone !== null && b.targetDone !== null
      ? ` Target completion goes from ${wholeChance(a.targetDone / a.total)}% to ${wholeChance(b.targetDone / b.total)}% (rounded down).`
      : "";
  return [
    reasons.length
      ? reasons.join(" ") + " Avoid attributing the difference to a single change."
      : "Same model, history and calendar. Check that the work is comparable.",
    difference,
    target + shift,
  ].join(" ");
}
/** Construct the draft from allowed fields only. Never copy notes, snapshot names or backlog titles. */
export function decisionBrief(a: Scenario, b: Scenario) {
  return [
    "# Release decision",
    comparison(a, b),
    "",
    `A — ${snapshotLine(a)}`,
    `B — ${snapshotLine(b)}`,
    "",
    "P85 is a threshold in simulated runs. A small history may miss events that change the result.",
    "Which scope and date can we support? What could change our decision?",
  ].join("\n");
}
