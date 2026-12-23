/**
 * useSelectionActions: what can be done with the selection, with the
 * labels, icons and keys every surface shows, and objectMenuGroups, the
 * one list the right-click and long-press menu and the bar's ⋯ read their
 * rows from. Each row runs the board's own shortcut handler.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  Copy,
  CopyPlus,
  Lock,
  LockOpen,
  SendToBack,
  Trash2,
} from "lucide-react";
import type { CanvasObjectActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import {
  availableGroups,
  selectionMenuOptions,
  objectMenuFacts,
  objectMenuGroups,
  useSelectionActions,
  type ObjectMenuFacts,
  type SelectionActionId,
} from "@/app/(tools)/canvas/hooks/use-selection-actions";
import {
  cardFixture,
  embedFixture,
  frameFixture,
  shapeFixture,
  stickyFixture,
  timerFixture,
} from "./object-fixtures";

afterEach(cleanup);

function boardActions(): CanvasObjectActions {
  return {
    deleteSelected: vi.fn(),
    duplicate: vi.fn(),
    copy: vi.fn(),
    bringToFront: vi.fn(),
    sendToBack: vi.fn(),
    toggleLock: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
  };
}

/** Every handler the board's edit API has. */
function fullActions(): Required<CanvasObjectActions> {
  return {
    ...boardActions(),
    selectAll: vi.fn(),
    cancel: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    group: vi.fn(),
    ungroup: vi.fn(),
    forwardOne: vi.fn(),
    backOne: vi.fn(),
    copyStyle: vi.fn(),
    pasteStyle: vi.fn(),
    zoomToSelection: vi.fn(),
    openLink: vi.fn(),
  } as Required<CanvasObjectActions>;
}

const facts = (over: Partial<ObjectMenuFacts> = {}): ObjectMenuFacts => ({
  readOnly: false,
  allLocked: false,
  canGroup: false,
  canUngroup: false,
  hasLink: false,
  ...over,
});

/** The groups as their rows' ids, a submenu's marked with its label. */
const EXPORT = { Export: ["exportPng", "exportPdf", "exportSvg"] };
const view = (f: ObjectMenuFacts) =>
  objectMenuGroups(f).map((g) => (g.submenu ? { [g.submenu.label]: g.ids } : g.ids));

describe("objectMenuGroups", () => {
  it("gives an editor the clipboard, style, Arrange ▸, Lock and Zoom, Delete apart", () => {
    expect(view(facts())).toEqual([
      ["cut", "copy", "paste", "duplicate"],
      ["copyStyle", "pasteStyle"],
      { Arrange: ["forwardOne", "backOne", "bringToFront", "sendToBack"] },
      ["toggleLock", "zoomToSelection"],
      EXPORT,
      ["delete"],
    ]);
  });

  it("adds Group or Ungroup, and Open link first", () => {
    const groups = view(facts({ canGroup: true, canUngroup: true, hasLink: true }));
    expect(groups[0]).toEqual(["openLink"]);
    expect(groups).toContainEqual(["group", "ungroup"]);
  });

  it("keeps a locked selection to what a lock doesn't stop", () => {
    const ids = objectMenuGroups(facts({ allLocked: true })).flatMap((g) => g.ids);
    expect(ids).not.toContain("cut");
    expect(ids).not.toContain("pasteStyle");
    expect(ids).not.toContain("delete");
    expect(ids).toEqual(expect.arrayContaining(["copy", "duplicate", "toggleLock"]));
  });

  it("puts Send to… for stickies and cards before Delete, a locked one's too", () => {
    expect(view(facts({ canSend: true })).slice(-2)).toEqual([["sendTo"], ["delete"]]);
    expect(view(facts({ canSend: true, allLocked: true })).slice(-1)).toEqual([["sendTo"]]);
    expect(view(facts({ canSend: true, readOnly: true })).flat()).not.toContain("sendTo");
  });

  it("gives frames their rows, New sticky colour ▸, and Delete with contents (PR 10)", () => {
    expect(view(facts({ frames: true }))).toEqual([
      ["cut", "copy", "paste", "duplicate"],
      ["copyStyle", "pasteStyle"],
      { Arrange: ["forwardOne", "backOne", "bringToFront", "sendToBack"] },
      ["toggleLock", "zoomToSelection"],
      ["moveFrameAlone", "tidyContents", "selectContents"],
      {
        "New sticky colour": [
          "stickyColorTool",
          "stickyColorYellow",
          "stickyColorCoral",
          "stickyColorLime",
          "stickyColorAqua",
          "stickyColorPink",
          "stickyColorLavender",
        ],
      },
      EXPORT,
      ["delete", "deleteWithContents"],
    ]);
    expect(view(facts({ frames: true, readOnly: true })).flat()).not.toContain("tidyContents");
    // A lock keeps its colour: no New sticky colour ▸ to pick from.
    const locked = objectMenuGroups(facts({ frames: true, allLocked: true })).map((g) => g.id);
    expect(locked).toContain("frame");
    expect(locked).not.toContain("frameStickyColor");
    const frame = frameFixture({ stickyColor: "#bef264" });
    expect(objectMenuFacts([frame], false).frames).toBe(true);
    expect(objectMenuFacts([frame, stickyFixture()], false).frames).toBe(false);
    expect(selectionMenuOptions([frame])).toEqual({
      frames: 1,
      stickyColor: "#bef264",
      frameId: frame.id,
    });
    expect(selectionMenuOptions([frame, frameFixture()])).toEqual({ frames: 2 });
    expect(selectionMenuOptions([stickyFixture()])).toEqual({ frames: 0 });
  });

  it("names a frame's Delete, and ticks its sticky colour", () => {
    const setFrameStickyColor = vi.fn();
    const { result } = renderHook(() =>
      useSelectionActions(
        { ...boardActions(), setFrameStickyColor },
        { allLocked: false, frames: 1, stickyColor: "" }
      )
    );
    expect(result.current.delete.label).toBe("Delete frame");
    expect(result.current.stickyColorTool).toMatchObject({ checked: true, available: true });
    expect(result.current.stickyColorLime).toMatchObject({
      label: "Lime",
      swatch: "#bef264",
      checked: false,
    });
    result.current.stickyColorLime.run();
    expect(setFrameStickyColor).toHaveBeenCalledWith("#bef264");
    result.current.stickyColorTool.run();
    expect(setFrameStickyColor).toHaveBeenLastCalledWith(null);
    // Not given: the rows aren't there.
    expect(result.current.tidyContents.available).toBe(false);
  });

  it("turns Move frame alone on and off for one unlocked frame, and says which it is", () => {
    const toggleFrameAlone = vi.fn();
    const actions = { ...boardActions(), toggleFrameAlone };
    const { result, rerender } = renderHook(
      ({ allLocked, frameId }: { allLocked: boolean; frameId?: string }) =>
        useSelectionActions(actions, { allLocked, frames: 1, frameId }),
      {
        initialProps: { allLocked: false, frameId: "f" } as {
          allLocked: boolean;
          frameId?: string;
        },
      }
    );
    expect(result.current.moveFrameAlone).toMatchObject({
      label: "Move frame alone",
      available: true,
      pressed: false,
    });
    result.current.moveFrameAlone.run();
    expect(toggleFrameAlone).toHaveBeenCalledTimes(1);
    act(() => useBoardChromeStore.getState().setFrameAloneId("f"));
    expect(result.current.moveFrameAlone.pressed).toBe(true);
    // A locked frame doesn't move; several frames have no one to name.
    rerender({ allLocked: true, frameId: "f" });
    expect(result.current.moveFrameAlone.available).toBe(false);
    rerender({ allLocked: false, frameId: undefined });
    expect(result.current.moveFrameAlone).toMatchObject({ available: false, pressed: false });
    act(() => useBoardChromeStore.getState().setFrameAloneId(null));
  });

  it("gives a viewer or a commenter only what changes nothing", () => {
    expect(view(facts({ readOnly: true }))).toEqual([["copy"], ["zoomToSelection"], EXPORT]);
    expect(view(facts({ readOnly: true, hasLink: true }))[0]).toEqual(["openLink"]);
  });

  it("gives one timer Pin to header, after Lock (before Delete), an editor's and a viewer's (PR 14: the board decides who)", () => {
    expect(objectMenuFacts([timerFixture()], false).timer).toBe(true);
    expect(objectMenuFacts([timerFixture(), timerFixture({ id: "t2" })], false).timer).toBe(false);
    expect(view(facts({ timer: true })).slice(-4)).toEqual([
      ["toggleLock", "zoomToSelection"],
      ["pinTimer"],
      EXPORT,
      ["delete"],
    ]);
    expect(view(facts({ readOnly: true, timer: true }))).toEqual([
      ["copy"],
      ["zoomToSelection"],
      EXPORT,
      ["pinTimer"],
    ]);
  });

  it("reads its facts from the selection", () => {
    const a = stickyFixture({ groupId: "g1" });
    const b = shapeFixture("rect", { locked: true });
    expect(objectMenuFacts([a, b], false)).toEqual({
      readOnly: false,
      allLocked: false,
      canGroup: true,
      canUngroup: true,
      hasLink: false,
      // A sticky: Send to… takes it.
      canSend: true,
      frames: false,
      // Two things: a comment is on one.
      comment: false,
      // Not one timer: no Pin to header (PR 14).
      timer: false,
      // One sticky and a shape: no Dot vote… (PR 15), which takes two.
      dotVote: false,
      // Each has a box a stamp goes on.
      stamps: true,
      // Not one picture: no Crop.
      crop: false,
    });
    expect(objectMenuFacts([a, { ...a, id: "a2" }], false).dotVote).toBe(true);
    expect(objectMenuFacts([b], false).canSend).toBe(false);
    expect(objectMenuFacts([a], true).canSend).toBe(false);
    // Two of one group already: nothing more to group.
    expect(objectMenuFacts([a, { ...a, id: "a2" }], false).canGroup).toBe(false);
    expect(objectMenuFacts([b], true)).toMatchObject({ readOnly: true, allLocked: true });
    // One link card or one embed with a web address.
    expect(objectMenuFacts([cardFixture({ description: "https://x.test/a" })], false).hasLink).toBe(
      true
    );
    expect(objectMenuFacts([embedFixture({ src: "https://x.test/v" })], false).hasLink).toBe(true);
    expect(
      objectMenuFacts([cardFixture({ description: "javascript:alert(1)" })], false).hasLink
    ).toBe(false);
  });

  it("leaves out a row the board gave no handler for, and a group left empty", () => {
    const { result } = renderHook(() => useSelectionActions(boardActions(), { allLocked: false }));
    const left = availableGroups(objectMenuGroups(facts()), result.current);
    expect(left.map((g) => g.ids)).toEqual([
      ["copy", "duplicate"],
      ["bringToFront", "sendToBack"],
      ["toggleLock"],
      ["delete"],
    ]);
  });
});

describe("useSelectionActions", () => {
  it("labels, icons and keys for every surface", () => {
    const { result } = renderHook(() => useSelectionActions(fullActions(), { allLocked: false }));
    const ids: SelectionActionId[] = [
      "duplicate",
      "copy",
      "forwardOne",
      "backOne",
      "bringToFront",
      "sendToBack",
      "toggleLock",
      "delete",
    ];
    expect(
      ids.map((id) => {
        const a = result.current[id];
        return [a.id, a.label, a.icon, a.destructive, a.shortcut ?? null];
      })
    ).toEqual([
      ["duplicate", "Duplicate", CopyPlus, false, "Ctrl+D"],
      ["copy", "Copy", Copy, false, "Ctrl+C"],
      ["forwardOne", "Bring forward", ArrowUp, false, null],
      ["backOne", "Send backward", ArrowDown, false, null],
      ["bringToFront", "Bring to front", BringToFront, false, "Ctrl+]"],
      ["sendToBack", "Send to back", SendToBack, false, "Ctrl+["],
      ["toggleLock", "Lock", Lock, false, "Ctrl+L"],
      ["delete", "Delete", Trash2, true, "Del"],
    ]);
    expect(result.current.copyStyle.shortcut).toBe("Ctrl+Alt+C");
    expect(result.current.zoomToSelection.shortcut).toBe("Shift+2");
    expect(result.current.ungroup.ariaKeys).toBe("Control+Shift+G");
  });

  it("reads Paste here, and pastes there, with a point", () => {
    const actions = fullActions();
    const at = { x: 40, y: 60 };
    const { result } = renderHook(() =>
      useSelectionActions(actions, { allLocked: false, pasteAt: at })
    );
    expect(result.current.paste.label).toBe("Paste here");
    result.current.paste.run();
    expect(actions.paste).toHaveBeenCalledWith(at);
  });

  it("the lock action reads Unlock when everything selected is locked", () => {
    const { result, rerender } = renderHook(
      ({ allLocked }: { allLocked: boolean }) => useSelectionActions(boardActions(), { allLocked }),
      { initialProps: { allLocked: true } }
    );
    expect(result.current.toggleLock.label).toBe("Unlock");
    expect(result.current.toggleLock.icon).toBe(LockOpen);
    rerender({ allLocked: false });
    expect(result.current.toggleLock.label).toBe("Lock");
    expect(result.current.toggleLock.icon).toBe(Lock);
  });

  it("each action runs the board's own handler, the one its key runs", () => {
    const actions = fullActions();
    const { result } = renderHook(() => useSelectionActions(actions, { allLocked: false }));
    const handlerFor: Partial<Record<SelectionActionId, keyof CanvasObjectActions>> = {
      duplicate: "duplicate",
      copy: "copy",
      cut: "cut",
      copyStyle: "copyStyle",
      pasteStyle: "pasteStyle",
      group: "group",
      ungroup: "ungroup",
      forwardOne: "forwardOne",
      backOne: "backOne",
      bringToFront: "bringToFront",
      sendToBack: "sendToBack",
      toggleLock: "toggleLock",
      zoomToSelection: "zoomToSelection",
      openLink: "openLink",
      delete: "deleteSelected",
    };
    for (const [id, handler] of Object.entries(handlerFor)) {
      const action = result.current[id as SelectionActionId];
      expect(action.available).toBe(true);
      action.run();
      expect(actions[handler!]).toHaveBeenCalledTimes(1);
    }
    expect(actions.undo).not.toHaveBeenCalled();
    expect(actions.redo).not.toHaveBeenCalled();
  });

  it("keeps the same items across renders while its inputs hold", () => {
    const actions = boardActions();
    const { result, rerender } = renderHook(() =>
      useSelectionActions(actions, { allLocked: false })
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
