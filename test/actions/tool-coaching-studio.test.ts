/**
 * tool.coaching_studio.* action coverage.
 *
 *   1. registration: list_state and suggest_questions read; start_session,
 *      add_lines, set_status and log_stances write without a confirmation,
 *      each with an MCP handler, none kept from visitors (it's the
 *      visitor's own data), and none is a room verb
 *   2. list_state never holds what's written: a marker planted in every
 *      text field shows only as a self session's title; no person's name,
 *      no team totals; examples listed but left out of the totals
 *   3. suggest_questions: our questions and the fitting Card Decks cards
 *   4. start_session makes a session about your own situation only
 *   5. add_lines / set_status refuse a session with someone you coach,
 *      an example, a done session, an unknown step, a full one, repeats
 *      and a row too big to save; every refusal is {flag: false, reason}
 *   6. log_stances: 20 whole points or bad_total
 *   7. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const bigRows = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/utils/json-bytes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils/json-bytes")>();
  return {
    ...actual,
    jsonBytes: (value: unknown) => (bigRows.on ? Number.MAX_SAFE_INTEGER : actual.jsonBytes(value)),
  };
});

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
import { dateWords } from "@/lib/actions/confirm-words";
import { readSessions } from "@/lib/coaching/model";
import { todayIso } from "@/lib/sprints/series";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COACHING_AGREEMENT_KIND,
  COACHING_SESSION_KIND,
  PRACTICE_PLAN_KIND,
  STANCE_READING_KIND,
  type CoachingAgreement,
  type CoachingSession,
  type PracticePlan,
  type StanceReading,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/coaching-studio";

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
const verb = (name: string) => `tool.coaching_studio.${name}`;

const AT = "2026-11-20T09:00:00.000Z";
const MARK = "ZQXMARK";

const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "My own week",
  self: true,
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = (id: string) => readSessions(ws().coachingSessions ?? []).find((s) => s.id === id);

beforeEach(() => {
  useWorkspaceStore.setState({
    coachingSessions: [],
    coachingAgreements: [],
    stanceReadings: [],
    practicePlans: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.coaching_studio: registration", () => {
  it("reads with list_state and suggest_questions, writes with the other four", () => {
    for (const name of ["list_state", "suggest_questions"]) {
      expect(registry.get(verb(name))?.category, name).toBe("read");
    }
    for (const name of ["start_session", "add_lines", "set_status", "log_stances"]) {
      const action = registry.get(verb(name));
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
    }
    for (const name of [
      "list_state",
      "suggest_questions",
      "start_session",
      "add_lines",
      "set_status",
      "log_stances",
    ]) {
      const action = registry.get(verb(name))!;
      expect(action.mcpHandler, name).toBeDefined();
      expect(action.visitor, name).not.toBe(false);
    }
    expect(registry.list().filter((a) => a.toolId === "tool.coaching_studio")).toHaveLength(6);
  });

  it("says in each description that it never touches a session with someone you coach", () => {
    expect(registry.get(verb("list_state"))!.description).toMatch(/never returns what's written/);
    expect(registry.get(verb("add_lines"))!.description).toMatch(/Your own sessions only/);
    expect(registry.get(verb("start_session"))!.description).toMatch(/about your own situation/);
  });
});

describe("list_state", () => {
  it("never returns what's written, a person's name or a team's totals", async () => {
    const at = (s: string) => `${MARK}-${s}`;
    useWorkspaceStore.setState({
      coachingSessions: [
        session({
          title: at("own-title"),
          about: at("about"),
          kind: "my-time",
          sections: {
            goal: [{ id: "g1", text: at("line"), owner: at("owner") }],
            will: [{ id: "w1", text: at("act"), due: "2000-01-01" }],
          },
        }),
        session({
          id: "csession_2",
          model: "clean",
          self: false,
          title: at("person-title"),
          who: at("who"),
          whoMemberId: at("member"),
          words: [at("word")],
          sections: { explore: [{ id: "e1", text: at("explore") }] },
        }),
        session({
          id: "csession_3",
          model: "oskar",
          self: false,
          who: "Noor",
          title: "x",
          scale: { now: 3, wanted: 8 },
        }),
      ],
      coachingAgreements: [
        {
          id: "cagree_1",
          title: at("agreement-title"),
          parties: [
            { role: "coach", name: at("coach"), agreedAt: AT },
            { role: "coachee", name: at("coachee") },
          ],
          sections: { purpose: [{ id: "p", text: at("purpose") }] },
          reviews: [{ at: AT, note: at("review") }],
          status: "draft",
          createdAt: AT,
          updatedAt: AT,
        } satisfies CoachingAgreement,
      ],
      stanceReadings: [
        {
          id: "stance_1",
          date: "2026-11-20",
          source: "self",
          points: { coach: 15, "note-taker": 5 },
          note: at("note"),
          createdAt: AT,
        },
        {
          id: "stance_2",
          date: "2026-11-21",
          source: "team",
          points: { coach: 37, "team-boss": 23 },
          answers: 6,
          createdAt: AT,
        },
      ] satisfies StanceReading[],
      practicePlans: [
        {
          id: "practice_1",
          scene: "own",
          who: at("plan-who"),
          about: at("plan-about"),
          want: at("plan-want"),
          worry: at("plan-worry"),
          stance: "upset",
          push: "tough",
          takeaways: [{ id: "t1", kind: "note", text: at("takeaway") }],
          practices: 3,
          createdAt: AT,
          updatedAt: AT,
        } satisfies PracticePlan,
      ],
    });
    const out = await run<Record<string, unknown>>(verb("list_state"));
    const text = JSON.stringify(out);
    // Only a self session's title shows.
    expect(text.split(MARK)).toHaveLength(2);
    expect(text).toContain(`${MARK}-own-title`);
    expect(text).not.toContain("Noor");
    // No team totals: neither 37 nor 23 appears anywhere.
    expect(text).not.toMatch(/\b37\b|\b23\b/);
    const sessions = out.sessions as Record<string, unknown>[];
    expect(sessions[0]).toMatchObject({
      self: true,
      title: `${MARK}-own-title`,
      due: 1,
      scale: null,
    });
    expect(sessions[1]).not.toHaveProperty("title");
    expect(sessions[1].label).toBe("Clean Language session · 20 Nov 2026");
    // A person's own numbers stay on the page.
    expect(sessions[2].scale).toBeNull();
    expect((out.agreements as Record<string, unknown>[])[0]).toMatchObject({
      label: "Coaching agreement · draft",
      parties: [
        { role: "coach", agreed: true },
        { role: "coachee", agreed: false },
      ],
    });
    expect(out.stances).toEqual({
      latestSelf: {
        date: "2026-11-20",
        shares: expect.objectContaining({ coach: 75, "note-taker": 25 }),
      },
      misreadShare: 25,
      selfReadings: 1,
      teamRounds: 1,
    });
    expect((out.practices as Record<string, unknown>[])[0]).toEqual({
      id: "practice_1",
      example: false,
      scene: "own",
      stance: "upset",
      push: "tough",
      takeaways: 1,
      practices: 3,
      lastPractisedAt: null,
    });
  });

  it("gives a practice's scene only as a scene's id, never what a stored scene holds", async () => {
    const plan = (id: string, scene: string): PracticePlan => ({
      id,
      scene,
      who: "",
      about: "",
      want: "",
      stance: "calm",
      push: "realistic",
      takeaways: [],
      practices: 0,
      createdAt: AT,
      updatedAt: AT,
    });
    useWorkspaceStore.setState({
      practicePlans: [
        plan("practice_1", `${MARK}-Asking Priya to stop changing the sprint`),
        plan("practice_2", "po-mid-sprint"),
        plan("practice_3", "own"),
      ],
    });
    const out = await run<{ practices: { id: string; scene: string }[] }>(verb("list_state"));
    expect(JSON.stringify(out)).not.toContain(MARK);
    expect(out.practices.map((p) => [p.id, p.scene])).toEqual([
      ["practice_1", "own"],
      ["practice_2", "po-mid-sprint"],
      ["practice_3", "own"],
    ]);
  });

  it("lists examples but leaves them out of the totals, and skips a malformed row", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: exampleId("s"), status: "done" }),
        { id: "", model: "nope" } as never,
      ],
    });
    const out = await run<{ sessions: { example: boolean }[]; totals: Record<string, number> }>(
      verb("list_state")
    );
    expect(out.sessions.map((s) => s.example)).toEqual([false, true]);
    expect(out.totals).toEqual({
      sessions: 1,
      openSessions: 1,
      agreements: 0,
      selfReadings: 0,
      teamRounds: 0,
      practices: 0,
    });
  });
});

describe("suggest_questions", () => {
  it("gives a step's purpose, our questions and its cards, and takes no words", async () => {
    const out = await run<Record<string, unknown>>(verb("suggest_questions"), {
      model: "grow",
      step: "goal",
    });
    expect(out).toMatchObject({ model: "grow", step: "goal", label: "Goal" });
    expect((out.questions as string[]).length).toBe(4);
    expect((out.cards as { id: string }[]).map((c) => c.id)).toEqual([
      "coach-01",
      "coach-03",
      "coach-10",
      "coach-13",
    ]);
    const clean = await run<{ questions: string[]; cards: unknown[] }>(verb("suggest_questions"), {
      model: "clean",
      step: "explore",
    });
    expect(clean.questions.every((q) => q.includes("{X}"))).toBe(true);
    expect(clean.cards).toEqual([]);
    expect(await run(verb("suggest_questions"), { model: "clean", step: "will" })).toEqual({
      found: false,
      reason: "unknown_step",
    });
  });
});

describe("start_session", () => {
  it("makes a session about your own situation, open, dated today unless given", async () => {
    const out = await run<{ created: true; sessionId: string }>(verb("start_session"), {
      model: "oskar",
      title: "  Too many meetings ",
      date: "2026-12-01",
    });
    expect(out.created).toBe(true);
    expect(stored(out.sessionId)).toMatchObject({
      model: "oskar",
      title: "Too many meetings",
      self: true,
      date: "2026-12-01",
      status: "open",
      sections: {},
    });
    expect(
      await run(verb("start_session"), { model: "grow", title: "T", date: "2026-02-30" })
    ).toEqual({
      created: false,
      reason: "bad_date",
    });
  });
});

describe("add_lines", () => {
  beforeEach(() => useWorkspaceStore.setState({ coachingSessions: [session()] }));

  it("adds lines within the room, skipping repeats, with a due day only on the action step", async () => {
    expect(
      await run(verb("add_lines"), {
        sessionId: "csession_1",
        step: "will",
        lines: ["Ask the PO", "ask  the po", "Book a room"],
        due: "2026-12-03",
      })
    ).toEqual({ added: true, count: 2, skipped: 1 });
    expect(stored("csession_1")!.sections.will.map((i) => [i.text, i.due])).toEqual([
      ["Ask the PO", "2026-12-03"],
      ["Book a room", "2026-12-03"],
    ]);
    await run(verb("add_lines"), {
      sessionId: "csession_1",
      step: "goal",
      lines: ["Calmer days"],
      due: "2026-12-03",
    });
    expect(stored("csession_1")!.sections.goal[0]).not.toHaveProperty("due");
    expect(
      await run(verb("add_lines"), {
        sessionId: "csession_1",
        step: "goal",
        lines: ["calmer days"],
      })
    ).toEqual({
      added: false,
      count: 0,
      reason: "duplicate",
    });
  });

  it("refuses every other case as {added: false}", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_p", self: false, who: "Noor" }),
        session({ id: exampleId("s") }),
        session({ id: "csession_d", status: "done" }),
        session({
          id: "csession_f",
          sections: {
            goal: Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, text: `Goal ${i}` })),
          },
        }),
      ],
    });
    const add = (sessionId: string, step = "goal", lines = ["A line"]) =>
      run(verb("add_lines"), { sessionId, step, lines });
    expect(await add("nope")).toEqual({ added: false, count: 0, reason: "not_found" });
    expect(await add("csession_p")).toEqual({ added: false, count: 0, reason: "not_self" });
    expect(await add(exampleId("s"))).toEqual({ added: false, count: 0, reason: "example" });
    expect(await add("csession_d")).toEqual({ added: false, count: 0, reason: "done" });
    expect(await add("csession_1", "explore")).toEqual({
      added: false,
      count: 0,
      reason: "unknown_step",
    });
    expect(await add("csession_f")).toEqual({ added: false, count: 0, reason: "full" });
    // Nothing was written to the session with someone you coach.
    expect(stored("csession_p")!.sections).toEqual({});
  });

  it("refuses a write that would make the row too big to save", async () => {
    // At the caps a session fits easily (test/coaching/model.test.ts), so the
    // byte count is made to say otherwise here.
    bigRows.on = true;
    try {
      expect(
        await run(verb("add_lines"), { sessionId: "csession_1", step: "goal", lines: ["One more"] })
      ).toEqual({
        added: false,
        count: 0,
        reason: "too_large",
      });
    } finally {
      bigRows.on = false;
    }
    expect(stored("csession_1")!.sections).toEqual({});
  });

  it("names the session, the step by its label and the lines on the confirm card", async () => {
    const action = registry.get(verb("add_lines"))!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      coachingSessions: [
        session({ sections: { will: [{ id: "w1", text: "Ask the PO" }] } }),
        session({ id: "csession_p", self: false, who: "Noor" }),
        session({ id: "csession_d", status: "done" }),
      ],
    });
    expect(
      await detail({
        sessionId: "csession_1",
        step: "reality",
        lines: ["Too many meetings", "No focus time", "Late reviews"],
      })
    ).toBe(
      "Session: “My own week” · Step: Reality · Lines: “Too many meetings”, “No focus time” and 1 more"
    );
    // The action step's due day, as its card shows it; a line it holds is skipped.
    expect(
      await detail({
        sessionId: "csession_1",
        step: "will",
        lines: ["ask the PO", "Book a room"],
        due: "2026-12-03",
      })
    ).toBe("Session: “My own week” · Step: Will · Lines: “Book a room”, by 3 Dec 2026");
    // add_lines would refuse: the card falls back to its own reading.
    const refused = [
      { sessionId: "csession_1", step: "will", lines: ["Ask the PO"] },
      { sessionId: "csession_1", step: "explore", lines: ["A line"] },
      { sessionId: "csession_1", step: "will", lines: ["A line"], due: "2026-02-30" },
      { sessionId: "csession_p", step: "goal", lines: ["A line"] },
      { sessionId: "csession_d", step: "goal", lines: ["A line"] },
      { sessionId: "nope", step: "goal", lines: ["A line"] },
    ];
    for (const p of refused) expect(await detail(p), JSON.stringify(p)).toBeNull();
  });
});

describe("set_status", () => {
  it("marks your own session done or open, and refuses the rest", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_p", self: false, who: "Noor" }),
        session({ id: exampleId("s") }),
      ],
    });
    expect(await run(verb("set_status"), { sessionId: "csession_1", status: "done" })).toEqual({
      set: true,
      status: "done",
    });
    expect(stored("csession_1")).toMatchObject({ status: "done" });
    expect(stored("csession_1")!.doneAt).toBeTruthy();
    expect(await run(verb("set_status"), { sessionId: "csession_1", status: "open" })).toEqual({
      set: true,
      status: "open",
    });
    expect(stored("csession_1")).not.toHaveProperty("doneAt");
    expect(await run(verb("set_status"), { sessionId: "csession_p", status: "done" })).toEqual({
      set: false,
      reason: "not_self",
    });
    expect(await run(verb("set_status"), { sessionId: exampleId("s"), status: "done" })).toEqual({
      set: false,
      reason: "example",
    });
    expect(await run(verb("set_status"), { sessionId: "nope", status: "done" })).toEqual({
      set: false,
      reason: "not_found",
    });
    expect(stored("csession_p")!.status).toBe("open");
  });

  it("names the session on the confirm card, and says which way it goes", async () => {
    const action = registry.get(verb("set_status"))!;
    const label = (p: Record<string, unknown>) =>
      (action.confirmLabel as (params: unknown) => string)(p);
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_p", self: false, who: "Noor" }),
        session({ id: exampleId("s") }),
      ],
    });
    expect(label({ sessionId: "csession_1", status: "done" })).toBe("Mark this session done");
    expect(label({ sessionId: "csession_1", status: "open" })).toBe("Open this session again");
    expect(await detail({ sessionId: "csession_1", status: "done" })).toBe(
      "Session: “My own week”"
    );
    // set_status would refuse: the card falls back to its own reading.
    for (const sessionId of ["csession_p", exampleId("s"), "nope"]) {
      expect(await detail({ sessionId, status: "done" }), sessionId).toBeNull();
    }
  });
});

describe("log_stances", () => {
  it("logs 20 whole points as your own reading, with the misread share", async () => {
    const out = await run<{ logged: true; readingId: string; misreadShare: number }>(
      verb("log_stances"),
      {
        points: { coach: 10, facilitator: 6, "note-taker": 4, mentor: 0 },
        note: "  Busy month ",
      }
    );
    expect(out).toMatchObject({ logged: true, misreadShare: 20 });
    expect(ws().stanceReadings).toEqual([
      expect.objectContaining({
        id: out.readingId,
        source: "self",
        points: { coach: 10, facilitator: 6, "note-taker": 4 },
        note: "Busy month",
      }),
    ]);
  });

  it("refuses points that don't add up to 20, or a stance that isn't one", async () => {
    expect(await run(verb("log_stances"), { points: { coach: 12 } })).toEqual({
      logged: false,
      reason: "bad_total",
      left: 8,
    });
    expect(await run(verb("log_stances"), { points: { coach: 10, wizard: 10 } })).toEqual({
      logged: false,
      reason: "unknown_stance",
    });
    expect(ws().stanceReadings).toEqual([]);
  });

  it("refuses a day still to come, in the browser and over MCP", async () => {
    const points = { coach: 20 };
    const local = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return todayIso(d);
    };
    // The browser's own today, and the earliest zone's today on the server.
    const earliest = (days: number) =>
      new Date(Date.now() + 14 * 60 * 60 * 1000 + days * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
    const refused = { logged: false, reason: "bad_date" };
    expect(await run(verb("log_stances"), { points, date: local(1) })).toEqual(refused);
    expect(await run(verb("log_stances"), { points, date: "2999-01-01" })).toEqual(refused);
    expect(await runMcp(verb("log_stances"), { points, date: earliest(1) })).toEqual(refused);
    expect(serverStore.serverUpsertEntity).not.toHaveBeenCalled();
    expect(ws().stanceReadings).toEqual([]);
    expect(await run(verb("log_stances"), { points, date: local(0) })).toMatchObject({
      logged: true,
    });
    expect(await run(verb("log_stances"), { points, date: "2026-11-01" })).toMatchObject({
      logged: true,
    });
    expect(await runMcp(verb("log_stances"), { points, date: earliest(0) })).toMatchObject({
      logged: true,
    });
    expect(ws().stanceReadings?.map((r) => r.date)).toEqual([local(0), "2026-11-01"]);
  });

  it("names the stances by their names, most points first, on the confirm card", async () => {
    const action = registry.get(verb("log_stances"))!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    expect(
      await detail({
        points: { "note-taker": 4, coach: 10, facilitator: 6, mentor: 0 },
        note: "  Busy month ",
      })
    ).toBe("Stances: Coach (10 points), Facilitator (6 points) and 1 more · Note: “Busy month”");
    expect(
      await detail({ points: { "process-police": 19, "go-between": 1 }, date: "2026-11-01" })
    ).toBe(
      `Stances: Process police (19 points), Go-between (1 point) · Day: ${dateWords("2026-11-01")}`
    );
    // The card reads the plan only: nothing is logged.
    expect(ws().stanceReadings).toEqual([]);
    // log_stances would refuse: the card falls back to its own reading.
    expect(await detail({ points: { coach: 12 } })).toBeNull();
    expect(await detail({ points: { coach: 10, wizard: 10 } })).toBeNull();
    expect(await detail({ points: { coach: 20 }, date: "2999-01-01" })).toBeNull();
    expect(await detail({ points: { coach: 20 }, date: "2026-02-30" })).toBeNull();
  });
});

describe("over MCP", () => {
  it("reads and writes the user's own rows", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === COACHING_SESSION_KIND ? [session({ title: "From the server" })] : []
    );
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_user, kind, id) =>
      kind === COACHING_SESSION_KIND && id === "csession_1" ? session() : null
    );
    const out = await runMcp<{ sessions: { title?: string }[] }>(verb("list_state"));
    expect(out.sessions[0].title).toBe("From the server");
    const kinds = vi.mocked(serverStore.serverListEntities).mock.calls.map((c) => c[1]);
    expect(kinds.sort()).toEqual(
      [
        COACHING_AGREEMENT_KIND,
        COACHING_SESSION_KIND,
        PRACTICE_PLAN_KIND,
        STANCE_READING_KIND,
      ].sort()
    );

    expect(
      await runMcp(verb("add_lines"), {
        sessionId: "csession_1",
        step: "reality",
        lines: ["Late again"],
      })
    ).toEqual({
      added: true,
      count: 1,
      skipped: 0,
    });
    const [, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect(kind).toBe(COACHING_SESSION_KIND);
    expect((row as CoachingSession).sections.reality[0].text).toBe("Late again");

    await runMcp(verb("log_stances"), { points: { coach: 20 } });
    expect(vi.mocked(serverStore.serverUpsertEntity).mock.calls[1][1]).toBe(STANCE_READING_KIND);
    expect(ws().stanceReadings).toEqual([]);
  });
});
