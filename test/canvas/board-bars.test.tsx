import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { boardActions, openMenu, pickRow, rows } from "./board-bars-harness";

/**
 * The bars over a wider board (canvas-client): the board's card top left
 * (its menu, Saved, Undo and Redo), the session's top right (people, mic,
 * AI, Session, Present, Share), and View, Help and Amr on the bottom one.
 * They hold what the page's action bar, the board toolbar and the page
 * around the board had. A compact board has its top bar instead.
 */

const h = vi.hoisted(() => ({
  visitor: true,
  history: { undo: vi.fn(), redo: vi.fn() },
  undo: { canUndo: false, canRedo: false },
  presence: null as null | { snapshot: { peers: unknown[] } },
  preload: vi.fn(),
}));
// Opening Export starts fetching the image library (lib/whiteboard/export).
vi.mock("@/lib/whiteboard/export", async (real) => ({
  ...(await real<typeof import("@/lib/whiteboard/export")>()),
  preloadImageExport: h.preload,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
vi.mock("@/lib/auth/use-is-owner", async (real) => ({
  ...(await real<typeof import("@/lib/auth/use-is-owner")>()),
  useOwnerState: () => ({ settled: true, visitor: h.visitor, isOwner: !h.visitor }),
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", () => ({
  useOpenCanvasActions: () => h.history,
}));
vi.mock("@/app/(tools)/canvas/use-undo-stack", async (real) => ({
  ...(await real<typeof import("@/app/(tools)/canvas/use-undo-stack")>()),
  useUndoAvailability: () => h.undo,
}));
vi.mock("@/app/(tools)/canvas/hooks/use-board-presence", async (real) => ({
  ...(await real<typeof import("@/app/(tools)/canvas/hooks/use-board-presence")>()),
  useOpenBoardPresence: () => h.presence,
}));

import { AskAmr } from "@/app/(tools)/canvas/components/ask-amr";
import { BoardBar } from "@/app/(tools)/canvas/components/board-bar";
import { HelpMenu } from "@/app/(tools)/canvas/components/help-menu";
import { SessionBar } from "@/app/(tools)/canvas/components/session-bar";
import { ViewMenu } from "@/app/(tools)/canvas/components/view-menu";
import type { VoiceInput } from "@/app/(tools)/canvas/hooks/use-voice-input";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWheelMode } from "@/app/(tools)/canvas/lib/wheel-input";
import { BOARD_EXPORT_FORMATS } from "@/app/(tools)/canvas/lib/export-formats";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useAgentStore } from "@/lib/agent/store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { closeBoardSession, openBoardSession } from "@/lib/whiteboard/session-store";

const A = "wb_bars_a";
const B = "wb_bars_b";

beforeAll(() => {
  // Radix menus lean on layout APIs jsdom doesn't have.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  h.visitor = true;
  h.undo = { canUndo: false, canRedo: false };
  h.presence = null;
  h.history.undo.mockClear();
  h.history.redo.mockClear();
  h.preload.mockClear();
  const now = new Date().toISOString();
  const ws = useWorkspaceStore.getState();
  ws.upsertWhiteboard({ id: A, name: "Retro", createdAt: now, updatedAt: now });
  ws.upsertWhiteboard({ id: B, name: "Planning", createdAt: now, updatedAt: now });
  useCanvasStore.getState().setActiveBoard(A);
  openBoardSession({ boardId: A, selfId: "me", anchorOwnerId: "me" });
});
afterEach(() => {
  cleanup();
  closeBoardSession(A);
  for (const b of useWorkspaceStore.getState().whiteboards ?? []) {
    useWorkspaceStore.getState().removeWhiteboard(b.id);
  }
  useCanvasStore.getState().setActiveBoard(null);
  useBoardChromeStore.getState().closeSheet();
});

type Mode = "editor" | "commenter" | "viewer";
function boardBar(mode: Mode = "editor") {
  const actions = boardActions();
  const onExport = vi.fn();
  render(<BoardBar mode={mode} actions={actions} onExport={onExport} />);
  return { actions, onExport };
}
const nameButton = () => screen.getByRole("button", { name: /Board menu$/ });

describe("the board's card", () => {
  it("shows the board's name, and everything about the boards in its menu", () => {
    boardBar();
    expect(nameButton()).toHaveAccessibleName("Board: Retro. Board menu");
    const menu = openMenu(/Board menu$/);
    expect(rows(menu)).toEqual([
      "Retro",
      "Planning",
      "See all boards",
      "New board",
      "Rename…",
      "Duplicate",
      "Earlier versions…",
      "Templates…",
      "Import…",
      "Export",
      "History",
      "Activity",
      "Back up boards…",
      "Delete board…",
    ]);
    expect(screen.getByRole("menuitemradio", { name: "Retro" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("opens another board, and makes a new one", () => {
    boardBar();
    openMenu(/Board menu$/);
    act(() => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Planning" }));
    });
    expect(useCanvasStore.getState().activeBoardId).toBe(B);
    expect(nameButton()).toHaveAccessibleName(/Planning/);
    const count = useWorkspaceStore.getState().whiteboards?.length ?? 0;
    openMenu(/Board menu$/);
    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "New board" }));
    });
    expect(useWorkspaceStore.getState().whiteboards).toHaveLength(count + 1);
  });

  it("renames in place: Enter saves, Escape doesn't, and focus goes back to the name", async () => {
    boardBar();
    openMenu(/Board menu$/);
    await pickRow("Rename…");
    const field = screen.getByRole("textbox", { name: "Board name" });
    expect(field).toHaveValue("Retro");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "Team retro" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(nameButton()).toHaveAccessibleName(/Team retro/);
    await waitFor(() => expect(nameButton()).toHaveFocus());

    openMenu(/Board menu$/);
    await pickRow("Rename…");
    const again = screen.getByRole("textbox", { name: "Board name" });
    fireEvent.change(again, { target: { value: "Oops" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(nameButton()).toHaveAccessibleName(/Team retro/);
  });

  it("gives focus back to its button when History closes", async () => {
    boardBar();
    openMenu(/Board menu$/);
    await pickRow("History");
    const drawer = await screen.findByRole("dialog", { name: "Tool history" });
    act(() => {
      fireEvent.keyDown(drawer, { key: "Escape" });
    });
    await waitFor(() => expect(nameButton()).toHaveFocus());
  });

  it("runs Templates, Import and Activity once the menu has gone, focus on its button", async () => {
    const { actions } = boardBar();
    for (const [row, id] of [
      ["Templates…", "templates"],
      ["Import…", "import"],
      ["Activity", "activity"],
    ] as const) {
      const focused: (Element | null)[] = [];
      vi.mocked(actions[id].run).mockImplementation(() => {
        focused.push(document.activeElement, screen.queryByRole("menu"));
      });
      openMenu(/Board menu$/);
      await pickRow(row);
      expect(actions[id].run).toHaveBeenCalledTimes(1);
      expect(focused).toEqual([nameButton(), null]);
    }
  });

  it("exports in every format", async () => {
    const { onExport } = boardBar();
    openMenu(/Board menu$/);
    act(() => screen.getByRole("menuitem", { name: "Export" }).focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    for (const f of BOARD_EXPORT_FORMATS) {
      expect(await screen.findByRole("menuitem", { name: f.label })).toBeInTheDocument();
    }
    expect(BOARD_EXPORT_FORMATS.map((f) => f.id)).toEqual([
      "png",
      "svg",
      "jpg",
      "pdf",
      "frames",
      "csv",
      "pptx",
      "json",
    ]);
    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "SVG vector" }));
    });
    expect(onExport).toHaveBeenCalledWith("svg");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("starts fetching the image library as Export opens, not before", async () => {
    boardBar();
    openMenu(/Board menu$/);
    expect(h.preload).not.toHaveBeenCalled();
    act(() => screen.getByRole("menuitem", { name: "Export" }).focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(await screen.findByRole("menuitem", { name: "PDF document" })).toBeInTheDocument();
    expect(h.preload).toHaveBeenCalledTimes(1);
  });

  it("undoes and redoes, greyed out with nothing to undo", () => {
    boardBar();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
    cleanup();
    h.undo = { canUndo: true, canRedo: true };
    boardBar();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    expect(h.history.undo).toHaveBeenCalledTimes(1);
    expect(h.history.redo).toHaveBeenCalledTimes(1);
  });

  it("tells a visitor their boards are in this browser; the owner has no such line or row", () => {
    boardBar();
    expect(screen.getByRole("button", { name: /^Saved in this browser/ })).toBeInTheDocument();
    cleanup();
    h.visitor = false;
    boardBar();
    openMenu(/Board menu$/);
    expect(screen.queryByRole("menuitem", { name: "Back up boards…" })).toBeNull();
  });

  it.each([
    ["commenter", "You can comment"],
    ["viewer", "View only"],
  ] as const)("shows a %s their role, and only what they can do", (mode, words) => {
    boardBar(mode);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(rows(openMenu(/Board menu$/))).toEqual(["Export", "Activity"]);
  });

  it("is top chrome, and stays out of an exported picture", () => {
    boardBar();
    const card = screen.getByRole("group", { name: "Board" });
    expect(card).toHaveAttribute("data-board-chrome", "top");
    expect(card).toHaveAttribute("data-canvas-export-ignore", "true");
  });
});

const IDLE = { connecting: false, listening: false, liveText: "", interim: "", error: null };
const voice = (): VoiceInput => ({
  supported: true,
  readOnly: false,
  start: vi.fn(),
  stop: vi.fn(),
  dismissError: vi.fn(),
  subscribe: () => () => {},
  getState: () => IDLE,
});

describe("the session's card", () => {
  function sessionBar(mode: Mode = "editor") {
    const { share } = boardActions();
    render(<SessionBar mode={mode} voice={voice()} share={share} />);
    return share;
  }
  const buttons = () =>
    screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);

  it("has the mic, AI, Session, Present and Share for the board's owner", () => {
    const share = sessionBar();
    expect(buttons()).toEqual([
      "Start voice input",
      "AI insights and prompts",
      "Session",
      "Present",
      "Share",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(share.run).toHaveBeenCalledTimes(1);
    expect(rows(openMenu("Session"))).toEqual(["Session timer…", "Dot vote…", "Private writing…"]);
  });

  it("presents from the first frame", () => {
    sessionBar();
    fireEvent.click(screen.getByRole("button", { name: "Present" }));
    expect(useCanvasStore.getState().presentationFrameIndex).toBe(0);
    act(() => useCanvasStore.getState().setPresentationFrameIndex(null));
  });

  it("leaves a viewer Present alone", () => {
    sessionBar("viewer");
    expect(buttons()).toEqual(["Present"]);
  });

  it("shows who's here, opening the People sheet", () => {
    h.presence = {
      snapshot: {
        peers: [{ id: "sam", name: "Sam", color: "#fa0", status: "online", selection: [] }],
      },
    };
    sessionBar();
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(useBoardChromeStore.getState().sheet).toBe("people");
  });
});

describe("View, Help and Amr", () => {
  it("View has the snaps, the minimap (off at first) and scrolling, and stays open", () => {
    act(() => useCanvasStore.getState().setSnapToGrid(false));
    render(<ViewMenu editor />);
    const menu = openMenu("View");
    expect(rows(menu).slice(0, 8)).toEqual([
      "Board as a list…",
      "Frames…",
      "Comments…",
      "Snap to grid",
      "Snap to objects",
      "Minimap",
      "Light board",
      "Show who wrote stickies",
    ]);
    const map = screen.getByRole("menuitemcheckbox", { name: "Minimap" });
    expect(map).toHaveAttribute("aria-checked", "false");
    act(() => {
      fireEvent.click(map);
    });
    expect(useCanvasStore.getState().miniMapOn).toBe(true);
    act(() => {
      fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Snap to grid" }));
    });
    expect(useCanvasStore.getState().snapToGrid).toBe(true);
    act(() => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: /^Trackpad/ }));
    });
    expect(useWheelMode.getState().mode).toBe("trackpad");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    act(() => {
      useWheelMode.getState().setMode("auto");
      useCanvasStore.getState().setMiniMapOn(false);
      useCanvasStore.getState().setSnapToGrid(false);
    });
  });

  it("View has no snapping for someone who can't edit", () => {
    render(<ViewMenu editor={false} />);
    expect(rows(openMenu("View")).slice(0, 4)).toEqual([
      "Board as a list…",
      "Frames…",
      "Comments…",
      "Minimap",
    ]);
  });

  it("View lists the board's frames and its comments", async () => {
    render(<ViewMenu editor />);
    for (const [row, sheet] of [
      ["Frames…", "frames"],
      ["Comments…", "commentList"],
    ]) {
      openMenu("View");
      await pickRow(row);
      expect(useBoardChromeStore.getState().sheet).toBe(sheet);
      act(() => useBoardChromeStore.getState().closeSheet());
    }
  });

  it("Help opens how it works, the shortcuts and the next step, and stars the tool", async () => {
    render(<HelpMenu />);
    for (const [row, sheet] of [
      ["How Canvas works", "howItWorks"],
      [/^Keyboard shortcuts/, "shortcuts"],
      ["Next step and related tools", "nextStep"],
    ] as const) {
      openMenu("Help");
      await pickRow(row);
      expect(useBoardChromeStore.getState().sheet).toBe(sheet);
      act(() => useBoardChromeStore.getState().closeSheet());
    }
    openMenu("Help");
    await pickRow("Add to favorites");
    openMenu("Help");
    await pickRow("Remove from favorites");
  });

  it("Amr's head opens and closes his chat", () => {
    const toggleSheet = vi.spyOn(useAgentStore.getState(), "toggleSheet");
    render(<AskAmr />);
    const amr = screen.getByRole("button", { name: "Ask Amr" });
    expect(amr).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(amr, { detail: 1 });
    expect(toggleSheet.mock.calls.length + Number(useAgentStore.getState().open)).toBeGreaterThan(
      0
    );
    act(() => useAgentStore.setState({ open: true }));
    expect(amr).toHaveAttribute("aria-expanded", "true");
    act(() => useAgentStore.setState({ open: false }));
  });
});
