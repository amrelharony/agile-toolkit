import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  png: vi.fn(),
  page: vi.fn(),
  pdf: vi.fn(),
  svg: vi.fn(),
  toast: { error: vi.fn() },
}));
vi.mock("@/lib/whiteboard/export", () => ({
  exportPng: h.png,
  exportJpg: vi.fn(),
  capturePdfPage: h.page,
  exportPdf: h.pdf,
  exportSvg: h.svg,
  exportCsv: vi.fn(),
  exportPptx: vi.fn(),
  exportJson: vi.fn(),
}));
vi.mock("@/lib/utils/toast", () => ({ toast: h.toast }));

import {
  NO_FRAMES_NOTE,
  fileName,
  useBoardExport,
} from "@/app/(tools)/canvas/hooks/use-board-export";
import { getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { exportArea, exportObjects, withHeld } from "@/app/(tools)/canvas/lib/export-area";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import { pdfOfImages } from "@/lib/whiteboard/pdf-file";
import { frameFixture, stickyFixture } from "./object-fixtures";

const note = (id: string, x: number, y = 100) => stickyFixture({ id, x, y, w: 100, h: 100, z: 5 });
const f1 = frameFixture({ id: "f1", label: "Plan / Q1", x: 0, y: 0, w: 400, h: 300, order: 1 });
const f2 = frameFixture({ id: "f2", label: "Intro", x: 600, y: 0, w: 400, h: 300, order: 0 });
const inside = note("in", 100);
const second = note("in2", 250);
const outside = note("out", 450);
const connector = (id: string, fromId: string, toId: string): WhiteboardConnector => ({
  id,
  boardId: "b",
  type: "connector",
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  z: 9,
  fromId,
  toId,
  fromAnchor: "auto",
  toAnchor: "auto",
  routing: "straight",
  stroke: "#fff",
  strokeWidth: 2,
  version: 1,
  createdAt: "",
  updatedAt: "",
});
const joined = connector("c1", "in", "in2");
const crossing = connector("c2", "in", "out");
const objects: WhiteboardObject[] = [f1, f2, inside, second, outside, joined, crossing];

describe("what an export takes", () => {
  it("a frame: its inside, with what it holds and what joins that", () => {
    expect(exportArea({ kind: "frame", id: "f1" }, objects)).toEqual({
      rect: { x: 3, y: 3, w: 394, h: 294 },
    });
    expect(exportObjects({ kind: "frame", id: "f1" }, objects).map((o) => o.id)).toEqual([
      "f1",
      "in",
      "in2",
      "c1",
    ]);
    expect(exportArea({ kind: "frame", id: "gone" }, objects)).toBeNull();
  });

  it("the selection: only it, with room round it", () => {
    const area = exportArea({ kind: "objects", ids: ["in", "out"] }, objects)!;
    expect(area.rect).toEqual({ x: 68, y: 68, w: 514, h: 164 });
    expect(Array.from(area.only!).sort()).toEqual(["c2", "in", "out"]);
    expect(Array.from(withHeld(["f1"], objects)).sort()).toEqual(["c1", "f1", "in", "in2"]);
  });

  it("the whole board, or nothing on an empty one", () => {
    expect(exportArea({ kind: "board" }, objects)!.only).toBeUndefined();
    expect(exportArea({ kind: "board" }, [])).toBeNull();
  });
});

describe("the export", () => {
  const run = (list = objects) => {
    const node = document.createElement("div");
    return renderHook(() =>
      useBoardExport({
        board: { id: "b", name: "Retro", createdAt: "", updatedAt: "" },
        objects: list,
        comments: [],
        viewportSize: { w: 1000, h: 800 },
        viewportRef: { current: node },
      })
    ).result;
  };
  const idle = () => vi.waitFor(() => expect(useCanvasStore.getState().exporting).toBe(false));
  beforeEach(() => {
    vi.clearAllMocks();
    h.page.mockImplementation(async () => ({ jpeg: new Uint8Array(), width: 1, height: 1 }));
    useCanvasStore.setState({ camera: { x: 5, y: 6, zoom: 1 }, selection: ["in"] });
  });

  it("takes one frame, cut at its edge, with nothing selected, and puts the board back", async () => {
    let during: string[] | null = null;
    h.png.mockImplementation(async () => {
      during = useCanvasStore.getState().selection;
    });
    const result = run();
    act(() => result.current("png", { kind: "frame", id: "f1" }));
    await vi.waitFor(() => expect(h.png).toHaveBeenCalled());
    await idle();
    const [, name, opts] = h.png.mock.calls[0];
    expect(name).toBe("Retro Plan _ Q1.png");
    expect(opts.crop.w / opts.crop.h).toBeCloseTo(394 / 294);
    expect(opts.crop.w).toBeLessThanOrEqual(1000);
    expect(opts.pixelRatio).toBeGreaterThanOrEqual(2);
    expect(during).toEqual([]);
    expect(useCanvasStore.getState()).toMatchObject({
      camera: { x: 5, y: 6, zoom: 1 },
      selection: ["in"],
    });
  });

  it("makes one PDF of the frames, a page each", async () => {
    const result = run();
    act(() => result.current("frames"));
    await vi.waitFor(() => expect(h.pdf).toHaveBeenCalled());
    expect(h.pdf.mock.calls[0][0]).toHaveLength(2);
    expect(h.pdf.mock.calls[0][1]).toBe("Retro.pdf");
    await idle();
    h.pdf.mockClear();
    const none = run([inside]);
    act(() => none.current("frames"));
    await vi.waitFor(() => expect(getBoardNote()?.text).toBe(NO_FRAMES_NOTE));
    expect(h.pdf).not.toHaveBeenCalled();
  });

  it("writes the selection's SVG from its objects, and says when a picture fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = run();
    act(() => result.current("svg", { kind: "objects", ids: ["in"] }));
    expect(h.svg.mock.calls[0][1].map((o: WhiteboardObject) => o.id)).toEqual(["in"]);
    expect(h.svg.mock.calls[0][2]).toBe("Retro selection.svg");
    h.png.mockRejectedValue(new Error("tainted"));
    act(() => result.current("png"));
    await vi.waitFor(() => expect(h.toast.error).toHaveBeenCalled());
    expect(h.toast.error.mock.calls[0][1].description).toMatch(/^An image on the board/);
    await idle();
    expect(useCanvasStore.getState().selection).toEqual(["in"]);
  });

  it("says the app didn't load, not that an image is at fault, when the image library can't be fetched", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.doMock("html-to-image", () => {
      throw new Error("Loading chunk failed");
    });
    vi.resetModules();
    try {
      const result = run();
      act(() => result.current("png"));
      await vi.waitFor(() => expect(h.toast.error).toHaveBeenCalled());
      expect(h.toast.error.mock.calls[0][1].description).toMatch(/^Part of the app didn’t load/);
      expect(h.png).not.toHaveBeenCalled();
      expect(useCanvasStore.getState()).toMatchObject({
        camera: { x: 5, y: 6, zoom: 1 },
        selection: ["in"],
      });
    } finally {
      vi.doUnmock("html-to-image");
    }
  });

  it("names the file safely", () => {
    expect(fileName("Goals / Q1: a?", "png")).toBe("Goals _ Q1_ a_.png");
    expect(fileName("  ", "pdf")).toBe("canvas.pdf");
  });
});

describe("a PDF of pictures", () => {
  it("has a page for each, their shape, and a table that finds every object", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0x00, 0x80, 0xff, 0xd9]);
    const bytes = pdfOfImages(
      [
        { jpeg, width: 1600, height: 900 },
        { jpeg, width: 500, height: 1000 },
      ],
      "Démo 計画"
    );
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2 /Kids [4 0 R 7 0 R]");
    expect(text).toContain("/MediaBox [0 0 842 473.63]");
    expect(text).toContain("/MediaBox [0 0 421 842]");
    expect(text).toContain("FEFF004400E9006D006F");
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    const rows = text.slice(start).match(/^\d{10} 00000 n $/gm)!;
    rows.forEach((row, i) =>
      expect(text.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true)
    );
    expect(rows).toHaveLength(9);
  });
});
