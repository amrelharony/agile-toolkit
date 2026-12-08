/**
 * tool.liberating_structures.* for workshop runs (P3.8 a2), in the browser
 * and over MCP:
 *
 *   1. registration: start_run, add_run_items, mark_items and
 *      set_run_status write without a confirmation, each with an MCP
 *      handler, and none is kept from visitors (it's their own data); each
 *      first word and refusal flag reads right in the chat
 *   2. list_state: the runs, newest first, with their sections, marks and
 *      what's still open; a line's sentTo lists only the routes whose
 *      target is still there; examples are listed and marked, not counted
 *   3. get_run_aids: the sections a run of a format holds
 *   4. start_run: a format that keeps results only; the page hears of it
 *   5. add_run_items, mark_items, set_run_status: within the section's
 *      room and marks; every refusal named; example runs never written
 *   6. the MCP path reads and writes the user's rows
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
import { readsOnly, toolLabel } from "@/lib/agent/tool-label";
import { FAILURE_FLAGS } from "@/lib/agent/tool-result-text";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import { onRunStarted } from "@/lib/liberating-structures/run-events";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { WORKSHOP_RUN_KIND, type WorkshopRun } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/liberating-structures";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const call = async <T>(name: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.liberating_structures.${name}`)!.handler(params, ctx())) as T;
const callMcp = async <T>(name: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.liberating_structures.${name}`)!.mcpHandler!(params, ctx())) as T;

const [EX_LDJ, EX_FF, EX_HNW] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
/** The example as a team's own run. */
const own = (run: WorkshopRun, id: string): WorkshopRun => ({ ...run, id });
const stored = (id: string) => (ws().workshopRuns ?? []).find((r) => r.id === id);

interface ListedRun {
  id: string;
  example: boolean;
  name: string;
  title: string;
  status: string;
  sections: {
    id: string;
    label: string;
    count: number;
    max: number;
    items: {
      id: string;
      text: string;
      owner: string | null;
      marks: Record<string, unknown>;
      sentTo: string[];
    }[];
  }[];
  gaps: string[];
}

beforeEach(() => {
  useWorkspaceStore.setState({
    workshopRuns: [],
    liberatingStructures: [],
    stories: [],
    retroBoards: [],
    hypothesisTrackers: [],
    workingAgreements: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("registration", () => {
  const writes = ["start_run", "add_run_items", "mark_items", "set_run_status"];

  it("writes without a confirmation, has an MCP handler, and reads as a change", () => {
    for (const name of writes) {
      const a = registry.get(`tool.liberating_structures.${name}`)!;
      expect(a, name).toBeDefined();
      expect(a.category).toBe("write");
      expect(a.requiresConfirmation).toBe(false);
      expect(a.mcpHandler).toBeTypeOf("function");
      expect(a.visitor).not.toBe(false);
      expect(readsOnly(toolLabel(a.id)), name).toBe(false);
    }
    expect(readsOnly(toolLabel("tool.liberating_structures.list_state"))).toBe(true);
    expect(readsOnly(toolLabel("tool.liberating_structures.get_run_aids"))).toBe(true);
  });

  it("refuses with flags the chat reads as a refusal", () => {
    for (const flag of ["started", "added", "updated", "set"]) {
      expect((FAILURE_FLAGS as readonly string[]).includes(flag), flag).toBe(true);
    }
  });
});

describe("list_state", () => {
  it("lists the runs newest first, with sections, marks and gaps; examples marked, not counted", async () => {
    ws().upsertWorkshopRun(EX_HNW);
    ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj"));
    ws().upsertWorkshopRun({ id: "bad", structureId: "ls-impromptu" } as never);
    const out = await call<{ runCount: number; runs: ListedRun[] }>("list_state");
    expect(out.runCount).toBe(1);
    expect(out.runs.map((r) => [r.id, r.example])).toEqual([
      ["wsrun_ldj", false],
      [EX_HNW.id, true],
    ]);
    const ldj = out.runs[0];
    expect(ldj).toMatchObject({ name: "Lightning Decision Jam", status: "done" });
    const ideas = ldj.sections.find((s) => s.id === "ideas")!;
    expect(ideas).toMatchObject({ label: "Ideas", count: 4, max: 30 });
    expect(ideas.items[0]).toMatchObject({
      text: "Two people can sign off, not one",
      marks: { votes: 6, effort: 1, impact: 5 },
      sentTo: [],
    });
    expect(ldj.sections.find((s) => s.id === "steps")!.items[0].owner).toBe("Maya");
    expect(out.runs[1].gaps).toEqual([]);
  });

  it("lists a line as sent only while its target is still there", async () => {
    const run = own(EX_LDJ, "wsrun_ldj");
    const steps = run.sections.steps.map((i, n) => ({
      ...i,
      sentTo: [
        {
          route: n === 0 ? ("retro-action" as const) : ("backlog-story" as const),
          targetId: `t${n}`,
          at: "2026-12-06",
        },
      ],
    }));
    ws().upsertWorkshopRun({ ...run, sections: { ...run.sections, steps } });
    useWorkspaceStore.setState({
      retroBoards: [{ id: "retro:current", cards: [{ id: "t0" }] } as never],
      stories: [{ id: "t1" } as never],
    });
    const out = await call<{ runs: ListedRun[] }>("list_state");
    const sent = out.runs[0].sections.find((s) => s.id === "steps")!.items.map((i) => i.sentTo);
    expect(sent).toEqual([["retro-action"], ["backlog-story"], []]);
  });
});

describe("get_run_aids", () => {
  it("adds the sections a run holds, and none for a format that keeps nothing", async () => {
    const hnw = await call<{
      captures: boolean;
      sections: { id: string; routes: string[]; rooms: string[]; marks: string[] }[];
    }>("get_run_aids", { structureId: "ws-how-now-wow" });
    expect(hnw.captures).toBe(true);
    expect(hnw.sections).toEqual([
      expect.objectContaining({
        id: "ideas",
        marks: ["colour"],
        routes: ["backlog-story", "hypothesis"],
        rooms: ["collect", "colour"],
      }),
    ]);
    const star = await call<{ sections: { id: string; fixed: boolean }[] }>("get_run_aids", {
      structureId: "ls-star",
    });
    expect(star.sections.map((s) => [s.id, s.fixed])).toEqual([
      ["ratings", true],
      ["work-on", false],
    ]);
    const none = await call<{ captures: boolean; sections: unknown[] }>("get_run_aids", {
      structureId: "ls-impromptu",
    });
    expect(none).toMatchObject({ captures: false, sections: [] });
  });
});

describe("start_run", () => {
  it("starts a run of a format that keeps results, and tells the page", async () => {
    const heard: string[] = [];
    const stop = onRunStarted((id) => heard.push(id));
    const out = await call<{ started: true; runId: string }>("start_run", {
      structureId: "ls-star",
      title: "How we work together",
      invite: "What makes us strong?",
      date: "2026-12-06",
      people: 6,
    });
    stop();
    expect(out.started).toBe(true);
    expect(heard).toEqual([out.runId]);
    expect(stored(out.runId)).toMatchObject({
      structureId: "ls-star",
      title: "How we work together",
      invite: "What makes us strong?",
      date: "2026-12-06",
      people: 6,
      status: "open",
    });
    expect(stored(out.runId)!.sections.ratings).toHaveLength(4);
  });

  it("refuses a format that keeps nothing, and a bad day", async () => {
    expect(await call("start_run", { structureId: "ls-impromptu", title: "x" })).toEqual({
      started: false,
      reason: "no_capture",
    });
    const schema = registry.get("tool.liberating_structures.start_run")!.paramsSchema;
    expect(
      schema.safeParse({ structureId: "ls-star", title: "x", date: "2026-02-30" }).success
    ).toBe(false);
    expect(schema.safeParse({ structureId: "ls-nope", title: "x" }).success).toBe(false);
    expect(schema.safeParse({ structureId: "ls-star", title: "  " }).success).toBe(false);
  });
});

describe("add_run_items", () => {
  it("adds lines within the room, owners only where the section has them", async () => {
    ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    const out = await call<{ added: number; skipped: number; itemIds: string[] }>("add_run_items", {
      runId: "wsrun_ff",
      section: "do",
      items: [{ text: "Pair on the first merges", owner: "Lena" }],
    });
    expect(out).toMatchObject({ added: 1, skipped: 0 });
    const run = stored("wsrun_ff")!;
    expect(run.sections.do.at(-1)).toMatchObject({
      text: "Pair on the first merges",
      owner: "Lena",
    });
    expect(run.updatedAt > EX_FF.updatedAt).toBe(true);
  });

  it("names every refusal", async () => {
    ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    ws().upsertWorkshopRun(EX_LDJ);
    const add = (params: Record<string, unknown>) => call("add_run_items", params);
    const line = [{ text: "A line" }];
    expect(await add({ runId: "nope", section: "do", items: line })).toMatchObject({
      added: false,
      reason: "not_found",
    });
    expect(await add({ runId: EX_LDJ.id, section: "well", items: line })).toMatchObject({
      added: false,
      reason: "example",
    });
    expect(await add({ runId: "wsrun_ff", section: "nope", items: line })).toMatchObject({
      added: false,
      reason: "unknown_section",
    });
    expect(await add({ runId: "wsrun_ff", section: "change", items: line })).toMatchObject({
      added: false,
      reason: "single_filled",
    });
    expect(
      await add({
        runId: "wsrun_ff",
        section: "push",
        items: [{ text: "Faster feedback from the pipeline" }],
      })
    ).toMatchObject({ added: false, reason: "already_there" });
  });
});

describe("mark_items and set_run_status", () => {
  it("marks lines where their section takes the mark, and skips the rest", async () => {
    ws().upsertWorkshopRun(own(EX_HNW, "wsrun_hnw"));
    const out = await call("mark_items", {
      runId: "wsrun_hnw",
      marks: [
        { itemId: "ex-hnw-6", colour: "wow" },
        { itemId: "ex-hnw-1", votes: 3 },
      ],
    });
    expect(out).toEqual({ updated: 1, skipped: 1 });
    expect(stored("wsrun_hnw")!.sections.ideas[5].colour).toBe("wow");
    expect(
      await call("mark_items", { runId: "wsrun_hnw", marks: [{ itemId: "nope", colour: "now" }] })
    ).toMatchObject({ updated: false, reason: "no_match" });
  });

  it("marks a run done or open again, never an example", async () => {
    ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    ws().upsertWorkshopRun(EX_FF);
    expect(await call("set_run_status", { runId: "wsrun_ff", status: "done" })).toEqual({
      set: true,
      status: "done",
    });
    expect(stored("wsrun_ff")).toMatchObject({ status: "done" });
    expect(stored("wsrun_ff")!.doneAt).toBeTruthy();
    expect(await call("set_run_status", { runId: EX_FF.id, status: "done" })).toEqual({
      set: false,
      reason: "example",
    });
  });
});

describe("confirm cards", () => {
  const action = (name: string) => registry.get(`tool.liberating_structures.${name}`)!;
  const detail = (name: string, p: Record<string, unknown>) =>
    action(name).confirmDetail!(action(name).paramsSchema.parse(p) as never);

  it("start_run names the structure, then the run under the run header's labels", async () => {
    expect(
      await detail("start_run", {
        structureId: "ls-star",
        title: "How we work together",
        invite: "What makes us strong?",
        date: "2026-12-06",
        people: 6,
      })
    ).toBe(
      "Structure: Generative Relationships STAR · What it's about: “How we work together” · The question: “What makes us strong?” · 2 more"
    );
    expect(
      await detail("start_run", {
        structureId: "ws-force-field",
        title: "Pair by default",
        date: "2026-12-06",
      })
    ).toBe("Structure: Force Field · What it's about: “Pair by default” · Day: 6 Dec 2026");
    // start_run would refuse a format that keeps nothing: the card falls back.
    expect(await detail("start_run", { structureId: "ls-impromptu", title: "x" })).toBeNull();
  });

  it("add_run_items names the run, the section by its label and the lines that go in", async () => {
    ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    ws().upsertWorkshopRun(EX_FF);
    const items = (...texts: string[]) => texts.map((text) => ({ text }));
    expect(
      await detail("add_run_items", {
        runId: "wsrun_ff",
        section: "push",
        items: items(
          "Faster feedback from the pipeline",
          "Management backs it",
          "Short stories",
          "Good tests"
        ),
      })
    ).toBe(
      "Run: “Move to trunk-based development” · Section: Pushing for it · Lines: “Management backs it”, “Short stories” and 1 more"
    );
    expect(
      await detail("add_run_items", {
        runId: "wsrun_ff",
        section: "do",
        items: items("Flag every change"),
        replace: true,
      })
    ).toBe(
      "Run: “Move to trunk-based development” · Section: What we'll do · Replaces its lines with: “Flag every change”"
    );
    // add_run_items would refuse: the card falls back to its own reading.
    const refused = [
      { runId: "nope", section: "do" },
      { runId: EX_FF.id, section: "do" },
      { runId: "wsrun_ff", section: "nope" },
      { runId: "wsrun_ff", section: "change" },
    ];
    for (const p of refused) {
      expect(await detail("add_run_items", { ...p, items: items("A line") }), p.section).toBeNull();
    }
    expect(
      await detail("add_run_items", {
        runId: "wsrun_ff",
        section: "push",
        items: items("faster feedback from the pipeline"),
      })
    ).toBeNull();
  });

  it("mark_items names the run and each line's marks in the run's words, never a skipped one", async () => {
    ws().upsertWorkshopRun(own(EX_HNW, "wsrun_hnw"));
    ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj"));
    ws().upsertWorkshopRun(EX_HNW);
    expect(
      await detail("mark_items", {
        runId: "wsrun_hnw",
        marks: [
          { itemId: "ex-hnw-6", colour: "wow" },
          { itemId: "ex-hnw-1", votes: 3 },
          { itemId: "ex-hnw-2", colour: null },
        ],
      })
    ).toBe(
      "Run: “Experiments for next quarter” · Marks: “Rewrite the app for watches” (Wow), “A weekly changelog email” (no colour)"
    );
    expect(
      await detail("mark_items", {
        runId: "wsrun_ldj",
        marks: [
          { itemId: "ex-ldj-i1", votes: 7, effort: 2, impact: null },
          { itemId: "ex-ldj-p1", votes: 1 },
          { itemId: "ex-ldj-p2", votes: 0 },
        ],
      })
    ).toBe(
      "Run: “Releases slip every sprint” · Marks: “Two people can sign off, not one” (7 votes, effort 2/5, no impact), “Release sign-off waits for one person” (1 vote) and 1 more"
    );
    // mark_items would refuse: the card falls back to its own reading.
    const mark = [{ itemId: "ex-hnw-6", colour: "now" }];
    expect(await detail("mark_items", { runId: EX_HNW.id, marks: mark })).toBeNull();
    expect(await detail("mark_items", { runId: "nope", marks: mark })).toBeNull();
    expect(
      await detail("mark_items", { runId: "wsrun_hnw", marks: [{ itemId: "nope", colour: "now" }] })
    ).toBeNull();
  });

  it("set_run_status names the run, and says whether it marks it done or reopens it", async () => {
    ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    ws().upsertWorkshopRun(EX_FF);
    const label = (p: Record<string, unknown>) =>
      (action("set_run_status").confirmLabel as (params: unknown) => string)(p);
    expect(label({ runId: "wsrun_ff", status: "done" })).toBe("Mark this run done");
    expect(label({ runId: "wsrun_ff", status: "open" })).toBe("Reopen this run");
    expect(await detail("set_run_status", { runId: "wsrun_ff", status: "open" })).toBe(
      "Run: “Move to trunk-based development”"
    );
    expect(await detail("set_run_status", { runId: EX_FF.id, status: "done" })).toBeNull();
    expect(await detail("set_run_status", { runId: "nope", status: "done" })).toBeNull();
  });
});

describe("over MCP", () => {
  it("reads and writes the user's rows, and reads the targets there", async () => {
    const run = own(EX_LDJ, "wsrun_ldj");
    const steps = run.sections.steps.map((i, n) =>
      n === 0
        ? { ...i, sentTo: [{ route: "retro-action" as const, targetId: "c1", at: "2026-12-06" }] }
        : i
    );
    const row = { ...run, sections: { ...run.sections, steps } };
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) => {
      if (kind === WORKSHOP_RUN_KIND) return [row] as never;
      if (kind === "workspace:retroBoard")
        return [{ id: "retro:current", cards: [{ id: "c1" }] }] as never;
      return [];
    });
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_u, kind, id) =>
      kind === WORKSHOP_RUN_KIND && id === "wsrun_ldj" ? (row as never) : null
    );
    const listed = await callMcp<{ runs: ListedRun[] }>("list_state");
    expect(listed.runs[0].sections.find((s) => s.id === "steps")!.items[0].sentTo).toEqual([
      "retro-action",
    ]);
    const out = await callMcp<{ added: number }>("add_run_items", {
      runId: "wsrun_ldj",
      section: "well",
      items: [{ text: "Quick reviews" }],
    });
    expect(out.added).toBe(1);
    const [, kind, written] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect(kind).toBe(WORKSHOP_RUN_KIND);
    expect((written as WorkshopRun).sections.well.at(-1)?.text).toBe("Quick reviews");
    const started = await callMcp<{ started: boolean; runId: string }>("start_run", {
      structureId: "ws-force-field",
      title: "Pair by default",
    });
    expect(started.started).toBe(true);
    expect(vi.mocked(serverStore.serverUpsertEntity).mock.calls[1][1]).toBe(WORKSHOP_RUN_KIND);
  });
});
