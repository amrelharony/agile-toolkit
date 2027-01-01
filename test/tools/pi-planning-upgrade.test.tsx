import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DependencyEdge, DependencyMap } from "@/lib/stores/workspace-types";

/**
 * PI Planning on the one dependency model: dependency items link to
 * Dependency Map edges and show their live status; items move between
 * cells from a keyboard menu; objectives carry business value; teams,
 * items and iterations come off with a confirm and Undo (no
 * window.confirm); load is plain planned-vs-capacity, with no Monte Carlo
 * and no history counter; old boards keep loading.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exportedPi = vi.hoisted(() => ({ items: [] as PiItem[] }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ jsonData }: { jsonData: PiState }) => {
    exportedPi.items = jsonData.items;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PiPlanningClient } from "@/app/(tools)/pi-planning/pi-planning-client";
import {
  DEFAULT_PI_STATE,
  PI_STORAGE_KEY,
  normalizePiState,
  type PiItem,
  type PiState,
} from "@/app/(tools)/pi-planning/store";
import { cellLoad, overloads, teamLoad } from "@/app/(tools)/pi-planning/load";
import { loadChartText } from "@/app/(tools)/pi-planning/load-chart";
import { generatePiPlanningPrompts } from "@/lib/ai-prompts/pi-planning";
import { piVerdict } from "@/app/(tools)/pi-planning/verdict";
import { toMarkdown } from "@/app/(tools)/pi-planning/markdown";
import { buildExample, withoutExample } from "@/app/(tools)/pi-planning/example";
import {
  EMPTY_ITEM,
  EMPTY_OBJECTIVE,
  EMPTY_TEAM,
  validateItem,
  validateObjective,
  validateTeam,
} from "@/app/(tools)/pi-planning/forms";
import { boardHeir, syncDependencyEdge } from "@/app/(tools)/pi-planning/dependency-link";
import { DEPENDENCY_MAP_ID, linkDependency } from "@/app/(tools)/dependency-map/link";

const TODAY = "2026-10-23";
const ws = () => useWorkspaceStore.getState();
const map = (): DependencyMap =>
  (ws().dependencyMaps ?? []).find((d) => d.id === DEPENDENCY_MAP_ID) ?? {
    id: DEPENDENCY_MAP_ID,
    nodes: [],
    edges: [],
  };
const stored = (): PiState => normalizePiState(JSON.parse(localStorage.getItem(PI_STORAGE_KEY)!));
const seedBoard = (s: unknown) => localStorage.setItem(PI_STORAGE_KEY, JSON.stringify(s));

const board = (over: Partial<PiState> = {}): PiState => ({
  teams: [
    { id: "t1", name: "Checkout", velocity: 10 },
    { id: "t2", name: "Payments", velocity: 8 },
  ],
  items: [],
  iterations: 3,
  objectives: [],
  ...over,
});
const item = (id: string, extra: Partial<PiItem> = {}): PiItem => ({
  id,
  title: id,
  teamId: "t1",
  iteration: 0,
  kind: "feature",
  points: 3,
  ...extra,
});

const renderBoard = () =>
  render(
    <TooltipProvider>
      <PiPlanningClient />
    </TooltipProvider>
  );
const lastToast = () => toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
// Undo writes the persisted board (React state), so flush it like a click.
const undoLast = () => act(() => lastToast()[1].action.onClick());
const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
  toastSpy.mockReset();
  localStorage.clear();
  useWorkspaceStore.setState({ dependencyMaps: [], teamMembers: [], sosEntries: [] });
});

/* ── Stored boards ────────────────────────────────────────────────────── */

describe("old boards", () => {
  it("load as they were, with a 0 velocity read as not set", () => {
    const legacy = {
      teams: [{ id: "t", name: "A", velocity: 0, extra: "kept" }],
      items: [
        { id: "i1", title: "x", teamId: "t", iteration: 1, points: 3, kind: "feature" },
        { id: "i2", title: "dep", teamId: "t", iteration: 0, points: 3, kind: "dependency" },
        { id: "i3", title: "odd", teamId: "t", iteration: 0, points: Number.NaN, kind: "weird" },
        { title: "no id" },
      ],
      iterations: 4,
    };
    const s = normalizePiState(legacy);
    expect(s.teams).toEqual([{ id: "t", name: "A", extra: "kept" }]);
    expect(s.items.map((i) => [i.id, i.kind, i.points])).toEqual([
      ["i1", "feature", 3],
      ["i2", "dependency", 3],
      ["i3", "feature", undefined],
    ]);
    expect(s.iterations).toBe(4);
    expect(s.objectives).toEqual([]);
  });

  it("survive garbage", () => {
    expect(normalizePiState(null)).toEqual(DEFAULT_PI_STATE);
    expect(normalizePiState({ iterations: 99 }).iterations).toBe(10);
    expect(normalizePiState({ iterations: 0 }).iterations).toBe(1);
    expect(normalizePiState({ iterations: "3" }).iterations).toBe(5);
  });
});

/* ── Load ─────────────────────────────────────────────────────────────── */

describe("load vs capacity", () => {
  const s = board({
    items: [
      item("a", { points: 6 }),
      item("b", { points: 5 }), // 11 > 10: over
      item("c", { points: undefined }), // not sized
      item("d", { kind: "risk", points: 40 }), // risks don't count
      item("e", { iteration: 1, points: 10 }), // exactly at capacity: not over
      item("f", { iteration: 7, points: 99 }), // past the last iteration
    ],
  });

  it("sums sized features per cell and flags only cells over 100%", () => {
    expect(cellLoad(s, s.teams[0], 0)).toEqual({
      planned: 11,
      unsized: 1,
      capacity: 10,
      over: true,
      ip: false,
    });
    expect(cellLoad(s, s.teams[0], 1).over).toBe(false);
    expect(overloads(s)).toEqual([{ teamId: "t1", iteration: 0, planned: 11, capacity: 10 }]);
  });

  it("compares a team's PI total with velocity × iterations", () => {
    expect(teamLoad(s, s.teams[0])).toMatchObject({ planned: 21, capacity: 30, pct: 70 });
    expect(teamLoad(s, s.teams[1])).toMatchObject({ planned: 0, capacity: 24, pct: 0 });
  });

  it("never calls a team without a velocity overloaded", () => {
    const none = board({
      teams: [{ id: "t1", name: "Checkout" }],
      items: [item("a", { points: 1000 })],
    });
    expect(cellLoad(none, none.teams[0], 0)).toMatchObject({ capacity: null, over: false });
    expect(teamLoad(none, none.teams[0]).pct).toBeNull();
    expect(overloads(none)).toEqual([]);
  });
});

describe("decimal points (153)", () => {
  const tenths = (velocity: number, points: number[], over: Partial<PiState> = {}) =>
    board({
      teams: [{ id: "t1", name: "Orders", velocity }],
      items: points.map((n, i) => item(`f${i}`, { points: n })),
      ...over,
    });

  it("reads 1.1 and 2.2 points as exactly a velocity of 3.3, not over it", () => {
    const s = tenths(3.3, [1.1, 2.2]);
    expect(cellLoad(s, s.teams[0], 0)).toMatchObject({ planned: 3.3, capacity: 3.3, over: false });
    expect(overloads(s)).toEqual([]);
    const low = tenths(0.8, [0.1, 0.7]);
    expect(cellLoad(low, low.teams[0], 0).planned).toBe(0.8);
    // Velocity × iterations has the same noise: 1.1 × 3.
    const pi = tenths(1.1, [1]);
    expect(teamLoad(pi, pi.teams[0]).capacity).toBe(3.3);
    // A size typed with more decimals is still compared as typed.
    const fine = tenths(3.326, [3.326]);
    expect(cellLoad(fine, fine.teams[0], 0).over).toBe(false);
  });

  it("shows the sums as typed on the board, its tiles, the chart's table and the export", () => {
    const s = tenths(3.3, [1.1, 2.2, 0.1]);
    s.teams.push({ id: "t2", name: "Ledger", velocity: 1.1 });
    s.items.push(
      item("l", { teamId: "t2", points: 0.2 }),
      item("m", { teamId: "t2", points: 0.1 })
    );
    seedBoard(s);
    renderBoard();
    expect(screen.getByText("Over capacity by 0.1 pts")).toBeInTheDocument();
    expect(document.body.textContent).toContain("3.4 / 3.3 pts");
    expect(document.body.textContent).toContain("0.3 of 3.3 pts planned");
    expect(document.body.textContent).toContain("of 13.2 capacity");
    expect(`${document.body.textContent}${toMarkdown(s, map(), TODAY)}`).not.toMatch(
      /\d\.\d{4,}|e-\d/
    );
  });
});

describe("verdict", () => {
  it("states planned against capacity, overloads and open dependencies", () => {
    expect(piVerdict(board({ teams: [] }), { nodes: [], edges: [] }, TODAY)).toBe(
      "No teams on the board yet."
    );
    const s = board({
      items: [item("a", { points: 11 }), item("d", { kind: "dependency", dependsOn: "Payments" })],
    });
    expect(piVerdict(s, { nodes: [], edges: [] }, TODAY)).toBe(
      "2 teams plan 11 feature points against a capacity of 54 (20%); over capacity: Checkout in iteration 1; 1 open dependency."
    );
    const noVelocity = board({
      teams: [
        { id: "t1", name: "Checkout" },
        { id: "t2", name: "B", velocity: 5 },
      ],
    });
    expect(piVerdict(noVelocity, { nodes: [], edges: [] }, TODAY)).toBe(
      "2 teams plan 0 feature points (1 team without a velocity yet); no team is over capacity."
    );
    const alone = board({ teams: [{ id: "t1", name: "Checkout", velocity: 10 }] });
    expect(piVerdict(alone, { nodes: [], edges: [] }, TODAY)).toBe(
      "1 team plans 0 feature points against a capacity of 30 (0%); no team is over capacity."
    );
  });

  it("names no most loaded team while every team's load is the same", () => {
    expect(loadChartText(board()).summary).toBe(
      "2 teams have each planned 0% of their PI capacity."
    );
    expect(loadChartText(board({ items: [item("a", { points: 6 })] })).summary).toBe(
      "Checkout is the most loaded at 20% of its PI capacity; Payments has the most room at 0%."
    );
  });

  it("tells an AI prompt a velocity isn't set instead of giving it 0", () => {
    const [balance] = generatePiPlanningPrompts({
      teams: [{ id: "t1", name: "Checkout" }],
      items: [],
      iterations: 3,
      overloads: [],
    });
    expect(balance.prompt).toContain("| Checkout | Not set |");
  });

  it("says how many features aren't sized, since the points leave them out", () => {
    const s = board({
      items: [
        item("a", { points: 5 }),
        item("b", { points: undefined }),
        item("c", { teamId: "t2", iteration: 2, points: undefined }),
        // Outside the board's iterations: not counted anywhere.
        item("d", { iteration: 5, points: undefined }),
      ],
    });
    expect(piVerdict(s, { nodes: [], edges: [] }, TODAY)).toBe(
      "2 teams plan 5 feature points against a capacity of 54 (9%), not counting 2 features that aren't sized yet; no team is over capacity."
    );
    const one = board({ items: [item("b", { points: undefined })] });
    expect(piVerdict(one, { nodes: [], edges: [] }, TODAY)).toBe(
      "2 teams plan 0 feature points against a capacity of 54 (0%), not counting 1 feature that isn't sized yet; no team is over capacity."
    );
  });

  it("reads dependency status from the map edge", () => {
    const s = board({ items: [item("d", { kind: "dependency", edgeId: "e1" })] });
    const graph = {
      nodes: [
        { id: "n1", label: "Checkout" },
        { id: "n2", label: "Payments" },
      ],
      edges: [
        { id: "e1", from: "n1", to: "n2", kind: "needs", status: "resolved" } as DependencyEdge,
      ],
    };
    expect(piVerdict(s, graph, TODAY)).toMatch(/; every dependency is resolved\.$/);
    graph.edges[0] = { ...graph.edges[0], status: "open", due: "2026-10-01" };
    expect(piVerdict(s, graph, TODAY)).toMatch(/; 1 open dependency \(1 overdue\)\.$/);
  });
});

/* ── Validation ───────────────────────────────────────────────────────── */

describe("validation", () => {
  it("needs a unique team name and treats a blank velocity as not set", () => {
    const teams = board().teams;
    expect(validateTeam(EMPTY_TEAM, teams)).toMatchObject({ errors: { name: "Name the team." } });
    expect(validateTeam({ ...EMPTY_TEAM, name: "checkout" }, teams)).toMatchObject({
      errors: { name: "“checkout” is already on the board." },
    });
    expect(validateTeam({ ...EMPTY_TEAM, name: "Mobile", velocity: "-2" }, teams)).toMatchObject({
      errors: { velocity: "Enter points per iteration (more than 0), or leave it blank." },
    });
    // A typed 0 is an error, not silently "not set".
    expect(validateTeam({ ...EMPTY_TEAM, name: "Mobile", velocity: "0" }, teams)).toMatchObject({
      errors: { velocity: "Enter points per iteration (more than 0), or leave it blank." },
    });
    expect(validateTeam({ ...EMPTY_TEAM, name: " Mobile " }, teams)).toEqual({
      ok: true,
      values: { name: "Mobile" },
    });
    expect(validateTeam({ ...EMPTY_TEAM, name: "Checkout", velocity: "12" }, teams, "t1")).toEqual({
      ok: true,
      values: { name: "Checkout", velocity: 12 },
    });
  });

  it("needs a title and a kind, and a dependency names another team", () => {
    expect(validateItem(EMPTY_ITEM, "Checkout")).toMatchObject({
      errors: { title: "Name the item.", kind: "Pick a kind." },
    });
    expect(
      validateItem({ ...EMPTY_ITEM, title: "x", kind: "dependency" }, "Checkout")
    ).toMatchObject({ errors: { dependsOn: "Name the team it waits on." } });
    expect(
      validateItem(
        { ...EMPTY_ITEM, title: "x", kind: "dependency", dependsOn: "checkout" },
        "Checkout"
      )
    ).toMatchObject({ errors: { dependsOn: "Pick another team: a team can't wait on itself." } });
    expect(
      validateItem({ ...EMPTY_ITEM, title: "x", kind: "feature", points: "abc" }, "C")
    ).toMatchObject({ ok: false });
    // Blank points are "not sized", never 0; a feature drops dependency fields.
    expect(
      validateItem(
        { ...EMPTY_ITEM, title: " x ", kind: "feature", dependsOn: "B", due: "2026-11-01" },
        "C"
      )
    ).toEqual({ ok: true, values: { title: "x", kind: "feature", due: "" } });
    expect(
      validateItem({ ...EMPTY_ITEM, title: "x", kind: "feature", points: "0" }, "C")
    ).toMatchObject({ values: { points: 0 } });
  });

  it("needs a team, a title and a commitment; business value may wait", () => {
    expect(validateObjective(EMPTY_OBJECTIVE)).toEqual({
      ok: false,
      errors: {
        teamId: "Choose the team.",
        title: "Write the objective.",
        commitment: "Say whether the team commits to it.",
      },
    });
    expect(
      validateObjective({
        teamId: "t1",
        title: "Refunds",
        businessValue: null,
        commitment: "uncommitted",
      })
    ).toEqual({ ok: true, values: { teamId: "t1", title: "Refunds", committed: false } });
  });
});

/* ── The map link ─────────────────────────────────────────────────────── */

describe("dependency items on the map", () => {
  const dep = (extra: Partial<PiItem> = {}) =>
    item("d1", { kind: "dependency", title: "Refund API", dependsOn: "Payments", ...extra });
  const sides = { teamName: "Checkout", dependsOn: "Payments", title: "Refund API" };

  it("draws this team needing that one, and keeps the same edge for the same sides", () => {
    const edgeId = syncDependencyEdge(null, dep(), { ...sides, due: "2026-11-02" })!;
    const edge = map().edges.find((e) => e.id === edgeId)!;
    expect(edge).toMatchObject({
      kind: "needs",
      status: "open",
      due: "2026-11-02",
      note: "Refund API",
      sourceRef: { tool: "pi-planning", id: "d1" },
    });
    const label = (id: string) => map().nodes.find((n) => n.id === id)?.label;
    expect([label(edge.from), label(edge.to)]).toEqual(["Checkout", "Payments"]);

    const linked = dep({ edgeId });
    expect(syncDependencyEdge(linked, linked, { ...sides, dependsOn: "payments", due: null })).toBe(
      edgeId
    );
    expect(map().edges).toHaveLength(1);
    expect(map().edges[0].due).toBeUndefined();
  });

  it("moves its own edge to a new other side, keeping owner and at-risk", () => {
    const edgeId = syncDependencyEdge(null, dep(), sides)!;
    useWorkspaceStore.getState().upsertDependencyMap({
      ...map(),
      edges: map().edges.map((e) => ({ ...e, owner: "Ana", status: "at-risk" as const })),
    });
    const linked = dep({ edgeId });
    const next = syncDependencyEdge(
      linked,
      { ...linked, dependsOn: "Platform" },
      {
        ...sides,
        dependsOn: "Platform",
      }
    )!;
    expect(next).not.toBe(edgeId);
    expect(map().edges).toHaveLength(1);
    expect(map().edges[0]).toMatchObject({ id: next, owner: "Ana", status: "at-risk" });
  });

  it("leaves an edge someone else drew alone, and takes its own off when it stops being a dependency", () => {
    useWorkspaceStore.getState().upsertDependencyMap({
      id: DEPENDENCY_MAP_ID,
      nodes: [
        { id: "c", label: "Checkout" },
        { id: "p", label: "Payments" },
      ],
      edges: [
        {
          id: "theirs",
          from: "c",
          to: "p",
          kind: "needs",
          sourceRef: { tool: "scrum-of-scrums", id: "s" },
        },
      ],
    });
    const reused = syncDependencyEdge(null, dep(), sides)!;
    expect(reused).toBe("theirs");
    const linked = dep({ edgeId: reused });
    expect(syncDependencyEdge(linked, { ...linked, kind: "feature" }, sides)).toBeUndefined();
    expect(map().edges.map((e) => e.id)).toEqual(["theirs"]);

    const own = syncDependencyEdge(null, dep({ id: "d2" }), { ...sides, dependsOn: "Data" })!;
    const mine = dep({ id: "d2", edgeId: own });
    syncDependencyEdge(mine, { ...mine, kind: "risk" }, sides);
    expect(map().edges.map((e) => e.id)).toEqual(["theirs"]);
  });
});

/* ── Export and example ───────────────────────────────────────────────── */

describe("Markdown export and example", () => {
  it("exports load, the board, objectives and dependencies", () => {
    const { state } = buildExample(new Date(2026, 9, 23));
    const md = toMarkdown(state, { nodes: [], edges: [] }, TODAY);
    expect(md).toContain("# PI Planning — 23 Oct 2026");
    expect(md).toContain("| Checkout | 62 | 120 | 52% |");
    expect(md).toContain("- Iteration 2 (33 / 30 pts, over capacity): One-page checkout (20 pts)");
    expect(md).toContain(
      "| Payments | Finance sees payouts without a spreadsheet | Not scored | Committed |"
    );
    expect(md).toContain("| Mobile | Guest checkout endpoint | Checkout | Not on the map | — |");
    expect(toMarkdown(board({ teams: [] }), { nodes: [], edges: [] }, TODAY)).toContain(
      "No teams on the board yet."
    );
  });

  it("uses example ids, and clearing keeps the user's own teams", () => {
    const { state } = buildExample();
    expect(
      [...state.teams, ...state.items, ...(state.objectives ?? [])].every((x) =>
        x.id.startsWith("example-")
      )
    ).toBe(true);
    const mixed: PiState = {
      ...state,
      teams: [...state.teams, { id: "mine", name: "Mine" }],
      items: [
        ...state.items,
        item("x", { teamId: "mine" }),
        item("y", { teamId: state.teams[0].id }),
      ],
    };
    const cleared = withoutExample(mixed);
    expect(cleared.teams.map((t) => t.id)).toEqual(["mine"]);
    expect(cleared.items.map((i) => i.id)).toEqual(["x"]);
  });
});

/* ── The page ─────────────────────────────────────────────────────────── */

describe("PI Planning page", () => {
  it("loads the example from the empty state, links its dependencies, and clears them", () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(stored().teams).toHaveLength(3);
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        "3 teams plan 133 feature points against a capacity of 300 (44%), not counting 1 feature that isn't sized yet; over capacity: Checkout in iteration 2; 2 open dependencies (1 overdue)."
      )
    ).toBeInTheDocument();
    expect(map().edges).toHaveLength(2);
    expect(map().edges.every((e) => e.id.startsWith("example-pi-"))).toBe(true);
    // No Monte Carlo and no history counter any more.
    expect(screen.queryByText(/P85/)).not.toBeInTheDocument();
    expect(screen.queryByText(/since PI start/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(stored().teams).toEqual([]);
    expect(map().edges).toEqual([]);
    expect(map().nodes).toEqual([]);
  });

  it("adds a team only with a name, and leaves a blank velocity unset", () => {
    renderBoard();
    const name = screen.getByLabelText(/^Team name/);
    fireEvent.submit(name.closest("form")!);
    expect(screen.getByText("Name the team.")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Payments" } });
    fireEvent.submit(name.closest("form")!);
    expect(stored().teams).toMatchObject([{ name: "Payments" }]);
    expect(stored().teams[0].velocity).toBeUndefined();
    expect(screen.getByText("No velocity set: load can't be checked")).toBeInTheDocument();
  });

  it("adds a dependency item that goes on the map and resolves from either side", () => {
    seedBoard(board());
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add item to Checkout, iteration 2" }));
    const form = screen.getByRole("button", { name: "Add item" }).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Item/), { target: { value: "Refund API" } });
    fireEvent.submit(form);
    expect(within(form).getByText("Pick a kind.")).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("radio", { name: "Dependency" }));
    fireEvent.submit(form);
    expect(within(form).getByText("Name the team it waits on.")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText(/^Waits on/), { target: { value: "Payments" } });
    fireEvent.submit(form);

    const saved = stored().items[0];
    expect(saved).toMatchObject({ kind: "dependency", iteration: 1, dependsOn: "Payments" });
    expect(saved.points).toBeUndefined();
    expect(map().edges).toMatchObject([{ id: saved.edgeId, status: "open", note: "Refund API" }]);
    expect(screen.getByText("Waits on Payments")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resolve Refund API" }));
    expect(map().edges[0].status).toBe("resolved");
    expect(screen.getByRole("button", { name: "Reopen Refund API" })).toBeInTheDocument();

    // Reopened on the map: the board shows it at once.
    act(() =>
      useWorkspaceStore.getState().upsertDependencyMap({
        ...map(),
        edges: map().edges.map((e) => ({ ...e, status: "open" as const })),
      })
    );
    expect(screen.getByRole("button", { name: "Resolve Refund API" })).toBeInTheDocument();
  });

  it("moves an item to another team's iteration from the Move menu", () => {
    seedBoard(board({ items: [item("a", { title: "Saved cards" })] }));
    renderBoard();
    openMenu("Move Saved cards");
    expect(
      screen.getByRole("menuitem", { name: "Checkout, iteration 1 (here now)" })
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Payments, iteration 3" }));
    expect(stored().items[0]).toMatchObject({ teamId: "t2", iteration: 2 });
  });

  it("edits an item in place without saving a blank title", () => {
    seedBoard(board({ items: [item("a", { title: "Saved cards", points: 5 })] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Edit Saved cards" }));
    const form = screen.getByRole("button", { name: "Save" }).closest("form")!;
    const title = within(form).getByLabelText(/^Item/);
    expect(title).toHaveFocus();
    fireEvent.change(title, { target: { value: " " } });
    fireEvent.submit(form);
    expect(stored().items[0].title).toBe("Saved cards");
    fireEvent.change(title, { target: { value: "Saved cards v2" } });
    fireEvent.change(within(form).getByLabelText(/^Points/), { target: { value: "" } });
    fireEvent.submit(form);
    expect(stored().items[0]).toMatchObject({ title: "Saved cards v2" });
    expect(stored().items[0].points).toBeUndefined();
  });

  it("deletes an item, and its own edge, with Undo", () => {
    seedBoard(board());
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add item to Checkout, iteration 1" }));
    const form = screen.getByRole("button", { name: "Add item" }).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Item/), { target: { value: "Refund API" } });
    fireEvent.click(within(form).getByRole("radio", { name: "Dependency" }));
    fireEvent.change(within(form).getByLabelText(/^Waits on/), { target: { value: "Payments" } });
    fireEvent.submit(form);
    expect(map().edges).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Delete Refund API" }));
    expect(stored().items).toEqual([]);
    expect(map().edges).toEqual([]);
    expect(lastToast()[0]).toBe("Deleted “Refund API”");
    undoLast();
    expect(stored().items).toHaveLength(1);
    expect(map().edges).toHaveLength(1);
  });

  it("asks before removing a team with work, then offers Undo", () => {
    seedBoard(
      board({
        items: [item("a"), item("b", { teamId: "t2" })],
        objectives: [{ id: "o1", teamId: "t1", title: "Guest checkout", committed: true }],
      })
    );
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Remove team Checkout" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Remove team “Checkout”?");
    expect(dialog).toHaveTextContent("Its 1 item and 1 objective go with it");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove team" }));
    expect(stored().teams.map((t) => t.id)).toEqual(["t2"]);
    expect(stored().items.map((i) => i.id)).toEqual(["b"]);
    expect(stored().objectives).toEqual([]);
    undoLast();
    expect(stored().teams.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(
      stored()
        .items.map((i) => i.id)
        .sort()
    ).toEqual(["a", "b"]);
    expect(stored().objectives).toHaveLength(1);
  });

  it("cuts iterations with a dialog instead of window.confirm, with Undo", () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    seedBoard(board({ items: [item("a"), item("late", { iteration: 2 })] }));
    renderBoard();
    fireEvent.change(screen.getByLabelText(/^Iterations in the PI/), { target: { value: "2" } });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("1 item planned in iteration 3 will be removed.");
    expect(stored().iterations).toBe(3);
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove iterations" }));
    expect(stored()).toMatchObject({ iterations: 2 });
    expect(stored().items.map((i) => i.id)).toEqual(["a"]);
    undoLast();
    expect(stored().iterations).toBe(3);
    expect(stored().items.map((i) => i.id)).toEqual(["a", "late"]);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("offers to move old dependency items onto the map, with Undo", () => {
    seedBoard(board({ items: [item("old", { kind: "dependency", title: "Refund API" })] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add to the Dependency Map" }));
    expect(map().edges).toHaveLength(1);
    expect(stored().items[0]).toMatchObject({ edgeId: map().edges[0].id, dependsOn: "Refund API" });
    expect(
      screen.queryByRole("button", { name: "Add to the Dependency Map" })
    ).not.toBeInTheDocument();
    undoLast();
    expect(map().edges).toEqual([]);
    expect(stored().items[0].edgeId).toBeUndefined();
  });

  it("adds objectives with business value and a commitment, and deletes them with Undo", () => {
    seedBoard(board());
    renderBoard();
    const title = screen.getByLabelText(/^Objective/);
    const form = title.closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Team/), { target: { value: "t1" } });
    fireEvent.change(title, { target: { value: "Guest checkout" } });
    fireEvent.submit(form);
    expect(within(form).getByText("Say whether the team commits to it.")).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("radio", { name: "Committed" }));
    fireEvent.click(
      within(within(form).getByRole("radiogroup", { name: "Business value" })).getByRole("radio", {
        name: "8",
      })
    );
    fireEvent.submit(form);
    expect(stored().objectives).toMatchObject([
      { teamId: "t1", title: "Guest checkout", businessValue: 8, committed: true },
    ]);
    expect(screen.getByText(/1 committed \(BV 8\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete objective Guest checkout" }));
    expect(stored().objectives).toEqual([]);
    undoLast();
    expect(stored().objectives).toHaveLength(1);
  });
});

/* ── Review fixes ─────────────────────────────────────────────────────── */

describe("PI Planning, after review", () => {
  /** A dependency item already linked on the map, as the board saves one. */
  const linked = (id: string, title: string, extra: Partial<PiItem> = {}): PiItem => {
    const d = item(id, {
      kind: "dependency",
      title,
      dependsOn: "Payments",
      points: undefined,
      ...extra,
    });
    const edgeId = syncDependencyEdge(null, d, {
      teamName: "Checkout",
      dependsOn: d.dependsOn ?? "",
      title,
    });
    return { ...d, edgeId };
  };
  const editorOf = (button: string) =>
    screen.getByRole("button", { name: button }).closest("form")!;

  it("exports the supplier name currently on the map without touching the team or saving an edit", () => {
    const original = linked("d1", "Refund API");
    seedBoard(board({ items: [original] }));
    const graph = map();
    useWorkspaceStore.setState({
      dependencyMaps: [
        {
          ...graph,
          nodes: graph.nodes.map((n) =>
            n.label === "Payments" ? { ...n, label: "Suppliers" } : n
          ),
        },
      ],
    });
    renderBoard();
    expect(screen.getByText("Waits on Suppliers")).toBeVisible();
    expect(exportedPi.items[0]).toMatchObject({
      id: "d1",
      dependsOn: "Suppliers",
      edgeId: original.edgeId,
    });
    expect(stored().teams[1].name).toBe("Payments");
  });

  it("won't move a dependency into the team it waits on", () => {
    seedBoard(board({ items: [linked("d1", "Refund API")] }));
    renderBoard();
    openMenu("Move Refund API");
    const blocked = screen.getByRole("menuitem", {
      name: "Payments, iteration 2 (waits on this team)",
    });
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(blocked);
    expect(stored().items[0]).toMatchObject({ teamId: "t1", iteration: 0 });
    expect(map().edges).toHaveLength(1);
    expect(map().edges[0].from).not.toBe(map().edges[0].to);
  });

  it("puts focus on the moved item's Move button and says where it went", async () => {
    seedBoard(board({ items: [item("a", { title: "Saved cards" })] }));
    renderBoard();
    openMenu("Move Saved cards");
    fireEvent.click(screen.getByRole("menuitem", { name: "Payments, iteration 3" }));
    // The menu's own focus restore runs on a timer: let it pass first.
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(screen.getByRole("button", { name: "Move Saved cards" })).toHaveFocus();
    expect(screen.getByText("Moved “Saved cards” to Payments, iteration 3.")).toBeInTheDocument();
  });

  it("hands a shared edge to the item still showing it when the one that drew it goes", () => {
    const a = linked("d1", "Refund API");
    const b = linked("d2", "Refund status"); // the same wait: it reuses a's edge
    expect(b.edgeId).toBe(a.edgeId);
    seedBoard(board({ items: [a, b] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Refund API" }));
    expect(lastToast()[1].description).toBeUndefined();
    expect(map().edges).toMatchObject([
      { id: a.edgeId, sourceRef: { tool: "pi-planning", id: "d2" } },
    ]);
    expect(screen.queryByText(/Not on the Dependency Map/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolve Refund status" })).toBeInTheDocument();
    undoLast();
    expect(map().edges[0].sourceRef).toEqual({ tool: "pi-planning", id: "d1" });
    expect(stored().items).toHaveLength(2);
  });

  it("hands it on when the item that drew it stops being a dependency, too", () => {
    const a = linked("d1", "Refund API");
    const b = linked("d2", "Refund status");
    syncDependencyEdge(
      a,
      { ...a, kind: "feature" },
      { teamName: "Checkout", dependsOn: "Payments", title: a.title },
      boardHeir([a, b], new Set([a.id]))
    );
    expect(map().edges).toMatchObject([
      { id: a.edgeId, sourceRef: { tool: "pi-planning", id: "d2" } },
    ]);
  });

  it("hands an edge to a Scrum of Scrums entry showing it when its PI item goes", () => {
    const a = linked("d1", "Refund API");
    useWorkspaceStore.setState({
      sosEntries: [
        {
          id: "s1",
          meetingDate: TODAY,
          team: "Checkout",
          kind: "dependency",
          text: "Refunds",
          blockedBy: "Payments",
          status: "open",
          loggedAt: "2026-10-23T09:00:00.000Z",
        },
      ],
    });
    seedBoard(board({ items: [a] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Delete Refund API" }));
    expect(map().edges).toMatchObject([
      { id: a.edgeId, sourceRef: { tool: "scrum-of-scrums", id: "s1" } },
    ]);
  });

  it("puts a typed due date on an open edge it links onto", () => {
    useWorkspaceStore.getState().upsertDependencyMap({
      id: DEPENDENCY_MAP_ID,
      nodes: [
        { id: "c", label: "Checkout" },
        { id: "p", label: "Payments" },
      ],
      edges: [{ id: "theirs", from: "c", to: "p", kind: "needs" }],
    });
    seedBoard(board());
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add item to Checkout, iteration 1" }));
    const form = editorOf("Add item");
    fireEvent.change(within(form).getByLabelText(/^Item/), { target: { value: "Refund API" } });
    fireEvent.click(within(form).getByRole("radio", { name: "Dependency" }));
    fireEvent.change(within(form).getByLabelText(/^Waits on/), { target: { value: "Payments" } });
    fireEvent.change(within(form).getByLabelText(/^Due/), { target: { value: "2026-11-30" } });
    fireEvent.submit(form);
    expect(stored().items[0].edgeId).toBe("theirs");
    expect(map().edges).toMatchObject([{ id: "theirs", due: "2026-11-30" }]);
    // Focus goes back to the cell's Add item button.
    expect(screen.getByRole("button", { name: "Add item to Checkout, iteration 1" })).toHaveFocus();
  });

  it("keeps the example among its own nodes: the user's map is never read or written", () => {
    useWorkspaceStore.getState().upsertDependencyMap({
      id: DEPENDENCY_MAP_ID,
      nodes: [
        { id: "c", label: "Checkout" },
        { id: "p", label: "Payments" },
      ],
      edges: [{ id: "real", from: "c", to: "p", kind: "needs", status: "open", due: "2026-12-01" }],
    });
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    const example = map().edges.filter((x) => x.id !== "real");
    expect(example).toHaveLength(2);
    expect(
      example.every((x) => [x.id, x.from, x.to].every((id) => id.startsWith("example-pi-map-")))
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Resolve Refund API" }));
    expect(map().edges.find((x) => x.id === "real")).toMatchObject({
      status: "open",
      due: "2026-12-01",
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(map().nodes.map((x) => x.id)).toEqual(["c", "p"]);
    expect(map().edges.map((x) => x.id)).toEqual(["real"]);
  });

  it("renames the team's node with the team, and a later edit keeps the same edge", () => {
    const d = linked("d1", "Refund API");
    seedBoard(board({ items: [d] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Edit team Checkout" }));
    // The card stays a named region while its heading is swapped for the editor.
    expect(screen.getByRole("region", { name: "Checkout" })).toBeInTheDocument();
    const team = editorOf("Save team");
    fireEvent.change(within(team).getByLabelText(/^Team name/), {
      target: { value: "Checkout web" },
    });
    fireEvent.submit(team);
    expect(map().nodes.map((x) => x.label)).toEqual(["Checkout web", "Payments"]);
    expect(screen.getByRole("button", { name: "Edit team Checkout web" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Edit Refund API" }));
    const form = editorOf("Save");
    fireEvent.change(within(form).getByLabelText(/^Item/), { target: { value: "Refund API v2" } });
    fireEvent.submit(form);
    expect(map().nodes).toHaveLength(2);
    expect(map().edges.map((x) => x.id)).toEqual([d.edgeId]);
    expect(screen.getByRole("button", { name: "Edit Refund API v2" })).toHaveFocus();
  });

  const renameTeam = (from: string, to: string) => {
    fireEvent.click(screen.getByRole("button", { name: `Edit team ${from}` }));
    const form = editorOf("Save team");
    fireEvent.change(within(form).getByLabelText(/^Team name/), { target: { value: to } });
    fireEvent.submit(form);
  };
  const labels = () => map().nodes.map((x) => x.label);

  it("lets a long team name an item waits on wrap on a phone", () => {
    seedBoard(board({ items: [linked("d1", "Refund API")] }));
    renderBoard();
    expect(screen.getByText("Waits on Payments")).toHaveClass("min-w-0");
  });

  it("renames a team that others wait on everywhere: the item, the map and the Move menu (150)", () => {
    const d = linked("d1", "Refund API");
    // Its edge was deleted on the map: the card goes by the name it stored.
    const loose = item("d2", { kind: "dependency", title: "Refund status", dependsOn: "payments" });
    seedBoard(board({ items: [d, { ...loose, points: undefined }] }));
    renderBoard();
    renameTeam("Payments", "Billing");
    expect(labels()).toEqual(["Checkout", "Billing"]);
    expect(map().edges.map((x) => x.id)).toEqual([d.edgeId]);
    expect(screen.getByText("Waits on Billing")).toBeInTheDocument();
    expect(screen.getByText(/^Waits on Billing\. Not on the Dependency Map/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/payments/i);
    expect(stored().items.map((i) => [i.edgeId, i.dependsOn])).toEqual([
      [d.edgeId, "Billing"],
      [undefined, "Billing"],
    ]);
    // A team can't wait on itself, under its new name either.
    openMenu("Move Refund API");
    expect(
      screen.getByRole("menuitem", { name: "Billing, iteration 1 (waits on this team)" })
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("moves the dependencies onto a node that already has the team's new name (150)", () => {
    const a = linked("d1", "Refund API");
    seedBoard(board({ items: [a] }));
    useWorkspaceStore.getState().upsertDependencyMap({
      ...map(),
      nodes: [...map().nodes, { id: "b", label: "Billing" }],
      edges: [...map().edges, { id: "theirs", from: "b", to: map().nodes[1].id, kind: "needs" }],
    });
    const [checkout, payments] = map().nodes.map((x) => x.id);
    renderBoard();
    renameTeam("Payments", "Billing");
    expect(screen.getByText("Waits on Billing")).toBeInTheDocument();
    // Someone else's edge, and the node it hangs on, stay as they drew them.
    expect(map().edges).toMatchObject([
      { id: a.edgeId, from: checkout, to: "b" },
      { id: "theirs", from: "b", to: payments },
    ]);
    expect(labels()).toEqual(["Checkout", "Payments", "Billing"]);
  });

  it("joins the same open dependency already on the map, filling its gaps, not doubling it (150)", () => {
    const a = linked("d1", "Refund API");
    seedBoard(board({ items: [a] }));
    const [checkout] = map().nodes.map((x) => x.id);
    useWorkspaceStore.getState().upsertDependencyMap({
      ...map(),
      nodes: [...map().nodes, { id: "b", label: "Billing" }],
      edges: [
        ...map().edges.map((e) => ({ ...e, due: "2026-11-30", status: "at-risk" as const })),
        { id: "theirs", from: checkout, to: "b", kind: "needs", owner: "Nour" },
      ],
    });
    renderBoard();
    renameTeam("Payments", "Billing");
    expect(map().edges).toEqual([
      {
        id: "theirs",
        from: checkout,
        to: "b",
        kind: "needs",
        owner: "Nour",
        due: "2026-11-30",
        note: "Refund API",
        status: "at-risk",
      },
    ]);
    expect(stored().items[0]).toMatchObject({ edgeId: "theirs", dependsOn: "Billing" });
    expect(screen.getByText("Waits on Billing")).toBeInTheDocument();
  });

  it("never turns a dependency into a team waiting on itself (150)", () => {
    // Checkout waits on "Card scheme", which isn't a team here; then takes that name.
    const d = item("d1", { kind: "dependency", title: "Rules", dependsOn: "Card scheme" });
    const edgeId = syncDependencyEdge(null, d, {
      teamName: "Checkout",
      dependsOn: "Card scheme",
      title: d.title,
    });
    seedBoard(board({ items: [{ ...d, points: undefined, edgeId }] }));
    renderBoard();
    renameTeam("Checkout", "Card scheme");
    const [edge] = map().edges;
    expect(map().edges).toHaveLength(1);
    expect(edge.from).not.toBe(edge.to);
    expect(edge.id).toBe(edgeId);
  });

  it("keeps an item's edge when only its title changes after nodes were renamed on the map", () => {
    const d = linked("d1", "Refund API");
    seedBoard(board({ items: [d] }));
    useWorkspaceStore.getState().upsertDependencyMap({
      ...map(),
      nodes: map().nodes.map((x) => ({ ...x, label: `${x.label} team` })),
    });
    renderBoard();
    expect(screen.getByText("Waits on Payments team")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit Refund API" }));
    const form = editorOf("Save");
    fireEvent.change(within(form).getByLabelText(/^Item/), { target: { value: "Refunds" } });
    fireEvent.submit(form);
    expect(map().nodes.map((x) => x.label)).toEqual(["Checkout team", "Payments team"]);
    expect(map().edges.map((x) => x.id)).toEqual([d.edgeId]);
  });

  it("says how many teams lack a velocity instead of comparing totals over different teams", () => {
    seedBoard(
      board({
        teams: [
          { id: "t1", name: "Checkout", velocity: 10 },
          { id: "t2", name: "Payments" },
        ],
        items: [item("a", { teamId: "t2", points: 40 })],
      })
    );
    renderBoard();
    expect(screen.getByText("1 team without a velocity")).toBeInTheDocument();
    expect(screen.queryByText(/of 30 capacity/)).not.toBeInTheDocument();
  });

  it("asks to cut the PI to 1 iteration, not 1 iterations", () => {
    seedBoard(board({ iterations: 2, items: [item("late", { iteration: 1 })] }));
    renderBoard();
    fireEvent.change(screen.getByLabelText(/^Iterations in the PI/), { target: { value: "1" } });
    expect(screen.getByRole("dialog")).toHaveTextContent("Cut the PI to 1 iteration?");
  });

  it("keeps iterations added since the cut, and the items in them, when it is undone", () => {
    seedBoard(board({ iterations: 2, items: [item("late", { iteration: 1 })] }));
    renderBoard();
    const count = () => screen.getByLabelText(/^Iterations in the PI/);
    fireEvent.change(count(), { target: { value: "1" } });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Remove iterations" })
    );
    const back = lastToast()[1];
    fireEvent.change(count(), { target: { value: "4" } });
    expect(count()).toHaveValue("4");
    act(() => back.action.onClick());
    expect(count()).toHaveValue("4");
  });

  it("puts focus back on an objective's Edit button after cancelling", () => {
    seedBoard(
      board({ objectives: [{ id: "o1", teamId: "t1", title: "Guest checkout", committed: true }] })
    );
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Edit objective Guest checkout" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Edit objective Guest checkout" })).toHaveFocus();
  });

  it("moves focus to a place still on the page when an item, objective or team is removed", async () => {
    seedBoard(
      board({
        items: [item("a", { title: "Saved cards" })],
        objectives: [
          { id: "o1", teamId: "t1", title: "Guest checkout", committed: true },
          { id: "o2", teamId: "t1", title: "One page", committed: true },
        ],
      })
    );
    renderBoard();
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    press("Delete Saved cards");
    expect(screen.getByRole("button", { name: "Add item to Checkout, iteration 1" })).toHaveFocus();
    press("Delete objective Guest checkout");
    expect(screen.getByRole("button", { name: "Edit objective One page" })).toHaveFocus();
    press("Delete objective One page");
    expect(screen.getByLabelText(/^Team\b(?! name)/)).toHaveFocus();
    press("Remove team Checkout");
    expect(screen.getByRole("button", { name: "Edit team Payments" })).toHaveFocus();
    press("Remove team Payments");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load an example" })).toHaveFocus()
    );
  });

  it("gives a due date's year when it isn't this year's", () => {
    const { edgeId } = linkDependency({ from: "Checkout", to: "Payments", due: "2099-12-31" })!;
    seedBoard(board({ items: [item("d", { kind: "dependency", dependsOn: "Payments", edgeId })] }));
    renderBoard();
    expect(screen.getByText("due 31 Dec 2099")).toBeInTheDocument();
  });

  it("leaves an old item titled like its own team to edit rather than drawing a self-wait", () => {
    expect(linkDependency({ from: "Checkout", to: "checkout" })).toBeNull();
    seedBoard(
      board({
        items: [
          item("self", { kind: "dependency", title: "Checkout" }),
          item("old", { kind: "dependency", title: "Refund API" }),
        ],
      })
    );
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Add to the Dependency Map" }));
    expect(lastToast()[0]).toBe("Added 1 dependency to the Dependency Map");
    expect(map().edges).toHaveLength(1);
    expect(stored().items.find((i) => i.id === "self")?.edgeId).toBeUndefined();
    // Only the self-wait is left: the callout stays, without a button that can't help.
    expect(screen.getByText(/1 dependency item was saved before/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add to the Dependency Map" })
    ).not.toBeInTheDocument();
  });
});
