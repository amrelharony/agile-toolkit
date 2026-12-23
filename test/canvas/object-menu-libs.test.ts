/**
 * The object menu's own moves (canvas round 2 PR 7): one step forward or
 * back (lib/z-step), Copy style and Paste style (lib/style-clip), and a
 * link's address (lib/object-link), which only ever opens http(s).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { stepZ } from "@/app/(tools)/canvas/lib/z-step";
import { selectionBox, turnedFrame } from "@/app/(tools)/canvas/lib/selection-box";
import { makeConnector } from "@/app/(tools)/canvas/lib/create-object";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { stylePatchFor, styleOf } from "@/app/(tools)/canvas/lib/style-clip";
import { objectLink, openWebLink, webLink } from "@/app/(tools)/canvas/lib/object-link";
import {
  cardFixture,
  embedFixture,
  freehandFixture,
  imageFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
} from "./object-fixtures";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("stepZ", () => {
  // a (z 1) under b (z 2) under c (z 3), all overlapping; far (z 4) apart.
  const a = stickyFixture({ id: "a", x: 0, y: 0, w: 100, h: 100, z: 1 });
  const b = stickyFixture({ id: "b", x: 50, y: 50, w: 100, h: 100, z: 2 });
  const c = stickyFixture({ id: "c", x: 60, y: 60, w: 100, h: 100, z: 3 });
  const far = stickyFixture({ id: "far", x: 900, y: 900, w: 50, h: 50, z: 4 });
  const all = [a, b, c, far];

  /** The ids bottom to top once `moves` are made, as the board draws them. */
  const stackAfter = (objects: WhiteboardObject[], moves: Map<string, number>) =>
    objects
      .map((o, i) => ({ id: o.id, z: moves.get(o.id) ?? o.z, i }))
      .sort((p, q) => p.z - q.z || p.i - q.i)
      .map((o) => o.id);

  it("moves one past the next object it overlaps, the z values dealt out again", () => {
    expect(stepZ(all, new Set(["a"]), 1)).toEqual(
      new Map([
        ["b", 1],
        ["a", 2],
      ])
    );
    expect(stepZ(all, new Set(["c"]), -1)).toEqual(
      new Map([
        ["c", 2],
        ["b", 3],
      ])
    );
  });

  it("skips what doesn't overlap: at the top of its pile, nothing changes", () => {
    expect(stepZ(all, new Set(["c"]), 1).size).toBe(0);
    expect(stepZ(all, new Set(["a"]), -1).size).toBe(0);
  });

  it("keeps the selected in their order: one never passes another", () => {
    const moved = stepZ(all, new Set(["a", "b"]), 1);
    // c goes under both; a stays under b; far isn't written.
    expect(stackAfter(all, moved).filter((id) => id !== "far")).toEqual(["c", "a", "b"]);
    expect(moved.has("far")).toBe(false);
  });

  // `low` (z 1) and `high` overlap; 59 others between them, apart.
  const apart = Array.from({ length: 59 }, (_, i) =>
    stickyFixture({ id: `m${i + 2}`, x: 1000 + i * 120, y: 0, w: 100, h: 100, z: i + 2 })
  );
  const low = stickyFixture({ id: "low", x: 0, y: 0, w: 100, h: 100, z: 1 });

  it("writes only what moves when what it passes is far along the stack", () => {
    const high = stickyFixture({ id: "high", x: 50, y: 50, w: 100, h: 100, z: 61 });
    const board = [low, ...apart, high];
    expect(stepZ(board, new Set(["low"]), 1)).toEqual(new Map([["low", 62]]));
    expect(stepZ(board, new Set(["high"]), -1)).toEqual(new Map([["high", 0]]));
  });

  it("in the middle of a packed stack too: what's level with it, apart, isn't moved", () => {
    // high sits at z 30, between m29 and m31.
    const high = stickyFixture({ id: "high", x: 50, y: 50, w: 100, h: 100, z: 30 });
    const board = [low, ...apart.filter((m) => m.z !== 30), high];
    const moved = stepZ(board, new Set(["low"]), 1);
    expect(moved).toEqual(new Map([["low", 31]]));
    const order = stackAfter(board, moved);
    expect(order.indexOf("low")).toBeGreaterThan(order.indexOf("high"));
  });

  it("moves on what overlaps it past where it lands, so only one step shows", () => {
    // over (z 3) overlaps low and sits just past high (z 2): it stays over low.
    const high = stickyFixture({ id: "high", x: 50, y: 50, w: 100, h: 100, z: 2 });
    const over = stickyFixture({ id: "over", x: 20, y: 20, w: 100, h: 100, z: 3 });
    const board = [low, high, over, ...apart.slice(2)];
    const moved = stepZ(board, new Set(["low"]), 1);
    expect(stackAfter(board, moved).filter((id) => !id.startsWith("m"))).toEqual([
      "high",
      "low",
      "over",
    ]);
    expect(Array.from(moved.keys()).some((id) => id.startsWith("m"))).toBe(false);
  });

  it("steps past one level with it (two peers took the top at once)", () => {
    const first = stickyFixture({ id: "first", x: 0, y: 0, w: 100, h: 100, z: 42 });
    const second = stickyFixture({ id: "second", x: 50, y: 50, w: 100, h: 100, z: 42 });
    const pair = [first, second];
    const up = stepZ(pair, new Set(["first"]), 1);
    expect(stackAfter(pair, up)).toEqual(["second", "first"]);
    const down = stepZ(pair, new Set(["second"]), -1);
    expect(stackAfter(pair, down)).toEqual(["second", "first"]);
  });
});

describe("turnedFrame", () => {
  const frame = { x: 0, y: 0, w: 200, h: 100 };
  const note = stickyFixture({ id: "t", ...frame });

  it("takes in the corners a turned object puts out of its own box", () => {
    expect(turnedFrame([note], frame)).toBe(frame);
    const turned = turnedFrame([{ ...note, rotation: 90 } as typeof note], frame);
    expect(turned.x).toBeCloseTo(50);
    expect(turned.y).toBeCloseTo(-50);
    expect(turned.w).toBeCloseTo(100);
    expect(turned.h).toBeCloseTo(200);
  });
});

describe("selectionBox", () => {
  const from = stickyFixture({ id: "from", x: 3000, y: 2000, w: 100, h: 100 });
  const to = stickyFixture({ id: "to", x: 3400, y: 2100, w: 100, h: 100 });
  const link = makeConnector({ boardId: "b", z: 3, id: "link" }, { fromId: "from", toId: "to" });
  const byId = new Map<string, WhiteboardObject>(
    [from, to, link].map((o) => [o.id, o] as [string, WhiteboardObject])
  );

  it("takes a connector as the objects it joins, not the board's origin it's stored at", () => {
    expect(selectionBox([link], byId)).toEqual({ x: 3000, y: 2000, w: 500, h: 200 });
    expect(selectionBox([from, link, to], byId)).toEqual({ x: 3000, y: 2000, w: 500, h: 200 });
  });

  it("gives a straight line a side to fit by", () => {
    const across = lineFixture("arrow", { x: 10, y: 50, w: 300, h: 0 });
    expect(selectionBox([across], byId)).toEqual({ x: 10, y: 49.5, w: 300, h: 1 });
  });

  it("is null for a connector whose ends have gone", () => {
    expect(selectionBox([link], new Map([["link", link]]))).toBeNull();
    expect(selectionBox([], byId)).toBeNull();
  });
});

describe("style-clip", () => {
  it("copies a kind's style fields, unset ones kept", () => {
    const note = stickyFixture({ color: "#bef264", textColor: "#111111", fontSize: 24 });
    expect(styleOf(note)).toEqual({
      type: "sticky",
      style: { color: "#bef264", textColor: "#111111", fontSize: 24, fontFamily: undefined },
    });
    expect(styleOf(imageFixture())).toBeNull();
  });

  it("puts every field on its own kind, and a shape's on another shape", () => {
    const from = shapeFixture("rect", {
      fill: "#ff0000",
      stroke: "transparent",
      contentColor: "#000000",
    });
    const to = shapeFixture("ellipse");
    expect(stylePatchFor(to, styleOf(from)!)).toMatchObject({
      fill: "#ff0000",
      stroke: "transparent",
      contentColor: "#000000",
    });
  });

  it("puts only what means the same across kinds", () => {
    const shape = shapeFixture("rect", { fill: "#ff0000", stroke: "#00ff00", strokeWidth: 6 });
    const line = lineFixture("arrow", { stroke: "#ffffff", strokeWidth: 2 });
    expect(stylePatchFor(line, styleOf(shape)!)).toEqual({ stroke: "#00ff00", strokeWidth: 6 });
    // A sticky's paper colour never becomes a text's ink.
    const note = stickyFixture({ color: "#bef264", fontSize: 30 });
    expect(stylePatchFor(textFixture({ fontSize: 16 }), styleOf(note)!)).toEqual({ fontSize: 30 });
    // No outline is a shape's own: a line with none would vanish.
    const bare = shapeFixture("rect", { stroke: "transparent", strokeWidth: 2 });
    expect(stylePatchFor(lineFixture("line", { strokeWidth: 2 }), styleOf(bare)!)).toBeNull();
  });

  it("carries a highlight's see-through ink to a pen stroke and back, never to a line", () => {
    const pen = freehandFixture({ id: "p", stroke: "#111111", strokeWidth: 3 });
    const mark = freehandFixture({ id: "h", stroke: "#facc15", strokeWidth: 20, opacity: 0.35 });
    expect(stylePatchFor(pen, styleOf(mark)!)).toEqual({
      stroke: "#facc15",
      strokeWidth: 20,
      opacity: 0.35,
    });
    // A pen stroke's opaque ink: the highlight's opacity goes (unset is opaque).
    const back = stylePatchFor(mark, styleOf(pen)!)!;
    expect(back).toEqual({ stroke: "#111111", strokeWidth: 3, opacity: undefined });
    expect(Object.prototype.hasOwnProperty.call(back, "opacity")).toBe(true);
    // A line takes the colour and width, but stays opaque.
    expect(stylePatchFor(lineFixture("line", { strokeWidth: 2 }), styleOf(mark)!)).toEqual({
      stroke: "#facc15",
      strokeWidth: 20,
    });
  });

  it("is null when nothing would change, or the kind takes no style", () => {
    const note = stickyFixture({ color: "#bef264" });
    expect(stylePatchFor(note, styleOf(note)!)).toBeNull();
    expect(stylePatchFor(imageFixture(), styleOf(note)!)).toBeNull();
  });
});

describe("object-link", () => {
  it("takes a whole http(s) address, as the browser parses it", () => {
    expect(webLink(" https://example.test/a b ")).toBeNull();
    expect(webLink("https://example.test/a")).toBe("https://example.test/a");
    expect(webLink("HTTP://Example.test")).toBe("http://example.test/");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://x.test",
      "not a link",
      "",
    ]) {
      expect(webLink(bad)).toBeNull();
    }
  });

  it("is an embed's page, a link card's description or a note's link", () => {
    expect(objectLink(embedFixture({ src: "https://video.test/v" }))).toBe("https://video.test/v");
    expect(objectLink(cardFixture({ description: "https://x.test/s" }))).toBe("https://x.test/s");
    expect(objectLink(cardFixture({ description: "Plain words" }))).toBeNull();
    // A note that is one, or has one in it (test/canvas/text-format).
    expect(objectLink(stickyFixture({ content: "https://x.test" }))).toBe("https://x.test/");
    expect(objectLink(stickyFixture({ content: "Plain words" }))).toBeNull();
  });

  it("opens in a new tab that can't reach back, and never a script", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openWebLink("javascript:alert(1)");
    expect(open).not.toHaveBeenCalled();
    openWebLink("https://x.test/s");
    expect(open).toHaveBeenCalledWith("https://x.test/s", "_blank", "noopener,noreferrer");
  });
});
