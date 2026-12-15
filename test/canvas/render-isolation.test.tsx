/**
 * Render isolation on a big board (Canvas round 2, PR 9). On a 300-object
 * board, dragging one sticky draws that sticky on every frame and no other
 * object at all; nor does a pan, a zoom, or a change to one object. This
 * is the guard for every later change to the board: an object component
 * gains only primitive props from memoised maps and callbacks that keep
 * their identity (hooks/use-stable-callbacks), or this fails. A dot vote
 * (PR 15) too: a ballot draws only the stickies whose numbers changed.
 *
 * Each object component is wrapped to count its renders by object id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import {
  cardFixture,
  frameFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
} from "./object-fixtures";

const { renders, counted } = vi.hoisted(() => {
  const renders = new Map<string, number>();
  /** The module with `name` swapped for a wrapper that counts its renders. */
  const counted = async (load: () => Promise<unknown>, name: string) => {
    const actual = (await load()) as Record<string, unknown>;
    const { createElement } = await import("react");
    const Real = actual[name] as (props: { object: { id: string } }) => null;
    const Counted = (props: { object: { id: string } }) => {
      renders.set(props.object.id, (renders.get(props.object.id) ?? 0) + 1);
      return createElement(Real, props);
    };
    return { ...actual, [name]: Counted };
  };
  return { renders, counted };
});

vi.mock("@/app/(tools)/canvas/components/objects/sticky-object", (load) =>
  counted(load, "StickyObject")
);
// The world layer, which the whole board's render rebuilds for every
// object in view: how often the board itself draws.
const world = vi.hoisted(() => ({ renders: 0 }));
vi.mock("@/app/(tools)/canvas/components/canvas-world-layer", async (load) => {
  const actual = (await load()) as Record<string, unknown>;
  const { createElement } = await import("react");
  const Real = actual.CanvasWorldLayer as (props: object) => null;
  const Counted = (props: object) => {
    world.renders += 1;
    return createElement(Real, props);
  };
  return { ...actual, CanvasWorldLayer: Counted };
});
vi.mock("@/app/(tools)/canvas/components/objects/text-object", (load) =>
  counted(load, "TextObject")
);
vi.mock("@/app/(tools)/canvas/components/objects/shape-object", (load) =>
  counted(load, "ShapeObject")
);
vi.mock("@/app/(tools)/canvas/components/objects/frame-object", (load) =>
  counted(load, "FrameObject")
);
vi.mock("@/app/(tools)/canvas/components/objects/card-object", (load) =>
  counted(load, "CardObject")
);
vi.mock("@/app/(tools)/canvas/components/objects/mind-map-node", (load) =>
  counted(load, "MindMapNode")
);
vi.mock("@/lib/utils/safe-html", async (load) => {
  const actual = (await load()) as typeof import("@/lib/utils/safe-html");
  return { ...actual, sanitizeRichHtml: vi.fn(actual.sanitizeRichHtml) };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { resetFitTextForTest } from "@/app/(tools)/canvas/lib/fit-text";
import { sanitizeRichHtml } from "@/lib/utils/safe-html";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import { closeBoardSession, useBoardSessionStore } from "@/lib/whiteboard/session-store";
import {
  receiveBallot,
  resetDotVoteStoreForTest,
  setMyDots,
} from "@/lib/whiteboard/dot-vote-store";
import { revealBoardDotVote, startBoardDotVote } from "@/app/(tools)/canvas/hooks/use-dot-vote";

const BOARD = "board-1";
const COLS = 20;
const ROWS = 15;
const CELL = 40;
const SIZE = 30;

/**
 * 300 objects on a 20 x 15 grid of 40 px cells, all in view of the stubbed
 * 800 x 600 viewport at zoom 1: mostly stickies, with text boxes, shapes,
 * frames, cards and a mind map (a root whose children make it a parent).
 * The sticky in the first cell, "s0", is the one dragged.
 */
function bigBoard(): WhiteboardObject[] {
  const out: WhiteboardObject[] = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const at = {
      boardId: BOARD,
      x: (i % COLS) * CELL,
      y: Math.floor(i / COLS) * CELL,
      w: SIZE,
      h: SIZE,
      z: i + 1,
    };
    const kind = i % 30;
    if (i > 0 && kind === 7) out.push(textFixture({ ...at, id: `t${i}` }));
    else if (i > 0 && kind === 11) out.push(shapeFixture("rect", { ...at, id: `r${i}` }));
    else if (i > 0 && kind === 13) out.push(frameFixture({ ...at, id: `f${i}` }));
    else if (i > 0 && kind === 17) out.push(cardFixture({ ...at, id: `c${i}` }));
    else if (i > 0 && (kind === 19 || kind === 23)) {
      out.push(
        mindMapNodeFixture({
          ...at,
          id: `m${i}`,
          mindMapId: "mm",
          ...(i === 19 ? {} : { parentNodeId: "m19" }),
        })
      );
    } else out.push(stickyFixture({ ...at, id: `s${i}`, content: `Idea ${i}` }));
  }
  return out;
}

let restoreLayout: () => void;
/** Reads of the fit's measuring box (lib/fit-text): one per measure tried. */
let textMeasures = 0;
let restoreMeasures: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  resetFitTextForTest();
  textMeasures = 0;
  const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (this.hasAttribute("data-fit-text-measurer")) textMeasures += 1;
      return 0;
    },
  });
  restoreMeasures = () => {
    if (own) Object.defineProperty(HTMLElement.prototype, "scrollHeight", own);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  };
  useWorkspaceStore.setState({ whiteboardObjects: bigBoard(), whiteboardActivityLog: [] });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: true,
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    tagFilter: [],
  });
  renders.clear();
});

afterEach(() => {
  cleanup();
  restoreLayout();
  restoreMeasures();
  closeBoardSession(BOARD);
  resetDotVoteStoreForTest();
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
/** The ids drawn since the counts were cleared, other than `except`. */
const othersDrawn = (...except: string[]) =>
  Array.from(renders.keys()).filter((id) => !except.includes(id));

function renderBoard() {
  render(<WhiteboardCanvas boardId={BOARD} />);
  // Every object is in view and drawn once.
  expect(renders.size).toBe(COLS * ROWS);
  renders.clear();
}

describe("a 300-object board draws only what changes", () => {
  it("a drag of one sticky draws that sticky on each frame and nothing else", () => {
    renderBoard();
    // Each sticky's text was measured for its fit as it was first drawn.
    expect(textMeasures).toBeGreaterThan(0);
    // The press selects it: it draws again (selected), nothing else does.
    fireEvent(objectEl("s0"), pointerAt("pointerdown", "mouse", 15, 15));
    expect(useCanvasStore.getState().selection).toEqual(["s0"]);
    expect(othersDrawn("s0")).toEqual([]);

    renders.clear();
    const measuredBefore = textMeasures;
    const frames = 12;
    for (let i = 1; i <= frames; i++) {
      fireEvent(board(), pointerAt("pointermove", "mouse", 15 + i * 7, 15 + i * 5));
    }
    // It moved, and drew with every frame.
    expect(find("s0")?.x).toBeGreaterThan(40);
    expect(renders.get("s0") ?? 0).toBeGreaterThanOrEqual(frames);
    // Not one of the other 299 drew, on any frame.
    expect(othersDrawn("s0")).toEqual([]);
    // Nor was its text measured again for its fit (lib/fit-text): a move
    // changes neither its text nor its box.
    expect(textMeasures).toBe(measuredBefore);

    fireEvent(board(), pointerAt("pointerup", "mouse", 15 + frames * 7, 15 + frames * 5));
    expect(othersDrawn("s0")).toEqual([]);
  });

  it("a pan or a zoom (in the same detail) draws no object again", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setCamera({ x: 6, y: 4, zoom: 1 }));
    act(() => useCanvasStore.getState().setCamera({ x: 6, y: 4, zoom: 0.9 }));
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 1.1 }));
    expect(othersDrawn()).toEqual([]);
  });

  it("zooming out past 25% draws each sticky once, as it crosses, and nothing else", () => {
    renderBoard();
    const stickies = bigBoard()
      .filter((o) => o.type === "sticky")
      .map((o) => o.id)
      .sort();
    const drawnOnce = () =>
      Array.from(renders.entries())
        .filter(([, n]) => n === 1)
        .map(([id]) => id)
        .sort();
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.3 }));
    expect(othersDrawn()).toEqual([]);
    // Past 25%: every sticky draws once, in brief; no other object draws.
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.2 }));
    expect(Array.from(renders.keys()).sort()).toEqual(stickies);
    expect(drawnOnce()).toEqual(stickies);
    expect(objectEl("s0").querySelector("[data-low-detail]")?.textContent).toBe("Idea 0");
    // Further out, and panning there: nothing draws again.
    renders.clear();
    const measured = textMeasures;
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.15 }));
    act(() => useCanvasStore.getState().setCamera({ x: 30, y: 20, zoom: 0.15 }));
    expect(othersDrawn()).toEqual([]);
    // Back in: each sticky once more, in full, its fit kept from before.
    act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 0.5 }));
    expect(drawnOnce()).toEqual(stickies);
    expect(objectEl("s0").querySelector("[data-low-detail]")).toBeNull();
    expect(textMeasures).toBe(measured);
  });

  it("an edit to one object (a peer's, say) draws only that object", () => {
    renderBoard();
    act(() => {
      const s5 = find("s5") as WhiteboardSticky;
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...s5, content: "Changed", version: s5.version + 1 });
    });
    expect(objectEl("s5").textContent).toContain("Changed");
    expect(othersDrawn("s5")).toEqual([]);
  });

  it("a mind map's parent keeps its collapse toggle without drawing again", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["m19"]));
    expect(screen.getByRole("button", { name: "Collapse children" })).toBeTruthy();
    renders.clear();
    // A sticky moves (a peer's): the map's nodes don't draw, and the
    // parent still knows it has children.
    act(() => {
      const s1 = find("s1")!;
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...s1, x: s1.x + 3, version: s1.version + 1 });
    });
    expect(othersDrawn("s1")).toEqual([]);
    expect(screen.getByRole("button", { name: "Collapse children" })).toBeTruthy();
  });

  it("rich text is sanitised once per string, not on every draw", () => {
    // Every sticky's text is rich: 4 strings among them.
    useWorkspaceStore.setState({
      whiteboardObjects: bigBoard().map((o, i) =>
        o.type === "sticky" ? { ...o, content: `<p>Rich <strong>${i % 4}</strong></p>` } : o
      ),
    });
    const sanitise = vi.mocked(sanitizeRichHtml);
    sanitise.mockClear();
    renderBoard();
    expect(sanitise).toHaveBeenCalledTimes(4);
    expect(objectEl("s0").querySelector("strong")?.textContent).toBe("0");
    // Drawn again from scratch (the board opened again): none at all.
    cleanup();
    sanitise.mockClear();
    renderBoard();
    expect(sanitise).not.toHaveBeenCalled();
  });

  it("a dot vote's ballots draw only the stickies whose numbers changed", () => {
    renderBoard();
    const me = useBoardSessionStore.getState().selfId!;
    // The vote starts: each sticky it covers shows its dot button, once.
    act(() => {
      startBoardDotVote({ scope: { kind: "board", ids: [] }, budget: 3, stacking: true });
    });
    const stickies = bigBoard().filter((o) => o.type === "sticky");
    expect(othersDrawn(...stickies.map((o) => o.id))).toEqual([]);
    expect(Math.max(...Array.from(renders.values()))).toBe(1);
    const voteId = useBoardSessionStore.getState().session!.vote!.id;
    renders.clear();
    // My dot on one: that sticky alone (the dots left reach the others'
    // buttons, never the stickies).
    act(() => void setMyDots(me, { s1: 1 }));
    expect(Array.from(renders.keys())).toEqual(["s1"]);
    expect(
      objectEl("s2").querySelector('[aria-label="0 of your dots on Idea 2, add one, 2 left"]')
    ).not.toBeNull();
    renders.clear();
    // A click on another's button: that one.
    act(() => {
      fireEvent.click(objectEl("s2").querySelector("[data-dot-add]")!);
    });
    expect(Array.from(renders.keys())).toEqual(["s2"]);
    renders.clear();
    // Someone else's ballot before the reveal: nothing shows, nothing
    // draws, the board itself neither (its facilitator's count of who
    // voted is as it was: Sam has a dot left to place).
    world.renders = 0;
    act(() => void receiveBallot({ v: 1, voteId, by: "sam", seq: 1, dots: { s3: 2 } }));
    expect(othersDrawn()).toEqual([]);
    expect(world.renders).toBe(0);
    // Revealed: then a ballot that moves a dot draws its two stickies only.
    act(() => void revealBoardDotVote(true));
    renders.clear();
    act(() => void receiveBallot({ v: 1, voteId, by: "sam", seq: 2, dots: { s3: 1, s4: 1 } }));
    expect(Array.from(renders.keys()).sort()).toEqual(["s3", "s4"]);
  });
});
