/**
 * Text boxes save their measured height (Canvas round 2, PR 9; finding
 * O13). After a change made here that moves a text box's foot (its text
 * committed, a new size from the bar, a resize), the box writes the height
 * its text takes as `h`, once, so the handles, connectors and culling use
 * the box you see. Nothing is written while the text is typed in, nor for
 * a peer's change, nor when the height didn't move, and the change's undo
 * takes the height back with it.
 *
 * jsdom lays nothing out, so a text box's offsetHeight is a model here:
 * each character is half the font size wide, lines wrap at the box's
 * width, a line is 1.2 times the font size, and the box is at least its
 * min-height.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { textFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
// The AI panel, as the AI's answer reaches the board: its rewrite of the
// selection's text (whiteboard-canvas's onApplyTextUpdates).
const ai = vi.hoisted(() => ({ rewrite: null as null | ((u: Record<string, string>) => void) }));
vi.mock("@/app/(tools)/canvas/components/ai-insights-panel", () => ({
  AIInsightsPanel: (props: { onApplyTextUpdates: (u: Record<string, string>) => void }) => {
    ai.rewrite = props.onApplyTextUpdates;
    return null;
  },
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { TemplateGallery } from "@/app/(tools)/canvas/components/template-gallery";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import {
  askTextHeight,
  changesTextHeight,
  measuredTextHeight,
  resetTextHeightAsksForTest,
  takeTextHeightAsk,
} from "@/app/(tools)/canvas/lib/text-height";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardText } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const LONG = "Agree the sprint goal before the planning poker starts";

/** The modelled height of a text box's text alone. */
function textHeight(text: string, fontSize: number, width: number): number {
  const lines = Math.max(1, Math.ceil((text.length * fontSize * 0.5) / width));
  return Math.ceil(lines * fontSize * 1.2);
}

let restoreLayout: () => void;
let restoreHeight: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  resetTextHeightAsksForTest();
  const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (this.dataset.canvasObjectKind !== "text") return 0;
      const content = textHeight(
        this.textContent ?? "",
        parseFloat(this.style.fontSize),
        parseFloat(this.style.width)
      );
      const min = parseFloat(this.style.minHeight) || 0;
      return Math.max(min, content);
    },
  });
  restoreHeight = () => {
    if (own) Object.defineProperty(HTMLElement.prototype, "offsetHeight", own);
    else Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  };
  useWorkspaceStore.setState({
    whiteboardObjects: [
      textFixture({
        id: "t1",
        boardId: BOARD,
        x: 100,
        y: 100,
        w: 200,
        h: 60,
        fontSize: 18,
        content: "Some text",
      }),
    ],
    whiteboardActivityLog: [],
    whiteboardSavedTemplates: [],
  });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  restoreHeight();
  useBoardChromeStore.setState({ sheet: null });
  ai.rewrite = null;
});

const text = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === "t1") as
    | WhiteboardText
    | undefined;
/** The board's text boxes. */
const texts = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardText => o.type === "text"
  );
const board = () => screen.getByRole("application");
/** The microtask the measured heights are written in. */
const settle = () => act(async () => {});

function renderBoard() {
  const edit = renderHook(() => useOpenCanvasActions());
  render(<WhiteboardCanvas boardId={BOARD} />);
  return { edit: () => edit.result.current! };
}

/** Opens t1's editor, types `typed` over its text, and returns the field. */
async function typeOver(typed: string) {
  act(() => {
    useCanvasStore.getState().setSelection(["t1"]);
    useCanvasStore.getState().setEditingObjectId("t1");
  });
  const field = await vi.waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-canvas-object-id="t1"] [role="textbox"]');
    expect(el).toBeTruthy();
    return el!;
  });
  const editor = (field as HTMLElement & { editor?: Editor }).editor!;
  act(() => {
    editor.commands.setContent(`<p>${typed}</p>`, { emitUpdate: true });
  });
  return field;
}

describe("asking for a text box's height", () => {
  it("is answered once, for the version the change made", () => {
    askTextHeight("a", 3);
    expect(takeTextHeightAsk("a", 2)).toBeNull();
    expect(takeTextHeightAsk("a", 3)).toBe("fit");
    expect(takeTextHeightAsk("a", 3)).toBeNull();
  });

  it("is dropped by a newer version: a peer's change, an undo", () => {
    askTextHeight("a", 3);
    expect(takeTextHeightAsk("a", 4)).toBeNull();
    expect(takeTextHeightAsk("a", 3)).toBeNull();
  });

  it("fits both ways, or for a copy only grows", () => {
    askTextHeight("a", 3, "grow");
    expect(takeTextHeightAsk("a", 3)).toBe("grow");
    expect(measuredTextHeight(60, 22, "fit")).toBe(22);
    expect(measuredTextHeight(60, 90, "fit")).toBe(90);
    expect(measuredTextHeight(60, 22, "grow")).toBeNull();
    expect(measuredTextHeight(60, 90, "grow")).toBe(90);
    // Under a pixel is the same height.
    expect(measuredTextHeight(60, 60.4, "fit")).toBeNull();
  });

  it("comes from what can move the foot: text, size, font, weight, width", () => {
    expect(changesTextHeight({ content: "x" })).toBe(true);
    expect(changesTextHeight({ fontSize: 28 })).toBe(true);
    expect(changesTextHeight({ w: 300 })).toBe(true);
    expect(changesTextHeight({ color: "#fff" })).toBe(false);
    expect(changesTextHeight({ x: 10, y: 20 })).toBe(false);
  });
});

describe("a text box on the board", () => {
  it("saves its text's height once its edit is committed, as part of the edit's step", async () => {
    const { edit } = renderBoard();
    const field = await typeOver(LONG);
    // Typed in, nothing is written yet.
    expect(text()).toMatchObject({ h: 60, version: 1 });
    fireEvent.keyDown(field, { key: "Escape" });
    await settle();
    const want = textHeight(LONG, 18, 200);
    expect(want).not.toBe(60);
    // The edit's write, then the height's: two versions, one undo step.
    expect(text()).toMatchObject({ content: `<p>${LONG}</p>`, h: want, version: 3 });
    act(() => edit().undo());
    expect(text()).toMatchObject({ content: "Some text", h: 60 });
  });

  it("shrinks to its text too", async () => {
    useWorkspaceStore.setState({
      whiteboardObjects: [textFixture({ id: "t1", boardId: BOARD, w: 200, h: 300, fontSize: 18 })],
    });
    renderBoard();
    fireEvent.keyDown(await typeOver("Short"), { key: "Escape" });
    await settle();
    expect(text()?.h).toBe(textHeight("Short", 18, 200));
  });

  it("writes nothing for a peer's change to its text", async () => {
    renderBoard();
    const before = text()!;
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...before, content: LONG, version: before.version + 1 })
    );
    await settle();
    expect(text()).toMatchObject({ content: LONG, h: 60, version: 2 });
  });

  it("writes nothing when the height didn't move", async () => {
    useWorkspaceStore.setState({
      whiteboardObjects: [
        textFixture({
          id: "t1",
          boardId: BOARD,
          w: 200,
          h: textHeight("Same", 18, 200),
          fontSize: 18,
        }),
      ],
    });
    renderBoard();
    fireEvent.keyDown(await typeOver("Same"), { key: "Escape" });
    await settle();
    // The edit's own version, and no other.
    expect(text()).toMatchObject({ content: "<p>Same</p>", version: 2 });
  });

  it("saves its height after a new size from the bar", async () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    fireEvent.click(screen.getByRole("radio", { name: "XL, extra large" }));
    await settle();
    expect(text()).toMatchObject({ fontSize: 40, h: textHeight("Some text", 40, 200) });
  });

  it("ends a resize as tall as its text at its new width", async () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    const east = document.querySelector<HTMLElement>('[data-resize-handle="e"]')!;
    expect(east).toBeTruthy();
    // The box's right edge is at x 300: pull it in by 140 px.
    fireEvent(east, pointerAt("pointerdown", "mouse", 300, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 230, 130));
    fireEvent(board(), pointerAt("pointermove", "mouse", 160, 130));
    // While it's being resized, the height is the drag's.
    expect(text()).toMatchObject({ w: 60, h: 60 });
    fireEvent(board(), pointerAt("pointerup", "mouse", 160, 130));
    expect(text()).toMatchObject({ w: 60, h: textHeight("Some text", 18, 60) });
  });

  /** Drags t1's `handle` from (x, y) by `dy` px down, in two moves. */
  function pullHandle(handle: string, x: number, y: number, dy: number) {
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    const el = document.querySelector<HTMLElement>(`[data-resize-handle="${handle}"]`)!;
    expect(el).toBeTruthy();
    fireEvent(el, pointerAt("pointerdown", "mouse", x, y));
    fireEvent(board(), pointerAt("pointermove", "mouse", x, y + dy / 2));
    fireEvent(board(), pointerAt("pointermove", "mouse", x, y + dy));
    fireEvent(board(), pointerAt("pointerup", "mouse", x, y + dy));
  }
  const resizedLogged = () =>
    (useWorkspaceStore.getState().whiteboardActivityLog ?? []).filter((e) => e.kind === "resized");

  it("keeps a height pulled on purpose, room under its text and all", () => {
    const undo = renderHook(() => useUndoAvailability(BOARD));
    renderBoard();
    // The foot is at y 160: pull it 60 px down, well past its one line.
    pullHandle("s", 200, 160, 60);
    expect(text()).toMatchObject({ w: 200, h: 120 });
    expect(undo.result.current.canUndo).toBe(true);
    expect(resizedLogged()).toHaveLength(1);
    // From the top too: the box reaches up, and keeps its height.
    pullHandle("n", 200, 100, -40);
    expect(text()).toMatchObject({ y: 60, h: 160 });
  });

  it("grows a height pulled into its text back to hold it, as a step that changed nothing", () => {
    const fits = textHeight(LONG, 18, 200);
    useWorkspaceStore.setState({
      whiteboardObjects: [
        textFixture({
          id: "t1",
          boardId: BOARD,
          x: 100,
          y: 100,
          w: 200,
          h: fits,
          fontSize: 18,
          content: LONG,
        }),
      ],
    });
    const undo = renderHook(() => useUndoAvailability(BOARD));
    renderBoard();
    pullHandle("s", 200, 100 + fits, -30);
    // Back as it was: no undo step to take, nothing for the room's log.
    expect(text()).toMatchObject({ y: 100, h: fits });
    expect(undo.result.current.canUndo).toBe(false);
    expect(resizedLogged()).toEqual([]);
  });

  it("grows a top pulled down into its text back up, its foot where it was, as a step that changed nothing", () => {
    const fits = textHeight(LONG, 18, 200);
    useWorkspaceStore.setState({
      whiteboardObjects: [
        textFixture({
          id: "t1",
          boardId: BOARD,
          x: 100,
          y: 100,
          w: 200,
          h: fits,
          fontSize: 18,
          content: LONG,
        }),
      ],
    });
    const undo = renderHook(() => useUndoAvailability(BOARD));
    renderBoard();
    // The top, pulled 30 px down: the drag moves the box's top with it.
    pullHandle("n", 200, 100, 30);
    // Its foot held still, so it grows back up: not moved, not logged.
    expect(text()).toMatchObject({ y: 100, h: fits });
    expect(undo.result.current.canUndo).toBe(false);
    expect(resizedLogged()).toEqual([]);
  });

  it("never lifts a box saved shorter than its text past where its top began, or the finger left it", () => {
    // From before boxes measured their text: saved 40 tall, its text 65.
    const fits = textHeight(LONG, 18, 200);
    expect(fits).toBeGreaterThan(40);
    const older = () =>
      useWorkspaceStore.setState({
        whiteboardObjects: [
          textFixture({
            id: "t1",
            boardId: BOARD,
            x: 100,
            y: 100,
            w: 200,
            h: 40,
            fontSize: 18,
            content: LONG,
          }),
        ],
      });
    older();
    renderBoard();
    // The top pulled 10 px down, into the text: it grows to hold it, from
    // where its top began, not from its saved foot (that would be y 75).
    pullHandle("n", 200, 100, 10);
    expect(text()).toMatchObject({ y: 100, h: fits });
    // Pulled 10 px up: the top stays where the finger left it.
    older();
    pullHandle("n", 200, 100, -10);
    expect(text()).toMatchObject({ y: 90, h: fits });
  });

  describe("by a finger's corner", () => {
    const realMatchMedia = window.matchMedia;
    beforeEach(() => {
      // A touch screen: a box under 88 px tall on screen shows only its corners.
      window.matchMedia = ((query: string) => ({
        matches: query === "(pointer: coarse)",
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
      useWorkspaceStore.setState({
        whiteboardObjects: [
          textFixture({
            id: "t1",
            boardId: BOARD,
            x: 100,
            y: 100,
            w: 200,
            h: textHeight(LONG, 18, 200),
            fontSize: 18,
            content: LONG,
          }),
        ],
      });
    });
    afterEach(() => {
      window.matchMedia = realMatchMedia;
    });

    /** Drags t1's se corner, at (300, 165), by (dx, dy), in two moves. */
    function pullCorner(dx: number, dy: number) {
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["t1"]));
      expect(document.querySelector('[data-resize-handle="s"]')).toBeNull();
      const se = document.querySelector<HTMLElement>('[data-resize-handle="se"]')!;
      expect(se).toBeTruthy();
      fireEvent(se, pointerAt("pointerdown", "touch", 300, 165));
      fireEvent(board(), pointerAt("pointermove", "touch", 300 + dx / 2, 165 + dy / 2));
      fireEvent(board(), pointerAt("pointermove", "touch", 300 + dx, 165 + dy));
      fireEvent(board(), pointerAt("pointerup", "touch", 300 + dx, 165 + dy));
    }

    it("that widens a box, drifting a little down as it goes, fits it to its text", () => {
      // Three lines at 200 wide; at 500 it says it in one.
      pullCorner(300, 3);
      expect(text()).toMatchObject({ w: 500, h: textHeight(LONG, 18, 500) });
    });

    it("pulled down as far as across keeps the height it pulled", () => {
      pullCorner(60, 60);
      expect(text()).toMatchObject({ w: 260, h: textHeight(LONG, 18, 200) + 60 });
    });
  });
});

describe("text boxes a change made here lands or rewrites", () => {
  it("an AI rewrite: its new text's height, in the rewrite's step", async () => {
    const { edit } = renderBoard();
    act(() => useBoardChromeStore.getState().openSheet("ai"));
    expect(ai.rewrite).not.toBeNull();
    act(() => ai.rewrite!({ t1: LONG }));
    await settle();
    expect(text()).toMatchObject({ content: LONG, h: textHeight(LONG, 18, 200), version: 3 });
    act(() => edit().undo());
    expect(text()).toMatchObject({ content: "Some text", h: 60 });
  });

  it("a duplicate: the copy keeps its source's height, growing only to hold its text", async () => {
    // t1 has room under its one line; t2 ends above its last line.
    useWorkspaceStore.setState({
      whiteboardObjects: [
        textFixture({ id: "t1", boardId: BOARD, x: 100, y: 100, w: 200, h: 60, fontSize: 18 }),
        textFixture({
          id: "t2",
          boardId: BOARD,
          x: 100,
          y: 200,
          w: 200,
          h: 30,
          fontSize: 18,
          content: LONG,
        }),
      ],
    });
    const { edit } = renderBoard();
    act(() => useCanvasStore.getState().setSelection(["t1", "t2"]));
    act(() => edit().duplicate());
    await settle();
    const copies = texts().filter((o) => o.id !== "t1" && o.id !== "t2");
    expect(copies).toHaveLength(2);
    expect(copies.find((o) => o.content === "Some text")).toMatchObject({ h: 60 });
    expect(copies.find((o) => o.content === LONG)).toMatchObject({
      h: textHeight(LONG, 18, 200),
    });
    // The originals are left as they were.
    expect(text()).toMatchObject({ h: 60, version: 1 });
    expect(texts().find((o) => o.id === "t2")).toMatchObject({ h: 30, version: 1 });
  });

  it("a template: its text boxes' heights, as their text sets them here", async () => {
    renderBoard();
    render(
      <TemplateGallery
        boardId={BOARD}
        onClose={() => {}}
        onApplied={(r) =>
          useCanvasStore.getState().setCamera({ x: r.x - 20, y: r.y - 20, zoom: 1 })
        }
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    await settle();
    // Its title: 32 px in a box made 48 px tall.
    const title = texts().find((o) => o.content === "Starfish");
    expect(title).toBeDefined();
    expect(title!.h).toBe(textHeight("Starfish", 32, title!.w));
    expect(title!.h).not.toBe(48);
  });

  it("a template the team saved: a copy, so its boxes only grow", async () => {
    useWorkspaceStore.setState({
      whiteboardSavedTemplates: [
        {
          id: "tpl-1",
          name: "Our retro",
          createdAt: "2026-12-01T00:00:00.000Z",
          objects: [
            textFixture({ id: "a", x: 0, y: 0, w: 200, h: 120, fontSize: 18, content: "Room" }),
            textFixture({ id: "b", x: 0, y: 140, w: 200, h: 30, fontSize: 18, content: LONG }),
          ],
        },
      ],
    });
    renderBoard();
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} onApplied={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Our retro (custom)" }));
    await settle();
    expect(texts().find((o) => o.content === "Room")).toMatchObject({ h: 120 });
    expect(texts().find((o) => o.content === LONG)).toMatchObject({
      h: textHeight(LONG, 18, 200),
    });
  });
});
