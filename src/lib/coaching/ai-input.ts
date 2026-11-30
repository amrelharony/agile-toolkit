/**
 * What Coaching Studio's Talk it through sends to Amr's AI, built here from
 * a session about your own situation and the talk so far, so the schema
 * never refuses it. Every text goes through the same three steps, in a
 * fixed order (what's going on, then the turns, then the new answer, then
 * the words to ask about), so a name keeps its stand-in for the whole talk:
 *   1. team-list names become "Teammate A", "Teammate B" and so on
 *      (lib/coaching/names);
 *   2. the emails and phone numbers redactPii spots are taken out;
 *   3. each text is cut to its cap, since a stand-in can be longer than the
 *      name it replaced.
 * The map from stand-ins back to names comes back with the input: the page
 * puts the names back in what it shows and keeps, and forgets the map.
 *
 * Only a session about your own situation has a talk: nothing here reads a
 * session with someone you coach. The practice's inputs are built in
 * lib/coaching/practice, so the talk never loads the practice's tasks.
 *
 * Pure: no React, no store.
 */

import {
  COACH_TALK_MAX,
  firstStep,
  isModelStep,
  type NextQuestionInput,
  type SumUpInput,
} from "@/lib/ai/tasks/coaching-studio.lite";
import type { AiSource } from "@/lib/ai/task-types";
import type { CoachingSession, TeamMember } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { redactPii } from "@/lib/utils/redact-pii";
import { swapTeamNames } from "./names";
import { situationById } from "./situations";

/** The team list as the name swap reads it. */
export type Roster = readonly Pick<TeamMember, "id" | "name">[];

/** One turn of Talk it through: a question (from Amr or the guide) or your answer. */
export interface CoachTurn {
  role: "coach" | "me";
  text: string;
  /** The guide's step the question was on (an answer: the step it answers). */
  step?: string;
  /** A question's source: Amr's AI or the guide. */
  source?: AiSource;
}

/** Stand-ins back to the names they replaced, for one request. */
export type NameMap = Record<string, string>;

/**
 * Texts ready to send: names swapped in this order, then emails and phone
 * numbers taken out, then each cut to its own cap (trimmed).
 */
export function sendable(
  fields: readonly { text: string; max: number }[],
  roster: Roster
): { texts: string[]; map: NameMap } {
  const { texts, map } = swapTeamNames(
    fields.map((f) => f.text ?? ""),
    roster
  );
  return {
    texts: texts.map((t, i) => cutText(redactPii(t).trim(), fields[i].max).trim()),
    map,
  };
}

/** The last turn is a question still waiting for its answer. */
export const awaitingAnswer = (turns: readonly CoachTurn[]): boolean =>
  turns.length > 0 && turns[turns.length - 1].role === "coach";

/** How many questions the talk has asked. */
export const questionsAsked = (turns: readonly CoachTurn[]): number =>
  turns.filter((t) => t.role === "coach").length;

/**
 * The talk's turns with the typed answer added (only while a question waits
 * for it, and only when there are words), as the next request sends them.
 */
export function turnsWithAnswer(turns: readonly CoachTurn[], answer: string): CoachTurn[] {
  const said = answer.trim();
  if (!said || !awaitingAnswer(turns)) return [...turns];
  const step = turns[turns.length - 1].step;
  return [...turns, { role: "me", text: said, ...(step ? { step } : {}) }];
}

/** A session's talk fields, cleaned the same way, in the same order. */
function talkFields(
  session: Pick<CoachingSession, "model" | "about" | "kind">,
  turns: readonly CoachTurn[],
  extra: readonly { text: string; max: number }[],
  roster: Roster
) {
  const recent = turns.slice(-COACH_TALK_MAX.turns);
  const { texts, map } = sendable(
    [
      { text: session.about ?? "", max: COACH_TALK_MAX.about },
      ...recent.map((t) => ({ text: t.text, max: COACH_TALK_MAX.turn })),
      ...extra,
    ],
    roster
  );
  const model = session.model;
  const sent = recent
    .map((t, i) => ({
      role: t.role,
      text: texts[i + 1],
      ...(isModelStep(model, t.step) ? { step: t.step } : {}),
    }))
    .filter((t) => t.text !== "");
  return {
    base: {
      model,
      ...(situationById(session.kind) ? { kind: session.kind } : {}),
      about: texts[0],
      turns: sent,
    },
    rest: texts.slice(recent.length + 1),
    map,
  };
}

/**
 * The next question's input: the session's model, starter and what's
 * going on, the step the talk is on (the model's first one to begin with),
 * the talk with the typed answer added, and for Clean Language the words
 * picked to ask about.
 */
export function coachTalkInputFor(
  session: Pick<CoachingSession, "model" | "about" | "kind">,
  talk: { step: string; turns: readonly CoachTurn[] } | null,
  answer: string,
  roster: Roster,
  focus = ""
): { input: NextQuestionInput; map: NameMap } {
  const model = session.model;
  const turns = turnsWithAnswer(talk?.turns ?? [], answer);
  const clean = model === "clean" && focus.trim() !== "";
  const { base, rest, map } = talkFields(
    session,
    turns,
    clean ? [{ text: focus, max: COACH_TALK_MAX.focus }] : [],
    roster
  );
  const step = talk && isModelStep(model, talk.step) ? talk.step : firstStep(model);
  return {
    input: { ...base, step, ...(clean && rest[0] ? { focus: rest[0] } : {}) },
    map,
  };
}

/** The sum-up's input: the same talk, with the typed answer added. */
export function coachSumUpInputFor(
  session: Pick<CoachingSession, "model" | "about" | "kind">,
  turns: readonly CoachTurn[],
  answer: string,
  roster: Roster
): { input: SumUpInput; map: NameMap } {
  const { base, map } = talkFields(session, turnsWithAnswer(turns, answer), [], roster);
  return { input: base, map };
}
