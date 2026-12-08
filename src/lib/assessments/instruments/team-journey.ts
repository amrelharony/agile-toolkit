/**
 * Team Assessments' "Team journey" check (the tools plan's P3.1): seven
 * steps a team goes through, read as a ladder (an earlier step still open
 * tends to hold back the later ones). Sensitive: results wait for 5
 * answers and counts come from paper only. The step names, statements and
 * moves are our own.
 */

import type { AssessmentDimension, AssessmentInstrument } from "../types";
import { AGREE_5, roundRobin, statements, teamBands } from "./team-common";

const DIMENSIONS: readonly AssessmentDimension[] = [
  {
    id: "purpose",
    label: "Purpose",
    about: "Each person knows what they bring, and how the team's purpose fits their own goals.",
    bands: teamBands(
      AGREE_5,
      [
        "Ask each person to say what they bring to the team and what they hope to get from it.",
        "know-each-other",
      ],
      ["Link the team's purpose to each person's goals in your next one-on-ones.", "one-on-one"]
    ),
  },
  {
    id: "trust",
    label: "Trust",
    about: "People know each other well enough to rely on each other and to share unfinished work.",
    bands: teamBands(
      AGREE_5,
      [
        "Spend ten minutes at the next meeting on a getting-to-know-you question.",
        "know-each-other",
      ],
      ["Share one piece of unfinished work this week, and ask for early feedback."]
    ),
  },
  {
    id: "goals",
    label: "Goals",
    about: "Shared goals in words everyone would use, with a clear scope.",
    bands: teamBands(
      AGREE_5,
      ["Write the goal together, then list what's in and what's out.", "sprint-goal"],
      ["Test the next new request against the goal: in, out or later.", "refinement"]
    ),
  },
  {
    id: "commitment",
    label: "Commitment",
    about: "Time, money and people are agreed, and each person has said yes.",
    bands: teamBands(
      AGREE_5,
      ["Ask each person, out loud, whether they can commit to the plan, and listen to any no."],
      ["Agree what you'll stop doing to make room for the plan."]
    ),
  },
  {
    id: "doing",
    label: "Doing the work",
    about: "Owners, dates and a steady rhythm for planning and checking.",
    bands: teamBands(
      AGREE_5,
      ["Give every piece of work one owner and an agreed date.", "raci"],
      ["Fix a regular time to plan and to look back, and keep to it.", "retro"]
    ),
  },
  {
    id: "flow",
    label: "At our best",
    about: "The team often surprises itself, and adapts quickly without losing its way.",
    bands: teamBands(
      AGREE_5,
      ["Remove one thing that slows the team down every week.", "impediments"],
      ["At the next retro, ask what made the best day of this sprint.", "retro"]
    ),
  },
  {
    id: "renewal",
    label: "Renewal",
    about:
      "The team stops now and then to ask whether the work still makes sense, and resets after a change.",
    bands: teamBands(
      AGREE_5,
      [
        "When someone joins or leaves, hold a short reset of goals and ways of working.",
        "reteaming",
      ],
      ["Once a quarter, ask whether to keep doing this work, change it or stop.", "retro"]
    ),
  },
];

const ITEMS = [
  ...statements("purpose", [
    "I can say what this team needs from me in particular.",
    "I can see how this team's purpose fits with my own goals.",
  ]),
  ...statements("trust", [
    "I know my teammates well enough to rely on them.",
    "I'm comfortable showing the others work that isn't finished yet.",
  ]),
  ...statements("goals", [
    "We agree on what we're trying to achieve, in words we'd all use.",
    "We've agreed what's in and what's out of our work.",
  ]),
  ...statements("commitment", [
    "We've agreed how we'll use our time, money and people.",
    "Each of us has said yes to the plan, not just gone along with it.",
  ]),
  ...statements("doing", [
    "Every task we take on has someone looking after it and a date we agreed.",
    "We have a steady rhythm for planning and checking our work.",
  ]),
  ...statements("flow", [
    "We often finish things faster or better than we expected.",
    "When things change, we adapt quickly without losing our way.",
  ]),
  ...statements("renewal", [
    "Now and then we stop to ask whether this work still makes sense.",
    "When people join or leave, or the work changes, we take time to reset.",
  ]),
];

export const instrument: AssessmentInstrument = {
  id: "team-journey",
  version: 1,
  toolId: "team-assessments",
  name: "Team journey",
  about:
    "Seven steps a team goes through, from knowing why it's together to renewing itself. An earlier step that's still open tends to hold back the later ones.",
  useWhen: "You're starting a team or a big piece of work, or something feels unsettled.",
  time: "10 minutes",
  family: "Team stage",
  respondent: "team",
  credit: {
    text: "Inspired by the Drexler-Sibbet Team Performance Model. The step names and statements here are our own.",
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
