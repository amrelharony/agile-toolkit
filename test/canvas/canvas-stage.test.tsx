import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
  // The board's edit API, which the stubbed board doesn't publish.
  edit: null as unknown,
  // Its view API, likewise, and the template gallery's props.
  view: null as unknown,
  gallery: null as {
    onApplied?: (rect: { x: number; y: number; w: number; h: number }) => void;
  } | null,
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
        Focus board
      </button>
    ) : null;
  },
}));
vi.mock("@/app/(tools)/canvas/components/template-gallery", () => ({
  TemplateGallery: (props: NonNullable<typeof h.gallery>) => {
    h.gallery = props;
    return <div role="dialog" aria-label="Templates" />;
  },
}));
vi.mock("@/app/(tools)/canvas/components/import-modal", () => ({ ImportModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/find-bar", () => ({ FindBar: () => null }));
vi.mock("@/app/(tools)/canvas/components/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/activity-stream", () => ({
  ActivityStream: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/tag-filter-row", () => ({ TagFilterRow: () => null }));
vi.mock("@/app/(tools)/canvas/components/voice-input-button", () => ({
  VoiceTrigger: () => null,
  VoiceStatus: () => <span data-testid="voice-status" />,
}));
vi.mock("@/app/(tools)/canvas/components/board-top-bar", () => ({ BoardTopBar: () => null }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => h.edit,
  useBoardViewApi: () => h.view,
}));

import { BOARD_COMPACT_ATTR, CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import {
  BOARD_PORTAL_HOST_ATTR,
  BoardPortalHost,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import {
  BOARD_FILL_H,
  BOARD_MAX_H,
  BOARD_VH,
} from "@/app/(tools)/canvas/hooks/use-board-fill-screen";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { amrReserve } from "@/app/(tools)/canvas/lib/amr-reserve";
import { DOCK_ROW_HIDDEN_ATTR } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";

const realScrollTo = window.scrollTo;

beforeEach(() => {
  h.zoomProps.length = 0;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  window.scrollTo = realScrollTo;
  document.documentElement.style.overflow = "";
  document.documentElement.style.overscrollBehavior = "";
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
    fireEvent.click(screen.getByRole("button", { name: "Focus board" }));
    expect(stage).toHaveClass("[--board-vh:100vh]", "supports-[height:100dvh]:[--board-vh:100dvh]");
  });

  it("fills the screen on request, and gives the page back", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const toggle = screen.getByRole("button", { name: "Focus board" });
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
    fireEvent.click(screen.getByRole("button", { name: "Focus board" }));
    const calls = vi.mocked(window.scrollTo).mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(vi.mocked(window.scrollTo).mock.calls.length).toBe(calls + 1);
  });

  it("scrolls the stage's top to just under the header, reading its calc() height", async () => {
    // --header-h is "calc(3.5rem + env(safe-area-inset-top, 0px))", which
    // parseFloat reads as NaN: read that way the page scrolled 56 px too far
    // and the header covered the board's top bar. The browser lays it out.
    const rect = (top: number, height: number) =>
      ({
        top,
        bottom: top + height,
        left: 0,
        right: 0,
        width: 0,
        height,
        x: 0,
        y: top,
        toJSON() {},
      }) as DOMRect;
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.dataset.cssLength === "--header-h") return rect(0, 56);
        if (this.dataset.cssLength) return rect(0, 0);
        if (this.hasAttribute("data-fill-screen")) return rect(300, 500);
        return rect(0, 0);
      });
    try {
      render(<CanvasClient />);
      await findStage();
      vi.mocked(window.scrollTo).mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Focus board" }));
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 244, behavior: "instant" });
      // The probes leave nothing behind.
      expect(document.querySelector("[data-css-length]")).toBeNull();
    } finally {
      spy.mockRestore();
    }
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
      fireEvent.click(screen.getByRole("button", { name: "Focus board" }));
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
      "pointer-coarse:pb-[6.25rem]"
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
        /(^|:)!?p[lrx]-/.test(c) &&
        !c.startsWith("sm:pointer-coarse:[@media(max-height:600px)]:") &&
        !c.startsWith("compact-board:")
    );
    expect(unscoped).toEqual([]);
  });

  it("centres between a compact board's top bar and its bottom row", async () => {
    // No rail and no map there: the dock, the pill and the status slot
    // publish the room they take as --board-chrome-bottom on the stage.
    render(<CanvasClient />);
    const card = await findCard();
    expect(card.parentElement).toHaveClass(
      "compact-board:!pt-[3.75rem]",
      "compact-board:!pb-[calc(var(--board-chrome-bottom,0px)+0.5rem)]",
      "compact-board:!px-0"
    );
  });
});

describe("CanvasClient text fields on touch", () => {
  // iOS zooms the page into a focused field under 16 px and leaves it
  // zoomed. globals.css floors fields only up to 768 px wide; the old
  // maximum-scale=1 covered a landscape phone here, and over the
  // touch-none board the page can't be pinched back out. So the board's
  // fields and its dialogs get the 16 px floor on every touch screen.
  const FLOOR =
    "pointer-coarse:[&_:is(textarea,select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),[contenteditable]:not([contenteditable=false])):not([data-own-font])]:![font-size:max(16px,1rem)]";

  it("floors the board's fields at 16 px on touch", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage).toHaveClass(FLOOR);
    // Full screen keeps it.
    fireEvent.click(screen.getByRole("button", { name: "Focus board" }));
    expect(stage).toHaveClass(FLOOR);
  });

  it("fits a template the gallery adds into view, at 100% at most", async () => {
    const fitRect = vi.fn();
    h.view = { fitRect };
    try {
      render(<CanvasClient />);
      fireEvent.click(await screen.findByRole("button", { name: "Templates" }));
      // One small saved note: fitted freely, it would fill the board at 400%.
      const rect = { x: 320, y: 0, w: 200, h: 160 };
      act(() => h.gallery?.onApplied?.(rect));
      expect(fitRect).toHaveBeenCalledWith(rect, 0.1, 1);
    } finally {
      h.view = null;
    }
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
    expect(screen.queryByRole("button", { name: "Focus board" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Start your board" })).toBeNull();
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(screen.getByRole("button", { name: "Focus board" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Start your board" })).toBeInTheDocument();
  });

  it("keeps an open mic's status mounted while presenting", async () => {
    // Its pill (with Stop) and live region show over the slides: an open
    // mic is never out of sight. The mics themselves go with the bars.
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    render(<CanvasClient />);
    await findStage();
    const status = screen.getByTestId("voice-status");
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(screen.getByTestId("voice-status")).toBe(status);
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

describe("VoiceStatus", () => {
  async function renderStatus(
    listening: boolean,
    {
      error = null,
      wrap = (status) => status,
      stage,
    }: {
      error?: string | null;
      wrap?: (status: ReactNode) => ReactNode;
      stage?: HTMLElement;
    } = {}
  ) {
    const { VoiceStatus } = await vi.importActual<
      typeof import("@/app/(tools)/canvas/components/voice-input-button")
    >("@/app/(tools)/canvas/components/voice-input-button");
    const state = { connecting: false, listening, liveText: "hello", interim: "", error };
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
      <>{wrap(<VoiceStatus voice={voice} stageRef={stage ? { current: stage } : undefined} />)}</>
    );
    return voice;
  }

  /** A desktop stage from (80, 120) to (1260, 760), its toolbar 56 px down into it. */
  function desktopStage() {
    const box = (el: HTMLElement, top: number, right: number, bottom: number, left: number) => {
      el.getBoundingClientRect = () =>
        ({
          top,
          right,
          bottom,
          left,
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
          toJSON: () => ({}),
        }) as DOMRect;
      return el;
    };
    const stage = box(document.createElement("div"), 120, 1260, 760, 80);
    const toolbar = box(document.createElement("div"), 132, 900, 176, 440);
    toolbar.setAttribute("data-board-chrome", "top");
    stage.append(toolbar);
    document.body.append(stage);
    return { stage, box };
  }

  it("stands inside the stage on a board that isn't compact, under its toolbar", async () => {
    const { stage, box } = desktopStage();
    try {
      await renderStatus(true, { error: "Microphone blocked", stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill).toHaveAttribute("data-voice-spot", "stage");
      // Off the screen's foot: no bottom, its own top and width.
      expect(pill.className).not.toMatch(/(^|\s)bottom-\[/);
      expect(pill).toHaveClass("fixed", "-translate-x-1/2", BOARD_Z.voiceListening);
      expect(pill.style.top).toBe("184px");
      expect(pill.style.left).toBe(`${(88 + 1252) / 2}px`);
      expect(pill.style.maxWidth).toBe(`${1252 - 88}px`);
      // The error under it.
      const alert = screen.getByRole("alert");
      // 52 px under it (calc(184px + 52px), as jsdom writes it).
      expect(alert.style.top).toBe("calc(236px)");
      expect(alert.className).not.toMatch(/(^|\s)bottom-\[/);
      // An open panel on the right: it keeps to the left of it.
      const panel = box(document.createElement("div"), 200, 1268, 788, 948);
      panel.setAttribute("data-sheet-placement", "panel");
      document.body.append(panel);
      const { useBoardChromeStore } =
        await import("@/app/(tools)/canvas/hooks/use-board-chrome-store");
      try {
        act(() => useBoardChromeStore.getState().openSheet("board"));
        expect(pill.style.left).toBe(`${(88 + 940) / 2}px`);
        expect(pill.style.maxWidth).toBe(`${940 - 88}px`);
      } finally {
        act(() => useBoardChromeStore.getState().closeSheet());
        panel.remove();
      }
    } finally {
      stage.remove();
    }
  });

  it("keeps clear of the Find bar as it opens, which shares the band under the toolbar", async () => {
    const { stage, box } = desktopStage();
    const { useBoardChromeStore } =
      await import("@/app/(tools)/canvas/hooks/use-board-chrome-store");
    // The Find bar on the right under the toolbar (right-3, 20rem wide).
    const find = box(document.createElement("div"), 184, 1248, 228, 928);
    find.setAttribute("data-find-bar", "");
    try {
      await renderStatus(true, { stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill.style.left).toBe(`${(88 + 1252) / 2}px`);
      stage.append(find);
      act(() => useBoardChromeStore.getState().setFindOpen(true));
      // Left of it, 8 px clear.
      expect(pill.style.left).toBe(`${(88 + 920) / 2}px`);
      expect(pill.style.maxWidth).toBe(`${920 - 88}px`);
      find.remove();
      act(() => useBoardChromeStore.getState().setFindOpen(false));
      expect(pill.style.left).toBe(`${(88 + 1252) / 2}px`);
    } finally {
      act(() => useBoardChromeStore.getState().setFindOpen(false));
      find.remove();
      stage.remove();
    }
  });

  it("stands under the session timer's pill, which has the same spot at the board's top centre", async () => {
    const { stage, box } = desktopStage();
    const { openBoardSession, closeBoardSession } = await import("@/lib/whiteboard/session-store");
    const { startBoardTimer, stopBoardTimer } =
      await import("@/app/(tools)/canvas/hooks/use-session-timer");
    // The pill: centred, 8 px under the toolbar (184), 34 px tall.
    const timerPill = box(document.createElement("div"), 184, 720, 218, 620);
    timerPill.setAttribute("data-session-timer-pill", "");
    openBoardSession({ boardId: "voice-board", selfId: "owner", anchorOwnerId: "owner" });
    try {
      await renderStatus(true, { stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill.style.top).toBe("184px");
      // A facilitator starts one: the mic's pill steps under it, 8 px down.
      stage.append(timerPill);
      act(() => void startBoardTimer(180_000, "Silent writing"));
      expect(pill.style.top).toBe("226px");
      // Stopped: back up.
      timerPill.remove();
      act(() => void stopBoardTimer());
      expect(pill.style.top).toBe("184px");
    } finally {
      closeBoardSession("voice-board");
      timerPill.remove();
      stage.remove();
    }
  });

  it("stands under the site's header, and reckons its room there, with the page scrolled", async () => {
    const { stage, box } = desktopStage();
    // A 56 px header over the page.
    const header = box(document.createElement("header"), 0, 1280, 56, 0);
    header.setAttribute("data-chrome", "header");
    document.body.append(header);
    // The board scrolled up under it: its top 150 px above the screen,
    // its toolbar still 56 px down into it.
    box(stage, -150, 1260, 490, 80);
    box(stage.firstElementChild as HTMLElement, -138, 900, -94, 440);
    try {
      await renderStatus(true, { stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill).toHaveAttribute("data-voice-spot", "stage");
      // Where it's drawn is where it was reckoned: 8 px under the header.
      expect(pill.style.top).toBe("64px");
    } finally {
      header.remove();
      stage.remove();
    }
  });

  it("keeps a compact board's places and Amr's sheet's, stage or no stage", async () => {
    const { stage } = desktopStage();
    const real = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query === COMPACT_BOARD_MEDIA,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      await renderStatus(true, { stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill).not.toHaveAttribute("data-voice-spot");
      expect(pill).toHaveClass("compact-board:hidden");
      expect(pill.getAttribute("style")).toBeNull();
    } finally {
      window.matchMedia = real;
      stage.remove();
    }
  });

  it("goes over Amr's sheet as before while it's open", async () => {
    const { stage } = desktopStage();
    try {
      await renderStatus(true, { stage });
      const pill = screen.getByTestId("voice-listening-pill");
      expect(pill).toHaveAttribute("data-voice-spot", "stage");
      await act(async () => {
        document.documentElement.setAttribute("data-amr-sheet", "");
      });
      expect(pill).not.toHaveAttribute("data-voice-spot");
      expect(pill).toHaveClass(BOARD_Z.voiceOverAmrSheet);
      expect(pill.className).toMatch(/(^|\s)top-\[var\(--amr-toast-top,/);
    } finally {
      document.documentElement.removeAttribute("data-amr-sheet");
      stage.remove();
    }
  });

  it("shows an open mic's pill with Stop, and says what it hears", async () => {
    const voice = await renderStatus(true);
    const pill = screen.getByTestId("voice-listening-pill");
    expect(pill).toHaveTextContent("Listening");
    // A compact board shows Listening and Stop in its status slot instead.
    expect(pill).toHaveClass("fixed", "compact-board:hidden");
    fireEvent.click(within(pill).getByRole("button", { name: "Stop" }));
    expect(voice.stop).toHaveBeenCalled();
    // The live region stays on every layout.
    expect(screen.getByRole("status")).toHaveTextContent("Listening: hello");
    expect(screen.getByRole("status")).not.toHaveClass("compact-board:hidden");
  });

  it("shows the pill on a compact board while a sheet covers the board", async () => {
    // The status slot and the top bar's mic are under the sheet then.
    const { useBoardChromeStore } =
      await import("@/app/(tools)/canvas/hooks/use-board-chrome-store");
    await renderStatus(true);
    const pill = () => screen.getByTestId("voice-listening-pill");
    try {
      expect(pill()).toHaveClass("compact-board:hidden");
      act(() => useBoardChromeStore.getState().openSheet("board"));
      expect(pill()).not.toHaveClass("compact-board:hidden");
      // At the foot, over the sheet and under Amr.
      expect(pill()).toHaveClass(BOARD_Z.voiceListening);
      expect(pill().className).toMatch(/(^|\s)bottom-\[/);
      act(() => useBoardChromeStore.getState().closeSheet());
      expect(pill()).toHaveClass("compact-board:hidden");
      // Amr's own sheet covers the page too, its foot included, where he
      // docks: the pill goes where the toasts go over it, at the top, on a
      // layer over his sheet.
      await act(async () => {
        document.documentElement.setAttribute("data-amr-sheet", "");
      });
      expect(pill()).not.toHaveClass("compact-board:hidden");
      expect(pill()).toHaveClass(BOARD_Z.voiceOverAmrSheet);
      expect(pill()).not.toHaveClass(BOARD_Z.voiceListening);
      expect(pill().className).toMatch(/(^|\s)top-\[var\(--amr-toast-top,/);
      expect(pill().className).not.toMatch(/(^|\s)bottom-\[/);
      await act(async () => {
        document.documentElement.removeAttribute("data-amr-sheet");
      });
      expect(pill()).toHaveClass("compact-board:hidden", BOARD_Z.voiceListening);
    } finally {
      document.documentElement.removeAttribute("data-amr-sheet");
      act(() => useBoardChromeStore.getState().closeSheet());
    }
  });

  it("goes to the top while one of a compact board's sheets is open", async () => {
    // A compact board's sheets rise from the foot, over its bottom row:
    // the pill and the error go where they go over Amr's sheet.
    const { useBoardChromeStore } =
      await import("@/app/(tools)/canvas/hooks/use-board-chrome-store");
    const real = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query === COMPACT_BOARD_MEDIA,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      await renderStatus(true, { error: "Microphone blocked" });
      const pill = () => screen.getByTestId("voice-listening-pill");
      // No sheet: the status slot has Listening; the error stands right
      // over the bottom row (--board-chrome-bottom, from the screen's foot).
      expect(pill()).toHaveClass("compact-board:hidden");
      expect(screen.getByRole("alert").className).toContain(
        "calc(0.5rem+var(--board-chrome-bottom,0px))"
      );
      act(() => useBoardChromeStore.getState().openSheet("tools"));
      for (const el of [pill(), screen.getByRole("alert")]) {
        expect(el).toHaveClass(BOARD_Z.voiceOverAmrSheet);
        expect(el.className).toMatch(/(^|\s)top-\[var\(--amr-toast-top,/);
        expect(el.className).not.toMatch(/(^|\s)bottom-\[/);
      }
      expect(pill()).not.toHaveClass("compact-board:hidden");
    } finally {
      window.matchMedia = real;
      act(() => useBoardChromeStore.getState().closeSheet());
    }
  });

  it("stands in the board's portal host, out of the page under the sheets", async () => {
    // The tool page's root is `isolate`: in it, no layer could reach over
    // the board's sheets (in the host at the end of <body>), and it is in
    // main, which Amr's phone sheet makes inert.
    await renderStatus(true, {
      error: "Microphone blocked",
      wrap: (status) => (
        <div data-testid="page" className="isolate">
          <BoardPortalHost>{status}</BoardPortalHost>
        </div>
      ),
    });
    const pill = await screen.findByTestId("voice-listening-pill");
    const page = screen.getByTestId("page");
    const host = document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`);
    for (const el of [pill, screen.getByRole("alert"), screen.getByRole("status")]) {
      expect(host).toContainElement(el);
      expect(page).not.toContainElement(el);
    }
    // Over the sheets there, under Amr, and above his band on a phone.
    for (const el of [pill, screen.getByRole("alert")]) {
      expect(el).toHaveClass(BOARD_Z.voiceListening);
      expect(el.className).toMatch(/(^|\s)bottom-\[[^\s]*var\(--amr-band-bottom,/);
    }
  });

  it("shows nothing but an empty live region while the mic is closed", async () => {
    await renderStatus(false);
    expect(screen.queryByTestId("voice-listening-pill")).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("CanvasClient on a compact board", () => {
  // Mobile-first Canvas PR 7: a compact board (a phone, or a short
  // landscape touch screen) is the whole page under the header.
  type Change = (e: MediaQueryListEvent) => void;
  const realMatchMedia = window.matchMedia;
  let compact: { matches: boolean; listeners: Set<Change> };
  let coarse: { matches: boolean; listeners: Set<Change> };

  function fakeList(state: { matches: boolean; listeners: Set<Change> }, media: string) {
    return {
      get matches() {
        return state.matches;
      },
      media,
      addEventListener: (_: string, fn: Change) => state.listeners.add(fn),
      removeEventListener: (_: string, fn: Change) => state.listeners.delete(fn),
    } as unknown as MediaQueryList;
  }

  function fire(state: { matches: boolean; listeners: Set<Change> }, matches: boolean) {
    // Flip `matches` first: useMediaQuery reads it back on change.
    state.matches = matches;
    act(() => state.listeners.forEach((fn) => fn({ matches } as MediaQueryListEvent)));
  }

  beforeEach(() => {
    compact = { matches: true, listeners: new Set() };
    coarse = { matches: true, listeners: new Set() };
    window.matchMedia = ((query: string) =>
      query === COMPACT_BOARD_MEDIA
        ? fakeList(compact, query)
        : query === "(pointer: coarse)"
          ? fakeList(coarse, query)
          : realMatchMedia(query)) as typeof window.matchMedia;
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
    document.documentElement.removeAttribute(BOARD_COMPACT_ATTR);
  });

  it("is the whole screen under the header from the first paint", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    // Before hydration knows, CSS does: the fill height, square, no edge.
    expect(stage).toHaveClass(
      "compact-board:!h-[var(--board-fill-h)]",
      "compact-board:!min-h-0",
      "compact-board:!max-h-none",
      "compact-board:rounded-none",
      "compact-board:border-0"
    );
    expect(stage.style.getPropertyValue("--board-fill-h")).toBe(BOARD_FILL_H);
    // The room the bottom row keeps for Amr at his corner (lib/amr-reserve).
    const corner = useMascotStore.getState().corner;
    expect(stage.style.getPropertyValue("--board-amr-reserve")).toBe(
      amrReserve({
        width: window.innerWidth,
        height: window.innerHeight,
        compact: true,
        corner,
        mounted: true,
      }).css
    );
  });

  it("has the thumb dock and the utility pill in place of the rail and zoom bars", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const dock = within(stage).getByRole("toolbar", { name: "Board tools" });
    // (Its Undo and Redo come with the board's edit API, which the stubbed
    // board doesn't register: test/canvas/utility-pill.test.tsx has those.)
    const pill = within(stage).getByTestId("utility-pill");
    // One row, along the board's bottom edge, stopping at Amr's reserve.
    const row = dock.parentElement!;
    expect(row).toBe(pill.parentElement);
    expect(row).toHaveAttribute("data-board-dock-row");
    expect(row.style.right).toBe("var(--board-row-right, 0.5rem)");
    expect(row.style.left).toBe("var(--board-row-left, 0.5rem)");
    // Amr parks bottom-right by default: the row's right end is his reserve.
    expect(stage.style.getPropertyValue("--board-row-right")).toBe("var(--board-amr-reserve)");
    expect(stage.style.getPropertyValue("--board-row-left")).toBe("0.5rem");
    expect(stage.style.getPropertyValue("--board-row-bottom")).toBe("0.5rem");
    for (const bar of [dock, pill]) expect(bar).toHaveAttribute("data-board-chrome", "bottom");
  });

  it("gives a viewer the pill's zoom alone, and no dock", async () => {
    window.history.replaceState(null, "", "/canvas?view=readonly");
    try {
      render(<CanvasClient />);
      const stage = await findStage();
      expect(within(stage).queryByRole("toolbar", { name: "Board tools" })).toBeNull();
      const pill = within(stage).getByRole("toolbar", { name: "Zoom" });
      expect(within(pill).queryByRole("button", { name: "Undo" })).toBeNull();
      expect(within(pill).getByRole("button", { name: /^Zoom, \d+%$/ })).toBeInTheDocument();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("has no bottom row while presenting", async () => {
    useCanvasStore.setState({ presentationFrameIndex: 0 });
    try {
      render(<CanvasClient />);
      await findStage();
      expect(screen.queryByTestId("thumb-dock")).toBeNull();
      expect(screen.queryByTestId("utility-pill")).toBeNull();
    } finally {
      act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    }
  });

  it("says which corner Amr stands in", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const corner = useMascotStore.getState().corner;
    expect(stage).toHaveAttribute("data-amr-corner", corner);
  });

  it("fills the screen and holds the page still with no switch", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage).toHaveAttribute("data-fill-screen", "true");
    expect(stage.style.height).toBe(BOARD_FILL_H);
    const root = document.documentElement;
    expect(root.style.overflow).toBe("hidden");
    expect(root.style.overscrollBehavior).toBe("none");
    // The app's sidebar steps aside (globals.css).
    expect(root).toHaveAttribute(BOARD_COMPACT_ATTR);
    // It isn't the visitor's choice: the switch reads off.
    expect(h.zoomProps.at(-1)!.fillScreen).toMatchObject({ on: true, chosen: false });
  });

  it("stays full screen when the pointer stops being touch", async () => {
    // A narrow mouse window is compact too: the board stays the page.
    render(<CanvasClient />);
    const stage = await findStage();
    fire(coarse, false);
    expect(stage).toHaveAttribute("data-fill-screen", "true");
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("gives the page back when the board stops being compact", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    fire(compact, false);
    expect(stage).not.toHaveAttribute("data-fill-screen");
    const root = document.documentElement;
    expect(root.style.overflow).toBe("");
    expect(root.style.overscrollBehavior).toBe("");
    expect(root).not.toHaveAttribute(BOARD_COMPACT_ATTR);
  });

  it("gives the page back when the board goes", async () => {
    const root = document.documentElement;
    root.style.overflow = "clip";
    const { unmount } = render(<CanvasClient />);
    await findStage();
    expect(root.style.overflow).toBe("hidden");
    unmount();
    // What the page had before, not a blank.
    expect(root.style.overflow).toBe("clip");
    expect(root.style.overscrollBehavior).toBe("");
    expect(root).not.toHaveAttribute(BOARD_COMPACT_ATTR);
  });

  it("lets focus scroll nothing for Amr's band while it is the page", () => {
    // A phone's page keeps focus scrolling clear of Amr's bands; a compact
    // board's dock and pill stand in the bottom one, and the page is held
    // still, so focus coming back to them would slide the board up.
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(/scroll-padding-bottom: var\(--amr-band-bottom, 0px\);/);
    expect(css).toMatch(/\nhtml\[data-board-compact\] \{\s*scroll-padding: 0;\s*\}/);
  });

  it("takes the sidebar's rail away while it is the page, on wider screens only", () => {
    // Below md the sidebar is the header's drawer, left as it was.
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\s*html\[data-board-compact\] \[data-chrome="sidebar"\] \{\s*display: none !important;/
    );
    expect(BOARD_COMPACT_ATTR).toBe("data-board-compact");
  });

  it("leaves the action bar to the Board menu, hidden from the first paint", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const bar = stage.previousElementSibling as HTMLElement;
    expect(bar).toHaveClass("@container", "compact-board:hidden");
    expect(within(bar).getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("gives the bottom row to the board's edit bar while an object's text is edited", async () => {
    // The board's own edit bar (edit-accessory-bar) stands in the row's
    // place over the board, on the same line: the row, a layer above it,
    // would cover its Done, B, I and Style.
    render(<CanvasClient />);
    const stage = await findStage();
    const row = within(stage).getByRole("toolbar", { name: "Board tools" }).parentElement!;
    expect(row).toHaveAttribute("data-board-dock-row");
    expect(row).toHaveClass("flex");
    try {
      act(() => useCanvasStore.setState({ editingObjectId: "s-edit" }));
      expect(row).toHaveClass("hidden");
      expect(row).toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
      act(() => useCanvasStore.setState({ editingObjectId: null }));
      expect(row).toHaveClass("flex");
      expect(row).not.toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
    } finally {
      act(() => useCanvasStore.setState({ editingObjectId: null }));
    }
  });

  it("swaps the dock for the selection bar while something is selected, and the row for the Style peek", async () => {
    const { useBoardChromeStore } =
      await import("@/app/(tools)/canvas/hooks/use-board-chrome-store");
    const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
    const { stickyFixture } = await import("./object-fixtures");
    // Every action a no-op: the page's wiring is under test, not the board's.
    const fns = new Map<PropertyKey, () => void>();
    h.edit = new Proxy({}, { get: (_, key) => fns.get(key) ?? fns.set(key, vi.fn()).get(key) });
    try {
      render(<CanvasClient />);
      const stage = await findStage();
      act(() => {
        useWorkspaceStore.setState({
          whiteboardObjects: [
            ...(useWorkspaceStore.getState().whiteboardObjects ?? []),
            stickyFixture({ id: "s-stage", boardId: useCanvasStore.getState().activeBoardId! }),
          ],
        });
        useCanvasStore.setState({ selection: ["s-stage"], tool: "select" });
      });
      const bar = within(stage).getByRole("toolbar", { name: "Selection" });
      const row = bar.parentElement!;
      expect(row).toHaveAttribute("data-board-dock-row");
      expect(row).toContainElement(within(stage).getByTestId("utility-pill"));
      expect(within(stage).queryByRole("toolbar", { name: "Board tools" })).toBeNull();
      fireEvent.click(within(bar).getByRole("button", { name: "Style" }));
      expect(row).toHaveClass("hidden");
      act(() => useBoardChromeStore.getState().closeSheet("style"));
      expect(row).toHaveClass("flex");
    } finally {
      h.edit = null;
      act(() => {
        useCanvasStore.setState({ selection: [] });
        useBoardChromeStore.setState({ sheet: null });
      });
    }
  });
});
