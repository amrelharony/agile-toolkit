/**
 * ADKAR's change curve (the tools plan's phase 3, P3.10): where a group is
 * with a change, from Surprised to Making it ours, as typed readings or as
 * the totals of a round people answer on their own phones.
 *
 * The seven labels, their hints and the "What helps now" lines are our own
 * words: never "Kübler-Ross Change Curve" (Decision D5). Pure and
 * server-safe: the page, the curve round, Amr's set_curve and the markdown
 * read the same readings.
 */

import {
  ADKAR_ADD_MAX,
  CHANGE_CURVE_STAGES,
  type AdkarGroup,
  type AdkarInitiative,
  type ChangeCurveReading,
  type ChangeCurveStage,
} from "@/lib/stores/workspace-types";
import type { ChoiceRoundResult, ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import type { ChartText } from "@/lib/charts/chart-text";
import { cleanDay, dayText } from "./read";

export { CHANGE_CURVE_STAGES };

export const CURVE_LABEL: Record<ChangeCurveStage, string> = {
  surprised: "Surprised",
  resisting: "Pushing back",
  frustrated: "Frustrated",
  low: "Low point",
  trying: "Trying it out",
  deciding: "Deciding",
  owning: "Making it ours",
};

/** What each stage means to the person picking it on their phone. */
export const CURVE_HINT: Record<ChangeCurveStage, string> = {
  surprised: "It's new to me and I'm still taking it in.",
  resisting: "I'm not sure about it and would rather keep things as they were.",
  frustrated: "It's getting in my way right now.",
  low: "This is the hardest part for me.",
  trying: "I'm giving it a go and seeing how it works.",
  deciding: "I'm working out how it fits the way I work.",
  owning: "It's part of how I work now.",
};

/** What helps a group at each stage, for the facilitator. */
export const WHAT_HELPS: Record<ChangeCurveStage, string> = {
  surprised: "Give people the why and room to ask questions. Don't ask for commitment yet.",
  resisting: "Listen to the worries and say back what you heard. Arguing back hardens them.",
  frustrated: "Fix what gets in the way, fast, and say what you fixed.",
  low: "Check in one to one. Keep the next step small, with help close by.",
  trying: "Make mistakes cheap, and show what's going well.",
  deciding: "Ask what to keep and what to change, and act on the answers.",
  owning: "Thank people, and let them help the next group.",
};

/** The page keeps this many readings a group; the oldest goes when a new one comes. */
export const CURVE_KEPT = ADKAR_ADD_MAX.curve;

/**
 * Why a reading isn't added: the group already keeps CURVE_KEPT readings,
 * all from after its day, so it would drop off at once (`readingKept`).
 */
export const CURVE_TOO_OLD = `This group already keeps ${CURVE_KEPT} later readings, so one from that day wouldn't be kept.`;

/** The round's sheet id: Quick Vote's room carries it, and a saved result names it. */
export const CURVE_SHEET_ID = "adkar-curve";

/** The vote kit's title cap. */
const TITLE_MAX = 120;

export const stageNumber = (stage: ChangeCurveStage): number =>
  CHANGE_CURVE_STAGES.indexOf(stage) + 1;

/** A group's latest reading, or null. */
export function latestReading(
  curve: readonly ChangeCurveReading[] | undefined
): ChangeCurveReading | null {
  return curve && curve.length > 0 ? curve[curve.length - 1] : null;
}

/** Why a reading can't be dated `on`, or null: a real day, not after today. */
export function curveDayError(on: string, today: string): string | null {
  if (!cleanDay(on)) return "Pick a real day.";
  if (on.slice(0, 10) > today) return "A reading can't be in the future.";
  return null;
}

/**
 * The group with one more reading, oldest first, keeping the latest
 * CURVE_KEPT (the oldest drops off). A reading dated before the latest
 * goes in its place among them.
 */
export function withReading(group: AdkarGroup, reading: ChangeCurveReading): AdkarGroup {
  const all = [...(group.curve ?? []), reading];
  const sorted = all
    .map((r, k) => ({ r, k }))
    .sort((a, b) => (a.r.on < b.r.on ? -1 : a.r.on > b.r.on ? 1 : a.k - b.k))
    .map((x) => x.r);
  return { ...group, curve: sorted.slice(-CURVE_KEPT) };
}

/**
 * Whether `withReading` keeps `reading`: false when the group already keeps
 * CURVE_KEPT readings, all dated after it, so it would sort first and drop
 * off at once. The page and set_curve refuse such a reading (CURVE_TOO_OLD)
 * rather than say it was saved.
 */
export function readingKept(group: AdkarGroup, reading: ChangeCurveReading): boolean {
  return (withReading(group, reading).curve ?? []).some((r) => r.id === reading.id);
}

/** The group without one reading (unchanged when it isn't there). */
export function withoutReading(group: AdkarGroup, id: string): AdkarGroup {
  const curve = (group.curve ?? []).filter((r) => r.id !== id);
  const next: AdkarGroup = { ...group, curve };
  if (curve.length === 0) delete next.curve;
  return next;
}

/** The initiative with one group changed by `fn` (unchanged when the group isn't there). */
export function withGroup(
  i: AdkarInitiative,
  groupId: string,
  fn: (g: AdkarGroup) => AdkarGroup
): AdkarInitiative {
  return { ...i, groups: (i.groups ?? []).map((g) => (g.id === groupId ? fn(g) : g)) };
}

/** The most picked stage, ties going to the earlier stage; null when nobody picked. */
export function stageFromCounts(counts: readonly number[]): ChangeCurveStage | null {
  let best = -1;
  let at = -1;
  CHANGE_CURVE_STAGES.forEach((_, k) => {
    const n = counts[k] ?? 0;
    if (n > best) {
      best = n;
      at = k;
    }
  });
  return best > 0 ? CHANGE_CURVE_STAGES[at] : null;
}

/** `text` cut to `max`, with "…" when it was longer. */
function cut(text: string, max: number): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, Math.max(0, max - 1)).trimEnd()}…` : one;
}

/**
 * The single-choice sheet Quick Vote's room asks: the seven stages, in
 * order, each with its hint, the stage ids as option ids.
 */
export function curveSheet(change: string): ChoiceSheet {
  const frame = (name: string) => `Where are you now with “${name}”?`;
  const room = TITLE_MAX - frame("").length;
  return {
    id: CURVE_SHEET_ID,
    title: frame(cut(change, room)),
    mode: "single",
    limit: 1,
    options: CHANGE_CURVE_STAGES.map((s) => ({ id: s, text: CURVE_LABEL[s], hint: CURVE_HINT[s] })),
  };
}

/**
 * A room's (or counted slips') totals as a reading: the counts per stage,
 * how many answered, and the most picked stage. Null when the result isn't
 * this sheet's or nobody picked anything.
 */
export function readingFromRoom(
  result: ChoiceRoundResult,
  id: string,
  on: string
): ChangeCurveReading | null {
  if (result.sheetId !== CURVE_SHEET_ID) return null;
  const byId = new Map(result.options.map((o) => [o.id, o.total]));
  const counts = CHANGE_CURVE_STAGES.map((s) => {
    const n = byId.get(s) ?? 0;
    return Number.isInteger(n) && n > 0 ? n : 0;
  });
  const stage = stageFromCounts(counts);
  const day = cleanDay(on);
  if (!stage || !day) return null;
  return {
    id,
    stage,
    on: day,
    source: "room",
    counts,
    answers: Math.max(0, Math.floor(result.ballots)),
  };
}

/** "Pushing back on 12 Nov 2026" for one reading. */
export const readingText = (r: ChangeCurveReading): string =>
  `${CURVE_LABEL[r.stage]} on ${dayText(r.on)}`;

/** "Support: Pushing back on 12 Nov 2026, Frustrated on 26 Nov 2026", or "Support: no readings yet". */
export function curveText(
  groupName: string,
  curve: readonly ChangeCurveReading[] | undefined
): string {
  const list = curve ?? [];
  return list.length === 0
    ? `${groupName}: no readings yet`
    : `${groupName}: ${list.map(readingText).join(", ")}`;
}

/** The picture's text: a sentence, and a table of the readings (the text alternative). */
export function curveChartText(
  groupName: string,
  curve: readonly ChangeCurveReading[] | undefined
): ChartText {
  const list = curve ?? [];
  return {
    summary: curveText(groupName, list),
    table: {
      columns: ["Day", "Where they were", "From"],
      rows: list.map((r) => [
        dayText(r.on),
        CURVE_LABEL[r.stage],
        r.source === "room"
          ? `${r.answers ?? 0} ${r.answers === 1 ? "answer" : "answers"}`
          : "Typed",
      ]),
      caption: `${groupName} on the change curve`,
    },
  };
}
