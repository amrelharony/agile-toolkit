/**
 * The object menu's own moves (canvas round 2 PR 7): one step forward or
 * back (lib/z-step), Copy style and Paste style (lib/style-clip), and a
 * link's address (lib/object-link), which only ever opens http(s).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { stepZ } from "@/app/(tools)/canvas/lib/z-step";
import { stylePatchFor, styleOf } from "@/app/(tools)/canvas/lib/style-clip";
import { objectLink, openWebLink, webLink } from "@/app/(tools)/canvas/lib/object-link";
import {
  cardFixture,
  embedFixture,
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
    // c goes under both; a stays under b.
    expect(moved.get("c")).toBe(1);
    expect(moved.get("a")).toBe(2);
    expect(moved.get("b")).toBe(3);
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

  it("is an embed's page or a link card's description", () => {
    expect(objectLink(embedFixture({ src: "https://video.test/v" }))).toBe("https://video.test/v");
    expect(objectLink(cardFixture({ description: "https://x.test/s" }))).toBe("https://x.test/s");
    expect(objectLink(cardFixture({ description: "Plain words" }))).toBeNull();
    expect(objectLink(stickyFixture({ content: "https://x.test" }))).toBeNull();
  });

  it("opens in a new tab that can't reach back, and never a script", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openWebLink("javascript:alert(1)");
    expect(open).not.toHaveBeenCalled();
    openWebLink("https://x.test/s");
    expect(open).toHaveBeenCalledWith("https://x.test/s", "_blank", "noopener,noreferrer");
  });
});
