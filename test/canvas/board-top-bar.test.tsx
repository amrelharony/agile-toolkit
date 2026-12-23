import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { BoardPeer } from "@/app/(tools)/canvas/hooks/use-board-presence";
import type { VoiceInput } from "@/app/(tools)/canvas/hooks/use-voice-input";

/**
 * A compact board's top bar (mobile-first Canvas PR 7): the board
 * switcher, who else is here, Undo and Redo, the mic and the Board menu, in
 * one 44 px row across the top of the stage. The site's menu too: a phone's
 * board has the header's place.
 */

const h = vi.hoisted(() => ({
  board: { id: "b1", name: "Sprint 12 retro" } as { id: string; name: string } | null,
  peers: [] as BoardPeer[],
}));

vi.mock("@/app/(tools)/canvas/hooks/use-board-management", () => ({
  useBoardManagement: () => ({ board: h.board }),
}));
vi.mock("@/app/(tools)/canvas/hooks/use-board-presence", () => ({
  useOpenBoardPresence: () => ({ snapshot: { peers: h.peers } }),
}));

import { BoardTopBar, TOP_BAR_AVATARS } from "@/app/(tools)/canvas/components/board-top-bar";
import { OPEN_SITE_MENU_EVENT } from "@/lib/layout/site-menu";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";

const IDLE = { connecting: false, listening: false, liveText: "", interim: "", error: null };

function voice(supported = true): VoiceInput {
  return {
    supported,
    readOnly: false,
    start: vi.fn(),
    stop: vi.fn(),
    dismissError: vi.fn(),
    subscribe: () => () => {},
    // A stable snapshot: useSyncExternalStore re-renders on a new one.
    getState: () => IDLE,
  } as unknown as VoiceInput;
}

function peer(n: number): BoardPeer {
  return { id: `p${n}`, name: `Person ${n}`, color: "rgb(10, 20, 30)" };
}

beforeEach(() => {
  h.board = { id: "b1", name: "Sprint 12 retro" };
  h.peers = [];
});

afterEach(() => {
  act(() => {
    useBoardChromeStore.getState().closeSheet();
    useBoardChromeStore.getState().setFindOpen(false);
  });
});

function bar() {
  // A group: it has no arrow-key movement, so it doesn't claim to be a toolbar.
  return screen.getByRole("group", { name: "Board" });
}

describe("BoardTopBar", () => {
  it("shows on a compact board only, as chrome that fits keep below", () => {
    render(<BoardTopBar mode="editor" voice={voice()} />);
    expect(bar()).toHaveClass("hidden", "compact-board:flex", "absolute", "top-2", "h-11");
    expect(bar()).toHaveAttribute("data-board-chrome", "top");
    expect(bar()).toHaveAttribute("data-canvas-export-ignore", "true");
    expect(screen.queryByRole("toolbar", { name: "Board" })).toBeNull();
  });

  it("opens the Boards sheet from the board's name", () => {
    render(<BoardTopBar mode="editor" voice={voice()} />);
    const switcher = within(bar()).getByRole("button", {
      name: "Board: Sprint 12 retro. Switch board",
    });
    expect(switcher).toHaveTextContent("Sprint 12 retro");
    fireEvent.click(switcher);
    expect(useBoardChromeStore.getState().sheet).toBe("boards");
  });

  it("shows who else is here, opening the People sheet", () => {
    h.peers = [peer(1), peer(2), peer(3), peer(4), peer(5)];
    render(<BoardTopBar mode="editor" voice={voice()} />);
    const stack = within(bar()).getByRole("button", { name: "People on this board: 5" });
    // Avatars where the bar has room, a count where it hasn't.
    const [avatars, count] = Array.from(stack.children) as HTMLElement[];
    expect(avatars).toHaveClass("hidden", "@[26rem]:flex");
    expect(avatars.children).toHaveLength(TOP_BAR_AVATARS + 1);
    expect(avatars.lastElementChild).toHaveTextContent("+2");
    expect(count).toHaveClass("@[26rem]:hidden");
    expect(count).toHaveTextContent("5");
    fireEvent.click(stack);
    expect(useBoardChromeStore.getState().sheet).toBe("people");
  });

  it("has no presence stack with nobody else here", () => {
    render(<BoardTopBar mode="editor" voice={voice()} />);
    expect(screen.queryByTestId("top-bar-presence")).toBeNull();
  });

  it("has the board's mic only where the browser can dictate", () => {
    const { rerender } = render(<BoardTopBar mode="editor" voice={voice()} />);
    const mic = within(bar()).getByRole("button", { name: "Start voice input" });
    expect(mic).toHaveClass("h-11", "w-11");
    rerender(<BoardTopBar mode="editor" voice={voice(false)} />);
    expect(within(bar()).queryByRole("button", { name: /voice input/ })).toBeNull();
  });

  it("opens the Board menu, a 44 px button, which has the AI insights", () => {
    render(<BoardTopBar mode="editor" voice={voice()} />);
    const menu = within(bar()).getByRole("button", { name: "Board menu" });
    expect(menu).toHaveClass("h-11", "min-w-11");
    fireEvent.click(menu);
    expect(useBoardChromeStore.getState().sheet).toBe("board");
    expect(within(bar()).queryByRole("button", { name: "AI insights" })).toBeNull();
  });

  it("opens the site's menu, for everyone: there's no header over a phone's board", () => {
    const opened = vi.fn();
    document.addEventListener(OPEN_SITE_MENU_EVENT, opened);
    try {
      render(<BoardTopBar mode="viewer" voice={voice()} />);
      const menu = within(bar()).getByRole("button", { name: "Open navigation" });
      expect(menu).toHaveClass("h-11", "min-w-11");
      fireEvent.click(menu);
      expect(opened).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener(OPEN_SITE_MENU_EVENT, opened);
    }
  });

  it.each([
    ["viewer", "Read-only"],
    ["commenter", "Commenter"],
  ] as const)("shows a %s their role instead of the switcher, with no mic", (mode, label) => {
    render(<BoardTopBar mode={mode} voice={voice()} />);
    expect(within(bar()).getByText(label)).toBeInTheDocument();
    expect(within(bar()).queryByRole("button", { name: /Switch board/ })).toBeNull();
    expect(within(bar()).queryByRole("button", { name: /voice input/ })).toBeNull();
    // The Board menu is theirs too (its Page and Export sections).
    expect(within(bar()).getByRole("button", { name: "Board menu" })).toBeInTheDocument();
  });

  it("steps aside while Find has its place", () => {
    render(<BoardTopBar mode="editor" voice={voice()} />);
    act(() => useBoardChromeStore.getState().setFindOpen(true));
    expect(bar()).toHaveClass("hidden");
    expect(bar()).not.toHaveClass("compact-board:flex");
    act(() => useBoardChromeStore.getState().setFindOpen(false));
    expect(bar()).toHaveClass("compact-board:flex");
  });
});
