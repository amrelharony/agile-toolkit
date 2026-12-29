import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import type { DependencyEdge, DependencyNode } from "@/lib/stores/workspace-types";
import { layoutGraph } from "@/app/(tools)/dependency-map/graph";
import { DependencyGraph, stateOf, teamPaints } from "@/app/(tools)/dependency-map/graph-view";
import { ChainLink } from "@/app/(tools)/dependency-map/map-art";
import {
  NODE_H,
  NODE_W,
  cardAt,
  graphSize,
  laneAcross,
  portOffsets,
  routeEdges,
} from "@/app/(tools)/dependency-map/routes";

/** The drawn dependency graph: where its lines run, and what it marks. */

const TODAY = "2027-01-04";
const n = (id: string, team?: string): DependencyNode => ({ id, label: id, ...(team && { team }) });
const e = (
  from: string,
  to: string,
  kind: DependencyEdge["kind"] = "blocks",
  more: Partial<DependencyEdge> = {}
): DependencyEdge => ({ id: `${from}>${to}`, from, to, kind, status: "open", ...more });

const routes = (nodes: DependencyNode[], edges: DependencyEdge[]) => {
  const layout = layoutGraph(nodes, edges);
  return { layout, list: routeEdges(layout, edges) };
};

describe("the ways the arrows take", () => {
  it("shares arrows out over a card's side, and never past its corners", () => {
    expect(portOffsets(0)).toEqual([]);
    expect(portOffsets(1)).toEqual([0]);
    expect(portOffsets(2)).toEqual([-6.5, 6.5]);
    const many = portOffsets(40);
    expect(many).toHaveLength(40);
    expect(Math.max(...many)).toBeLessThan(NODE_H / 2);
    expect(Math.min(...many)).toBeGreaterThan(-NODE_H / 2);
  });

  it("goes straight on past a column where nothing is in the way, else through the nearest gap", () => {
    // Rows are 68 apart from 14 down: the first card is 14 to 62, the second 82 to 130.
    expect(laneAcross(106, 106, 1)).toBe(106);
    expect(laneAcross(38, 72, 2)).toBe(72);
    expect(laneAcross(38, 38, 1)).toBe(6);
    expect(laneAcross(106, 400, 2)).toBe(140);
    expect(laneAcross(50, 50, 0)).toBe(50);
  });

  it("runs from the side that delivers to the side that waits, whatever the kind", () => {
    const { layout, list } = routes([n("a"), n("b")], [e("a", "b"), e("b", "a", "needs")]);
    const [a, b] = [cardAt(layout, "a"), cardAt(layout, "b")];
    for (const r of list) {
      expect(r.d.startsWith(`M${a.x + NODE_W} `)).toBe(true);
      expect(r.tip[0]).toBeLessThan(b.x);
      expect(r.tip[0]).toBeGreaterThan(a.x + NODE_W);
      expect(Math.abs(r.tip[1] - (b.y + NODE_H / 2))).toBeLessThan(NODE_H / 2);
    }
    expect(list[0].tip[1]).not.toBe(list[1].tip[1]);
  });

  it("passes no card on the way: a long link takes a lane", () => {
    const { layout, list } = routes(
      [n("a"), n("b"), n("c")],
      [e("a", "b"), e("b", "c"), e("a", "c")]
    );
    const long = list[2];
    const b = cardAt(layout, "b");
    const lane = Number(new RegExp(`L${b.x + NODE_W} ([\\d.]+)`).exec(long.d)?.[1]);
    expect(lane < b.y || lane > b.y + NODE_H).toBe(true);
  });

  it("draws circles, neighbours in one column and an empty map without a stray number", () => {
    const ring = routes([n("a"), n("b"), n("c")], [e("a", "b"), e("b", "c"), e("c", "a")]);
    const stacked = routes([n("a"), n("b")], [e("a", "b", "informs"), e("b", "a", "informs")]);
    for (const r of [...ring.list, ...stacked.list]) {
      expect(`${r.d}${r.band}${r.tip}${r.mark}${r.angle}`).not.toMatch(/NaN|Infinity|undefined/);
    }
    expect(graphSize(layoutGraph([], []))).toEqual({ width: 28, height: 96 });
    expect(routeEdges(layoutGraph([], []), [])).toEqual([]);
  });
});

describe("what the graph marks", () => {
  it("gives every team its own paint until they run out", () => {
    const teams = Array.from({ length: 8 }, (_, i) => n(`${i}`, `Team ${i}`));
    const paints = teamPaints([...teams, n("x"), n("y", "Team 0")]);
    expect(paints.size).toBe(8);
    expect(new Set(Array.from(paints.values()).slice(0, 6)).size).toBe(6);
    expect(paints.get("Team 6")).toBe(paints.get("Team 0"));
  });

  it("reads a link's state: resolved, then late, then at risk", () => {
    const late = { due: "2027-01-01" };
    expect(stateOf(e("a", "b"), TODAY)).toBe("open");
    expect(stateOf(e("a", "b", "blocks", { status: "at-risk" }), TODAY)).toBe("at-risk");
    expect(stateOf(e("a", "b", "blocks", { status: "at-risk", ...late }), TODAY)).toBe("overdue");
    expect(stateOf(e("a", "b", "blocks", { status: "resolved", ...late }), TODAY)).toBe("resolved");
  });

  it("goes over the longest chain only, and over nothing without one", () => {
    const nodes = [n("a", "Web"), n("b"), n("c")];
    const edges = [e("a", "b"), e("a", "c")];
    const draw = (critical: string[], chain: string[]) =>
      render(
        <DependencyGraph
          nodes={nodes}
          edges={edges}
          today={TODAY}
          critical={new Set(critical)}
          chain={new Set(chain)}
        />
      ).container;
    const marker = (el: HTMLElement) => el.querySelectorAll("svg > g.ink-fill-warning > path");
    expect(marker(draw([], []))).toHaveLength(0);
    // Two cards and the link between them.
    expect(marker(draw(["a", "b"], ["a>b"]))).toHaveLength(3);
  });

  it("draws a late link of the chain snapped, one at risk cracked, and joins neighbours", () => {
    const link = (state: "open" | "at-risk" | "overdue", first: boolean, last: boolean) =>
      render(<ChainLink state={state} first={first} last={last} />).container;
    expect(link("open", true, true).querySelector("svg")).toBeNull();
    expect(link("overdue", true, true).querySelector('[data-link-mark="overdue"]')).not.toBeNull();
    expect(link("at-risk", true, true).querySelector('[data-link-mark="at-risk"]')).not.toBeNull();
    const joints = (el: HTMLElement) => el.querySelectorAll("[data-chain-link] > .ink-note").length;
    expect(joints(link("open", true, true))).toBe(1);
    expect(joints(link("open", false, false))).toBe(3);
  });
});
