/**
 * tool.feedback_studio.* action coverage, in the browser and over MCP.
 *
 *   1. registration: list_state and compose read; save_note, set_up_round
 *      and log_counts write without a confirmation, each with an MCP
 *      handler, none kept from visitors, each write's description saying
 *      what an open page with unsaved changes does
 *   2. list_state never holds a note's text, who it is for, a plan or a
 *      colleague's name (planted, and checked over the whole result)
 *   3. compose writes nothing; save_note runs the page's rules (in the tab,
 *      and over MCP through serverPatchUserStateBlob running `mutate`)
 *   4. every set_up_round refusal, and the team member found by name
 *   5. log_counts: under 5 refused, statements under 5 withheld, a round
 *      asked once (by its stamp and by a saved row), examples refused; its
 *      confirm card names the round, the people and the statements kept
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ row: null as unknown, writes: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverGetUserStateBlob: vi.fn(async () => blob.row),
    serverPatchUserStateBlob: vi.fn(
      async (_u: string, _k: string, mutate: (cur: unknown) => unknown) => {
        const next = mutate(blob.row);
        if (next === null) return { written: false, reason: "unchanged" };
        blob.row = next;
        blob.writes.push(next);
        return { written: true, payload: next };
      }
    ),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  type AssessmentRound,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import {
  FEEDBACK_STUDIO_INITIAL,
  FEEDBACK_STUDIO_STORE_KEY,
  type FeedbackAsk,
  type FeedbackNote,
  type FeedbackStudioState,
} from "@/lib/feedback-studio/state";
import {
  feedbackStudioState,
  hydrateFeedbackStudio,
  useFeedbackStudio,
} from "@/lib/feedback-studio/store";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/feedback-studio";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.feedback_studio.${id}`)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.feedback_studio.${id}`)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const note = (over: Partial<FeedbackNote> = {}): FeedbackNote => ({
  id: "fbn_1",
  model: "sbi",
  kind: "change",
  for: "Zebedee Quill",
  parts: {
    situation: "In the secret standup",
    behaviour: "you spoke over Ophelia",
    impact: "we lost a blocker",
  },
  status: "draft",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const ask = (over: Partial<FeedbackAsk> = {}): FeedbackAsk => ({
  id: "fbask_me",
  about: "me",
  subject: "Alex (Scrum Master)",
  role: "scrum-master",
  instrumentId: "feedback-scrum-master",
  version: 1,
  invited: 7,
  plan: "Plan holds Marigold's name",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const colleague = (over: Partial<FeedbackAsk> = {}) =>
  ask({
    id: "fbask_col",
    about: "colleague",
    subject: "Barnaby Thistle",
    role: "teammate",
    instrumentId: "feedback-teammate",
    asked: true,
    plan: undefined,
    ...over,
  });
const row = (over: Partial<AssessmentRound> = {}): AssessmentRound => ({
  id: "asmt_1",
  toolId: "feedback-studio",
  instrumentId: "feedback-scrum-master",
  version: 1,
  name: "Upward feedback (Scrum Master)",
  date: "2026-11-20",
  audience: "team",
  pairId: "fbask_me",
  source: "room",
  responses: 6,
  minN: 5,
  counts: { s1: [0, 0, 1, 2, 3], p1: [0, 1, 1, 2, 2], sm2: [0, 0, 1, 1, 2] },
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const five = (n: number) => [0, 0, 0, Math.max(0, n - 2), Math.min(2, n)];

const seed = (s: Partial<FeedbackStudioState>) =>
  useFeedbackStudio.setState({ ...FEEDBACK_STUDIO_INITIAL, ...s });

beforeEach(async () => {
  blob.row = null;
  blob.writes = [];
  await hydrateFeedbackStudio();
  useFeedbackStudio.setState({ ...FEEDBACK_STUDIO_INITIAL });
  useWorkspaceStore.setState({ assessmentRounds: [], teamMembers: [] });
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.feedback_studio: registration", () => {
  it("reads with list_state and compose, and writes with three verbs", () => {
    for (const name of ["list_state", "compose"]) {
      expect(registry.get(`tool.feedback_studio.${name}`)?.category, name).toBe("read");
    }
    for (const name of ["save_note", "set_up_round", "log_counts"]) {
      const action = registry.get(`tool.feedback_studio.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).not.toBe(false);
      expect(action?.description, name).toContain("a page open with a change not yet saved");
    }
    expect(registry.get("tool.feedback_studio.list_state")?.mcpHandler).toBeTypeOf("function");
  });
});

describe("list_state", () => {
  it("counts the notes and summarises rounds without anyone's words or a colleague's name", async () => {
    seed({
      notes: [note(), note({ id: "fbn_2", model: "wrap", status: "given", givenOn: "2026-11-21" })],
      asks: [ask({ askedAt: AT, updatedAt: "2026-11-21T09:00:00.000Z" }), colleague()],
    });
    useWorkspaceStore.setState({
      assessmentRounds: [
        row(),
        row({
          id: "asmt_own",
          audience: "self",
          source: "self",
          responses: 1,
          minN: 1,
          counts: { s1: [0, 0, 0, 1, 0] },
          name: "Own view (Scrum Master)",
        }),
      ],
    });
    const out = await run<{
      notes: Record<string, unknown>;
      asks: Record<string, unknown>[];
    }>("list_state");
    expect(out.notes).toEqual({
      total: 2,
      drafts: 1,
      given: 1,
      byModel: { sbi: 1, coin: 0, wrap: 1 },
      examples: 0,
    });
    // Who a round is about never leaves the page, yours included.
    expect(out.asks.map((a) => [a.id, a.subject, a.status])).toEqual([
      ["fbask_me", "you", "saved"],
      ["fbask_col", "a colleague", "setup"],
    ]);
    const me = out.asks[0] as {
      others: {
        responses: number;
        withheld: string[];
        dimensions: { id: string; score: number | null }[];
      };
      ownView: { roundId: string } | null;
    };
    expect(me.others.responses).toBe(6);
    expect(me.others.withheld).toContain("sm2");
    expect(me.others.withheld).toContain("c2");
    expect(me.ownView).toEqual({ roundId: "asmt_own", date: "2026-11-20" });
    const text = JSON.stringify(out);
    for (const secret of [
      "Zebedee",
      "Ophelia",
      "secret standup",
      "Marigold",
      "Barnaby",
      "Alex (Scrum Master)",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("never counts example notes as drafts or given, and says how many there are", async () => {
    seed({
      notes: [
        note(),
        note({ id: exampleId("fbn-a") }),
        note({ id: exampleId("fbn-b"), status: "given", givenOn: "2026-11-21" }),
      ],
      asks: [],
    });
    const out = await run<{ notes: Record<string, unknown> }>("list_state");
    expect(out.notes).toEqual({
      total: 1,
      drafts: 1,
      given: 0,
      byModel: { sbi: 1, coin: 0, wrap: 0 },
      examples: 2,
    });
  });

  it("reads the synced row and the saved rounds over MCP", async () => {
    blob.row = { notes: [note()], asks: [colleague()] };
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === ASSESSMENT_ROUND_KIND
        ? [
            row({
              pairId: "fbask_col",
              audience: "others",
              instrumentId: "feedback-teammate",
              counts: { s1: [0, 0, 1, 2, 3] },
            }),
          ]
        : []
    );
    const out = await runMcp<{ asks: { subject: string; status: string }[] }>("list_state");
    expect(out.asks).toEqual([
      expect.objectContaining({ subject: "a colleague", status: "saved" }),
    ]);
    expect(JSON.stringify(out)).not.toContain("Barnaby");
  });
});

describe("compose", () => {
  it("composes the note with the page's checks, writing nothing", async () => {
    const out = await run<{
      text: string;
      words: number;
      checks: string[];
      missing: string[];
      unknownParts: string[];
    }>("compose", {
      model: "sbi",
      parts: [
        { id: "situation", text: "in standup" },
        { id: "behaviour", text: "you always talk over people" },
        { id: "seen", text: "not an SBI part" },
      ],
    });
    expect(out.text).toBe("In standup. You always talk over people.");
    expect(out.words).toBe(7);
    expect(out.checks).toEqual(["“always” is hard to agree with. Name one or two times instead."]);
    expect(out.missing).toEqual(["Impact"]);
    expect(out.unknownParts).toEqual(["seen"]);
    expect(feedbackStudioState().notes).toEqual([]);
  });
});

describe("save_note", () => {
  const params = {
    model: "coin",
    kind: "change",
    for: "Priya",
    parts: [
      { id: "context", text: "About our releases" },
      { id: "observation", text: "the notes went out late three times" },
      { id: "impact", text: "support heard from customers first" },
      { id: "next", text: "Could we send them a day before?" },
    ],
  };

  it("saves a draft in the tab, with the team member it is for", async () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: exampleId("p"), name: "Priya" },
        { id: "m_priya", name: "Priya" },
      ] as TeamMember[],
    });
    const out = await run<{ saved: boolean; noteId: string }>("save_note", params);
    expect(out.saved).toBe(true);
    const saved = feedbackStudioState().notes[0];
    expect(saved).toMatchObject({
      id: out.noteId,
      model: "coin",
      for: "Priya",
      forMemberId: "m_priya",
      status: "draft",
    });
  });

  it("refuses a missing part and a 41st note", async () => {
    expect(await run("save_note", { ...params, parts: params.parts.slice(0, 2) })).toEqual({
      saved: false,
      code: "missing",
      reason: "Fill in Impact.",
    });
    seed({ notes: Array.from({ length: 40 }, (_, i) => note({ id: `n${i}` })) });
    expect(await run("save_note", params)).toMatchObject({ saved: false, code: "full" });
  });

  it("patches the synced row over MCP through the store's normaliser", async () => {
    blob.row = { notes: [note()], asks: [], junk: true };
    const out = await runMcp<{ saved: boolean; noteId: string }>("save_note", params);
    expect(out.saved).toBe(true);
    expect(serverStore.serverPatchUserStateBlob).toHaveBeenCalledWith(
      "test-user",
      FEEDBACK_STUDIO_STORE_KEY,
      expect.any(Function)
    );
    const stored = blob.row as FeedbackStudioState;
    expect(Object.keys(stored)).toEqual(["notes", "asks"]);
    expect(stored.notes.map((n) => n.id)).toContain(out.noteId);
  });
});

describe("set_up_round", () => {
  it("sets up a round about you, with its statements and the floor of 5", async () => {
    const out = await run<{
      created: boolean;
      askId: string;
      instrumentId: string;
      statements: { id: string; text: string }[];
      showsFrom: number;
      recentDays: number | null;
    }>("set_up_round", { about: "me", subject: "Alex (SM)", role: "scrum-master", invited: 7 });
    expect(out).toMatchObject({
      created: true,
      instrumentId: "feedback-scrum-master",
      showsFrom: 5,
      recentDays: null,
    });
    expect(out.statements).toHaveLength(9);
    expect(feedbackStudioState().asks[0]).toMatchObject({ id: out.askId, about: "me", invited: 7 });
  });

  it("refuses an untick, too few, too many and a full list", async () => {
    expect(
      await run("set_up_round", {
        about: "colleague",
        subject: "Priya",
        role: "teammate",
        invited: 6,
      })
    ).toMatchObject({
      created: false,
      code: "not_asked",
      reason: "Tick that Priya asked for this.",
    });
    expect(
      await run("set_up_round", { about: "me", subject: "Alex", role: "lead", invited: 3 })
    ).toMatchObject({ created: false, code: "too_few_invited" });
    expect(
      await run("set_up_round", { about: "me", subject: "Alex", role: "lead", invited: 80 })
    ).toMatchObject({ created: false, code: "too_many_invited" });
    seed({ asks: Array.from({ length: 30 }, (_, i) => ask({ id: `a${i}` })) });
    expect(
      await run("set_up_round", { about: "me", subject: "Alex", role: "lead", invited: 6 })
    ).toMatchObject({ created: false, code: "full" });
  });

  it("finds the colleague on the team list and warns about a recent round over MCP", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === "workspace:teamMember" ? [{ id: "m_priya", name: "Priya" }] : []
    );
    blob.row = {
      notes: [],
      asks: [
        colleague({
          id: "fbask_old",
          subject: "Priya",
          subjectMemberId: "m_priya",
          askedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        }),
      ],
    };
    const out = await runMcp<{ created: boolean; askId: string; recentDays: number | null }>(
      "set_up_round",
      { about: "colleague", subject: "Priya", role: "teammate", invited: 6, asked: true }
    );
    expect(out.created).toBe(true);
    expect(out.recentDays).toBe(2);
    const made = (blob.row as FeedbackStudioState).asks.find((a) => a.id === out.askId);
    expect(made).toMatchObject({ subjectMemberId: "m_priya", asked: true });
  });
});

describe("log_counts", () => {
  const counts = {
    c2: five(6),
    s1: five(6),
    s2: five(6),
    l1: five(6),
    p1: five(6),
    t1: five(6),
    t2: five(6),
    sm1: five(6),
    sm2: [0, 0, 0, 2, 2],
  };

  it("saves the totals, withholds statements under 5 and marks the round asked", async () => {
    seed({ asks: [ask()] });
    const out = await run<{ logged: boolean; roundId: string; withheld: string[] }>("log_counts", {
      askId: "fbask_me",
      responses: 6,
      counts,
    });
    expect(out).toMatchObject({ logged: true, withheld: ["sm2"] });
    const saved = ws().assessmentRounds?.find((r) => r.id === out.roundId);
    expect(saved).toMatchObject({
      toolId: "feedback-studio",
      name: "Upward feedback (Scrum Master)",
      audience: "team",
      pairId: "fbask_me",
      source: "count",
      responses: 6,
      minN: 5,
    });
    expect(saved?.counts.sm2).toBeUndefined();
    expect(saved?.subject).toBeUndefined();
    expect(saved?.note).toBeUndefined();
    expect(feedbackStudioState().asks[0].askedAt).toBeTruthy();
  });

  it("refuses under 5 people, bad counts, an example and an unknown round", async () => {
    seed({ asks: [ask(), ask({ id: exampleId("ask") })] });
    expect(await run("log_counts", { askId: "fbask_me", responses: 4, counts })).toMatchObject({
      logged: false,
      code: "too_few",
    });
    expect(
      await run("log_counts", {
        askId: "fbask_me",
        responses: 6,
        counts: { nope: [1, 1, 1, 1, 1] },
      })
    ).toMatchObject({ logged: false, code: "bad_counts" });
    expect(
      await run("log_counts", { askId: "fbask_me", responses: 6, counts: { sm2: [0, 0, 0, 2, 2] } })
    ).toMatchObject({ logged: false, code: "bad_counts" });
    expect(
      await run("log_counts", { askId: exampleId("ask"), responses: 6, counts })
    ).toMatchObject({
      logged: false,
      code: "example",
    });
    expect(await run("log_counts", { askId: "nope", responses: 6, counts })).toMatchObject({
      logged: false,
      code: "not_found",
    });
    expect(ws().assessmentRounds).toEqual([]);
  });

  it("names the round, the people and the statements kept on the confirm card, never their ids", async () => {
    const action = registry.get("tool.feedback_studio.log_counts")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    seed({ asks: [ask({ subject: "Alex" }), ask({ id: exampleId("ask") })] });
    // As the page's list names a round, where the card said "C1: 5 items · 7 more".
    const card = await detail({ askId: "fbask_me", responses: 6, counts });
    expect(card).toBe("Round: “Alex” (Scrum Master) · Responses: 6 · 8 statements");
    expect(card).not.toContain("sm1");
    // log_counts would refuse: the card falls back to its own reading.
    expect(await detail({ askId: "fbask_me", responses: 4, counts })).toBeNull();
    expect(
      await detail({ askId: "fbask_me", responses: 6, counts: { nope: [1, 1, 1, 1, 1] } })
    ).toBeNull();
    expect(await detail({ askId: exampleId("ask"), responses: 6, counts })).toBeNull();
    expect(await detail({ askId: "nope", responses: 6, counts })).toBeNull();
    seed({ asks: [ask({ subject: "Alex", askedAt: AT })] });
    expect(await detail({ askId: "fbask_me", responses: 6, counts })).toBeNull();
  });

  it("asks once: refused once stamped, and once a row exists even without the stamp", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    expect(await run("log_counts", { askId: "fbask_me", responses: 6, counts })).toMatchObject({
      logged: false,
      code: "asked",
    });
    seed({ asks: [ask()] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    expect(await run("log_counts", { askId: "fbask_me", responses: 6, counts })).toMatchObject({
      logged: false,
      code: "asked",
    });
  });

  it("writes the row and then the stamp over MCP", async () => {
    blob.row = { notes: [], asks: [ask()] };
    const out = await runMcp<{ logged: boolean; roundId: string }>("log_counts", {
      askId: "fbask_me",
      responses: 6,
      counts,
    });
    expect(out.logged).toBe(true);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      expect.objectContaining({ id: out.roundId, source: "count", pairId: "fbask_me" })
    );
    expect((blob.row as FeedbackStudioState).asks[0].askedAt).toBeTruthy();
  });
});

describe("Sprint Review's stakeholder feedback stays its own", () => {
  // The ranker matches "feedback" in this tool's id, so its verbs can be
  // offered beside Sprint Review's; Sprint Review's own rank first.
  it("a Sprint Review ask for stakeholder feedback ranks its own verbs above Feedback Studio's", async () => {
    await import("@/lib/actions/register-all");
    const { selectTurnToolIds, MAX_TOOLS_PER_TURN } = await import("@/lib/agent/tool-selection");
    const { rankActionIds } = await import("@/lib/agent/mascot/kb");
    const ranked = rankActionIds("add stakeholder feedback", MAX_TOOLS_PER_TURN);
    const picked = selectTurnToolIds({
      actions: registry.list(),
      toolId: "sprint-review",
      rankedIds: ranked,
    });
    expect(picked).toContain("tool.sprint_review.add_feedback");
    expect(ranked[0]).toBe("tool.sprint_review.add_feedback");
    const firstOurs = ranked.findIndex((id) => id.startsWith("tool.feedback_studio."));
    const lastReview = Math.max(
      ...ranked.map((id, i) => (id.startsWith("tool.sprint_review.") ? i : -1))
    );
    if (firstOurs >= 0) expect(firstOurs).toBeGreaterThan(lastReview);
  }, 60_000);
});
