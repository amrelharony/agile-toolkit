/**
 * The exports written from the board's data: the SVG, the PowerPoint file,
 * whose picture is the same drawing, and the CSV.
 */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBoardExport } from "@/app/(tools)/canvas/hooks/use-board-export";
import { getBoardNote, noteFits } from "@/app/(tools)/canvas/lib/board-note";
import type { BoardExportFormat } from "@/app/(tools)/canvas/lib/export-formats";
import type { ExportScope } from "@/app/(tools)/canvas/lib/export-area";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { penDashes } from "@/app/(tools)/canvas/lib/object-ink";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportPptx, exportSvg } from "@/lib/whiteboard/export";
import {
  cardFixture,
  diagramShapeFixture,
  embedFixture,
  frameFixture,
  kanbanFixture,
  lineFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  tableFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";

const BOARD = { id: "board-drawn", name: "Checkout" } as never;

let href = "";
let blob: Blob | null = null;
beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    href = this.href;
  });
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    blob = b as Blob;
    return "blob:slide";
  });
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

/** The SVG file's markup. */
function svgOf(objects: WhiteboardObject[]): string {
  exportSvg(BOARD, objects);
  return decodeURIComponent(href);
}

/** The picture inside the PowerPoint file. */
async function slideOf(objects: WhiteboardObject[]): Promise<string> {
  exportPptx(BOARD, objects);
  return slideSaved();
}

/** The picture inside the PowerPoint file saved last. */
async function slideSaved(): Promise<string> {
  const html = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob!);
  });
  return decodeURIComponent(html.match(/<img src="([^"]+)"/)![1]);
}

/** What a pick in the Export menu does. */
function exportFrom(objects: WhiteboardObject[], format: BoardExportFormat, scope?: ExportScope) {
  const { result } = renderHook(() =>
    useBoardExport({
      board: BOARD,
      objects,
      comments: [],
      viewportSize: { w: 1000, h: 800 },
      viewportRef: { current: null },
    })
  );
  result.current(format, scope);
}

const size = (svg: string) => svg.match(/<svg [^>]*?width="([\d.]+)" height="([\d.]+)"/)!.slice(1);

describe("the size of the drawing", () => {
  const a = stickyFixture({ id: "a", x: 3000, y: 2000 });
  const b = stickyFixture({ id: "b", x: 3400, y: 2000 });
  const wire = newConnector({ id: "wire", boardId: a.boardId, fromId: "a", toId: "b", z: 3 });

  it("is cut to the notes, joined by a connector or not", async () => {
    expect(size(svgOf([a, b]))).toEqual(["800", "600"]);
    expect(size(svgOf([a, b, wire]))).toEqual(["800", "600"]);
    expect(size(await slideOf([a, b, wire]))).toEqual(["800", "600"]);
    // Drawn all the same.
    expect(svgOf([a, b, wire])).toMatch(/<path d="M/);
  });

  it("has room for a connector whose middle was dragged away from the notes", async () => {
    // Up, over the notes' top: the drawing starts 40 px over its middle.
    // (Its line stops inside its head, so without one here: the whole wire.)
    for (const routing of ["straight", "curved"] as const) {
      const bowed: WhiteboardObject = { ...wire, routing, bend: -300, arrowEnd: false };
      for (const svg of [svgOf([a, b, bowed]), await slideOf([a, b, bowed])]) {
        const [from, ...rest] = svg
          .match(/<path d="([^"]+)"/)![1]
          .match(/-?[\d.]+/g)!
          .map(Number);
        const ys = [from, ...rest].filter((_, i) => i % 2 === 1);
        expect((ys[0] + 3 * ys[1] + 3 * ys[2] + ys[3]) / 8).toBe(40);
      }
    }
  });

  it("is a page of its usual size with a connector alone", async () => {
    expect(size(svgOf([wire]))).toEqual(["800", "600"]);
    expect(size(await slideOf([wire]))).toEqual(["800", "600"]);
  });
});

describe("the CSV's frame column", () => {
  const box = { w: 100, h: 100, y: 100 };
  const frame = frameFixture({ id: "f", label: "What went wrong", x: 0, y: 0, w: 400, h: 300 });
  // Drawn round notes that were there already: they have no frameId.
  const slow = stickyFixture({ ...box, id: "slow", x: 50, content: "Deploys are slow" });
  const moved = stickyFixture({ ...box, id: "moved", x: 900, content: "Tests", frameId: "f" });
  const blocks = lineFixture("arrow", { ...box, id: "blocks", x: 200, h: 0, label: "blocks" });
  const kanban = kanbanFixture({ id: "k", label: "Sprint", x: 0, y: 1000, w: 300, h: 400 });
  const doing = cardFixture({ ...box, id: "doing", x: 110, w: 80, y: 1100, title: "Fix it" });
  const board = [frame, slow, moved, blocks, kanban, doing];

  /** Each row's frame, by its id, from the file the Export menu saves. */
  const framesOf = (scope?: ExportScope) => {
    exportFrom(board, "csv", scope);
    const rows = decodeURIComponent(href).split("\r\n").slice(1);
    return Object.fromEntries(
      rows.map((row) => row.match(/^"([^"]*)",\w+,"([^"]*)"/)!.slice(1) as [string, string])
    );
  };

  it("names the frame drawn round a note, or the kanban's column, as the board's list does", () => {
    expect(framesOf()).toMatchObject({
      slow: "What went wrong",
      blocks: "What went wrong",
      doing: "Sprint: doing",
    });
  });

  it("is empty for a note that was moved out of its frame", () => {
    expect(framesOf().moved).toBe("");
  });

  it("names it for a selection exported without the frame", () => {
    expect(framesOf({ kind: "objects", ids: ["slow"] })).toEqual({ slow: "What went wrong" });
  });
});

describe("a pick drawn without the rest of the board", () => {
  const pick = (...ids: string[]): ExportScope => ({ kind: "objects", ids });
  /** The SVG and the PowerPoint file's picture that the Export menu saves. */
  const drawn = async (objects: WhiteboardObject[], scope: ExportScope) => {
    exportFrom(objects, "svg", scope);
    const svg = decodeURIComponent(href);
    exportFrom(objects, "pptx", scope);
    return [svg, await slideSaved()];
  };

  it("a card still has its column's name", async () => {
    // A column named in Arabic: its key says only "column".
    const kanban = kanbanFixture({
      ...{ id: "k", x: 0, y: 0, w: 300, h: 400, label: "Sprint" },
      ...{ columns: ["column", "column-2"], columnLabels: ["قيد التنفيذ", "تم"] },
    });
    const card = cardFixture({ id: "c", x: 20, y: 60, w: 100, h: 60, status: "column" });
    for (const svg of await drawn([kanban, card], pick("c"))) {
      expect(svg).toContain("قيد التنفيذ");
      // The kanban itself isn't in it.
      expect(svg).not.toContain("Sprint");
    }
  });

  it("a mind map's topics keep their branch's colour, and say how many they hide", async () => {
    const at = (id: string, x: number, parentNodeId?: string) => ({
      ...{ id, x, y: 0, w: 140, h: 48, text: id, color: undefined, parentNodeId },
    });
    const root = mindMapNodeFixture(at("root", 0));
    const branch = mindMapNodeFixture({ ...at("branch", 240, "root"), color: "#34d399" });
    const twig = mindMapNodeFixture(at("twig", 480, "branch"));
    const leaf = mindMapNodeFixture(at("leaf", 720, "twig"));
    for (const svg of await drawn([root, branch, twig, leaf], pick("twig", "leaf"))) {
      expect(svg).toMatch(/<path d="M[^"]*" transform="[^"]*" fill="#34d399" stroke="#34d399"/);
    }
    const folded = [root, branch, { ...twig, collapsed: true }, leaf];
    for (const svg of await drawn(folded, pick("twig"))) expect(svg).toMatch(/>1<\/tspan>/);
  });
});

describe("what the drawing has of the board", () => {
  /** Each line of words, with where it starts, and nothing of the markup round them. */
  const linesOf = (svg: string) =>
    Array.from(svg.matchAll(/<tspan x="([-\d.]+)" y="([-\d.]+)">([^<]*)<\/tspan>/g), (m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
      words: m[3],
    })).filter((l) => l.words !== "");
  const wordsOf = (svg: string) => linesOf(svg).map((l) => l.words);

  it("a shape's words, in its own ink, in the SVG and in the PowerPoint file", async () => {
    const objects = [
      shapeFixture("rect", { id: "r", content: "Pay by card", contentColor: "#ff0088" }),
      shapeFixture("diamond", { id: "d", x: 400, content: "In stock?" }),
      shapeFixture("ellipse", { id: "e", x: 700, content: "Start" }),
      shapeFixture("triangle", { id: "t", x: 1000, content: "Mind out" }),
      shapeFixture("rect", { id: "s", x: 1300, variant: "star", content: "Best" }),
    ];
    for (const svg of [svgOf(objects), await slideOf(objects)]) {
      const words = wordsOf(svg).join(" ");
      for (const said of ["Pay by card", "In stock?", "Start", "Mind out", "Best"]) {
        expect(words).toContain(said);
      }
      expect(svg).toMatch(/<text [^>]*fill="#ff0088"/);
    }
  });

  it("a note's words as SVG text, which PowerPoint and design apps draw, all inside it", () => {
    const content = `<p>${"Every word of a long note. ".repeat(20).trim()}</p><p>The end</p>`;
    const svg = svgOf([stickyFixture({ x: 0, y: 0, w: 200, h: 200, content })]);
    expect(svg).not.toContain("foreignObject");
    const lines = linesOf(svg);
    expect(lines[lines.length - 1].words).toBe("The end");
    expect(lines.filter((l) => l.words.includes("note.")).length).toBeGreaterThan(5);
    expect(Math.max(...lines.map((l) => l.y))).toBeLessThan(240);
  });

  it.each([undefined, ""])("a note without a colour (%j) see-through, not black", (color) => {
    const svg = svgOf([stickyFixture({ x: 0, y: 0, w: 200, h: 200, color, content: "Ship it" })]);
    const looks = Array.from(svg.matchAll(/<path ([^>]*)>/g), (m) => m[1]);
    expect(looks.length).toBeGreaterThan(0);
    // Its outline and no more, a shadow neither: that would show through it.
    for (const look of looks) expect(look).toContain('fill="none"');
    expect(wordsOf(svg)).toEqual(["Ship it"]);
  });

  it("a shape's words as they were typed, a tag among them too, and a line each", () => {
    const svg = svgOf([shapeFixture("rect", { w: 400, content: "<b> is bold\nR&D" })]);
    expect(wordsOf(svg)).toEqual(["&lt;b&gt; is bold", "R&amp;D"]);
  });

  it("long words inside the shape: broken into lines about as wide as it is", () => {
    const content = "Approve the order before it goes to the warehouse in Alexandria";
    const svg = svgOf([shapeFixture("rect", { x: 0, y: 0, w: 160, h: 160, content })]);
    const lines = linesOf(svg);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.map((l) => l.words).join(" ")).toBe(content);
    // In the middle of the box, which starts 40 px in.
    for (const l of lines) expect(l.x).toBe(120);
    expect(Math.abs((lines[0].y + lines[lines.length - 1].y) / 2 - 120)).toBeLessThan(10);
    const one = wordsOf(svgOf([shapeFixture("rect", { w: 120, content: "x".repeat(60) })]));
    expect(one.length).toBeGreaterThan(1);
    expect(one.join("")).toBe("x".repeat(60));
  });

  it("a dashed shape's dashes", () => {
    const dashes = (dashed: boolean) =>
      svgOf([shapeFixture("ellipse", { dashed, strokeWidth: 2 })]).match(
        /<path [^>]*stroke-dasharray="([^"]*)"/
      )?.[1];
    expect(dashes(true)).toBe(penDashes(2));
    expect(dashes(false)).toBeUndefined();
  });

  it("a table: every cell in its own column and row, coloured as it is", () => {
    const rows = [
      ["Risk", "Owner"],
      ["Late", "Sam"],
    ];
    const cellColors = [
      ["", ""],
      ["", "#fde68a"],
    ];
    const table = tableFixture({ x: 0, y: 0, w: 400, h: 100, rows, cellColors });
    const svg = svgOf([{ ...table, columnFractions: [0.25, 0.75] } as WhiteboardObject]);
    const [risk, owner, late, sam] = linesOf(svg);
    expect([risk, owner, late, sam].map((l) => l.words)).toEqual(["Risk", "Owner", "Late", "Sam"]);
    expect([risk.x, owner.x]).toEqual([46, 146]);
    expect([late.x, sam.x]).toEqual([46, 146]);
    expect(owner.y).toBe(risk.y);
    expect(late.y - risk.y).toBe(50);
    expect(svg).toMatch(/<rect x="140" y="90" width="300" height="50" fill="#fde68a"/);
  });

  it("a table with more rows than its box shows: all of them, inside it", () => {
    const rows = Array.from({ length: 40 }, (_, i) => [`Row ${i}`, "Two words"]);
    const lines = linesOf(svgOf([tableFixture({ x: 0, y: 0, w: 300, h: 320, rows })]));
    expect(lines).toHaveLength(80);
    expect(Math.max(...lines.map((l) => l.y))).toBeLessThan(360);
  });

  /** Each line of words, the way it reads, and where it starts. */
  const readingOf = (svg: string) =>
    Array.from(svg.matchAll(/<text ([^>]*)>(.*?)<\/text>/g)).flatMap(([, look, lines]) =>
      Array.from(lines.matchAll(/<tspan x="([\d.]+)"[^>]*>([^<]*)</g), ([, x, words]) => [
        words,
        look.includes('direction="rtl"') ? "from the right" : "from the left",
        Number(x),
      ])
    );

  it("an Arabic cell from the right", () => {
    const rows = [["مرحبا", "Hello"]];
    expect(readingOf(svgOf([tableFixture({ x: 0, y: 0, w: 400, h: 60, rows })]))).toEqual([
      ["مرحبا", "from the right", 234],
      ["Hello", "from the left", 246],
    ]);
  });

  it("an Arabic line with English words in it, in the order it is read, and each line on its side", () => {
    const content = "<p>أضف زر الدفع في صفحة Checkout ثم Safari</p><p>Then ship it.</p>";
    const svg = svgOf([
      stickyFixture({ id: "n", x: 0, y: 0, w: 200, h: 200, content, fontSize: 14 }),
      shapeFixture("rect", { id: "r", x: 300, y: 0, w: 200, h: 100, content: "أضف Login!" }),
    ]);
    // The second line starts with an English word, and is still the Arabic one's.
    expect(readingOf(svg)).toEqual([
      ["أضف زر الدفع في صفحة", "from the right", 230],
      ["Checkout ثم Safari", "from the right", 230],
      ["Then ship it.", "from the left", 50],
      ["أضف Login!", "from the right", 440],
    ]);
    expect(svg).toMatch(/<tspan [^>]*style="unicode-bidi:isolate">Checkout/);
  });

  it("a card's Arabic name, with the points after it left out of it", () => {
    const svg = svgOf([
      cardFixture({ title: "Pay", assignee: "منى", points: 5, status: undefined }),
    ]);
    expect(svg).toContain(">@منى\u200e · 5pt<");
  });

  it("a name on one line no longer than its box, a frame's over it as on the board", async () => {
    const long = "Everything the whole team said went well in the sprint ".repeat(4);
    const box = { x: 0, y: 0, w: 200, h: 200 };
    const objects = [
      frameFixture({ ...box, id: "f", label: `Frame ${long}` }),
      frameFixture({ ...box, id: "short", x: 300, label: "What next" }),
      kanbanFixture({
        ...box,
        id: "k",
        y: 300,
        label: `Kanban ${long}`,
        columns: ["a", "b"],
        columnLabels: [long, long],
      }),
      timerFixture({ ...box, id: "t", y: 600, label: `Timer ${long}` }),
    ];
    for (const svg of [svgOf(objects), await slideOf(objects)]) {
      const names = Array.from(
        svg.matchAll(/<text x="[\d.]+" y="([\d.]+)" font-size="(\d+)"[^>]*>([^<]*[a-zA-Z][^<]*)</g),
        ([, y, size, words]) => ({ y: Number(y), size: Number(size), words })
      );
      expect(names).toHaveLength(6);
      for (const { size, words } of names) {
        // A letter is about half as wide as it's tall.
        expect(words.length * size * 0.5).toBeLessThan(200);
        expect(words === "What next" || words.endsWith("…")).toBe(true);
      }
      // The drawing starts 40 px over the frames.
      for (const frame of names.slice(0, 2)) expect(frame.y).toBeLessThan(40);
    }
  });

  it("a vote's question and options over the count at its foot", () => {
    const options = Array.from({ length: 30 }, (_, i) => `Option ${i} that was typed in full`);
    const question = "Which of these should the team do first, and why? ".repeat(8);
    const lines = linesOf(
      svgOf([votingFixture({ x: 0, y: 0, w: 260, h: 180, question, options, votes: {} })])
    );
    expect(lines.length).toBeGreaterThan(3);
    // The box ends at 220, and the count is written at 210.
    expect(Math.max(...lines.map((l) => l.y))).toBeLessThan(202);
  });

  it("words with a character no file may hold, and still opens", () => {
    // A line break inside a paragraph, as PowerPoint copies it.
    const svg = svgOf([
      shapeFixture("rect", { w: 400, content: "Pay by card\u000bor cash" }),
      stickyFixture({ id: "n", x: 500, content: "One\u0000two" }),
      // An emoji cut in half where a long text was cut, and a whole one.
      shapeFixture("rect", { id: "c", y: 500, w: 400, content: "Party 🎉 cut\ud83c" }),
    ]);
    expect(wordsOf(svg)).toEqual(["Pay by card or cash", "One two", "Party 🎉 cut "]);
    const xml = svg.slice(svg.indexOf("<?xml"));
    const file = new DOMParser().parseFromString(xml, "image/svg+xml");
    expect(file.querySelector("parsererror")).toBeNull();
  });

  it("a mind map: its topics, and the lines between them", () => {
    const root = mindMapNodeFixture({ id: "root", x: 0, y: 0, w: 140, h: 48, text: "Launch plan" });
    const child = mindMapNodeFixture({
      ...{ id: "child", x: 240, y: 0, w: 140, h: 48, text: "Marketing" },
      ...{ parentNodeId: "root", color: "#34d399" },
    });
    const leaf = mindMapNodeFixture({
      ...{ id: "leaf", x: 480, y: 0, w: 140, h: 48, text: "Radio", parentNodeId: "child" },
    });
    const svg = svgOf([root, child, leaf]);
    expect(wordsOf(svg)).toEqual(["Launch plan", "Marketing", "Radio"]);
    expect(svg.match(/<path d="M[^"]*" transform="translate\(40 40\)"/g)).toHaveLength(2);
    // Collapsed, as on the board: the branch isn't drawn, and its topic says how many it hides.
    const folded = svgOf([root, { ...child, collapsed: true }, leaf]);
    expect(wordsOf(folded)).toEqual(["Launch plan", "Marketing", "1"]);
  });

  it("a diagram's shape: its label, and its kind's name for its icon", () => {
    const svg = svgOf([
      diagramShapeFixture({ id: "a", kind: "database", label: "Orders DB" }),
      diagramShapeFixture({ id: "b", x: 500, kind: "from-later", label: "" }),
    ]);
    expect(wordsOf(svg)).toEqual(["Database", "Orders DB", "from-later"]);
    expect(svg).toContain('stroke="#60a5fa"');
  });

  it("all of a card's title and its tags, and a vote's question and options", () => {
    const title = "Let a shopper pay by card, by wallet or on delivery without an account";
    const options = Array.from({ length: 11 }, (_, i) => `Option ${i + 1}`);
    const svg = svgOf([
      cardFixture({ id: "c", title, due: "2026-12-24T00:00:00.000Z", tags: ["wallet"] }),
      votingFixture({ id: "v", x: 500, question: title, options }),
    ]);
    const words = Array.from(svg.matchAll(/<tspan [^>]*>([^<]*)</g), (m) => m[1]).join(" ");
    expect(words.split(title)).toHaveLength(3);
    expect(words).toContain("Option 11");
    expect(svg).toContain("due 2026-12-24 · wallet");
  });

  it("a card's long title and many details inside its box, in smaller letters", () => {
    const title =
      "Let a shopper pay by card, by wallet or on delivery without making an account first, in every country we ship to, with the total shown before they pay";
    const card = cardFixture({ x: 0, y: 0, w: 200, h: 120, status: undefined, due: undefined });
    const svg = svgOf([
      { ...card, title, assignee: "Mariam Hassan", points: 5, tags: ["checkout", "wallet"] },
    ]);
    const lines = linesOf(svg);
    expect(lines.map((l) => l.words).join(" ")).toContain(title);
    expect(svg).toContain("5pt");
    // The box is from 40 to 160.
    for (const l of lines) expect(l.y).toBeGreaterThan(40);
    expect(Math.max(...lines.map((l) => l.y))).toBeLessThan(160);
    // Down the box in order: no line of the title over the details.
    expect(lines.map((l) => l.y)).toEqual([...lines.map((l) => l.y)].sort((a, b) => a - b));
    // One that fits keeps its size.
    expect(svgOf([{ ...card, title: "Pay as a guest" }])).toContain('font-size="13"');
  });

  it("an embed's name and whole address as on the board, in the SVG and the PowerPoint file", async () => {
    const video = embedFixture({ x: 0, y: 0, w: 480, h: 270 });
    for (const svg of [svgOf([video]), await slideOf([video])]) {
      expect(wordsOf(svg)).toEqual(["YouTube video", "youtube.com/watch?v=dQw4w9WgXcQ"]);
    }
  });

  it("an embed's long address over more lines, in the middle of its box", () => {
    const address = `figma.com/design/AbC123/${"Checkout-flow-".repeat(8)}end`;
    const src = `https://www.${address}`;
    const lines = linesOf(
      svgOf([embedFixture({ x: 0, y: 0, w: 240, h: 200, src, kind: "figma" })])
    );
    const [name, ...rest] = lines;
    expect(name.words).toBe("Figma file");
    expect(rest.length).toBeGreaterThan(2);
    expect(rest.map((l) => l.words).join("")).toBe(address);
    // Its box starts 40 px in.
    for (const l of lines) expect(l.x).toBe(160);
    expect(lines[0].y).toBeGreaterThan(40);
    expect(lines[lines.length - 1].y).toBeLessThan(240);
  });

  it("an embed's address with no room for all of it ends in an ellipsis, inside the box", () => {
    const src = `https://www.figma.com/design/AbC123/${"Checkout-flow-".repeat(8)}end`;
    const lines = linesOf(svgOf([embedFixture({ x: 0, y: 0, w: 240, h: 80, src, kind: "figma" })]));
    expect(lines[lines.length - 1].words).toMatch(/…$/);
    expect(lines[0].y).toBeGreaterThan(40);
    expect(lines[lines.length - 1].y).toBeLessThan(120);
  });

  it("an embed too flat for its name and its address: the address, inside the box", () => {
    const lines = linesOf(svgOf([embedFixture({ x: 0, y: 0, w: 320, h: 20 })]));
    expect(lines.map((l) => l.words)).toEqual(["youtube.com/watch?v=dQw4w9WgXcQ"]);
    // The foot of its letters, in a box from 40 to 60: their heads are about 9 px up.
    expect(lines[0].y).toBeGreaterThan(49);
    expect(lines[0].y).toBeLessThan(57);
  });

  it("an embed that came without a kind or an address, and still opens", () => {
    const bare = embedFixture({ src: "", kind: undefined });
    expect(wordsOf(svgOf([bare]))).toEqual(["Web page", "No address"]);
  });

  it("what's turned, turned about its middle, with room for its corners", () => {
    const wide = { x: 0, y: 0, w: 1000, h: 100 };
    const svg = svgOf([shapeFixture("rect", { ...wide, rotation: 90, content: "On its side" })]);
    // The box is 100 px wide and 1000 px tall as it's drawn, 40 px in.
    expect(size(svg)).toEqual(["800", "1080"]);
    expect(svg).toMatch(/<g transform="rotate\(90 90 540\)">(?:<path [^>]*\/>)+<text /);
    // An embed stays straight on the board, whatever angle was saved on it.
    expect(svgOf([embedFixture({ rotation: 30 })])).not.toContain("rotate(");
  });

  it("nothing anyone typed as markup", () => {
    const bad = `"/><script>x</script>`;
    const svg = svgOf([
      shapeFixture("rect", { content: bad, contentColor: bad }),
      tableFixture({ rows: [[bad]], borderColor: bad, cellColors: [[bad]] }),
      mindMapNodeFixture({ text: bad, color: bad }),
      diagramShapeFixture({ kind: bad, label: bad, stroke: bad, fill: bad }),
    ]);
    expect(svg).not.toContain("<script");
  });
});

describe("what the drawing leaves out", () => {
  /** What the board says as it saves `objects` in `format`: a word, a tick later. */
  const saidFor = async (objects: WhiteboardObject[], format: BoardExportFormat) => {
    const before = getBoardNote();
    exportFrom(objects, format);
    await Promise.resolve();
    const now = getBoardNote();
    return now === before ? "" : (now?.text ?? "");
  };
  const bold = stickyFixture({ id: "s", content: "<p>Ship <strong>it</strong></p>" });
  const store = diagramShapeFixture({ id: "d" });
  const vote = votingFixture({ id: "v", revealed: true, votes: { me: "3" } });

  it("is said on the board as the file is saved, in a line that fits a phone", async () => {
    const all = "Left out: text styles, vote counts. A PNG has them.";
    expect(await saidFor([bold, store, vote], "svg")).toBe(all);
    expect(noteFits(all)).toBe(true);
    expect(await saidFor([bold], "pptx")).toBe("Left out: text styles. A PNG has them.");
  });

  it("is not said of a board that is all there, or of another format", async () => {
    const plain = [stickyFixture({ content: "<p>Ship it</p>" }), tableFixture(), shapeFixture()];
    expect(await saidFor(plain, "svg")).toBe("");
    // A diagram's drawing is in the file too, and a note's words at their own size.
    expect(await saidFor([store, stickyFixture({ fontSize: 30 })], "svg")).toBe("");
    expect(await saidFor([bold, store], "csv")).toBe("");
  });
});
