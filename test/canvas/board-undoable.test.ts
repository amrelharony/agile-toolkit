import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A board change's Undo (lib/board-undoable): the app's toast, or on a
 * phone the board's own note over the dock, where a toast would stand on
 * what was just added.
 */

const undoable = vi.hoisted(() => vi.fn(() => "toast-1"));
vi.mock("@/lib/utils/undoable", () => ({ undoable }));

import { boardUndoable } from "@/app/(tools)/canvas/lib/board-undoable";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { FORCE_COMPACT_ATTR } from "@/lib/layout/breakpoints";

const phone = () => document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
const change = (label: string) => ({ label, apply: vi.fn(), revert: vi.fn() });

beforeEach(() => undoable.mockClear());
afterEach(() => {
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  dismissBoardNote();
});

describe("boardUndoable", () => {
  it("is the toast on a wider screen", () => {
    const added = change("Added Starfish");
    expect(boardUndoable(added)).toBe("toast-1");
    expect(undoable).toHaveBeenCalledWith(added);
    expect(getBoardNote()).toBeNull();
  });

  it("is the board's note on a phone, its button the Undo", async () => {
    phone();
    const added = change("Added Starfish");
    expect(boardUndoable(added)).toBeUndefined();
    await Promise.resolve();
    expect(added.apply).toHaveBeenCalledTimes(1);
    expect(undoable).not.toHaveBeenCalled();
    const note = getBoardNote()!;
    expect(note.text).toBe("Added Starfish");
    expect(note.action).toMatchObject({ label: "Undo", name: "Undo: Added Starfish" });
    note.action!.onClick();
    expect(added.revert).toHaveBeenCalledTimes(1);
  });

  it("keeps the toast on a phone for more than a note's two lines hold", () => {
    phone();
    const added = change(`Added ${"a very long name ".repeat(8)}`);
    expect(boardUndoable(added)).toBe("toast-1");
    expect(undoable).toHaveBeenCalledWith(added);
  });
});
