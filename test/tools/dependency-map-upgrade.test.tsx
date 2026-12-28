import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DependencyEdge, DependencyMap, DependencyNode } from "@/lib/stores/workspace-types";

/**
 * Dependency Map, the one dependency model: a layered graph, edit in place,
 * a longest chain that reads due dates, dates that clash, status filters, safe removal (a
 * node takes its edges, with a confirm and Undo), and the link helpers PI
 * Planning and Scrum of Scrums build on.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const shown = vi.hoisted(() => ({ prompts: "" }));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    shown.prompts = config.prompts.map((p) => p.prompt).join("\n");
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { DependencyMapClient } from "@/app/(tools)/dependency-map/dependency-map-client";
import {
  cleanEdges,
  dateClashes,
  detectCycles,
  flow,
  lastDue,
  layoutGraph,
  longestChain,
} from "@/app/(tools)/dependency-map/graph";
import { dependencyVerdict, lastDueText } from "@/app/(tools)/dependency-map/verdict";
import { generateDependencyMapPrompts } from "@/lib/ai-prompts/dependency-map";
import { toMarkdown } from "@/app/(tools)/dependency-map/markdown";
import { buildExample, withExample, withoutExample } from "@/app/(tools)/dependency-map/example";
import {
  EMPTY_EDGE,
  EMPTY_NODE,
  validateEdge,
  validateNode,
} from "@/app/(tools)/dependency-map/forms";
import {
  DEPENDENCY_MAP_ID,
  findLinkedEdge,
  linkDependency,
  patchEdge,
  releaseEdges,
  restoreReleased,
  setEdgeStatus,
  unlink,
} from "@/app/(tools)/dependency-map/link";
import { dayFrom, dayLabel, dayNear } from "@/app/(tools)/dependency-map/format";
import { graphTable } from "@/app/(tools)/dependency-map/graph-view";
import { CAIRO_NEW_YEAR, inZone } from "../utils/in-zone";

const TODAY = "2026-10-23";

const n = (id: string, label = id.toUpperCase(), extra: Partial<DependencyNode> = {}) => ({
  id,
  label,
  ...extra,
});
const e = (
  id: string,
  from: string,
  to: string,
  kind: DependencyEdge["kind"] = "needs",
  extra: Partial<DependencyEdge> = {}
): DependencyEdge => ({ id, from, to, kind, ...extra });

const ws = () => useWorkspaceStore.getState();
const map = (): DependencyMap =>
  (ws().dependencyMaps ?? []).find((d) => d.id === DEPENDENCY_MAP_ID) ?? {
    id: DEPENDENCY_MAP_ID,
    nodes: [],
    edges: [],
  };
const seed = (nodes: DependencyNode[], edges: DependencyEdge[] = []) =>
  useWorkspaceStore.setState({ dependencyMaps: [{ id: DEPENDENCY_MAP_ID, nodes, edges }] });

const renderMap = () =>
  render(
    <TooltipProvider>
      <DependencyMapClient />
    </TooltipProvider>
  );
const lastToast = () => toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
const undoLast = () => lastToast()[1].action.onClick();

beforeEach(() => {
  toastSpy.mockReset();
  useWorkspaceStore.setState({ dependencyMaps: [], teamMembers: [] });
});

/* ── Graph logic ──────────────────────────────────────────────────────── */

describe("which edges count", () => {
  it("drops dangling, self and unknown-kind edges but keeps old status-less ones", () => {
    const nodes = [n("a"), n("b")];
    const edges = [
      e("ok", "a", "b"),
      e("gone", "a", "zzz"),
      e("self", "a", "a"),
      e("odd", "a", "b", "weird" as never),
    ];
    expect(cleanEdges({ nodes, edges }).map((x) => x.id)).toEqual(["ok"]);
  });

  it("reads needs edges in delivery order and blocks edges as written", () => {
    expect(flow(e("x", "checkout", "payments", "needs"))).toEqual({
      provider: "payments",
      consumer: "checkout",
    });
    expect(flow(e("y", "auth", "checkout", "blocks"))).toEqual({
      provider: "auth",
      consumer: "checkout",
    });
  });
});

describe("cycles", () => {
  const nodes = [n("a"), n("b"), n("c")];

  it("reports each circular wait once, whichever node DFS starts from", () => {
    const edges = [e("1", "a", "b"), e("2", "b", "c"), e("3", "c", "a")];
    const cycles = detectCycles(nodes, edges);
    expect(cycles).toHaveLength(1);
    expect(cycles[0][0]).toBe(cycles[0][cycles[0].length - 1]);
    expect(cycles[0]).toHaveLength(4);
  });

  it("ignores informs edges and resolved links: they don't hold work up", () => {
    expect(detectCycles(nodes, [e("1", "a", "b"), e("2", "b", "a", "informs")])).toEqual([]);
    expect(
      detectCycles(nodes, [e("1", "a", "b"), e("2", "b", "a", "needs", { status: "resolved" })])
    ).toEqual([]);
  });
});

describe("longest chain", () => {
  const nodes = [n("fraud"), n("pay"), n("checkout"), n("mobile"), n("side")];

  it("follows the longest open blocking chain in delivery order with each due date flagged", () => {
    const edges = [
      e("e2", "pay", "fraud", "needs", { status: "at-risk", due: "2026-10-27" }),
      e("e1", "checkout", "pay", "needs", { due: "2026-10-20" }),
      e("e3", "mobile", "checkout", "needs", { due: "2026-11-04" }),
      e("e4", "side", "checkout", "informs"),
    ];
    const path = longestChain(nodes, edges, TODAY);
    expect(path.nodes).toEqual(["fraud", "pay", "checkout", "mobile"]);
    expect(path.steps.map((s) => [s.edge.id, s.overdue, s.atRisk, s.dueBeforeUpstream])).toEqual([
      ["e2", false, true, false],
      // Due 20 Oct: already late, and before the 27 Oct link it waits on.
      ["e1", true, false, true],
      ["e3", false, false, false],
    ]);
  });

  it("leaves resolved links out, and is empty with only informs edges or a cycle", () => {
    const resolved = [
      e("e1", "checkout", "pay", "needs", { status: "resolved" }),
      e("e2", "mobile", "checkout"),
    ];
    expect(longestChain(nodes, resolved, TODAY).nodes).toEqual(["checkout", "mobile"]);
    expect(longestChain(nodes, [e("i", "pay", "checkout", "informs")], TODAY).steps).toEqual([]);
    expect(
      longestChain(nodes, [e("1", "pay", "checkout"), e("2", "checkout", "pay")], TODAY).steps
    ).toEqual([]);
    expect(longestChain([], [], TODAY).nodes).toEqual([]);
  });

  it("breaks a tie between equally long chains by the earlier due date", () => {
    const edges = [
      e("late", "pay", "fraud", "needs", { due: "2026-12-01" }),
      e("soon", "checkout", "side", "needs", { due: "2026-11-01" }),
    ];
    expect(longestChain(nodes, edges, TODAY).steps.map((s) => s.edge.id)).toEqual(["soon"]);
  });
});

describe("dates that clash", () => {
  const ids = ["copy", "banner", "email", "news", "auth", "profile", "app", "legal", "x", "y"];
  const nodes = ids.map((id) => n(id, id));
  const chain = [
    e("1", "copy", "banner", "blocks", { due: "2027-01-08" }),
    e("2", "banner", "email", "blocks", { due: "2027-01-11" }),
    e("3", "email", "news", "blocks", { due: "2027-01-12" }),
  ];
  const side = [
    e("auth", "auth", "profile", "blocks", { due: "2027-03-30" }),
    e("app", "profile", "app", "blocks", { due: "2027-03-10" }),
  ];
  const clashes = (edges: DependencyEdge[]) =>
    dateClashes(edges).map((c) => `${c.edge.id} waits on ${c.waitsOn.id}`);

  it("are found on every chain, not only the longest", () => {
    // The page used to say "none overdue; next due: copy → banner" and nothing else.
    expect(clashes([...chain, ...side])).toEqual(["app waits on auth"]);
    expect(dependencyVerdict({ nodes, edges: [...chain, ...side] }, "2027-01-04")).toBe(
      "5 open dependencies, none overdue; next due: copy → banner, 8 Jan. Check 1 date: profile → app is due 10 Mar but waits on auth → profile, due 30 Mar."
    );
    // Resolving the late one clears it.
    const done = { ...side[0], status: "resolved" as const };
    expect(clashes([...chain, done, side[1]])).toEqual([]);
  });

  it("are found where a late provider feeds the longest chain", () => {
    const legal = e("legal", "legal", "banner", "blocks", { due: "2027-02-20" });
    // Everything after the banner waits on legal, however far down.
    expect(clashes([...chain, legal])).toEqual(["2 waits on legal", "3 waits on legal"]);
    const path = longestChain(nodes, [...chain, legal], "2027-01-04");
    expect(path.steps.map((s) => [s.edge.id, s.dueBeforeUpstream])).toEqual([
      ["1", false],
      ["2", true],
      ["3", true],
    ]);
    expect(dependencyVerdict({ nodes, edges: [...chain, legal] }, "2027-01-04")).toMatch(
      /Check 2 dates: banner → email is due 11 Jan but waits on legal → banner, due 20 Feb, and 1 more like it\.$/
    );
  });

  it("pass through a link with no date, and the same day is no clash", () => {
    const undated = [
      side[0],
      e("mid", "profile", "app", "blocks"),
      e("end", "app", "news", "blocks", { due: "2027-03-29" }),
    ];
    expect(clashes(undated)).toEqual(["end waits on auth"]);
    expect(clashes([side[0], { ...side[1], due: "2027-03-30" }])).toEqual([]);
    expect(clashes([])).toEqual([]);
    // "informs" holds nothing up.
    expect(clashes([{ ...side[0], kind: "informs" }, side[1]])).toEqual([]);
  });

  it("are still checked beside a circular wait, and never read through one", () => {
    const ring = [
      e("xy", "x", "y", "blocks", { due: "2027-05-01" }),
      e("yx", "y", "x", "blocks", { due: "2027-04-01" }),
      e("out", "y", "news", "blocks", { due: "2027-02-01" }),
    ];
    expect(clashes([...ring, ...side])).toEqual(["app waits on auth"]);
    expect(longestChain(nodes, [...ring, ...side], TODAY).steps).toEqual([]);
  });

  it("names the link due last, which the longest chain need not hold", () => {
    const licence = e("licence", "legal", "app", "blocks", { due: "2027-06-30" });
    expect(lastDue([...chain, licence]).last?.id).toBe("licence");
    expect(lastDue([...chain, { ...licence, status: "resolved" }]).last?.id).toBe("3");
    expect(lastDue([e("a", "x", "y", "blocks")])).toEqual({ last: null, undated: 1 });
  });

  it("counts every open link for it, one that only informs too", () => {
    // It read "Last due date on the whole map: B → C, 10 Mar 2027.", twenty days short.
    const map = {
      id: DEPENDENCY_MAP_ID,
      nodes: [n("a", "A"), n("b", "B"), n("c", "C")],
      edges: [
        e("tell", "a", "b", "informs", { due: "2027-03-30" }),
        e("wait", "b", "c", "blocks", { due: "2027-03-10" }),
      ],
    };
    const says = "Last due date on the whole map: A → B, 30 Mar 2027.";
    expect(lastDueText(map, map.edges, "2026-12-23")).toBe(says);
    expect(toMarkdown(map, "2026-12-23")).toContain(says);
    // A resolved one is over, and one without a date is open like any other.
    const [tell, wait] = map.edges;
    expect(lastDueText(map, [{ ...tell, status: "resolved" }, wait], "2026-12-23")).toBe(
      "Last due date on the whole map: B → C, 10 Mar 2027."
    );
    expect(lastDueText(map, [{ ...tell, due: undefined }, wait], "2026-12-23")).toBe(
      "Last due date on the whole map: B → C, 10 Mar 2027. 1 open link has no date."
    );
  });

  it("never calls that the day the map is clear", () => {
    const map = { nodes, edges: side };
    const undated = { ...e("later", "app", "news", "blocks") };
    // It read "Latest to clear: auth → profile, 28 Dec 2026", the first link of three.
    const first = { ...side[0], due: "2026-12-28" };
    expect(lastDueText(map, [first, { ...side[1], due: undefined }, undated], "2026-12-23")).toBe(
      "Last due date on the whole map: auth → profile, 28 Dec 2026. 2 open links have no date."
    );
    // Both dates gone by and still open: nothing cleared on 24 November.
    const past = [
      { ...side[0], due: "2026-11-10" },
      { ...side[1], due: "2026-11-24" },
    ];
    expect(lastDueText(map, past, "2026-12-23")).toBe(
      "Last due date on the whole map: profile → app, 24 Nov 2026, already past."
    );
    expect(lastDueText(map, past, "2026-11-24")).not.toMatch(/already past/);
    expect(lastDueText(map, [...past, undated], "2026-12-23")).toMatch(
      /already past\. 1 open link has no date\.$/
    );
    expect(lastDueText(map, [undated], TODAY)).toBe(
      "No link has a due date, so the map can't say when it is all clear."
    );
  });

  it("aren't looked for between two items that only meet in a team", () => {
    // PI Planning puts teams on the map: Checkout waits for Payments' refund API and,
    // for something else, owes Mobile a guest checkout endpoint.
    const from = (id: string) => ({ sourceRef: { tool: "pi-planning", id } });
    const api = e("api", "x", "y", "blocks", { due: "2027-01-02", ...from("refund-api") });
    const guest = e("guest", "y", "news", "blocks", { due: "2026-12-21", ...from("guest") });
    expect(clashes([api, guest])).toEqual([]);
    expect(dependencyVerdict({ nodes, edges: [api, guest] }, "2026-12-20")).not.toMatch(/Check/);
    // A link drawn on the map itself is read as before, on either side of a sent one.
    expect(clashes([api, { ...guest, sourceRef: undefined }])).toEqual(["guest waits on api"]);
    expect(clashes([{ ...api, sourceRef: undefined }, guest])).toEqual(["guest waits on api"]);
    // And passes a date on to it.
    const drawn = e("drawn", "y", "app", "blocks");
    const end = e("end", "app", "news", "blocks", { due: "2026-12-30", ...from("other") });
    expect(clashes([api, drawn, end])).toEqual(["end waits on api"]);
  });

  it("give the years when they differ", () => {
    // "due 30 Dec but waits on …, due 8 Jan" read as if the second came first.
    const turn = [
      { ...side[0], due: "2027-01-08" },
      { ...side[1], due: "2026-12-30" },
    ];
    expect(dependencyVerdict({ nodes, edges: turn }, "2026-12-23")).toMatch(
      /profile → app is due 30 Dec 2026 but waits on auth → profile, due 8 Jan 2027\.$/
    );
  });
});

describe("the AI prompts", () => {
  it("give each link's status, date and owner, the dates to check, and claim nothing", () => {
    const [risk, owners] = generateDependencyMapPrompts({
      nodes: [n("a", "Auth"), n("p", "Profile")],
      edges: [e("1", "a", "p", "blocks", { due: "2027-03-30", owner: "Priya" }), e("2", "p", "a")],
      cycles: [],
      longestChain: ["a", "p"],
      checkDates: ["Profile → App is due 10 Mar 2027 but waits on Auth → Profile, due 30 Mar 2027"],
    });
    expect(risk.prompt).toContain("- Auth blocks Profile (open, due 2027-03-30, owner Priya)");
    expect(risk.prompt).toContain("(open, no due date, no owner)");
    expect(risk.prompt).toContain("- Profile → App is due 10 Mar 2027 but waits on");
    expect(risk.prompt).toContain("Longest chain of open blocking links: 1.");
    // It used to tell the AI that dependencies are "the #1 source of delivery delay".
    expect(owners.prompt).not.toMatch(/#1 source/);
    expect(risk.prompt + owners.prompt).not.toMatch(/critical path/i);
  });
});

describe("layout", () => {
  it("puts providers left of the work that waits on them, cycles included", () => {
    const nodes = [n("mobile"), n("checkout"), n("pay"), n("x"), n("y")];
    const edges = [
      e("1", "checkout", "pay"),
      e("2", "mobile", "checkout"),
      e("3", "x", "y"),
      e("4", "y", "x"),
    ];
    const { columns, position } = layoutGraph(nodes, edges);
    expect(position.get("pay")!.col).toBe(0);
    expect(position.get("checkout")!.col).toBe(1);
    expect(position.get("mobile")!.col).toBe(2);
    // Every node is placed exactly once, the cycle's two as well.
    expect(columns.flat().sort()).toEqual(["checkout", "mobile", "pay", "x", "y"]);
    expect(layoutGraph([], []).columns).toEqual([]);
  });
});

/* ── Verdict, export, example ─────────────────────────────────────────── */

describe("verdict", () => {
  it("names the most overdue dependency, provider first", () => {
    const nodes = [n("pay", "Payments API"), n("checkout", "Checkout"), n("m", "Mobile")];
    const edges = [
      e("1", "checkout", "pay", "needs", { due: "2026-11-02" }),
      e("2", "m", "checkout", "needs", { status: "at-risk", due: "2026-10-30" }),
      e("3", "m", "pay", "needs", { status: "resolved", due: "2026-10-01" }),
    ];
    expect(dependencyVerdict({ nodes, edges }, "2026-11-05")).toBe(
      "2 open dependencies (1 at risk), 2 overdue, the oldest: Checkout → Mobile, due 30 Oct. Check 1 date: Checkout → Mobile is due 30 Oct but waits on Payments API → Checkout, due 2 Nov."
    );
    expect(dependencyVerdict({ nodes, edges: [edges[0]] }, TODAY)).toBe(
      "1 open dependency, none overdue; next due: Payments API → Checkout, 2 Nov."
    );
  });

  it("covers an empty map, no edges, no due dates and everything resolved", () => {
    expect(dependencyVerdict({ nodes: [], edges: [] }, TODAY)).toBe("Nothing on the map yet.");
    expect(dependencyVerdict({ nodes: [n("a"), n("b")], edges: [] }, TODAY)).toBe(
      "2 nodes on the map, with no dependencies between them yet."
    );
    expect(dependencyVerdict({ nodes: [n("a"), n("b")], edges: [e("1", "a", "b")] }, TODAY)).toBe(
      "1 open dependency, none with a due date yet."
    );
    expect(
      dependencyVerdict(
        { nodes: [n("a"), n("b")], edges: [e("1", "a", "b", "needs", { status: "resolved" })] },
        TODAY
      )
    ).toBe("The one dependency on the map is resolved.");
  });
});

describe("Markdown export", () => {
  it("lists dependencies, the dates to check, the longest chain and the nodes", () => {
    const now = new Date(2026, 9, 23);
    const md = toMarkdown(buildExample(now), TODAY);
    expect(md).toContain("# Dependency Map — 23 Oct 2026");
    expect(md).toContain(
      "| Checkout | needs | Payments API | Open | Priya | 20 Oct 2026 (overdue) | Refund endpoint contract |"
    );
    expect(md).toContain("## Longest chain (3 links)");
    expect(md).toContain("Last due date on the whole map: Checkout → Mobile app, 4 Nov 2026.");
    expect(md).toContain(
      "2. Payments API → Checkout, due 20 Oct 2026 (overdue, due before the link it waits on)"
    );
    expect(md).toContain("- Fraud scoring (Risk)");
    expect(toMarkdown({ nodes: [], edges: [] }, TODAY)).toContain("Nothing on the map yet.");
  });

  it("reports circular waits instead of a longest chain", () => {
    const md = toMarkdown(
      { nodes: [n("a", "A"), n("b", "B")], edges: [e("1", "a", "b"), e("2", "b", "a")] },
      TODAY
    );
    expect(md).toContain("## Circular waits");
    expect(md).not.toContain("## Longest chain");
  });
});

describe("example", () => {
  it("uses example ids, and clearing it keeps the user's own nodes and edges", () => {
    const mine = {
      nodes: [n("mine", "Mine"), n("other", "Other")],
      edges: [e("m1", "mine", "other")],
    };
    const loaded = withExample(withExample(mine));
    expect(loaded.nodes).toHaveLength(8); // a second load replaces the first
    expect(loaded.nodes.slice(2).every((x) => x.id.startsWith("example-"))).toBe(true);
    // A user edge drawn to an example node goes with the example.
    loaded.edges.push(e("m2", "mine", loaded.nodes[2].id));
    expect(withoutExample(loaded)).toEqual(mine);
  });
});

/* ── Validation and the link helpers ──────────────────────────────────── */

describe("validation", () => {
  it("needs a name the map doesn't already have", () => {
    const nodes = [n("a", "Payments")];
    expect(validateNode(EMPTY_NODE, nodes)).toEqual({
      ok: false,
      errors: { label: "Name the team, service or deliverable." },
    });
    expect(validateNode({ ...EMPTY_NODE, label: " payments " }, nodes)).toEqual({
      ok: false,
      errors: { label: "“Payments” is already on the map." },
    });
    expect(validateNode({ label: " Payments ", team: " ", description: "" }, nodes, "a")).toEqual({
      ok: true,
      values: { label: "Payments" },
    });
  });

  it("needs two different sides and a type, and refuses a second copy", () => {
    const edges = [e("1", "a", "b"), e("2", "a", "c", "needs", { status: "resolved" })];
    expect(validateEdge(EMPTY_EDGE, edges)).toEqual({
      ok: false,
      errors: {
        from: "Choose the first side.",
        to: "Choose the second side.",
        kind: "Pick a type.",
      },
    });
    expect(validateEdge({ ...EMPTY_EDGE, from: "a", to: "a", kind: "needs" }, edges)).toMatchObject(
      {
        ok: false,
        errors: { to: "Choose a different side: a node can't depend on itself." },
      }
    );
    expect(validateEdge({ ...EMPTY_EDGE, from: "a", to: "b", kind: "needs" }, edges)).toMatchObject(
      {
        errors: { kind: "This dependency is already on the map." },
      }
    );
    expect(validateEdge({ ...EMPTY_EDGE, from: "a", to: "c", kind: "needs" }, edges)).toMatchObject(
      {
        errors: { kind: "This dependency is already on the map, resolved. Reopen it instead." },
      }
    );
    // Editing an edge doesn't clash with itself; a past due date is allowed.
    expect(
      validateEdge(
        { ...EMPTY_EDGE, from: "a", to: "b", kind: "needs", due: "2020-01-01", owner: " Ana " },
        edges,
        "1"
      )
    ).toEqual({
      ok: true,
      values: {
        from: "a",
        to: "b",
        kind: "needs",
        status: "open",
        owner: "Ana",
        due: "2020-01-01",
      },
    });
  });
});

describe("linking from other tools", () => {
  const ref = { tool: "pi-planning", id: "item-1" };
  let i = 0;
  const makeId = () => `id${++i}`;

  it("adds both sides and the edge, and Undo takes back only what it added", () => {
    seed([n("keep", "Payments")], [e("x", "keep", "keep2")]);
    const result = linkDependency({ from: "Checkout", to: "payments", sourceRef: ref }, makeId)!;
    expect(result.addedEdge).toBe(true);
    expect(result.addedNodes).toHaveLength(1); // "payments" matched the existing node
    expect(map().edges.find((x) => x.id === result.edgeId)).toMatchObject({
      to: "keep",
      kind: "needs",
      status: "open",
      sourceRef: ref,
    });
    expect(findLinkedEdge(map(), ref)?.id).toBe(result.edgeId);
    unlink(result);
    expect(map().nodes.map((x) => x.id)).toEqual(["keep"]);
    expect(map().edges.map((x) => x.id)).toEqual(["x"]);
  });

  it("reuses an identical open edge, finds it by its sides, and Undo leaves it alone", () => {
    seed([n("c", "Checkout"), n("p", "Payments")], [e("old", "c", "p")]);
    const result = linkDependency({ from: "Checkout", to: "Payments", sourceRef: ref }, makeId)!;
    expect(result).toEqual({ edgeId: "old", addedEdge: false, addedNodes: [] });
    expect(
      findLinkedEdge(
        map(),
        { tool: "scrum-of-scrums", id: "s" },
        { from: "checkout", to: "PAYMENTS" }
      )?.id
    ).toBe("old");
    unlink(result);
    expect(map().edges.map((x) => x.id)).toEqual(["old"]);
  });

  it("resolves on the map with a stamp, and reopening clears it", () => {
    seed([n("c"), n("p")], [e("old", "c", "p")]);
    setEdgeStatus("old", "resolved", new Date("2026-10-23T09:00:00Z"));
    expect(map().edges[0]).toMatchObject({
      status: "resolved",
      resolvedAt: "2026-10-23T09:00:00.000Z",
    });
    setEdgeStatus("old", "open");
    expect(map().edges[0].resolvedAt).toBeUndefined();
  });
});

describe("date labels", () => {
  it("reads YYYY-MM-DD as a local day", () => {
    expect(dayLabel("2026-11-02")).toBe("2 Nov");
    expect(dayLabel("2026-11-02", true)).toBe("2 Nov 2026");
    expect(dayLabel("not a date")).toBe("not a date");
    expect(dayFrom(new Date(2026, 9, 30), 3)).toBe("2026-11-02");
  });

  it("names the year of a day that isn't this year's", () => {
    expect(dayNear("2026-11-02", "2026-10-30")).toBe("2 Nov");
    expect(dayNear("2031-11-30", "2026-10-30")).toBe("30 Nov 2031");
    expect(dayNear("1990-11-02", "2026-10-30")).toBe("2 Nov 1990");
    const nodes = [n("a", "Checkout"), n("b", "Payments")];
    const old = e("x", "a", "b", "needs", { due: "1990-11-02" });
    expect(dependencyVerdict({ nodes, edges: [old] }, TODAY)).toContain("due 2 Nov 1990.");
    expect(graphTable(nodes, [old], TODAY).rows[0]).toContain("2 Nov 1990");
  });
});

/* ── The page ─────────────────────────────────────────────────────────── */

describe("Dependency Map page", () => {
  it("loads the example from the empty state and clears only example rows", () => {
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(map().nodes).toHaveLength(6);
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `^4 open dependencies \\(1 at risk\\), 1 overdue: Payments API → Checkout, due ${dayNear(
            dayFrom(new Date(), -3),
            dayFrom(new Date(), 0)
          )}\\. Check 1 date: Payments API → Checkout is due .+ but waits on Fraud scoring → Payments API, due .+\\.$`
        )
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: "Dependency graph" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Longest chain" }).children).toHaveLength(3);

    ws().upsertDependencyMap({ ...map(), nodes: [...map().nodes, n("mine", "Mine")] });
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(map().nodes.map((x) => x.id)).toEqual(["mine"]);
  });

  it("marks the date to check on its own row, and names the link due last", () => {
    seed(
      [n("a", "Auth"), n("p", "Profile"), n("app", "App")],
      [
        e("1", "a", "p", "blocks", { due: "2027-03-30" }),
        e("2", "p", "app", "blocks", { due: "2027-03-10" }),
      ]
    );
    renderMap();
    const rows = within(screen.getByRole("list", { name: "Dependencies" })).getAllByRole(
      "listitem"
    );
    expect(rows[1]).toHaveTextContent(
      "Check the date: it waits on Auth → Profile, due 30 Mar 2027"
    );
    expect(rows[0]).not.toHaveTextContent("Check the date");
    expect(shown.prompts).toContain(
      "- Profile → App is due 10 Mar 2027 but waits on Auth → Profile, due 30 Mar 2027"
    );
    expect(
      screen.getByText(/Last due date on the whole map: Auth → Profile, 30 Mar 2027\./)
    ).toBeInTheDocument();
    expect(screen.queryByText(/critical path/i)).not.toBeInTheDocument();
  });

  it("counts only valid edges and loads old status-less edges as open", () => {
    seed([n("a", "A"), n("b", "B")], [e("1", "a", "b"), e("dangling", "a", "gone")]);
    renderMap();
    expect(screen.getByText("Dependencies").closest("div")!.parentElement!).toHaveTextContent("1");
    const list = screen.getByRole("list", { name: "Dependencies" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Open")).toBeInTheDocument();
  });

  it("adds a node only once it has a name", () => {
    renderMap();
    const name = screen.getByLabelText(/^Name/);
    fireEvent.submit(name.closest("form")!);
    expect(map().nodes).toEqual([]);
    expect(screen.getByText("Name the team, service or deliverable.")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Checkout" } });
    fireEvent.change(screen.getByLabelText(/^Owning team/), { target: { value: "Web" } });
    fireEvent.submit(name.closest("form")!);
    expect(map().nodes).toMatchObject([{ label: "Checkout", team: "Web" }]);
  });

  it("adds a dependency only once a type is picked, open by default", () => {
    seed([n("a", "Checkout"), n("b", "Payments")]);
    renderMap();
    const from = screen.getByLabelText(/^From/);
    fireEvent.change(from, { target: { value: "a" } });
    fireEvent.change(screen.getByLabelText(/^To/), { target: { value: "b" } });
    fireEvent.submit(from.closest("form")!);
    expect(map().edges).toEqual([]);
    expect(screen.getByText("Pick a type.")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Type" })).getByRole("radio", { name: "needs" })
    );
    expect(screen.getByText("Reads: Checkout needs Payments.")).toBeInTheDocument();
    fireEvent.submit(from.closest("form")!);
    expect(map().edges).toMatchObject([{ from: "a", to: "b", kind: "needs", status: "open" }]);
  });

  it("edits a dependency in place: status, owner, due date and note", () => {
    seed([n("a", "Checkout"), n("b", "Payments")], [e("1", "a", "b")]);
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Edit Checkout needs Payments" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    fireEvent.click(within(editor).getByRole("radio", { name: "At risk" }));
    fireEvent.change(within(editor).getByLabelText(/^Owner/), { target: { value: "Ana" } });
    fireEvent.change(within(editor).getByLabelText(/^Due/), { target: { value: "2026-10-01" } });
    fireEvent.change(within(editor).getByLabelText(/^Note/), { target: { value: "API keys" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));
    expect(map().edges[0]).toMatchObject({
      status: "at-risk",
      owner: "Ana",
      due: "2026-10-01",
      note: "API keys",
    });
    const row = within(screen.getByRole("list", { name: "Dependencies" })).getByRole("listitem");
    expect(row).toHaveTextContent("At risk· overdue");
    expect(row).toHaveTextContent("Owner: Ana");
  });

  it("resolves and reopens from the list", () => {
    seed([n("a", "Checkout"), n("b", "Payments")], [e("1", "a", "b")]);
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Resolve Checkout needs Payments" }));
    expect(map().edges[0].status).toBe("resolved");
    expect(map().edges[0].resolvedAt).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reopen Checkout needs Payments" }));
    expect(map().edges[0]).toMatchObject({ status: "open" });
    expect(map().edges[0].resolvedAt).toBeUndefined();
  });

  it("gives the day a dependency was resolved on the reader's clock", async () => {
    await inZone("Africa/Cairo", () => {
      seed(
        [n("a", "Checkout"), n("b", "Payments")],
        [e("1", "a", "b", "needs", { status: "resolved", resolvedAt: CAIRO_NEW_YEAR })]
      );
      renderMap();
      expect(screen.getByText("Resolved 1 Jan 2027")).toBeInTheDocument();
    });
  });

  it("filters by status and overdue", () => {
    const past = dayFrom(new Date(), -2);
    seed(
      [n("a", "A"), n("b", "B"), n("c", "C")],
      [
        e("1", "a", "b", "needs", { due: past }),
        e("2", "a", "c", "needs", { status: "resolved" }),
        e("3", "b", "c", "needs", { status: "at-risk" }),
      ]
    );
    renderMap();
    const list = () =>
      within(screen.getByRole("list", { name: "Dependencies" })).getAllByRole("listitem");
    expect(list()).toHaveLength(3);
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Show dependencies" })).getByRole("radio", {
        name: "Resolved",
      })
    );
    expect(list()).toHaveLength(1);
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Show dependencies" })).getByRole("radio", {
        name: "All",
      })
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Overdue only" }));
    expect(list()).toHaveLength(1);
    expect(list()[0]).toHaveTextContent("A");
  });

  it("asks before removing a node with dependencies, then offers Undo for both", () => {
    seed(
      [n("a", "Checkout"), n("b", "Payments"), n("c", "Mobile")],
      [e("1", "a", "b"), e("2", "c", "b"), e("3", "c", "a")]
    );
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Remove node Payments" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Remove “Payments”?");
    expect(dialog).toHaveTextContent("Its 2 dependencies go with it.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove node" }));
    expect(map().nodes.map((x) => x.id)).toEqual(["a", "c"]);
    expect(map().edges.map((x) => x.id)).toEqual(["3"]);
    expect(lastToast()[0]).toBe("Removed “Payments”");
    undoLast();
    expect(map().nodes.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(map().edges.map((x) => x.id)).toEqual(["1", "2", "3"]);
  });

  it("removes a node without dependencies straight away, with Undo, and an edge with Undo", () => {
    seed([n("a", "Checkout"), n("b", "Payments"), n("z", "Lonely")], [e("1", "a", "b")]);
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Remove node Lonely" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(map().nodes).toHaveLength(2);
    undoLast();
    expect(map().nodes.map((x) => x.id)).toEqual(["a", "b", "z"]);

    fireEvent.click(
      screen.getByRole("button", { name: "Remove dependency Checkout needs Payments" })
    );
    expect(map().edges).toEqual([]);
    expect(lastToast()[0]).toBe("Removed “Checkout needs Payments”");
    undoLast();
    expect(map().edges.map((x) => x.id)).toEqual(["1"]);
  });

  it("renames a node in place and keeps the list order", () => {
    seed([n("a", "Checkout"), n("b", "Payments")]);
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Edit Checkout" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    const name = within(editor).getByLabelText(/^Name/);
    expect(name).toHaveFocus();
    fireEvent.change(name, { target: { value: "payments" } });
    fireEvent.submit(editor);
    expect(screen.getByText("“Payments” is already on the map.")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Web checkout" } });
    fireEvent.submit(editor);
    expect(map().nodes.map((x) => x.label)).toEqual(["Web checkout", "Payments"]);
  });
});

/* ── Review fixes ─────────────────────────────────────────────────────── */

describe("links never cross between the user's map and an example", () => {
  const ref = { tool: "pi-planning", id: "item-1" };

  it("never lands a real link on an example node, and keeps an example's links among its own", () => {
    seed(
      [n("example-dm-checkout", "Checkout"), n("example-dm-pay", "Payments")],
      [e("example-dm-e1", "example-dm-checkout", "example-dm-pay")]
    );
    const real = linkDependency({ from: "Checkout", to: "Payments", sourceRef: ref })!;
    expect(real.addedEdge).toBe(true);
    expect(real.addedNodes).toHaveLength(2);
    const edge = map().edges.find((x) => x.id === real.edgeId)!;
    expect([edge.from, edge.to].some((id) => id.startsWith("example-"))).toBe(false);

    const ex = linkDependency(
      { from: "Checkout", to: "Payments", sourceRef: { tool: "pi-planning", id: "example-pi-c5" } },
      undefined,
      "example-pi-map-"
    )!;
    // Neither the user's nodes nor the Dependency Map example's: its own, with its prefix.
    expect(ex.edgeId).toMatch(/^example-pi-map-/);
    expect(ex.addedNodes.every((id) => id.startsWith("example-pi-map-"))).toBe(true);
    expect(map().nodes).toHaveLength(6);
  });

  it("refuses a self-wait and writes nothing", () => {
    expect(linkDependency({ from: "Checkout", to: " checkout " })).toBeNull();
    expect(linkDependency({ from: "", to: "Payments" })).toBeNull();
    expect(map().nodes).toEqual([]);
  });
});

describe("finding the edge for a wait someone else drew", () => {
  const ref = { tool: "scrum-of-scrums", id: "s1" };
  const nodes = [n("c", "Checkout"), n("p", "Payments")];
  const sides = { from: "Checkout", to: "Payments" };

  it("reads blocks edges in delivery order", () => {
    // "Checkout blocks Payments": Payments waits, so it isn't Checkout's wait.
    expect(findLinkedEdge({ nodes, edges: [e("x", "c", "p", "blocks")] }, ref, sides)).toBe(
      undefined
    );
    expect(findLinkedEdge({ nodes, edges: [e("y", "p", "c", "blocks")] }, ref, sides)?.id).toBe(
      "y"
    );
  });

  it("ignores a dependency resolved before the item was raised; one resolved since wins", () => {
    const since = "2026-10-16T09:00:00.000Z";
    const old = e("old", "c", "p", "needs", {
      status: "resolved",
      resolvedAt: "2026-10-01T09:00:00.000Z",
    });
    expect(findLinkedEdge({ nodes, edges: [old] }, ref, { ...sides, since })).toBeUndefined();
    // With no `since`, a resolved edge never counts.
    expect(findLinkedEdge({ nodes, edges: [old] }, ref, sides)).toBeUndefined();
    const delivered = { ...old, id: "done", resolvedAt: "2026-10-20T09:00:00.000Z" };
    const newer = e("newer", "c", "p");
    expect(findLinkedEdge({ nodes, edges: [newer, delivered] }, ref, { ...sides, since })?.id).toBe(
      "done"
    );
    // A resolved edge with no date can't be placed.
    const undated = e("undated", "c", "p", "needs", { status: "resolved" });
    expect(findLinkedEdge({ nodes, edges: [undated] }, ref, { ...sides, since })).toBeUndefined();
  });

  it("only looks among the example's own nodes for an example item", () => {
    const graph = {
      nodes: [...nodes, n("example-sos-map-c", "Checkout"), n("example-sos-map-p", "Payments")],
      edges: [
        e("real", "c", "p"),
        e("example-sos-map-e", "example-sos-map-c", "example-sos-map-p"),
      ],
    };
    expect(findLinkedEdge(graph, ref, sides)?.id).toBe("real");
    expect(findLinkedEdge(graph, ref, sides, "example-sos-map-")?.id).toBe("example-sos-map-e");
  });
});

describe("releasing an edge another item still shows", () => {
  it("hands it to the heir instead of deleting it, and Undo hands it back", () => {
    const mine = { tool: "pi-planning", id: "d1" };
    const heir = { tool: "pi-planning", id: "d2" };
    seed(
      [n("c", "Checkout"), n("p", "Payments")],
      [e("shared", "c", "p", "needs", { sourceRef: mine }), e("alone", "p", "c", "informs")]
    );
    const released = releaseEdges(["shared", "alone"], (edge) =>
      edge.id === "shared" ? heir : undefined
    );
    expect(map().edges.map((x) => [x.id, x.sourceRef])).toEqual([["shared", heir]]);
    restoreReleased(released);
    expect(map().edges.map((x) => [x.id, x.sourceRef])).toEqual([
      ["shared", mine],
      ["alone", undefined],
    ]);
  });

  it("patches gaps on an edge, and replaces only the fields asked for", () => {
    seed([n("c"), n("p")], [e("1", "c", "p", "needs", { owner: "Ana", due: "2026-11-01" })]);
    patchEdge("1", { owner: "Sam", due: "2026-12-01", note: "Refunds" });
    expect(map().edges[0]).toMatchObject({ owner: "Ana", due: "2026-11-01", note: "Refunds" });
    patchEdge("1", { due: "2026-12-01" }, ["due"]);
    expect(map().edges[0].due).toBe("2026-12-01");
  });
});

describe("Dependency Map page, after review", () => {
  it("shows the example notice for example edges between the user's own nodes", () => {
    seed([n("a", "A"), n("b", "B")], [e("example-pi-map-9", "a", "b")]);
    renderMap();
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
  });

  it("clears the example with Undo when it takes dependencies of the user's own", () => {
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    const exampleNode = map().nodes[0].id;
    act(() =>
      ws().upsertDependencyMap({
        ...map(),
        nodes: [...map().nodes, n("mine", "Mine")],
        edges: [...map().edges, e("m1", "mine", exampleNode)],
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(map().nodes.map((x) => x.id)).toEqual(["mine"]);
    expect(map().edges).toEqual([]);
    expect(lastToast()[0]).toBe("Cleared the example");
    expect(lastToast()[1].description).toBe("and 1 dependency of yours drawn to it");
    act(() => undoLast());
    expect(map().nodes).toHaveLength(7);
    expect(map().edges.map((x) => x.id)).toContain("m1");

    // Nothing of the user's at stake: it just goes, with no toast.
    toastSpy.mockReset();
    act(() =>
      ws().upsertDependencyMap({ ...map(), edges: map().edges.filter((x) => x.id !== "m1") })
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(map().nodes.map((x) => x.id)).toEqual(["mine"]);
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("moves focus to the row that takes a removed one's place, else to the add form", () => {
    seed([n("a"), n("b"), n("c")], [e("ab", "a", "b"), e("bc", "b", "c")]);
    renderMap();
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    press("Remove dependency A needs B");
    expect(screen.getByRole("button", { name: "Remove dependency B needs C" })).toHaveFocus();
    press("Remove dependency B needs C");
    expect(screen.getByLabelText(/^From/)).toHaveFocus();
    press("Remove node C");
    expect(screen.getByRole("button", { name: "Remove node B" })).toHaveFocus();
    press("Remove node B");
    press("Remove node A");
    expect(screen.getByLabelText(/^Name/)).toHaveFocus();
  });

  it("keeps focus on the filters after Show all", () => {
    seed([n("a"), n("b")], [e("ab", "a", "b")]);
    renderMap();
    fireEvent.click(screen.getByRole("radio", { name: "Resolved" }));
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByRole("radio", { name: "All" })).toHaveFocus();
    expect(screen.getByRole("radio", { name: "All" })).toBeChecked();
  });

  it("puts focus back on the Edit button after saving or cancelling an edit", () => {
    seed([n("a", "Checkout"), n("b", "Payments")], [e("1", "a", "b")]);
    renderMap();
    fireEvent.click(screen.getByRole("button", { name: "Edit Checkout" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Save" }).closest("form")!, {
      key: "Escape",
    });
    expect(screen.getByRole("button", { name: "Edit Checkout" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Edit Checkout needs Payments" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    fireEvent.change(within(editor).getByLabelText(/^Note/), { target: { value: "Keys" } });
    fireEvent.submit(editor);
    expect(map().edges[0].note).toBe("Keys");
    expect(screen.getByRole("button", { name: "Edit Checkout needs Payments" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Edit Payments" })).toHaveFocus();
  });
});
