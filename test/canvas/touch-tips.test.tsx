import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  CanvasTouchTips,
  TOUCH_TIPS_COMPACT,
  TOUCH_TIPS_MS,
  TOUCH_TIPS_SEEN_KEY,
  touchTipsCopy,
} from "@/app/(tools)/canvas/components/canvas-touch-tips";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";

/**
 * First-visit touch tips (mobile audit #72): they were a 7 s bottom toast
 * over the tool rail, the board CTA and Amr, promising a two-finger pan
 * and a long-press menu that didn't work. Now they sit inside the board
 * and say only what the board does.
 */

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CanvasTouchTips", () => {
  it("promises only gestures that work", () => {
    expect(touchTipsCopy(false)).toMatchInlineSnapshot(
      `"Drag to pan · Pinch to zoom · Long-press for more · Double-tap an item to edit"`
    );
    // Viewers edit nothing; the board menu is theirs too.
    expect(touchTipsCopy(true)).toMatchInlineSnapshot(
      `"Drag to pan · Pinch to zoom · Long-press for more"`
    );
  });

  it("shows once per device, inside the board, letting touches through", () => {
    const { unmount } = render(<CanvasTouchTips enabled readOnly={false} />);
    const note = screen.getByRole("note", { name: "Touch tips" });
    expect(note).toHaveTextContent(touchTipsCopy(false));
    expect(note).toHaveClass("pointer-events-none", "absolute");
    const dismiss = screen.getByRole("button", { name: "Dismiss touch tips" });
    expect(dismiss).toHaveClass("pointer-events-auto", "h-11", "w-11");
    expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBe("1");
    fireEvent.click(dismiss);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    unmount();

    render(<CanvasTouchTips enabled readOnly={false} />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("goes away on its own", () => {
    vi.useFakeTimers();
    render(<CanvasTouchTips enabled readOnly />);
    expect(screen.getByRole("note")).toHaveTextContent(touchTipsCopy(true));
    act(() => {
      vi.advanceTimersByTime(TOUCH_TIPS_MS);
    });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("goes out of view while paused, its countdown held, and comes back with its full time", () => {
    vi.useFakeTimers();
    const { rerender } = render(<CanvasTouchTips enabled readOnly={false} />);
    expect(screen.getByRole("note")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(TOUCH_TIPS_MS - 1000);
    });
    rerender(<CanvasTouchTips enabled readOnly={false} paused />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    // Long past its time: still held.
    act(() => {
      vi.advanceTimersByTime(TOUCH_TIPS_MS * 3);
    });
    rerender(<CanvasTouchTips enabled readOnly={false} />);
    expect(screen.getByRole("note")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(TOUCH_TIPS_MS - 1);
    });
    expect(screen.getByRole("note")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("counts as seen only once the card is on screen", () => {
    // The board often starts below the fold on a phone: the flag and the
    // countdown wait for the card to scroll into view.
    vi.useFakeTimers();
    const observers: { cb: IntersectionObserverCallback; disconnect: () => void }[] = [];
    class FakeObserver {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
        observers.push(this);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    }
    // Set by hand, not vi.stubGlobal: unstubAllGlobals would also drop
    // test/setup.ts's matchMedia stub.
    const g = globalThis as { IntersectionObserver?: unknown };
    const original = g.IntersectionObserver;
    g.IntersectionObserver = FakeObserver;
    try {
      render(<CanvasTouchTips enabled readOnly={false} />);
      const note = screen.getByRole("note");
      const report = (ratio: number) =>
        act(() => {
          observers.at(-1)!.cb(
            [
              {
                isIntersecting: ratio > 0,
                intersectionRatio: ratio,
              } as IntersectionObserverEntry,
            ],
            observers.at(-1) as unknown as IntersectionObserver
          );
        });
      // Below the fold: still waiting, long past the countdown.
      report(0);
      act(() => {
        vi.advanceTimersByTime(TOUCH_TIPS_MS * 2);
      });
      expect(note).toBeInTheDocument();
      expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBeNull();
      // Barely peeking in doesn't count either.
      report(0.2);
      expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBeNull();
      // On screen: remembered, and the countdown starts now.
      report(0.6);
      expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBe("1");
      act(() => {
        vi.advanceTimersByTime(TOUCH_TIPS_MS - 1);
      });
      expect(screen.getByRole("note")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    } finally {
      if (original === undefined) delete g.IntersectionObserver;
      else g.IntersectionObserver = original;
    }
  });

  it("says what a compact board's dock holds, first", () => {
    expect(touchTipsCopy(false, "tools")).toMatchInlineSnapshot(
      `"Tools are in the dock below · Drag to pan · Pinch to zoom · Long-press for more · Double-tap an item to edit"`
    );
    expect(touchTipsCopy(true, "comment")).toMatchInlineSnapshot(
      `"Comment is in the dock below · Drag to pan · Pinch to zoom · Long-press for more"`
    );
    // A viewer has no dock: the copy is as it was.
    expect(touchTipsCopy(true, null)).toBe(touchTipsCopy(true));
  });

  it("stands over a compact board's dock, saying what's in it", () => {
    const real = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query === COMPACT_BOARD_MEDIA,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      const { unmount } = render(<CanvasTouchTips enabled readOnly={false} />);
      const note = screen.getByRole("note");
      expect(note).toHaveTextContent(touchTipsCopy(false, "tools"));
      // Over the bottom row (its room, as the stage publishes it), and over
      // a page's note there (the guest's local-only alert): no rail to
      // clear, and the top bar has the top. As wide as the row, not the
      // board, so a one-line row's tips stay out of Amr's corner.
      expect(TOUCH_TIPS_COMPACT).toBe(
        "compact-board:!top-auto compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)] compact-board:!left-[var(--board-row-left,0.5rem)] compact-board:!right-[var(--board-row-right,0.5rem)]"
      );
      expect(note).toHaveClass(...TOUCH_TIPS_COMPACT.split(" "));
      unmount();
      localStorage.clear();
      render(<CanvasTouchTips enabled readOnly canComment />);
      expect(screen.getByRole("note")).toHaveTextContent(touchTipsCopy(true, "comment"));
    } finally {
      window.matchMedia = real;
    }
  });

  it("sits below the tag filter row, which would cover its dismiss button", () => {
    // On touch TagFilterRow (z-10) starts 68-72 px down, under the 54 px
    // board toolbar, and ends by 118 px with its clear-filter button.
    render(<CanvasTouchTips enabled readOnly={false} />);
    expect(screen.getByRole("note")).toHaveClass("top-[7.5rem]");
  });

  it("stays away on mouse devices", () => {
    render(<CanvasTouchTips enabled={false} readOnly={false} />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBeNull();
  });

  it("is no longer a bottom toast over the tool rail and Amr", () => {
    const src = readFileSync(
      join(process.cwd(), "src/app/(tools)/canvas/components/whiteboard-canvas.tsx"),
      "utf8"
    );
    expect(src).not.toContain("Tablet tips");
    expect(src).toContain("<CanvasTouchTips");
  });

  it("waits for the board's first object, clear of the empty-board card", () => {
    // The "Start your board" card sits in the tips' band (top-[7.5rem])
    // on a phone or a short landscape board, and the tips (z-[6], 95%
    // opaque) would hide its heading and Templates / Import buttons. The
    // empty board's own hint already gives the pinch and two-finger pan.
    const src = readFileSync(
      join(process.cwd(), "src/app/(tools)/canvas/components/whiteboard-canvas.tsx"),
      "utf8"
    );
    expect(src.match(/<CanvasTouchTips\b/g)).toHaveLength(1);
    // Paused while presenting (presentation-touch has the behaviour), and
    // on a phone while a guest's role card is up (guest-first-run has it).
    expect(src).toMatch(/\{objects\.length > 0 && \(?\s*<CanvasTouchTips\b/);
    expect(src).toMatch(
      /paused=\{presentationFrameIndex !== null \|\| \(compactBoard && roleCardOpen\)\}/
    );
    expect(src).not.toMatch(/presentationFrameIndex === null && \(?\s*<CanvasTouchTips\b/);
  });
});
