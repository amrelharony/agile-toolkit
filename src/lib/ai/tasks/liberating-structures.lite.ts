/**
 * Liberating Structures & Workshops' AI tasks, the lite half pages import (no
 * zod; the defs, with their schemas, are `liberating-structures.ts` and load
 * on first AI use):
 *   - liberating-structures.invite: up to three ways to word a structure's
 *     question for what the group is meeting about, and an optional tip;
 *   - liberating-structures.reframe: a Lightning Decision Jam's top problems
 *     turned into "How might we" questions, one for each (P3.8 a2).
 *
 * The input is the structure's id (the server reads its name, purpose and
 * steps from the catalog), what it's for, what the person wrote about the
 * group and, when the People filter is set, how many will be there. At its
 * caps that is about 1,000 characters, about 3 KB in 3-byte text, far under
 * TOOL_AI_BODY_BUDGET (a golden test checks), so it needs no fitter.
 *
 * Without AI, `lsInviteFallback` answers: the card's own question with its
 * [bracket] filled by the goal (`inviteFrom`).
 */

import { lazyAiTask } from "../task-ref";
import { LS_INVITE_MAX, inviteFrom, lsStructure } from "@/lib/liberating-structures/catalog";
import { cutText } from "@/lib/utils/cut-text";
import type {
  LsInviteInput,
  LsInviteOutput,
  LsReframeInput,
  LsReframeOutput,
} from "./liberating-structures";
export type {
  LsInviteInput,
  LsInviteOutput,
  LsReframeInput,
  LsReframeOutput,
} from "./liberating-structures";

/** "What's it for?": the goal the question is about. */
export const LS_INVITE_GOAL_MAX = 300;
/** "About the group": optional, never stored. */
export const LS_INVITE_CONTEXT_MAX = 600;
export const LS_INVITE_PEOPLE_MIN = 2;
export const LS_INVITE_PEOPLE_MAX = 10_000;
/** What comes back: one to three questions, each a whole line a card can show. */
export const LS_INVITE_ITEMS_MAX = 3;
export const LS_INVITE_LINE_MIN = 10;
export const LS_INVITE_LINE_MAX = LS_INVITE_MAX;
export const LS_INVITE_TIP_MAX = 160;

/**
 * The question without AI: the structure's own, its [bracket] filled by the
 * goal. Throws for a structure the catalog doesn't have, so the button says
 * "Fill in the tool first" rather than answering with nothing.
 */
export const lsInviteFallback = ({ structureId, goal }: LsInviteInput): LsInviteOutput => {
  const structure = lsStructure(structureId);
  if (!structure) throw new Error(`Unknown structure: ${structureId}`);
  return { invitations: [inviteFrom(structure, goal)] };
};

export const lsInviteTask = lazyAiTask<LsInviteInput, LsInviteOutput>(
  {
    id: "liberating-structures.invite",
    toolId: "liberating-structures",
    fallback: lsInviteFallback,
  },
  () => import("./liberating-structures").then((m) => m.lsInviteTask)
);

/*
 * The reframe: the input is the run's top problems by votes, each with its
 * line id, without owners or anything else. At its caps (12 problems of 280
 * characters) that is about 4,100 characters, about 12.4 KB in 3-byte text,
 * far under TOOL_AI_BODY_BUDGET (a golden test checks), so it needs no
 * fitter. Each answer names the problem it reframes by id: the page drops an
 * id it didn't send (`reframesFor`).
 */

/** At most this many problems are sent (= the most a How might we section asks of). */
export const LS_REFRAME_PROBLEMS_MAX = 12;
/** A problem line's id, as the run's line ids go. */
export const LS_REFRAME_ID_MAX = 64;
/** A problem's text: a run's line (WORKSHOP_ITEM_MAX). */
export const LS_REFRAME_PROBLEM_MAX = 280;
/** An answer: one question, a whole line. */
export const LS_REFRAME_LINE_MIN = 10;
export const LS_REFRAME_LINE_MAX = 200;
/** The fallback quotes at most this much of a problem, so its line fits the answer's cap. */
export const LS_REFRAME_QUOTE_MAX = 120;

/** One line, trimmed. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Our own "How might we" template for one problem, quoting it cut to 120
 * characters (with "…" when it was longer), so the line is at most 183
 * characters: inside the answer's 200 and a run line's 280.
 */
export function hmwFrom(problem: string): string {
  const t = oneLine(problem);
  const quote =
    t.length > LS_REFRAME_QUOTE_MAX ? `${cutText(t, LS_REFRAME_QUOTE_MAX - 1).trimEnd()}…` : t;
  return `How might we change things so that “${quote}” stops getting in our way?`;
}

/**
 * The reframe without AI: one "How might we" question for each problem, in
 * the order sent. Throws on an input its schema refuses (no problems, more
 * than 12, an empty or over-long one), rather than answer with output the
 * schema refuses.
 */
export const lsReframeFallback = ({ problems }: LsReframeInput): LsReframeOutput => {
  if (problems.length < 1 || problems.length > LS_REFRAME_PROBLEMS_MAX) {
    throw new Error("Send 1 to 12 problems.");
  }
  return {
    reframes: problems.map((p) => {
      const text = oneLine(p.text);
      if (
        !text ||
        p.text.trim().length > LS_REFRAME_PROBLEM_MAX ||
        !p.id ||
        p.id.length > LS_REFRAME_ID_MAX
      ) {
        throw new Error("Each problem needs an id and 1 to 280 characters.");
      }
      return { id: p.id, text: hmwFrom(text) };
    }),
  };
};

/**
 * The answer's reframes for the problems that were sent, in the order sent,
 * each problem once: a reframe naming an id that wasn't sent (or one already
 * answered) is dropped.
 */
export function reframesFor(
  input: LsReframeInput,
  output: LsReframeOutput
): { id: string; text: string }[] {
  const sent = new Set(input.problems.map((p) => p.id));
  const seen = new Set<string>();
  const out: { id: string; text: string }[] = [];
  for (const r of output.reframes) {
    const text = oneLine(r.text);
    if (!sent.has(r.id) || seen.has(r.id) || !text) continue;
    seen.add(r.id);
    out.push({ id: r.id, text });
  }
  const order = new Map(input.problems.map((p, i) => [p.id, i]));
  return out.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

export const lsReframeTask = lazyAiTask<LsReframeInput, LsReframeOutput>(
  {
    id: "liberating-structures.reframe",
    toolId: "liberating-structures",
    fallback: lsReframeFallback,
  },
  () => import("./liberating-structures").then((m) => m.lsReframeTask)
);
