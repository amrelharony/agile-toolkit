/**
 * The canvas's own key listeners with an Arabic keyboard on: a letter key
 * types an Arabic letter, and the shortcut printed as its Latin one still
 * works. The keymap itself is in keyboard-shortcuts.test.ts, and Ctrl+F in
 * use-board-actions.test.tsx.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import {
  useCardDetailShortcut,
  useFrameBookmarkShortcut,
} from "@/app/(tools)/canvas/hooks/use-contextual-shortcuts";
import { useCursorChatAndReactions } from "@/app/(tools)/canvas/hooks/use-cursor-chat-and-reactions";
import { useEditSessionStore } from "@/app/(tools)/canvas/hooks/use-edit-session";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import { STAMPS } from "@/lib/whiteboard/stamps";
import { cardFixture, frameFixture } from "./object-fixtures";

afterEach(() => {
  cleanup();
  useEditSessionStore.setState({ linkField: false });
});

const press = (el: Element | Window, key: string, code: string, more: KeyboardEventInit = {}) =>
  act(() => {
    const keyCode = code === "Slash" ? 191 : code.charCodeAt(3);
    fireEvent.keyDown(el, { key, code, keyCode, ...more });
  });

describe("the canvas's own shortcuts with an Arabic keyboard on", () => {
  it("Ctrl+Shift+B bookmarks a frame", () => {
    const toggle = vi.fn();
    const frame = frameFixture({ id: "f1" });
    renderHook(() =>
      useFrameBookmarkShortcut({
        selection: ["f1"],
        objectsById: new Map([["f1", frame]]),
        boardId: "b1",
        toggleFrameBookmark: toggle,
        logActivity: () => {},
        readOnly: false,
      })
    );
    press(window, "لآ", "KeyB", { ctrlKey: true, shiftKey: true });
    expect(toggle).toHaveBeenCalledWith("b1", "f1");
  });

  it("Ctrl+E opens a card's details", () => {
    const open = vi.fn();
    const card = cardFixture({ id: "c1" });
    renderHook(() =>
      useCardDetailShortcut({
        selection: ["c1"],
        objectsById: new Map([["c1", card]]),
        cardDetailId: null,
        setCardDetailId: open,
        readOnly: false,
      })
    );
    press(window, "ث", "KeyE", { ctrlKey: true });
    expect(open).toHaveBeenCalledWith("c1");
  });

  it("the / key opens cursor chat", () => {
    const board = document.body.appendChild(document.createElement("div"));
    const openChat = vi.fn();
    renderHook(() =>
      useCursorChatAndReactions({
        chatComposerScreen: null,
        setChatComposerScreen: openChat,
        lastPointerRef: { current: { x: 40, y: 60 } },
        publish: () => {},
        clientToWorld: (x, y) => ({ x, y }),
        viewportRef: { current: board },
      })
    );
    press(board, "ظ", "Slash");
    expect(openChat).toHaveBeenCalledWith({ x: 40, y: 60 });
    board.remove();
  });

  it("١ to ٦, as a Mac's Arabic keyboard types 1 to 6, are the reactions", () => {
    const board = document.body.appendChild(document.createElement("div"));
    const publish = vi.fn();
    renderHook(() =>
      useCursorChatAndReactions({
        chatComposerScreen: null,
        setChatComposerScreen: () => {},
        lastPointerRef: { current: { x: 40, y: 60 } },
        publish,
        clientToWorld: (x, y) => ({ x, y }),
        viewportRef: { current: board },
      })
    );
    const sent = () =>
      publish.mock.calls.map(([p]) => (p as { reaction: { emoji: string } }).reaction.emoji);
    for (const key of ["١", "٦", "٧", "٠"]) act(() => void fireEvent.keyDown(board, { key }));
    expect(sent()).toEqual([STAMPS[0].emoji, STAMPS[5].emoji]);
    board.remove();
  });

  it("Ctrl+K in a note asks for a link, and Search tools stays shut", async () => {
    const pageKeys = vi.fn();
    window.addEventListener("keydown", pageKeys);
    render(<TiptapInlineEditor initialText="Note" onCommit={() => {}} />);
    const field = await screen.findByRole("textbox", { name: "Edit text" });
    press(field, "ن", "KeyK", { ctrlKey: true });
    window.removeEventListener("keydown", pageKeys);
    expect(useEditSessionStore.getState().linkField).toBe(true);
    expect(pageKeys).not.toHaveBeenCalled();
  });
});
