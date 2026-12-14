/**
 * Low detail (Canvas round 2, PR 9). Zoomed out past 25%, a sticky draws
 * its colour and its first line only: its text doesn't read at that size,
 * and a big board zoomed out to see it whole is where drawing it in full
 * costs the most. A big note whose text still reads on screen stays in
 * full. At 25% and closer it draws as ever; an export draws in full at
 * any zoom, and so does a sticky being typed in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

const exported = vi.hoisted(() => ({ exporting: [] as boolean[] }));
vi.mock("@/lib/whiteboard/export", async (load) => {
  const actual = (await load()) as Record<string, unknown>;
  const { useCanvasStore } = await import("@/app/(tools)/canvas/use-canvas-store");
  return {
    ...actual,
    // What the image is taken of: is the board drawing in full?
    exportPng: vi.fn(async () => {
      exported.exporting.push(useCanvasStore.getState().exporting);
    }),
  };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardExport } from "@/app/(tools)/canvas/hooks/use-board-export";
import { resetFitTextForTest, stickyDrawnFontSize } from "@/app/(tools)/canvas/lib/fit-text";
import { firstTextLine } from "@/app/(tools)/canvas/lib/object-render-utils";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-1";
const brief = (id = "s1") =>
  document.querySelector(`[data-canvas-object-id="${id}"] [data-low-detail]`);

describe("firstTextLine", () => {
  it("is plain text's first line that shows something", () => {
    expect(firstTextLine("Ship it\nThen tell people")).toBe("Ship it");
    expect(firstTextLine("\n   \n  Second  \nThird")).toBe("Second");
    expect(firstTextLine("")).toBe("");
  });

  it("reads rich text by its blocks and line breaks, without tags", () => {
    expect(firstTextLine("<p>One <strong>bold</strong> idea</p><p>Two</p>")).toBe("One bold idea");
    expect(firstTextLine("<p></p><h2>Heading</h2>")).toBe("Heading");
    expect(firstTextLine("<p>Before<br>after</p>")).toBe("Before");
    expect(firstTextLine("<ul><li>First</li><li>Second</li></ul>")).toBe("First");
    expect(firstTextLine("<p>&nbsp;</p><p>​</p>")).toBe("");
  });

  it("reads entities as their characters, once", () => {
    expect(firstTextLine("<p>R&amp;D &lt;3 Q&amp;A</p>")).toBe("R&D <3 Q&A");
    expect(firstTextLine("<p>&amp;lt;b&amp;gt;</p>")).toBe("&lt;b&gt;");
  });
});

describe("a sticky drawn at low detail", () => {
  const note = stickyFixture({
    id: "s1",
    content: "<p>Retro <em>action</em></p><p>Owner: Sam</p>",
    color: "#fde68a",
  });

  it("is its colour and its first line, as text", () => {
    const { container } = render(<ObjectRenderer object={note} selected={false} lowDetail />);
    const root = container.querySelector<HTMLElement>('[data-canvas-object-kind="sticky"]')!;
    expect(root.style.background).toBe("rgb(253, 230, 138)");
    expect(brief()?.textContent).toBe("Retro action");
    expect(root.querySelector("em")).toBeNull();
    expect(root.textContent).not.toContain("Owner");
  });

  it("is in full when it's not", () => {
    render(<ObjectRenderer object={note} selected={false} />);
    expect(brief()).toBeNull();
    expect(document.querySelector("em")?.textContent).toBe("action");
  });

  it("is in full while it's typed in", () => {
    render(<ObjectRenderer object={note} selected editing lowDetail />);
    expect(brief()).toBeNull();
    expect(document.querySelector('[role="textbox"]')).not.toBeNull();
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "s1", boardId: BOARD, content: "Ship it" })],
      whiteboardActivityLog: [],
    });
    useCanvasStore.setState({
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      exporting: false,
    });
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
    useCanvasStore.setState({ exporting: false });
  });

  const zoom = (z: number) =>
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: z }));

  it("stickies draw in brief below 25%, and in full from 25%", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(brief()).toBeNull();
    zoom(0.25);
    expect(brief()).toBeNull();
    zoom(0.2);
    expect(brief()?.textContent).toBe("Ship it");
    zoom(0.4);
    expect(brief()).toBeNull();
  });

  it("a big note whose text still reads stays in full, until it doesn't", () => {
    // A column header: 600 x 450 on Auto draws its text at 64 px, 12.8 px
    // on screen at 20%. The default note beside it (22 px) doesn't read there.
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "s1", boardId: BOARD, content: "Ship it" }),
        stickyFixture({
          id: "big",
          boardId: BOARD,
          x: 300,
          w: 600,
          h: 450,
          content: "What went well this sprint?",
        }),
      ],
    });
    render(<WhiteboardCanvas boardId={BOARD} />);
    zoom(0.2);
    expect(brief()?.textContent).toBe("Ship it");
    expect(brief("big")).toBeNull();
    // A set size counts as Auto's does: 14 px is too small at 20%.
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObject(
        stickyFixture({
          id: "big",
          boardId: BOARD,
          x: 300,
          w: 600,
          h: 450,
          fontSize: 14,
          content: "What went well this sprint?",
          version: 2,
        })
      )
    );
    expect(brief("big")?.textContent).toBe("What went well this sprint?");
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardObject(
        stickyFixture({
          id: "big",
          boardId: BOARD,
          x: 300,
          w: 600,
          h: 450,
          content: "What went well this sprint?",
          version: 3,
        })
      )
    );
    expect(brief("big")).toBeNull();
    // Further out, 64 px is under 6 px on screen too.
    zoom(0.09);
    expect(brief("big")?.textContent).toBe("What went well this sprint?");
  });

  it("a big Auto note whose long text is fitted small goes by the size it's drawn at", () => {
    // The fit's measuring box (lib/fit-text), modelled as jsdom lays
    // nothing out: each character is half the size wide, lines wrap at its
    // width, a line is the size times the line height.
    resetFitTextForTest();
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.hasAttribute("data-fit-text-measurer")) return 0;
        const size = parseFloat(this.style.fontSize);
        const perLine = Math.max(1, Math.floor(parseFloat(this.style.width) / (size * 0.5)));
        const lines = Math.ceil((this.textContent ?? "").length / perLine);
        return Math.ceil(lines * size * parseFloat(this.style.lineHeight));
      },
    });
    try {
      // Two 600 x 450 Auto notes (64 px): a header, and a page of notes
      // that fits only at 19 px, under 4 px on screen at 20%.
      const notes = "A retro note that goes on and on. ".repeat(30);
      useWorkspaceStore.setState({
        whiteboardObjects: [
          stickyFixture({
            id: "big",
            boardId: BOARD,
            w: 600,
            h: 450,
            content: "What went well this sprint?",
          }),
          stickyFixture({ id: "long", boardId: BOARD, x: 700, w: 600, h: 450, content: notes }),
        ],
      });
      render(<WhiteboardCanvas boardId={BOARD} />);
      expect(stickyDrawnFontSize({ content: notes, w: 600, h: 450 })).toBe(19);
      expect(brief("long")).toBeNull();
      zoom(0.2);
      expect(brief("big")).toBeNull();
      expect(brief("long")).not.toBeNull();
      zoom(0.4);
      expect(brief("long")).toBeNull();
    } finally {
      if (own) Object.defineProperty(HTMLElement.prototype, "scrollHeight", own);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
      resetFitTextForTest();
    }
  });

  it("measures a long Auto note's fit once, not on every frame of a pan or a drag", () => {
    // Text past what the fit's answers hold (20,000 characters): kept by
    // the note itself, a pan at low detail measures it no more.
    resetFitTextForTest();
    let measured = 0;
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.hasAttribute("data-fit-text-measurer")) return 0;
        measured += 1;
        const size = parseFloat(this.style.fontSize);
        const perLine = Math.max(1, Math.floor(parseFloat(this.style.width) / (size * 0.5)));
        const lines = Math.ceil((this.textContent ?? "").length / perLine);
        return Math.ceil(lines * size * parseFloat(this.style.lineHeight));
      },
    });
    try {
      const pasted = "A retro note that goes on and on. ".repeat(700);
      expect(pasted.length).toBeGreaterThan(20_000);
      useWorkspaceStore.setState({
        whiteboardObjects: [
          stickyFixture({ id: "long", boardId: BOARD, w: 600, h: 450, content: pasted }),
        ],
      });
      render(<WhiteboardCanvas boardId={BOARD} />);
      zoom(0.2);
      expect(brief("long")).not.toBeNull();
      const once = measured;
      expect(once).toBeGreaterThan(0);
      for (let x = 10; x <= 50; x += 10) {
        act(() => useCanvasStore.getState().setCamera({ x, y: 0, zoom: 0.2 }));
      }
      expect(measured).toBe(once);
      expect(brief("long")).not.toBeNull();
      // Dragged: a new object each frame, its text and box the same.
      for (let x = 20; x <= 60; x += 20) {
        act(() =>
          useWorkspaceStore.getState().upsertWhiteboardObject(
            stickyFixture({
              id: "long",
              boardId: BOARD,
              x,
              w: 600,
              h: 450,
              content: pasted,
              version: 1 + x,
            })
          )
        );
      }
      expect(measured).toBe(once);
      expect(brief("long")).not.toBeNull();
    } finally {
      if (own) Object.defineProperty(HTMLElement.prototype, "scrollHeight", own);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
      resetFitTextForTest();
    }
  });

  it("an export draws them in full at any zoom", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    zoom(0.1);
    expect(brief()).not.toBeNull();
    act(() => useCanvasStore.getState().setExporting(true));
    expect(brief()).toBeNull();
    act(() => useCanvasStore.getState().setExporting(false));
    expect(brief()).not.toBeNull();
  });

  it("an image export says it's exporting while it's taken, and not after", async () => {
    const viewport = document.createElement("div");
    const objects = useWorkspaceStore.getState().whiteboardObjects ?? [];
    const { result } = renderHook(() =>
      useBoardExport({
        board: { id: BOARD, name: "Retro", createdAt: "", updatedAt: "" },
        objects,
        comments: [],
        viewportSize: { w: 800, h: 600 },
        viewportRef: { current: viewport },
      })
    );
    exported.exporting = [];
    act(() => result.current("png"));
    await vi.waitFor(() => expect(exported.exporting).toEqual([true]));
    await vi.waitFor(() => expect(useCanvasStore.getState().exporting).toBe(false));
    expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
