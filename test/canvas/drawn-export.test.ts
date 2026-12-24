/**
 * The SVG export and the PowerPoint file, whose picture is the same
 * drawing: what of the board is in them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { exportPptx, exportSvg } from "@/lib/whiteboard/export";
import { stickyFixture } from "./object-fixtures";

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
