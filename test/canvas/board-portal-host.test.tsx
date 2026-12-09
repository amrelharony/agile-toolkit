/**
 * BoardPortalHost: where a board's surfaces go (its sheets, drawers, the
 * card's details, its menus). One element at the end of <body>, with no
 * box of its own, carrying the board's theme (`board-stage`) and the touch
 * input-size floor; out of the board viewport, whose own stacking context
 * would hold them under the board's chrome. Each page with a board renders
 * one (/canvas and the guest board); with none, surfaces render in place.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { useEffect, useRef } from "react";
import {
  BOARD_PORTAL_HOST_ATTR,
  BoardPortalHost,
  BoardSurface,
  TOUCH_INPUT_FONT_FLOOR,
  useBoardPortal,
} from "@/app/(tools)/canvas/components/board-portal-host";
import {
  BoardContextMenu,
  type BoardMenuActions,
} from "@/app/(tools)/canvas/components/board-context-menu";

beforeAll(() => {
  // Radix menus lean on layout APIs jsdom doesn't have.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(cleanup);

const host = () => document.querySelector<HTMLElement>(`[${BOARD_PORTAL_HOST_ATTR}]`);

const FLOOR =
  "pointer-coarse:[&_:is(textarea,select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),[contenteditable]:not([contenteditable=false])):not([data-own-font])]:![font-size:max(16px,1rem)]";

describe("BoardPortalHost", () => {
  it("puts one boxless host at the end of <body>, with the board's theme and the input floor", () => {
    render(
      <BoardPortalHost>
        <p>Page</p>
      </BoardPortalHost>
    );
    expect(screen.getByText("Page")).toBeInTheDocument();
    const el = host()!;
    expect(el.parentElement).toBe(document.body);
    expect(el).toHaveClass("contents", "board-stage", FLOOR);
    expect(TOUCH_INPUT_FONT_FLOOR).toBe(FLOOR);
    expect(document.querySelectorAll(`[${BOARD_PORTAL_HOST_ATTR}]`)).toHaveLength(1);
  });

  it("takes the host away with the page", () => {
    const { unmount } = render(<BoardPortalHost>{null}</BoardPortalHost>);
    expect(host()).not.toBeNull();
    unmount();
    expect(host()).toBeNull();
  });

  it("hands the host to what's inside it, and null outside one", () => {
    expect(renderHook(() => useBoardPortal()).result.current).toBeNull();
    const { result } = renderHook(() => useBoardPortal(), {
      wrapper: ({ children }) => <BoardPortalHost>{children}</BoardPortalHost>,
    });
    expect(result.current).toBe(host());
  });
});

describe("BoardSurface", () => {
  it("renders into the host, out of where it's written", () => {
    render(
      <BoardPortalHost>
        <div data-testid="viewport">
          <BoardSurface>
            <div role="dialog" aria-label="Card details" />
          </BoardSurface>
        </div>
      </BoardPortalHost>
    );
    const dialog = screen.getByRole("dialog", { name: "Card details" });
    expect(host()!.contains(dialog)).toBe(true);
    expect(screen.getByTestId("viewport").contains(dialog)).toBe(false);
  });

  it("waits for the host rather than rendering in place first", () => {
    let mounts = 0;
    function Probe() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return <div role="dialog" aria-label="Card details" />;
    }
    render(
      <BoardPortalHost>
        <div data-testid="viewport">
          <BoardSurface>
            <Probe />
          </BoardSurface>
        </div>
      </BoardPortalHost>
    );
    expect(host()!.contains(screen.getByRole("dialog", { name: "Card details" }))).toBe(true);
    expect(mounts).toBe(1);
  });

  it("renders in place where there's no host", () => {
    render(
      <div data-testid="viewport">
        <BoardSurface>
          <div role="dialog" aria-label="Card details" />
        </BoardSurface>
      </div>
    );
    expect(
      screen.getByTestId("viewport").contains(screen.getByRole("dialog", { name: "Card details" }))
    ).toBe(true);
  });
});

describe("the board's menus in the host", () => {
  const actions: BoardMenuActions = {
    paste: vi.fn(),
    addSticky: vi.fn(),
    addText: vi.fn(),
    comment: vi.fn(),
    say: vi.fn(),
    react: vi.fn(),
    selectAll: vi.fn(),
    fit: vi.fn(),
  };

  function Board() {
    const viewportRef = useRef<HTMLDivElement>(null);
    return (
      <div ref={viewportRef} data-testid="viewport" tabIndex={-1}>
        <BoardContextMenu
          at={{ x: 120, y: 200, side: "top" }}
          onClose={() => {}}
          role="editor"
          actions={actions}
          selectMore={false}
          onSelectMoreChange={() => {}}
          viewportRef={viewportRef}
        />
      </div>
    );
  }

  it("opens the long-press menu in the host, keeping its theme class", () => {
    render(
      <BoardPortalHost>
        <Board />
      </BoardPortalHost>
    );
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(host()!.contains(menu)).toBe(true);
    expect(menu).toHaveClass("board-stage");
  });

  it("falls back to <body> with no host, still in the board's theme", () => {
    render(<Board />);
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(screen.getByTestId("viewport").contains(menu)).toBe(false);
    expect(menu).toHaveClass("board-stage");
  });
});
