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
 *      them, and every refusal named as {flag: false, reason}; add_areas'
 *      confirm card names the board and quotes the areas; set_level's names
 *      the area and the level's label, and what a null clears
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
  TEAM_VALUE_SET_KIND,
  WORKING_AGREEMENT_ID,
  type DelegationArea,
  type DelegationBoard,
  type MotivatorSort,
  type TeamValueSet,
  type ValuesSort,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { readMotivatorSorts, readValuesSorts } from "@/lib/management-kit/model";
import {
  mergeMotivatorSorts,
  newValueSet,
  shortlistFromSorts,
  teamSortFromSorts,
} from "@/lib/management-kit/sorts";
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
      values: { personalSorts: number; sets: unknown[] };
    }>("tool.management_kit.list_state");
    // Under 3 sorts: counts only, no merged view.
    expect(out.motivators).toEqual({ personalSorts: 1, merged: null, teamViews: [] });
    expect(out.values).toEqual({ personalSorts: 1, topFiveCounts: null, sets: [] });
    const json = JSON.stringify(out);
    for (const p of PLANTED) expect(json).not.toContain(p);
    expect(json).not.toContain("teamMemberId");
    expect(json).not.toContain("status");
  });
});

describe("tool.management_kit.list_state: motivators and values", () => {
  const MORE = ["Quentin Varga", "member_qv", "Rosalind Iyer", "member_ri"];
  const motivatorRow = (id: string, person: string, memberId: string, first: string) =>
    ({
      id,
      kind: "personal",
      person,
      teamMemberId: memberId,
      date: "2026-11-20",
      order: [first],
      createdAt: AT,
      updatedAt: AT,
    }) as unknown as MotivatorSort;
  const valuesRow = (id: string, person: string, memberId: string, top: string[]) =>
    ({
      id,
      person,
      teamMemberId: memberId,
      date: "2026-11-20",
      piles: Object.fromEntries(top.map((v) => [v, "most"])),
      top,
      createdAt: AT,
      updatedAt: AT,
    }) as ValuesSort;

  it("merges personal sorts only from 3, never with a name or one person's order", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        motivatorRow("mot_1", PLANTED[0], PLANTED[1], "mastery"),
        motivatorRow("mot_2", MORE[0], MORE[1], "mastery"),
        motivatorRow("mot_3", MORE[2], MORE[3], "curiosity"),
        motivatorRow(exampleId("mot"), "Example Person", "member_ex", "status"),
      ],
      valuesSorts: [
        valuesRow("vals_1", PLANTED[2], PLANTED[3], ["openness", "focus"]),
        valuesRow("vals_2", MORE[0], MORE[1], ["openness"]),
        valuesRow("vals_3", MORE[2], MORE[3], ["openness", "fun"]),
      ],
    });
    const out = await run<{
      motivators: {
        personalSorts: number;
        merged: { sorts: number; order: { id: string; averagePlace: number }[] };
      };
      values: { personalSorts: number; topFiveCounts: { sorts: number; counts: object } };
    }>("tool.management_kit.list_state");
    expect(out.motivators.personalSorts).toBe(3);
    expect(out.motivators.merged.sorts).toBe(3);
    // Each sort is read whole (the cards it lacks follow in the deck's order):
    // curiosity is 2nd, 2nd and 1st, so on average 1.7.
    expect(out.motivators.merged.order[0]).toMatchObject({ id: "curiosity", averagePlace: 1.7 });
    expect(out.values.topFiveCounts).toEqual({
      sorts: 3,
      counts: { openness: 3, focus: 1, fun: 1 },
    });
    const json = JSON.stringify(out);
    for (const p of [...PLANTED, ...MORE, "Example Person", "member_ex"]) {
      expect(json).not.toContain(p);
    }
    expect(json).not.toContain("teamMemberId");
  });

  it("lists team views and value sets with their lines, a line sent only while its rule is there", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        {
          id: "mot_team",
          kind: "team",
          date: "2026-11-21",
          order: ["goal"],
          points: [1, 0, 0, 0, 0, 0, 0, 0, 30, 0],
          ballots: 4,
          source: "room",
          change: "New office",
          changeCounts: { goal: [1, 2, 1] },
          changeBallots: 4,
          createdAt: AT,
          updatedAt: AT,
        } as unknown as MotivatorSort,
      ],
      teamValueSets: [
        {
          id: "tvs_1",
          title: "What we work by",
          date: "2026-11-21",
          shortlist: ["openness", "focus", "own-1"],
          points: { openness: 4, focus: 6, "own-1": 2 },
          ballots: 2,
          source: "room",
          agreed: ["focus", "own-1"],
          custom: [{ id: "own-1", name: "Patience" }],
          lines: [
            {
              id: "l1",
              valueId: "focus",
              text: "We finish first.",
              sentTo: [{ route: "agreement-rule", targetId: "rule_1", at: AT }],
            },
            {
              id: "l2",
              valueId: "own-1",
              text: "We wait.",
              sentTo: [{ route: "agreement-rule", targetId: "rule_gone", at: AT }],
            },
          ],
          createdAt: AT,
          updatedAt: AT,
        } as TeamValueSet,
      ],
      workingAgreements: [agreement(["rule_1"])],
    });
    const out = await run<{
      motivators: { teamViews: Record<string, unknown>[] };
      values: { sets: Record<string, unknown>[] };
    }>("tool.management_kit.list_state");
    expect(out.motivators.teamViews).toEqual([
      expect.objectContaining({
        id: "mot_team",
        example: false,
        source: "room",
        ballots: 4,
        change: "New office",
        changeCounts: { goal: { less: 1, same: 2, more: 1 } },
      }),
    ]);
    const view = out.motivators.teamViews[0] as { order: { id: string; title: string }[] };
    expect(view.order[0]).toMatchObject({ id: "goal", title: "Goal" });
    const [set] = out.values.sets as {
      shortlist: { id: string; name: string; points: number | null }[];
      agreed: { id: string; name: string }[];
      lines: { id: string; value: string; sent: boolean }[];
    }[];
    expect(set.shortlist.map((x) => x.id)).toEqual(["focus", "openness", "own-1"]);
    expect(set.shortlist[2]).toMatchObject({ name: "Patience", points: 2 });
    expect(set.agreed).toEqual([
      { id: "focus", name: "Focus" },
      { id: "own-1", name: "Patience" },
    ]);
    expect(set.lines.map((l) => [l.id, l.value, l.sent])).toEqual([
      ["l1", "Focus", true],
      ["l2", "Patience", false],
    ]);
  });

  it("leaves out the merged view and the counts beside a view saved a sort or two away", async () => {
    const DANA = ["Dana Kowalski", "member_dk", "Eli Moreau", "member_em", "Fen Ito", "member_fi"];
    const motThree = [
      motivatorRow("mot_1", PLANTED[0], PLANTED[1], "mastery"),
      motivatorRow("mot_2", MORE[0], MORE[1], "goal"),
      motivatorRow("mot_3", MORE[2], MORE[3], "curiosity"),
    ];
    const valsThree = [
      valuesRow("vals_1", PLANTED[2], PLANTED[3], ["openness", "focus"]),
      valuesRow("vals_2", MORE[0], MORE[1], ["openness"]),
      valuesRow("vals_3", MORE[2], MORE[3], ["openness", "fun"]),
    ];
    // What Merge saved sorts and Make the shortlist stored from those three.
    const view = teamSortFromSorts(
      mergeMotivatorSorts(readMotivatorSorts(motThree))!,
      "mot_view",
      AT,
      "2026-11-21"
    );
    const fromSorts = shortlistFromSorts(readValuesSorts(valsThree))!;
    const set = newValueSet(
      { title: "Ours", note: "", shortlist: fromSorts.shortlist, custom: [] },
      "tvs_sorts",
      AT,
      "2026-11-21",
      fromSorts
    );
    const read = async (mot: MotivatorSort[], vals: ValuesSort[]) => {
      useWorkspaceStore.setState({
        motivatorSorts: [...mot, view],
        valuesSorts: vals,
        teamValueSets: [set],
      });
      return run<{
        motivators: {
          personalSorts: number;
          merged: { sorts: number } | null;
          teamViews: unknown[];
        };
        values: { personalSorts: number; topFiveCounts: { sorts: number } | null; sets: unknown[] };
      }>("tool.management_kit.list_state");
    };

    // The same three sorts: the merge is the saved view, nothing more to read.
    let out = await read(motThree, valsThree);
    expect(out.motivators.merged?.sorts).toBe(3);
    expect(out.values.topFiveCounts?.sorts).toBe(3);

    // A 4th person's sort: the merge from 4 less the view from 3 would be theirs.
    const fourth = {
      mot: motivatorRow("mot_4", DANA[0], DANA[1], "status"),
      vals: valuesRow("vals_4", DANA[0], DANA[1], ["fun", "trust"]),
    };
    out = await read([...motThree, fourth.mot], [...valsThree, fourth.vals]);
    expect(out.motivators).toMatchObject({ personalSorts: 4, merged: null });
    expect(out.motivators.teamViews).toHaveLength(1);
    expect(out.values).toMatchObject({ personalSorts: 4, topFiveCounts: null });
    expect(out.values.sets).toHaveLength(1);

    // Three sorts on from the view: the merge shows again.
    const more = [
      motivatorRow("mot_5", DANA[2], DANA[3], "power"),
      motivatorRow("mot_6", DANA[4], DANA[5], "order"),
    ];
    const moreVals = [
      valuesRow("vals_5", DANA[2], DANA[3], ["calm"]),
      valuesRow("vals_6", DANA[4], DANA[5], ["focus"]),
    ];
    out = await read([...motThree, fourth.mot, ...more], [...valsThree, fourth.vals, ...moreVals]);
    expect(out.motivators.merged?.sorts).toBe(6);
    expect(out.values.topFiveCounts?.sorts).toBe(6);

    // As many sorts as the view, but someone redid theirs: the change would be theirs.
    const redone = {
      mot: { ...motivatorRow("mot_1b", PLANTED[0], PLANTED[1], "goal"), date: "2026-11-22" },
      vals: {
        ...valuesRow("vals_1b", PLANTED[2], PLANTED[3], ["openness", "trust"]),
        date: "2026-11-22",
      },
    };
    out = await read([...motThree, redone.mot], [...valsThree, redone.vals]);
    expect(out.motivators).toMatchObject({ personalSorts: 4, merged: null });
    expect(out.values).toMatchObject({ personalSorts: 4, topFiveCounts: null });

    const json = JSON.stringify(out);
    for (const p of [...PLANTED, ...MORE, ...DANA]) expect(json).not.toContain(p);
  });

  it("reads the user's sets over MCP", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === TEAM_VALUE_SET_KIND
        ? ([
            {
              id: "tvs_1",
              title: "Ours",
              date: "2026-11-21",
              shortlist: ["openness", "fun"],
              agreed: [],
              createdAt: AT,
              updatedAt: AT,
            },
          ] as never)
        : ([] as never)
    );
    const out = await runMcp<{ values: { sets: { id: string }[] } }>(
      "tool.management_kit.list_state"
    );
    expect(out.values.sets.map((s) => s.id)).toEqual(["tvs_1"]);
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

  it("names the board and quotes the areas it adds on the confirm card, null when it would refuse", async () => {
    const action = registry.get("tool.management_kit.add_areas")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const full = Array.from({ length: MANAGEMENT_KIT_MAX.areas }, (_, i) => area(`x${i}`, `A${i}`));
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_1", [area("a1", "Tools")]),
        board("dlg_2", [], { title: "Payments" }),
        board("dlg_full", full),
        board(exampleId("dlg"), []),
      ],
    });
    // The areas by their words, a repeated one counted, never shown.
    expect(
      await detail({
        boardId: "dlg_1",
        areas: [
          { text: "tools" },
          { text: "Hours", situation: "Summer rota" },
          { text: "Who we hire" },
          { text: "Budget" },
        ],
      })
    ).toBe("Board: “Checkout” · Areas: “Hours”, “Who we hire” and 1 more · 1 area skipped");
    expect(await detail({ boardId: "dlg_2", areas: [{ text: "Tools" }] })).toBe(
      "Board: “Payments” · Areas: “Tools”"
    );
    // add_areas would refuse: the card falls back to its own reading.
    expect(await detail({ boardId: "missing", areas: [{ text: "New" }] })).toBeNull();
    expect(await detail({ boardId: exampleId("dlg"), areas: [{ text: "New" }] })).toBeNull();
    expect(await detail({ boardId: "dlg_full", areas: [{ text: "New" }] })).toBeNull();
    expect(await detail({ boardId: "dlg_1", areas: [{ text: "TOOLS" }] })).toBeNull();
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

  it("names the area and the level's label on the confirm card, and says what a null clears", async () => {
    const action = registry.get("tool.management_kit.set_level")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_1", [
          area("a1", "Which tools we use", { level: 3, agreedAt: AT, reviewBy: "2027-01-10" }),
          area("a2", "Hiring"),
        ]),
        board(exampleId("dlg"), [area("e1", "Hours")]),
      ],
    });
    const at = { boardId: "dlg_1", areaId: "a1" };
    // The level by its label, where the card said "Level: 6".
    const card = await detail({ ...at, level: 6, reviewBy: "2027-02-01" });
    expect(card).toBe(
      "Area: “Which tools we use” · Level: 6 Inquire: team decides, then reports · Check again by: 1 Feb 2027"
    );
    expect(card).not.toContain("a1");
    expect(await detail({ ...at, level: 4 })).toBe(
      "Area: “Which tools we use” · Level: 4 Agree: one decision, made jointly"
    );
    expect(await detail({ ...at, level: 4, reviewBy: null })).toBe(
      "Area: “Which tools we use” · Level: 4 Agree: one decision, made jointly · Clears the check-again day"
    );
    // A null level clears it, its check-again day with it: the card said nothing.
    expect(await detail({ ...at, level: null })).toBe(
      "Area: “Which tools we use” · Clears the level"
    );
    // set_level would refuse: the card falls back to its own reading.
    expect(await detail({ ...at, boardId: "missing", level: 2 })).toBeNull();
    expect(await detail({ ...at, areaId: "missing", level: 2 })).toBeNull();
    expect(await detail({ boardId: exampleId("dlg"), areaId: "e1", level: 2 })).toBeNull();
    expect(await detail({ ...at, level: 2, reviewBy: "2027-02-30" })).toBeNull();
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
