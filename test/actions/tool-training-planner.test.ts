/**
 * tool.training_planner.* action coverage.
 *
 *   1. registration: list_state reads; add_module, set_part, log_delivery
 *      and add_question write without a confirmation, each with an MCP
 *      handler, and none is kept from visitors (it's the visitor's own data)
 *   2. list_state: every plan with its parts, totals, gaps, sessions and
 *      questions, newest change first; the total leaves examples out; a sent
 *      question whose topic was removed reads as not sent
 *   3. add_module: the default split, parts' minutes as the sum, too_long,
 *      full, unknown objectives and tools, examples refused; the confirm
 *      card names the objectives it serves by their text, never their ids
 *   4. set_part, log_delivery, add_question: every refusal named
 *   5. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_KIND,
  FOUR_CS,
  TRAINING_PLAN_KIND,
  type PracticeCommunity,
  type TrainingModule,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";
import { normalizeTrainingPlan } from "@/lib/training/model";
import { dateWords } from "@/lib/actions/confirm-words";
import { confirmWords } from "@/lib/agent/execute-tool";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/training-planner";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T09:00:00.000Z";

const mod = (
  id: string,
  minutes: number[],
  over: Partial<TrainingModule> = {}
): TrainingModule => ({
  id,
  title: `Module ${id}`,
  parts: FOUR_CS.map((c, i) => ({ c, minutes: minutes[i], activity: `Do ${c}` })),
  ...over,
});
const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: "tplan_a",
  title: "Scrum in a morning",
  objectives: [{ id: "o1", text: "Know the events" }],
  modules: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = (id = "tplan_a") =>
  normalizeTrainingPlan((ws().trainingPlans ?? []).find((p) => p.id === id))!;

beforeEach(() => {
  useWorkspaceStore.setState({ trainingPlans: [], practiceCommunities: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.training_planner: registration", () => {
  it("reads with list_state and writes with four verbs, for visitors too", () => {
    expect(registry.get("tool.training_planner.list_state")?.category).toBe("read");
    for (const name of ["add_module", "set_part", "log_delivery", "add_question"]) {
      const action = registry.get(`tool.training_planner.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).not.toBe(false);
    }
  });
});

describe("list_state", () => {
  it("lists every plan, newest change first, the total leaving examples out", async () => {
    useWorkspaceStore.setState({
      trainingPlans: [
        plan({
          minutes: 60,
          modules: [mod("m1", [10, 15, 40, 10], { serves: ["o1"], breakAfter: 5 })],
          deliveries: [
            { id: "d1", date: "2026-11-19", roti: [0, 1, 3, 5, 2], source: "count", createdAt: AT },
          ],
        }),
        plan({ id: exampleId("plan-1"), title: "Example", updatedAt: LATER }),
        { id: "", title: "broken" } as unknown as TrainingPlan,
      ],
    });
    const out = await run<{
      total: number;
      plans: {
        id: string;
        example: boolean;
        objectives: { covered: boolean }[];
        total: number;
        gaps: string[];
        modules: { minutes: number; parts: { tool: string | null }[] }[];
        deliveries: { roti: { responses: number; average: number | null } | null }[];
      }[];
    }>("tool.training_planner.list_state");
    expect(out.total).toBe(1);
    expect(out.plans.map((p) => [p.id, p.example])).toEqual([
      [exampleId("plan-1"), true],
      ["tplan_a", false],
    ]);
    const real = out.plans[1];
    expect(real.objectives[0].covered).toBe(true);
    expect(real.total).toBe(75);
    expect(real.modules[0].minutes).toBe(75);
    expect(real.modules[0].parts[0].tool).toBeNull();
    expect(real.gaps).toEqual([
      "The plan runs 1 hour 15 minutes, 15 minutes more than the 1 hour you have.",
    ]);
    expect(real.deliveries[0].roti).toEqual({ responses: 11, average: 2.7 });
  });

  it("reads a sent question as not sent once its topic is removed", async () => {
    const asked = plan({
      questions: [
        { id: "q1", text: "How?", sentTo: [{ route: "community-topic", targetId: "t1", at: AT }] },
      ],
    });
    const topic = { id: "t1", title: "How?", votes: 0, status: "open" as const, createdAt: AT };
    useWorkspaceStore.setState({
      trainingPlans: [asked],
      practiceCommunities: [community({ topics: [topic] })],
    });
    type Out = { plans: { questions: { sentTo: string[] }[] }[] };
    let out = await run<Out>("tool.training_planner.list_state");
    expect(out.plans[0].questions[0].sentTo).toEqual(["community-topic"]);
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    out = await run<Out>("tool.training_planner.list_state");
    expect(out.plans[0].questions[0].sentTo).toEqual([]);
  });
});

describe("add_module", () => {
  beforeEach(() => useWorkspaceStore.setState({ trainingPlans: [plan()] }));

  it("adds a module of the given minutes, split the default way, and stamps the plan", async () => {
    const out = await run<{ added: boolean; moduleId: string; minutes: number }>(
      "tool.training_planner.add_module",
      { planId: "tplan_a", title: "Why Scrum", serves: ["o1"] }
    );
    expect(out).toMatchObject({ added: true, minutes: 30 });
    const m = stored().modules[0];
    expect(m).toMatchObject({ id: out.moduleId, title: "Why Scrum", serves: ["o1"] });
    expect(m.parts.map((p) => p.minutes)).toEqual([4, 8, 14, 4]);
    expect(stored().updatedAt).not.toBe(AT);
  });

  it("sums the parts' minutes, keeps their activities and tools, and refuses past 240", async () => {
    const out = await run<{ added: boolean; minutes: number }>("tool.training_planner.add_module", {
      planId: "tplan_a",
      title: "Practice",
      parts: [
        { c: "practice", minutes: 40, activity: "Split a story", tool: "card-decks" },
        { c: "concepts", minutes: 10 },
      ],
    });
    expect(out).toMatchObject({ added: true, minutes: 50 });
    expect(
      stored().modules[0].parts.map((p) => [p.c, p.minutes, p.activity, p.tool ?? null])
    ).toEqual([
      ["connections", 0, "", null],
      ["concepts", 10, "", null],
      ["practice", 40, "Split a story", "card-decks"],
      ["conclusions", 0, "", null],
    ]);
    expect(
      await run("tool.training_planner.add_module", {
        planId: "tplan_a",
        title: "Too long",
        parts: [
          { c: "practice", minutes: 200 },
          { c: "concepts", minutes: 41 },
        ],
      })
    ).toEqual({ added: false, reason: "too_long" });
  });

  it("names every other refusal", async () => {
    const add = (params: Record<string, unknown>) =>
      run("tool.training_planner.add_module", { planId: "tplan_a", title: "M", ...params });
    expect(await add({ planId: "nope" })).toEqual({ added: false, reason: "not_found" });
    expect(await add({ serves: ["o9"] })).toEqual({ added: false, reason: "unknown_objective" });
    expect(await add({ parts: [{ c: "practice", tool: "kanban" }] })).toEqual({
      added: false,
      reason: "unknown_tool",
    });
    useWorkspaceStore.setState({
      trainingPlans: [
        plan({ modules: Array.from({ length: 12 }, (_, i) => mod(`m${i}`, [1, 1, 1, 1])) }),
        plan({ id: exampleId("plan-1") }),
      ],
    });
    expect(await add({})).toEqual({ added: false, reason: "full" });
    expect(await add({ planId: exampleId("plan-1") })).toEqual({ added: false, reason: "example" });
  });

  it("names the module, the objectives it serves by their text and its parts on the confirm card", async () => {
    const action = registry.get("tool.training_planner.add_module")!;
    const detail = (params: Record<string, unknown>) =>
      action.confirmDetail!(
        action.paramsSchema.parse({ planId: "tplan_a", title: "Why Scrum", ...params }) as never
      );
    useWorkspaceStore.setState({
      trainingPlans: [
        plan({
          objectives: [
            { id: "V1StGXR8", text: "Know the events" },
            { id: "3aZk9QpL", text: "Run a short retro" },
            { id: "Qx7Lm2Np", text: "Split a story" },
          ],
        }),
      ],
    });
    const served = await detail({ serves: ["V1StGXR8", "3aZk9QpL", "V1StGXR8", "Qx7Lm2Np"] });
    expect(served).toBe(
      "Module: “Why Scrum” (30 min) · Serves: “Know the events”, “Run a short retro” and 1 more"
    );
    expect(served).not.toMatch(/V1StGXR8|3aZk9QpL/);
    // Parts given: their minutes as the page lists them, the module's the sum.
    expect(
      await detail({
        serves: ["3aZk9QpL"],
        parts: [
          { c: "practice", minutes: 40 },
          { c: "concepts", minutes: 10 },
        ],
      })
    ).toBe(
      "Module: “Why Scrum” (50 min) · Serves: “Run a short retro” · Parts: Connections 0 min, Concepts 10 min, Concrete practice 40 min, Conclusions 0 min"
    );
    // add_module would refuse: the card falls back to its own reading.
    expect(await detail({ serves: ["o9"] })).toBeNull();
    expect(await detail({ planId: "nope" })).toBeNull();
    expect(await detail({ parts: [{ c: "practice", tool: "kanban" }] })).toBeNull();
  });
});

describe("set_part", () => {
  beforeEach(() =>
    useWorkspaceStore.setState({
      trainingPlans: [plan({ modules: [mod("m1", [10, 20, 200, 10])] })],
    })
  );
  const set = (params: Record<string, unknown>) =>
    run("tool.training_planner.set_part", {
      planId: "tplan_a",
      moduleId: "m1",
      c: "practice",
      ...params,
    });

  it("changes a part's minutes, activity and tool", async () => {
    expect(await set({ minutes: 150, activity: "Map a story", tool: "example-mapping" })).toEqual({
      updated: true,
      moduleMinutes: 190,
    });
    expect(stored().modules[0].parts[2]).toMatchObject({
      minutes: 150,
      activity: "Map a story",
      tool: "example-mapping",
    });
    await set({ tool: null });
    expect(stored().modules[0].parts[2].tool).toBeUndefined();
  });

  it("refuses past 240 minutes, an unknown tool and a missing module", async () => {
    expect(await set({ minutes: 201 })).toEqual({ updated: false, reason: "too_long" });
    expect(await set({ tool: "kanban" })).toEqual({ updated: false, reason: "unknown_tool" });
    expect(await set({ moduleId: "nope" })).toEqual({ updated: false, reason: "not_found" });
  });

  it("names the part by its 4Cs name, the module by its title and what changes on the confirm card", async () => {
    const detail = (p: Record<string, unknown>) => {
      const action = registry.get("tool.training_planner.set_part")!;
      return action.confirmDetail!(
        action.paramsSchema.parse({
          planId: "tplan_a",
          moduleId: "m1",
          c: "practice",
          ...p,
        }) as never
      );
    };
    expect(await detail({ minutes: 150 })).toBe("Concrete practice in “Module m1” · Minutes: 150");
    expect(await detail({ activity: "Map a story", tool: "example-mapping" })).toBe(
      "Concrete practice in “Module m1” · What happens: “Map a story” · Tool: Example Mapping"
    );
    expect(await detail({ c: "connections", activity: "", tool: null })).toBe(
      "Connections in “Module m1” · Clears what happens · Takes the tool off"
    );
    // The card reads the plan only: nothing is written.
    expect(stored().modules[0].parts[2]).toMatchObject({ minutes: 200, activity: "Do practice" });
    // Refusals: past 240 minutes, no such module or plan, an example (an
    // unknown tool never reaches the card: the schema refuses it first).
    expect(await detail({ minutes: 201 })).toBeNull();
    expect(await detail({ moduleId: "nope" })).toBeNull();
    expect(await detail({ planId: "nope" })).toBeNull();
    useWorkspaceStore.setState({
      trainingPlans: [plan({ id: exampleId("plan-1"), modules: [mod("m1", [10, 20, 30, 10])] })],
    });
    expect(await detail({ planId: exampleId("plan-1"), minutes: 5 })).toBeNull();
  });
});

describe("log_delivery", () => {
  beforeEach(() =>
    useWorkspaceStore.setState({ trainingPlans: [plan({ modules: [mod("m1", [1, 1, 1, 1])] })] })
  );
  const log = (params: Record<string, unknown>) =>
    run("tool.training_planner.log_delivery", { planId: "tplan_a", date: "2026-11-19", ...params });

  it("logs a typed session", async () => {
    const out = await log({
      people: 12,
      roti: [0, 1, 3, 5, 2],
      change: "More practice",
      moduleIds: ["m1"],
    });
    expect(out).toMatchObject({ logged: true });
    expect(stored().deliveries).toEqual([
      expect.objectContaining({
        date: "2026-11-19",
        people: 12,
        roti: [0, 1, 3, 5, 2],
        source: "typed",
        change: "More practice",
        moduleIds: ["m1"],
      }),
    ]);
  });

  it("takes only a day on the calendar, so 'future' means the future", () => {
    const schema = registry.get("tool.training_planner.log_delivery")!.paramsSchema;
    expect(schema.safeParse({ planId: "tplan_a", date: "2026-02-30" }).success).toBe(false);
    expect(schema.safeParse({ planId: "tplan_a", date: "2026-13-01" }).success).toBe(false);
    expect(schema.safeParse({ planId: "tplan_a", date: "2026-02-28" }).success).toBe(true);
  });

  it("refuses a day in the future, an unknown module and a full list", async () => {
    expect(await log({ date: "2999-01-01" })).toEqual({ logged: false, reason: "future" });
    expect(await log({ moduleIds: ["m9"] })).toEqual({ logged: false, reason: "unknown_module" });
    useWorkspaceStore.setState({
      trainingPlans: [
        plan({
          deliveries: Array.from({ length: 24 }, (_, i) => ({
            id: `d${i}`,
            date: "2026-11-01",
            source: "typed" as const,
            createdAt: AT,
          })),
        }),
      ],
    });
    expect(await log({})).toEqual({ logged: false, reason: "full" });
  });

  it("names the plan, the day, how many came and the ROTI as Sessions says it on the confirm card", async () => {
    const detail = (p: Record<string, unknown>) => {
      const action = registry.get("tool.training_planner.log_delivery")!;
      return action.confirmDetail!(
        action.paramsSchema.parse({ planId: "tplan_a", date: "2026-11-19", ...p }) as never
      );
    };
    // The card asks in the page's words: a session, not a delivery.
    const log = registry.get("tool.training_planner.log_delivery")!;
    expect(log.confirmLabel).toBe("Log this session");
    expect(confirmWords(log, {}).question).toBe("Log this session?");
    const day = dateWords("2026-11-19");
    expect(await detail({ people: 12, roti: [0, 1, 3, 5, 2] })).toBe(
      `Plan: “Scrum in a morning” · Session: ${day}, 12 people · ROTI 2.7 of 4 from 11 answers`
    );
    expect(await detail({ people: 1, roti: [0, 0, 1, 1, 0], change: "More practice" })).toBe(
      `Plan: “Scrum in a morning” · Session: ${day}, 1 person · ROTI: not enough answers (fewer than 3) · 1 more`
    );
    // All-zero counts are no ROTI, as the write keeps them.
    expect(await detail({ roti: [0, 0, 0, 0, 0], change: "More practice" })).toBe(
      `Plan: “Scrum in a morning” · Session: ${day} · Change next time: “More practice”`
    );
    // The card reads the plan only: nothing is logged.
    expect(stored().deliveries ?? []).toEqual([]);
    // Refusals: a day ahead, an unknown module, no such plan, a full list.
    expect(await detail({ date: "2999-01-01" })).toBeNull();
    expect(await detail({ moduleIds: ["m9"] })).toBeNull();
    expect(await detail({ planId: "nope" })).toBeNull();
    useWorkspaceStore.setState({
      trainingPlans: [
        plan({
          deliveries: Array.from({ length: 24 }, (_, i) => ({
            id: `d${i}`,
            date: "2026-11-01",
            source: "typed" as const,
            createdAt: AT,
          })),
        }),
      ],
    });
    expect(await detail({})).toBeNull();
  });
});

describe("add_question", () => {
  beforeEach(() => useWorkspaceStore.setState({ trainingPlans: [plan()] }));

  it("adds a question once", async () => {
    const out = await run<{ added: boolean; questionId: string }>(
      "tool.training_planner.add_question",
      {
        planId: "tplan_a",
        text: "  How do we size   spikes? ",
      }
    );
    expect(out.added).toBe(true);
    expect(stored().questions).toEqual([{ id: out.questionId, text: "How do we size spikes?" }]);
    expect(
      await run("tool.training_planner.add_question", {
        planId: "tplan_a",
        text: "how do we size spikes?",
      })
    ).toEqual({ added: false, reason: "duplicate" });
  });
});

describe("the MCP path", () => {
  it("reads and writes the user's rows", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === TRAINING_PLAN_KIND ? [plan()] : kind === COMMUNITY_KIND ? [community()] : []
    );
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(plan());
    const listed = await runMcp<{ total: number }>("tool.training_planner.list_state");
    expect(listed.total).toBe(1);
    const ok = await runMcp<{ added: boolean }>("tool.training_planner.add_module", {
      planId: "tplan_a",
      title: "Why Scrum",
      parts: [
        { c: "practice", minutes: 230 },
        { c: "concepts", minutes: 20 },
      ],
    });
    expect(ok).toEqual({ added: false, reason: "too_long" });
    const added = await runMcp<{ added: boolean }>("tool.training_planner.add_module", {
      planId: "tplan_a",
      title: "Why Scrum",
    });
    expect(added.added).toBe(true);
    const [userId, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect([userId, kind]).toEqual(["test-user", TRAINING_PLAN_KIND]);
    expect((row as TrainingPlan).modules).toHaveLength(1);
    expect(ws().trainingPlans).toEqual([]);
  });
});
