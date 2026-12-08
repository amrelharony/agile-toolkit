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
 */

type Listener = (e: { matches: boolean; media: string }) => void;

const h = vi.hoisted(() => ({
  auth: { status: "anonymous", user: null } as Partial<AuthContextValue>,
  compact: false,
  listeners: new Map<string, Set<(e: { matches: boolean; media: string }) => void>>(),
  railProps: [] as unknown[],
  boardBarProps: [] as Record<string, unknown>[],
  topBarProps: [] as Record<string, unknown>[],
  statusMounts: 0,
  statusUnmounts: 0,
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
vi.mock("@/app/(tools)/canvas/components/toolbar-top", () => ({
  ToolbarTop: (props: Record<string, unknown>) => {
    h.boardBarProps.push(props);
    return <div data-testid="board-toolbar" />;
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
    VoiceStatus: () => {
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
  h.boardBarProps.length = 0;
  h.topBarProps.length = 0;
  h.listeners.clear();
  h.statusMounts = 0;
  h.statusUnmounts = 0;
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
    await screen.findByTestId("board-toolbar");
    const toolbarVoice = h.boardBarProps.at(-1)!.voice as { start?: unknown };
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
    const voice = h.boardBarProps.at(-1)!.voice;

    setCompact(true); // landscape 812 -> portrait 375
    expect(h.topBarProps.at(-1)!.voice).toBe(voice);
    setCompact(false); // and back

    expect(h.boardBarProps.at(-1)!.voice).toBe(voice);
    expect(h.statusMounts).toBe(1);
    expect(h.statusUnmounts).toBe(0);
  });

  it("tells the tool rail the board toolbar shares the stage", async () => {
    render(<CanvasClient />);
    await waitFor(() => expect(h.railProps.length).toBeGreaterThan(0));
    expect(h.railProps.at(-1)).toEqual({ clearBoardBar: true });
  });
});
