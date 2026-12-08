/**
 * Team Assessments' "Team dynamics" check (the tools plan's P3.1): four
 * things research on effective teams keeps finding, each scored on its
 * own. Sensitive: results wait for 5 answers and counts come from paper
 * only. Every statement, label and move is our own.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_5, rev, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "depend",
    label: "Dependability",
    about: "People do what they say, on time and to the standard agreed.",
    bands: teamBands(
      AGREE_5,
      ["Make each commitment visible: every item on the board has one owner and a next step."],
      ["At the Daily Scrum, say out loud when something you promised is going to slip."]
    ),
  },
  {
    id: "clarity",
    label: "Structure and clarity",
    about: "Everyone knows the goals, their part in them, and how decisions get made.",
    bands: teamBands(
      AGREE_5,
      ["Map who decides what for your main decisions.", "raci"],
      [
        "Write the Sprint Goal where everyone sees it, and check it at each Daily Scrum.",
        "sprint-goal",
      ]
    ),
  },
  {
    id: "meaning",
    label: "Meaning",
    about: "The work matters to the people doing it.",
    bands: teamBands(
      AGREE_5,
      [
        "In your next one-on-ones, ask each person which part of the work they care about most.",
        "one-on-one",
      ],
      ["Let people take on work that stretches them, and say why it matters.", "skills-matrix"]
    ),
  },
  {
    id: "impact",
    label: "Impact",
    about: "The team sees the difference its work makes, and for whom.",
    bands: teamBands(
      AGREE_5,
      ["Invite one real user to the next Sprint Review."],
      ["End each Sprint Review with one thing you learned about how your work is used."]
    ),
  },
];

const ITEMS = [
  ...statements("depend", [
    "When one of us takes on a task, the rest of us can stop worrying about it.",
    'We finish work to the standard we agreed, not just to "done enough".',
    rev("Work often stalls because someone didn't do what they said they would."),
  ]),
  ...statements("clarity", [
    "Each of us knows what the team expects from us this sprint.",
    "We know how decisions get made here, and who makes which ones.",
    "Our goals are written down where the whole team can find them.",
  ]),
  ...statements("meaning", [
    "I care about what this team is working on, not only about getting it done.",
    "Most days I can see why my part of the work is worth doing.",
    "This team's work helps me grow in ways I want to.",
  ]),
  ...statements("impact", [
    "We hear back from the people who use what we make.",
    "I could tell a newcomer what difference our last release made, and for whom.",
    "We see the results of our work within weeks, not months.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "team-dynamics",
  version: 1,
  toolId: "team-assessments",
  name: "Team dynamics",
  about:
    "Four things research on effective teams keeps finding: people you can depend on, clear goals and roles, work that matters to you, and work that makes a difference.",
  useWhen: "You want a broad look at what helps this team work well.",
  time: "10 minutes",
  family: "Team effectiveness",
  respondent: "team",
  credit: {
    text: "Inspired by Google's Project Aristotle findings on what makes teams effective. The statements are our own.",
  },
  scale: AGREE_5,
  dimensions: DIMENSIONS,
  items: roundRobin(
    DIMENSIONS.map((d) => d.id),
    ITEMS
  ),
  scoring: { kind: "mean" },
  minResponses: 5,
  sensitive: true,
};
