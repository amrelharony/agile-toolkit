/**
 * Team Assessments' "Team stage" check (the tools plan's P3.1): four stages
 * many teams move through, read as a profile (the stage that sounds most
 * like the team now; teams move back as well as forward). Sensitive:
 * results wait for 5 answers and counts come from paper only. The fifth
 * stage (adjourning) is left out. Every statement and move is our own.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_5, roundRobin, stageBands, statements } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "forming",
    label: "Forming",
    about: "People are polite, still learning each other's strengths, and looking to a leader.",
    bands: stageBands(
      AGREE_5,
      [
        "When someone joins, give them a proper start: the purpose, the roles and how you work.",
        "kickoff",
      ],
      ["Run a kickoff: agree the purpose, the roles and how you'll work together.", "kickoff"]
    ),
  },
  {
    id: "storming",
    label: "Storming",
    about: "People clash over roles, goals and how to work, and the tension is in the open.",
    bands: stageBands(
      AGREE_5,
      [
        "Check that calm isn't hiding disagreement: ask everyone for one concern at the next retro.",
        "retro",
      ],
      ["Name the disagreement in the open, and agree how the team will decide it.", "decision-log"]
    ),
  },
  {
    id: "norming",
    label: "Norming",
    about: "Ways of working are agreed and kept, and the team settles its own disagreements.",
    bands: stageBands(
      AGREE_5,
      ["Agree three ways of working and write them down.", "working-agreement"],
      [
        "Review your agreements once a quarter and drop the ones you no longer need.",
        "working-agreement",
      ]
    ),
  },
  {
    id: "performing",
    label: "Performing",
    about: "The team handles surprises, decides for itself and spends its energy on the work.",
    bands: stageBands(
      AGREE_5,
      ["Pick one decision the team can make on its own this sprint, and make it."],
      ["Show another team how you work.", "community-of-practice"]
    ),
  },
];

const ITEMS = [
  ...statements("forming", [
    "We're still finding out what each of us is good at.",
    "We're polite with each other and slow to disagree.",
    "We look to one person to tell us what to do next.",
  ]),
  ...statements("storming", [
    "We clash over roles, priorities or how to work.",
    "Some of us push back on the goal or on how we're led.",
    "Meetings often end with tension still in the room.",
  ]),
  ...statements("norming", [
    "We've agreed how we work, and most of us stick to it.",
    "We settle disagreements ourselves, without anyone stepping in.",
    "Asking each other for help is normal here.",
  ]),
  ...statements("performing", [
    "We handle surprises without stopping to reorganise.",
    "We decide most things ourselves and check in only when we need to.",
    "We spend more energy on the work than on how we get along.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "team-stage",
  version: 1,
  toolId: "team-assessments",
  name: "Team stage",
  about:
    "Four stages many teams move through: forming, storming, norming and performing. It shows which one sounds most like your team now. Teams move back as well as forward.",
  useWhen: "A team is new, has changed, or feels stuck in friction.",
  time: "8 minutes",
  family: "Team stage",
  respondent: "team",
  credit: { text: "After Bruce Tuckman's stages of group development (1965)." },
  scale: AGREE_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "profile" },
  minResponses: 5,
  sensitive: true,
};
