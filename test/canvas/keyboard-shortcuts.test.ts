import { describe, it, expect, vi } from "vitest";
import { defaultCanvasShortcuts, makeShortcutHandler } from "@/lib/whiteboard/keyboard";

/**
 * Regression: the zoom-in binding "Mod++" was dead. `normalize("Mod++")`
 * split on "+" and dropped the literal "+" key, producing "ctrl+" (empty
 * key) — a combo the keydown handler can never emit. So Ctrl/Cmd+"+" (and
 * the common Ctrl+Shift+"=" chord, which browsers report as the "+" key)
 * never zoomed in. normalize() now preserves a trailing "+" key.
 */

interface MockKey {
  key: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  /** Something earlier (a menu, dialog or panel) already handled it. */
  defaultPrevented?: boolean;
}

function press(handler: (e: KeyboardEvent) => void, k: MockKey) {
  handler({
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    defaultPrevented: false,
    ...k,
    target: null,
    preventDefault: () => {},
  } as unknown as KeyboardEvent);
}

describe("canvas keyboard shortcuts — zoom chords", () => {
  it("zooms in on Ctrl+=, Ctrl++ (numpad), and Ctrl+Shift+= (reported as '+')", () => {
    const zoomIn = vi.fn();
    const zoomOut = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ zoomIn, zoomOut }));

    press(handler, { key: "=", ctrlKey: true }); // Ctrl+=
    press(handler, { key: "+", ctrlKey: true }); // Ctrl + numpad "+"
    press(handler, { key: "+", ctrlKey: true, shiftKey: true }); // Ctrl+Shift+= → "+"
    expect(zoomIn).toHaveBeenCalledTimes(3);

    press(handler, { key: "-", ctrlKey: true }); // Ctrl+-
    expect(zoomOut).toHaveBeenCalledTimes(1);
    expect(zoomIn).toHaveBeenCalledTimes(3);
  });

  it("still routes ordinary bindings (no false matches from the '+' fix)", () => {
    const setTool = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ setTool }));
    press(handler, { key: "v" });
    expect(setTool).toHaveBeenCalledWith("select");
  });
});

describe("canvas keyboard shortcuts — Escape", () => {
  it("cancels on a fresh Escape", () => {
    const cancel = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
    press(handler, { key: "Escape" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("leaves an Escape alone that a menu, dialog or panel already handled", () => {
    // Closing the Export menu or the Share dialog used to clear the
    // selection on the same key press.
    const cancel = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
    press(handler, { key: "Escape", defaultPrevented: true });
    expect(cancel).not.toHaveBeenCalled();
  });

  it("still runs other bindings whatever their defaultPrevented", () => {
    // Only Escape stands down: a chord keeps working as before.
    const undo = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ undo }));
    press(handler, { key: "z", ctrlKey: true, defaultPrevented: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});

describe("canvas keyboard shortcuts — tool letters", () => {
  it("picks Diamond on D, Mind map on M, Timer on W and Vote on U", () => {
    const setTool = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ setTool }));
    for (const key of ["d", "m", "w", "u"]) press(handler, { key });
    expect(setTool.mock.calls.map((c) => c[0])).toEqual(["diamond", "mindMap", "timer", "voting"]);
  });

  it("keeps the armed tool on Q, and leaves Cmd+D to Duplicate", () => {
    const setTool = vi.fn();
    const toggleToolLock = vi.fn();
    const duplicate = vi.fn();
    const handler = makeShortcutHandler(
      defaultCanvasShortcuts({ setTool, toggleToolLock, duplicate })
    );
    press(handler, { key: "q" });
    expect(toggleToolLock).toHaveBeenCalledTimes(1);
    press(handler, { key: "d", ctrlKey: true });
    expect(duplicate).toHaveBeenCalledTimes(1);
    expect(setTool).not.toHaveBeenCalled();
  });
});
