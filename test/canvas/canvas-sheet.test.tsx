/**
 * CanvasSheet: the board's one sheet (its drawers, panels and phone
 * sheets). A dialog of its own (never aria-modal) with its own scrim, so
 * Amr is never hidden from screen readers nor made inert, and stays
 * tappable over it; swipe-to-close only from its handle and header, never
 * from a scroll in its body; Escape closes it and keeps the board's
 * selection, after every layer above it has had the key; Back closes it
 * (CloseWatcher); Tab leaves a panel; focus goes back to what opened it, or
 * to the board.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  CanvasSheet,
  SHEET_BOTTOM,
  sheetBottom,
  sheetPlacement,
  type CanvasSheetProps,
} from "@/app/(tools)/canvas/components/canvas-sheet";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { AMR_SHEET_ATTR, AMR_SHEET_CLOSE_EVENT } from "@/lib/layout/amr-sheet";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import {
  claimPanelEscape,
  defaultCanvasShortcuts,
  escapeTakenAbove,
  makeShortcutHandler,
} from "@/lib/whiteboard/keyboard";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { touchPointer } from "./touch-harness";

const realMatchMedia = window.matchMedia;

/** Media queries in `matching` match; every other one doesn't. */
function mockMedia(matching: string[]) {
  window.matchMedia = ((query: string) => ({
    matches: matching.includes(query),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
const phonePortrait = () => mockMedia([COMPACT_BOARD_MEDIA]);
const phoneLandscape = () => mockMedia([COMPACT_BOARD_MEDIA, "(orientation: landscape)"]);

beforeEach(() => {
  useMascotStore.setState({ corner: "bottomRight" });
});

afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  document.documentElement.removeAttribute(AMR_SHEET_ATTR);
  document.body.innerHTML = "";
});

function Sheet(props: Partial<CanvasSheetProps> & { onOpenChange?: (open: boolean) => void }) {
  return (
    <CanvasSheet
      open
      onOpenChange={() => {}}
      title="Thread"
      closeLabel="Close thread"
      size="half"
      {...props}
    >
      {props.children ?? (
        <>
          <p>Body</p>
          <button type="button">Inside</button>
        </>
      )}
    </CanvasSheet>
  );
}

/** Amr's launcher, as panel-parts renders it. */
function AmrLauncher({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" data-amr-button="" aria-label="Ask Amr" onClick={onClick}>
      Amr
    </button>
  );
}

describe("sheetPlacement and the bottom edge", () => {
  it("is the side panel on a wider screen, a bottom sheet in portrait, a side sheet away from Amr in landscape", () => {
    expect(sheetPlacement(false, false, "bottomRight")).toBe("panel");
    expect(sheetPlacement(false, true, "bottomRight")).toBe("panel");
    expect(sheetPlacement(true, false, "bottomRight")).toBe("bottom");
    expect(sheetPlacement(true, true, "bottomRight")).toBe("left");
    expect(sheetPlacement(true, true, "topRight")).toBe("left");
    expect(sheetPlacement(true, true, "bottomLeft")).toBe("right");
    expect(sheetPlacement(true, true, "topLeft")).toBe("right");
  });

  it("stops above Amr's band, or above the keyboard if that's higher", () => {
    expect(sheetBottom(0)).toBe(`max(${SHEET_BOTTOM}, 0px)`);
    expect(sheetBottom(312.4)).toBe(`max(${SHEET_BOTTOM}, 312px)`);
  });
});

describe("CanvasSheet on a wider screen", () => {
  it("is the board's right-hand panel: named, not modal, no scrim", () => {
    render(<Sheet />);
    const sheet = screen.getByRole("dialog", { name: "Thread" });
    expect(sheet).toHaveAttribute("data-sheet-placement", "panel");
    expect(sheet).not.toHaveAttribute("aria-modal");
    expect(sheet).toHaveClass("right-3", BOARD_Z.boardSheet);
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
  });

  it("Escape closes it and leaves the board's selection alone", () => {
    const onOpenChange = vi.fn();
    const cancel = vi.fn();
    const board = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
    window.addEventListener("keydown", board);
    try {
      render(<Sheet onOpenChange={onOpenChange} />);
      const inside = screen.getByRole("button", { name: "Inside" });
      inside.focus();
      expect(fireEvent.keyDown(inside, { key: "Escape" })).toBe(false);
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(cancel).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", board);
    }
  });

  it("leaves an Escape in a field on the board to the field, staying open", () => {
    const onOpenChange = vi.fn();
    render(
      <>
        <textarea aria-label="Sticky text" />
        <Sheet onOpenChange={onOpenChange} />
      </>
    );
    const field = screen.getByRole("textbox", { name: "Sticky text" });
    act(() => field.focus());
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("stays open for a press or focus on the board beside it", () => {
    const onOpenChange = vi.fn();
    render(
      <>
        <div data-canvas-board="" tabIndex={0} data-testid="board" />
        <Sheet onOpenChange={onOpenChange} />
      </>
    );
    const board = screen.getByTestId("board");
    fireEvent.pointerDown(board);
    board.focus();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(board);
  });

  it("moves focus in as it opens, unless told not to", async () => {
    const { unmount } = render(<Sheet />);
    await waitFor(() =>
      expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true)
    );
    unmount();
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    render(<Sheet autoFocus={false} />);
    await act(async () => {});
    expect(document.activeElement).toBe(outside);
  });
});

describe("CanvasSheet on a phone", () => {
  it("opens from the bottom in portrait, and from the side away from Amr in landscape", () => {
    phonePortrait();
    const { unmount } = render(<Sheet />);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "bottom");
    unmount();

    phoneLandscape();
    useMascotStore.setState({ corner: "bottomRight" });
    const second = render(<Sheet />);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "left");
    second.unmount();

    useMascotStore.setState({ corner: "topLeft" });
    render(<Sheet />);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "right");
  });

  it("a half sheet has a scrim that closes it; a peek has none", () => {
    phonePortrait();
    const onOpenChange = vi.fn();
    const { unmount } = render(<Sheet onOpenChange={onOpenChange} />);
    const scrim = screen.getByTestId("canvas-sheet-scrim");
    expect(scrim).toHaveClass(BOARD_Z.boardScrim);
    fireEvent.click(scrim);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    unmount();

    const onPeekChange = vi.fn();
    render(
      <>
        <div data-testid="board" />
        <Sheet size="peek" onOpenChange={onPeekChange} />
      </>
    );
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
    // A tap on the board never dismisses a peek.
    fireEvent.pointerDown(screen.getByTestId("board"));
    fireEvent.click(screen.getByTestId("board"));
    expect(onPeekChange).not.toHaveBeenCalled();
  });

  it("keeps Amr visible to screen readers and tappable over a modal sheet", () => {
    phonePortrait();
    const ask = vi.fn();
    render(
      <>
        <AmrLauncher onClick={ask} />
        <Sheet />
      </>
    );
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
    expect(screen.getByTestId("canvas-sheet-scrim")).toBeInTheDocument();
    // Never aria-modal, nothing outside aria-hidden or inert.
    expect(sheet).not.toHaveAttribute("aria-modal");
    const launcher = screen.getByRole("button", { name: "Ask Amr" });
    expect(launcher.closest("[aria-hidden='true']")).toBeNull();
    expect(launcher.closest("[inert]")).toBeNull();
    // His layer (z-50) is above the sheet's and its scrim's.
    const z = (cls: string) => Number(/\d+/.exec(cls)?.[0]);
    expect(z(BOARD_Z.boardSheet)).toBeLessThan(50);
    expect(z(BOARD_Z.boardScrim)).toBeLessThan(50);
    // Focus can go to him: the trap lets it.
    act(() => launcher.focus());
    expect(document.activeElement).toBe(launcher);
    fireEvent.click(launcher);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("brings focus that strays to the page back into a modal sheet", async () => {
    phonePortrait();
    render(
      <>
        <button type="button">Elsewhere</button>
        <Sheet />
      </>
    );
    const sheet = screen.getByRole("dialog");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(sheet.contains(document.activeElement)).toBe(true);
  });

  it("closes on a swipe down its handle, never on a scroll in its body that the browser cancels", () => {
    phonePortrait();
    const onOpenChange = vi.fn();
    render(<Sheet onOpenChange={onOpenChange} />);
    const sheet = screen.getByRole("dialog");
    const body = sheet.querySelector<HTMLElement>("[data-sheet-body]")!;
    const grab = sheet.querySelector<HTMLElement>("[data-sheet-grab]")!;

    // A scroll in the body: the browser takes it over and cancels the pointer.
    body.dispatchEvent(touchPointer("pointerdown", { clientX: 100, clientY: 300 }));
    body.dispatchEvent(touchPointer("pointermove", { clientX: 100, clientY: 500 }));
    body.dispatchEvent(touchPointer("pointercancel", { clientX: 100, clientY: 500 }));
    expect(onOpenChange).not.toHaveBeenCalled();

    // Nor does a cancelled pull on the handle.
    grab.dispatchEvent(touchPointer("pointerdown", { clientX: 100, clientY: 300 }));
    grab.dispatchEvent(touchPointer("pointercancel", { clientX: 100, clientY: 500 }));
    expect(onOpenChange).not.toHaveBeenCalled();

    // A finished swipe down the handle does.
    grab.dispatchEvent(touchPointer("pointerdown", { clientX: 100, clientY: 300 }));
    grab.dispatchEvent(touchPointer("pointerup", { clientX: 100, clientY: 420 }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stands its bottom edge above the keyboard", () => {
    phonePortrait();
    const listeners = new Set<() => void>();
    const vv = {
      height: 800,
      offsetTop: 0,
      scale: 1,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    };
    const realVv = Object.getOwnPropertyDescriptor(window, "visualViewport");
    const realHeight = Object.getOwnPropertyDescriptor(document.documentElement, "clientHeight");
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    Object.defineProperty(document.documentElement, "clientHeight", {
      value: 800,
      configurable: true,
    });
    try {
      render(<Sheet />);
      const sheet = screen.getByRole("dialog");
      expect(sheet.style.bottom).toBe(`max(${SHEET_BOTTOM}, 0px)`);
      // The keyboard comes up: the visual viewport shrinks by 320 px.
      vv.height = 480;
      act(() => listeners.forEach((fn) => fn()));
      expect(sheet.style.bottom).toBe(`max(${SHEET_BOTTOM}, 320px)`);
    } finally {
      if (realVv) Object.defineProperty(window, "visualViewport", realVv);
      else delete (window as { visualViewport?: unknown }).visualViewport;
      if (realHeight) Object.defineProperty(document.documentElement, "clientHeight", realHeight);
      else delete (document.documentElement as { clientHeight?: unknown }).clientHeight;
    }
  });
});

/** A phone's visual viewport `height` px tall, the keyboard taking it from below. */
function phoneViewport(height: number) {
  const listeners = new Set<() => void>();
  const vv = {
    height,
    offsetTop: 0,
    scale: 1,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const realVv = Object.getOwnPropertyDescriptor(window, "visualViewport");
  const realHeight = Object.getOwnPropertyDescriptor(document.documentElement, "clientHeight");
  Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
  Object.defineProperty(document.documentElement, "clientHeight", {
    value: height,
    configurable: true,
  });
  return {
    keyboard(px: number) {
      vv.height = height - px;
      act(() => listeners.forEach((fn) => fn()));
    },
    restore() {
      if (realVv) Object.defineProperty(window, "visualViewport", realVv);
      else delete (window as { visualViewport?: unknown }).visualViewport;
      if (realHeight) Object.defineProperty(document.documentElement, "clientHeight", realHeight);
      else delete (document.documentElement as { clientHeight?: unknown }).clientHeight;
    },
  };
}

describe("a side sheet on a landscape phone (812x375)", () => {
  const footer = (
    <div className="p-3">
      <textarea aria-label="Reply" className="h-16" />
      <button type="button">Send</button>
    </div>
  );

  it("has no handle row: its header takes the swipe", () => {
    phonePortrait();
    const { unmount } = render(<Sheet />);
    expect(document.querySelector("[data-sheet-grab] .h-11")).not.toBeNull();
    unmount();

    phoneLandscape();
    const onOpenChange = vi.fn();
    render(<Sheet onOpenChange={onOpenChange} />);
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAttribute("data-sheet-placement", "left");
    const grab = sheet.querySelector<HTMLElement>("[data-sheet-grab]")!;
    expect(grab.querySelector(".h-11")).toBeNull();
    expect(within(grab).getByRole("heading", { name: "Thread" })).toBeInTheDocument();
    // A swipe left across the header closes it.
    grab.dispatchEvent(touchPointer("pointerdown", { clientX: 200, clientY: 80 }));
    grab.dispatchEvent(touchPointer("pointerup", { clientX: 60, clientY: 80 }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("scrolls its body and footer as one, the footer pinned until the keyboard leaves no room", () => {
    phoneLandscape();
    const phone = phoneViewport(375);
    try {
      render(<Sheet footer={footer} />);
      const sheet = screen.getByRole("dialog");
      const scroll = sheet.querySelector<HTMLElement>("[data-sheet-scroll]")!;
      const body = sheet.querySelector<HTMLElement>("[data-sheet-body]")!;
      const reply = screen.getByRole("textbox", { name: "Reply" });
      const foot = reply.closest<HTMLElement>("[data-sheet-footer]")!;
      // The footer is in the sheet's one scroller, after the body (which
      // doesn't scroll on its own): it can't be pushed below the sheet.
      expect(scroll).toHaveClass("overflow-y-auto", "min-h-0", "flex-1");
      expect(scroll.contains(foot)).toBe(true);
      expect(body.contains(foot)).toBe(false);
      expect(body).not.toHaveClass("overflow-y-auto");
      expect(foot).toHaveClass("sticky", "bottom-0");

      reply.focus();
      const into = vi.fn();
      reply.scrollIntoView = into;
      // A 190 px keyboard: the sheet is 375 - 56 - 190 = 129 px, less than
      // its header and footer. The footer scrolls with the body.
      phone.keyboard(190);
      expect(sheet.style.bottom).toBe(`max(${SHEET_BOTTOM}, 190px)`);
      expect(foot).not.toHaveClass("sticky");
      expect(into).toHaveBeenCalledWith({ block: "nearest" });

      phone.keyboard(0);
      expect(foot).toHaveClass("sticky", "bottom-0");
    } finally {
      phone.restore();
    }
  });

  it("a bottom sheet keeps its footer under its own scrolling body", () => {
    phonePortrait();
    render(<Sheet footer={footer} />);
    const sheet = screen.getByRole("dialog");
    const scroll = sheet.querySelector<HTMLElement>("[data-sheet-scroll]")!;
    const body = sheet.querySelector<HTMLElement>("[data-sheet-body]")!;
    const foot = screen.getByRole("textbox", { name: "Reply" }).closest("[data-sheet-footer]")!;
    expect(scroll).not.toHaveClass("overflow-y-auto");
    expect(body).toHaveClass("overflow-y-auto", "min-h-0", "flex-1");
    expect(body.contains(foot)).toBe(false);
    expect(foot).not.toHaveClass("sticky");
  });
});

/** The board's Escape (cancel, else clear the selection), on window. */
function boardEscape() {
  const cancel = vi.fn();
  const handler = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
  window.addEventListener("keydown", handler);
  return { cancel, cleanup: () => window.removeEventListener("keydown", handler) };
}

/** Amr's desktop panel, as mascot-assistant writes its Escape (panelEscape). */
function AmrPanel({ onClose }: { onClose: () => void }) {
  const panelEscape = (e: ReactKeyboardEvent) => {
    if (e.key !== "Escape" || e.nativeEvent.defaultPrevented) return;
    e.preventDefault();
    onClose();
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div role="dialog" aria-label="Amr" data-agent-sheet-root="" onKeyDown={panelEscape}>
      <textarea aria-label="Ask Amr anything" />
      <button type="button">History</button>
    </div>
  );
}

describe("CanvasSheet's Escape waits for the layers above it", () => {
  it("lets a sticky's rich-text editor commit on Escape, staying open", async () => {
    const onCommit = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <>
        <TiptapInlineEditor initialText="Ship it" onCommit={onCommit} label="Sticky text" />
        <Sheet onOpenChange={onOpenChange} autoFocus={false} />
      </>
    );
    const editor = await screen.findByRole("textbox", { name: "Sticky text" });
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("leaves Amr's panel its Escape, from his chat field or a button in it", () => {
    const closeAmr = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <>
        <AmrPanel onClose={closeAmr} />
        <Sheet onOpenChange={onOpenChange} escapeAnywhere autoFocus={false} />
      </>
    );
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Ask Amr anything" }), {
      key: "Escape",
    });
    expect(closeAmr).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "History" }), { key: "Escape" });
    expect(closeAmr).toHaveBeenCalledTimes(2);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("keeps an Escape in its own text field in the field, staying open", () => {
    const onOpenChange = vi.fn();
    render(
      <Sheet onOpenChange={onOpenChange}>
        <input aria-label="Brainstorm topic" />
      </Sheet>
    );
    const field = screen.getByRole("textbox", { name: "Brainstorm topic" });
    act(() => field.focus());
    fireEvent.keyDown(field, { key: "Escape" });
    // And one an input method is composing with.
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("leaves an Escape a menu or popover above it took to that layer", () => {
    const onOpenChange = vi.fn();
    const { cancel, cleanup: done } = boardEscape();
    const radixMenu = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener("keydown", radixMenu, true);
    try {
      render(<Sheet onOpenChange={onOpenChange} />);
      const inside = screen.getByRole("button", { name: "Inside" });
      act(() => inside.focus());
      fireEvent.keyDown(inside, { key: "Escape" });
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(cancel).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", radixMenu, true);
      done();
    }
  });

  it("a panel leaves an Escape from the board to the board, and to the other panels", () => {
    const onOpenChange = vi.fn();
    const closePicker = vi.fn();
    const picker = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      closePicker();
    };
    const { cancel, cleanup: done } = boardEscape();
    try {
      render(
        <>
          <div data-canvas-board="" tabIndex={0} data-testid="board" />
          <Sheet onOpenChange={onOpenChange} autoFocus={false} />
        </>
      );
      const board = screen.getByTestId("board");
      act(() => board.focus());
      fireEvent.keyDown(board, { key: "Escape" });
      expect(cancel).toHaveBeenCalledTimes(1);
      // The Diagrams picker (a panel closer, added after the sheet's).
      document.addEventListener("keydown", picker);
      fireEvent.keyDown(board, { key: "Escape" });
      expect(closePicker).toHaveBeenCalledTimes(1);
      expect(onOpenChange).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", picker);
      done();
    }
  });

  it("with escapeAnywhere, an Escape from the board closes it and the other panels, keeping the selection", () => {
    const onOpenChange = vi.fn();
    const closePicker = vi.fn();
    const picker = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      closePicker();
    };
    const { cancel, cleanup: done } = boardEscape();
    try {
      render(
        <>
          <div data-canvas-board="" tabIndex={0} data-testid="board" />
          <Sheet onOpenChange={onOpenChange} escapeAnywhere autoFocus={false} />
        </>
      );
      document.addEventListener("keydown", picker);
      fireEvent.keyDown(screen.getByTestId("board"), { key: "Escape" });
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(closePicker).toHaveBeenCalledTimes(1);
      expect(cancel).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", picker);
      done();
    }
  });
});

describe("CanvasSheet and Tab", () => {
  function Panel() {
    return (
      <>
        <button type="button">AI toggle</button>
        <div data-canvas-board="" tabIndex={0} data-testid="board" />
        <Sheet>
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Sheet>
      </>
    );
  }

  it("lets Tab out of a panel: to the board, or back to what opened it", async () => {
    const toggle = document.createElement("button");
    toggle.textContent = "Opener";
    document.body.append(toggle);
    toggle.focus();
    render(<Panel />);
    const sheet = screen.getByRole("dialog");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    // No invisible focus guards added to the page.
    expect(document.querySelector("[data-radix-focus-guard]")).toBeNull();

    const last = screen.getByRole("button", { name: "Last action" });
    act(() => last.focus());
    expect(fireEvent.keyDown(last, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByTestId("board"));

    const close = screen.getByRole("button", { name: "Close thread" });
    act(() => close.focus());
    expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(toggle);
  });

  it("leaves Tab between its own controls alone", () => {
    render(<Panel />);
    const first = screen.getByRole("button", { name: "First action" });
    act(() => first.focus());
    expect(fireEvent.keyDown(first, { key: "Tab" })).toBe(true);
  });

  it("keeps Tab inside a modal sheet, wrapping at the ends", () => {
    phonePortrait();
    render(<Panel />);
    const close = screen.getByRole("button", { name: "Close thread" });
    const last = screen.getByRole("button", { name: "Last action" });
    act(() => last.focus());
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});

describe("a modal sheet's trap and the layers above it", () => {
  it("leaves focus to the site header and to a menu or dialog opened over it", async () => {
    phonePortrait();
    render(
      <>
        <header data-chrome="header">
          <button type="button">Account</button>
        </header>
        <div role="menu" aria-label="Account menu" tabIndex={-1} data-testid="menu" />
        <button type="button">Elsewhere</button>
        <Sheet />
      </>
    );
    const sheet = screen.getByRole("dialog", { name: "Thread" });
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    const account = screen.getByRole("button", { name: "Account" });
    act(() => account.focus());
    expect(document.activeElement).toBe(account);
    const menu = screen.getByTestId("menu");
    act(() => menu.focus());
    expect(document.activeElement).toBe(menu);
    // The page under the scrim still can't keep it.
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(sheet.contains(document.activeElement)).toBe(true);
  });
});

/** A sheet that closes itself when asked to. */
function OpenSheet() {
  const [open, setOpen] = useState(true);
  return <Sheet open={open} onOpenChange={setOpen} />;
}

describe("CanvasSheet and Back", () => {
  it("closes on Back through a CloseWatcher, made as it opens and destroyed as it closes", () => {
    const made: { onclose: ((e: Event) => void) | null; destroy: () => void }[] = [];
    class FakeCloseWatcher {
      onclose: ((e: Event) => void) | null = null;
      destroy = vi.fn();
      constructor() {
        made.push(this);
      }
    }
    (window as { CloseWatcher?: unknown }).CloseWatcher = FakeCloseWatcher;
    try {
      render(<OpenSheet />);
      expect(made).toHaveLength(1);
      act(() => made[0].onclose?.(new Event("close")));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(made[0].destroy).toHaveBeenCalled();
    } finally {
      delete (window as { CloseWatcher?: unknown }).CloseWatcher;
    }
  });
});

describe("CanvasSheet and Amr's sheet", () => {
  it("asks Amr's sheet to close as it opens, and closes when his opens", async () => {
    const askedToClose = vi.fn();
    document.addEventListener(AMR_SHEET_CLOSE_EVENT, askedToClose);
    document.documentElement.setAttribute(AMR_SHEET_ATTR, "");
    const onOpenChange = vi.fn();
    try {
      render(<Sheet onOpenChange={onOpenChange} />);
      expect(askedToClose).toHaveBeenCalledTimes(1);
      // He closed; now he opens again, over ours.
      document.documentElement.removeAttribute(AMR_SHEET_ATTR);
      document.documentElement.setAttribute(AMR_SHEET_ATTR, "");
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    } finally {
      document.removeEventListener(AMR_SHEET_CLOSE_EVENT, askedToClose);
    }
  });
});

describe("CanvasSheet focus on close", () => {
  function Harness({ withTrigger }: { withTrigger: boolean }) {
    const [open, setOpen] = useState(false);
    const [showTrigger, setShowTrigger] = useState(true);
    return (
      <>
        <div data-canvas-board="" tabIndex={0} data-testid="board" />
        {showTrigger && (
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (!withTrigger) setShowTrigger(false);
            setOpen(false);
          }}
        >
          Shut
        </button>
        <Sheet open={open} onOpenChange={setOpen} />
      </>
    );
  }

  it("goes back to what opened it", async () => {
    render(<Harness withTrigger />);
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Close thread" }));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("goes back to what opened it when its effects run twice (React's StrictMode)", async () => {
    // A sheet mounted as it opens (the Board menu's way): StrictMode runs
    // its open effects, their cleanups, and the effects again. The second
    // run finds focus already inside and moves none: the sheet must still
    // hand focus back, and to the opener, not to its own close button.
    function MountOnOpen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          {open && <Sheet open onOpenChange={setOpen} />}
        </>
      );
    }
    render(
      <StrictMode>
        <MountOnOpen />
      </StrictMode>
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("falls back to the board when what opened it is gone", async () => {
    render(<Harness withTrigger={false} />);
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);
    const sheet = await screen.findByRole("dialog");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    // Closed from outside it (the trigger leaves with it).
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    fireEvent.click(screen.getByRole("button", { name: "Shut" }));
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("board")));
  });
});

describe("CanvasSheet in the board's portal host", () => {
  it("renders into the host, with its scrim, carrying the board's theme", async () => {
    phonePortrait();
    render(
      <BoardPortalHost>
        <div data-testid="page">
          <Sheet />
        </div>
      </BoardPortalHost>
    );
    const sheet = await screen.findByRole("dialog");
    const host = document.querySelector("[data-board-portal-host]")!;
    expect(host).toHaveClass("board-stage");
    expect(host.contains(sheet)).toBe(true);
    expect(host.contains(screen.getByTestId("canvas-sheet-scrim"))).toBe(true);
    expect(screen.getByTestId("page").contains(sheet)).toBe(false);
  });

  it("one open as the page loads waits for the host: it mounts once, there, and moves no focus", async () => {
    let mounts = 0;
    function Probe() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return <p>Probe</p>;
    }
    render(
      <BoardPortalHost>
        <div data-canvas-board="" tabIndex={0} data-testid="board" />
        <Sheet autoFocus={false}>
          <Probe />
        </Sheet>
      </BoardPortalHost>
    );
    const sheet = await screen.findByRole("dialog");
    // Past any focus handed back by a copy that left.
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(document.querySelector("[data-board-portal-host]")!.contains(sheet)).toBe(true);
    expect(mounts).toBe(1);
    expect(document.activeElement).not.toBe(screen.getByTestId("board"));
  });
});
