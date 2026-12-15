/**
 * tool.sm_growth.* action coverage.
 *
 *   1. registration: list_state and get_step read; record_check,
 *      record_audit, add_step and set_step write without a confirmation,
 *      each with an MCP handler, none kept from visitors (the person's own
 *      data); every refusal flag reads as a failure in the chat; the
 *      descriptions' ids are the content's
 *   2. list_state: the latest check and the one before, the latest audit's
 *      sections and open lines (sent only while the card is there), the
 *      open steps; examples left out; under 5,500 characters at its caps
 *   3. get_step: the step in full, an example's not found, under 5,500
 *   4. record_check: the same self round Save my answers writes, named by
 *      the user's own checks (never the example's); missing, unknown and
 *      future refused
 *   5. record_audit, add_step and set_step: their writes and refusals
 *   6. confirm cards: record_check and record_audit name the check or audit
 *      and count the answers in the page's words; add_step names the area by
 *      its label and the step; set_step names the step,
 *      the status, a cleared due date and the evidence; null on each refusal
 *   7. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { SM_GROWTH_RESULT_MAX } from "@/lib/actions/tools/sm-growth";
import { FAILURE_FLAGS } from "@/lib/agent/tool-result-text";
import { readsOnly } from "@/lib/agent/tool-label";
import { loadInstrument } from "@/lib/assessments/catalog";
import { SM_AUDIT_ITEMS } from "@/lib/sm-growth/audit";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  SM_AUDIT_KIND,
  SM_GROWTH_STEP_KIND,
  type AssessmentRound,
  type SmAudit,
  type SmAuditAnswer,
  type SmGrowthStep,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

import "@/lib/actions/tools/sm-growth";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const action = (id: string) => registry.get(`tool.sm_growth.${id}`)!;
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await action(id).handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await action(id).mcpHandler!(params, ctx())) as T;

const AT = "2026-11-01T10:00:00.000Z";
const STATEMENTS = [
  "emp-visible",
  "emp-explain",
  "emp-evidence",
  "emp-adapt",
  "evt-purpose",
  "evt-timebox",
  "evt-quiet",
  "evt-outcome",
  "self-assign",
  "self-questions",
  "self-conflict",
  "self-skills",
  "done-shared",
  "done-hold",
  "done-revisit",
  "done-debt",
  "clear-track",
  "clear-escalate",
  "clear-protect",
  "clear-coach",
  "prod-goal",
  "prod-backlog",
  "prod-stakeholders",
  "prod-refine",
  "org-teach",
  "org-barriers",
  "org-network",
  "org-measures",
  "refl-feedback",
  "refl-learn",
  "refl-try",
  "refl-notes",
];
const ratings = (value: number) => Object.fromEntries(STATEMENTS.map((id) => [id, value]));
const auditAnswers = (answer: SmAuditAnswer, except: Record<string, SmAuditAnswer> = {}) =>
  Object.fromEntries(SM_AUDIT_ITEMS.map((i) => [i.id, except[i.id] ?? answer]));

function check(date: string, value: number, id = `asmt_${date}`): AssessmentRound {
  const counts = Object.fromEntries(
    STATEMENTS.map((s) => {
      const row = [0, 0, 0, 0, 0];
      row[value - 1] = 1;
      return [s, row];
    })
  );
  return {
    id,
    toolId: "sm-growth",
    instrumentId: "sm-competency",
    version: 1,
    name: "Round 1",
    date,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts,
    createdAt: AT,
    updatedAt: AT,
  };
}

function step(o: Partial<SmGrowthStep> = {}): SmGrowthStep {
  return {
    id: "gstep_s1",
    area: "events",
    text: "Open every event with its purpose",
    source: "own",
    status: "todo",
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

function audit(answers: Record<string, SmAuditAnswer>, o: Partial<SmAudit> = {}): SmAudit {
  return {
    id: "saud_a1",
    version: 1,
    day: "2026-11-20",
    lines: Object.entries(answers).map(([itemId, answer]) => ({ itemId, answer })),
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

interface ListResult {
  areas: { id: string; label: string }[];
  check: {
    roundId: string;
    overall: number | null;
    areas: { id: string; mean: number | null; band: string | null }[];
  } | null;
  previous: { roundId: string } | null;
  checks: number;
  audit: {
    auditId: string;
    sections: { id: string; pct: number | null; notSure: number }[];
    open: { itemId: string; answer: string; sentToRetro: boolean; text: string }[];
    moreOpen: number;
  } | null;
  steps: {
    open: { id: string; status: string; evidence: number; text: string }[];
    moreOpen: number;
    done: number;
    dropped: number;
  };
}

beforeEach(() => {
  useWorkspaceStore.setState({
    assessmentRounds: [],
    smAudits: [],
    smGrowthSteps: [],
    retroBoards: [],
  });
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.sm_growth: registration", () => {
  it("reads with list_state and get_step, writes with the four others, all open to visitors", () => {
    for (const name of ["list_state", "get_step"]) {
      expect(action(name).category, name).toBe("read");
      expect(readsOnly({ verb: name.replace("_", " ") } as never), name).toBe(true);
    }
    for (const name of ["record_check", "record_audit", "add_step", "set_step"]) {
      expect(action(name).category, name).toBe("write");
      expect(action(name).requiresConfirmation, name).toBe(false);
      expect(readsOnly({ verb: name.replace("_", " ") } as never), name).toBe(false);
    }
    for (const name of [
      "list_state",
      "get_step",
      "record_check",
      "record_audit",
      "add_step",
      "set_step",
    ]) {
      expect(action(name).mcpHandler, name).toBeTypeOf("function");
      expect(action(name).visitor, name).not.toBe(false);
    }
  });

  it("refuses only with flags the chat reads as a failure", () => {
    for (const flag of ["recorded", "added", "updated"]) {
      expect(FAILURE_FLAGS as readonly string[]).toContain(flag);
    }
  });

  it("names every statement and audit line its content has", async () => {
    const inst = (await loadInstrument("sm-competency"))!;
    expect(inst.items.map((i) => i.id)).toEqual(STATEMENTS);
    const checkText = action("record_check").description;
    for (const id of STATEMENTS) expect(checkText, id).toContain(id);
    const auditText = action("record_audit").description;
    expect(auditText).toContain(`${SM_AUDIT_ITEMS.length} lines`);
    for (const i of SM_AUDIT_ITEMS) expect(auditText, i.id).toContain(i.id);
  });
});

describe("tool.sm_growth.list_state", () => {
  it("gives the latest check, the one before, the audit and the open steps, leaving examples out", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [
        check("2026-08-01", 2, "old"),
        check("2026-11-01", 4, "new"),
        check("2026-11-25", 5, exampleId("c")),
      ],
      smAudits: [
        {
          ...audit({}),
          lines: Object.entries(
            auditAnswers("yes", {
              "sprint-length": "no",
              "daily-goal": "partly",
              "review-next": "not-sure",
            })
          ).map(([itemId, answer]) =>
            itemId === "sprint-length"
              ? {
                  itemId,
                  answer,
                  sentTo: [{ route: "retro-action" as const, targetId: "card-1", at: AT }],
                }
              : { itemId, answer }
          ),
        },
        audit(auditAnswers("no"), { id: exampleId("a"), day: "2026-11-30" }),
      ],
      smGrowthSteps: [
        step({ id: "a", status: "todo" }),
        step({
          id: "b",
          status: "doing",
          text: "Doing one",
          evidence: [{ id: "e1", day: "2026-11-02", text: "Tried it" }],
        }),
        step({ id: "c", status: "done" }),
        step({ id: "d", status: "dropped" }),
        step({ id: exampleId("s"), status: "doing" }),
      ],
      retroBoards: [{ id: "board", cards: [{ id: "card-1" }] }] as never,
    });
    const out = await run<ListResult>("list_state");
    expect(out.areas).toHaveLength(8);
    expect(out.checks).toBe(2);
    expect(out.check).toMatchObject({ roundId: "new", overall: 4 });
    expect(out.check!.areas[0]).toEqual({ id: "empiricism", mean: 4, band: "Strong" });
    expect(out.previous).toMatchObject({ roundId: "old" });
    expect(out.audit!.sections.find((s) => s.id === "review")).toMatchObject({ notSure: 1 });
    expect(out.audit!.open.map((o) => [o.itemId, o.answer, o.sentToRetro])).toEqual([
      ["sprint-length", "no", true],
      ["daily-goal", "partly", false],
    ]);
    expect(out.steps.open.map((s) => [s.id, s.status, s.evidence])).toEqual([
      ["b", "doing", 1],
      ["a", "todo", 0],
    ]);
    expect(out.steps).toMatchObject({ moreOpen: 0, done: 1, dropped: 1 });

    // The card deleted, the line isn't sent any more.
    useWorkspaceStore.setState({ retroBoards: [] });
    expect((await run<ListResult>("list_state")).audit!.open[0].sentToRetro).toBe(false);
  });

  it("is empty-handed with nothing saved", async () => {
    const out = await run<ListResult>("list_state");
    expect(out).toMatchObject({ check: null, previous: null, checks: 0, audit: null });
    expect(out.steps).toEqual({ open: [], moreOpen: 0, done: 0, dropped: 0 });
  });

  it("stays under 5,500 characters at its caps, with quotes and 3-byte text", async () => {
    const worst = '"\\€'.repeat(70);
    useWorkspaceStore.setState({
      assessmentRounds: [check("2026-10-01", 2), check("2026-11-01", 3)],
      smAudits: [audit(auditAnswers("no"))],
      smGrowthSteps: Array.from({ length: 30 }, (_, i) =>
        step({ id: `gstep_${String(i).padStart(8, "0")}`, text: worst, due: "2026-12-31" })
      ),
    });
    const out = await run<ListResult>("list_state");
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(SM_GROWTH_RESULT_MAX);
    expect(out.steps.open.length + out.steps.moreOpen).toBe(30);
    expect(out.audit!.open.length + out.audit!.moreOpen).toBe(SM_AUDIT_ITEMS.length);
  });
});

describe("tool.sm_growth.get_step", () => {
  it("gives a step in full, and nothing for an example or an unknown id", async () => {
    useWorkspaceStore.setState({
      smGrowthSteps: [
        step({
          why: "Because",
          due: "2026-12-10",
          evidence: [{ id: "e1", day: "2026-11-02", text: "Tried" }],
        }),
        step({ id: exampleId("x") }),
      ],
    });
    expect(await run("get_step", { stepId: "gstep_s1" })).toEqual({
      found: true,
      id: "gstep_s1",
      area: "events",
      text: "Open every event with its purpose",
      why: "Because",
      status: "todo",
      due: "2026-12-10",
      doneAt: null,
      source: "own",
      evidence: [{ day: "2026-11-02", text: "Tried" }],
    });
    expect(await run("get_step", { stepId: exampleId("x") })).toEqual({ found: false });
    expect(await run("get_step", { stepId: "nope" })).toEqual({ found: false });
  });

  it("stays under 5,500 characters with ten long pieces of evidence", async () => {
    const worst = '"\\€'.repeat(170);
    useWorkspaceStore.setState({
      smGrowthSteps: [
        step({
          text: worst.slice(0, 200),
          why: worst.slice(0, 200),
          evidence: Array.from({ length: 10 }, (_, i) => ({
            id: `e${i}`,
            day: "2026-11-02",
            text: worst,
          })),
        }),
      ],
    });
    const out = await run<{ evidence: unknown[] }>("get_step", { stepId: "gstep_s1" });
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(SM_GROWTH_RESULT_MAX);
    expect(out.evidence).toHaveLength(10);
  });
});

describe("tool.sm_growth.record_check", () => {
  it("writes the same self round Save my answers does", async () => {
    const out = await run<{ recorded: true; roundId: string }>("record_check", {
      answers: ratings(3),
      day: "2026-11-15",
    });
    expect(out.recorded).toBe(true);
    const [row] = ws().assessmentRounds!;
    expect(row).toMatchObject({
      id: out.roundId,
      toolId: "sm-growth",
      instrumentId: "sm-competency",
      version: 1,
      name: "Round 1",
      date: "2026-11-15",
      audience: "self",
      source: "self",
      responses: 1,
      minN: 1,
    });
    expect(row.counts["evt-quiet"]).toEqual([0, 0, 1, 0, 0]);
    expect(Object.keys(row.counts)).toHaveLength(32);
  });

  it("names the check by the user's own checks, never counting the example's", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [
        check("2026-08-01", 3, exampleId("smg-check-1")),
        check("2026-11-01", 3, exampleId("smg-check-2")),
      ],
    });
    const first = await run<{ recorded: true; roundId: string }>("record_check", {
      answers: ratings(3),
      day: "2026-11-15",
    });
    expect(ws().assessmentRounds!.find((r) => r.id === first.roundId)?.name).toBe("Round 1");
    const second = await run<{ recorded: true; roundId: string }>("record_check", {
      answers: ratings(4),
      day: "2026-11-16",
    });
    expect(ws().assessmentRounds!.find((r) => r.id === second.roundId)?.name).toBe("Round 2");
  });

  it("refuses missing statements, an unknown one, and a day in the future", async () => {
    const some = ratings(3);
    delete some["refl-notes"];
    delete some["emp-visible"];
    expect(await run("record_check", { answers: some })).toEqual({
      recorded: false,
      reason: "missing",
      missing: ["emp-visible", "refl-notes"],
    });
    expect(await run("record_check", { answers: { ...ratings(3), "made-up": 2 } })).toEqual({
      recorded: false,
      reason: "unknown_item",
      items: ["made-up"],
    });
    expect(await run("record_check", { answers: ratings(3), day: "2999-01-01" })).toEqual({
      recorded: false,
      reason: "future_day",
    });
    expect(ws().assessmentRounds).toEqual([]);
  });
});

describe("tool.sm_growth.record_audit", () => {
  it("writes every line in the content's order, Not sure kept", async () => {
    const out = await run<{ recorded: true; auditId: string }>("record_audit", {
      answers: auditAnswers("yes", { "plan-why": "not-sure" }),
    });
    expect(out.auditId).toMatch(/^saud_/);
    const [a] = ws().smAudits!;
    expect(a).toMatchObject({ id: out.auditId, version: 1, day: todayLocalISO() });
    expect(a.lines.map((l) => l.itemId)).toEqual(SM_AUDIT_ITEMS.map((i) => i.id));
    expect(a.lines.find((l) => l.itemId === "plan-why")!.answer).toBe("not-sure");
  });

  it("refuses a missing line, an unknown one and a future day", async () => {
    const some = auditAnswers("yes");
    delete some["daily-plan"];
    expect(await run("record_audit", { answers: some })).toEqual({
      recorded: false,
      reason: "missing",
      missing: ["daily-plan"],
    });
    expect(
      await run("record_audit", { answers: { ...auditAnswers("no"), nope: "yes" } })
    ).toMatchObject({
      recorded: false,
      reason: "unknown_item",
    });
    expect(await run("record_audit", { answers: auditAnswers("no"), day: "2999-01-01" })).toEqual({
      recorded: false,
      reason: "future_day",
    });
    expect(ws().smAudits).toEqual([]);
  });
});

describe("tool.sm_growth.add_step and set_step", () => {
  it("adds a step in To do as Amr's, refusing an unknown area, a duplicate and a full plan", async () => {
    const out = await run<{ added: true; stepId: string }>("add_step", {
      area: "product",
      text: "Pair with the Product Owner weekly",
      why: "Lowest area",
      due: "2026-12-20",
    });
    expect(out.added).toBe(true);
    expect(ws().smGrowthSteps![0]).toMatchObject({
      id: out.stepId,
      area: "product",
      source: "ai",
      status: "todo",
      why: "Lowest area",
      due: "2026-12-20",
    });
    expect(await run("add_step", { area: "nope", text: "x" })).toEqual({
      added: false,
      reason: "unknown_area",
    });
    expect(
      await run("add_step", { area: "product", text: " pair with the product owner WEEKLY " })
    ).toEqual({
      added: false,
      reason: "duplicate",
    });
    useWorkspaceStore.setState({
      smGrowthSteps: Array.from({ length: 30 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
    });
    expect(await run("add_step", { area: "events", text: "One more" })).toEqual({
      added: false,
      reason: "full",
    });
  });

  it("moves a step (Done dated), sets and clears its due day, and adds evidence", async () => {
    useWorkspaceStore.setState({ smGrowthSteps: [step()] });
    expect(
      await run("set_step", { stepId: "gstep_s1", status: "done", due: "2026-12-24" })
    ).toEqual({
      updated: true,
    });
    expect(ws().smGrowthSteps![0]).toMatchObject({
      status: "done",
      doneAt: todayLocalISO(),
      due: "2026-12-24",
    });
    await run("set_step", {
      stepId: "gstep_s1",
      status: "todo",
      due: null,
      evidence: "Tried it twice",
    });
    const s = ws().smGrowthSteps![0];
    expect(s.status).toBe("todo");
    expect(s.doneAt).toBeUndefined();
    expect(s.due).toBeUndefined();
    expect(s.evidence).toEqual([
      { id: expect.stringMatching(/^gev_/), day: todayLocalISO(), text: "Tried it twice" },
    ]);
  });

  it("refuses an unknown step, an example, a full evidence list and a reopen past the cap", async () => {
    const full = Array.from({ length: 10 }, (_, i) => ({
      id: `e${i}`,
      day: "2026-11-01",
      text: "x",
    }));
    useWorkspaceStore.setState({
      smGrowthSteps: [
        step({ id: "ev", evidence: full }),
        step({ id: exampleId("x") }),
        step({ id: "closed", status: "dropped", text: "Closed" }),
        ...Array.from({ length: 29 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
      ],
    });
    expect(await run("set_step", { stepId: "nope", status: "doing" })).toEqual({
      updated: false,
      reason: "not_found",
    });
    expect(await run("set_step", { stepId: exampleId("x"), status: "doing" })).toEqual({
      updated: false,
      reason: "example",
    });
    expect(await run("set_step", { stepId: "ev", evidence: "more" })).toEqual({
      updated: false,
      reason: "evidence_full",
    });
    expect(await run("set_step", { stepId: "closed", status: "todo" })).toEqual({
      updated: false,
      reason: "full",
    });
  });
});

describe("tool.sm_growth confirm cards", () => {
  const detail = async (id: string, p: Record<string, unknown>) => {
    const a = action(id);
    return a.confirmDetail!(a.paramsSchema.parse(p) as never);
  };

  it("names the check it saves, how many statements and each rating's count, null when it would refuse", async () => {
    useWorkspaceStore.setState({
      assessmentRounds: [check("2026-11-01", 3), check("2026-08-01", 3, exampleId("smg-check-1"))],
    });
    const answers = {
      ...ratings(4),
      ...Object.fromEntries(STATEMENTS.slice(0, 4).map((s) => [s, 1])),
    };
    expect(await detail("record_check", { answers, day: "2026-11-15" })).toBe(
      "My check: “Round 2”, 15 Nov 2026 · 32 statements rated · 4 Not yet, 28 Reliably"
    );
    const some = ratings(3);
    delete some["refl-notes"];
    expect(await detail("record_check", { answers: some })).toBeNull();
    expect(await detail("record_check", { answers: { ...ratings(3), "made-up": 2 } })).toBeNull();
    expect(await detail("record_check", { answers: ratings(3), day: "2999-01-01" })).toBeNull();
  });

  it("names the audit by its day, how many lines and each answer's count, null when it would refuse", async () => {
    const answers = auditAnswers("yes", {
      "plan-why": "not-sure",
      "daily-plan": "no",
      "review-next": "partly",
      "retro-dod": "partly",
    });
    expect(await detail("record_audit", { answers, day: "2026-12-01" })).toBe(
      "Scrum audit: 1 Dec 2026 · 28 lines answered · 24 Yes, 2 Partly, 1 No, 1 Not sure"
    );
    const some = auditAnswers("yes");
    delete some["daily-plan"];
    expect(await detail("record_audit", { answers: some })).toBeNull();
    expect(
      await detail("record_audit", { answers: { ...auditAnswers("no"), nope: "yes" } })
    ).toBeNull();
    expect(
      await detail("record_audit", { answers: auditAnswers("no"), day: "2999-01-01" })
    ).toBeNull();
  });

  it("names the step by its text, the status it moves to, a cleared due date and the evidence", async () => {
    useWorkspaceStore.setState({ smGrowthSteps: [step({ due: "2026-12-20" })] });
    expect(
      await detail("set_step", {
        stepId: "gstep_s1",
        status: "done",
        due: null,
        evidence: "Tried it twice",
      })
    ).toBe(
      "Step: “Open every event with its purpose” · Status: Done · Clears the due date · 1 more"
    );
    expect(await detail("set_step", { stepId: "gstep_s1", due: "2026-12-24" })).toBe(
      "Step: “Open every event with its purpose” · Due: 24 Dec 2026"
    );
    // Its own status again changes nothing, so the card leaves it out.
    expect(
      await detail("set_step", { stepId: "gstep_s1", status: "todo", evidence: "Tried it twice" })
    ).toBe("Step: “Open every event with its purpose” · Adds evidence: “Tried it twice”");
  });

  it("names the area by its label and the step add_step adds, null when it would refuse", async () => {
    const card = await detail("add_step", {
      area: "product",
      text: "Pair with the Product Owner weekly",
      due: "2026-12-20",
    });
    expect(card).toBe(
      "Area: Helping the Product Owner · Step: “Pair with the Product Owner weekly” · Due: 20 Dec 2026"
    );
    expect(await detail("add_step", { area: "events", text: "Ask why", why: "Lowest area" })).toBe(
      "Area: Events that work · Step: “Ask why” · Why: “Lowest area”"
    );
    useWorkspaceStore.setState({
      smGrowthSteps: [
        step(),
        ...Array.from({ length: 29 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
      ],
    });
    expect(await detail("add_step", { area: "nope", text: "x" })).toBeNull();
    expect(
      await detail("add_step", { area: "events", text: " open every event with its PURPOSE " })
    ).toBeNull();
    expect(await detail("add_step", { area: "events", text: "One more" })).toBeNull();
  });

  it("is null for each step set_step refuses", async () => {
    const full = Array.from({ length: 10 }, (_, i) => ({
      id: `e${i}`,
      day: "2026-11-01",
      text: "x",
    }));
    useWorkspaceStore.setState({
      smGrowthSteps: [
        step({ id: "ev", evidence: full }),
        step({ id: exampleId("x") }),
        step({ id: "closed", status: "dropped", text: "Closed" }),
        ...Array.from({ length: 29 }, (_, i) => step({ id: `s${i}`, text: `Step ${i}` })),
      ],
    });
    expect(await detail("set_step", { stepId: "nope", status: "doing" })).toBeNull();
    expect(await detail("set_step", { stepId: exampleId("x"), status: "doing" })).toBeNull();
    expect(await detail("set_step", { stepId: "ev", evidence: "more" })).toBeNull();
    expect(await detail("set_step", { stepId: "closed", status: "todo" })).toBeNull();
  });
});

describe("tool.sm_growth over MCP", () => {
  it("reads the user's rows and writes them back to the server", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) => {
      if (kind === ASSESSMENT_ROUND_KIND) return [check("2026-11-01", 4)] as never;
      if (kind === SM_GROWTH_STEP_KIND) return [step()] as never;
      return [];
    });
    const out = await runMcp<ListResult>("list_state");
    expect(out.checks).toBe(1);
    expect(out.steps.open).toHaveLength(1);

    await runMcp("set_step", { stepId: "gstep_s1", status: "doing" });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      SM_GROWTH_STEP_KIND,
      expect.objectContaining({ id: "gstep_s1", status: "doing" })
    );
    await runMcp("record_audit", { answers: auditAnswers("yes") });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      SM_AUDIT_KIND,
      expect.objectContaining({ version: 1 })
    );
    // The server's day is UTC: the day after it is still accepted.
    const tomorrow = new Date(Date.now() + 86_400_000);
    const p = (n: number) => String(n).padStart(2, "0");
    const day = `${tomorrow.getFullYear()}-${p(tomorrow.getMonth() + 1)}-${p(tomorrow.getDate())}`;
    expect(await runMcp("record_check", { answers: ratings(2), day })).toMatchObject({
      recorded: true,
    });
    expect(ws().assessmentRounds).toEqual([]);
  });
});
