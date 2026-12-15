/**
 * tool.hiring_kit.* action coverage.
 *
 *   1. registration: list_state and suggest_questions read; add_questions,
 *      add_competency and set_status write without a confirmation; each has
 *      an MCP handler; none is kept from visitors; list_state says no action
 *      reads candidates.
 *   2. list_state: every plan with its question checks and gaps, examples
 *      marked and left out of the total, in the browser and over MCP.
 *   3. suggest_questions: bank questions the plan doesn't have.
 *   4. add_questions, add_competency, set_status in the browser and over
 *      MCP: a locked plan refused ("locked"), examples refused, caps,
 *      repeats skipped, and a question that isn't about the work never
 *      added.
 *   5. The workspace.hiring_plan CRUD: an update that clears lockedAt is
 *      refused with the lock sentence, and nothing changes.
 *   6. Privacy: no action file or API route names the candidate store, and
 *      this file imports nothing from lib/hiring/candidates.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const rows = vi.hoisted(() => ({ plans: [] as unknown[], writes: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async () => rows.plans),
    serverUpsertEntity: vi.fn(async (_u: string, _k: string, row: unknown) => {
      rows.writes.push(row);
    }),
    serverGetEntity: vi.fn(async () => null),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { HIRING_PLAN_KIND, type HiringPlan } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { HIRING_LOCKED_TEXT } from "@/lib/hiring/lock";
import { bankFor, bankQuestion } from "@/lib/hiring/bank";
import { quotedWords } from "@/lib/actions/confirm-words";
import * as serverStore from "@/lib/actions/server-store";

import "@/lib/actions/tools/hiring-kit";
import "@/lib/actions/workspace";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;
const ws = () => useWorkspaceStore.getState();

const AT = "2026-11-30T09:00:00.000Z";
const T = "tool.hiring_kit";

const plan = (over: Partial<HiringPlan> = {}): HiringPlan => ({
  id: "hire_a",
  role: "Scrum Master",
  template: "scrum-master",
  status: "open",
  competencies: [
    { id: "c1", name: "Facilitation", weight: 3, bankId: "sm-facilitation" },
    { id: "c2", name: "Handling conflict", weight: 2 },
  ],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Do you like running meetings?",
      kind: "past",
      lookFor: ["A signal"],
    },
  ],
  stages: [{ id: "s1", name: "Panel", minutes: 60, questionIds: ["q1"], interviewers: ["Ana"] }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const lockedPlan = () => plan({ id: "hire_l", lockedAt: AT });
const examplePlan = () => plan({ id: exampleId("hiring-plan") });

beforeEach(() => {
  rows.plans = [];
  rows.writes = [];
  vi.clearAllMocks();
  useWorkspaceStore.setState({ hiringPlans: [] });
});

describe("registration", () => {
  it("files two reads and three writes, each with an MCP handler, none kept from visitors", () => {
    const reads = ["list_state", "suggest_questions"];
    const writes = ["add_questions", "add_competency", "set_status"];
    for (const name of [...reads, ...writes]) {
      const a = registry.get(`${T}.${name}`);
      expect(a, name).toBeDefined();
      expect(a!.category, name).toBe(reads.includes(name) ? "read" : "write");
      expect(a!.mcpHandler, name).toBeTypeOf("function");
      expect(a!.visitor, name).not.toBe(false);
      if (writes.includes(name)) expect(a!.requiresConfirmation, name).toBe(false);
    }
    expect(registry.get(`${T}.list_state`)!.description).toContain(
      "Candidates, their notes, scores and decisions are never listed: no action reads them."
    );
  });
});

describe("list_state", () => {
  it("lists every plan with question checks and gaps, examples marked and not counted", async () => {
    useWorkspaceStore.setState({
      hiringPlans: [plan(), examplePlan(), { id: 7 } as unknown as HiringPlan],
    });
    const out = await run<{
      total: number;
      plans: {
        id: string;
        example: boolean;
        locked: boolean;
        competencies: { id: string; questions: number }[];
        questions: { flags: string[] }[];
        gaps: string[];
        summary: string | null;
      }[];
    }>(`${T}.list_state`);
    expect(out.total).toBe(1);
    expect(out.plans.map((p) => [p.id, p.example])).toEqual([
      ["hire_a", false],
      [exampleId("hiring-plan"), true],
    ]);
    const [a] = out.plans;
    expect(a.locked).toBe(false);
    expect(a.summary).toBeNull();
    expect(a.competencies.map((c) => c.questions)).toEqual([1, 0]);
    expect(a.questions[0].flags).toEqual(["closed", "vague"]);
    expect(a.gaps).toContain("No question asks about Handling conflict yet.");
  });

  it("reads the user's rows over MCP", async () => {
    rows.plans = [lockedPlan()];
    const out = await runMcp<{ total: number; plans: { locked: boolean; lockedAt: string }[] }>(
      `${T}.list_state`
    );
    expect(serverStore.serverListEntities).toHaveBeenCalledWith("test-user", HIRING_PLAN_KIND);
    expect(out.total).toBe(1);
    expect(out.plans[0]).toMatchObject({ locked: true, lockedAt: AT });
  });
});

describe("suggest_questions", () => {
  it("suggests bank questions for the competency the plan doesn't have", async () => {
    const bank = bankFor("sm-facilitation");
    useWorkspaceStore.setState({
      hiringPlans: [
        plan({
          questions: [
            {
              id: "q1",
              competencyId: "c1",
              text: bank[0].text,
              kind: "past",
              lookFor: ["x"],
              bankId: bank[0].id,
            },
          ],
        }),
      ],
    });
    const out = await run<{ questions: { bankId: string }[] }>(`${T}.suggest_questions`, {
      planId: "hire_a",
      competencyId: "c1",
    });
    expect(out.questions.map((q) => q.bankId)).toEqual(bank.slice(1).map((q) => q.id));
    const two = await run<{ questions: unknown[] }>(`${T}.suggest_questions`, {
      planId: "hire_a",
      competencyId: "c2",
      count: 1,
    });
    expect(two.questions).toHaveLength(1);
    expect(await run(`${T}.suggest_questions`, { planId: "nope", competencyId: "c1" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await run(`${T}.suggest_questions`, { planId: "hire_a", competencyId: "zz" })).toEqual({
      ok: false,
      reason: "unknown_competency",
    });
  });
});

describe("add_questions", () => {
  it("adds typed and bank questions, skipping repeats and never one about something else", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan()] });
    const out = await run<{ added: number; skipped: number; flags: { codes: string[] }[] }>(
      `${T}.add_questions`,
      {
        planId: "hire_a",
        competencyId: "c2",
        questions: [
          {
            text: "Tell me about a disagreement you helped a team settle at work.",
            kind: "past",
            lookFor: ["Heard both sides"],
          },
          {
            text: "Tell me about your family and how it affects your hours.",
            kind: "past",
            lookFor: ["x"],
          },
          { text: "Do you like running meetings?", kind: "past", lookFor: ["x"] },
          {
            text: "Can you handle conflict well in a team you lead?",
            kind: "situation",
            lookFor: ["x"],
          },
        ],
        bankIds: ["sm-conflict-1", "no-such-question"],
      }
    );
    expect(out.added).toBe(3);
    expect(out.skipped).toBe(3);
    expect(out.flags).toEqual([{ questionId: expect.any(String), codes: ["closed"] }]);
    const stored = ws().hiringPlans![0];
    expect(stored.questions.map((q) => q.text)).not.toContain(
      "Tell me about your family and how it affects your hours."
    );
    expect(stored.questions.find((q) => q.bankId === "sm-conflict-1")?.competencyId).toBe("c2");
    expect(stored.updatedAt).not.toBe(AT);
  });

  it("refuses a locked plan, an example, an unknown competency and nothing new", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan(), lockedPlan(), examplePlan()] });
    const q = [{ text: "Tell me about a meeting you rescued.", kind: "past", lookFor: ["x"] }];
    expect(
      await run(`${T}.add_questions`, { planId: "hire_l", competencyId: "c1", questions: q })
    ).toEqual({
      added: false,
      reason: "locked",
    });
    expect(
      await run(`${T}.add_questions`, {
        planId: exampleId("hiring-plan"),
        competencyId: "c1",
        questions: q,
      })
    ).toEqual({ added: false, reason: "example" });
    expect(
      await run(`${T}.add_questions`, { planId: "hire_a", competencyId: "zz", questions: q })
    ).toEqual({
      added: false,
      reason: "unknown_competency",
    });
    expect(
      await run(`${T}.add_questions`, { planId: "nope", competencyId: "c1", questions: q })
    ).toEqual({
      added: false,
      reason: "not_found",
    });
    expect(
      await run(`${T}.add_questions`, {
        planId: "hire_a",
        competencyId: "c1",
        questions: [{ text: "Do you like running meetings?", kind: "past", lookFor: ["x"] }],
      })
    ).toEqual({ added: false, reason: "nothing_new" });
    expect(ws().hiringPlans!.find((p) => p.id === "hire_l")!.questions).toHaveLength(1);
  });

  it("names the role, the competency and the questions that go in on the confirm card", async () => {
    const action = registry.get(`${T}.add_questions`)!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({ hiringPlans: [plan(), lockedPlan(), examplePlan()] });
    // A repeat and a question about something that isn't the work are left out, as the write leaves them.
    expect(
      await detail({
        planId: "hire_a",
        competencyId: "c2",
        questions: [
          {
            text: "Tell me about your family and how it affects your hours.",
            kind: "past",
            lookFor: ["x"],
          },
          { text: "Do you like running meetings?", kind: "past", lookFor: ["x"] },
          { text: "Tell me about a hard disagreement.", kind: "past", lookFor: ["x"] },
          { text: "Walk me through a hard retro.", kind: "situation", lookFor: ["x"] },
          { text: "Tell me about a team you calmed down.", kind: "past", lookFor: ["x"] },
        ],
      })
    ).toBe(
      "Role: “Scrum Master” · Competency: “Handling conflict” · Questions: “Tell me about a hard disagreement.”, “Walk me through a hard retro.” and 1 more"
    );
    // A bank question by its words, never its bank id.
    expect(
      await detail({ planId: "hire_a", competencyId: "c1", bankIds: ["sm-facilitation-1"] })
    ).toBe(
      `Role: “Scrum Master” · Competency: “Facilitation” · Questions: ${quotedWords(bankQuestion("sm-facilitation-1")!.text)}`
    );
    // The card reads the plan only: nothing is written.
    expect(ws().hiringPlans!.find((p) => p.id === "hire_a")!.questions).toHaveLength(1);
    // add_questions would refuse: the card falls back to its own reading.
    const q = [{ text: "Tell me about a meeting you rescued.", kind: "past", lookFor: ["x"] }];
    for (const [planId, competencyId] of [
      ["hire_l", "c1"],
      [exampleId("hiring-plan"), "c1"],
      ["hire_a", "zz"],
      ["nope", "c1"],
    ]) {
      expect(await detail({ planId, competencyId, questions: q }), planId).toBeNull();
    }
    expect(
      await detail({
        planId: "hire_a",
        competencyId: "c1",
        questions: [{ text: "Do you like running meetings?", kind: "past", lookFor: ["x"] }],
      })
    ).toBeNull();
  });

  it("refuses a full plan", async () => {
    const full = plan({
      questions: Array.from({ length: 40 }, (_, i) => ({
        id: `q${i}`,
        competencyId: "c1",
        text: `Tell me about piece of work number ${i}.`,
        kind: "past" as const,
        lookFor: ["x"],
      })),
      stages: [],
    });
    useWorkspaceStore.setState({ hiringPlans: [full] });
    expect(
      await run(`${T}.add_questions`, {
        planId: "hire_a",
        competencyId: "c1",
        bankIds: ["sm-facilitation-1"],
      })
    ).toEqual({ added: false, reason: "full" });
    const action = registry.get(`${T}.add_questions`)!;
    expect(
      await action.confirmDetail!(
        action.paramsSchema.parse({
          planId: "hire_a",
          competencyId: "c1",
          bankIds: ["sm-facilitation-1"],
        }) as never
      )
    ).toBeNull();
  });

  it("writes the user's row over MCP, and refuses a locked one there too", async () => {
    rows.plans = [plan(), lockedPlan()];
    const out = await runMcp<{ added: number }>(`${T}.add_questions`, {
      planId: "hire_a",
      competencyId: "c1",
      bankIds: ["sm-facilitation-1"],
    });
    expect(out.added).toBe(1);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      HIRING_PLAN_KIND,
      expect.objectContaining({ id: "hire_a" })
    );
    expect(
      await runMcp(`${T}.add_questions`, {
        planId: "hire_l",
        competencyId: "c1",
        bankIds: ["sm-facilitation-2"],
      })
    ).toEqual({ added: false, reason: "locked" });
    expect(rows.writes).toHaveLength(1);
  });

  it("never adds a clean question whose follow-up or look-for asks about something else, over MCP", async () => {
    rows.plans = [plan()];
    const clean = "Tell me about a time you changed how a team planned its work.";
    expect(
      await runMcp(`${T}.add_questions`, {
        planId: "hire_a",
        competencyId: "c1",
        questions: [
          {
            text: clean,
            kind: "past",
            lookFor: ["Names what changed"],
            followUps: ["Will childcare affect the hours you can work?"],
          },
          {
            text: "Tell me about a review you rescued for a stakeholder.",
            kind: "past",
            lookFor: ["Says whether they have children"],
          },
        ],
      })
    ).toEqual({ added: false, reason: "nothing_new" });
    expect(rows.writes).toEqual([]);
    const out = await runMcp<{ added: number; skipped: number }>(`${T}.add_questions`, {
      planId: "hire_a",
      competencyId: "c1",
      questions: [
        {
          text: clean,
          kind: "past",
          lookFor: ["Names what changed"],
          followUps: ["How did you know it helped?"],
        },
        {
          text: "Tell me about a review you rescued for a stakeholder.",
          kind: "past",
          lookFor: ["Names who it was for"],
          followUps: ["Do you plan to have children soon?"],
        },
      ],
    });
    expect(out).toMatchObject({ added: 1, skipped: 1 });
    const written = rows.writes[0] as HiringPlan;
    expect(written.questions.map((q) => q.text)).toEqual(["Do you like running meetings?", clean]);
  });
});

describe("add_competency", () => {
  it("adds a competency at weight 2 by default, and refuses a name taken, a lock or a full plan", async () => {
    useWorkspaceStore.setState({ hiringPlans: [plan(), lockedPlan()] });
    const out = await run<{ added: true; competencyId: string }>(`${T}.add_competency`, {
      planId: "hire_a",
      name: "Learning from evidence",
      high: "Uses data to choose an improvement.",
    });
    expect(out.added).toBe(true);
    expect(ws().hiringPlans![0].competencies.at(-1)).toEqual({
      id: out.competencyId,
      name: "Learning from evidence",
      weight: 2,
      high: "Uses data to choose an improvement.",
    });
    expect(await run(`${T}.add_competency`, { planId: "hire_a", name: "facilitation" })).toEqual({
      added: false,
      reason: "duplicate",
    });
    expect(await run(`${T}.add_competency`, { planId: "hire_l", name: "New" })).toEqual({
      added: false,
      reason: "locked",
    });
    const full = plan({
      id: "hire_f",
      competencies: Array.from({ length: 8 }, (_, i) => ({
        id: `c${i}`,
        name: `C${i}`,
        weight: 2 as const,
      })),
      questions: [],
      stages: [],
    });
    useWorkspaceStore.setState({ hiringPlans: [full] });
    expect(await run(`${T}.add_competency`, { planId: "hire_f", name: "One more" })).toEqual({
      added: false,
      reason: "full",
    });
  });
});

describe("set_status", () => {
  it("closes with closedAt and reopens without it, a locked plan included; examples refused", async () => {
    useWorkspaceStore.setState({ hiringPlans: [lockedPlan(), examplePlan()] });
    expect(await run(`${T}.set_status`, { planId: "hire_l", status: "closed" })).toEqual({
      set: true,
      status: "closed",
    });
    expect(ws().hiringPlans![0]).toMatchObject({ status: "closed", lockedAt: AT });
    expect(ws().hiringPlans![0].closedAt).toBeTruthy();
    await run(`${T}.set_status`, { planId: "hire_l", status: "open" });
    expect(ws().hiringPlans![0].closedAt).toBeUndefined();
    expect(
      await run(`${T}.set_status`, { planId: exampleId("hiring-plan"), status: "closed" })
    ).toEqual({
      set: false,
      reason: "example",
    });
    expect(await runMcp(`${T}.set_status`, { planId: "nope", status: "closed" })).toEqual({
      set: false,
      reason: "not_found",
    });
  });

  it("names the plan by its role on the confirm card, with the status as the page labels it", async () => {
    const action = registry.get(`${T}.set_status`)!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({ hiringPlans: [plan(), examplePlan()] });
    expect(await detail({ planId: "hire_a", status: "closed" })).toBe(
      "Role: “Scrum Master” · Status: Closed"
    );
    expect(await detail({ planId: "hire_a", status: "draft" })).toBe(
      "Role: “Scrum Master” · Status: Draft"
    );
    // set_status would refuse: the card falls back to its own reading.
    expect(await detail({ planId: exampleId("hiring-plan"), status: "closed" })).toBeNull();
    expect(await detail({ planId: "nope", status: "closed" })).toBeNull();
  });
});

describe("the workspace.hiring_plan CRUD", () => {
  it("refuses an update that clears lockedAt, with the lock sentence, and keeps the plan", async () => {
    const locked = lockedPlan();
    useWorkspaceStore.setState({ hiringPlans: [locked] });
    const update = registry.get("workspace.hiring_plan.update")!;
    await expect(
      update.handler({ id: "hire_l", patch: { lockedAt: undefined } }, ctx())
    ).rejects.toThrow(`${HIRING_LOCKED_TEXT} Nothing was saved.`);
    expect(ws().hiringPlans).toEqual([locked]);
  });
});

describe("privacy", () => {
  const ROOT = process.cwd();
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
    });

  it("no action file or API route names the candidate store", () => {
    const scanned = [
      ...files(path.join(ROOT, "src/lib/actions")),
      ...files(path.join(ROOT, "src/app/api")),
    ];
    expect(scanned.length).toBeGreaterThan(100);
    const offenders = scanned.filter((f) => readFileSync(f, "utf8").includes("hiring-candidates"));
    expect(offenders).toEqual([]);
  });

  it("the verbs import nothing from the candidate side", () => {
    const src = readFileSync(path.join(ROOT, "src/lib/actions/tools/hiring-kit.ts"), "utf8");
    expect(src).not.toMatch(/(?:from\s+|import\s*\(\s*)["'][^"']*hiring\/candidates/);
    expect(src).not.toContain("hiring-candidates");
  });
});
