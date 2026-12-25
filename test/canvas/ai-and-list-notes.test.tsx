/**
 * Notes the board makes from plain words (typed in the board's list, from
 * the AI, imported from another tool) show every one of those words, also
 * when they start like a tag: "<Button> breaks on Safari".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { shapeFixture, stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
/** The AI panel, as its answers reach the board. */
interface AiPanel {
  onApplyStickies: (texts: string[]) => void;
  onApplyClusterSummary: (cluster: { bbox: Rect }, text: string) => void;
  onApplyTextUpdates: (updates: Record<string, string>) => void;
}
const ai = vi.hoisted(() => ({ panel: null as unknown }));
vi.mock("@/app/(tools)/canvas/components/ai-insights-panel", () => ({
  AIInsightsPanel: (props: AiPanel) => {
    ai.panel = props;
    return null;
  },
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import type { Rect } from "@/lib/geometry/bbox";
import { importFromOkrs, importFromRisks } from "@/lib/whiteboard/cross-tool-import";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Okr, Risk, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const WORDS = "<Button> breaks on Safari";
const STORED = "<p>&lt;Button&gt; breaks on Safari</p>";

const stickies = (objects: readonly WhiteboardObject[]) =>
  objects.flatMap((o) => (o.type === "sticky" ? [o.content] : []));
const onBoard = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const panel = () => ai.panel as AiPanel;

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  // Something on the board, so its first-run help stays away.
  useWorkspaceStore.setState({ whiteboardObjects: [shapeFixture("rect", { boardId: BOARD })] });
  useCanvasStore.setState({ selection: [], tool: "select", camera: { x: 0, y: 0, zoom: 1 } });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  useBoardChromeStore.setState({ sheet: null });
  ai.panel = null;
});

function openBoard() {
  const actions = renderHook(() => useOpenCanvasActions());
  render(<WhiteboardCanvas boardId={BOARD} />);
  return () => actions.result.current!;
}

describe("a note made from plain words", () => {
  it("shows them all when added from the board's list", () => {
    const actions = openBoard();
    act(() => {
      actions().addTo({ kind: "open" }, "On the board", `${WORDS}\nPlain words`);
    });
    expect(stickies(onBoard())).toEqual([STORED, "Plain words"]);
    expect(document.body).toHaveTextContent(WORDS);
  });

  it("shows them all when the AI wrote them", () => {
    openBoard();
    act(() => useBoardChromeStore.getState().openSheet("ai"));
    act(() => panel().onApplyStickies([WORDS]));
    act(() => panel().onApplyClusterSummary({ bbox: { x: 0, y: 0, w: 10, h: 10 } }, WORDS));
    expect(stickies(onBoard())).toEqual([STORED, STORED]);
  });

  it("shows them all when the AI rewrote it", () => {
    useWorkspaceStore.setState({
      whiteboardObjects: [stickyFixture({ id: "s1", boardId: BOARD, content: "<p>Old</p>" })],
    });
    openBoard();
    act(() => useBoardChromeStore.getState().openSheet("ai"));
    act(() => panel().onApplyTextUpdates({ s1: WORDS }));
    expect(stickies(onBoard())).toEqual([STORED]);
  });

  it("shows them all when imported, a key result's progress still on its own line", () => {
    const risk = { id: "r1", title: WORDS, probability: 3, impact: 3 } as Risk;
    expect(stickies(importFromRisks(BOARD, [risk]))).toEqual([STORED]);
    const kr = { id: "k1", title: "Cut <2s loads", baseline: 0, current: 45, target: 100 };
    const okr = { id: "o1", objective: "Faster", keyResults: [kr] } as unknown as Okr;
    expect(stickies(importFromOkrs(BOARD, [okr]))).toEqual([
      "Faster",
      "<p>Cut &lt;2s loads</p><p>45%</p>",
    ]);
  });
});
