import { describe, expect, it } from "vitest";
import {
  BRANCH_COLORS,
  branchColors,
  branchDirection,
  hiddenTopics,
  mindMapEdges,
  withBranches,
} from "@/lib/whiteboard/mind-map-layout";
import {
  addTopic,
  foldTopic,
  moveTopic,
  promoteTopic,
  setMapDirection,
  switchSide,
  topicAdds,
  writeTopic,
  type NewTopic,
} from "@/app/(tools)/canvas/lib/mind-map-edit";
import type { WhiteboardMindMapNode } from "@/lib/stores/workspace-types";
import { isValidObject } from "@/lib/whiteboard/object-validator";

/**
 * What each change to a mind map saves (lib/mind-map-edit): the topic
 * changed, those the tidy-up moves, and nothing else.
 */

type Topic = WhiteboardMindMapNode;
const NOW = "2026-02-01T00:00:00.000Z";

function topic(id: string, parentNodeId?: string, extra: Partial<Topic> = {}): Topic {
  return {
    id,
    boardId: "b",
    type: "mindMapNode",
    x: 0,
    y: 0,
    w: 180,
    h: 56,
    z: 1,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    text: id,
    mindMapId: "m",
    ...(parentNodeId ? { parentNodeId } : {}),
    ...extra,
  };
}

/** `family` with what an edit saves written over it. */
const applied = (family: readonly Topic[], saved: readonly Topic[]) => {
  const next = new Map(family.map((n) => [n.id, n]));
  for (const n of saved) next.set(n.id, n);
  return Array.from(next.values());
};
const by = (nodes: readonly Topic[]) => Object.fromEntries(nodes.map((n) => [n.id, n]));
const make = (id: string) => (start: NewTopic) => topic(id, undefined, { version: 1, ...start });

/** A map grown one topic at a time, as Tab and Enter do. */
function grown(...steps: [from: string, kind: "child" | "sibling", id: string][]): Topic[] {
  let family = [topic("root", undefined, { x: 500, y: 300 })];
  for (const [from, kind, id] of steps) {
    family = applied(family, addTopic(family, from, kind, make(id), NOW)!.save);
  }
  return family;
}
const small = () =>
  grown(["root", "child", "a"], ["a", "sibling", "b"], ["b", "sibling", "c"], ["b", "child", "b1"]);

describe("adding topics", () => {
  it("stacks the root's topics to its right, the root staying where it is", () => {
    const n = by(small());
    expect([n.root.x, n.root.y]).toEqual([500, 300]);
    expect([n.a.x, n.b.x, n.c.x]).toEqual([744, 744, 744]);
    expect(n.a.y).toBeLessThan(n.b.y);
    expect(n.b.y).toBeLessThan(n.c.y);
    expect(n.b1.x).toBe(988);
  });

  it("puts a sibling right after the topic it came from, not last", () => {
    const family = small();
    const n = by(applied(family, addTopic(family, "a", "sibling", make("a2"), NOW)!.save));
    expect(n.a.y).toBeLessThan(n.a2.y);
    expect(n.a2.y).toBeLessThan(n.b.y);
  });

  it("gives each new branch its own colour, and the topics in it none of their own", () => {
    const n = by(small());
    expect([n.a.color, n.b.color, n.c.color]).toEqual(BRANCH_COLORS.slice(0, 3));
    expect(n.b1.color).toBeUndefined();
    expect(branchColors(small()).get("b1")).toBe(n.b.color);
  });

  it("opens a collapsed topic that gets a new one", () => {
    const family = small();
    const folded = applied(family, foldTopic(family, "b", true, NOW));
    expect(Array.from(hiddenTopics(folded).ids)).toEqual(["b1"]);
    const n = by(applied(folded, addTopic(folded, "b", "child", make("b2"), NOW)!.save));
    expect(n.b.collapsed).toBe(false);
    expect(n.b2.parentNodeId).toBe("b");
  });

  it("a topic added to the root's other side makes the map grow both ways", () => {
    const family = small();
    const added = addTopic(family, "root", "child", make("left"), NOW, "left")!;
    const n = by(applied(family, added.save));
    expect(n.root.layout).toBe("both");
    expect(n.left.side).toBe("left");
    expect(n.left.x + n.left.w).toBeLessThan(n.root.x);
    expect(n.a.x).toBeGreaterThan(n.root.x);
  });

  it("raises each saved topic's version once, and saves none that didn't change", () => {
    const family = small();
    const { save } = addTopic(family, "b1", "sibling", make("b2"), NOW)!;
    const was = by(family);
    for (const n of save) if (was[n.id]) expect(n.version).toBe(was[n.id].version + 1);
    expect(save.map((n) => n.id)).not.toContain("root");
  });
});

describe("the ways a map grows", () => {
  it("down puts the topics in a row under the root, in the same order", () => {
    const family = small();
    const n = by(applied(family, setMapDirection(family, "down", NOW)));
    expect(n.a.y).toBeGreaterThan(n.root.y + n.root.h);
    expect([n.b.y, n.c.y]).toEqual([n.a.y, n.a.y]);
    expect(n.a.x).toBeLessThan(n.b.x);
    expect(n.b.x).toBeLessThan(n.c.x);
    expect(n.b1.y).toBeGreaterThan(n.b.y + n.b.h);
  });

  it("left mirrors it", () => {
    const family = small();
    const n = by(applied(family, setMapDirection(family, "left", NOW)));
    expect(n.a.x + n.a.w).toBe(n.root.x - 64);
    expect(n.b1.x + n.b1.w).toBe(n.b.x - 64);
  });

  it("both ways splits the branches between the sides, and each grows outward", () => {
    const family = small();
    const nodes = applied(family, setMapDirection(family, "both", NOW));
    const n = by(nodes);
    const left = [n.a, n.b, n.c].filter((t) => t.x < n.root.x);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(3);
    const byId = new Map(nodes.map((t) => [t.id, t]));
    for (const t of left) expect(branchDirection(t, byId)).toBe("left");
  });

  it("picking the way it grows already saves nothing", () => {
    expect(setMapDirection(small(), "right", NOW)).toEqual([]);
  });

  it("no two topics overlap, whichever way", () => {
    for (const way of ["left", "both", "down"] as const) {
      const family = small();
      const nodes = applied(family, setMapDirection(family, way, NOW));
      for (const p of nodes) {
        for (const q of nodes) {
          if (p.id === q.id) continue;
          const apart =
            p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
          expect(apart, `${way}: ${p.id} over ${q.id}`).toBe(true);
        }
      }
    }
  });

  it("a way from a later version is kept, and lays out to the right", () => {
    const root = topic("root", undefined, { layout: "spiral" as Topic["layout"] });
    expect(isValidObject(root)).toBe(true);
    expect(branchDirection(root, new Map())).toBe("right");
  });
});

describe("moving topics", () => {
  it("promote puts a topic right after the one it hung from, with a colour of its own", () => {
    const family = small();
    const n = by(applied(family, promoteTopic(family, "b1", NOW)!));
    expect(n.b1.parentNodeId).toBe("root");
    expect(n.b1.y).toBeGreaterThan(n.b.y);
    expect(n.b1.y).toBeLessThan(n.c.y);
    expect(n.b1.color).toBe(BRANCH_COLORS[3]);
    expect(promoteTopic(family, "a", NOW)).toBeNull();
  });

  it("a branch moved under another takes that one's colour", () => {
    const family = small();
    const nodes = applied(family, moveTopic(family, "b", "a", NOW)!);
    const n = by(nodes);
    expect(n.b.parentNodeId).toBe("a");
    expect("color" in n.b).toBe(false);
    expect(branchColors(nodes).get("b1")).toBe(n.a.color);
    expect(n.b1.x).toBeGreaterThan(n.b.x);
  });

  it("never under itself, nor where it is already", () => {
    expect(moveTopic(small(), "b", "b1", NOW)).toBeNull();
    expect(moveTopic(small(), "b1", "b", NOW)).toBeNull();
  });

  it("dropped past the root, a branch changes sides only where the map has two", () => {
    const family = small();
    const across = (nodes: Topic[]) =>
      nodes.map((n) => (n.id === "a" ? { ...n, x: 100, side: undefined } : n));
    expect(switchSide(across(family), "a", NOW)).toBeNull();
    const both = across(applied(family, setMapDirection(family, "both", NOW)));
    expect(switchSide(both, "a", NOW)?.[0].side).toBe("left");
  });

  it("a topic is copied and deleted with its branch, but for what's locked", () => {
    const family = small();
    expect(withBranches(["b"], family)).toEqual(["b", "b1"]);
    const locked = family.map((n) => (n.id === "b1" ? { ...n, locked: true } : n));
    expect(withBranches(["b"], locked)).toEqual(["b"]);
  });
});

describe("what a topic shows", () => {
  it("collapsed, says how many it hides, and no line leads to them", () => {
    const family = small();
    const nodes = applied(family, foldTopic(family, "b", true, NOW));
    expect(hiddenTopics(nodes).counts.get("b")).toBe(1);
    expect(mindMapEdges(nodes).map((e) => e.id)).toEqual(["a", "b", "c"]);
    const open = applied(nodes, foldTopic(nodes, "b", false, NOW));
    expect(mindMapEdges(open)).toHaveLength(4);
  });

  it("the words written change it alone while its height holds", () => {
    const saved = writeTopic(small(), "b", "Budget", NOW);
    expect(saved.map((n) => [n.id, n.text])).toEqual([["b", "Budget"]]);
    expect(writeTopic(small(), "b", "b", NOW)).toEqual([]);
  });

  it("its + buttons follow the way its branch grows", () => {
    const right = new Map(small().map((n) => [n.id, n]));
    expect(Object.keys(topicAdds(right.get("root")!, right, false))).toEqual(["left", "right"]);
    expect(topicAdds(right.get("b")!, right, false)).toMatchObject({
      right: { kind: "child" },
      below: { kind: "sibling" },
    });
    const family = small();
    const down = new Map(
      applied(family, setMapDirection(family, "down", NOW)).map((n) => [n.id, n])
    );
    expect(topicAdds(down.get("b")!, down, false)).toMatchObject({
      below: { kind: "child" },
      right: { kind: "sibling" },
    });
    expect(topicAdds(down.get("b")!, down, true)).toMatchObject({ below: { kind: "child" } });
  });
});
