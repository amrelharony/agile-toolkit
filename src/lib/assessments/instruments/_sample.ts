/**
 * The engine's sample check, for tests, the AI summary's sample input and
 * the engine's own examples: six statements in three dimensions, in our own
 * words, with one statement retired in version 2 (`pace-late`). Unlisted,
 * so no picker offers it. Loaded through `loadInstrument("_sample")`.
 */

import type { AssessmentInstrument } from "../types";

export const instrument: AssessmentInstrument = {
  id: "_sample",
  version: 2,
  toolId: "team-assessments",
  name: "Sample check",
  about: "A short check of how a team keeps its focus, helps each other and holds its pace.",
  useWhen: "Trying the engine out, or testing a page without a real check.",
  time: "3 minutes",
  family: "Sample",
  respondent: "team",
  scale: {
    id: "agree-5",
    points: [
      { value: 1, label: "Not at all" },
      { value: 2, label: "A little" },
      { value: 3, label: "Somewhat" },
      { value: 4, label: "Mostly" },
      { value: 5, label: "Completely" },
    ],
  },
  dimensions: [
    {
      id: "focus",
      label: "Shared focus",
      about: "Whether the team knows what matters now and works on it together.",
      bands: [
        {
          min: 1,
          max: 2.5,
          label: "Scattered",
          meaning: "Work pulls the team in many directions at once.",
          next: "Agree one Sprint Goal and say no to one piece of side work.",
          toolId: "sprint-goal",
        },
        {
          min: 2.5,
          max: 3.75,
          label: "Finding it",
          meaning: "The team mostly knows what matters, with some drift.",
          next: "Check the Sprint Goal at each Daily Scrum for a week.",
          toolId: "sprint-goal",
        },
        {
          min: 3.75,
          max: 5,
          label: "Focused",
          meaning: "The team knows what matters and works on it together.",
        },
      ],
    },
    {
      id: "help",
      label: "Helping each other",
      about: "Whether people ask for a hand and offer one.",
    },
    {
      id: "pace",
      label: "Steady pace",
      about: "Whether the team could keep working this way for a long time.",
    },
  ],
  items: [
    { id: "focus-goal", text: "We know what this sprint is for.", dimension: "focus" },
    {
      id: "focus-split",
      text: "Our work pulls us in too many directions at once.",
      dimension: "focus",
      reversed: true,
    },
    {
      id: "help-ask",
      text: "Asking a teammate for a hand feels normal here.",
      dimension: "help",
    },
    {
      id: "help-offer",
      text: "People offer help before anyone asks.",
      dimension: "help",
      hint: "Think of the last two weeks.",
    },
    {
      id: "pace-steady",
      text: "We could keep working like this for months.",
      dimension: "pace",
    },
    {
      id: "pace-rush",
      text: "The last days of a sprint feel like a scramble.",
      dimension: "pace",
      reversed: true,
      optional: true,
    },
  ],
  retiredItemIds: ["pace-late"],
  bands: [
    {
      min: 1,
      max: 2.5,
      label: "Needs attention",
      meaning: "Most answers lean to the low end. Worth talking about soon.",
      next: "Pick one thing to change at the next retro.",
      toolId: "retro",
    },
    {
      min: 2.5,
      max: 3.75,
      label: "Mixed",
      meaning: "Answers sit in the middle or pull both ways.",
      next: "Ask what lies behind the spread at the next retro.",
      toolId: "retro",
    },
    {
      min: 3.75,
      max: 5,
      label: "Strong",
      meaning: "Most answers lean to the high end. Keep doing what works.",
    },
  ],
  overall: true,
  scoring: { kind: "mean" },
  minResponses: 3,
  listed: false,
};
