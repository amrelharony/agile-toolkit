/**
 * Team Assessments' "Zombie Scrum check: stakeholders" (the tools plan's
 * P3.1b): a shorter set about what stakeholders see from outside the team,
 * on the same four areas as the team's own set (ZOMBIE_DIMENSIONS), so the
 * two rounds can be paired and read side by side. Every statement is
 * optional (a stakeholder may not know), and results wait for 3 answers.
 *
 * Not a card of its own in the picker (`listed: false`): it is reached from
 * the Zombie Scrum check's "Who answers" toggle. The area names and the
 * statements are our own; no survey's items or the book's headings are
 * used.
 */

import type { AssessmentInstrument } from "../types";
import { TRUE_5, ZOMBIE_DIMENSIONS, roundRobin, statements } from "./team-common";

/** Stakeholders' statements: ids `<dimension>-s<n>`, every one optional. */
const outside = (dimension: string, texts: readonly string[]) =>
  statements(dimension, texts, { prefix: "s", optional: true });

const ITEMS = [
  ...outside("needs", [
    "This team understands what I need from the product.",
    "Coming to the team's Sprint Review is worth my time.",
  ]),
  ...outside("release", [
    "I get to try new things from this team often.",
    "When I ask for a change, I see it soon.",
  ]),
  ...outside("learning", [
    "This team gets noticeably better at what it does over time.",
    "The team tells me what it's changing and why.",
  ]),
  ...outside("autonomy", [
    "I can talk to the team directly, without going through a manager.",
    "The team sorts out its own problems before they reach me.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "zombie-scrum-outside",
  version: 1,
  toolId: "team-assessments",
  name: "Zombie Scrum check: stakeholders",
  about:
    "A shorter set for stakeholders about what they see from outside the team. Pair it with the team's round to see where the views differ.",
  useWhen: "At a Sprint Review, or when stakeholders and the team see things differently.",
  time: "4 minutes",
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
  listed: false,
};
