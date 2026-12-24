/**
 * useBoardActions: the board's own actions (Templates, Import, Share,
 * Activity, Fit, Find), the panels they open, and Cmd/Ctrl+F. The action
 * bar above the board renders these today; the phone's Board menu will
 * render the same list. The panels are the board's sheets (board chrome
 * store): one open at a time.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { useBoardActions, type BoardActionId } from "@/app/(tools)/canvas/hooks/use-board-actions";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";

afterEach(() => {
  cleanup();
  useBoardChromeStore.setState({
    sheet: null,
    sheetFocus: true,
    commentThreadId: null,
    cardDetailId: null,
    findOpen: false,
  });
});

function setup(overrides: Partial<{ hasBoard: boolean; objectCount: number }> = {}) {
  const onFit = vi.fn();
  const hook = renderHook(
    (props: { hasBoard: boolean; objectCount: number }) => useBoardActions({ ...props, onFit }),
    {
      initialProps: { hasBoard: true, objectCount: 3, ...overrides },
    }
  );
  return { ...hook, onFit };
}

describe("useBoardActions", () => {
  it("lists the six actions with the action bar's labels, names and hints", () => {
    const { result } = setup();
    const ids: BoardActionId[] = ["templates", "import", "share", "activity", "fit", "find"];
    expect(Object.keys(result.current.actions).sort()).toEqual([...ids].sort());
    const view = ids.map((id) => {
      const a = result.current.actions[id];
      return [a.id, a.label, a.name, a.hint];
    });
    expect(view).toEqual([
      ["templates", "Templates", "Browse templates", "Browse templates"],
      ["import", "Import", "Import from another tool", "Import from another tool"],
      ["share", "Share", "Share this board", "Share this board"],
      ["activity", "Activity", "Show activity stream", "Show activity stream"],
      ["fit", "Fit to content", "Fit to content", "Pan and zoom so every object fits the viewport"],
      ["find", "Find", "Find on the board", "Find on the board (Cmd/Ctrl+F)"],
    ]);
    for (const id of ids) expect(result.current.actions[id].icon).toBeTruthy();
  });

  it("starts with every panel closed", () => {
    const { result } = setup();
    expect(result.current.panels).toEqual({
      templates: false,
      import: false,
      find: false,
      share: false,
      activity: false,
    });
  });

  it("Share and Activity need a board; Fit needs an object", () => {
    const { result, rerender } = setup();
    expect(result.current.actions.share.disabled).toBe(false);
    expect(result.current.actions.activity.disabled).toBe(false);
    expect(result.current.actions.fit.disabled).toBe(false);
    expect(result.current.actions.templates.disabled).toBe(false);
    expect(result.current.actions.import.disabled).toBe(false);
    expect(result.current.actions.find.disabled).toBe(false);

    rerender({ hasBoard: false, objectCount: 0 });
    expect(result.current.actions.share.disabled).toBe(true);
    expect(result.current.actions.activity.disabled).toBe(true);
    expect(result.current.actions.fit.disabled).toBe(true);
    expect(result.current.actions.templates.disabled).toBe(false);
    expect(result.current.actions.import.disabled).toBe(false);
  });

  it("each panel action opens its panel, and closePanel closes it", () => {
    const { result } = setup();
    for (const id of ["templates", "import", "share", "find"] as const) {
      act(() => result.current.actions[id].run());
      expect(result.current.panels[id]).toBe(true);
      act(() => result.current.closePanel(id));
      expect(result.current.panels[id]).toBe(false);
    }
  });

  it("opens one panel at a time: opening one closes the one before", () => {
    const { result } = setup();
    act(() => result.current.openPanel("templates"));
    act(() => result.current.openPanel("import"));
    expect(result.current.panels).toEqual({
      templates: false,
      import: true,
      find: false,
      share: false,
      activity: false,
    });
    // The AI panel, a comment thread and a card's details share the slot.
    act(() => useBoardChromeStore.getState().openCommentThread("t1"));
    expect(Object.values(result.current.panels)).not.toContain(true);
    // Find is a bar beside the sheet: it opens without closing the thread.
    act(() => result.current.actions.find.run());
    expect(result.current.panels.find).toBe(true);
    expect(useBoardChromeStore.getState()).toMatchObject({
      sheet: "comments",
      commentThreadId: "t1",
    });
    act(() => result.current.closePanel("find"));
    expect(result.current.panels.find).toBe(false);
    expect(useBoardChromeStore.getState().sheet).toBe("comments");
  });

  it("closePanel leaves a different open panel alone", () => {
    const { result } = setup();
    act(() => result.current.openPanel("share"));
    act(() => result.current.closePanel("find"));
    expect(result.current.panels.share).toBe(true);
  });

  it("closes the open sheet when the page goes, so it doesn't come back with it", () => {
    const { result, unmount } = setup();
    act(() => result.current.openPanel("activity"));
    act(() => result.current.openPanel("find"));
    unmount();
    expect(useBoardChromeStore.getState()).toMatchObject({ sheet: null, findOpen: false });
  });

  it("Activity toggles: the button that opens the stream closes it", () => {
    const { result } = setup();
    act(() => result.current.actions.activity.run());
    expect(result.current.panels.activity).toBe(true);
    act(() => result.current.actions.activity.run());
    expect(result.current.panels.activity).toBe(false);
  });

  it("Fit runs the board's fit handler", () => {
    const { result, onFit } = setup();
    act(() => result.current.actions.fit.run());
    expect(onFit).toHaveBeenCalledTimes(1);
  });

  it("Cmd+F and Ctrl+F open Find and stop the browser's own find", () => {
    const { result } = setup();
    const meta = new KeyboardEvent("keydown", { key: "f", metaKey: true, cancelable: true });
    act(() => {
      window.dispatchEvent(meta);
    });
    expect(meta.defaultPrevented).toBe(true);
    expect(result.current.panels.find).toBe(true);

    act(() => result.current.closePanel("find"));
    act(() => {
      fireEvent.keyDown(window, { key: "F", ctrlKey: true });
    });
    expect(result.current.panels.find).toBe(true);
  });

  it("Ctrl+F opens Find with an Arabic keyboard on, where F types ب", () => {
    const { result } = setup();
    const key = { key: "ب", code: "KeyF", keyCode: 70, ctrlKey: true, cancelable: true };
    const e = new KeyboardEvent("keydown", key);
    act(() => {
      window.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(true);
    expect(result.current.panels.find).toBe(true);
  });

  it("Cmd+F while typing in a field is left to the field", () => {
    const { result } = setup();
    for (const el of [document.createElement("input"), document.createElement("textarea")]) {
      document.body.appendChild(el);
      act(() => {
        fireEvent.keyDown(el, { key: "f", metaKey: true });
      });
      el.remove();
    }
    expect(result.current.panels.find).toBe(false);
  });

  it("a plain F does nothing", () => {
    const { result } = setup();
    act(() => {
      fireEvent.keyDown(window, { key: "f" });
    });
    expect(result.current.panels.find).toBe(false);
  });

  it("stops listening for Cmd+F once unmounted", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = setup();
    unmount();
    expect(remove).toHaveBeenCalledWith("keydown", expect.any(Function));
    remove.mockRestore();
  });
});
