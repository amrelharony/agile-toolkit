/**
 * Team Assessments' "Levels of conflict" (the tools plan's P3.1b): five
 * levels a conflict can move through, from solving a problem to wanting
 * to harm, each with three signals a coach may see or hear. Answered by
 * one person alone (`respondent: "self"`), about the situation, never in a
 * room; it is read as a ladder from the top: the highest level whose
 * signals show at least "Now and then" is where the conflict has reached,
 * and one sign of harm seen often is enough
 * (lib/team-assessments/conflict.ts names those signals by id).
 *
 * Not `sensitive` in the engine's sense (that flag means a team check with
 * a floor of 5): its privacy rules are the tool's own (it never opens a
 * room, sends nothing, hides while presenting, and reaches Amr as its date
 * and level only). The level labels, signals and moves are our own words.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { SIGNAL_3, roundRobin, signalBands, statements } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "l1",
    label: "Level 1: Solving a problem",
    about: "People share what they know and stay on the problem.",
    bands: signalBands(SIGNAL_3, [
      "Keep it here: help the group agree the problem and the facts before it looks at solutions.",
    ]),
  },
  {
    id: "l2",
    label: "Level 2: Protecting ourselves",
    about: "People hold back, talk vaguely and check with allies first.",
    bands: signalBands(SIGNAL_3, [
      "Make it safe to speak plainly: meet people one to one and ask what worries them.",
      "one-on-one",
    ]),
  },
  {
    id: "l3",
    label: "Level 3: Trying to win",
    about: "Winning matters more than solving, and sides are forming.",
    bands: signalBands(SIGNAL_3, [
      "Meet each side alone first, and agree the facts before any joint talk.",
    ]),
  },
  {
    id: "l4",
    label: "Level 4: Taking sides for good",
    about: "Each side sees the other as the problem, and loyalty matters more than the work.",
    bands: signalBands(SIGNAL_3, [
      "Bring in someone neutral to help, and work on what both sides still need from the work.",
    ]),
  },
  {
    id: "l5",
    label: "Level 5: Out to harm",
    about: "Someone wants the other side hurt or gone, whatever it costs.",
    bands: signalBands(SIGNAL_3, [
      "Step in now: protect the people involved, and get help from a manager or HR today.",
    ]),
  },
];

const ITEMS = [
  ...statements("l1", [
    "People share what they know openly.",
    "Talk stays on the problem, not on who is to blame.",
    'People use specific facts, like "the build failed twice this week".',
  ]),
  ...statements("l2", [
    "People are careful with what they share and hold some things back.",
    'Talk turns vague, like "some people think" or "there\'s a feeling".',
    "People check with allies before they speak up.",
  ]),
  ...statements("l3", [
    "People talk about winning or losing the argument.",
    'Words like "always" and "never" come up about the other side.',
    "Small groups have formed around each side.",
  ]),
  ...statements("l4", [
    "People say the other side can't change and has to go or be overruled.",
    "Loyalty to one's side matters more than the work.",
    "Being right on principle matters more than solving the problem.",
  ]),
  ...statements("l5", [
    "Someone wants the other side hurt or out, whatever it costs the team.",
    "The sides no longer talk to each other, only about each other.",
    "Someone may leave, or be harmed, because of it.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "conflict-level",
  version: 1,
  toolId: "team-assessments",
  name: "Levels of conflict",
  about:
    "Five levels a conflict can move through, from solving a problem to wanting to harm. You answer alone, about what you see and hear.",
  useWhen: "A disagreement is heating up and you need to decide how to step in.",
  time: "5 minutes",
  family: "Coach only",
  respondent: "self",
  credit: {
    text: "After Speed B. Leas's five levels of conflict, as Lyssa Adkins uses them in Coaching Agile Teams. The labels, signals and moves are our own.",
  },
  scale: SIGNAL_3,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "ladder", at: 2, mode: "highest" },
  minResponses: 1,
};
