import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * The /canvas stage: the board is the whole page under the site's header,
 * at every width, with its bars over it.
 *
 * - The board's height follows the visible screen (mobile audit #23), and
 *   the page is held still under it.
 * - The empty-board card took every tap in the middle of the board
 *   (mobile audit #68), so an armed Sticky tool placed nothing there. Only
 *   its buttons do now.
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
vi.mock("@/app/(tools)/canvas/components/zoom-controls", () => ({
  // The bar itself is tested in canvas-zoom-controls.
  ZoomControls: (props: Record<string, unknown>) => {
    h.zoomProps.push(props);
    return <div data-testid="zoom-controls" />;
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
  BOARD_FILL_ATTR,
  BOARD_FILL_H,
  BOARD_VH,
} from "@/app/(tools)/canvas/hooks/use-board-fill-screen";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import { SHELL_NOTICE_VAR } from "@/lib/layout/shell-notices";
import { ShellNotices } from "@/components/layout/shell-notices";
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

/**
 * jsdom has no layout: the stage's top `top` px down the page, and the lengths
 * the browser gives: those here, or what <html> has for one.
 */
function stageAt(top: number, lengths: Record<string, number>) {
  const rect = (y: number, height: number) =>
    ({
      top: y,
      bottom: y + height,
      left: 0,
      right: 0,
      width: 0,
      height,
      x: 0,
      y,
      toJSON() {},
    }) as DOMRect;
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const name = this.dataset.cssLength;
    if (name) {
      const onPage = parseFloat(document.documentElement.style.getPropertyValue(name)) || 0;
      return rect(0, lengths[name] ?? onPage);
    }
    if (this.dataset.notice) return rect(0, Number(this.dataset.notice));
    if (this.classList.contains("h-[var(--board-fill-h)]")) return rect(top, 500);
    return rect(0, 0);
  });
}

/** The stage: the board's positioned box, parent of the whiteboard. */
async function findStage() {
  const board = await screen.findByTestId("whiteboard");
  return board.parentElement as HTMLElement;
}

describe("CanvasClient stage", () => {
  it("fills the screen under the header, from the first paint", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage).toHaveClass("board-stage", "h-[var(--board-fill-h)]", "w-full");
    expect(stage.style.getPropertyValue("--board-fill-h")).toBe(BOARD_FILL_H);
    // The dynamic viewport less the header (and Amr's top band on a phone).
    expect(BOARD_FILL_H).toMatch(/^calc\(var\(--board-vh\) - var\(--header-h\)/);
    expect(BOARD_FILL_H).toContain("var(--amr-band-top, 0px)");
    expect(BOARD_FILL_H).toContain("env(safe-area-inset-bottom, 0px)");
    // And less the app's notices, above the header and just under it, while
    // there are any: one pushed the board's bottom bar off the screen.
    expect(BOARD_FILL_H).toContain(` - var(${SHELL_NOTICE_VAR}, 0px)`);
    // Nothing caps it or floors it, and nothing stands around it.
    expect(stage.className).not.toMatch(/(^|\s)(min|max)-h-/);
    expect(stage.previousElementSibling).toBeNull();
  });

  it("keeps its height in browsers that don't know 100dvh", async () => {
    // 100dvh written straight into --board-fill-h would be found invalid
    // only at computed-value time there, which resets the height and
    // collapses the board (its content is all absolutely positioned).
    render(<CanvasClient />);
    const stage = await findStage();
    expect(BOARD_VH).toBe("[--board-vh:100vh] supports-[height:100dvh]:[--board-vh:100dvh]");
    expect(stage).toHaveClass("[--board-vh:100vh]", "supports-[height:100dvh]:[--board-vh:100dvh]");
    expect(BOARD_FILL_H).not.toContain("100dvh");
  });

  it("holds the page still under it, and gives it back when the board goes", async () => {
    const root = document.documentElement;
    root.style.overflow = "clip";
    const { unmount } = render(<CanvasClient />);
    await findStage();
    expect(window.scrollTo).toHaveBeenCalled();
    expect(root.style.overflow).toBe("hidden");
    expect(root.style.overscrollBehavior).toBe("none");
    unmount();
    // What the page had before, not a blank.
    expect(root.style.overflow).toBe("clip");
    expect(root.style.overscrollBehavior).toBe("");
  });

  it("re-aligns when the window changes size or a tablet turns", async () => {
    render(<CanvasClient />);
    await findStage();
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
    const spy = stageAt(300, { "--header-h": 56 });
    try {
      render(<CanvasClient />);
      await findStage();
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 244, behavior: "instant" });
      // The probes leave nothing behind.
      expect(document.querySelector("[data-css-length]")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("never scrolls the app's notices away, as nobody could scroll back to one", async () => {
    // A 61 px notice, the 56 px header, a 44 px one, then the stage, 40 px
    // further than they put it: the page scrolls by that, and no more.
    const spy = stageAt(201, { "--header-h": 56 });
    try {
      render(
        <>
          <ShellNotices>
            <div data-notice="61" />
          </ShellNotices>
          <ShellNotices>
            <div data-notice="44" />
          </ShellNotices>
          <CanvasClient />
        </>
      );
      await findStage();
      // A presentation ends, or a phone turns: the notices are on the page
      // before their height is on <html>. Read there, the page scrolled by it,
      // and on a phone whose address bar shows it stayed scrolled.
      document.documentElement.style.removeProperty(SHELL_NOTICE_VAR);
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      const tops = vi.mocked(window.scrollTo).mock.calls.map(([to]) => (to as ScrollToOptions).top);
      expect(tops.length).toBeGreaterThan(1);
      expect(new Set(tops)).toEqual(new Set([40]));
    } finally {
      spy.mockRestore();
    }
  });

  it("marks <html> while it's there, which takes the row of sites off where :has() isn't known", async () => {
    const root = document.documentElement;
    const { unmount } = render(<CanvasClient />);
    await findStage();
    expect(root).toHaveAttribute(BOARD_FILL_ATTR);
    unmount();
    expect(root).not.toHaveAttribute(BOARD_FILL_ATTR);
    // On its own: in a list with the :has() rule, a browser without :has() drops both.
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(
      /\}\nhtml\[data-board-fill\] \[data-chrome="network"\] \{\s*display: none !important;/
    );
    expect(BOARD_FILL_ATTR).toBe("data-board-fill");
  });

  it("has the board's card and the session's over its top, hidden on a compact board", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const card = within(stage).getByRole("group", { name: "Board" });
    const row = card.parentElement!;
    expect(row).toContainElement(within(stage).getByRole("group", { name: "Session" }));
    // One row, a width container: their words go where it's narrow. `!`: a
    // width variant can't bring it back on a landscape phone.
    expect(row).toHaveClass("absolute", "@container", "compact-board:!hidden");
    // Presses between the two reach the board.
    expect(row).toHaveClass("pointer-events-none");
    expect(card).toHaveClass("pointer-events-auto");
  });

  it("gives the bottom-right bar its Fit, and View, Help and Amr", async () => {
    render(<CanvasClient />);
    await findStage();
    const last = h.zoomProps.at(-1)!;
    expect(typeof last.onFit).toBe("function");
    expect(last.start).toBeTruthy();
    expect(last.end).toBeTruthy();
    // Undo and Redo are on the board's card for everyone.
    expect(last.undoRedo).toBeUndefined();
  });

  it("has the lines at the bottom centre stand over the bar where it's near them", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    expect(stage.className).toMatch(
      /max-width:1340px\)_and_\(pointer:fine\)\]:\[--board-bottom-note:3\.375rem\]/
    );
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

  it("keeps clear of the bars over the board on touch", async () => {
    render(<CanvasClient />);
    const card = await findCard();
    expect(card.parentElement).toHaveClass("px-[4.75rem]", "pt-[4.5rem]", "pb-[5.5rem]");
    // Its picture goes on a short touch screen, to fit a landscape board.
    expect(card.querySelector("svg")).toHaveClass(
      "pointer-coarse:[@media(max-height:639px)]:hidden"
    );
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
    expect(screen.queryByTestId("zoom-controls")).toBeNull();
    expect(screen.queryByRole("group", { name: "Board" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Start your board" })).toBeNull();
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(screen.getByTestId("zoom-controls")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Board" })).toBeInTheDocument();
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
    const present = screen.getByRole("button", { name: "Present" });
    present.focus();
    // The toolbar goes with the slides, and focus with it.
    act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
    expect(present).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Present" }));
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

  it("has the thumb dock along its bottom edge in place of the rail and zoom bars", async () => {
    render(<CanvasClient />);
    const stage = await findStage();
    const dock = within(stage).getByRole("toolbar", { name: "Board tools" });
    const row = dock.closest<HTMLElement>("[data-board-dock-row]")!;
    expect(row.style.right).toBe("var(--board-row-right, 0.5rem)");
    expect(row.style.left).toBe("var(--board-row-left, 0.5rem)");
    // The board's full width: Amr is in the dock, not standing beside it.
    expect(stage.style.getPropertyValue("--board-row-right")).toBe("0.5rem");
    expect(stage.style.getPropertyValue("--board-row-left")).toBe("0.5rem");
    expect(stage.style.getPropertyValue("--board-row-bottom")).toBe("0.5rem");
    expect(dock).toHaveAttribute("data-board-chrome", "bottom");
    expect(dock.querySelector('[data-dock-slot="amr"]')).not.toBeNull();
  });

  it("gives a viewer no dock, and nothing over the board until it's of use", async () => {
    window.history.replaceState(null, "", "/canvas?view=readonly");
    try {
      render(<CanvasClient />);
      const stage = await findStage();
      expect(within(stage).queryByRole("toolbar", { name: "Board tools" })).toBeNull();
      expect(within(stage).queryByRole("button", { name: "Undo" })).toBeNull();
      expect(within(stage).queryByTestId("zoom-chip")).toBeNull();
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
      expect(screen.queryByTestId("frame-pager")).toBeNull();
    } finally {
      act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    }
  });

  it("has the app's sidebar step aside only while it is compact", async () => {
    const { unmount } = render(<CanvasClient />);
    await findStage();
    const root = document.documentElement;
    // globals.css hides the sidebar by it.
    expect(root).toHaveAttribute(BOARD_COMPACT_ATTR);
    fire(compact, false);
    expect(root).not.toHaveAttribute(BOARD_COMPACT_ATTR);
    fire(compact, true);
    expect(root).toHaveAttribute(BOARD_COMPACT_ATTR);
    unmount();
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

  it("takes the sidebar's rail away while it is the page, but for the drawer its menu opens", () => {
    // Below md the sidebar is that drawer already, left as it was.
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\s*html\[data-board-compact\] \[data-chrome="sidebar"\]:not\(\[data-drawer-open\]\) \{\s*display: none !important;/
    );
    expect(BOARD_COMPACT_ATTR).toBe("data-board-compact");
  });

  it("gives the bottom row to the board's edit bar while an object's text is edited", async () => {
    // The board's own edit bar (edit-accessory-bar) stands in the row's
    // place over the board, on the same line: the row, a layer above it,
    // would cover its Done, B, I and Style.
    render(<CanvasClient />);
    const stage = await findStage();
    const row = within(stage)
      .getByRole("toolbar", { name: "Board tools" })
      .closest("[data-board-dock-row]")!;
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
      const row = bar.closest("[data-board-dock-row]")!;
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
