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
  PANEL_EDGES,
  SHEET_BOTTOM,
  SIDE_SHEET_WIDTH,
  sheetBottom,
  sheetPlacement,
  type CanvasSheetProps,
} from "@/app/(tools)/canvas/components/canvas-sheet";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { AMR_SHEET_ATTR, AMR_SHEET_CLOSE_EVENT } from "@/lib/layout/amr-sheet";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import {
  claimPanelEscape,
  defaultCanvasShortcuts,
  escapeTakenAbove,
  makeShortcutHandler,
} from "@/lib/whiteboard/keyboard";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { cssPx } from "../layout/css-px";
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

beforeEach(() => {});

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
  it("is the side panel on a wider screen, a bottom sheet in portrait, a side sheet in landscape", () => {
    expect(sheetPlacement(false, false)).toBe("panel");
    expect(sheetPlacement(false, true)).toBe("panel");
    expect(sheetPlacement(true, false)).toBe("bottom");
    expect(sheetPlacement(true, true)).toBe("right");
  });

  it("stops above the page's own foot, or above the keyboard if that's higher", () => {
    expect(sheetBottom(0)).toBe(`max(${SHEET_BOTTOM}, 0px)`);
    expect(sheetBottom(312.4)).toBe(`max(${SHEET_BOTTOM}, 312px)`);
  });
});

describe("a phone's sheet under the app's notices", () => {
  const at = (notices: string) => ({
    vh: 667,
    vars: { "--header-h": "0px", "--shell-notice-h": notices },
  });
  const style = () => screen.getByRole("dialog").style;

  it("starts below them, from the bottom and from the side", () => {
    // 375x667, the storage warning up: a sheet's title and Close were under it.
    phonePortrait();
    render(<Sheet size="full" />);
    expect(cssPx(style().top, at("177px"))).toBe(177);
    expect(cssPx(style().top, at("0px"))).toBe(0);
    cleanup();
    phoneLandscape();
    render(<Sheet size="half" />);
    expect(cssPx(style().top, at("177px"))).toBe(177);
  });

  it("is half the screen, or what they leave of it", () => {
    phonePortrait();
    render(<Sheet size="half" />);
    expect(cssPx(style().height, at("177px"))).toBe(333.5);
    expect(cssPx(style().height, at("400px"))).toBe(267);
  });
});

/** Where the panel stands in a window `h` px tall with `notices` px of the app's notices up. */
function panelAt(h: number, notices: number, rem = 16, coarse = false) {
  const at = {
    percent: h,
    rem,
    vars: {
      "--shell-notice-h": `${notices}px`,
      "--header-h": "3.5rem",
      "--bar-above": coarse ? "5rem" : "4.5rem",
      "--bar-below": coarse ? "4.75rem" : "4.25rem",
    },
  };
  const top = cssPx(PANEL_EDGES.top, at);
  const bottom = h - cssPx(PANEL_EDGES.bottom, at);
  return { top, bottom, height: bottom - top };
}

describe("the panel's edges", () => {
  it("clear the site's header and the board's bars, and move down with the board under a notice", () => {
    for (const [h, rem] of [
      [768, 16],
      [325, 16],
      [650, 32],
    ]) {
      // With no notice they're where they were, in a short window too.
      expect(panelAt(h, 0, rem)).toMatchObject({ top: 8 * rem, bottom: h - 4.25 * rem });
      expect(panelAt(h, 0, rem, true)).toMatchObject({ top: 8.5 * rem, bottom: h - 4.75 * rem });
    }
    expect(panelAt(768, 101)).toEqual({ top: 229, bottom: 700, height: 471 });
    expect(panelAt(520, 101)).toEqual({ top: 229, bottom: 452, height: 223 });
  });

  it("close up, over the bars, where a notice would leave the panel only its title", () => {
    // 200% zoom on a laptop: one notice left it 28 px tall, two turned it inside out.
    expect(panelAt(325, 101)).toEqual({ top: 165, bottom: 317, height: 152 });
    // And 200% text.
    expect(panelAt(650, 209, 32)).toEqual({ top: 337, bottom: 634, height: 297 });
    for (const rem of [16, 20, 24, 32]) {
      for (let h = 300; h <= 900; h += 20) {
        for (const notices of [44, 81, 101, 162, 209, h / 2]) {
          const was = panelAt(h, 0, rem);
          const is = panelAt(h, notices, rem);
          const at = `${h} px, ${notices} px of notices, ${rem} px text`;
          // As tall as it was, or 10rem, or all there is under the header.
          const room = h - notices - 3.5 * rem - rem;
          expect(is.height, at).toBeGreaterThanOrEqual(Math.min(was.height, 10 * rem, room) - 0.01);
          // Never over the header, nor off the screen.
          expect(is.top, at).toBeGreaterThanOrEqual(notices + 4 * rem);
          expect(is.bottom, at).toBeLessThanOrEqual(h - 0.5 * rem);
        }
      }
    }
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
  it("opens from the bottom in portrait, and from the right in landscape", () => {
    phonePortrait();
    const { unmount } = render(<Sheet />);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "bottom");
    unmount();

    // Across from the dock, a column down the board's left there.
    phoneLandscape();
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

  it("stays open for the click of the tap that opened it, and closes at one of its scrim's own", () => {
    phonePortrait();
    const onOpenChange = vi.fn();
    render(<Sheet onOpenChange={onOpenChange} />);
    const scrim = screen.getByTestId("canvas-sheet-scrim");
    // A tap that puts a comment on the board opens its sheet as the finger
    // lifts: its mouse press and click land here. Neither closes it, nor
    // takes focus from its field.
    expect(fireEvent.mouseDown(scrim, { detail: 1 })).toBe(false);
    fireEvent.click(scrim, { detail: 1 });
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(scrim);
    // This press does take focus: a field saves as it's left (a frame's name).
    expect(fireEvent.mouseDown(scrim, { detail: 1 })).toBe(true);
    fireEvent.click(scrim, { detail: 1 });
    expect(onOpenChange).toHaveBeenCalledWith(false);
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
    const handle = "[data-sheet-grab] > [aria-hidden='true']";
    expect(document.querySelector(handle)).not.toBeNull();
    unmount();

    phoneLandscape();
    const onOpenChange = vi.fn();
    render(<Sheet onOpenChange={onOpenChange} />);
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAttribute("data-sheet-placement", "right");
    const grab = sheet.querySelector<HTMLElement>("[data-sheet-grab]")!;
    expect(document.querySelector(handle)).toBeNull();
    expect(within(grab).getByRole("heading", { name: "Thread" })).toBeInTheDocument();
    // A swipe right across the header closes it.
    grab.dispatchEvent(touchPointer("pointerdown", { clientX: 500, clientY: 80 }));
    grab.dispatchEvent(touchPointer("pointerup", { clientX: 640, clientY: 80 }));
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
      // What hangs over it still does, where this short sheet can scroll to it.
      expect(foot).toHaveClass("relative");
      expect(into).toHaveBeenCalledWith({ block: "nearest" });

      phone.keyboard(0);
      expect(foot).toHaveClass("sticky", "bottom-0");
    } finally {
      phone.restore();
    }
  });

  it("has a least width on a phone held upright, the dock's column in view beside a half one", () => {
    // It opens from the side there as well, once the board is wider than tall.
    phonePortrait();
    act(() => useBoardChromeStore.setState({ dockColumn: true }));
    try {
      render(<Sheet />);
      expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "right");
    } finally {
      act(() => useBoardChromeStore.setState({ dockColumn: false }));
    }
    const width = (size: "half" | "full", vw: number, rem = 16) =>
      cssPx(SIDE_SHEET_WIDTH[size], { vw, rem });
    // On its side: half the screen, as ever, or 22rem.
    expect([568, 667, 844].map((w) => width("half", w))).toEqual([284, 333.5, 352]);
    // Upright: half was 160 px, and cut the comment thread's Delete off.
    expect([320, 375, 430].map((w) => width("half", w))).toEqual([256, 280, 280]);
    for (const rem of [16, 20, 24, 32]) {
      for (const w of [320, 375, 430]) {
        const most = Math.max(w / 2, w - 4 * rem);
        expect(width("half", w, rem), `${w} px, ${rem} px text`).toBeLessThanOrEqual(most);
      }
    }
    // A full one: 70%, as ever, or 28rem. Upright that cut the Board menu's Fit off.
    expect([568, 667, 844].map((w) => Math.round(width("full", w)))).toEqual([398, 448, 448]);
    expect([320, 375, 430].map((w) => width("full", w))).toEqual([320, 320, 320]);
    // Never wider than the screen.
    expect(width("full", 375, 32)).toBe(375);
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

describe("a sheet with no room for its footer", () => {
  const footer = (
    <div className="p-3">
      <textarea aria-label="Reply" className="h-16" />
      <button type="button">Send</button>
    </div>
  );
  /** jsdom has no layout: what the sheet's scroller and its footer measure, px. */
  const measured = { room: 0, footer: 0 };
  let sizes: (() => void)[] = [];
  /** The browser lays the sheet out again, with `room` px for the body and the footer. */
  const layOut = (room: number) => {
    measured.room = room;
    act(() => sizes.forEach((report) => report()));
  };
  const parts = () => {
    const sheet = screen.getByRole("dialog");
    const scroll = sheet.querySelector<HTMLElement>("[data-sheet-scroll]")!;
    const body = sheet.querySelector<HTMLElement>("[data-sheet-body]")!;
    const foot = sheet.querySelector<HTMLElement>("[data-sheet-footer]")!;
    return { scroll, body, foot };
  };
  /** One scroller around the two, or the body's own with the footer pinned under it. */
  const scrollsAsOne = () => {
    const { scroll, body, foot } = parts();
    const one = scroll.classList.contains("overflow-y-auto");
    // Exactly one of them scrolls.
    expect(body.classList.contains("overflow-y-auto")).toBe(!one);
    if (one) expect(foot).not.toHaveClass("sticky");
    // What hangs over the footer (a list of teammates) hangs from it, and from
    // the sheet where this scroller would cut it off.
    expect(foot.classList.contains("relative")).toBe(!one);
    return one;
  };

  beforeEach(() => {
    Object.assign(measured, { room: 300, footer: 131 });
    sizes = [];
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
      return this.hasAttribute("data-sheet-scroll") ? measured.room : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement
    ) {
      return this.hasAttribute("data-sheet-footer") ? measured.footer : 0;
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(changed: ResizeObserverCallback) {
          sizes.push(() => changed([], this as unknown as ResizeObserver));
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("style");
  });

  it("scrolls the panel's body and footer as one, its field brought back, until there is room again", () => {
    render(<Sheet footer={footer} />);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "panel");
    expect(scrollsAsOne()).toBe(false);
    const reply = screen.getByRole("textbox", { name: "Reply" });
    act(() => reply.focus());
    const into = vi.fn();
    reply.scrollIntoView = into;

    // A notice comes up in a short window: the panel is 152 px, 41 of it its
    // title, and the footer's buttons were below the screen for good.
    layOut(111);
    expect(scrollsAsOne()).toBe(true);
    expect(into).toHaveBeenCalledWith({ block: "nearest" });
    expect(reply).toHaveFocus();

    // Room for the footer's buttons beside the body's own padding, and a pixel
    // less, where their feet would be cut off.
    layOut(143);
    expect(scrollsAsOne()).toBe(false);
    layOut(142);
    expect(scrollsAsOne()).toBe(true);
    layOut(143);
    // The padding is more at a larger text size.
    document.documentElement.style.fontSize = "20px";
    layOut(145);
    expect(scrollsAsOne()).toBe(true);
    layOut(146);
    expect(scrollsAsOne()).toBe(false);
  });

  it("leaves a thread's buttons where they are in a small window with no notice up", () => {
    // 1366x768 at 200% zoom: 145 for the thread and the 131 its reply field and
    // buttons take.
    render(<Sheet footer={footer} />);
    layOut(145);
    expect(scrollsAsOne()).toBe(false);
    cleanup();
    // 360x640 in Chrome: a page of 512, so a half sheet of 256 and 182 of it.
    phonePortrait();
    render(<Sheet footer={footer} />);
    layOut(182);
    expect(scrollsAsOne()).toBe(false);
  });

  it("leaves the body a line at least while a notice is up", () => {
    // 1366x650 at 150% zoom, the newer copy's notice up: 33 were left over the
    // buttons under a version's picture.
    document.documentElement.style.setProperty("--shell-notice-h", "61px");
    render(<Sheet footer={footer} />);
    layOut(131 + 33);
    expect(scrollsAsOne()).toBe(true);
    layOut(131 + 40);
    expect(scrollsAsOne()).toBe(false);
    // Closed: as with none.
    document.documentElement.style.removeProperty("--shell-notice-h");
    layOut(131 + 33);
    expect(scrollsAsOne()).toBe(false);
  });

  it("keeps its place as the other box takes over the scrolling", () => {
    // As in a browser: a box that doesn't scroll is at its top.
    const top = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")!.get!;
    vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
      return this.classList.contains("overflow-y-auto") ? (top.call(this) as number) : 0;
    });
    render(<Sheet footer={footer} />);
    const { scroll, body } = parts();
    body.scrollTop = 120;
    layOut(111);
    expect(scrollsAsOne()).toBe(true);
    expect(scroll.scrollTop).toBe(120);
    // Its own place from here on: laid out again, it stays where it is.
    scroll.scrollTop = 80;
    layOut(112);
    expect(scroll.scrollTop).toBe(80);
    layOut(300);
    expect(scrollsAsOne()).toBe(false);
    expect(body.scrollTop).toBe(80);
  });

  it("knows it as the sheet opens, with no ResizeObserver to tell it", () => {
    measured.room = 111;
    vi.stubGlobal("ResizeObserver", undefined);
    render(<Sheet footer={footer} />);
    expect(scrollsAsOne()).toBe(true);
  });

  it("with the keyboard up keeps the reply and its buttons in view while they fit", () => {
    phonePortrait();
    const phone = phoneViewport(553);
    try {
      render(<Sheet footer={footer} />);
      expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet-placement", "bottom");
      // Short of the padding the body has whatever its height (p-3).
      layOut(140);
      expect(scrollsAsOne()).toBe(true);
      phone.keyboard(260);
      expect(scrollsAsOne()).toBe(false);
      // A notice up as well.
      document.documentElement.style.setProperty("--shell-notice-h", "61px");
      layOut(140);
      expect(scrollsAsOne()).toBe(false);
      layOut(130);
      expect(scrollsAsOne()).toBe(true);
    } finally {
      phone.restore();
    }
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

  it("lets the keyboard go to a toast for its Undo, and takes focus back from a tap on it", () => {
    phonePortrait();
    render(<Sheet />);
    // As sonner lists its toasts.
    const toasts = document.createElement("ol");
    toasts.setAttribute("data-sonner-toaster", "true");
    const undo = document.createElement("button");
    toasts.append(undo);
    document.body.append(toasts);
    const inside = screen.getByRole("button", { name: "Inside" });
    inside.focus();
    const byKeyboard = vi.spyOn(undo, "matches").mockReturnValue(true);
    undo.focus();
    expect(document.activeElement).toBe(undo);
    inside.focus();
    byKeyboard.mockReturnValue(false);
    undo.focus();
    expect(document.activeElement).toBe(inside);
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
