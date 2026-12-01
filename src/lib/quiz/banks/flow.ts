/**
 * Quiz's built-in set "Flow and forecasting": 10 questions on work in
 * progress, cycle time, throughput and honest forecasts. General flow
 * facts in our own words, with no Kanban Guide wording and nothing from
 * the Kanban Maturity Model. Loaded on first use through
 * `loadBuiltInSet("flow")`.
 */

import type { BuiltInSet } from "./types";

export const set: BuiltInSet = {
  id: "flow",
  title: "Flow and forecasting",
  about:
    "Ten questions on work in progress, cycle time, throughput and honest forecasts, for any team that manages its flow.",
  questions: [
    {
      id: "flow-01",
      kind: "single",
      topic: "Work in progress",
      prompt: "What usually happens to cycle time when a team starts more work at once?",
      options: ["It gets shorter", "It gets longer", "It stays the same", "It stops mattering"],
      answer: [1],
      explain:
        "With more items in progress, each one waits longer between steps, so it takes longer to finish.",
    },
    {
      id: "flow-02",
      kind: "single",
      topic: "Measures",
      prompt: "What does cycle time measure?",
      options: [
        "How many items the team finishes each week",
        "How many items are in progress at the same time",
        "How long an item takes from starting work to finishing it",
        "How much of the team's week is spent in meetings and reviews",
      ],
      answer: [2],
      explain:
        "Cycle time runs from when work starts on an item to when it is done; throughput counts how many finish in a period.",
    },
    {
      id: "flow-03",
      kind: "single",
      topic: "Measures",
      prompt: "What is throughput?",
      options: [
        "The number of items finished in a period",
        "The time an item spends waiting",
        "The size of the backlog",
        "The share of work that was unplanned",
      ],
      answer: [0],
      explain: "Throughput counts finished items per day, week or Sprint.",
    },
    {
      id: "flow-04",
      kind: "truefalse",
      topic: "Forecasting",
      prompt:
        "Little's Law links average work in progress, average throughput and average cycle time.",
      options: ["True", "False"],
      answer: [0],
      explain:
        "Over a stable period, average cycle time equals average work in progress divided by average throughput.",
    },
    {
      id: "flow-05",
      kind: "single",
      topic: "Work in progress",
      prompt: "Why limit work in progress?",
      options: [
        "To keep everyone busy on something all of the time",
        "To make estimates more precise",
        "To have fewer meetings and status updates",
        "To finish items sooner and expose bottlenecks",
      ],
      answer: [3],
      explain:
        "A limit makes the team finish before it starts more, so work flows faster and blockers show up.",
    },
    {
      id: "flow-06",
      kind: "single",
      topic: "Forecasting",
      prompt:
        "A team wants to forecast when 30 items will be done. Which approach uses its own data best?",
      options: [
        "Multiply 30 by the average estimate in hours",
        "A Monte Carlo forecast from past throughput",
        "Take the most hopeful guess in the room",
        "Assume one item a day",
      ],
      answer: [1],
      explain:
        "Sampling past throughput many times gives a range of likely dates, each with a confidence.",
    },
    {
      id: "flow-07",
      kind: "truefalse",
      topic: "Measures",
      prompt:
        "On a cumulative flow diagram, a work-in-progress band that keeps widening means work is flowing smoothly.",
      options: ["True", "False"],
      answer: [1],
      explain:
        "A widening band means items enter that stage faster than they leave it, so work is piling up there.",
    },
    {
      id: "flow-08",
      kind: "single",
      topic: "Work in progress",
      prompt:
        "An item has been blocked for a week. What is the best response for a team that manages flow?",
      options: [
        "Start a new item so that nobody on the team is idle",
        "Swarm on unblocking it before starting new work",
        "Move it back to the backlog and forget it",
        "Wait for the blocker to clear by itself",
      ],
      answer: [1],
      explain:
        "Finishing blocked work first keeps items moving and stops cycle times from stretching.",
    },
    {
      id: "flow-09",
      kind: "single",
      topic: "Measures",
      prompt:
        "Which chart shows how long each item took, so you can say most items finish within a set number of days?",
      options: [
        "A burndown chart",
        "A velocity chart",
        "A cycle time scatterplot",
        "A pie chart of work types",
      ],
      answer: [2],
      explain:
        "Plotting each item's cycle time shows the spread, and a percentile line gives a figure you can share.",
    },
    {
      id: "flow-10",
      kind: "single",
      topic: "Forecasting",
      prompt: "Which forecast is the most honest to share with stakeholders?",
      options: [
        "We will finish on 3 March",
        "There's an 85% chance we finish by 14 March",
        "We will finish when it's done",
        "We will finish in about 100 story points",
      ],
      answer: [1],
      explain: "A date with a probability shows both the forecast and how sure it is.",
    },
  ],
};
