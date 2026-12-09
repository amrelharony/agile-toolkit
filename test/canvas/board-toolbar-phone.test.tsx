import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { setScroll } from "./scroll-metrics";

/**
 * The board toolbar (mobile audit #19, #20, #66, #71; mobile-first PR 7).
 * A compact board has its top bar instead, so this bar is hidden there
 * from the first paint; on wider screens it is centred clear of the tool
 * rail and the presence chips. Rename, New and Delete moved into its Board
 * menu (Delete asks first), its controls are 44 px on touch, the mic sits
 * in its view group, and its strip fades at the end that still hides
 * controls.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import { ToolbarTop } from "@/app/(tools)/canvas/components/toolbar-top";
import { COARSE_SCROLL_FADE, scrollFadeMask } from "@/app/(tools)/canvas/hooks/use-scroll-edges";
import type { VoiceInput } from "@/app/(tools)/canvas/hooks/use-voice-input";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "wb_toolbar_test";

beforeEach(() => {
  const now = new Date().toISOString();
  useWorkspaceStore
    .getState()
    .upsertWhiteboard({ id: BOARD, name: "My first board", createdAt: now, updatedAt: now });
  useCanvasStore.getState().setActiveBoard(BOARD);
});
afterEach(() => {
  for (const b of useWorkspaceStore.getState().whiteboards ?? []) {
    if (b.id === BOARD || b.name.startsWith("Board ")) {
      useWorkspaceStore.getState().removeWhiteboard(b.id);
    }
  }
  useCanvasStore.getState().setActiveBoard(null);
});

/** The scrolling strip of controls, and the bar framing it. */
const strip = () =>
  screen.getByRole("combobox", { name: "Active board" }).closest(".overflow-x-auto") as HTMLElement;
const bar = () => strip().parentElement as HTMLElement;

/** Opens the Board menu (Radix opens on a primary pointerdown). */
function openBoardMenu() {
  const trigger = screen.getByRole("button", { name: "Board" });
  fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
  return screen.getByRole("menu");
}

const IDLE = { connecting: false, listening: false, liveText: "", interim: "", error: null };
const voice = (supported = true): VoiceInput => ({
  supported,
  readOnly: false,
  start: vi.fn(),
  stop: vi.fn(),
  dismissError: vi.fn(),
  subscribe: () => () => {},
  getState: () => IDLE,
});

describe("ToolbarTop layout", () => {
  it("is hidden on a compact board, where the top bar takes its place", () => {
    render(<ToolbarTop />);
    // `!`: a width variant can't bring it back on a landscape phone.
    expect(bar()).toHaveClass("compact-board:!hidden");
  });

  it("keeps clear of the rail and the presence chips, centred as before", () => {
    render(<ToolbarTop />);
    // 4.5rem in from each side with no presence chips: the same centre
    // and width cap (100% - 9rem) as before. With chips, the right side
    // is the room they publish (presence-room).
    expect(bar()).toHaveClass(
      "left-[4.5rem]",
      "right-[max(4.5rem,var(--board-presence-room,0px))]",
      "mx-auto",
      "top-3",
      "w-max",
      "max-w-[max(10rem,calc(100%-4.5rem-max(4.5rem,var(--board-presence-room,0px))))]"
    );
    expect(bar()).not.toHaveClass("inset-x-0");
    // The controls are the bar's only content.
    expect(bar().children).toHaveLength(1);
  });
});

describe("ToolbarTop's mic", () => {
  it("has no mic unless it's handed the board's dictation", () => {
    render(<ToolbarTop />);
    expect(screen.queryByRole("button", { name: /voice input/i })).toBeNull();
  });

  it("puts the board's one mic in the view group", () => {
    render(<ToolbarTop voice={voice()} />);
    const mic = screen.getByRole("button", { name: "Start voice input" });
    const present = screen.getByRole("button", { name: "Enter presentation mode" });
    expect(mic.parentElement).toBe(present.parentElement);
    expect(mic).toHaveClass("min-touch-coarse", "w-7", "h-7");
  });
});

describe("ToolbarTop board picker and Board menu", () => {
  it("gives the board picker and the menu touch sizes", () => {
    render(<ToolbarTop />);
    const select = screen.getByRole("combobox", { name: "Active board" });
    expect(select).toHaveClass("pointer-coarse:min-h-11", "max-w-[160px]");
    expect(select.className).not.toMatch(/max-w-\[120px\]/);
    expect(screen.getByRole("button", { name: "Board" })).toHaveClass("min-touch-coarse");
    expect(screen.getByRole("button", { name: "Enter presentation mode" })).toHaveClass(
      "min-touch-coarse"
    );
    // The pencil, the trash and New left the bar for the menu.
    expect(screen.queryByRole("button", { name: /^Rename board/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "New" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete current board/ })).toBeNull();
  });

  it("offers Rename, New board and Delete board in the Board menu", () => {
    render(<ToolbarTop />);
    const menu = openBoardMenu();
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((i) =>
      i.textContent?.trim()
    );
    expect(items).toEqual(["Rename…", "New board", "Delete board…"]);
  });

  it("renames in place from the menu, the field taking focus", async () => {
    render(<ToolbarTop />);
    const menu = openBoardMenu();
    const rename = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((i) =>
      i.textContent?.includes("Rename")
    )!;
    act(() => {
      fireEvent.click(rename);
    });
    const field = await screen.findByRole("textbox", { name: "Board name" });
    expect(field).toHaveValue("My first board");
    fireEvent.change(field, { target: { value: "Retro" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(useWorkspaceStore.getState().whiteboards?.find((b) => b.id === BOARD)?.name).toBe(
      "Retro"
    );
  });
});

describe("ToolbarTop scroll cue", () => {
  it("fades the strip's hidden end on touch", () => {
    render(<ToolbarTop />);
    const s = strip();
    expect(s).toHaveClass(...COARSE_SCROLL_FADE.split(" "));
    expect(s.style.getPropertyValue("--scroll-fade")).toBe("none");
    setScroll(s, { scrollLeft: 0, clientWidth: 316, scrollWidth: 527 });
    fireEvent.scroll(s);
    expect(s.style.getPropertyValue("--scroll-fade")).toBe(
      scrollFadeMask("x", { before: false, after: true })
    );
  });
});
