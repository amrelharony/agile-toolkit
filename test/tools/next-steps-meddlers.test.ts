/**
 * The Team Structure Game's next steps, through the registered lazy rule
 * (lib/tools/next-steps.ts → lib/meddlers/next-step): plan the move once a
 * structure is chosen and no reteaming made from it is still there, and
 * rate the structures when there's something to rate and nothing rated.
 * Example games never count.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { meddlersSteps } from "@/lib/meddlers/next-step";
import {
  emptyWorkspace,
  type MeddlersGame,
  type Reteaming,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

beforeAll(async () => {
  await loadNextStepRule("meddlers");
});

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("meddlers");
  if (!rule) throw new Error("no rule for meddlers");
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const AT = "2026-11-20T09:00:00.000Z";
const game = (over: Partial<MeddlersGame> = {}): MeddlersGame => ({
  id: "meddlers_1",
  title: "Next year's teams",
  people: [{ id: "person-1", label: "Person 1" }],
  structures: [
    { id: "structure-1", name: "Today", today: true, teams: [] },
    { id: "structure-2", name: "By journey", teams: [] },
  ],
  challenges: [{ id: "challenge-1", text: "A key person leaves." }],
  ratings: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const plan = (id: string): Reteaming => ({
  id,
  title: "Move",
  pattern: "switch",
  status: "idea",
  teams: ["A"],
  people: [],
  checklist: [],
  createdAt: AT,
  updatedAt: AT,
});

describe("the Team Structure Game's next steps", () => {
  it("says nothing with no game, or only examples", () => {
    expect(steps({})).toEqual([]);
    expect(meddlersSteps({ games: [game({ id: exampleId("g") })], reteamings: [] })).toEqual([]);
  });

  it("asks to rate when there are structures and challenges and nothing rated", () => {
    expect(steps({ meddlersGames: [game()] })).toEqual([
      expect.objectContaining({
        id: "meddlers-rate",
        label: "Rate the structures against the challenges",
        href: "/meddlers?game=meddlers_1",
      }),
    ]);
    const rated = game({
      ratings: [
        { structureId: "structure-1", challengeId: "challenge-1", score: 3, source: "typed" },
      ],
    });
    expect(steps({ meddlersGames: [rated] })).toEqual([]);
    expect(steps({ meddlersGames: [game({ challenges: [] })] })).toEqual([]);
  });

  it("asks to plan the move once a structure is chosen, until its reteaming exists", () => {
    const chosen = game({
      chosenId: "structure-2",
      ratings: [
        { structureId: "structure-2", challengeId: "challenge-1", score: 4, source: "typed" },
      ],
    });
    expect(steps({ meddlersGames: [chosen] })).toEqual([
      expect.objectContaining({
        id: "meddlers-plan-move",
        label: "Plan the move to By journey",
        href: "/meddlers?game=meddlers_1",
      }),
    ]);
    const planned = { ...chosen, reteamingId: "reteam_1" };
    expect(steps({ meddlersGames: [planned], reteamings: [plan("reteam_1")] })).toEqual([]);
    // The plan was deleted: plan it again.
    expect(steps({ meddlersGames: [planned], reteamings: [] }).map((s) => s.id)).toEqual([
      "meddlers-plan-move",
    ]);
  });

  it("never asks to plan a move when the structure chosen is how it is today", () => {
    const keptToday = game({
      chosenId: "structure-1",
      ratings: [
        { structureId: "structure-1", challengeId: "challenge-1", score: 4, source: "typed" },
      ],
    });
    expect(steps({ meddlersGames: [keptToday] })).toEqual([]);
    // Another game that chose a new structure still gets its step.
    const moving = { ...keptToday, id: "meddlers_2", title: "Other", chosenId: "structure-2" };
    expect(steps({ meddlersGames: [keptToday, moving] })).toEqual([
      expect.objectContaining({
        id: "meddlers-plan-move",
        href: "/meddlers?game=meddlers_2",
      }),
    ]);
  });
});
