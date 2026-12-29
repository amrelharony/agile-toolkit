import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * The template gallery (components/template-gallery): its category filter
 * shows the built-ins, a template goes beside the board's content as one
 * step Cmd+Z takes back, with an "Added … · Undo" toast and a fit to it,
 * and a phone gets one column of 44 px targets. Thumbnails come from each
 * template's own objects. A saved template can be renamed and deleted, the
 * delete with an Undo that touches nothing else.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(
    vi.fn<(message: unknown, opts?: unknown) => string>(() => "t"),
    {
      dismiss: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      message: vi.fn(),
    }
  )
);
const spies = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: spies.log, toolRunId: "test" }),
}));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { TEMPLATE_CATEGORIES, templateBounds } from "@/lib/whiteboard/templates";
import { ALL_TEMPLATES, getTemplate, templatesIn } from "@/lib/whiteboard/template-pack";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { DIALOG_MAX_H, HEADER_END } from "@/app/(tools)/canvas/components/board-dialog-frame";
import { TemplateGallery } from "@/app/(tools)/canvas/components/template-gallery";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import { setCanvasAuthorForTest } from "@/app/(tools)/canvas/lib/canvas-author";
import {
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import { stickyFixture, timerFixture, votingFixture } from "./object-fixtures";

const BOARD = "b1";

const boardObjects = (): WhiteboardObject[] =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);

/** The latest toast's label and its Undo. */
function lastToast(): { label: unknown; undo: () => void } {
  const call = toastSpy.mock.calls.at(-1);
  const opts = call?.[1] as { action?: { label: string; onClick: () => void } } | undefined;
  if (!opts?.action || opts.action.label !== "Undo") throw new Error("no Undo toast");
  return { label: call?.[0], undo: opts.action.onClick };
}

const pickCategory = (value: string) =>
  fireEvent.change(screen.getByLabelText("Filter by category"), { target: { value } });

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  toastSpy.mockClear();
  spies.log.mockClear();
  setCanvasAuthorForTest(null);
});

afterEach(() => {
  window.localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
});

describe("the category filter", () => {
  it("shows each category's built-in templates, and only them", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    for (const { id, label } of TEMPLATE_CATEGORIES) {
      pickCategory(id);
      const section = screen.getByRole("region", { name: label });
      const names = within(section)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"));
      expect(names, id).toEqual(templatesIn(id).map((t) => t.name));
      // Nothing from another category.
      expect(screen.getAllByRole("region").filter((r) => r !== section).length).toBe(
        id === "planning" ? 1 : 0
      );
    }
  });

  it("shows every category under All, and counts each in the filter", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    for (const { id, label } of TEMPLATE_CATEGORIES) {
      expect(screen.getByRole("heading", { name: label })).toBeTruthy();
      expect(
        screen.getByRole("option", { name: `${label} (${templatesIn(id).length})` })
      ).toBeTruthy();
    }
    expect(screen.getByRole("option", { name: `All (${ALL_TEMPLATES.length})` })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Custom (0)" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Starfish" })).toHaveLength(1);
  });

  it("finds a category's templates by its name in the search", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "retro" } });
    expect(screen.getByRole("button", { name: "Sailboat" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Swimlane" })).toBeNull();
    // The longer word finds the whole category too, not only the
    // descriptions that happen to hold it.
    fireEvent.change(screen.getByLabelText("Search templates"), {
      target: { value: "Retrospective" },
    });
    const retro = screen.getByRole("region", { name: "Retro" });
    expect(within(retro).getAllByRole("button")).toHaveLength(templatesIn("retro").length);
    expect(screen.getByRole("button", { name: "Mad / Sad / Glad / Action" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Swimlane" })).toBeNull();
  });

  it("says so when Custom has nothing to show, rather than an empty heading", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    pickCategory("custom");
    expect(screen.queryByRole("region", { name: "Custom" })).toBeNull();
    expect(screen.getByText(/No saved templates yet/)).toBeTruthy();
    // A saved one that the search doesn't match.
    act(() =>
      useWorkspaceStore.getState().upsertWhiteboardSavedTemplate({
        id: "wbt_1",
        name: "Team ritual",
        objects: [stickyFixture({ id: "s", boardId: "" })],
        createdAt: "2026-12-01T00:00:00.000Z",
      })
    );
    fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "zzz" } });
    expect(screen.queryByRole("region", { name: "Custom" })).toBeNull();
    expect(screen.getByText("No templates match your search.")).toBeTruthy();
  });

  it("files a saved template under its category and under Custom", () => {
    const ws = useWorkspaceStore.getState();
    ws.upsertWhiteboardSavedTemplate({
      id: "wbt_1",
      name: "Our strategy wall",
      category: "strategy",
      objects: [stickyFixture({ id: "s", boardId: "" })],
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    ws.upsertWhiteboardSavedTemplate({
      id: "wbt_2",
      name: "Team ritual",
      category: "custom",
      objects: [stickyFixture({ id: "t", boardId: "" })],
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    // All: the old Strategy one under Discovery, the uncategorised one as Custom.
    const discovery = screen.getByRole("region", { name: "Discovery" });
    expect(
      within(discovery).getByRole("button", { name: "Our strategy wall (custom)" })
    ).toBeTruthy();
    const custom = screen.getByRole("region", { name: "Custom" });
    expect(
      within(custom)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual(["Team ritual (custom)", "Rename Team ritual", "Delete Team ritual"]);
    pickCategory("custom");
    expect(screen.getByRole("button", { name: "Our strategy wall (custom)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Team ritual (custom)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Starfish" })).toBeNull();
    pickCategory("retro");
    expect(screen.queryByRole("button", { name: "Team ritual (custom)" })).toBeNull();
  });
});

describe("applying a template", () => {
  it("adds it beside the content, as one step Cmd+Z takes back, and fits the view to it", () => {
    setCanvasAuthorForTest({ id: "u1", name: "Sam" });
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([
        stickyFixture({ id: "s1", boardId: BOARD, x: 0, y: 40, w: 200, h: 100, z: 3 }),
      ]);
    const undoRef: { current: (() => void) | null } = { current: null };
    function Canvas() {
      const { pushSnapshot, undo } = useCanvasUndoStack(BOARD);
      undoRef.current = undo;
      // An earlier edit on the canvas, with its own step.
      return (
        <button
          type="button"
          onClick={() => {
            pushSnapshot();
            useWorkspaceStore.getState().upsertWhiteboardObjects([
              stickyFixture({
                id: "s1",
                boardId: BOARD,
                x: 0,
                y: 40,
                w: 200,
                h: 100,
                z: 3,
                color: "#a5f3fc",
                version: 2,
              }),
            ]);
          }}
        >
          Edit
        </button>
      );
    }
    const onClose = vi.fn();
    const onApplied = vi.fn();
    render(
      <>
        <Canvas />
        <TemplateGallery boardId={BOARD} onClose={onClose} onApplied={onApplied} />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    // One click, content or not: it goes beside, so there's nothing to confirm.
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));

    const added = boardObjects().filter((o) => o.id !== "s1");
    expect(added).toHaveLength(getTemplate("retro-starfish")!.build().length);
    const box = templateBounds(added)!;
    // To the right of the sticky, level with its top (livePlacement).
    expect({ x: box.x, y: box.y }).toEqual({ x: 320, y: 40 });
    for (const o of added) {
      expect(o.z).toBeGreaterThan(3);
      expect(o).toMatchObject({ version: 1, createdBy: "u1", createdByName: "Sam" });
    }
    expect(onApplied).toHaveBeenCalledWith(box);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(lastToast().label).toBe("Added Starfish");
    expect(spies.log).toHaveBeenCalledWith("template_applied", {
      template: "retro-starfish",
      count: added.length,
    });

    // Cmd+Z takes back the template alone: the earlier edit stays.
    act(() => undoRef.current?.());
    expect(boardObjects().map((o) => o.id)).toEqual(["s1"]);
    expect(boardObjects()[0]).toMatchObject({ color: "#a5f3fc" });
  });

  /** The gallery over an open canvas: its stack's push and undo, for edits around the apply. */
  function renderOverCanvas() {
    const stack: {
      push: () => void;
      undo: () => void;
    } = { push: () => {}, undo: () => {} };
    function Canvas() {
      const { pushSnapshot, undo } = useCanvasUndoStack(BOARD);
      stack.push = () => pushSnapshot();
      stack.undo = undo;
      return null;
    }
    render(
      <>
        <Canvas />
        <TemplateGallery boardId={BOARD} onClose={() => {}} />
      </>
    );
    return stack;
  }

  /** An edit on the canvas, with its own step: `id` moved to `x`. */
  function moveOnCanvas(stack: { push: () => void }, id: string, x: number) {
    act(() => {
      stack.push();
      const o = boardObjects().find((b) => b.id === id)!;
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObjects([{ ...o, x, version: o.version + 1 } as WhiteboardObject]);
    });
  }

  it("takes the template off the stack with its toast's Undo, so Cmd+Z then takes back the edit before", () => {
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([stickyFixture({ id: "s1", boardId: BOARD, x: 0, y: 0 })]);
    const stack = renderOverCanvas();
    moveOnCanvas(stack, "s1", 500);
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    act(() => lastToast().undo());
    expect(boardObjects().map((o) => o.id)).toEqual(["s1"]);
    // The first Cmd+Z after it is the move's, not an empty step's.
    act(() => stack.undo());
    expect(boardObjects().map((o) => [o.id, o.x])).toEqual([["s1", 0]]);
  });

  it("leaves the template to Cmd+Z once a later edit is on top, so it never comes back", () => {
    const stack = renderOverCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    const added = boardObjects().map((o) => o.id);
    const note = boardObjects().find((o) => o.type === "sticky")!;
    moveOnCanvas(stack, note.id, note.x + 300);
    // Cmd+Z would take back the move first, from a step that holds the
    // template: the toast's Undo leaves it, as the canvas's own toasts do.
    act(() => lastToast().undo());
    expect(boardObjects().map((o) => o.id)).toEqual(added);
    act(() => stack.undo());
    expect(boardObjects().find((o) => o.id === note.id)?.x).toBe(note.x);
    act(() => stack.undo());
    expect(boardObjects()).toEqual([]);
  });

  /**
   * The gallery under a canvas that can move to another board (the board
   * switcher), its stack's push and undo for edits on it, and a way to
   * close the canvas.
   */
  function renderUnderSwitchingCanvas() {
    const stack: { push: () => void; undo: () => void } = { push: () => {}, undo: () => {} };
    function Canvas({ board }: { board: string }) {
      const { pushSnapshot, undo } = useCanvasUndoStack(board);
      stack.push = () => pushSnapshot();
      stack.undo = undo;
      return null;
    }
    const view = (canvas: string | null) => (
      <>
        {canvas && <Canvas board={canvas} />}
        <TemplateGallery boardId={BOARD} onClose={() => {}} />
      </>
    );
    const { rerender } = render(view(BOARD));
    return { stack, showBoard: (canvas: string | null) => rerender(view(canvas)) };
  }

  it("still takes the template back from its toast once the canvas has moved to another board", () => {
    const { showBoard } = renderUnderSwitchingCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    expect(boardObjects().length).toBeGreaterThan(0);
    // The wrong board: the canvas moves on, and its stack, the step with it.
    showBoard("b2");
    act(() => lastToast().undo());
    expect(boardObjects()).toEqual([]);
  });

  it("still takes the template back from its toast once the canvas has closed", () => {
    const { showBoard } = renderUnderSwitchingCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    showBoard(null);
    act(() => lastToast().undo());
    expect(boardObjects()).toEqual([]);
  });

  it("still takes the template back from its toast on the board's canvas opened again", () => {
    const { stack, showBoard } = renderUnderSwitchingCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    showBoard("b2");
    showBoard(BOARD);
    // A new stack, empty: no Cmd+Z can take the template away now.
    act(() => lastToast().undo());
    expect(boardObjects()).toEqual([]);
    act(() => stack.undo());
    expect(boardObjects()).toEqual([]);
  });

  it("leaves the template to the reopened canvas's Cmd+Z once an edit there is on top", () => {
    const { stack, showBoard } = renderUnderSwitchingCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    const added = boardObjects().map((o) => o.id);
    const note = boardObjects().find((o) => o.type === "sticky")!;
    showBoard("b2");
    showBoard(BOARD);
    moveOnCanvas(stack, note.id, note.x + 300);
    // The move's step holds the template: taken away now, its Cmd+Z would
    // bring it back for everyone.
    act(() => lastToast().undo());
    expect(boardObjects().map((o) => o.id)).toEqual(added);
  });

  it("takes the template back from the toast's Undo", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Sprint goal" }));
    expect(boardObjects().length).toBeGreaterThan(0);
    // An empty board: it starts where a live board would, at 80, 80.
    expect(templateBounds(boardObjects())).toMatchObject({ x: 80, y: 80 });
    const { label, undo } = lastToast();
    expect(label).toBe("Added Sprint goal");
    act(() => undo());
    expect(boardObjects()).toEqual([]);
  });

  it("places a saved template beside the content too, as new objects", () => {
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([
        stickyFixture({ id: "s1", boardId: BOARD, x: 0, y: 0, w: 200, h: 100, z: 1 }),
      ]);
    useWorkspaceStore.getState().upsertWhiteboardSavedTemplate({
      id: "wbt_1",
      name: "Our wall",
      objects: [
        stickyFixture({ id: "a", boardId: "", x: 500, y: 500, w: 200, h: 100, z: 1 }),
        stickyFixture({ id: "b", boardId: "", x: 800, y: 520, w: 200, h: 100, z: 2 }),
      ],
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    const onApplied = vi.fn();
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} onApplied={onApplied} />);
    fireEvent.click(screen.getByRole("button", { name: "Our wall (custom)" }));
    const added = boardObjects().filter((o) => o.id !== "s1");
    expect(added.map((o) => [o.x, o.y])).toEqual([
      [320, 0],
      [620, 20],
    ]);
    expect(added.some((o) => o.id === "a" || o.id === "b")).toBe(false);
    expect(onApplied).toHaveBeenCalledWith({ x: 320, y: 0, w: 500, h: 120 });
    expect(lastToast().label).toBe("Added Our wall");
  });

  it("brings a saved template's timer back stopped at its length, and its vote with no votes in", () => {
    useWorkspaceStore.getState().upsertWhiteboardSavedTemplate({
      id: "wbt_2",
      name: "Retro kit",
      objects: [
        // Saved mid-session: a timer that was running a week ago, and a
        // vote with the last retro's votes, revealed.
        timerFixture({
          id: "t",
          boardId: "",
          durationSec: 300,
          running: true,
          startedAt: Date.parse("2026-12-01T10:00:00.000Z"),
          remainingSec: 300,
        }),
        votingFixture({
          id: "v",
          boardId: "",
          votes: { u1: "3", u2: "5" },
          revealed: true,
          round: 4,
        }),
      ],
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Retro kit (custom)" }));
    const timer = boardObjects().find((o) => o.type === "timer");
    expect(timer).toMatchObject({ durationSec: 300, running: false, remainingSec: 300 });
    expect(timer && "startedAt" in timer).toBe(false);
    const vote = boardObjects().find((o) => o.type === "voting");
    expect(vote).toMatchObject({ votes: {}, revealed: false });
    // A new vote's first round, not the saved board's fifth.
    expect(vote && "round" in vote).toBe(false);
    // The saved template itself is left as it was.
    const saved = useWorkspaceStore.getState().whiteboardSavedTemplates?.[0];
    expect(saved?.objects.find((o) => o.id === "v")).toMatchObject({ revealed: true });
  });
});

describe("a saved template's Rename and Delete", () => {
  const saved = () => useWorkspaceStore.getState().whiteboardSavedTemplates ?? [];
  const names = () => saved().map((t) => t.name);
  const template = (id: string, name: string, description = `About ${name}`) => ({
    id,
    name,
    description,
    objects: [stickyFixture({ id: `${id}-s`, boardId: "" })],
    createdAt: "2026-12-01T00:00:00.000Z",
  });
  const save = (id: string, name: string, description?: string) =>
    useWorkspaceStore.getState().upsertWhiteboardSavedTemplate(template(id, name, description));

  beforeEach(() => {
    save("t1", "Standup wall");
    save("t2", "Team ritual");
    save("t3", "Roadmap");
  });

  const rename = (from: string) => {
    fireEvent.click(screen.getByRole("button", { name: `Rename ${from}` }));
    return screen.getByRole("textbox", { name: "Template name" });
  };

  it("renames it from its card, and gives focus back to the pencil", () => {
    const onClose = vi.fn();
    render(<TemplateGallery boardId={BOARD} onClose={onClose} />);
    const field = rename("Team ritual");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "  Friday ritual " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(names()).toEqual(["Standup wall", "Friday ritual", "Roadmap"]);
    expect(saved()[1]).toEqual({ ...template("t2", "Team ritual"), name: "Friday ritual" });
    expect(screen.getByRole("button", { name: "Friday ritual (custom)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rename Friday ritual" })).toHaveFocus();
    // Nothing was added to the board, and the gallery is still open.
    expect(boardObjects()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps the name on Escape, which leaves the gallery open", () => {
    const onClose = vi.fn();
    render(<TemplateGallery boardId={BOARD} onClose={onClose} />);
    const field = rename("Team ritual");
    fireEvent.change(field, { target: { value: "Something else" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(names()).toEqual(["Standup wall", "Team ritual", "Roadmap"]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("writes the name alone, over what another tab saved meanwhile", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const field = rename("Team ritual");
    act(() => {
      save("t2", "Team ritual", "Changed there");
      save("t4", "Added there");
    });
    fireEvent.change(field, { target: { value: "Friday ritual" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(saved()[1]).toMatchObject({ name: "Friday ritual", description: "Changed there" });
    expect(names()).toEqual(["Standup wall", "Friday ritual", "Roadmap", "Added there"]);
  });

  it("doesn't bring back one deleted in another tab while it was being renamed", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const field = rename("Team ritual");
    fireEvent.change(field, { target: { value: "Friday ritual" } });
    act(() => useWorkspaceStore.getState().removeWhiteboardSavedTemplate("t2"));
    expect(screen.queryByRole("textbox", { name: "Template name" })).toBeNull();
    expect(names()).toEqual(["Standup wall", "Roadmap"]);
  });

  it("deletes it with an Undo that puts back that one, where it was, and nothing else", async () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Team ritual" }));
    expect(names()).toEqual(["Standup wall", "Roadmap"]);
    expect(lastToast().label).toBe("Deleted “Team ritual”");
    // Focus stays in the gallery, on the card beside it.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Roadmap (custom)" })).toHaveFocus()
    );
    // Later changes, here or in another tab, stay.
    act(() => {
      save("t3", "Roadmap 2027");
      useWorkspaceStore.getState().removeWhiteboardSavedTemplate("t1");
      save("t4", "Added there");
    });
    act(() => lastToast().undo());
    expect(names()).toEqual(["Team ritual", "Roadmap 2027", "Added there"]);
    expect(saved()[0]).toEqual(template("t2", "Team ritual"));
  });

  it("keeps a phone on Custom when its last one goes, with focus on the chip", async () => {
    window.localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const chips = within(screen.getByRole("group", { name: "Category" }));
    fireEvent.click(chips.getByRole("button", { name: "Custom" }));
    for (const name of ["Standup wall", "Team ritual", "Roadmap"]) {
      fireEvent.click(screen.getByRole("button", { name: `Delete ${name}` }));
    }
    expect(screen.getByText(/No saved templates yet/)).toBeTruthy();
    const custom = chips.getByRole("button", { name: "Custom" });
    expect(custom).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(custom).toHaveFocus());
    act(() => lastToast().undo());
    expect(screen.getByRole("button", { name: "Roadmap (custom)" })).toBeTruthy();
  });

  it("lets Tab walk to a toast's Undo, though the dialog keeps focus otherwise", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const toasts = document.createElement("ol");
    toasts.setAttribute("data-sonner-toaster", "true");
    toasts.tabIndex = -1;
    const outside = document.createElement("button");
    document.body.append(toasts, outside);
    // Alt+T puts focus on the list of toasts.
    toasts.focus();
    expect(fireEvent.keyDown(toasts, { key: "Tab" })).toBe(true);
    outside.focus();
    expect(fireEvent.keyDown(outside, { key: "Tab" })).toBe(false);
    toasts.remove();
    outside.remove();
  });
});

describe("a template's board settings (Show who wrote stickies)", () => {
  // The owner's board, its session open (WhiteboardCanvas's host does this).
  beforeEach(() => openBoardSession({ boardId: BOARD, selfId: "me", anchorOwnerId: "me" }));
  afterEach(() => closeBoardSession(BOARD));

  const showAuthors = () => useBoardSessionStore.getState().session?.settings.showAuthors;

  /** The gallery over the board's canvas: its Cmd+Z and Cmd+Shift+Z. */
  function overCanvas() {
    const stack = { undo: () => {}, redo: () => {} };
    function Canvas() {
      const { undo, redo } = useCanvasUndoStack(BOARD);
      stack.undo = () => void undo();
      stack.redo = () => void redo();
      return null;
    }
    render(
      <>
        <Canvas />
        <TemplateGallery boardId={BOARD} onClose={() => {}} />
      </>
    );
    return stack;
  }

  it("a retro on an empty board turns authors off, and its Cmd+Z and redo take that with it", () => {
    const stack = overCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    expect(getTemplate("retro-starfish")?.defaults).toEqual({ showAuthors: false });
    expect(showAuthors()).toBe(false);
    act(() => stack.undo());
    expect(boardObjects()).toEqual([]);
    // Unset again: on, as every board starts, for the next template to set.
    expect(showAuthors()).toBeUndefined();
    act(() => stack.redo());
    expect(showAuthors()).toBe(false);
  });

  it("its toast's Undo takes the setting back too, and a planning template then leaves it unset", () => {
    overCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    act(() => lastToast().undo());
    expect(boardObjects()).toEqual([]);
    expect(showAuthors()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Sprint goal" }));
    expect(boardObjects().length).toBeGreaterThan(0);
    expect(showAuthors()).toBeUndefined();
  });

  it("sets nothing on a board that already has content, nor over the owner's own choice", () => {
    useWorkspaceStore
      .getState()
      .upsertWhiteboardObjects([stickyFixture({ id: "s1", boardId: BOARD, x: 0, y: 0 })]);
    overCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    expect(showAuthors()).toBeUndefined();
    cleanup();
    useWorkspaceStore.getState().resetWorkspace();
    act(() => void changeBoardSession({ settings: { showAuthors: true } }));
    overCanvas();
    fireEvent.click(screen.getByRole("button", { name: "Starfish" }));
    expect(showAuthors()).toBe(true);
  });
});

describe("the gallery's cards", () => {
  it("draws a thumbnail for every template from what it builds", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const card = screen.getByRole("button", { name: "Sailboat" });
    const thumb = card.querySelector("[data-template-thumbnail]")!;
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
    // On the board's dark ground, which its ink and pastels are made for,
    // even where the dialog opens on the comic's paper, outside the board.
    expect(thumb.className).toContain("board-stage");
    expect(thumb.className).toContain("bg-bg");
    // Four tinted frames, each with its name tab, their stickies, the header and the timer.
    const drawn = (kind: string) => thumb.querySelectorAll(`[data-small="${kind}"]`).length;
    expect(drawn("frame")).toBe(4);
    expect(drawn("tab")).toBe(4);
    expect(drawn("sticky")).toBeGreaterThanOrEqual(4);
    expect(drawn("text")).toBeGreaterThanOrEqual(1);
    expect(drawn("timer")).toBe(1);
    expect(document.querySelectorAll("[data-template-thumbnail] svg")).toHaveLength(
      ALL_TEMPLATES.length
    );
    // The card says what it is: its name, and its description.
    const desc = document.getElementById(card.getAttribute("aria-describedby")!);
    expect(desc?.textContent).toBe(getTemplate("retro-sailboat")!.description);
  });

  it("shows three lines of a description under a wide thumbnail, all of it on hover, and leaves a phone's picture and name to say it", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const card = screen.getByRole("button", { name: "Celebration Grid" });
    const desc = document.getElementById(card.getAttribute("aria-describedby")!)!;
    expect(desc.className).toContain("line-clamp-3");
    // Still the card's description to a screen reader.
    expect(desc.className).toContain("compact-board:sr-only");
    expect(card.getAttribute("title")).toBe(getTemplate("retro-celebration-grid")!.description);
  });

  it("opens below the site's top bar, no taller than the room left, so its close button is never under it", () => {
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Template gallery" });
    // The tool page is `isolate`: the bar stacks over the backdrop whatever
    // its z-index, so the backdrop starts where the bar ends.
    const backdrop = dialog.parentElement!;
    expect(backdrop.getAttribute("role")).toBe("presentation");
    // The app's notices push the bar down (shell-notices).
    expect(HEADER_END).toBe("calc(var(--shell-notice-h, 0px) + var(--header-h, 0px))");
    expect(DIALOG_MAX_H).toBe(`calc(100dvh - ${HEADER_END} - 1.5rem)`);
    expect(backdrop.getAttribute("style")).toContain(`top: ${HEADER_END}`);
    expect(dialog.getAttribute("style")).toContain(`max-height: ${DIALOG_MAX_H}`);
  });

  it("is two across by picture on a phone, its categories a line of chips", () => {
    window.localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    render(<TemplateGallery boardId={BOARD} onClose={() => {}} />);
    // A full sheet on a compact board, not the centred dialog.
    expect(screen.getByRole("dialog", { name: "Template gallery" })).toBeTruthy();
    const grids = document.querySelectorAll("[data-template-grid]");
    expect(grids.length).toBe(TEMPLATE_CATEGORIES.length);
    // compact-board: sorts before sm:/md:, so it needs ! to beat their
    // columns. As many as fit at 8.25rem: two from 320 px, one at 200% text.
    grids.forEach((g) =>
      expect(g.className).toContain(
        "compact-board:!grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))]"
      )
    );
    expect(screen.getByLabelText("Search templates").className).toContain(
      "pointer-coarse:min-h-11"
    );
    // Every category is in view, or a swipe away, and one tap.
    const chips = within(screen.getByRole("group", { name: "Category" }));
    for (const chip of chips.getAllByRole("button")) expect(chip.className).toContain("min-h-11");
    fireEvent.click(chips.getByRole("button", { name: /^Retro/ }));
    expect(chips.getByRole("button", { name: /^Retro/ })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelectorAll("[data-template-grid]").length).toBe(1);
    const card = screen.getByRole("button", { name: "Starfish" });
    expect(card.className).toContain("min-h-11");
    fireEvent.click(chips.getByRole("button", { name: /^All/ }));
    const live = screen.getByRole("region", { name: "Live boards" });
    expect(live.querySelector(".grid")?.className).toContain("compact-board:!grid-cols-1");
  });
});
