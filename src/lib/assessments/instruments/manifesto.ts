/**
 * Team Assessments' "Manifesto check" (the tools plan's P3.1): one
 * statement of ours for each of the four values and twelve principles of
 * the Manifesto for Agile Software Development. The Manifesto is quoted
 * nowhere (it may be copied only in full, with its notice): each statement
 * keeps to the meaning of its line, never its wording or clause order, and
 * the credit links to it. Results wait for 3 answers.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { TRUE_5, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "values",
    label: "The four values",
    about: "How far the team lives the Manifesto's four values.",
    bands: teamBands(
      TRUE_5,
      ["Take the lowest value statement and agree one change that would move it.", "retro"],
      ["Read the Manifesto together and say which value you find hardest, and why.", "scrum-guide"]
    ),
  },
  {
    id: "principles",
    label: "The twelve principles",
    about: "How far the team lives the twelve principles behind the Manifesto.",
    bands: teamBands(
      TRUE_5,
      ["Take the two lowest principles to the next retro.", "retro"],
      ["Choose one principle to practise on purpose this sprint."]
    ),
  },
];

const ITEMS = [
  ...statements("values", [
    "When something's unclear, we talk it through rather than reach for a rule or a system.",
    "We'd rather show something that works than write more about it.",
    "We treat our customers as partners, not as the other side of a deal.",
    "When things change, we change the plan instead of defending it.",
  ]),
  ...statements("principles", [
    "People who use our work get something useful from us early and often.",
    "If a customer changes their mind late on, we see a chance to build something better.",
    "Working pieces reach users every few weeks, not every few months.",
    "Someone who knows the business works alongside us most days.",
    "We give people who care about the work what they need, then step back.",
    "When it matters, we talk face to face or on a call rather than in long threads.",
    "We judge progress by what works, not by documents or percentages.",
    "We work at a pace we could keep up for years.",
    "We look after code quality and design, because it keeps us able to change course.",
    "We look for the simplest way and leave out work nobody needs.",
    "Our designs and requirements take shape inside the team, not handed down to it.",
    "Every few weeks we make time to look at how we work, and change something.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "manifesto",
  version: 1,
  toolId: "team-assessments",
  name: "Manifesto check",
  about:
    "One statement of ours for each of the four values and twelve principles of the Manifesto for Agile Software Development.",
  useWhen: "You want to talk about why you work the way you do, not only how.",
  time: "8 minutes",
  family: "Scrum",
  respondent: "team",
  credit: {
    text: "One statement of ours for each value and principle of the Manifesto for Agile Software Development (2001).",
    url: "https://agilemanifesto.org/",
  },
  scale: TRUE_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  minResponses: 3,
};
