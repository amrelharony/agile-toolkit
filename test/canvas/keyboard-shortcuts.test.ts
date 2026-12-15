import { describe, it, expect, vi } from "vitest";
import {
  ariaKeyShortcuts,
  canvasShortcutKeys,
  defaultCanvasShortcuts,
  makeShortcutHandler,
  shortcutLabel,
} from "@/lib/whiteboard/keyboard";

/**
 * Regression: the zoom-in binding "Mod++" was dead. `normalize("Mod++")`
 * split on "+" and dropped the literal "+" key, producing "ctrl+" (empty
 * key) — a combo the keydown handler can never emit. So Ctrl/Cmd+"+" (and
 * the common Ctrl+Shift+"=" chord, which browsers report as the "+" key)
 * never zoomed in. normalize() now preserves a trailing "+" key.
 */

interface MockKey {
  key: string;
  /** The key's place on the keyboard ("Digit2", "KeyC"). */
  code?: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  /** Something earlier (a menu, dialog or panel) already handled it. */
  defaultPrevented?: boolean;
}

/** Presses `k`; whether the handler took it from the browser (preventDefault). */
function press(handler: (e: KeyboardEvent) => void, k: MockKey): boolean {
  let prevented = false;
  handler({
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    defaultPrevented: false,
    ...k,
    target: null,
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as KeyboardEvent);
  return prevented;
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

describe("canvas keyboard shortcuts — the object menu's keys", () => {
  it("binds ?, Shift+2, the style chords, F6 and Alt+F10, Shift+F10 and Menu", () => {
    const actions = {
      showShortcuts: vi.fn(),
      zoomToSelection: vi.fn(),
      copyStyle: vi.fn(),
      pasteStyle: vi.fn(),
      focusBar: vi.fn(() => true),
      openMenu: vi.fn(),
    };
    const handler = makeShortcutHandler(defaultCanvasShortcuts(actions));
    // "?" comes with the Shift that typed it, or without on some layouts.
    press(handler, { key: "?", shiftKey: true });
    press(handler, { key: "?" });
    expect(actions.showShortcuts).toHaveBeenCalledTimes(2);
    press(handler, { key: "@", shiftKey: true, code: "Digit2" });
    expect(actions.zoomToSelection).toHaveBeenCalledTimes(1);
    press(handler, { key: "c", ctrlKey: true, altKey: true });
    press(handler, { key: "v", ctrlKey: true, altKey: true });
    expect(actions.copyStyle).toHaveBeenCalledTimes(1);
    expect(actions.pasteStyle).toHaveBeenCalledTimes(1);
    press(handler, { key: "F6" });
    press(handler, { key: "F10", altKey: true });
    expect(actions.focusBar).toHaveBeenCalledTimes(2);
    press(handler, { key: "F10", shiftKey: true });
    press(handler, { key: "ContextMenu" });
    expect(actions.openMenu).toHaveBeenCalledTimes(2);
  });

  it("reads a key by its place when its character matches nothing", () => {
    // A Mac's Option+C types "ç"; Shift+2 types '"' on a UK layout.
    const copyStyle = vi.fn();
    const zoomToSelection = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ copyStyle, zoomToSelection }));
    press(handler, { key: "ç", ctrlKey: true, altKey: true, code: "KeyC" });
    press(handler, { key: '"', shiftKey: true, code: "Digit2" });
    expect(copyStyle).toHaveBeenCalledTimes(1);
    expect(zoomToSelection).toHaveBeenCalledTimes(1);
    // Without Alt a letter is its character: "c" isn't read from KeyC.
    // ("j" is a letter no tool takes; "x" is the Laser's since PR 12.)
    const setTool = vi.fn();
    const tools = makeShortcutHandler(defaultCanvasShortcuts({ setTool }));
    press(tools, { key: "j", code: "KeyC" });
    expect(setTool).not.toHaveBeenCalled();
  });

  it("leaves the key to the browser when the handler had nothing to do", () => {
    const focusBar = vi.fn(() => false);
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ focusBar }));
    expect(press(handler, { key: "F6" })).toBe(false);
    expect(focusBar).toHaveBeenCalledTimes(1);
    const took = makeShortcutHandler(defaultCanvasShortcuts({ focusBar: () => true }));
    expect(press(took, { key: "F6" })).toBe(true);
  });
});

describe("shortcutLabel and ariaKeyShortcuts", () => {
  it("print a binding as each platform's menus do", () => {
    expect(shortcutLabel("Mod+Shift+g", false)).toBe("Ctrl+Shift+G");
    expect(shortcutLabel("Mod+Shift+g", true)).toBe("⇧⌘G");
    expect(shortcutLabel("Mod+Alt+c", true)).toBe("⌥⌘C");
    expect(shortcutLabel("Mod++", false)).toBe("Ctrl++");
    expect(shortcutLabel("Delete", false)).toBe("Del");
    expect(shortcutLabel("Shift+2", false)).toBe("Shift+2");
    expect(shortcutLabel("ContextMenu", false)).toBe("Menu");
  });

  it("names it for a screen reader", () => {
    expect(ariaKeyShortcuts("Mod+d", false)).toBe("Control+D");
    expect(ariaKeyShortcuts("Mod+d", true)).toBe("Meta+D");
    expect(ariaKeyShortcuts("Mod+Shift+g", false)).toBe("Control+Shift+G");
    expect(ariaKeyShortcuts("Delete", false)).toBe("Delete");
  });
});

describe("canvasShortcutKeys", () => {
  it("reads every key the keymap binds, by what it runs", () => {
    const keys = canvasShortcutKeys();
    expect(keys.get("tool:sticky")).toEqual(["n"]);
    expect(keys.get("copy")).toEqual(["Mod+c"]);
    expect(keys.get("deleteSelected")).toEqual(["Delete", "Backspace"]);
    expect(keys.get("zoomToSelection")).toEqual(["Shift+2"]);
    expect(keys.get("showShortcuts")).toEqual(["?", "Shift+?"]);
    expect(keys.get("zoomIn")).toHaveLength(4);
  });
});
