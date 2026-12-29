import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * The desktop tool rail's Sticky and its lock (Canvas round 2, PR 2). The
 * Sticky shows the colour it places as a dot, and a click on it while it's
 * armed opens its six colours beside the rail. A double-click on a tool
 * keeps it on after each use (as Q does), shown by a lock on it until Esc,
 * V or Select lets go (armed-tools.test.tsx has the keys).
 */

import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";

const rail = () => screen.getByRole("toolbar", { name: "Canvas tools" });
const tool = (name: string | RegExp) => within(rail()).getByRole("button", { name });

beforeEach(() => {
  useCanvasStore.setState({ tool: "select", stickyColor: "#fde68a" });
  useBoardChromeStore.setState({ keepToolLocked: false });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useCanvasStore.setState({ tool: "select" });
  useBoardChromeStore.setState({ keepToolLocked: false });
});

describe("the rail's Sticky", () => {
  // Its picture is a note of the colour it places.
  const note = () => tool(/^Sticky/).querySelector('[data-mark="sticky"]') as SVGElement;

  it("shows the colour the next sticky gets", () => {
    render(<ToolbarLeft />);
    expect(note()).toHaveStyle({ "--mark-paint": "#fde68a" });
    act(() => useCanvasStore.getState().setStickyColor("#fca5a5"));
    expect(note()).toHaveStyle({ "--mark-paint": "#fca5a5" });
  });

  it("arms on a click, and opens its six colours on a click while armed", () => {
    render(<ToolbarLeft />);
    fireEvent.click(tool("Sticky"), { detail: 1 });
    expect(useCanvasStore.getState().tool).toBe("sticky");
    expect(screen.queryByRole("toolbar", { name: "Sticky colour" })).toBeNull();
    expect(tool("Sticky")).toHaveAttribute("aria-haspopup", "dialog");
    expect(tool("Sticky")).toHaveAttribute("aria-expanded", "false");
    // Its tooltip says a click now opens them.
    expect(tool("Sticky")).toHaveAttribute(
      "title",
      "Sticky (N) · click again for colours, sizes, many at once"
    );
    fireEvent.click(tool("Sticky"), { detail: 1 });
    expect(tool("Sticky")).toHaveAttribute("aria-expanded", "true");
    const colours = screen.getByRole("toolbar", { name: "Sticky colour" });
    const swatches = within(colours).getAllByRole("button");
    expect(swatches).toHaveLength(6);
    expect(swatches[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(colours).getByRole("button", { name: "Sticky colour Lime" }));
    expect(useCanvasStore.getState().stickyColor).toBe("#bef264");
    expect(useCanvasStore.getState().toolStyles.sticky.color).toBe("#bef264");
    // A pick closes them, and Sticky stays armed.
    expect(screen.queryByRole("toolbar", { name: "Sticky colour" })).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("sticky");
  });
});

describe("a double-click on a rail tool", () => {
  it("arms it and keeps it on, with a lock on it", () => {
    render(<ToolbarLeft />);
    const card = tool("Card");
    fireEvent.click(card, { detail: 1 });
    expect(card).toHaveAttribute("title", "Card (K)");
    fireEvent.click(card, { detail: 2 });
    expect(useCanvasStore.getState().tool).toBe("card");
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    expect(tool("Card (kept selected)")).toBe(card);
    expect(card.querySelector('[data-testid="rail-lock"]')).not.toBeNull();
    // The tooltip still names its key, and says how to let go: a tool kept
    // by a habitual double-click shouldn't leave a mouse wondering.
    expect(card).toHaveAttribute("title", "Card (K) · kept selected until Select, V or Esc");
  });

  it("on a group's button keeps the tool it wears, and closes the group", async () => {
    render(<ToolbarLeft />);
    const shapes = tool("Shapes: Rectangle");
    fireEvent.click(shapes, { detail: 1 });
    expect(screen.getByRole("toolbar", { name: "Shapes" })).toBeInTheDocument();
    fireEvent.click(shapes, { detail: 2 });
    expect(useCanvasStore.getState().tool).toBe("rect");
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Shapes" })).toBeNull());
    expect(tool("Shapes: Rectangle (kept selected)")).toBe(shapes);
  });

  it("on the Sticky keeps it, rather than opening its colours", () => {
    render(<ToolbarLeft />);
    const sticky = tool("Sticky");
    fireEvent.click(sticky, { detail: 1 });
    fireEvent.click(sticky, { detail: 2 });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    expect(screen.queryByRole("toolbar", { name: "Sticky colour" })).toBeNull();
  });

  it("is let go of by the rail's Select, back on Select", () => {
    render(<ToolbarLeft />);
    fireEvent.click(tool("Frame"), { detail: 2 });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    fireEvent.click(tool("Select"), { detail: 1 });
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(within(rail()).queryByTestId("rail-lock")).toBeNull();
  });

  it("on Select or Pan keeps nothing", () => {
    render(<ToolbarLeft />);
    fireEvent.click(tool("Pan"), { detail: 2 });
    expect(useCanvasStore.getState().tool).toBe("hand");
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(false);
  });
});

describe("a kept tool's lock", () => {
  it("shows on a group's button, whichever of its tools is armed", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    useCanvasStore.setState({ tool: "rect" });
    render(<ToolbarLeft />);
    const shapes = rail().querySelector<HTMLElement>('[data-tool-flyout="shapes"]')!;
    expect(shapes).toHaveAccessibleName("Shapes: Rectangle (kept selected)");
    expect(shapes.querySelector('[data-testid="rail-lock"]')).not.toBeNull();
    expect(shapes).toHaveAttribute(
      "title",
      "Shapes: Rectangle · kept selected until Select, V or Esc"
    );
    // Only the group with the armed tool: the others keep their names.
    const lines = rail().querySelector<HTMLElement>('[data-tool-flyout="lines"]')!;
    expect(lines.querySelector('[data-testid="rail-lock"]')).toBeNull();
    expect(lines.getAttribute("aria-label")).not.toContain("kept");
    // Let go of, it goes.
    act(() => useBoardChromeStore.setState({ keepToolLocked: false }));
    expect(shapes).toHaveAccessibleName("Shapes: Rectangle");
    expect(shapes.querySelector('[data-testid="rail-lock"]')).toBeNull();
  });

  it("shows on Shapes while one of More shapes is kept", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    useCanvasStore.setState({ tool: "diagramShape" });
    render(<ToolbarLeft />);
    const shapes = tool(/^Shapes: .* \(kept selected\)$/);
    expect(shapes.querySelector('[data-testid="rail-lock"]')).not.toBeNull();
    // A lock shows once: on the armed tool's button, nowhere else.
    expect(within(rail()).getAllByTestId("rail-lock")).toHaveLength(1);
    act(() => useCanvasStore.setState({ tool: "sticky" }));
    expect(shapes.querySelector('[data-testid="rail-lock"]')).toBeNull();
    expect(tool("Sticky (kept selected)")).toBeInTheDocument();
  });
});
