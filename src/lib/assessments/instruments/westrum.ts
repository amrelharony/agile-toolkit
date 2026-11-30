/**
 * Team Assessments' "Culture check" (the tools plan's P3.1): how
 * information moves where you work, one statement per area on a 7-point
 * scale, read as a whole against three culture bands (a rough guide of
 * ours, not a published cut-off). Sensitive: results wait for 5 answers
 * and counts come from paper only. Every statement, label and move is our
 * own; no survey's wording is used.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_7, CULTURE_BANDS, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "info",
    label: "Information flow",
    about: "People get what they need to know without chasing it.",
    bands: teamBands(
      AGREE_7,
      ["List three things people keep having to chase, and agree who shares each one."],
      ["Add a short 'what others should know' moment to the Daily Scrum."]
    ),
  },
  {
    id: "messengers",
    label: "Bad news",
    about: "People who bring bad news are thanked, not blamed.",
    bands: teamBands(
      AGREE_7,
      ["Thank the next person who raises a problem, in front of the team.", "kudos"],
      ["Start the next retro with 'What worried you this sprint?'", "retro"]
    ),
  },
  {
    id: "risks",
    label: "Shared risk",
    about: "When a risky call goes wrong, the team owns it together.",
    bands: teamBands(
      AGREE_7,
      ["Record risky decisions and who agreed them.", "decision-log"],
      ["Agree that the team, not one person, signs off risky changes.", "working-agreement"]
    ),
  },
  {
    id: "bridging",
    label: "Working across teams",
    about: "Working with other teams is normal, and people make time for it.",
    bands: teamBands(
      AGREE_7,
      ["Invite someone from a team you depend on to your next Sprint Review."],
      ["Set up a short, regular catch-up with the team you depend on most."]
    ),
  },
  {
    id: "failure",
    label: "Learning from failure",
    about: "When something goes wrong, the question is how, not who.",
    bands: teamBands(
      AGREE_7,
      ["Look at the last thing that went wrong without blame, and find its causes.", "root-cause"],
      ["Share one lesson from a failure with another team.", "community-of-practice"]
    ),
  },
  {
    id: "ideas",
    label: "New ideas",
    about: "A new idea gets a fair hearing, whoever it comes from.",
    bands: teamBands(
      AGREE_7,
      ["Give every new idea five minutes before anyone says why it won't work."],
      ["Try one small idea from someone new to the team this sprint.", "improve"]
    ),
  },
];

const ITEMS = [
  ...statements("info", [
    "When someone needs to know something to do their job, they hear it without having to chase it.",
  ]),
  ...statements("messengers", ["People who bring bad news are thanked, not blamed."]),
  ...statements("risks", ["When a risky call goes wrong, the whole team owns it, not one person."]),
  ...statements("bridging", [
    "Working across team lines is normal here, and people make time for it.",
  ]),
  ...statements("failure", ["When something goes wrong, we ask how it happened, not who did it."]),
  ...statements("ideas", ["A new idea gets a fair hearing, whoever it comes from."]),
];

export const instrument: AssessmentInstrument = {
  id: "westrum",
  version: 1,
  toolId: "team-assessments",
  name: "Culture check",
  about:
    "How information moves where you work, after Ron Westrum's three types of culture: power-oriented, rule-oriented and performance-oriented.",
  useWhen: "You're looking at why delivery is slow or risky, or beside your DORA numbers.",
  time: "5 minutes",
  family: "Culture",
  respondent: "team",
  credit: {
    text: "After Ron Westrum's types of organisational culture, as DORA's research uses them. The statements are our own.",
    url: "https://dora.dev/",
  },
  scale: AGREE_7,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  bands: CULTURE_BANDS,
  overall: true,
  scoring: { kind: "mean" },
  minResponses: 5,
  sensitive: true,
};
