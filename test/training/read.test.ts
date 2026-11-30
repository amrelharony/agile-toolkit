/**
 * lib/training/read.ts — training plans as other tools read them (a
 * contract module, frozen after the base): the Community of Practice Kit
 * finds the plans made from a topic, and the Training Planner's own reader
 * builds on readTrainingPlans.
 */

import { describe, expect, it } from "vitest";
import { plansFromTopic, readTrainingPlans, realPlans } from "@/lib/training/read";
import { TOOL_LIST_MAX, type TrainingPlan } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { LATER, TRAINING_PLAN } from "../stores/phase44-fixtures";

const plan = (over: Record<string, unknown> = {}) => ({ ...TRAINING_PLAN, ...over });

describe("readTrainingPlans", () => {
  it("keeps a full plan as it is", () => {
    expect(readTrainingPlans([TRAINING_PLAN])).toEqual([TRAINING_PLAN]);
  });

  it("reads nothing from what isn't a list, and drops a row with no id or no title", () => {
    expect(readTrainingPlans(undefined)).toEqual([]);
    expect(readTrainingPlans("plans")).toEqual([]);
    expect(
      readTrainingPlans([
        null,
        plan({ id: "" }),
        plan({ id: 4 }),
        plan({ title: "  " }),
        plan({ title: 9 }),
      ])
    ).toEqual([]);
  });

  it("makes the lists lists, and cuts the title", () => {
    const [read] = readTrainingPlans([
      plan({ objectives: "x", modules: null, deliveries: "y", title: "t".repeat(250) }),
    ]);
    expect(read.objectives).toEqual([]);
    expect(read.modules).toEqual([]);
    expect(read).not.toHaveProperty("deliveries");
    expect(read.title).toHaveLength(200);
  });

  it("reads the fields other tools rely on safely", () => {
    const [read] = readTrainingPlans([
      plan({
        date: "2026-02-30",
        communityId: 5,
        skillId: "",
        sourceRef: { tool: "community-of-practice" },
      }),
    ]);
    expect(read).not.toHaveProperty("date");
    expect(read).not.toHaveProperty("communityId");
    expect(read).not.toHaveProperty("skillId");
    expect(read).not.toHaveProperty("sourceRef");
    const [kept] = readTrainingPlans([
      plan({ sourceRef: { tool: "community-of-practice", id: "topic_9", doc: "" } }),
    ]);
    expect(kept.sourceRef).toEqual({ tool: "community-of-practice", id: "topic_9" });
  });

  it("keeps an open question only with an id and a text, and only its valid links", () => {
    const questions = [
      {
        id: "q1",
        text: "x".repeat(600),
        sentTo: [
          { route: "retro-topic", targetId: "card_1", at: LATER },
          { route: "nowhere", targetId: "card_2", at: LATER },
        ],
      },
      { id: "q2" },
      { text: "no id" },
      ...Array.from({ length: TOOL_LIST_MAX.trainingQuestions + 2 }, (_, i) => ({
        id: `m${i}`,
        text: "More",
      })),
    ];
    const [read] = readTrainingPlans([plan({ questions })]);
    expect(read.questions).toHaveLength(TOOL_LIST_MAX.trainingQuestions);
    expect(read.questions![0]).toEqual({
      id: "q1",
      text: "x".repeat(500),
      sentTo: [{ route: "retro-topic", targetId: "card_1", at: LATER }],
    });
  });
});

describe("realPlans and plansFromTopic", () => {
  const example = { ...TRAINING_PLAN, id: exampleId("tplan") } as TrainingPlan;
  const other = {
    ...TRAINING_PLAN,
    id: "tplan_2",
    sourceRef: { tool: "retro", id: "topic_2" },
  } as TrainingPlan;

  it("leave example plans out", () => {
    expect(realPlans([TRAINING_PLAN, example]).map((p) => p.id)).toEqual(["tplan_1"]);
  });

  it("find the plans a community topic was planned in, from the Community of Practice Kit only", () => {
    expect(plansFromTopic([TRAINING_PLAN, other], "topic_2").map((p) => p.id)).toEqual(["tplan_1"]);
    expect(plansFromTopic([TRAINING_PLAN], "topic_1")).toEqual([]);
    expect(plansFromTopic([TRAINING_PLAN], "")).toEqual([]);
  });
});
