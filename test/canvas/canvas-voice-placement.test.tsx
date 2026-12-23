import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";

/**
 * The voice button on /canvas (mobile audit #20, mobile-first Canvas PR 7).
 *
 * The board has one dictation (useVoiceInput in canvas-client) and one mic
 * per layout: in the board toolbar's view group on wider screens, in the
 * top bar on a compact board, each bar hidden by CSS on the other layout.
 * What an open mic shows (its live region, the Listening pill, errors) is
 * VoiceStatus, rendered once by the page. A phone turning across the
 * compact breakpoint swaps which mic shows; the dictation itself and its
 * status never remount, so one in progress carries on.
 *
 * PR 14: on a board that isn't compact, the pill stands inside the board's
 * stage, under its toolbar and clear of the rail, an open panel and Amr
 * (voiceSpotInStage), not at the screen's foot. Round 2's PR 14: under the
 * session timer's pill too, which stands at the same spot.
 */

type Listener = (e: { matches: boolean; media: string }) => void;

const h = vi.hoisted(() => ({
  auth: { status: "anonymous", user: null } as Partial<AuthContextValue>,
  compact: false,
  listeners: new Map<string, Set<(e: { matches: boolean; media: string }) => void>>(),
  railProps: [] as unknown[],
  sessionBarProps: [] as Record<string, unknown>[],
  topBarProps: [] as Record<string, unknown>[],
  statusMounts: 0,
  statusUnmounts: 0,
  statusProps: [] as Record<string, unknown>[],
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
vi.mock("@/app/(tools)/canvas/components/toolbar-left", () => ({
  ToolbarLeft: (props: unknown) => {
    h.railProps.push(props);
    return null;
  },
}));
vi.mock("@/app/(tools)/canvas/components/session-bar", () => ({
  PRESENT_BUTTON_ATTR: "data-board-present",
  SessionBar: (props: Record<string, unknown>) => {
    h.sessionBarProps.push(props);
    return <div data-testid="session-bar" />;
  },
}));
vi.mock("@/app/(tools)/canvas/components/board-top-bar", () => ({
  BoardTopBar: (props: Record<string, unknown>) => {
    h.topBarProps.push(props);
    return <div data-testid="board-top-bar" />;
  },
}));
vi.mock("@/app/(tools)/canvas/components/zoom-controls", () => ({ ZoomControls: () => null }));
vi.mock("@/app/(tools)/canvas/components/template-gallery", () => ({
  TemplateGallery: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/import-modal", () => ({ ImportModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/find-bar", () => ({ FindBar: () => null }));
vi.mock("@/app/(tools)/canvas/components/share-modal", () => ({ ShareModal: () => null }));
vi.mock("@/app/(tools)/canvas/components/activity-stream", () => ({
  ActivityStream: () => null,
}));
vi.mock("@/app/(tools)/canvas/components/tag-filter-row", () => ({ TagFilterRow: () => null }));
vi.mock("@/app/(tools)/canvas/components/voice-input-button", async () => {
  const { useEffect } = await import("react");
  return {
    VoiceTrigger: () => null,
    VoiceStatus: (props: Record<string, unknown>) => {
      h.statusProps.push(props);
      // Counts mounts: a remount would drop an open mic's pill and live region.
      useEffect(() => {
        h.statusMounts += 1;
        return () => {
          h.statusUnmounts += 1;
        };
      }, []);
      return <span data-testid="voice-status" />;
    },
  };
});

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";

/** The real placement (the component itself is a stand-in here). */
const actual = () =>
  vi.importActual<typeof import("@/app/(tools)/canvas/components/voice-input-button")>(
    "@/app/(tools)/canvas/components/voice-input-button"
  );

const realMatchMedia = window.matchMedia;
const realScrollTo = window.scrollTo;

/** Turns the fake phone across the compact breakpoint, telling every listener. */
function setCompact(next: boolean) {
  h.compact = next;
  act(() => {
    h.listeners
      .get(COMPACT_BOARD_MEDIA)
      ?.forEach((fn) => fn({ matches: next, media: COMPACT_BOARD_MEDIA }));
  });
}

beforeEach(() => {
  h.railProps.length = 0;
  h.sessionBarProps.length = 0;
  h.topBarProps.length = 0;
  h.listeners.clear();
  h.statusMounts = 0;
  h.statusUnmounts = 0;
  h.statusProps.length = 0;
  h.compact = false;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.matchMedia = ((query: string) => {
    const set = h.listeners.get(query) ?? new Set<Listener>();
    h.listeners.set(query, set);
    return {
      get matches() {
        return query === COMPACT_BOARD_MEDIA ? h.compact : false;
      },
      media: query,
      onchange: null,
      addListener: (fn: Listener) => set.add(fn),
      removeListener: (fn: Listener) => set.delete(fn),
      addEventListener: (_: string, fn: Listener) => set.add(fn),
      removeEventListener: (_: string, fn: Listener) => set.delete(fn),
      dispatchEvent: () => false,
    };
  }) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
  window.scrollTo = realScrollTo;
  document.documentElement.style.overflow = "";
  document.documentElement.style.overscrollBehavior = "";
});

describe("CanvasClient voice button placement", () => {
  it("gives each layout's bar the board's one dictation", async () => {
    render(<CanvasClient />);
    await screen.findByTestId("session-bar");
    const toolbarVoice = h.sessionBarProps.at(-1)!.voice as { start?: unknown };
    const topBarVoice = h.topBarProps.at(-1)!.voice;
    expect(typeof toolbarVoice.start).toBe("function");
    // The same dictation: one recognizer whichever mic starts it.
    expect(topBarVoice).toBe(toolbarVoice);
    // Both bars render; CSS shows one per layout (each tested on its own).
    expect(screen.getByTestId("board-top-bar")).toBeInTheDocument();
  });

  it("shows an open mic's status in one place for every layout", async () => {
    render(<CanvasClient />);
    expect(await screen.findAllByTestId("voice-status")).toHaveLength(1);
    expect(h.statusMounts).toBe(1);
  });

  it("keeps the dictation and its status when a phone turns across the compact layout", async () => {
    render(<CanvasClient />);
    await screen.findByTestId("voice-status");
    const voice = h.sessionBarProps.at(-1)!.voice;

    setCompact(true); // landscape 812 -> portrait 375
    expect(h.topBarProps.at(-1)!.voice).toBe(voice);
    setCompact(false); // and back

    expect(h.sessionBarProps.at(-1)!.voice).toBe(voice);
    expect(h.statusMounts).toBe(1);
    expect(h.statusUnmounts).toBe(0);
  });

  it("gives the status the board's stage to stand in", async () => {
    render(<CanvasClient />);
    const board = await screen.findByTestId("whiteboard");
    const stageRef = h.statusProps.at(-1)!.stageRef as { current: HTMLElement | null };
    expect(stageRef.current).toBe(board.parentElement);
    expect(stageRef.current).toHaveClass("board-stage");
  });

  it("renders the tool rail with no placement props: it stands at the board's left edge", async () => {
    render(<CanvasClient />);
    await waitFor(() => expect(h.railProps.length).toBeGreaterThan(0));
    expect(h.railProps.at(-1)).toEqual({});
  });
});

describe("the Listening pill's spot in the stage", () => {
  // A 1280 x 800 desktop: the stage from (80, 120) to (1260, 760), its
  // toolbar reaching 56 px down into it and the rail 60 px across.
  const stage = { top: 120, right: 1260, bottom: 760, left: 80 };
  const insets = { top: 56, left: 60 };

  it("stands centred under the toolbar, past the rail", async () => {
    const { voiceSpotInStage } = await actual();
    expect(voiceSpotInStage(stage, insets, [], 800)).toEqual({
      top: 120 + 56 + 8,
      left: (80 + 60 + 8 + 1260 - 8) / 2,
      maxWidth: 1260 - 8 - (80 + 60 + 8),
    });
  });

  it("keeps clear of an open panel on the right and Amr at a top corner", async () => {
    const { voiceSpotInStage } = await actual();
    const panel = { top: 200, right: 1268, bottom: 788, left: 948 };
    const at = voiceSpotInStage(stage, insets, [panel], 800)!;
    expect(at.left + at.maxWidth / 2).toBeLessThanOrEqual(panel.left - 8);
    // Amr parked top-left, over the stage's top: the pill starts past him.
    const amr = { top: 150, right: 230, bottom: 293, left: 98 };
    const past = voiceSpotInStage(stage, insets, [amr], 800)!;
    expect(past.left - past.maxWidth / 2).toBeGreaterThanOrEqual(amr.right + 8);
    // At his usual bottom corner he's nowhere near the top: no change.
    const low = { top: 640, right: 1268, bottom: 783, left: 1136 };
    expect(voiceSpotInStage(stage, insets, [low], 800)).toEqual(
      voiceSpotInStage(stage, insets, [], 800)
    );
  });

  it("stands under the session timer's pill, which has the same spot", async () => {
    const { voiceSpotInStage } = await actual();
    // The pill: centred, 8 px under the toolbar, 34 px tall.
    const timerPill = { top: 184, right: 720, bottom: 218, left: 620 };
    expect(voiceSpotInStage(stage, insets, [], 800, 0, [timerPill])).toEqual({
      top: 218 + 8,
      left: (80 + 60 + 8 + 1260 - 8) / 2,
      maxWidth: 1260 - 8 - (80 + 60 + 8),
    });
    // Out of its row (scrolled off with the board's top), it changes nothing.
    const above = { top: -40, right: 720, bottom: -6, left: 620 };
    expect(voiceSpotInStage(stage, insets, [], 800, 0, [above])).toEqual(
      voiceSpotInStage(stage, insets, [], 800)
    );
    // No room left under it on screen: the foot.
    const low = { ...stage, bottom: 260 };
    expect(voiceSpotInStage(low, insets, [], 800, 0, [timerPill])).toBeNull();
  });

  it("goes back to the screen's foot where the stage has no room on screen", async () => {
    const { voiceSpotInStage, SPOT_MIN_W } = await actual();
    // Scrolled out of sight below the screen.
    expect(voiceSpotInStage({ ...stage, top: 900, bottom: 1500 }, insets, [], 800)).toBeNull();
    // Too narrow beside a panel.
    const panel = { top: 0, right: 1268, bottom: 800, left: 80 + 60 + 8 + SPOT_MIN_W - 1 };
    expect(voiceSpotInStage(stage, insets, [panel], 800)).toBeNull();
    // Stage scrolled up past its toolbar: still on screen, 8 px down.
    expect(voiceSpotInStage({ ...stage, top: -200, bottom: 440 }, insets, [], 800)!.top).toBe(8);
  });

  it("reckons its room and what's in its way under the site's header, where it's drawn", async () => {
    const { voiceSpotInStage } = await actual();
    // Scrolled so the board's top is 150 px over the screen's: 8 px under
    // a 56 px header, not 8 px down the screen.
    const scrolled = { ...stage, top: -150, bottom: 490 };
    expect(voiceSpotInStage(scrolled, insets, [], 800, 56)!.top).toBe(64);
    // A board whose last 90 px are on screen has no room under the header.
    expect(voiceSpotInStage({ ...stage, top: -150, bottom: 90 }, insets, [], 800)).not.toBeNull();
    expect(voiceSpotInStage({ ...stage, top: -150, bottom: 90 }, insets, [], 800, 56)).toBeNull();
    // Amr parked top-right hangs under the header: the pill keeps left of him.
    const amr = { top: 64, right: 1268, bottom: 207, left: 1136 };
    const at = voiceSpotInStage(scrolled, insets, [amr], 800, 56)!;
    expect(at.left + at.maxWidth / 2).toBeLessThanOrEqual(amr.left - 8);
  });
});
