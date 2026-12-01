/**
 * tool.management_kit.* action coverage.
 *
 *   1. registration: list_state reads; create_board, add_areas and
 *      set_level write without a confirmation, each with an MCP handler,
 *      and none is kept from visitors (it's the visitor's own data)
 *   2. list_state: boards newest change first, each area's level, check
 *      day, overdue mark, last round and live sends; examples marked and
 *      left out of the totals; personal sorts as counts only, from rows full
 *      of planted names that never come back
 *   3. create_board / add_areas / set_level: the writes as the page does
 *      them, and every refusal named as {flag: false, reason}
 *   4. the MCP path reads and writes the user's rows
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
  DELEGATION_BOARD_KIND,
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_SORT_KIND,
  WORKING_AGREEMENT_ID,
  type DelegationArea,
  type DelegationBoard,
  type MotivatorSort,
  type ValuesSort,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { WA_KIND } from "@/lib/working-agreement/model";

import "@/lib/actions/tools/management-kit";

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

const area = (id: string, text: string, over: Partial<DelegationArea> = {}): DelegationArea => ({
  id,
  text,
  ...over,
});
const board = (id: string, areas: DelegationArea[], over: Partial<DelegationBoard> = {}) =>
  ({
    id,
    title: "Checkout",
    leader: "Manager",
    team: "Checkout squad",
    areas,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }) as DelegationBoard;
const agreement = (ids: string[]) =>
  ({
    id: WORKING_AGREEMENT_ID,
    rules: ids.map((id) => ({
      id,
      category: "other",
      text: `Rule ${id}`,
      agreedBy: [],
      consent: [],
    })),
  }) as unknown as WorkingAgreement;
const stored = (id: string) => (ws().delegationBoards ?? []).find((b) => b.id === id);

/** Personal sorts full of names that must never come back. */
const PLANTED = ["Zanzibar Quill", "member_zq", "Ophelia Brandt", "member_ob"];
const sorts = () => ({
  motivatorSorts: [
    {
      id: "mot_1",
      kind: "personal",
      person: PLANTED[0],
      teamMemberId: PLANTED[1],
      date: "2026-11-20",
      order: [
        "status",
        "goal",
        "order",
        "relatedness",
        "freedom",
        "power",
        "mastery",
        "acceptance",
        "honour",
        "curiosity",
      ],
      createdAt: AT,
      updatedAt: AT,
    } as MotivatorSort,
  ],
  valuesSorts: [
    {
      id: "vals_1",
      person: PLANTED[2],
      teamMemberId: PLANTED[3],
      date: "2026-11-20",
      piles: { openness: "most" },
      top: ["openness"],
      createdAt: AT,
      updatedAt: AT,
    } as ValuesSort,
  ],
});

beforeEach(() => {
  useWorkspaceStore.setState({
    delegationBoards: [],
    motivatorSorts: [],
    valuesSorts: [],
    teamValueSets: [],
    workingAgreements: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.management_kit: registration", () => {
  it("reads with list_state and writes with create_board, add_areas and set_level", () => {
    expect(registry.get("tool.management_kit.list_state")?.category).toBe("read");
    expect(registry.get("tool.management_kit.list_state")?.mcpHandler).toBeTypeOf("function");
    for (const name of ["create_board", "add_areas", "set_level"]) {
      const action = registry.get(`tool.management_kit.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      // Nothing here reaches other people: the visitor flag keeps its default.
      expect(action?.visitor, name).toBeUndefined();
    }
  });

  it("never names a practice in a verb's words, and says personal sorts are counts only", () => {
    const list = registry.get("tool.management_kit.list_state")!.description;
    expect(list).toContain("counts only");
    for (const name of ["list_state", "create_board", "add_areas", "set_level"]) {
      expect(registry.get(`tool.management_kit.${name}`)!.description).not.toMatch(
        /Management 3\.0|Delegation Poker/
      );
    }
  });
});

describe("tool.management_kit.list_state", () => {
  it("lists boards newest first, examples marked and left out of the totals", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_old", [area("a1", "Tools", { level: 6, agreedAt: AT })]),
        board(exampleId("dlg"), [area(exampleId("a"), "Hours", { level: 7 })], {
          updatedAt: "2026-11-30T09:00:00.000Z",
        }),
        board("dlg_new", [area("b1", "Release"), area("b2", "Hiring")], { updatedAt: LATER }),
        { id: 5 } as unknown as DelegationBoard,
      ],
    });
    const out = await run<{
      totals: { boards: number; areas: number; agreed: number };
      boards: { id: string; example: boolean; total: number; agreed: number }[];
    }>("tool.management_kit.list_state");
    expect(out.boards.map((b) => b.id)).toEqual([exampleId("dlg"), "dlg_new", "dlg_old"]);
    expect(out.boards[0].example).toBe(true);
    expect(out.totals).toMatchObject({ boards: 2, areas: 3, agreed: 1 });
  });

  it("gives each area its level, check day, overdue mark, last round and live sends", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_1", [
          area("a1", "Tools", {
            level: 5,
            agreedAt: AT,
            reviewBy: "2020-01-01",
            lastRound: { at: AT, source: "room", responses: 5, counts: [0, 0, 1, 3, 1, 0, 0] },
            sentTo: [{ route: "agreement-rule", targetId: "rule_live", at: AT }],
          }),
          area("a2", "Hours", {
            sentTo: [{ route: "agreement-rule", targetId: "rule_gone", at: AT }],
          }),
        ]),
      ],
      workingAgreements: [agreement(["rule_live"])],
    });
    const out = await run<{
      boards: { areas: Record<string, unknown>[] }[];
    }>("tool.management_kit.list_state");
    const [a1, a2] = out.boards[0].areas;
    expect(a1).toMatchObject({
      level: 5,
      levelName: "5 Advise: team decides after advice",
      reviewBy: "2020-01-01",
      overdue: true,
      lastRound: { responses: 5, spread: { low: 3, high: 5 }, talkAbout: true },
      sentTo: ["agreement-rule"],
    });
    // A rule deleted in the Working Agreement: not sent any more.
    expect(a2).toMatchObject({ level: null, overdue: false, lastRound: null, sentTo: [] });
  });

  it("counts personal sorts and never returns a name, a teammate's id or one person's order", async () => {
    useWorkspaceStore.setState({
      ...sorts(),
      delegationBoards: [board("dlg_1", [area("a1", "Tools")])],
    });
    const out = await run<{
      motivators: { personalSorts: number };
      values: { personalSorts: number; teamValueSets: number };
    }>("tool.management_kit.list_state");
    expect(out.motivators).toEqual({ personalSorts: 1 });
    expect(out.values).toEqual({ personalSorts: 1, teamValueSets: 0 });
    const json = JSON.stringify(out);
    for (const p of PLANTED) expect(json).not.toContain(p);
    expect(json).not.toContain("teamMemberId");
    expect(json).not.toContain("status");
  });
});

describe("tool.management_kit.create_board", () => {
  it("starts a board with its areas, Manager and Team when unnamed, repeats skipped", async () => {
    const out = await run<{ created: true; boardId: string; areas: number }>(
      "tool.management_kit.create_board",
      { title: "Checkout", areas: ["The release date", "the release date ", "Who joins the team"] }
    );
    expect(out).toMatchObject({ created: true, areas: 2 });
    expect(out.boardId).toMatch(/^dlg_/);
    const b = stored(out.boardId)!;
    expect(b).toMatchObject({ title: "Checkout", leader: "Manager", team: "Team" });
    expect(b.areas.map((a) => a.text)).toEqual(["The release date", "Who joins the team"]);
    expect(b.createdAt).toBe(b.updatedAt);
  });

  it("writes the user's row over MCP", async () => {
    const out = await runMcp<{ created: boolean }>("tool.management_kit.create_board", {
      title: "Payments",
      leader: "Product Owner",
    });
    expect(out.created).toBe(true);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      DELEGATION_BOARD_KIND,
      expect.objectContaining({ title: "Payments", leader: "Product Owner", team: "Team" })
    );
  });
});

describe("tool.management_kit.add_areas", () => {
  it("adds new areas within the board's 40, stamping the board", async () => {
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_1", [area("a1", "Tools")])] });
    const out = await run("tool.management_kit.add_areas", {
      boardId: "dlg_1",
      areas: [{ text: "tools" }, { text: "Hours", situation: "Summer rota" }],
    });
    expect(out).toEqual({ added: true, count: 1, skipped: 1 });
    const b = stored("dlg_1")!;
    expect(b.areas[1]).toMatchObject({ text: "Hours", situation: "Summer rota" });
    expect(b.updatedAt).not.toBe(AT);
  });

  it("names every refusal", async () => {
    const full = Array.from({ length: MANAGEMENT_KIT_MAX.areas }, (_, i) => area(`x${i}`, `A${i}`));
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_1", [area("a1", "Tools")]),
        board("dlg_full", full),
        board(exampleId("dlg"), []),
      ],
    });
    const add = (boardId: string, text = "New") =>
      run("tool.management_kit.add_areas", { boardId, areas: [{ text }] });
    expect(await add("missing")).toEqual({ added: false, reason: "not_found" });
    expect(await add(exampleId("dlg"))).toEqual({ added: false, reason: "example" });
    expect(await add("dlg_full")).toEqual({ added: false, reason: "full" });
    expect(await add("dlg_1", "TOOLS")).toEqual({ added: false, reason: "nothing_new" });
    expect(stored(exampleId("dlg"))!.areas).toEqual([]);
  });
});

describe("tool.management_kit.set_level", () => {
  it("agrees a level with its check day, keeping the level before in the history", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_1", [area("a1", "Tools", { level: 3, agreedAt: AT })])],
    });
    const out = await run("tool.management_kit.set_level", {
      boardId: "dlg_1",
      areaId: "a1",
      level: 6,
      reviewBy: "2027-02-01",
    });
    expect(out).toEqual({
      set: true,
      level: 6,
      levelName: "6 Inquire: team decides, then reports",
      reviewBy: "2027-02-01",
    });
    expect(stored("dlg_1")!.areas[0]).toMatchObject({
      level: 6,
      reviewBy: "2027-02-01",
      history: [{ at: AT, level: 3 }],
    });
  });

  it("clears a level, and names every refusal", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_1", [area("a1", "Tools", { level: 3, agreedAt: AT })]),
        board(exampleId("dlg"), [area("e1", "Hours")]),
      ],
    });
    const set = (params: Record<string, unknown>) =>
      run("tool.management_kit.set_level", { boardId: "dlg_1", areaId: "a1", ...params });
    expect(await set({ level: null })).toMatchObject({ set: true, level: null, levelName: null });
    expect(stored("dlg_1")!.areas[0].level).toBeUndefined();
    expect(await set({ boardId: "missing", level: 2 })).toEqual({
      set: false,
      reason: "not_found",
    });
    expect(await set({ areaId: "missing", level: 2 })).toEqual({ set: false, reason: "not_found" });
    expect(await set({ boardId: exampleId("dlg"), areaId: "e1", level: 2 })).toEqual({
      set: false,
      reason: "example",
    });
    expect(await set({ level: 2, reviewBy: "2027-02-30" })).toEqual({
      set: false,
      reason: "bad_date",
    });
    // The schema refuses a level off the scale.
    expect(
      registry.get("tool.management_kit.set_level")!.paramsSchema.safeParse({
        boardId: "dlg_1",
        areaId: "a1",
        level: 8,
      }).success
    ).toBe(false);
  });

  it("reads and writes the user's rows over MCP, with the agreement's rules", async () => {
    const row = board("dlg_1", [
      area("a1", "Tools", { sentTo: [{ route: "agreement-rule", targetId: "rule_1", at: AT }] }),
    ]);
    vi.mocked(serverStore.serverGetEntity).mockImplementation(async (_u, kind, id) => {
      if (kind === DELEGATION_BOARD_KIND && id === "dlg_1") return row as never;
      if (kind === WA_KIND) return agreement(["rule_1"]) as never;
      return null;
    });
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === DELEGATION_BOARD_KIND
        ? ([row] as never)
        : kind === MOTIVATOR_SORT_KIND
          ? (sorts().motivatorSorts as never)
          : ([] as never)
    );
    const list = await runMcp<{
      boards: { areas: { sentTo: string[] }[] }[];
      motivators: { personalSorts: number };
    }>("tool.management_kit.list_state");
    expect(list.boards[0].areas[0].sentTo).toEqual(["agreement-rule"]);
    expect(list.motivators.personalSorts).toBe(1);
    for (const p of PLANTED) expect(JSON.stringify(list)).not.toContain(p);
    const out = await runMcp("tool.management_kit.set_level", {
      boardId: "dlg_1",
      areaId: "a1",
      level: 4,
    });
    expect(out).toMatchObject({ set: true, level: 4 });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      DELEGATION_BOARD_KIND,
      expect.objectContaining({ id: "dlg_1" })
    );
  });
});
