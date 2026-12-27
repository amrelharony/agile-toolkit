/**
 * Training Planner's example: two plans with example ids, so Clear example
 * removes exactly them, they're never sent, counted or logged. "Scrum in a
 * morning" for a new product team (three objectives, four modules, one
 * session logged with its ROTI, one open question not sent), and
 * "Splitting stories" (two modules, linking Card Decks and Example
 * Mapping, and one question sent to the Community of Practice Kit
 * example's topic, which links back here). Our own words; no line holds a
 * [placeholder].
 */

import { FOUR_CS, type TrainingModule, type TrainingPlan } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { splitMinutes } from "@/lib/training/model";
import type { TrainingToolId } from "@/lib/training/parts";
import { localDayFrom } from "@/lib/utils/local-day";

type PartLine = string | { activity: string; tool: TrainingToolId };

function exampleModule(
  id: string,
  title: string,
  minutes: number,
  lines: readonly [PartLine, PartLine, PartLine, PartLine],
  over: Partial<TrainingModule> = {}
): TrainingModule {
  const split = splitMinutes(minutes);
  return {
    id,
    title,
    parts: FOUR_CS.map((c, i) => {
      const line = lines[i];
      return typeof line === "string"
        ? { c, minutes: split[i], activity: line }
        : { c, minutes: split[i], activity: line.activity, tool: line.tool };
    }),
    ...over,
  };
}

const daysBefore = (now: Date, days: number) => localDayFrom(now, -days);

export function buildExample(now: Date = new Date()): TrainingPlan[] {
  const at = now.toISOString();
  const scrum: TrainingPlan = {
    id: exampleId("plan-scrum"),
    title: "Scrum in a morning",
    audience: "A new product team",
    minutes: 180,
    startTime: "09:00",
    objectives: [
      { id: "o1", text: "Know why Scrum works in short loops" },
      { id: "o2", text: "Run each Scrum event with its purpose" },
      { id: "o3", text: "Write a first Sprint Goal" },
    ],
    modules: [
      exampleModule(
        "m1",
        "Why Scrum",
        30,
        [
          "Pairs share a time work went wrong because feedback came late.",
          "A short talk with one picture: a long plan next to short loops of plan, build and check.",
          "Groups sort cards of real problems into the ones short loops would have caught early.",
          "Each person writes one sentence: what a short loop would change for this team.",
        ],
        { serves: ["o1"] }
      ),
      exampleModule(
        "m2",
        "The events",
        60,
        [
          {
            activity: "Draw a question card from a deck and answer it in a small group.",
            tool: "card-decks",
          },
          "Jigsaw: each group reads about one event and teaches it to the others.",
          "Groups match events to real moments from their last month of work, then compare.",
          "Each person names the event they want to try first, and why.",
        ],
        { serves: ["o2"], breakAfter: 15 }
      ),
      exampleModule(
        "m3",
        "Your first Sprint Goal",
        45,
        [
          "Pairs talk about a goal that once helped them say no to other work.",
          "Three short examples of Sprint Goals, good and weak; the room says which is which.",
          "In small groups, write a Sprint Goal for the team's real next two weeks.",
          "Groups read their goals aloud and pick the clearest wording together.",
        ],
        { serves: ["o3"] }
      ),
      exampleModule(
        "m4",
        "A Daily Scrum, for real",
        30,
        [
          "Stand in a circle and say one thing you're working on today.",
          "A two-minute recap of what the Daily Scrum is for, and what it isn't.",
          "Run a real Daily Scrum on the goal from the last module; one person watches the clock.",
          {
            activity: "Ask the opening poll again and compare it with the start.",
            tool: "quick-vote",
          },
        ],
        { serves: ["o2"] }
      ),
    ],
    deliveries: [
      {
        id: "d1",
        date: daysBefore(now, 7),
        people: 11,
        roti: [0, 1, 3, 5, 2],
        source: "count",
        change: "More time on the Sprint Goal practice.",
        moduleIds: ["m1", "m2", "m3", "m4"],
        createdAt: at,
      },
    ],
    questions: [
      {
        id: "q1",
        text: "How do we pick a Sprint Goal when the backlog has three unrelated items?",
      },
    ],
    createdAt: at,
    updatedAt: at,
  };

  const splitting: TrainingPlan = {
    id: exampleId("plan-split"),
    title: "Splitting stories",
    audience: "Developers and the Product Owner",
    minutes: 90,
    objectives: [
      { id: "o1", text: "See why small stories flow better" },
      { id: "o2", text: "Split a real story three ways" },
    ],
    modules: [
      exampleModule(
        "m1",
        "Why small stories",
        30,
        [
          "Pairs recall the biggest story they ever worked on, and how it went.",
          "A short talk: how story size affects waiting, feedback and risk.",
          {
            activity: "Split a story together, one prompt card at a time.",
            tool: "card-decks",
          },
          "Each person writes the one splitting idea they'll try first.",
        ],
        { serves: ["o1"], breakAfter: 10 }
      ),
      exampleModule(
        "m2",
        "Split real stories",
        50,
        [
          "Each pair picks a real story from the backlog to work on.",
          "Teach it back: one pair explains a splitting way to another.",
          {
            activity: "Map the examples for the story, then split it along its rules.",
            tool: "example-mapping",
          },
          "Pairs show their three splits; the Product Owner says which one to start with.",
        ],
        { serves: ["o2"] }
      ),
    ],
    questions: [
      {
        id: "q1",
        text: "How do we write acceptance criteria for a spike?",
        // The Community of Practice Kit example's topic 2, whose sourceRef
        // points back at this question.
        sentTo: [{ route: "community-topic", targetId: exampleId("cop-t2"), at }],
      },
    ],
    createdAt: at,
    updatedAt: at,
  };

  return [scrum, splitting];
}
