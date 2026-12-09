/**
 * The board chrome store's one `sheet`: the board's sheets and panels open
 * one at a time (AI, a comment thread, a card's details, Activity, Share,
 * Import, Templates). A comment thread and a card's details carry their id
 * with it; closing the sheet clears them. Find is a bar beside them.
 *
 * And the AI insights on top of it (use-ai-panel): the synced showAIPanel
 * on wider screens, kept in step with the sheet (another sheet hides the
 * panel, never turns the flag off); on a compact board a sheet of its own
 * that never reads the synced flag.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useAiPanel, useAiPanelSync } from "@/app/(tools)/canvas/hooks/use-ai-panel";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";

const chrome = () => useBoardChromeStore.getState();
const realMatchMedia = window.matchMedia;

function compactBoard() {
  window.matchMedia = ((query: string) => ({
    matches: query === COMPACT_BOARD_MEDIA,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function reset() {
  useBoardChromeStore.setState({
    sheet: null,
    sheetFocus: true,
    commentThreadId: null,
    cardDetailId: null,
    selectMore: false,
    findOpen: false,
  });
  useCanvasStore.setState({ showAIPanel: false });
}

beforeEach(reset);
afterEach(() => {
  window.matchMedia = realMatchMedia;
  reset();
});

describe("useBoardChromeStore: one sheet at a time", () => {
  it("starts with no sheet open", () => {
    expect(chrome()).toMatchObject({
      sheet: null,
      sheetFocus: true,
      commentThreadId: null,
      cardDetailId: null,
    });
  });

  it("opening a sheet closes the one before", () => {
    act(() => chrome().openSheet("activity"));
    expect(chrome().sheet).toBe("activity");
    act(() => chrome().openSheet("share"));
    expect(chrome().sheet).toBe("share");
  });

  it("keeps Find beside the sheet: opening it closes nothing, and a sheet leaves it open", () => {
    act(() => chrome().openSheet("ai"));
    act(() => chrome().setFindOpen(true));
    expect(chrome()).toMatchObject({ sheet: "ai", findOpen: true });
    act(() => chrome().openCommentThread("t1"));
    expect(chrome()).toMatchObject({ sheet: "comments", findOpen: true });
    act(() => chrome().closeSheet());
    expect(chrome().findOpen).toBe(true);
    act(() => chrome().setFindOpen(false));
    expect(chrome().findOpen).toBe(false);
  });

  it("closes the open sheet; with an id, only that one", () => {
    act(() => chrome().openSheet("share"));
    act(() => chrome().closeSheet("import"));
    expect(chrome().sheet).toBe("share");
    act(() => chrome().closeSheet("share"));
    expect(chrome().sheet).toBeNull();
    act(() => chrome().openSheet("templates"));
    act(() => chrome().closeSheet());
    expect(chrome().sheet).toBeNull();
  });

  it("remembers whether a sheet was asked for, so one that opens by itself leaves focus be", () => {
    act(() => chrome().openSheet("ai", { focus: false }));
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: false });
    act(() => chrome().openSheet("ai"));
    expect(chrome().sheetFocus).toBe(true);
    act(() => chrome().closeSheet());
    expect(chrome().sheetFocus).toBe(true);
  });

  it("a comment thread opens its sheet with its id; closing the sheet clears it", () => {
    act(() => chrome().openSheet("ai"));
    act(() => chrome().openCommentThread("t1"));
    expect(chrome()).toMatchObject({ sheet: "comments", commentThreadId: "t1" });
    act(() => chrome().openCommentThread("t2"));
    expect(chrome().commentThreadId).toBe("t2");
    act(() => chrome().closeSheet());
    expect(chrome()).toMatchObject({ sheet: null, commentThreadId: null });
  });

  it("a card's details open their sheet with its id, closing a comment thread", () => {
    act(() => chrome().openCommentThread("t1"));
    act(() => chrome().openCardDetail("c1"));
    expect(chrome()).toMatchObject({
      sheet: "cardDetail",
      cardDetailId: "c1",
      commentThreadId: null,
    });
    // Another sheet opening clears the card too.
    act(() => chrome().openSheet("activity"));
    expect(chrome()).toMatchObject({ sheet: "activity", cardDetailId: null });
  });

  it("null closes a thread or a card only while it's the open sheet", () => {
    act(() => chrome().openCardDetail("c1"));
    act(() => chrome().openCommentThread(null));
    expect(chrome()).toMatchObject({ sheet: "cardDetail", cardDetailId: "c1" });
    act(() => chrome().openCardDetail(null));
    expect(chrome()).toMatchObject({ sheet: null, cardDetailId: null });
  });
});

describe("useAiPanel on a wider screen", () => {
  it("is the AI's sheet, and its toggle sets the flag and the sheet together", () => {
    const { result } = renderHook(() => useAiPanel());
    expect(result.current.open).toBe(false);
    act(() => result.current.toggle());
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: true });
    expect(result.current.open).toBe(true);
    act(() => result.current.toggle());
    expect(useCanvasStore.getState().showAIPanel).toBe(false);
    expect(chrome().sheet).toBeNull();
  });

  it("sync: the flag restored on load opens the panel without taking focus", () => {
    useCanvasStore.setState({ showAIPanel: true });
    renderHook(() => useAiPanelSync());
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: false });
  });

  it("sync: another sheet hides the panel and leaves the flag on; it comes back as that one closes", () => {
    useCanvasStore.setState({ showAIPanel: true });
    const { result } = renderHook(() => {
      useAiPanelSync();
      return useAiPanel();
    });
    expect(result.current.open).toBe(true);
    act(() => chrome().openSheet("activity"));
    expect(result.current.open).toBe(false);
    expect(chrome().sheet).toBe("activity");
    // The flag the user's other screens follow stays on.
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
    act(() => chrome().closeSheet("activity"));
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: false });
    expect(result.current.open).toBe(true);
    // Asked for while another sheet holds the slot, it takes it.
    act(() => chrome().openSheet("share"));
    act(() => result.current.toggle());
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: true });
  });

  it("sync: the flag turned on elsewhere waits for an open sheet to close, never replacing it", () => {
    renderHook(() => useAiPanelSync());
    act(() => chrome().openCardDetail("c1"));
    // Turned on from the user's other screen: the card's details stay.
    act(() => useCanvasStore.setState({ showAIPanel: true }));
    expect(chrome()).toMatchObject({ sheet: "cardDetail", cardDetailId: "c1" });
    act(() => chrome().openCardDetail(null));
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: false });
    // And off from there.
    act(() => useCanvasStore.setState({ showAIPanel: false }));
    expect(chrome().sheet).toBeNull();
  });
});

describe("useAiPanel on a compact board", () => {
  it("never reads the synced flag: a laptop's open panel doesn't open a sheet here", () => {
    compactBoard();
    useCanvasStore.setState({ showAIPanel: true });
    const { result } = renderHook(() => {
      useAiPanelSync();
      return useAiPanel();
    });
    expect(result.current.open).toBe(false);
    expect(chrome().sheet).toBeNull();
    // Nor does the sync turn the flag off for the user's other screens.
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
  });

  it("its toggle opens and closes the AI sheet, leaving the synced flag alone", () => {
    compactBoard();
    const { result } = renderHook(() => {
      useAiPanelSync();
      return useAiPanel();
    });
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);
    expect(chrome()).toMatchObject({ sheet: "ai", sheetFocus: true });
    expect(useCanvasStore.getState().showAIPanel).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.open).toBe(false);
    expect(chrome().sheet).toBeNull();
    expect(useCanvasStore.getState().showAIPanel).toBe(false);
  });

  it("another sheet takes its place", () => {
    compactBoard();
    const { result } = renderHook(() => useAiPanel());
    act(() => result.current.toggle());
    act(() => chrome().openCommentThread("t1"));
    expect(result.current.open).toBe(false);
  });
});
