/**
 * Quiz's built-in set "Scrum patterns": 10 questions on which Scrum
 * pattern to reach for, each linked to its pattern (`patternId`). Pattern
 * names come from A Scrum Book (the base's `ids.ts`); the questions and
 * explanations are our own and paraphrase none of the book's text. Loaded
 * on first use through `loadBuiltInSet("scrum-patterns")`.
 */

import type { BuiltInSet } from "./types";

export const set: BuiltInSet = {
  id: "scrum-patterns",
  title: "Scrum patterns",
  about:
    "Ten questions on which Scrum pattern to reach for when a team is stuck. Pattern names come from A Scrum Book; the questions are our own.",
  questions: [
    {
      id: "scrum-patterns-01",
      kind: "single",
      topic: "Planning",
      patternId: "yesterdays-weather",
      prompt:
        "Your team's forecast is often far too high. Which pattern suggests planning to what you really finished recently?",
      options: [
        "Release Range",
        "Happiness Metric",
        "Yesterday's Weather",
        "Refined Product Backlog",
      ],
      answer: [2],
      explain: "Yesterday's Weather sets the next forecast from recent results rather than hope.",
    },
    {
      id: "scrum-patterns-02",
      kind: "single",
      topic: "Planning",
      patternId: "illegitimus-non-interruptus",
      prompt:
        "Urgent requests keep breaking into the Sprint. Which pattern sets aside a fixed buffer for them?",
      options: [
        "Illegitimus Non Interruptus",
        "Emergency Procedure",
        "Developer-Ordered Work Plan",
        "Stable Teams",
      ],
      answer: [0],
      explain:
        "It budgets time for interruptions and routes them through the Product Owner; once the buffer is spent, the team replans.",
    },
    {
      id: "scrum-patterns-03",
      kind: "single",
      topic: "Teams",
      patternId: "swarming-one-piece-continuous-flow",
      prompt: "Which pattern has several people work together on the top item until it is done?",
      options: [
        "Developer-Ordered Work Plan",
        "Value Areas",
        "Product Roadmap",
        "Swarming: One-Piece Continuous Flow",
      ],
      answer: [3],
      explain: "Swarming cuts the work in progress and gets the most valuable item to Done sooner.",
    },
    {
      id: "scrum-patterns-04",
      kind: "single",
      topic: "Quality",
      patternId: "whack-the-mole",
      prompt: "Which pattern says to fix defects as soon as they are found?",
      options: [
        "Definition of Ready",
        "Whack the Mole",
        "Information Radiator",
        "Good Housekeeping",
      ],
      answer: [1],
      explain: "Fixing defects at once keeps the bug list short and quality visible.",
    },
    {
      id: "scrum-patterns-05",
      kind: "truefalse",
      topic: "Improvement",
      patternId: "kaizen-pulse",
      prompt:
        "Kaizen Pulse suggests making a new process change every Sprint, whether or not the last one has settled.",
      options: ["True", "False"],
      answer: [1],
      explain:
        "It suggests letting a change settle before judging it or starting the next, since results often dip right after a change.",
    },
    {
      id: "scrum-patterns-06",
      kind: "single",
      topic: "Improvement",
      patternId: "happiness-metric",
      prompt: "Which pattern asks each person how happy they are and what would make them happier?",
      options: [
        "Pop the Happy Bubble",
        "Norms of Conduct",
        "Happiness Metric",
        "Emergency Procedure",
      ],
      answer: [2],
      explain:
        "Happiness Metric uses those answers to pick the next improvement, since morale tends to move before results.",
    },
    {
      id: "scrum-patterns-07",
      kind: "single",
      topic: "Improvement",
      patternId: "scrumming-the-scrum",
      prompt:
        "Which pattern treats the team's top process improvement as real work in the next Sprint?",
      options: [
        "Scrumming the Scrum",
        "Refined Product Backlog",
        "Sprint Burndown Chart",
        "Small Items",
      ],
      answer: [0],
      explain:
        "Putting the improvement in the Sprint, with an owner, makes it as visible as any other item.",
    },
    {
      id: "scrum-patterns-08",
      kind: "single",
      topic: "Planning",
      patternId: "dependencies-first",
      prompt:
        "Your plan keeps breaking because one item waits on another team. Which pattern suggests handling such links early?",
      options: [
        "ROI-Ordered Backlog",
        "Regular Product Increment",
        "Kaizen Pulse",
        "Dependencies First",
      ],
      answer: [3],
      explain: "Dealing with dependencies early in the Sprint leaves time to react when one slips.",
    },
    {
      id: "scrum-patterns-09",
      kind: "truefalse",
      topic: "Teams",
      patternId: "stable-teams",
      prompt:
        "Stable Teams suggests moving people between teams often so that skills spread quickly.",
      options: ["True", "False"],
      answer: [1],
      explain:
        "It suggests keeping teams together over time and bringing the work to them, so trust and pace can grow.",
    },
    {
      id: "scrum-patterns-10",
      kind: "single",
      topic: "Planning",
      patternId: "release-range",
      prompt:
        "Which pattern forecasts a release as a span from the least to the most likely scope?",
      options: ["Yesterday's Weather", "Release Range", "Sprint Goal", "Vision"],
      answer: [1],
      explain: "A range shows the uncertainty honestly and narrows as the Sprints go by.",
    },
  ],
};
