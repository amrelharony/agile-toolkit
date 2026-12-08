import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * The /canvas stage on phones (mobile audit #23, #68).
 *
 * - #23: the stage's 440 / 520 px floor beat its 100dvh height on short
 *   screens, so a landscape phone got a board taller than the screen with
 *   its zoom controls below the fold. The floor now gives way to a cap at
 *   the visible height, and touch screens get a full-screen board toggle.
 * - #68: the empty-board card took every tap in the middle of the board,
 *   so an armed Sticky tool placed nothing there. Only its buttons do now.
 */

const h = vi.hoisted(() => ({
  auth: { status: "anonymous", user: null } as Partial<AuthContextValue>,
  zoomProps: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn() }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/lib/whiteboard/export", () => ({
  exportPng: vi.fn(),
  exportSvg: vi.fn(),
  exportJson: vi.fn(),
  exportJpg: vi.fn(),
  exportPdf: vi.fn(),
  exportCsv: vi.fn(),
  exportPptx: vi.fn(),
}));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", () => ({
  WhiteboardCanvas: () => <div data-testid="whiteboard" />,
}));
vi.mock("@/app/(tools)/canvas/components/toolbar-left", () => ({ ToolbarLeft: () => null }));
vi.mock("@/app/(tools)/canvas/components/toolbar-top", () => ({
  // Its Present button, where focus comes back to after the slides.
  ToolbarTop: () => (
    <button type="button" aria-label="Enter presentation mode">
      Present
    </button>
  ),
}));
vi.mock("@/app/(tools)/canvas/components/zoom-controls", () => ({
  // Stands in for the touch row's toggle (tested in canvas-zoom-controls).
  ZoomControls: (props: Record<string, unknown>) => {
    h.zoomProps.push(props);
    const fill = props.fillScreen as { on: boolean; toggle: () => void } | undefined;
    return fill ? (
      <button type="button" aria-pressed={fill.on} onClick={fill.toggle}>
        Full-screen board
      </button>
    ) : null;
  },
}));
vi.mock("@/app/(tools)/canvas/components/template-gallery", () => ({
  TemplateGallery: () => <div role="dialog" aria-label="Templates" />,
}));
vi.mock("@/app/(tools)/canvas/components/import-modal", () => ({ ImportModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/find-bar", () => ({ FindBar: () => null }));
vi.mock("@/app/(tools)/canvas/components/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/activity-stream", () => ({
  ActivityStream: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/tag-filter-row", () => ({ TagFilterRow: () => null }));
vi.mock("@/app/(tools)/canvas/components/voice-input-button", () => ({
  VoiceInputButton: () => <span data-testid="mic" />,
}));

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { BOARD_PORTAL_HOST_ATTR } from "@/app/(tools)/canvas/components/board-portal-host";
import {
  BOARD_FILL_H,
  BOARD_MAX_H,
  BOARD_VH,
} from "@/app/(tools)/canvas/hooks/use-board-fill-screen";

const realScrollTo = window.scrollTo;

beforeEach(() => {
  h.zoomProps.length = 0;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  window.scrollTo = realScrollTo;
  document.documentElement.style.overflow = "";
});

/** The stage: the board's positioned box, parent of the whiteboard. */
async function findStage() {
  const board = await screen.findByTestId("whiteboard");
  return board.parentElement as HTMLElement;
}

describe("CanvasClient stage height", () => {
  it("never outgrows the visible screen", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage).toHaveClass(
      "board-stage",
      "h-[calc(100dvh-220px)]",
      // The old floors, now capped at the visible height.
      "min-h-[min(440px,var(--board-max-h))]",
      "sm:min-h-[min(520px,var(--board-max-h))]",
      "max-h-[var(--board-max-h)]"
    );
    expect(stage).not.toHaveClass("min-h-[440px]");
    expect(stage).not.toHaveClass("sm:min-h-[520px]");
    expect(stage.style.getPropertyValue("--board-max-h")).toBe(BOARD_MAX_H);
    // The cap is the dynamic viewport less the sticky header and the
    // space phones keep for Amr (or the home-indicator safe area).
    expect(BOARD_MAX_H).toMatch(/^calc\(var\(--board-vh\) - var\(--header-h\)/);
    expect(BOARD_MAX_H).toContain("var(--amr-band-top, 0px)");
    expect(BOARD_MAX_H).toContain("var(--amr-band-bottom, env(safe-area-inset-bottom, 0px))");
  });

  it("keeps its height in browsers that don't know 100dvh", async () => {
    // 100dvh written straight into --board-max-h would be found invalid
    // only at computed-value time there, which resets min- and max-height
    // and collapses the board (its content is all absolutely positioned).
    render(<CanvasClient />);
    const stage = await findStage();
    expect(BOARD_VH).toBe("[--board-vh:100vh] supports-[height:100dvh]:[--board-vh:100dvh]");
    expect(stage).toHaveClass("[--board-vh:100vh]", "supports-[height:100dvh]:[--board-vh:100dvh]");
    for (const height of [BOARD_MAX_H, BOARD_FILL_H]) {
      expect(height).toContain("var(--board-vh)");
      expect(height).not.toContain("100dvh");
    }
    // Full screen keeps the fallback (it's on the stage, not STAGE_HEIGHT).
    fireEvent.click(screen.getByRole("button", { name: "Full-screen board" }));
    expect(stage).toHaveClass("[--board-vh:100vh]", "supports-[height:100dvh]:[--board-vh:100dvh]");
  });

  it("fills the screen on request, and gives the page back", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const toggle = screen.getByRole("button", { name: "Full-screen board" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(stage).toHaveAttribute("data-fill-screen", "true");
    expect(stage.style.height).toBe(BOARD_FILL_H);
    expect(BOARD_FILL_H).toMatch(/^calc\(var\(--board-vh\) - var\(--header-h\)/);
    // The capped height classes step aside (min-h would clamp it).
    expect(stage).not.toHaveClass("h-[calc(100dvh-220px)]");
    expect(stage).not.toHaveClass("max-h-[var(--board-max-h)]");
    // Its top goes up under the header and the page holds still.
    expect(window.scrollTo).toHaveBeenCalled();
    expect(document.documentElement.style.overflow).toBe("hidden");
    // Same box: the board isn't remounted (a dictation would abort).
    expect(screen.getByTestId("whiteboard").parentElement).toBe(stage);

    fireEvent.click(toggle);
    expect(stage).not.toHaveAttribute("data-fill-screen");
    expect(stage.style.height).toBe("");
    expect(stage).toHaveClass("h-[calc(100dvh-220px)]", "max-h-[var(--board-max-h)]");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("re-aligns the full-screen board when the phone rotates", async () => {
    render(<CanvasClient />);
    await findStage();
    fireEvent.click(screen.getByRole("button", { name: "Full-screen board" }));
    const calls = vi.mocked(window.scrollTo).mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(vi.mocked(window.scrollTo).mock.calls.length).toBe(calls + 1);
  });

  it("ends full screen when the pointer stops being touch, so the page isn't stuck", async () => {
    // The switch renders only under (pointer: coarse). A 2-in-1 leaving
    // tablet mode would hide it with the page still locked.
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const coarse = {
      matches: true,
      media: "(pointer: coarse)",
      addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) =>
        listeners.delete(fn),
    };
    const realMatchMedia = window.matchMedia;
    const spy = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((query: string) =>
        query === "(pointer: coarse)"
          ? (coarse as unknown as MediaQueryList)
          : realMatchMedia(query)
      );
    try {
      render(<CanvasClient />);
      const stage = await findStage();
      fireEvent.click(screen.getByRole("button", { name: "Full-screen board" }));
      expect(stage).toHaveAttribute("data-fill-screen", "true");
      expect(listeners.size).toBe(1);

      // Still touch: nothing changes.
      act(() => listeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent)));
      expect(stage).toHaveAttribute("data-fill-screen", "true");

      act(() => listeners.forEach((fn) => fn({ matches: false } as MediaQueryListEvent)));
      expect(stage).not.toHaveAttribute("data-fill-screen");
      expect(stage).toHaveClass("max-h-[var(--board-max-h)]");
      expect(document.documentElement.style.overflow).toBe("");
      // Off again: it stops listening.
      expect(listeners.size).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("gives the page's own ZoomControls the full-screen switch", async () => {
    render(<CanvasClient />);
    await findStage();
    const last = h.zoomProps.at(-1)!;
    expect(typeof last.onFit).toBe("function");
    expect(last.fillScreen).toMatchObject({ on: false, toggle: expect.any(Function) });
  });
});

describe("CanvasClient empty-board card", () => {
  async function findCard() {
    const heading = await screen.findByRole("heading", { name: "Start your board" });
    return heading.parentElement as HTMLElement;
  }

  it("lets taps through to the board except on its buttons", async () => {
    render(<CanvasClient />);
    const card = await findCard();
    // The card inherits pointer-events: none from its full-board wrapper.
    expect(card).not.toHaveClass("pointer-events-auto");
    expect(card.parentElement).toHaveClass("absolute", "inset-0", "pointer-events-none");
    const templates = within(card).getByRole("button", { name: "Templates" });
    const imp = within(card).getByRole("button", { name: "Import" });
    for (const b of [templates, imp]) expect(b).toHaveClass("pointer-events-auto");
    // The buttons still work.
    fireEvent.click(templates);
    expect(screen.getByRole("dialog", { name: "Templates" })).toBeInTheDocument();
  });

  it("speaks touch on a touch screen, keys with a keyboard", async () => {
    render(<CanvasClient />);
    const card = await findCard();
    const kbd = within(card).getByText("N");
    expect(kbd.tagName).toBe("KBD");
    expect(kbd.parentElement).toHaveClass("pointer-coarse:hidden");
    const touch = within(card).getByText(/or tap a tool, then the board\./);
    expect(touch).toHaveClass("hidden", "pointer-coarse:inline");
    // The desktop sentence reads as before.
    expect(kbd.parentElement!.parentElement!.textContent).toContain(
      "Pick a template or import — or press N for a sticky."
    );
  });

  it("keeps clear of the board toolbar and the zoom controls on touch", async () => {
    render(<CanvasClient />);
    const card = await findCard();
    expect(card.parentElement).toHaveClass(
      "pointer-coarse:pt-[4.5rem]",
      "pointer-coarse:pb-[11rem]",
      "sm:pointer-coarse:pb-[6.25rem]"
    );
    // Its decorative icon goes on touch, to fit a landscape board.
    expect(card.querySelector("svg")).toHaveClass("pointer-coarse:hidden");
  });

  it("keeps clear of the mini-map on a short touch board", async () => {
    // From sm up the mini-map (right-3 bottom-14, 200 px wide) shows, and
    // on a landscape phone it reaches up beside the card; it covered the
    // end of the sentence at 812x375. There the card centres between the
    // tool rail and the map. A mouse, and taller boards, keep it centred.
    render(<CanvasClient />);
    const card = await findCard();
    const wrapper = card.parentElement!;
    expect(wrapper).toHaveClass(
      "sm:pointer-coarse:[@media(max-height:600px)]:pl-[4.5rem]",
      "sm:pointer-coarse:[@media(max-height:600px)]:pr-[13.5rem]"
    );
    const unscoped = Array.from(wrapper.classList).filter(
      (c) =>
        /(^|:)p[lrx]-/.test(c) && !c.startsWith("sm:pointer-coarse:[@media(max-height:600px)]:")
    );
    expect(unscoped).toEqual([]);
  });
});

describe("CanvasClient text fields on touch", () => {
  // iOS zooms the page into a focused field under 16 px and leaves it
  // zoomed. globals.css floors fields only up to 768 px wide; the old
  // maximum-scale=1 covered a landscape phone here, and over the
  // touch-none board the page can't be pinched back out. So the board's
  // fields and its dialogs get the 16 px floor on every touch screen.
  const FLOOR =
    "pointer-coarse:[&_:is(textarea,select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])):not([data-own-font])]:![font-size:max(16px,1rem)]";

  it("floors the board's fields at 16 px on touch", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage).toHaveClass(FLOOR);
    // Full screen keeps it.
    fireEvent.click(screen.getByRole("button", { name: "Full-screen board" }));
    expect(stage).toHaveClass(FLOOR);
  });

  it("floors the board's dialogs' fields too, without adding a box", async () => {
    render(<CanvasClient />);
    fireEvent.click(await screen.findByRole("button", { name: "Templates" }));
    const holder = screen.getByRole("dialog", { name: "Templates" }).parentElement!;
    expect(holder).toHaveClass("contents", FLOOR);
  });
});

describe("CanvasClient's board surfaces and presenting", () => {
  afterEach(() => {
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
  });

  it("renders the board's portal host for its sheets and menus", async () => {
    render(<CanvasClient />);
    await findStage();
    const host = document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`);
    expect(host).not.toBeNull();
    expect(host).toHaveClass("contents", "board-stage");
  });

  it("doesn't render the stage's chrome while presenting", async () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    render(<CanvasClient />);
    await findStage();
    // The zoom controls (their stand-in) and the empty-board card.
    expect(screen.queryByRole("button", { name: "Full-screen board" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Start your board" })).toBeNull();
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(screen.getByRole("button", { name: "Full-screen board" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Start your board" })).toBeInTheDocument();
  });

  it("keeps the mic's corner mounted while presenting, only invisible", async () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    render(<CanvasClient />);
    await findStage();
    // display:none would take an open mic's pill and live region with it.
    const corner = screen.getByTestId("mic").parentElement as HTMLElement;
    expect(corner).toHaveClass("invisible");
    expect(corner).not.toHaveClass("hidden");
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(screen.getByTestId("mic").parentElement).not.toHaveClass("invisible");
  });

  it("gives focus back to the Present button when the slides end", async () => {
    render(<CanvasClient />);
    await findStage();
    const present = screen.getByRole("button", { name: "Enter presentation mode" });
    present.focus();
    // The toolbar goes with the slides, and focus with it.
    act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
    expect(present).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Enter presentation mode" })
    );
  });

  it("leaves focus where it is after the slides when it has a place", async () => {
    render(<CanvasClient />);
    await findStage();
    act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
    const full = screen.getByTestId("whiteboard");
    full.tabIndex = -1;
    full.focus();
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(document.activeElement).toBe(full);
  });
});

describe("VoiceInputButton over the slides", () => {
  it("keeps an open mic's pill (and its Stop) and its announcements visible in an invisible corner", async () => {
    const { VoiceInputButton: Mic } = await vi.importActual<
      typeof import("@/app/(tools)/canvas/components/voice-input-button")
    >("@/app/(tools)/canvas/components/voice-input-button");
    const state = {
      connecting: false,
      listening: true,
      liveText: "hello",
      interim: "",
      error: null,
    };
    const voice = {
      supported: true,
      readOnly: false,
      start: vi.fn(),
      stop: vi.fn(),
      dismissError: vi.fn(),
      subscribe: () => () => {},
      getState: () => state,
    };
    render(
      <div className="invisible">
        <Mic voice={voice} />
      </div>
    );
    expect(screen.getByText("Listening").parentElement).toHaveClass("visible");
    expect(screen.getByRole("status")).toHaveClass("visible");
    expect(screen.getByRole("status")).toHaveTextContent("Listening: hello");
  });
});
