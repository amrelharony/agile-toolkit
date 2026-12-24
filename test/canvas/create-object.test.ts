import { describe, expect, it } from "vitest";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isValidObject, MAX_AUTHOR_NAME_LEN } from "@/lib/whiteboard/object-validator";
import { authorFields, authorName, withAuthor } from "@/lib/whiteboard/object-author";
import {
  asNewObject,
  makeCard,
  makeConnector,
  makeDragDraft,
  makeEmbed,
  makeForTool,
  makeFrame,
  makeFreehandDraft,
  makeLine,
  makeMindMapNode,
  makeShape,
  makeSticky,
  makeTable,
  makeText,
  makeTimer,
  makeVote,
  makeWidget,
  nextInBatch,
  objectBase,
  stampNewObjects,
  type CreateContext,
} from "@/app/(tools)/canvas/lib/create-object";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { DEFAULT_TOOL_STYLES, type ToolStyles } from "@/app/(tools)/canvas/lib/tool-styles";
import {
  STICKY_DEFAULT,
  SHAPE_DEFAULT,
  TEXT_DEFAULT_FONT_SIZE,
} from "@/app/(tools)/canvas/constants";
import { TOOL_CATALOG } from "@/app/(tools)/canvas/lib/tool-catalog";
import { stickyFixture } from "./object-fixtures";

/**
 * lib/create-object is the board's one way to make an object: every new
 * one starts at version 1, stamped with its maker, in its tool's style,
 * and every peer (an older client's validator included) takes it.
 */

const NOW = "2026-12-13T09:30:00.000Z";
const AUTHOR = { id: "user-1", name: "Mona Lisa" };
const ctx = (over: Partial<CreateContext> = {}): CreateContext => ({
  boardId: "b1",
  z: 7,
  author: AUTHOR,
  now: NOW,
  ...over,
});
const RECT = { x: 10, y: 20, w: 100, h: 80 };

describe("objectBase", () => {
  it("starts a new object at version 1, on its board and z, made now by its author", () => {
    const base = objectBase(ctx());
    expect(base).toMatchObject({
      boardId: "b1",
      version: 1,
      z: 7,
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: "user-1",
      createdByName: "Mona Lisa",
    });
    expect(base.id).toMatch(/^wb/);
    expect(objectBase(ctx()).id).not.toBe(base.id);
    expect(objectBase(ctx({ id: "given" })).id).toBe("given");
  });

  it("stamps no maker without an author", () => {
    const base = objectBase(ctx({ author: null }));
    expect(base).not.toHaveProperty("createdBy");
    expect(base).not.toHaveProperty("createdByName");
  });

  it("gives each object of a batch its own id and the next z", () => {
    const batch = [0, 1, 2].map((i) => objectBase(nextInBatch(ctx({ id: "x" }), i)));
    expect(batch.map((b) => b.z)).toEqual([7, 8, 9]);
    expect(new Set(batch.map((b) => b.id)).size).toBe(3);
  });
});

describe("the author's name on an object", () => {
  it("is one line, cut to 40 characters", () => {
    expect(authorName("  Mona \n  Lisa ")).toBe("Mona Lisa");
    const long = authorName("x".repeat(60));
    expect(long).toHaveLength(MAX_AUTHOR_NAME_LEN);
  });

  it("is left off for presence's Anonymous, a blank or hidden characters", () => {
    expect(authorName("Anonymous")).toBeUndefined();
    expect(authorName("   ")).toBeUndefined();
    expect(authorName("Mona‮evil")).toBeUndefined();
    expect(authorName(42)).toBeUndefined();
    expect(authorFields({ id: "u", name: "Anonymous" })).toEqual({ createdBy: "u" });
  });

  it("isn't stamped for an id no peer would take", () => {
    expect(authorFields({ id: "", name: "A" })).toEqual({});
    expect(authorFields({ id: "u".repeat(201), name: "A" })).toEqual({});
  });
});

describe("the validator and createdByName", () => {
  const sticky = (createdByName: unknown) =>
    ({ ...stickyFixture({ id: "s" }), createdByName }) as unknown;

  it("takes a name of up to 40 characters", () => {
    expect(isValidObject(sticky("Mona"))).toBe(true);
    expect(isValidObject(sticky("x".repeat(40)))).toBe(true);
    expect(isValidObject(stickyFixture({ id: "s" }))).toBe(true);
  });

  it("refuses a longer one, an empty one, a non-string or hidden characters", () => {
    expect(isValidObject(sticky("x".repeat(41)))).toBe(false);
    expect(isValidObject(sticky(""))).toBe(false);
    expect(isValidObject(sticky(7))).toBe(false);
    expect(isValidObject(sticky("Mona‮evil"))).toBe(false);
    expect(isValidObject(sticky("Mona\nLisa"))).toBe(false);
  });
});

describe("the builders", () => {
  it("make a sticky in the sticky's style", () => {
    const plain = makeSticky(ctx(), RECT);
    expect(plain).toMatchObject({ type: "sticky", ...RECT, content: "", color: "#fde68a" });
    expect(plain).not.toHaveProperty("fontSize");
    expect(plain).not.toHaveProperty("fontFamily");
    const styled = makeSticky(ctx(), RECT, {
      content: "Hi",
      style: { color: "#a5f3fc", fontSize: 28, fontFamily: "Georgia, serif" },
    });
    expect(styled).toMatchObject({
      content: "Hi",
      color: "#a5f3fc",
      fontSize: 28,
      fontFamily: "Georgia, serif",
    });
  });

  it("make a shape with its fill, or none, and dashed only when it is", () => {
    const plain = makeShape(ctx(), "ellipse", RECT);
    expect(plain).toMatchObject({
      type: "ellipse",
      stroke: "#94a3b8",
      strokeWidth: 1.5,
      fill: "rgba(148, 163, 184, 0.12)",
    });
    expect(plain).not.toHaveProperty("dashed");
    const bare = makeShape(ctx(), "rect", RECT, {
      fill: null,
      stroke: "#00f0ff",
      strokeWidth: 4,
      dashed: true,
    });
    expect(bare).not.toHaveProperty("fill");
    expect(bare).toMatchObject({ stroke: "#00f0ff", strokeWidth: 4, dashed: true });
  });

  it("make text at the bar's M size, on its own language's side", () => {
    expect(makeText(ctx(), RECT)).toMatchObject({
      type: "text",
      fontSize: TEXT_DEFAULT_FONT_SIZE,
      color: "#e5e7eb",
      content: "",
    });
    // Unset: an Arabic text starts on the right (text-direction.test).
    expect(makeText(ctx(), RECT)).not.toHaveProperty("align");
    expect(makeText(ctx(), RECT, { style: { color: "#fca5a5", fontSize: 40 } })).toMatchObject({
      fontSize: 40,
      color: "#fca5a5",
    });
  });

  it("start a line or arrow with no length, in the line's style", () => {
    const line = makeLine(
      ctx(),
      "arrow",
      { x: 5, y: 6 },
      {
        stroke: "#fbbf24",
        strokeWidth: 4,
        dashed: true,
      }
    );
    expect(line).toMatchObject({ type: "arrow", x: 5, y: 6, w: 0, h: 0, stroke: "#fbbf24" });
    expect(line.dashed).toBe(true);
    expect(makeLine(ctx(), "line", { x: 0, y: 0 })).not.toHaveProperty("dashed");
  });

  it("start a pen stroke with pressures only for a stylus", () => {
    const mouse = makeFreehandDraft(ctx(), { x: 1, y: 2 }, { color: "#00f0ff", width: 8 });
    expect(mouse).toMatchObject({ points: [1, 2], stroke: "#00f0ff", strokeWidth: 8 });
    expect(mouse).not.toHaveProperty("pressures");
    expect(makeFreehandDraft(ctx(), { x: 1, y: 2 }, undefined, 0.7).pressures).toEqual([0.7]);
  });

  it("make a card, leaving out the fields it isn't given", () => {
    const card = makeCard(ctx(), RECT, { title: "Ship it", assignee: undefined });
    expect(card).toMatchObject({ type: "card", title: "Ship it", color: "#00f0ff" });
    expect(Object.keys(card)).not.toContain("assignee");
    expect(Object.keys(card)).not.toContain("sourceRef");
    // A pasted link's card: its site as the title, the link under it.
    const link = makeCard(ctx(), RECT, {
      title: "example.com",
      description: "https://example.com/a",
    });
    expect(link).toMatchObject({ description: "https://example.com/a" });
    expect(isValidObject(link)).toBe(true);
  });

  it("make an embed of a link, which every peer takes", () => {
    const embed = makeEmbed(ctx(), RECT, "https://youtu.be/dQw4w9WgXcQ", "youtube");
    expect(embed).toMatchObject({
      type: "embed",
      src: "https://youtu.be/dQw4w9WgXcQ",
      kind: "youtube",
      version: 1,
      createdBy: "user-1",
      ...RECT,
    });
    expect(isValidObject(embed)).toBe(true);
  });

  it("make a mind map's root its own map, and a child its parent's", () => {
    const root = makeMindMapNode(ctx(), { x: 0, y: 0 });
    expect(root.mindMapId).toBe(root.id);
    expect(root).not.toHaveProperty("parentNodeId");
    const child = makeMindMapNode(
      ctx(),
      { x: 0, y: 0 },
      {
        parentNodeId: root.id,
        mindMapId: root.id,
      }
    );
    expect(child).toMatchObject({ parentNodeId: root.id, mindMapId: root.id });
  });

  it("make a diagram shape of the picked kind, or a database", () => {
    expect(
      makeWidget(ctx(), "diagramShape", { x: 0, y: 0 }, { diagramKind: "cloud" })
    ).toMatchObject({ kind: "cloud" });
    expect(
      makeWidget(ctx(), "diagramShape", { x: 0, y: 0 }, { diagramKind: "nope" })
    ).toMatchObject({ kind: "database" });
  });

  it("make the connector the Connector tool always made", () => {
    const made = makeConnector(ctx({ id: "c1", author: null }), { fromId: "a", toId: "b" });
    expect(made).toEqual(
      newConnector({ id: "c1", boardId: "b1", fromId: "a", toId: "b", z: 7, now: NOW })
    );
    expect(makeConnector(ctx(), { fromId: "a", toId: "b" }).createdBy).toBe("user-1");
  });

  it("make a template's tinted frame and its centred heading", () => {
    expect(makeFrame(ctx(), RECT, "Glad", "#00ff8826")).toMatchObject({
      label: "Glad",
      fill: "#00ff8826",
    });
    expect(makeFrame(ctx(), RECT)).not.toHaveProperty("fill");
    expect(makeText(ctx(), RECT, { content: "Retro", align: "center" })).toMatchObject({
      content: "Retro",
      align: "center",
    });
  });

  it("make a stopped timer of any length, the Timer tool's when left to its defaults", () => {
    const at = { x: 100, y: 100 };
    const writing = makeTimer(ctx(), at, { durationSec: 600, label: "Writing time" });
    expect(writing).toMatchObject({
      type: "timer",
      x: 10,
      y: 35,
      w: 180,
      h: 130,
      durationSec: 600,
      remainingSec: 600,
      running: false,
      label: "Writing time",
      createdBy: "user-1",
    });
    expect(isValidObject(writing)).toBe(true);
    expect(makeTimer(ctx({ id: "t" }), at)).toEqual(makeWidget(ctx({ id: "t" }), "timer", at));
  });

  it("make a vote with its own question and scale, the Vote tool's when left to its defaults", () => {
    const at = { x: 0, y: 0 };
    const vote = makeVote(ctx(), at, { question: "Confident?", options: ["1", "2", "3"] });
    expect(vote).toMatchObject({
      type: "voting",
      question: "Confident?",
      options: ["1", "2", "3"],
      votes: {},
      revealed: false,
    });
    expect(isValidObject(vote)).toBe(true);
    expect(makeVote(ctx({ id: "v" }), at)).toEqual(makeWidget(ctx({ id: "v" }), "voting", at));
  });

  it("make a table with a header, every row as wide as the widest", () => {
    const table = makeTable(ctx(), RECT, [["Name", "Days"], ["Ada"], []]);
    expect(table).toMatchObject({
      type: "table",
      headerRow: true,
      rows: [
        ["Name", "Days"],
        ["Ada", ""],
        ["", ""],
      ],
    });
    expect(isValidObject(table)).toBe(true);
  });
});

describe("makeForTool: a click with a tool", () => {
  const at = { x: 400, y: 300 };

  it("centres the object on the click, at the tool's default size", () => {
    expect(makeForTool(ctx(), "sticky", at)).toMatchObject({
      x: 400 - STICKY_DEFAULT.w / 2,
      y: 300 - STICKY_DEFAULT.h / 2,
      w: STICKY_DEFAULT.w,
      h: STICKY_DEFAULT.h,
    });
    expect(makeForTool(ctx(), "rect", at)).toMatchObject({
      w: SHAPE_DEFAULT.w,
      h: SHAPE_DEFAULT.h,
    });
    // Text starts at the click, on its line, empty and ready to type in.
    expect(makeForTool(ctx(), "text", at)).toMatchObject({
      x: 400,
      y: 285,
      h: 30,
      autoWidth: true,
      content: "",
    });
  });

  it("uses the tools' remembered styles", () => {
    const styles: ToolStyles = {
      ...DEFAULT_TOOL_STYLES,
      sticky: { color: "#fbcfe8", fontSize: 14 },
      shape: { fill: null, stroke: "#fca5a5", strokeWidth: 3, dashed: true },
      text: { color: "#00f0ff", fontSize: 28 },
    };
    expect(makeForTool(ctx(), "sticky", at, styles)).toMatchObject({
      color: "#fbcfe8",
      fontSize: 14,
    });
    expect(makeForTool(ctx(), "diamond", at, styles)).toMatchObject({
      stroke: "#fca5a5",
      dashed: true,
    });
    expect(makeForTool(ctx(), "text", at, styles)).toMatchObject({
      color: "#00f0ff",
      fontSize: 28,
    });
  });

  it("places nothing for a tool that draws, picks or comments", () => {
    for (const tool of [
      "select",
      "hand",
      "line",
      "arrow",
      "freehand",
      "connector",
      "comment",
    ] as const) {
      expect(makeForTool(ctx(), tool, at), tool).toBeNull();
    }
  });

  it("makes an object every peer takes, for every tool that places one", () => {
    for (const def of TOOL_CATALOG) {
      const made = makeForTool(ctx(), def.id, at);
      if (made) expect(isValidObject(made), def.id).toBe(true);
    }
  });

  it("starts a drag's draft with no size, in the tool's style", () => {
    const draft = makeDragDraft(ctx(), "sticky", at, {
      ...DEFAULT_TOOL_STYLES,
      sticky: { color: "#bef264" },
    });
    expect(draft).toMatchObject({ type: "sticky", x: 400, y: 300, w: 0, h: 0, color: "#bef264" });
    expect(makeDragDraft(ctx(), "frame", at)).toMatchObject({ type: "frame", label: "Frame" });
  });
});

describe("a copy as a new object", () => {
  const original = {
    ...stickyFixture({ id: "orig", version: 9 }),
    createdBy: "someone-else",
    createdByName: "Someone",
    updatedBy: "someone-else",
  } as WhiteboardObject;

  it("is the placer's, at version 1, with the new id, board, z and time", () => {
    const copy = asNewObject(original, ctx({ id: "copy", boardId: "b2", z: 3 }));
    expect(copy).toMatchObject({
      id: "copy",
      boardId: "b2",
      z: 3,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: "user-1",
      createdByName: "Mona Lisa",
    });
    expect(copy).not.toHaveProperty("updatedBy");
  });

  it("drops the original's maker when there's no author (withAuthor)", () => {
    const copy = withAuthor(original, null);
    expect(copy).not.toHaveProperty("createdBy");
    expect(copy).not.toHaveProperty("createdByName");
    expect(copy).not.toHaveProperty("updatedBy");
  });

  it("stamps an import's new objects, and keeps the maker of one it updates in place", () => {
    const onBoard = new Map<string, WhiteboardObject>([["orig", original]]);
    const fresh = stickyFixture({ id: "fresh" });
    const [again, made] = stampNewObjects([{ ...original, version: 10 }, fresh], AUTHOR, onBoard);
    expect(again).toMatchObject({ createdBy: "someone-else", createdByName: "Someone" });
    expect(again).not.toHaveProperty("updatedBy");
    expect(made).toMatchObject({ createdBy: "user-1", createdByName: "Mona Lisa" });
  });
});
