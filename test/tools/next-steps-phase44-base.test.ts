/**
 * The tools plan's phase 3 next steps, as the base wires them: each of the
 * 16 new tools has a lazy rule over its own module (a stub until its builder
 * fills it, keeping the function's name and arguments), and the two
 * existing rules the base made lazy keep their steps while adding the new
 * ones' (none yet): Liberating Structures' workshop runs and Buy-a-Feature's
 * product games. The tools' own cases go in their chains' files, not here.
 */

import { beforeAll, describe, expect, it } from "vitest";
import {
  getNextStepRule,
  loadAllNextStepRules,
  loadNextStepRule,
  toolsWithNextSteps,
  type NextStep,
} from "@/lib/tools/next-steps";
import { emptyWorkspace, type Workspace } from "@/lib/stores/workspace-types";

/** Each phase 3 tool, its stub module and the function its rule calls. */
const PHASE_3_RULES: [toolId: string, load: () => Promise<Record<string, unknown>>, fn: string][] =
  [
    ["team-assessments", () => import("@/lib/team-assessments/next-steps"), "teamAssessmentSteps"],
    ["coaching-studio", () => import("@/lib/coaching/next-steps"), "coachingSteps"],
    ["feedback-studio", () => import("@/lib/feedback-studio/next-step"), "feedbackStudioNextSteps"],
    ["know-each-other", () => import("@/lib/know-each-other/next-step"), "knowEachOtherNextSteps"],
    ["scrum-guide", () => import("@/lib/scrum-patterns/next-step"), "scrumGuideNextSteps"],
    ["quiz", () => import("@/lib/quiz-tool/next-step"), "quizNextSteps"],
    ["sm-growth", () => import("@/lib/sm-growth/next-step"), "smGrowthNextSteps"],
    ["training-planner", () => import("@/lib/training/next-step"), "trainingPlannerSteps"],
    ["community-of-practice", () => import("@/lib/community/next-step"), "communitySteps"],
    ["hiring-kit", () => import("@/lib/hiring/next-step"), "hiringSteps"],
    ["management-kit", () => import("@/lib/management-kit/next-step"), "managementKitSteps"],
    ["open-space", () => import("@/lib/open-space/next-step"), "openSpaceNextSteps"],
    ["flow-games", () => import("@/lib/flow-games/next-steps"), "flowGamesSteps"],
    ["team-topologies", () => import("@/lib/team-topologies/next-step"), "teamTopologySteps"],
    ["reteaming", () => import("@/lib/reteaming/next-step"), "reteamingSteps"],
    ["meddlers", () => import("@/lib/meddlers/next-step"), "meddlersSteps"],
  ];

/** The rules that take today (YYYY-MM-DD) as well as what they read. */
const WITH_TODAY = new Set([
  "teamAssessmentSteps",
  "coachingSteps",
  "feedbackStudioNextSteps",
  "scrumGuideNextSteps",
  "quizNextSteps",
  "smGrowthNextSteps",
  "trainingPlannerSteps",
  "communitySteps",
  "managementKitSteps",
  "openSpaceNextSteps",
  "teamTopologySteps",
  "reteamingSteps",
]);

const steps = (toolId: string, ws: Partial<Workspace> = {}): NextStep[] => {
  const rule = getNextStepRule(toolId);
  if (!rule) throw new Error(`no rule for ${toolId}`);
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

describe("the phase 3 tools' next-step rules", () => {
  it.each(PHASE_3_RULES)("%s has a lazy rule whose module loads", async (toolId, load, fn) => {
    expect(toolsWithNextSteps()).toContain(toolId);
    const rule = getNextStepRule(toolId)!;
    expect(rule.load, toolId).toBeDefined();
    await loadNextStepRule(toolId);
    expect(rule.ready?.()).toBe(true);
    expect(steps(toolId)).toEqual([]);
    const stub = (await load())[fn];
    expect(typeof stub, fn).toBe("function");
    expect((stub as (...args: unknown[]) => unknown).length, fn).toBe(WITH_TODAY.has(fn) ? 2 : 1);
  });

  it("reads only workspace store values, which an empty workspace has", () => {
    for (const [toolId] of PHASE_3_RULES) {
      const selected = getNextStepRule(toolId)!.select(emptyWorkspace as Workspace);
      for (const [key, value] of Object.entries(selected)) {
        expect(value === undefined || Array.isArray(value), `${toolId}.${key}`).toBe(true);
      }
    }
  });
});

describe("the rules the base made lazy", () => {
  beforeAll(loadAllNextStepRules);

  it("Liberating Structures re-exports its catalog's lsStructure and has no workshop-run steps yet", async () => {
    const m = await import("@/lib/liberating-structures/next-step");
    const { lsStructure } = await import("@/lib/liberating-structures/catalog");
    expect(m.lsStructure).toBe(lsStructure);
    expect(m.workshopRunSteps([], "2026-12-01")).toEqual([]);
    expect(getNextStepRule("liberating-structures")!.load).toBeDefined();
    expect(steps("liberating-structures")).toEqual([]);
  });

  it("Buy-a-Feature has no product-game steps yet, and keeps its own", async () => {
    const m = await import("@/lib/buy-a-feature/next-step");
    expect(m.productGameSteps([], [])).toEqual([]);
    expect(getNextStepRule("buy-a-feature")!.load).toBeDefined();
    expect(steps("buy-a-feature")).toEqual([]);
  });

  it("the table every tool page fetches no longer imports the workshop catalog", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const source = readFileSync(path.join(process.cwd(), "src/lib/tools/next-steps.ts"), "utf8");
    expect(source).not.toMatch(/from "@\/lib\/liberating-structures\/catalog"/);
  });
});
