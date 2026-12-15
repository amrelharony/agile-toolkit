import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * The guest board's chrome. Its tool rail sat in a 0x0 box at the board's
 * top-left: the rail's own left / top offsets doubled up, and its height
 * (a bottom edge on phones, a 100% cap from sm) had nothing to measure, so
 * it collapsed. It now gets a full-size, click-through box like the zoom
 * controls beside it. And the zoom controls get the board's objects and
 * size, as on /canvas: Fit was missing, and zoom pivoted on the corner.
 *
 * Parity with /canvas (PR 6 of the mobile-first plan): the guest board
 * renders the board's portal host too, so its sheets, drawers and menus
 * get the board's theme and the input floor, and its chrome isn't
 * rendered while presenting (the presentation is inside the board, under
 * the chrome).
 *
 * A compact guest board gets the thumb dock and the utility pill (PR 8),
 * across the board's full width: Amr isn't on this bare route, so there's
 * no reserve for him. With no app header either, --header-h is 0 here.
 * A guest editor's selection swaps the dock for the selection bar, and
 * its Style peek takes the row's place (PR 9).
 */

const h = vi.hoisted(() => ({
  size: { w: 800, h: 600 },
  realtime: true,
  // The board's edit API, which the stubbed board doesn't publish.
  edit: null as unknown,
  // The props the board was given.
  props: null as null | Record<string, unknown>,
}));

vi.mock("@/lib/realtime/supabase-client", () => ({ isRealtimeAvailable: () => h.realtime }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => h.edit,
}));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", async () => {
  const { useEffect } = await import("react");
  return {
    // Reports its measured size, as the real board does once it lays out.
    WhiteboardCanvas: (props: { onViewportSize?: (s: { w: number; h: number }) => void }) => {
      const { onViewportSize } = props;
      h.props = props;
      useEffect(() => {
        onViewportSize?.(h.size);
      }, [onViewportSize]);
      return <div data-testid="whiteboard" />;
    },
  };
});

import { GuestCanvasClient } from "@/app/(guest)/guest/canvas/[boardId]/guest-canvas-client";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import {
  BOARD_BOTTOM_NOTE_VAR,
  CONNECTOR_BANNER_PLACE,
  EMPTY_HINT_COMPACT,
} from "@/app/(tools)/canvas/components/canvas-overlays";
import { TOUCH_TIPS_COMPACT } from "@/app/(tools)/canvas/components/canvas-touch-tips";
import {
  BOARD_PORTAL_HOST_ATTR,
  TOUCH_INPUT_FONT_FLOOR,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import {
  DOCK_ROW_ATTR,
  DOCK_ROW_HIDDEN_ATTR,
} from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";

const PROFILE = { id: "guest-1", displayName: "Guest", color: "#888888" };

function renderGuest(role: "editor" | "viewer" | "commenter" = "editor") {
  return render(
    <GuestCanvasClient boardId="board-1" role={role} profile={PROFILE} ownerId="owner-1" />
  );
}

beforeEach(() => {
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 }, presentationFrameIndex: null });
});

afterEach(() => {
  cleanup();
  h.realtime = true;
  act(() => {
    useWorkspaceStore.setState({ whiteboardObjects: [] });
  });
});

describe("guest board chrome", () => {
  it("hands the board the invite's owner, the board session's anchor (PR 13)", async () => {
    renderGuest("viewer");
    await screen.findByTestId("whiteboard");
    expect(h.props).toMatchObject({ isGuest: true, ownerId: "owner-1", readOnly: true });
  });

  it("gives the tool rail a full-size, click-through box, like the zoom controls", async () => {
    renderGuest();
    const rail = await screen.findByRole("toolbar", { name: "Canvas tools" });
    const box = rail.parentElement as HTMLElement;
    expect(box).toHaveClass("pointer-events-none", "absolute", "inset-0", BOARD_Z.guestChrome);
    expect(box).not.toHaveClass("left-2", "top-2");
    // The rail itself still takes presses.
    expect(rail).toHaveClass("pointer-events-auto");

    const zoom = screen.getByRole("toolbar", { name: "Zoom controls" });
    expect(zoom.closest(".inset-0")).toHaveClass("pointer-events-none", BOARD_Z.guestChrome);
  });

  it("has no rail for a viewer", async () => {
    renderGuest("viewer");
    await screen.findByTestId("whiteboard");
    expect(screen.queryByRole("toolbar", { name: "Canvas tools" })).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Zoom controls" })).toBeInTheDocument();
  });

  it("fits the board to its objects", async () => {
    renderGuest("viewer");
    await screen.findByTestId("whiteboard");
    act(() => {
      useWorkspaceStore.setState({
        whiteboardObjects: [
          stickyFixture({ x: 2000, y: 1000, w: 200, h: 200 }),
          stickyFixture({ x: 2600, y: 1400, w: 200, h: 200 }),
          // Another board's object doesn't count.
          stickyFixture({ boardId: "board-2", x: -5000, y: -5000 }),
        ],
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Fit to content" }));
    const { camera } = useCanvasStore.getState();
    // The objects' middle (2400, 1300) lands in the board's middle.
    expect(camera.x + h.size.w / 2 / camera.zoom).toBeCloseTo(2400);
    expect(camera.y + h.size.h / 2 / camera.zoom).toBeCloseTo(1300);
  });

  it("zooms about the board's centre, not its corner", async () => {
    renderGuest("viewer");
    await screen.findByTestId("whiteboard");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const { camera } = useCanvasStore.getState();
    expect(camera.zoom).toBeGreaterThan(1);
    expect(camera.x + h.size.w / 2 / camera.zoom).toBeCloseTo(h.size.w / 2);
    expect(camera.y + h.size.h / 2 / camera.zoom).toBeCloseTo(h.size.h / 2);
  });
});

describe("guest board parity with /canvas", () => {
  it("renders the board's portal host, with the board's theme and the input floor", async () => {
    renderGuest();
    await screen.findByTestId("whiteboard");
    const host = document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`);
    expect(host).not.toBeNull();
    expect(host!.parentElement).toBe(document.body);
    expect(host).toHaveClass("contents", "board-stage", TOUCH_INPUT_FONT_FLOOR);
  });

  it("doesn't render its chrome while presenting", async () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    renderGuest();
    await screen.findByTestId("whiteboard");
    expect(screen.queryByRole("toolbar", { name: "Canvas tools" })).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "Zoom controls" })).toBeNull();
    act(() => {
      useCanvasStore.setState({ presentationFrameIndex: null });
    });
    expect(screen.getByRole("toolbar", { name: "Canvas tools" })).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Zoom controls" })).toBeInTheDocument();
  });
});

describe("guest board on a compact screen", () => {
  beforeEach(() => {
    // use-compact-board's development override: compact at any size.
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  });
  afterEach(() => {
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  });

  const row = () => document.querySelector(`[${DOCK_ROW_ATTR}]`) as HTMLElement | null;

  it("has the thumb dock and the utility pill on one row, the board's full width", async () => {
    renderGuest();
    const board = await screen.findByTestId("whiteboard");
    const dock = await screen.findByRole("toolbar", { name: "Board tools" });
    const pill = screen.getByTestId("utility-pill");
    expect(row()).toContainElement(dock);
    expect(row()).toContainElement(pill);
    // No Amr here: no reserve, and the row keeps no side for him.
    expect(row()).toHaveAttribute("data-amr-side", "none");
    const box = board.closest(".relative") as HTMLElement;
    expect(box.style.getPropertyValue("--board-amr-reserve")).toBe("0px");
    // The page is fixed to the whole screen, so the row counts the safe
    // areas itself (the home indicator; the notch, held sideways), once,
    // and the dock's column held sideways (its room unset otherwise).
    expect(box.style.getPropertyValue("--board-row-left")).toBe(
      "calc(0.5rem + env(safe-area-inset-left, 0px) + var(--board-dock-col-left, 0px))"
    );
    expect(box.style.getPropertyValue("--board-row-right")).toBe(
      "calc(0.5rem + env(safe-area-inset-right, 0px) + var(--board-dock-col-right, 0px))"
    );
    // The size container the dock's and the edit bar's height queries read.
    expect(box).toHaveClass(
      "compact-board:[container-type:size]",
      "compact-board:[container-name:board]"
    );
    expect(box.style.getPropertyValue("--board-row-bottom")).toBe(
      "calc(0.5rem + env(safe-area-inset-bottom, 0px))"
    );
    expect(box.closest(".fixed")).not.toHaveClass("pb-safe");
    // Over the board, in the click-through chrome box.
    expect(row()!.closest(".inset-0")).toHaveClass("pointer-events-none", BOARD_Z.guestChrome);
  });

  it("gives a viewer the zoom alone, and a commenter the commenting dock", async () => {
    renderGuest("viewer");
    await screen.findByTestId("whiteboard");
    await screen.findByTestId("utility-pill");
    expect(screen.queryByRole("toolbar", { name: "Board tools" })).toBeNull();
    cleanup();
    renderGuest("commenter");
    await screen.findByRole("toolbar", { name: "Commenting" });
    expect(screen.queryByRole("toolbar", { name: "Board tools" })).toBeNull();
  });

  it("has no bottom row while presenting", async () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    renderGuest();
    await screen.findByTestId("whiteboard");
    expect(row()).toBeNull();
  });

  describe("with something selected", () => {
    beforeEach(() => {
      // Every action a no-op: the page's wiring is under test, not the board's.
      const fns = new Map<PropertyKey, () => void>();
      h.edit = new Proxy({}, { get: (_, key) => fns.get(key) ?? fns.set(key, vi.fn()).get(key) });
    });
    afterEach(() => {
      h.edit = null;
      act(() => {
        useCanvasStore.setState({ selection: [] });
        useBoardChromeStore.setState({ sheet: null });
      });
    });

    async function selectOne(role: "editor" | "commenter") {
      renderGuest(role);
      await screen.findByTestId("whiteboard");
      act(() => {
        useWorkspaceStore.setState({
          whiteboardObjects: [stickyFixture({ id: "s1", boardId: "board-1" })],
        });
        useCanvasStore.setState({ selection: ["s1"], tool: "select" });
      });
    }

    it("gives a guest editor the selection bar in the dock's place, and the row to the Style peek", async () => {
      await selectOne("editor");
      const bar = screen.getByRole("toolbar", { name: "Selection" });
      expect(row()).toContainElement(bar);
      expect(row()).toContainElement(screen.getByTestId("utility-pill"));
      expect(screen.queryByRole("toolbar", { name: "Board tools" })).toBeNull();
      fireEvent.click(within(bar).getByRole("button", { name: "Style" }));
      expect(useBoardChromeStore.getState().sheet).toBe("style");
      expect(row()).toHaveClass("hidden");
      expect(row()).toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
      act(() => useBoardChromeStore.getState().closeSheet("style"));
      expect(row()).toHaveClass("flex");
    });

    it("gives the row to the board's edit bar while a guest edits an object's text", async () => {
      // The board's own edit bar (edit-accessory-bar) stands in for it,
      // as on /canvas (PR 11).
      await selectOne("editor");
      act(() => useCanvasStore.setState({ editingObjectId: "s1" }));
      expect(row()).toHaveClass("hidden");
      expect(row()).toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
      act(() => useCanvasStore.setState({ editingObjectId: null }));
      expect(row()).toHaveClass("flex");
    });

    it("keeps a guest commenter's commenting dock", async () => {
      await selectOne("commenter");
      expect(screen.getByRole("toolbar", { name: "Commenting" })).toBeInTheDocument();
      expect(screen.queryByRole("toolbar", { name: "Selection" })).toBeNull();
    });
  });

  it("puts the local-only alert over the bottom row", async () => {
    h.realtime = false;
    renderGuest();
    await screen.findByTestId("whiteboard");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass(
      "compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+0.5rem)]"
    );
    // The empty board's hint and the touch tips stand over the bottom row
    // too: they keep above the alert by the room its box says it takes
    // (more than the alert's own height and gap), not on top of it.
    expect(alert.parentElement!.className).toContain(`[${BOARD_BOTTOM_NOTE_VAR}:`);
    const overAlert =
      "bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)]";
    expect(EMPTY_HINT_COMPACT.split(" ")).toContain(`compact-board:!${overAlert}`);
    expect(TOUCH_TIPS_COMPACT.split(" ")).toContain(`compact-board:!${overAlert}`);
  });
});

describe("guest board without an app header", () => {
  it("sets --header-h to 0 while it's open, and puts back what was there", async () => {
    const root = document.documentElement;
    root.style.setProperty("--header-h", "3.5rem");
    const { unmount } = renderGuest();
    await screen.findByTestId("whiteboard");
    expect(root.style.getPropertyValue("--header-h")).toBe("0px");
    unmount();
    expect(root.style.getPropertyValue("--header-h")).toBe("3.5rem");
    root.style.removeProperty("--header-h");
  });

  it("isn't a compact board's row on a wide screen", async () => {
    renderGuest();
    await screen.findByTestId("whiteboard");
    expect(document.querySelector(`[${DOCK_ROW_ATTR}]`)).toBeNull();
  });
});

/**
 * The connector banner sits at the board's bottom-centre (it moved off the
 * board toolbar's top-centre place). So does the guest board's local-only
 * alert, which is out of the board viewport and paints over it: the two
 * texts overlapped. The alert's box tells the banner how much room it
 * takes, and the banner keeps above it.
 */
describe("guest board: the local-only alert and the connector banner", () => {
  const ALERT_BOTTOM = "max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))";
  /** px for a length of rems (the alert's text is 16 px a line). */
  const rem = (v: string) => parseFloat(v) * 16;

  it("keeps the banner above the alert while realtime is off", async () => {
    h.realtime = false;
    renderGuest();
    await screen.findByTestId("whiteboard");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("absolute", "left-1/2", `bottom-[${ALERT_BOTTOM}]`);
    // Around the board and the alert: the room the alert takes, its own
    // offset plus a line of text (30 px), and two lines below sm.
    const box = alert.parentElement as HTMLElement;
    expect(box).toContainElement(screen.getByTestId("whiteboard"));
    const room = Array.from(box.classList).filter((c) =>
      c.replace(/^max-sm:/, "").startsWith(`[${BOARD_BOTTOM_NOTE_VAR}:`)
    );
    expect(room).toHaveLength(2);
    const heights = room.map((c) => {
      const m = c.match(/^(max-sm:)?\[--board-bottom-note:calc\((.+)\+([\d.]+)rem\)\]$/);
      expect(m).not.toBeNull();
      // The same offset as the alert's own.
      expect(m![2]).toBe(ALERT_BOTTOM);
      return { narrow: !!m![1], height: rem(m![3]) };
    });
    // py-1.5 + one 16 px line + its border; two lines where it wraps.
    expect(heights.find((x) => !x.narrow)!.height).toBeGreaterThanOrEqual(30);
    expect(heights.find((x) => x.narrow)!.height).toBeGreaterThanOrEqual(46);
    // The banner's bottom edge is that room plus 12 px.
    expect(CONNECTOR_BANNER_PLACE.split(" ")).toContain(
      "bottom-[calc(0.75rem+var(--board-bottom-note,0px))]"
    );
  });

  it("leaves the banner at the board's bottom edge with realtime on", async () => {
    renderGuest();
    await screen.findByTestId("whiteboard");
    expect(screen.queryByRole("alert")).toBeNull();
    const box = screen.getByTestId("whiteboard").closest(".relative") as HTMLElement;
    expect(box.className).not.toContain(BOARD_BOTTOM_NOTE_VAR);
  });
});
