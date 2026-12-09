/**
 * tool.reteaming.* action coverage.
 *
 *   1. registration: list_state reads; plan, set_people, set_status,
 *      check_item and remove_reteaming write, each with an MCP handler, and
 *      none is kept from visitors (it's the visitor's own data)
 *   2. list_state: every change with its moves, sizes, checklist, warnings,
 *      whether it's on the map and whether its decision is still there;
 *      examples listed, marked and left out of the total
 *   3. plan: teams from the people when none are named, the pattern's
 *      checklist, every refusal named
 *   4. set_people / set_status / check_item / remove_reteaming: writes and
 *      their refusals, examples refused; check_item's confirm card says
 *      whether it ticks or unticks, and names the line; set_people's,
 *      set_status' and remove_reteaming's name the change (set_people with
 *      its people and who a replace takes off, set_status with its status
 *      and day, as the page labels them)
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
    serverDeleteEntity: vi.fn(async () => {}),
    serverGetUserStateBlob: vi.fn(async () => null),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry, zodToJsonSchema } from "@/lib/actions/registry";
import { addDays } from "@/lib/reteaming/model";
import { patternOf } from "@/lib/reteaming/patterns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ORG_TEAM_KIND,
  RETEAMING_KIND,
  type Decision,
  type Reteaming,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/reteaming";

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
const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  teams: ["Payments", "Cards"],
  people: [
    { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
    { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
  ],
  checklist: [{ id: "c1", text: "Tell the team", when: "before" }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = (id: string) => (ws().reteamings ?? []).find((r) => r.id === id);
const decision = (id: string) => ({ id, title: "x", status: "proposed" }) as unknown as Decision;

beforeEach(() => {
  useWorkspaceStore.setState({ reteamings: [], orgTeams: [], decisions: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.reteaming: registration", () => {
  it("reads with list_state and writes with the rest, each over MCP too, none kept from visitors", () => {
    expect(registry.get("tool.reteaming.list_state")?.category).toBe("read");
    expect(registry.get("tool.reteaming.list_state")?.mcpHandler).toBeTypeOf("function");
    for (const name of ["plan", "set_people", "set_status", "check_item", "remove_reteaming"]) {
      const action = registry.get(`tool.reteaming.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).toBeUndefined();
    }
    expect(registry.get("tool.reteaming.plan")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.reteaming.list_state", () => {
  it("lists each change with its moves, sizes and checklist; examples marked and not counted", async () => {
    useWorkspaceStore.setState({
      reteamings: [
        change({ sentTo: [{ route: "decision", targetId: "d1", at: AT }] }),
        change({ id: exampleId("r"), title: "Example", updatedAt: "2026-11-01T00:00:00Z" }),
      ],
      decisions: [decision("d1")],
    });
    const out = await run<{
      total: number;
      reteamings: {
        id: string;
        example: boolean;
        moves: number;
        sizes: unknown;
        checklist: { open: number; done: number };
        decisionSent: boolean;
        patternName: string;
      }[];
      patterns: unknown[];
    }>("tool.reteaming.list_state");
    expect(out.total).toBe(1);
    expect(out.patterns).toHaveLength(5);
    expect(out.reteamings.map((r) => [r.id, r.example])).toEqual([
      ["reteam_1", false],
      [exampleId("r"), true],
    ]);
    expect(out.reteamings[0]).toMatchObject({
      moves: 1,
      patternName: "Grow and split",
      sizes: [
        { team: "Payments", before: 2, after: 1 },
        { team: "Cards", before: 0, after: 1 },
      ],
      checklist: { open: 1, done: 0 },
      decisionSent: true,
    });
  });

  it("says a decision isn't sent once its record has gone", async () => {
    useWorkspaceStore.setState({
      reteamings: [change({ sentTo: [{ route: "decision", targetId: "gone", at: AT }] })],
      decisions: [],
    });
    const out = await run<{ reteamings: { decisionSent: boolean }[] }>("tool.reteaming.list_state");
    expect(out.reteamings[0].decisionSent).toBe(false);
  });
});

describe("tool.reteaming.plan", () => {
  it("plans a change with the pattern's checklist, its teams from its people", async () => {
    const out = await run<{ created: boolean; reteamingId: string }>("tool.reteaming.plan", {
      title: "Ana joins Checkout",
      pattern: "one-by-one",
      date: "2026-12-20",
      people: [
        { label: "Ana", to: "Checkout" },
        { label: "Bo", from: "Checkout" },
      ],
    });
    expect(out.created).toBe(true);
    const r = stored(out.reteamingId)!;
    expect(r).toMatchObject({ status: "planned", teams: ["Checkout"] });
    expect(r.people.map((p) => [p.label, p.from, p.to])).toEqual([
      ["Ana", undefined, "Checkout"],
      ["Bo", "Checkout", "Checkout"],
    ]);
    expect(r.checklist.map((c) => c.text)).toEqual(
      patternOf("one-by-one").lines.map((l) => l.text)
    );
  });

  it("names its refusals: no teams, a team not among the teams", async () => {
    expect(await run("tool.reteaming.plan", { title: "x", pattern: "merge" })).toEqual({
      created: false,
      reason: "no_teams",
    });
    expect(
      await run("tool.reteaming.plan", {
        title: "x",
        pattern: "merge",
        teams: ["A"],
        people: [{ label: "Ana", from: "B" }],
      })
    ).toEqual({ created: false, reason: "unknown_team", teams: ["B"] });
    expect(ws().reteamings).toEqual([]);
  });
});

describe("tool.reteaming writes", () => {
  it("adds and updates people by label, and replaces the list when asked", async () => {
    useWorkspaceStore.setState({ reteamings: [change()] });
    const out = await run("tool.reteaming.set_people", {
      reteamingId: "reteam_1",
      people: [
        { label: "ana", to: null },
        { label: "Lea", to: "Cards", role: "Tester" },
      ],
    });
    expect(out).toEqual({ updated: true, added: 1, changed: 1, removed: 0, moves: 2 });
    expect(stored("reteam_1")!.people.map((p) => [p.label, p.from, p.to])).toEqual([
      ["Ana", "Payments", undefined],
      ["Sam", "Payments", "Payments"],
      ["Lea", undefined, "Cards"],
    ]);
    const replaced = await run("tool.reteaming.set_people", {
      reteamingId: "reteam_1",
      people: [{ label: "Sam" }],
      replace: true,
    });
    expect(replaced).toMatchObject({ updated: true, removed: 2 });
    expect(stored("reteam_1")!.people.map((p) => p.label)).toEqual(["Sam"]);
    expect(
      await run("tool.reteaming.set_people", {
        reteamingId: "reteam_1",
        people: [{ label: "X", to: "Nowhere" }],
      })
    ).toEqual({ updated: false, reason: "unknown_team", teams: ["Nowhere"] });
  });

  it("names the change and quotes the people on set_people's confirm card, and who a replace takes off", async () => {
    const action = registry.get("tool.reteaming.set_people")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      reteamings: [
        change(),
        change({ id: "reteam_2", title: "Cards grows" }),
        change({ id: exampleId("r") }),
      ],
    });
    // Each person as the change will spell them.
    expect(
      await detail({
        reteamingId: "reteam_1",
        people: [
          { label: "ana", to: null },
          { label: "Lea", to: "Cards", role: "Tester" },
          { label: "Bo", from: "Cards" },
        ],
      })
    ).toBe("Change: “Payments splits” · People: “Ana”, “Lea” and 1 more");
    expect(
      await detail({ reteamingId: "reteam_1", people: [{ label: "sam" }], replace: true })
    ).toBe("Change: “Payments splits” · People: “Sam” · Takes off: “Ana”");
    // set_people would refuse: the card falls back to its own reading.
    expect(
      await detail({ reteamingId: "reteam_1", people: [{ label: "X", to: "Nowhere" }] })
    ).toBeNull();
    expect(await detail({ reteamingId: exampleId("r"), people: [{ label: "X" }] })).toBeNull();
    expect(await detail({ reteamingId: "nope", people: [{ label: "X" }] })).toBeNull();
    const many = Array.from({ length: 59 }, (_, i) => ({ id: `q${i}`, label: `P${i}` }));
    useWorkspaceStore.setState({ reteamings: [change({ people: many })] });
    expect(
      await detail({ reteamingId: "reteam_1", people: [{ label: "New 1" }, { label: "New 2" }] })
    ).toBeNull();
  });

  it("sets the status: done dated, never after today, and examples refused", async () => {
    useWorkspaceStore.setState({ reteamings: [change(), change({ id: exampleId("r") })] });
    const today = new Date().toISOString().slice(0, 10);
    expect(
      await run("tool.reteaming.set_status", {
        reteamingId: "reteam_1",
        status: "done",
        date: addDays(today, 5),
      })
    ).toEqual({ set: false, reason: "future_date" });
    const out = await run<{ set: boolean; date: string }>("tool.reteaming.set_status", {
      reteamingId: "reteam_1",
      status: "done",
      date: "2026-11-01",
    });
    expect(out).toEqual({ set: true, status: "done", date: "2026-11-01" });
    expect(stored("reteam_1")).toMatchObject({ status: "done", checkInOn: "2026-11-29" });
    expect(
      await run("tool.reteaming.set_status", { reteamingId: exampleId("r"), status: "done" })
    ).toEqual({ set: false, reason: "example" });
    expect(await run("tool.reteaming.set_status", { reteamingId: "nope", status: "done" })).toEqual(
      { set: false, reason: "not_found" }
    );
  });

  it("names the change on set_status' confirm card, with the status and day as the page says them", async () => {
    const action = registry.get("tool.reteaming.set_status")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      reteamings: [
        change(),
        change({ id: "reteam_2", title: "Cards joins Payments", date: "2026-11-20" }),
        change({ id: exampleId("r") }),
      ],
    });
    const done = await detail({ reteamingId: "reteam_1", status: "done", date: "2026-11-01" });
    expect(done).toBe("Change: “Payments splits” · Status: Done · Day: 1 Nov 2026");
    expect(done).not.toContain("reteam_");
    // Done with no day given takes the planned day gone by, as it is saved.
    expect(await detail({ reteamingId: "reteam_2", status: "done" })).toBe(
      "Change: “Cards joins Payments” · Status: Done · Day: 20 Nov 2026"
    );
    expect(await detail({ reteamingId: "reteam_1", status: "planned", date: "2027-03-01" })).toBe(
      "Change: “Payments splits” · Status: Planned · Day: 1 Mar 2027"
    );
    expect(await detail({ reteamingId: "reteam_2", status: "dropped" })).toBe(
      "Change: “Cards joins Payments” · Status: Dropped"
    );
    // set_status would refuse: the card falls back to its own reading.
    const today = new Date().toISOString().slice(0, 10);
    expect(
      await detail({ reteamingId: "reteam_1", status: "done", date: addDays(today, 5) })
    ).toBeNull();
    expect(await detail({ reteamingId: exampleId("r"), status: "done" })).toBeNull();
    expect(await detail({ reteamingId: "nope", status: "idea" })).toBeNull();
  });

  it("dates done with no day given by the tab's own today, never the day ahead in UTC+14", async () => {
    // 23:00 on 6 Dec where the browser is: in UTC+14 it's already 7 Dec.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 6, 23, 0));
    try {
      useWorkspaceStore.setState({
        reteamings: [
          change({ date: "2026-12-20" }),
          change({ id: "reteam_2" }),
          change({ id: "reteam_3", date: "2026-11-20" }),
        ],
      });
      // Planned for a day still to come: it happened today.
      expect(
        await run("tool.reteaming.set_status", { reteamingId: "reteam_1", status: "done" })
      ).toEqual({ set: true, status: "done", date: "2026-12-06" });
      expect(stored("reteam_1")).toMatchObject({ date: "2026-12-06", checkInOn: "2027-01-03" });
      // No day yet: today too.
      expect(
        await run("tool.reteaming.set_status", { reteamingId: "reteam_2", status: "done" })
      ).toEqual({ set: true, status: "done", date: "2026-12-06" });
      // Planned for a day gone by: that day stays.
      expect(
        await run("tool.reteaming.set_status", { reteamingId: "reteam_3", status: "done" })
      ).toEqual({ set: true, status: "done", date: "2026-11-20" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("dates done with no day given by today in UTC over MCP", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T15:00:00.000Z"));
    try {
      vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_user, kind, id) =>
        kind === RETEAMING_KIND && id === "reteam_1" ? change({ date: "2026-12-20" }) : null
      );
      expect(
        await runMcp("tool.reteaming.set_status", { reteamingId: "reteam_1", status: "done" })
      ).toEqual({ set: true, status: "done", date: "2026-12-06" });
      const [, , row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
      expect(row).toMatchObject({ status: "done", date: "2026-12-06", checkInOn: "2027-01-03" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a day that isn't on the calendar in plan and set_status, as the page does", () => {
    const plan = registry.get("tool.reteaming.plan")!.paramsSchema;
    const setStatus = registry.get("tool.reteaming.set_status")!.paramsSchema;
    for (const date of ["2026-02-30", "2025-13-01", "2025-01-32"]) {
      expect(
        plan.safeParse({ title: "x", pattern: "merge", teams: ["A"], date }).success,
        date
      ).toBe(false);
      for (const status of ["done", "planned"]) {
        expect(setStatus.safeParse({ reteamingId: "reteam_1", status, date }).success, date).toBe(
          false
        );
      }
    }
    expect(
      plan.safeParse({ title: "x", pattern: "merge", teams: ["A"], date: "2028-02-29" }).success
    ).toBe(true);
    expect(
      setStatus.safeParse({ reteamingId: "reteam_1", status: "done", date: "2026-02-28" }).success
    ).toBe(true);
    // Amr's tool schema still names the day.
    expect(zodToJsonSchema(setStatus)).toMatchObject({
      properties: { date: { type: "string" } },
    });
  });

  it("ticks a line, and refuses a line that isn't there", async () => {
    useWorkspaceStore.setState({ reteamings: [change()] });
    expect(
      await run("tool.reteaming.check_item", { reteamingId: "reteam_1", itemId: "c1", done: true })
    ).toEqual({ updated: true, done: true });
    expect(stored("reteam_1")!.checklist[0].done).toBe(true);
    expect(
      await run("tool.reteaming.check_item", { reteamingId: "reteam_1", itemId: "c9", done: true })
    ).toEqual({ updated: false, reason: "unknown_item" });
  });

  it("says on the confirm card whether it ticks or unticks, and which line", async () => {
    const action = registry.get("tool.reteaming.check_item")!;
    const label = (p: Record<string, unknown>) =>
      (action.confirmLabel as (params: unknown) => string)(p);
    const detail = (p: Record<string, unknown>) => action.confirmDetail!(p as never);
    useWorkspaceStore.setState({
      reteamings: [
        change({ checklist: [{ id: "c1", text: "Tell the team", when: "before", done: true }] }),
        change({ id: exampleId("r") }),
      ],
    });
    const at = { reteamingId: "reteam_1", itemId: "c1" };
    expect(label({ ...at, done: true })).toBe("Tick this line");
    expect(label({ ...at, done: false })).toBe("Untick this line");
    expect(await detail({ ...at, done: false })).toBe(
      "Line: “Tell the team” · Change: “Payments splits”"
    );
    // check_item would refuse: the card falls back to its own reading.
    expect(await detail({ ...at, itemId: "c9", done: true })).toBeNull();
    expect(await detail({ ...at, reteamingId: "reteam_9", done: true })).toBeNull();
    expect(await detail({ reteamingId: exampleId("r"), itemId: "c1", done: true })).toBeNull();
  });

  it("removes a change, but never an example", async () => {
    useWorkspaceStore.setState({ reteamings: [change(), change({ id: exampleId("r") })] });
    expect(await run("tool.reteaming.remove_reteaming", { reteamingId: "reteam_1" })).toEqual({
      removed: true,
    });
    expect(await run("tool.reteaming.remove_reteaming", { reteamingId: exampleId("r") })).toEqual({
      removed: false,
      reason: "example",
    });
    expect((ws().reteamings ?? []).map((r) => r.id)).toEqual([exampleId("r")]);
  });

  it("names the change on remove_reteaming's confirm card", async () => {
    const action = registry.get("tool.reteaming.remove_reteaming")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({ reteamings: [change(), change({ id: exampleId("r") })] });
    expect(await detail({ reteamingId: "reteam_1" })).toBe("Change: “Payments splits”");
    // remove_reteaming would refuse: the card falls back to its own reading.
    expect(await detail({ reteamingId: exampleId("r") })).toBeNull();
    expect(await detail({ reteamingId: "reteam_9" })).toBeNull();
  });
});

describe("tool.reteaming over MCP", () => {
  it("reads the user's rows and writes them back", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === RETEAMING_KIND ? [change()] : kind === ORG_TEAM_KIND ? [] : []
    );
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_user, kind, id) =>
      kind === RETEAMING_KIND && id === "reteam_1" ? change() : null
    );
    const listed = await runMcp<{ total: number }>("tool.reteaming.list_state");
    expect(listed.total).toBe(1);
    expect(
      await runMcp("tool.reteaming.check_item", {
        reteamingId: "reteam_1",
        itemId: "c1",
        done: true,
      })
    ).toEqual({ updated: true, done: true });
    const [user, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect(user).toBe("test-user");
    expect(kind).toBe(RETEAMING_KIND);
    expect((row as Reteaming).checklist[0].done).toBe(true);
    expect(await runMcp("tool.reteaming.remove_reteaming", { reteamingId: "reteam_1" })).toEqual({
      removed: true,
    });
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith(
      "test-user",
      RETEAMING_KIND,
      "reteam_1"
    );
    // Nothing touched the browser's store.
    expect(ws().reteamings).toEqual([]);
  });
});
