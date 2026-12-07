/**
 * A workshop run's live votes (P3.8 a2): what a section asks the room on
 * Quick Vote's room, borrowed as PI Planning's confidence vote does, and how
 * the round's totals come back into the run.
 *
 * - dots (the Lightning Decision Jam's problems and ideas): a choice round
 *   in dot mode over up to 12 of the section's lines, each person spreading
 *   the section's dots; each line's total becomes its votes.
 * - colour (How-Now-Wow's ideas): a scale round, the ideas as questions on
 *   three points, Now, How and Wow; each idea keeps the three counts and
 *   takes its most-voted colour.
 * - strength (Force Field's forces) and rating (STAR's qualities): a scale
 *   round from 1 to 5; each line takes the rounded mean.
 *
 * Every option and question id is the line's own id, so results map back
 * by id, never by text; a line deleted while the room ran is skipped. Text
 * is cut to the room's caps. Pure: no store, no React.
 */

import type { ChoiceRoundResult, ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { VOTE_LIMITS, type Questionnaire, type VoteScale } from "@/lib/realtime/vote-room/protocol";
import type { WorkshopColour, WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import {
  captureFormat,
  captureSection,
  type LsCaptureSectionDef,
  type LsVoteRoom,
} from "./capture";
import {
  RUN_SCALE_MAX,
  RUN_VOTES_MAX,
  colourFromVotes,
  itemsOf,
  oneLine,
  withItemPatch,
} from "./runs";

/** The most lines a dots round offers (the room's option cap). */
export const DOTS_OPTIONS_MAX = VOTE_LIMITS.maxChoiceOptions;
/** The most lines a scale round asks about (the room's question cap). */
export const SCALE_QUESTIONS_MAX = VOTE_LIMITS.maxQuestions;

/** What each kind of room is called on its button and in the round's title. */
export const VOTE_ROOM_NAME: Record<LsVoteRoom, string> = {
  dots: "Dot-vote",
  colour: "Now, How or Wow",
  strength: "Rate the forces",
  rating: "Rate the qualities",
};

/** One line, cut to `max` with "…" when it was longer. */
function cut(text: string, max: number): string {
  const t = oneLine(text);
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

/** A sheet or questionnaire id for a run's section: "ls:<section>:<run>", at most 64 characters. */
export function roomSheetId(runId: string, sectionId: string): string {
  return cutText(`ls:${sectionId}:${runId}`, VOTE_LIMITS.maxIdChars);
}

/** The round's title: the section and the run, cut to the room's title cap. */
function roundTitle(run: WorkshopRun, def: LsCaptureSectionDef): string {
  return cut(`${def.label}: ${run.title}`, VOTE_LIMITS.maxTitleChars);
}

/** A section's lines with words, in order. */
const linesOf = (run: WorkshopRun, sectionId: string): WorkshopRunItem[] =>
  itemsOf(run, sectionId).filter((i) => oneLine(i.text));

/** The lines a dots round offers by default: the most votes first, then in order, at most 12. */
export function defaultDotsPick(run: WorkshopRun, sectionId: string): string[] {
  return linesOf(run, sectionId)
    .map((item, at) => ({ item, at }))
    .sort((a, b) => (b.item.votes ?? 0) - (a.item.votes ?? 0) || a.at - b.at)
    .slice(0, DOTS_OPTIONS_MAX)
    .map(({ item }) => item.id);
}

/**
 * The dots round for a section: the picked lines (in the section's order,
 * at most 12), each person spreading the section's dots. Null with fewer
 * than two lines picked, or for a section without dots.
 */
export function dotsSheet(
  run: WorkshopRun,
  sectionId: string,
  picked: readonly string[]
): ChoiceSheet | null {
  const format = captureFormat(run.structureId);
  const def = format ? captureSection(format, sectionId) : undefined;
  if (!def?.dots) return null;
  const want = new Set(picked);
  const options = linesOf(run, sectionId)
    .filter((i) => want.has(i.id))
    .slice(0, DOTS_OPTIONS_MAX)
    .map((i) => ({ id: i.id, text: cut(i.text, VOTE_LIMITS.maxOptionChars) }));
  if (options.length < 2) return null;
  return {
    id: roomSheetId(run.id, sectionId),
    title: roundTitle(run, def),
    mode: "dots",
    limit: Math.min(def.dots, VOTE_LIMITS.maxDots),
    options,
  };
}

/** How-Now-Wow's three points, with what each means, in the room's order (index = colour). */
export const COLOUR_SCALE: VoteScale = {
  id: "ls-colour",
  points: [
    { value: 1, label: "Now: familiar and easy" },
    { value: 2, label: "How: bold, not doable yet" },
    { value: 3, label: "Wow: bold and doable" },
  ],
};
const COLOUR_ORDER: readonly WorkshopColour[] = ["now", "how", "wow"];

/** Force Field's and STAR's 1 to 5. */
export const STRENGTH_SCALE: VoteScale = {
  id: "ls-strength",
  points: [
    { value: 1, label: "1 · Weak" },
    { value: 2, label: "2" },
    { value: 3, label: "3" },
    { value: 4, label: "4" },
    { value: 5, label: "5 · Strong" },
  ],
};

/**
 * The scale round for a section (colour, strength or rating): its lines as
 * questions (at most 32), on the kind's scale. Null with no line to ask
 * about, or when the section offers no such room.
 */
export function scaleQuestionnaire(
  run: WorkshopRun,
  sectionId: string,
  kind: Exclude<LsVoteRoom, "dots">
): Questionnaire | null {
  const format = captureFormat(run.structureId);
  const def = format ? captureSection(format, sectionId) : undefined;
  if (!def || !(def.rooms ?? []).includes(kind)) return null;
  const questions = linesOf(run, sectionId)
    .slice(0, SCALE_QUESTIONS_MAX)
    .map((i) => ({ id: i.id, text: cut(i.text, VOTE_LIMITS.maxQuestionChars) }));
  if (questions.length === 0) return null;
  return {
    id: roomSheetId(run.id, sectionId),
    title: roundTitle(run, def),
    scale: kind === "colour" ? COLOUR_SCALE : STRENGTH_SCALE,
    questions,
  };
}

/** What saving a round changed: lines updated, and lines left as they were (withheld, or gone). */
export interface RoomSave {
  run: WorkshopRun;
  updated: number;
  skipped: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * A dots round's totals written into the section's votes, stamped `now`:
 * each option's total on the line with its id. Lines not on the sheet keep
 * their votes; a line deleted since is skipped.
 */
export function withDotsResult(
  run: WorkshopRun,
  sectionId: string,
  result: Pick<ChoiceRoundResult, "options">,
  now: string
): RoomSave {
  let next = run;
  let updated = 0;
  let skipped = 0;
  const ids = new Set(itemsOf(run, sectionId).map((i) => i.id));
  for (const o of result.options) {
    if (!ids.has(o.id)) {
      skipped++;
      continue;
    }
    const votes = clamp(Math.round(o.total), 0, RUN_VOTES_MAX);
    next = withItemPatch(next, o.id, (i) => ({ ...i, votes }), now);
    updated++;
  }
  return { run: next, updated, skipped };
}

/** The mean of a question's distribution on `scale`, or null when nobody answered. */
function meanOf(scale: VoteScale, distribution: readonly number[]): number | null {
  let n = 0;
  let sum = 0;
  distribution.forEach((count, i) => {
    const point = scale.points[i];
    if (!point) return;
    n += count;
    sum += count * point.value;
  });
  return n > 0 ? sum / n : null;
}

/**
 * A scale round's totals written into the section, stamped `now`: for
 * colour, each idea's three counts and its most-voted colour (the tie rule
 * of `colourFromVotes`); for strength and rating, the rounded mean, 1 to 5.
 * A question withheld (fewer answers than the room's floor) or whose line
 * was deleted is skipped, and its line keeps its marks.
 */
export function withScaleResult(
  run: WorkshopRun,
  sectionId: string,
  kind: Exclude<LsVoteRoom, "dots">,
  result: Pick<VoteRoundResult, "questions" | "scale">,
  now: string
): RoomSave {
  let next = run;
  let updated = 0;
  let skipped = 0;
  const ids = new Set(itemsOf(run, sectionId).map((i) => i.id));
  for (const q of result.questions) {
    const dist = q.distribution;
    if (!ids.has(q.id) || !dist) {
      skipped++;
      continue;
    }
    if (kind === "colour") {
      const counts = COLOUR_ORDER.map((_, i) => clamp(dist[i] ?? 0, 0, RUN_VOTES_MAX)) as [
        number,
        number,
        number,
      ];
      const colour = colourFromVotes(counts);
      next = withItemPatch(
        next,
        q.id,
        (i) => ({ ...i, colourVotes: counts, ...(colour ? { colour } : {}) }),
        now
      );
      updated++;
      continue;
    }
    const mean = meanOf(result.scale, dist);
    if (mean === null) {
      skipped++;
      continue;
    }
    const strength = clamp(Math.round(mean), 1, RUN_SCALE_MAX);
    next = withItemPatch(next, q.id, (i) => ({ ...i, strength }), now);
    updated++;
  }
  return { run: next, updated, skipped };
}
