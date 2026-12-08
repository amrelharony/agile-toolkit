import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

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
 */

const h = vi.hoisted(() => ({ size: { w: 800, h: 600 } }));

vi.mock("@/lib/realtime/supabase-client", () => ({ isRealtimeAvailable: () => true }));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", async () => {
  const { useEffect } = await import("react");
  return {
    // Reports its measured size, as the real board does once it lays out.
    WhiteboardCanvas: ({
      onViewportSize,
    }: {
      onViewportSize?: (s: { w: number; h: number }) => void;
    }) => {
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
  BOARD_PORTAL_HOST_ATTR,
  TOUCH_INPUT_FONT_FLOOR,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";

const PROFILE = { id: "guest-1", displayName: "Guest", color: "#888888" };

function renderGuest(role: "editor" | "viewer" | "commenter" = "editor") {
  return render(<GuestCanvasClient boardId="board-1" role={role} profile={PROFILE} />);
}

beforeEach(() => {
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 }, presentationFrameIndex: null });
});

afterEach(() => {
  cleanup();
  act(() => {
    useWorkspaceStore.setState({ whiteboardObjects: [] });
  });
});

describe("guest board chrome", () => {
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
