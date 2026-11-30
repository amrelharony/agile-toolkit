/**
 * Team Assessments' "Five layers of teamwork" check (the tools plan's
 * P3.1): five layers that build on each other, from trust at the base to
 * results at the top, read as a ladder (the first layer under 3.5 is where
 * to start). Sensitive: its statements can point at one person in a small
 * team, so results wait for 5 answers and counts come from paper only.
 * Every statement, label and move is our own.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_5, rev, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "trust",
    label: "Trust",
    about: "People can admit mistakes and gaps without fear of looking weak.",
    bands: teamBands(
      AGREE_5,
      [
        "Start the next retro with each person naming one thing they got wrong this sprint and what it taught them.",
        "retro",
      ],
      [
        "Agree one rule for asking for help, and add it to your Working Agreement.",
        "working-agreement",
      ]
    ),
  },
  {
    id: "debate",
    label: "Open debate",
    about: "Disagreement about ideas happens in the room, and it makes decisions better.",
    bands: teamBands(
      AGREE_5,
      [
        "Before the next big decision, hear every view in turn, with a structure such as 1-2-4-All.",
        "liberating-structures",
      ],
      ["Ask one person to argue the other side of the next decision, and thank them for it."]
    ),
  },
  {
    id: "commit",
    label: "Commitment",
    about: "Once decided, everyone backs the decision, including those who argued against it.",
    bands: teamBands(
      AGREE_5,
      ["End each decision with who does what by when, and write it down.", "decision-log"],
      [
        "Close Sprint Planning by asking each person whether they can back the Sprint Goal.",
        "sprint-goal",
      ]
    ),
  },
  {
    id: "account",
    label: "Holding each other to account",
    about: "Teammates raise slipping work or behaviour with each other, kindly and directly.",
    bands: teamBands(
      AGREE_5,
      [
        "Agree how you'll tell each other when something slips, and add it to your Working Agreement.",
        "working-agreement",
      ],
      [
        "Each give one piece of feedback this sprint, about the work and not the person.",
        "feedback-studio",
      ]
    ),
  },
  {
    id: "results",
    label: "Team results",
    about: "The team's goal comes before anyone's own credit or area.",
    bands: teamBands(
      AGREE_5,
      [
        "Look at the Sprint Goal first at every Daily Scrum, and check progress against it.",
        "sprint-goal",
      ],
      [
        "At the Sprint Review, celebrate what the team achieved together, not who did what.",
        "kudos",
      ]
    ),
  },
];

const ITEMS = [
  ...statements("trust", [
    'I can say "I don\'t know" or "I got that wrong" here without losing face.',
    "When a teammate does something I don't understand, I assume they had a good reason.",
    rev("Some of us hide it when we're struggling, so we don't look weak."),
  ]),
  ...statements("debate", [
    "We argue about ideas in the open, and our decisions are better for it.",
    "We raise awkward issues while we're together, not afterwards in side chats.",
    rev("We go quiet to keep the peace, even when we disagree."),
  ]),
  ...statements("commit", [
    "Once we decide, we all back it, including those who argued for something else.",
    "After a discussion, any of us could say what we decided and who does what.",
    rev("Decisions get reopened again and again because nobody really agreed."),
  ]),
  ...statements("account", [
    "If a teammate's work is slipping, someone on the team tells them, kindly and directly.",
    "We hold each other to what we agreed, without waiting for a manager to step in.",
    rev("Problems with how someone works get talked about behind their back."),
  ]),
  ...statements("results", [
    "The team's goal matters more to each of us than our own credit.",
    "When we miss a team goal, we notice and talk about it.",
    "We put our own tasks aside to help the team finish what matters most.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "five-layers",
  version: 1,
  toolId: "team-assessments",
  name: "Five layers of teamwork",
  about:
    "Five layers that build on each other, from trust at the base to results at the top. Start where the first layer gives way.",
  useWhen: "The team gets along but avoids hard talks, or decisions don't stick.",
  time: "10 minutes",
  family: "Team effectiveness",
  respondent: "team",
  credit: {
    text: "Inspired by Patrick Lencioni's The Five Dysfunctions of a Team. The statements are our own.",
  },
  scale: AGREE_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "ladder", at: 3.5, mode: "unbroken" },
  minResponses: 5,
  sensitive: true,
};
