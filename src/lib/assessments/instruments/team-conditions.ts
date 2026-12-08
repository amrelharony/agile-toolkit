/**
 * Team Assessments' "Six team conditions" check (the tools plan's P3.1):
 * six conditions that make good teamwork more likely, each scored on its
 * own. Results wait for 3 answers. Every statement, label and move is our
 * own; none of a licensed survey's items is used.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_5, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "real",
    label: "A real team",
    about: "Clear membership, stable enough, and work that needs everyone.",
    bands: teamBands(
      AGREE_5,
      ["Agree who is on the team, and write it down where everyone can see it."],
      ["Check which work truly needs the whole team, and plan that work together."]
    ),
  },
  {
    id: "direction",
    label: "Clear direction",
    about: "A purpose that is clear, stretching and worth the effort.",
    bands: teamBands(
      AGREE_5,
      [
        "Write the team's purpose in one sentence together, then test this sprint's work against it.",
        "kickoff",
      ],
      ["Use the purpose to choose between two options at the next Sprint Planning.", "sprint-goal"]
    ),
  },
  {
    id: "structure",
    label: "Sound set-up",
    about: "The right size and mix of skills, and ways of working that help.",
    bands: teamBands(
      AGREE_5,
      ["Map the team's skills and gaps, and plan how to close one gap.", "skills-matrix"],
      ["Drop or shorten one meeting or rule that gets in the way.", "retro"]
    ),
  },
  {
    id: "context",
    label: "Support around the team",
    about: "The information, tools and recognition the team needs, without a fight.",
    bands: teamBands(
      AGREE_5,
      [
        "List what the team waits for from outside, and raise the worst one as an impediment.",
        "impediments",
      ],
      [
        "Thank another team or a manager for one piece of support, where others can see it.",
        "kudos",
      ]
    ),
  },
  {
    id: "coaching",
    label: "Good coaching",
    about: "Help with how the team works together, at the moments it's useful.",
    bands: teamBands(
      AGREE_5,
      [
        "Book a short look at how you work at the next start, midpoint or finish.",
        "coaching-studio",
      ],
      ["Ask for feedback on one meeting you run, and act on it.", "feedback-studio"]
    ),
  },
  {
    id: "people",
    label: "The right people",
    about: "People who work well with others and bring different views.",
    bands: teamBands(
      AGREE_5,
      ["Pair people across skills for one piece of work this sprint.", "skills-matrix"],
      ["In the next discussion, hear the quietest people first.", "liberating-structures"]
    ),
  },
];

const ITEMS = [
  ...statements("real", [
    "If each of us listed who is on this team, the lists would match.",
    "We need each other to get our main work done; none of us could do it alone.",
  ]),
  ...statements("direction", [
    "Our purpose is clear enough to help us choose between two good options.",
    "What we've been asked to achieve is a stretch, and worth the effort.",
  ]),
  ...statements("structure", [
    "We have the mix of skills we need, without too many or too few people.",
    "Our ways of working help us more than they get in the way.",
  ]),
  ...statements("context", [
    "We get the information, tools and training we need without a fight.",
    "Good team results are noticed and rewarded, not only individual ones.",
  ]),
  ...statements("coaching", [
    "Someone helps us look at how we work together, not only at the work.",
    "That help comes at useful moments: at the start, midway and when we finish something.",
  ]),
  ...statements("people", [
    "Each of us is good at working with others, not only on our own.",
    "We bring different backgrounds and views, and we make use of them.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "team-conditions",
  version: 1,
  toolId: "team-assessments",
  name: "Six team conditions",
  about:
    "Six conditions that make good teamwork more likely: a real team, a clear direction, a sound set-up, support around the team, good coaching and the right people.",
  useWhen: "You're forming a team, or a team struggles and you want to check how it's set up.",
  time: "8 minutes",
  family: "Team effectiveness",
  respondent: "team",
  credit: {
    text: "Inspired by J. Richard Hackman's conditions for team effectiveness. The statements are our own.",
  },
  scale: AGREE_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  minResponses: 3,
};
