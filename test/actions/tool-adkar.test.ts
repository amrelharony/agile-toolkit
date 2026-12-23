/**
 * tool.adkar.* coverage (singleton doc, Outcomes & Pulse).
 *
 *   1. registration — list_state read; every write has an mcpHandler.
 *   2. add_initiative — a name, a start not in the future; history from the start.
 *   3. advance / step_back — dated moves, refused before the last move.
 *   4. set_group_scores — find or add a group, score it, the barrier point.
 *   5. update_initiative / remove_initiative.
 *   6. the old blob: read until the page moves it, carried by a write.
 *   7. the server handlers read the same rows and say the same.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdkarDoc } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
const blobs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
    serverGetUserStateBlob: vi.fn(async (_u: string, key: string) => blobs.get(key) ?? null),
  };
});

import { registry } from "@/lib/actions/registry";
import { dateWords } from "@/lib/actions/confirm-words";
import { confirmWords } from "@/lib/agent/execute-tool";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ADKAR_DOC_ID, ADKAR_KIND, ADKAR_LEGACY_KEY, ADKAR_MOVED_KEY } from "@/lib/adkar/model";
import { todayLocalISO } from "@/lib/utils/formatters";
import { addDays } from "@/lib/flow/days";

import "@/lib/actions/tools/adkar";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
// As the MCP and agent runtimes do: the params go through the schema first.
const run = <T>(
  verb: string,
  params: Record<string, unknown> = {},
  path: "handler" | "mcpHandler" = "handler"
) => {
  const action = registry.get(`tool.adkar.${verb}`)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<T>;
};
const TODAY = todayLocalISO();
const ago = (n: number) => addDays(TODAY, -n) as string;

type State = {
  exists: boolean;
  pendingLegacy: number;
  initiatives: {
    id: string;
    name: string;
    owner: string | null;
    startDate: string;
    currentStage: string;
    daysInStage: number;
    stageDurations: { stage: string; from: string; to: string | null; days: number }[];
    groups: {
      id: string;
      name: string;
      scores: Record<string, number>;
      barrier: { element: string | null };
    }[];
    barrier: null | { element: string; groupName: string; score: number };
    pastBarrier: { groupName: string; barrier: string }[];
  }[];
  counts: Record<string, number>;
  held: number;
  medianDaysInStage: { days: number | null; periods: number };
  longestInCurrentStage: null | { id: string; days: number };
  verdict: string;
};
const list = (path: "handler" | "mcpHandler" = "handler") => run<State>("list_state", {}, path);
const stored = () => useWorkspaceStore.getState().adkarDocs?.find((d) => d.id === ADKAR_DOC_ID);

beforeEach(() => {
  rows.clear();
  blobs.clear();
  window.localStorage.removeItem(ADKAR_LEGACY_KEY);
  window.localStorage.removeItem(ADKAR_MOVED_KEY);
  useWorkspaceStore.setState({
    adkarDocs: [],
    teamMembers: [{ id: "member_priya", name: "Priya" }],
  });
});

describe("tool.adkar — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.adkar.list_state")?.category).toBe("read");
    for (const verb of [
      "add_initiative",
      "update_initiative",
      "set_group_scores",
      "advance",
      "step_back",
      "remove_initiative",
    ]) {
      const action = registry.get(`tool.adkar.${verb}`);
      expect(action?.category, verb).toBe("write");
      expect(action?.mcpHandler, verb).toBeTypeOf("function");
      expect(action?.requiresConfirmation, verb).toBe(false);
    }
  });
});

describe("tool.adkar lifecycle", () => {
  it("starts empty", async () => {
    expect(await list()).toMatchObject({
      exists: false,
      initiatives: [],
      held: 0,
      verdict: "No change initiatives yet.",
    });
  });

  it("adds an initiative from its start date, the owner in the roster's spelling", async () => {
    expect(await run("add_initiative", { name: " " })).toMatchObject({
      added: false,
      reason: "invalid_name",
    });
    expect(await run("add_initiative", { name: "X", startDate: addDays(TODAY, 1) })).toMatchObject({
      added: false,
      reason: "invalid_date",
    });
    const a = await run<{ added: boolean; id: string }>("add_initiative", {
      name: "Pairing",
      owner: "priya",
      startDate: ago(20),
    });
    expect(a.added).toBe(true);
    const r = await list();
    expect(r.initiatives[0]).toMatchObject({
      id: a.id,
      name: "Pairing",
      owner: "Priya",
      startDate: ago(20),
      currentStage: "awareness",
      daysInStage: 20,
    });
    const b = await run<{ id: string }>("add_initiative", { name: "Mobbing" });
    expect((await list()).initiatives.map((i) => i.id)).toEqual([b.id, a.id]);
  });

  it("moves on dated days, forward and back, never before the last move", async () => {
    const { id } = await run<{ id: string }>("add_initiative", {
      name: "Pairing",
      startDate: ago(30),
    });
    expect(await run("advance", { id, on: ago(31) })).toMatchObject({
      moved: false,
      reason: "invalid_date",
    });
    expect(await run("step_back", { id })).toEqual({ moved: false, reason: "at_first_stage" });
    expect(await run("advance", { id, on: ago(20) })).toMatchObject({
      moved: true,
      from: "awareness",
      stage: "desire",
      enteredAt: ago(20),
    });
    expect(await run("advance", { id, on: ago(10) })).toMatchObject({ stage: "knowledge" });
    expect(await run("step_back", { id, on: ago(5) })).toMatchObject({
      moved: true,
      stage: "desire",
    });
    const r = await list();
    expect(r.initiatives[0].stageDurations.map((d) => [d.stage, d.days])).toEqual([
      ["awareness", 10],
      ["desire", 10],
      ["knowledge", 5],
      ["desire", 5],
    ]);
    expect(r.medianDaysInStage).toEqual({ days: 10, periods: 3 });
    expect(await run("advance", { id: "nope" })).toEqual({ moved: false, reason: "not_found" });
  });

  it("scores groups found by name or added, and names the barrier point", async () => {
    const { id } = await run<{ id: string }>("add_initiative", {
      name: "Pairing",
      startDate: ago(30),
    });
    await run("advance", { id, on: ago(20) });
    await run("advance", { id, on: ago(10) });
    const first = await run<{ set: boolean; groupId: string; barrier: { element: string | null } }>(
      "set_group_scores",
      { id, name: "Support", scores: { awareness: 4, desire: 2 } }
    );
    expect(first).toMatchObject({ set: true, barrier: { element: "desire", score: 2 } });
    // Found again by name: the same group.
    const again = await run<{ groupId: string }>("set_group_scores", {
      id,
      name: "support",
      scores: { desire: null },
    });
    expect(again.groupId).toBe(first.groupId);
    expect(await run("set_group_scores", { id, groupId: "nope", scores: {} })).toMatchObject({
      set: false,
      reason: "group_not_found",
    });
    expect(await run("set_group_scores", { id, name: " ", scores: {} })).toMatchObject({
      set: false,
      reason: "invalid_name",
    });
    await run("set_group_scores", {
      id,
      groupId: first.groupId,
      scores: { desire: 3 },
      assessedAt: ago(2),
      note: "After the demo",
    });
    const r = await list();
    expect(r.initiatives[0].groups[0]).toMatchObject({
      name: "Support",
      scores: { awareness: 4, desire: 3 },
    });
    expect(r.initiatives[0].barrier).toMatchObject({
      element: "desire",
      groupName: "Support",
      score: 3,
    });
    expect(r.initiatives[0].pastBarrier).toEqual([
      { groupId: first.groupId, groupName: "Support", barrier: "desire", score: 3 },
    ]);
    expect(r.held).toBe(1);
    expect(r.verdict).toBe("1 of 1 initiative is held up: Pairing at Desire (Support scored 3).");
  });

  it("edits in place and removes", async () => {
    const { id } = await run<{ id: string }>("add_initiative", {
      name: "Pairing",
      startDate: ago(30),
      owner: "Sam",
    });
    await run("advance", { id, on: ago(20) });
    expect(await run("update_initiative", { id, startDate: ago(10) })).toMatchObject({
      updated: false,
      reason: "invalid_date",
    });
    expect(
      await run("update_initiative", {
        id,
        name: "Pair programming",
        owner: null,
        startDate: ago(40),
      })
    ).toEqual({ updated: true });
    const i = (await list()).initiatives[0];
    expect(i).toMatchObject({ name: "Pair programming", owner: null, startDate: ago(40) });
    expect(i.stageDurations[0]).toMatchObject({ stage: "awareness", from: ago(40), days: 20 });
    expect(await run("remove_initiative", { id })).toEqual({ removed: true });
    expect(await run("remove_initiative", { id })).toEqual({ removed: false });
  });

  it("reads the old blob until the page moves it, and a write carries it into the doc", async () => {
    const blob = [
      {
        id: "old1",
        name: "Legacy change",
        currentStage: "desire",
        stagesCompleted: ["awareness"],
        stageHistory: [
          { stage: "awareness", enteredAt: ago(5) },
          { stage: "desire", enteredAt: ago(3) },
        ],
        startDate: ago(15),
      },
    ];
    window.localStorage.setItem(ADKAR_LEGACY_KEY, JSON.stringify(blob));
    let r = await list();
    expect(r).toMatchObject({ exists: false, pendingLegacy: 1 });
    expect(r.initiatives[0]).toMatchObject({
      id: "old1",
      startDate: ago(15),
      currentStage: "desire",
    });
    await run("add_initiative", { name: "New one" });
    expect(stored()?.initiatives.map((i) => i.id)).toEqual([expect.any(String), "old1"]);
    r = await list();
    expect(r.pendingLegacy).toBe(0);
    // A recorded move is never planned again.
    window.localStorage.setItem(ADKAR_MOVED_KEY, JSON.stringify(["old1"]));
    useWorkspaceStore.setState({ adkarDocs: [{ id: ADKAR_DOC_ID, initiatives: [] }] });
    expect((await list()).initiatives).toEqual([]);
  });

  it("refuses a delete the page's move would undo, until the move is recorded", async () => {
    const blob = [{ id: "old1", name: "Legacy", currentStage: "awareness", startDate: ago(5) }];
    window.localStorage.setItem(ADKAR_LEGACY_KEY, JSON.stringify(blob));
    // Still only in the blob, or carried into the doc by an earlier write:
    // nothing would be left to show it moved, so the page would move it back.
    expect(await run("remove_initiative", { id: "old1" })).toMatchObject({
      removed: false,
      reason: "not_moved_yet",
    });
    await run("advance", { id: "old1", on: ago(1) });
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["old1"]);
    expect(await run("remove_initiative", { id: "old1" })).toMatchObject({
      reason: "not_moved_yet",
    });
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["old1"]);
    // Once the page has recorded the move, the delete stays deleted.
    window.localStorage.setItem(ADKAR_MOVED_KEY, JSON.stringify(["old1"]));
    expect(await run("remove_initiative", { id: "old1" })).toEqual({ removed: true });
    expect((await list()).initiatives).toEqual([]);
  });

  it("refuses an impossible or future day for a group's scores, as the page does", async () => {
    const { id } = await run<{ id: string }>("add_initiative", { name: "Pairing" });
    for (const assessedAt of ["2026-02-30", addDays(TODAY, 1) as string]) {
      expect(
        await run("set_group_scores", { id, name: "Ops", scores: { awareness: 4 }, assessedAt })
      ).toMatchObject({ set: false, reason: "invalid_date" });
    }
    expect((await list()).initiatives[0].groups).toEqual([]);
  });
});

describe("tool.adkar — the server handlers", () => {
  it("read the doc and the old blob from the user's rows and say what the browser says", async () => {
    const doc: AdkarDoc = {
      id: ADKAR_DOC_ID,
      initiatives: [
        {
          id: "i1",
          name: "Pairing",
          startDate: ago(30),
          currentStage: "desire",
          stageHistory: [
            { stage: "awareness", enteredAt: ago(30) },
            { stage: "desire", enteredAt: ago(10) },
          ],
          groups: [{ id: "g1", name: "Ops", scores: { awareness: 2 } }],
        },
      ],
    };
    rows.set(`${ADKAR_KIND}/${ADKAR_DOC_ID}`, doc);
    useWorkspaceStore.setState({ adkarDocs: [doc] });
    const server = await list("mcpHandler");
    expect(server).toEqual(await list());
    expect(server.initiatives[0].barrier).toMatchObject({ element: "awareness", groupName: "Ops" });

    blobs.set(ADKAR_LEGACY_KEY, [
      { id: "old", name: "Old", currentStage: "awareness", startDate: ago(3) },
    ]);
    expect((await list("mcpHandler")).pendingLegacy).toBe(1);
    await run("advance", { id: "i1" }, "mcpHandler");
    const written = rows.get(`${ADKAR_KIND}/${ADKAR_DOC_ID}`) as AdkarDoc;
    expect(written.initiatives.map((i) => [i.id, i.currentStage])).toEqual([
      ["i1", "knowledge"],
      ["old", "awareness"],
    ]);
  });
});

/* ── The lenses (the tools plan's phase 3, P3.10) ─────────────────────── */

describe("tool.adkar — Kotter, Lean Change and the change curve", () => {
  const seedOne = async () => {
    const { id } = await run<{ id: string }>("add_initiative", {
      name: "Pairing",
      startDate: ago(30),
    });
    await run("set_group_scores", { id, name: "Support", scores: { awareness: 4 } });
    const groupId = (await list()).initiatives[0].groups[0].id;
    return { id, groupId };
  };

  it("registers four writes that refuse with flags the chat reads", () => {
    for (const verb of ["set_kotter_step", "add_lean_item", "move_experiment", "set_curve"]) {
      const action = registry.get(`tool.adkar.${verb}`);
      expect(action?.category, verb).toBe("write");
      expect(action?.mcpHandler, verb).toBeTypeOf("function");
      expect(action?.requiresConfirmation, verb).toBe(false);
    }
  });

  it("sets a Kotter step, refusing an unknown change and a future day, and lists the summary", async () => {
    const { id } = await seedOne();
    expect(
      await run("set_kotter_step", { initiativeId: "nope", step: "urgency", status: "done" })
    ).toEqual({ set: false, reason: "not_found" });
    expect(
      await run("set_kotter_step", {
        initiativeId: id,
        step: "urgency",
        status: "done",
        on: addDays(TODAY, 1),
      })
    ).toMatchObject({ set: false, reason: "future_date" });
    expect(
      await run("set_kotter_step", {
        initiativeId: id,
        step: "urgency",
        status: "done",
        note: "Shown at the review",
      })
    ).toEqual({ set: true, kotter: { done: 1, partly: 0, firstGap: "coalition" } });
    const row = (await list()).initiatives[0] as unknown as {
      kotter: { done: number; firstGap: string; steps: Record<string, string> };
    };
    expect(row.kotter).toMatchObject({ done: 1, firstGap: "coalition" });
    expect(row.kotter.steps.urgency).toBe("done");
    expect(row.kotter.steps.anchor).toBe("not-yet");
    expect(stored()?.initiatives[0].kotter?.urgency).toEqual({
      status: "done",
      note: "Shown at the review",
      on: TODAY,
    });
  });

  it("adds Lean Change items as the page does, refusing repeats, a full list and an unknown change", async () => {
    const { id } = await seedOne();
    const o = await run<{ added: boolean; id: string }>("add_lean_item", {
      initiativeId: id,
      kind: "option",
      text: "Start with one service",
      value: 4,
      cost: 2,
    });
    expect(o.added).toBe(true);
    expect(
      await run("add_lean_item", {
        initiativeId: id,
        kind: "option",
        text: "START with one service",
      })
    ).toMatchObject({
      added: false,
      reason: "duplicate",
      message: "That option is already on the list.",
    });
    expect(
      await run("add_lean_item", { initiativeId: id, kind: "option", text: "x".repeat(250) })
    ).toMatchObject({ added: false, reason: "too_long" });
    expect(
      await run("add_lean_item", { initiativeId: "nope", kind: "insight", text: "Anything" })
    ).toEqual({ added: false, reason: "not_found" });
    const e = await run<{ id: string }>("add_lean_item", {
      initiativeId: id,
      kind: "experiment",
      text: "Flags on billing",
      expect: "Fast rollbacks",
    });
    for (let k = 0; k < 11; k++) {
      await run("add_lean_item", { initiativeId: id, kind: "experiment", text: `Try ${k}` });
    }
    expect(
      await run("add_lean_item", { initiativeId: id, kind: "experiment", text: "One more" })
    ).toMatchObject({ added: false, reason: "full" });
    const lean = stored()?.initiatives[0].leanChange;
    expect(lean?.options).toEqual([
      { id: o.id, text: "Start with one service", value: 4, cost: 2 },
    ]);
    expect(lean?.experiments[0]).toEqual({
      id: e.id,
      text: "Flags on billing",
      expect: "Fast rollbacks",
      stage: "prepare",
    });
  });

  it("moves an experiment, dates its start, and lists it overdue past its look-back day", async () => {
    const { id } = await seedOne();
    const e = await run<{ id: string }>("add_lean_item", {
      initiativeId: id,
      kind: "experiment",
      text: "Flags on billing",
    });
    expect(
      await run("move_experiment", { initiativeId: id, experimentId: "nope", stage: "review" })
    ).toEqual({ moved: false, reason: "unknown_experiment" });
    expect(
      await run("move_experiment", {
        initiativeId: id,
        experimentId: e.id,
        stage: "introduce",
        reviewOn: ago(1),
      })
    ).toEqual({ moved: true, stage: "introduce" });
    const row = (await list()).initiatives[0] as unknown as {
      leanChange: {
        experiments: { id: string; stage: string; overdue: boolean; reviewOn: string }[];
      };
    };
    expect(row.leanChange.experiments[0]).toMatchObject({
      id: e.id,
      stage: "introduce",
      reviewOn: ago(1),
      overdue: true,
    });
    expect(stored()?.initiatives[0].leanChange?.experiments[0].startedOn).toBe(TODAY);
    await run("move_experiment", {
      initiativeId: id,
      experimentId: e.id,
      stage: "done",
      learned: "Rollbacks got faster",
      decision: "keep",
    });
    expect(stored()?.initiatives[0].leanChange?.experiments[0]).toMatchObject({
      stage: "done",
      learned: "Rollbacks got faster",
      decision: "keep",
    });
  });

  it("records where a group is on the change curve, refusing an unknown group and the future", async () => {
    const { id, groupId } = await seedOne();
    expect(await run("set_curve", { initiativeId: id, groupId: "nope", stage: "low" })).toEqual({
      set: false,
      reason: "unknown_group",
    });
    expect(
      await run("set_curve", { initiativeId: id, groupId, stage: "low", on: addDays(TODAY, 2) })
    ).toMatchObject({ set: false, reason: "future_date" });
    expect(
      await run("set_curve", { initiativeId: id, groupId, stage: "resisting", on: ago(3) })
    ).toMatchObject({ set: true });
    await run("set_curve", { initiativeId: id, groupId, stage: "low" });
    const row = (await list()).initiatives[0] as unknown as {
      groups: { curve: { stage: string; on: string; source: string } | null }[];
    };
    expect(row.groups[0].curve).toEqual({ stage: "low", on: TODAY, source: "typed" });
    expect(stored()?.initiatives[0].groups?.[0].curve?.map((r) => r.stage)).toEqual([
      "resisting",
      "low",
    ]);
  });

  it("names the change and what it sets on the confirm cards, in the lenses' own labels", async () => {
    const { id, groupId } = await seedOne();
    const e = await run<{ id: string }>("add_lean_item", {
      initiativeId: id,
      kind: "experiment",
      text: "Flags on billing",
    });
    const detail = (verb: string, p: Record<string, unknown>) => {
      const action = registry.get(`tool.adkar.${verb}`)!;
      return action.confirmDetail!(action.paramsSchema.parse(p) as never);
    };
    // Kotter: a name, so the card's question says it with its capital.
    const kotter = registry.get("tool.adkar.set_kotter_step")!;
    expect(kotter.confirmLabel).toBe("Set this Kotter step");
    expect(confirmWords(kotter, {}).question).toBe("Set this Kotter step?");
    // Kotter: the step as the check words it, and its status.
    expect(
      await detail("set_kotter_step", { initiativeId: id, step: "urgency", status: "done" })
    ).toBe("Initiative: “Pairing” · Step: People see why it can't wait · Status: Done");
    expect(
      await detail("set_kotter_step", {
        initiativeId: id,
        step: "wins",
        status: "not-yet",
        note: null,
      })
    ).toBe("Initiative: “Pairing” · Step: Early wins are shown · Status: Not yet · 1 more");
    // The change curve: the group by its name, the stage by its label.
    expect(await detail("set_curve", { initiativeId: id, groupId, stage: "resisting" })).toBe(
      "Initiative: “Pairing” · Group: “Support” · Stage: Pushing back"
    );
    expect(
      await detail("set_curve", { initiativeId: id, groupId, stage: "owning", on: ago(3) })
    ).toBe(
      `Initiative: “Pairing” · Group: “Support” · Stage: Making it ours on ${dateWords(ago(3))}`
    );
    // Lean Change: the experiment by its words, the stage as its toggle says it.
    expect(
      await detail("move_experiment", { initiativeId: id, experimentId: e.id, stage: "introduce" })
    ).toBe("Experiment: “Flags on billing” · Stage: Trying it");
    expect(
      await detail("move_experiment", {
        initiativeId: id,
        experimentId: e.id,
        stage: "done",
        learned: "Rollbacks got faster",
        decision: "keep",
        reviewOn: null,
      })
    ).toBe(
      "Experiment: “Flags on billing” · Stage: Done · What we learned: “Rollbacks got faster” · 2 more"
    );
    expect(
      await detail("move_experiment", {
        initiativeId: id,
        experimentId: e.id,
        stage: "review",
        decision: null,
      })
    ).toBe("Experiment: “Flags on billing” · Stage: Looking back · Clears the decision");
    // Each would refuse: the card falls back to its own reading.
    const refused: [string, Record<string, unknown>][] = [
      ["set_kotter_step", { initiativeId: "nope", step: "urgency", status: "done" }],
      [
        "set_kotter_step",
        { initiativeId: id, step: "urgency", status: "done", on: addDays(TODAY, 1) },
      ],
      ["set_curve", { initiativeId: id, groupId: "nope", stage: "low" }],
      ["set_curve", { initiativeId: id, groupId, stage: "low", on: addDays(TODAY, 2) }],
      ["move_experiment", { initiativeId: id, experimentId: "nope", stage: "review" }],
      [
        "move_experiment",
        { initiativeId: id, experimentId: e.id, stage: "review", reviewOn: "2026-02-30" },
      ],
    ];
    for (const [verb, p] of refused) expect(await detail(verb, p), verb).toBeNull();
  });

  it("refuses a reading older than all 24 kept ones, writing nothing", async () => {
    const { id, groupId } = await seedOne();
    const doc = stored() as AdkarDoc;
    const curve = Array.from({ length: 24 }, (_, k) => ({
      id: `r${k}`,
      stage: "trying" as const,
      on: ago(40 - k),
      source: "typed" as const,
    }));
    useWorkspaceStore.setState({
      adkarDocs: [
        {
          ...doc,
          initiatives: doc.initiatives.map((i) =>
            i.id === id ? { ...i, groups: i.groups?.map((g) => ({ ...g, curve })) } : i
          ),
        },
      ],
    });
    expect(
      await run("set_curve", { initiativeId: id, groupId, stage: "low", on: ago(41) })
    ).toEqual({
      set: false,
      reason: "too_old",
      message: "This group already keeps 24 later readings, so one from that day wouldn't be kept.",
    });
    expect(stored()?.initiatives[0].groups?.[0].curve?.map((r) => r.id)).toEqual(
      curve.map((r) => r.id)
    );
    // The oldest kept day is still kept: the oldest reading goes instead.
    const kept = await run<{ set: boolean; id: string }>("set_curve", {
      initiativeId: id,
      groupId,
      stage: "low",
      on: ago(40),
    });
    expect(kept.set).toBe(true);
    const ids = stored()?.initiatives[0].groups?.[0].curve?.map((r) => r.id);
    expect(ids).toHaveLength(24);
    expect(ids).toContain(kept.id);
    expect(ids).not.toContain("r0");
  });

  it("refuses a write that would grow the document past what a row holds", async () => {
    const { id } = await seedOne();
    // A document already near the cap: many long descriptions.
    const big = Array.from({ length: 260 }, (_, k) => ({
      id: `big${k}`,
      name: `Change ${k}`,
      startDate: ago(30),
      currentStage: "awareness" as const,
      stageHistory: [{ stage: "awareness" as const, enteredAt: ago(30) }],
      description: "界".repeat(630),
    }));
    useWorkspaceStore.setState({
      adkarDocs: [{ id: ADKAR_DOC_ID, initiatives: [...(stored()?.initiatives ?? []), ...big] }],
    });
    expect(
      await run("add_lean_item", { initiativeId: id, kind: "insight", text: "界".repeat(300) })
    ).toMatchObject({ added: false, reason: "too_big" });
    expect(stored()?.initiatives[0].leanChange).toBeUndefined();
    // The first verbs go through the same update(), so they refuse it too.
    expect(
      await run("add_initiative", { name: "One more", description: "界".repeat(1000) })
    ).toMatchObject({ added: false, reason: "too_big" });
    expect(stored()?.initiatives).toHaveLength(261);
  });

  it("names too_big in every write's description that can grow the document", () => {
    for (const verb of [
      "add_initiative",
      "update_initiative",
      "set_group_scores",
      "advance",
      "step_back",
      "set_kotter_step",
      "add_lean_item",
      "move_experiment",
      "set_curve",
    ]) {
      expect(registry.get(`tool.adkar.${verb}`)?.description, verb).toContain("'too_big'");
    }
  });

  it("lets an MCP caller ahead of the server's day date a check or reading on their own today", async () => {
    const { id, groupId } = await seedOne();
    rows.set(`${ADKAR_KIND}/${ADKAR_DOC_ID}`, stored() as AdkarDoc);
    // Over MCP today is the server's (UTC) day: a caller at UTC+3 just after
    // midnight is already on the next one.
    const tomorrow = addDays(TODAY, 1) as string;
    expect(
      await run(
        "set_kotter_step",
        { initiativeId: id, step: "urgency", status: "partly", on: tomorrow },
        "mcpHandler"
      )
    ).toMatchObject({ set: true });
    expect(
      await run(
        "set_curve",
        { initiativeId: id, groupId, stage: "low", on: tomorrow },
        "mcpHandler"
      )
    ).toMatchObject({ set: true });
    // The day after that is still the future, everywhere.
    const later = addDays(TODAY, 2) as string;
    expect(
      await run(
        "set_kotter_step",
        { initiativeId: id, step: "coalition", status: "done", on: later },
        "mcpHandler"
      )
    ).toMatchObject({ set: false, reason: "future_date" });
    expect(
      await run("set_curve", { initiativeId: id, groupId, stage: "low", on: later }, "mcpHandler")
    ).toMatchObject({ set: false, reason: "future_date" });
    // In the browser today is the person's own: tomorrow stays refused.
    expect(
      await run("set_curve", { initiativeId: id, groupId, stage: "low", on: tomorrow })
    ).toMatchObject({ set: false, reason: "future_date" });
  });

  it("says the same over MCP, reading the user's rows", async () => {
    const { id } = await seedOne();
    await run("set_kotter_step", { initiativeId: id, step: "urgency", status: "partly" });
    const doc = stored() as AdkarDoc;
    rows.set(`${ADKAR_KIND}/${ADKAR_DOC_ID}`, doc);
    expect(await list("mcpHandler")).toEqual(await list());
    expect(
      await run(
        "add_lean_item",
        { initiativeId: id, kind: "insight", text: "Support worries" },
        "mcpHandler"
      )
    ).toMatchObject({ added: true });
    const written = rows.get(`${ADKAR_KIND}/${ADKAR_DOC_ID}`) as AdkarDoc;
    expect(written.initiatives[0].leanChange?.insights.map((x) => x.text)).toEqual([
      "Support worries",
    ]);
    expect(written.initiatives[0].kotter?.urgency?.status).toBe("partly");
  });
});
