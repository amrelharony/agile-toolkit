/**
 * The exports written from the board's data: the SVG, the PowerPoint file,
 * whose picture is the same drawing, and the CSV.
 */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBoardExport } from "@/app/(tools)/canvas/hooks/use-board-export";
import type { ExportScope } from "@/app/(tools)/canvas/lib/export-area";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportPptx, exportSvg } from "@/lib/whiteboard/export";
import {
  cardFixture,
  frameFixture,
  kanbanFixture,
  lineFixture,
  stickyFixture,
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
  const html = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob!);
  });
  return decodeURIComponent(html.match(/<img src="([^"]+)"/)![1]);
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
    const { result } = renderHook(() =>
      useBoardExport({
        board: BOARD,
        objects: board,
        comments: [],
        viewportSize: { w: 1000, h: 800 },
        viewportRef: { current: null },
      })
    );
    result.current("csv", scope);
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
