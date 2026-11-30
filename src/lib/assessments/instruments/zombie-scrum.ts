/**
 * Team Assessments' "Zombie Scrum check" (the tools plan's P3.1): four
 * signs of life in a team's Scrum, answered by the team. Results wait for
 * 3 answers. The area names (ZOMBIE_DIMENSIONS, shared with the
 * stakeholders' set) and the statements are our own; no survey's items or
 * the book's headings are used.
 */

import type { AssessmentInstrument } from "../types";
import { TRUE_5, ZOMBIE_DIMENSIONS, rev, roundRobin, statements } from "./team-common";

const ITEMS = [
  ...statements("needs", [
    "We talk with people who use our product at least once a sprint.",
    "We can say what problem this sprint's work solves, and for whom.",
    "Stakeholders come to our Sprint Review because it's worth their time.",
    rev("We mostly build what's on the list, whether or not anyone still needs it."),
  ]),
  ...statements("release", [
    "Something we finished reaches real users every sprint.",
    "Our Definition of Done means the work could go live.",
    "Little of our work sits finished but not released.",
    rev("Releasing is a big, risky event for us."),
  ]),
  ...statements("learning", [
    "Our retros lead to changes we can actually see.",
    "We try small experiments to work better, and check whether they helped.",
    "We fix the things that slow us down, instead of working around them.",
    rev("The same problems come up in retro after retro."),
  ]),
  ...statements("autonomy", [
    "We decide how to do our work without waiting to be told.",
    "We clear our own blockers, or know who to ask.",
    "Each of us picks up work outside our speciality when the team needs it.",
    rev("We wait for a manager to decide things we could decide ourselves."),
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "zombie-scrum",
  version: 1,
  toolId: "team-assessments",
  name: "Zombie Scrum check",
  about:
    "Signs of life in your Scrum: meeting real needs, getting work to users, learning as you go and running your own work. Zombie Scrum looks like Scrum, without the life.",
  useWhen: "Scrum feels like going through the motions.",
  time: "8 minutes",
  family: "Scrum",
  respondent: "team",
  credit: {
    text: "Inspired by The Zombie Scrum Survival Guide by Johannes Schartau, Christiaan Verwijs and Barry Overeem. The area names and statements are our own.",
    url: "https://zombiescrum.org/",
  },
  scale: TRUE_5,
  dimensions: ZOMBIE_DIMENSIONS,
  items: roundRobin(
    ZOMBIE_DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  minResponses: 3,
};
