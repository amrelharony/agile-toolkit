import { beforeEach, describe, expect, it, vi } from "vitest";

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

import { stillSaved } from "@/lib/utils/still-saved";
import { dismissUndoToasts, removeWithUndo, undoable } from "@/lib/utils/undoable";

beforeEach(() => {
  toastSpy.mockReset();
  toastSpy.dismiss.mockReset();
});

describe("undoable", () => {
  it("applies the change and offers a one-shot Undo", () => {
    let items = ["a", "b"];
    undoable({
      label: "Deleted “b”",
      apply: () => (items = items.filter((i) => i !== "b")),
      revert: () => (items = ["a", "b"]),
    });
    expect(items).toEqual(["a"]);

    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “b”");
    expect(opts.action.label).toBe("Undo");

    opts.action.onClick();
    expect(items).toEqual(["a", "b"]);
    items = ["changed"];
    opts.action.onClick(); // second click ignored
    expect(items).toEqual(["changed"]);
  });

  it("closes open Undo toasts on navigation, but not ones already gone", () => {
    toastSpy.mockReturnValueOnce("t1").mockReturnValueOnce("t2");
    undoable({ label: "Deleted one", apply: () => {}, revert: () => {} });
    undoable({ label: "Deleted two", apply: () => {}, revert: () => {} });
    // The first toast timed out on its own.
    toastSpy.mock.calls[0][1].onAutoClose();

    dismissUndoToasts();
    expect(toastSpy.dismiss.mock.calls).toEqual([["t2"]]);

    dismissUndoToasts();
    expect(toastSpy.dismiss).toHaveBeenCalledTimes(1);
  });

  it("leaves a toast that says its Undo works on any page", () => {
    toastSpy.mockReturnValueOnce("t1").mockReturnValueOnce("t2");
    let map = "mine";
    undoable({
      label: "Copied into your User Story Mapper",
      apply: () => (map = "theirs"),
      revert: () => (map = "mine"),
      keepOnNavigate: true,
    });
    undoable({ label: "Deleted one", apply: () => {}, revert: () => {} });

    dismissUndoToasts();
    expect(toastSpy.dismiss.mock.calls).toEqual([["t2"]]);
    toastSpy.mock.calls[0][1].action.onClick();
    expect(map).toBe("mine");
  });
});

describe("undoable — toast contract (characterization)", () => {
  it("shows the label through the plain toast with an 8 s default and the description", () => {
    toastSpy.mockReturnValueOnce("t1");
    const id = undoable({
      label: "Item deleted",
      description: "From the backlog",
      apply: () => {},
      revert: () => {},
    });
    expect(id).toBe("t1");
    expect(toastSpy).toHaveBeenCalledTimes(1);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Item deleted");
    expect(opts).toMatchObject({ description: "From the backlog", duration: 8000 });
    // The toast policy's undo kind: always shown, close button, never merged.
    expect(opts.kind).toBe("undo");
    expect(typeof opts.onDismiss).toBe("function");
    expect(typeof opts.onAutoClose).toBe("function");
  });

  it("is an undo toast with no id by default", () => {
    undoable({ label: "Deleted", apply: () => {}, revert: () => {} });
    const opts = toastSpy.mock.calls[0][1];
    expect(opts.kind).toBe("undo");
    expect("id" in opts).toBe(false);
  });

  it("a change that destroys nothing is a success that keeps its Undo, 8 s and id", () => {
    let undone = false;
    undoable({
      label: "Added “x” to the backlog",
      kind: "success",
      id: "backlog:b1",
      apply: () => {},
      revert: () => (undone = true),
    });
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Added “x” to the backlog");
    expect(opts).toMatchObject({ kind: "success", id: "backlog:b1", duration: 8000 });
    opts.action.onClick();
    expect(undone).toBe(true);
  });

  it("every Undo toast has a close button, whatever its kind", () => {
    undoable({ label: "Deleted", apply: () => {}, revert: () => {} });
    undoable({ label: "Sent", kind: "success", id: "c:1", apply: () => {}, revert: () => {} });
    expect(toastSpy.mock.calls[0][1].closeButton).toBe(true);
    expect(toastSpy.mock.calls[1][1].closeButton).toBe(true);
  });

  it("a toast id reused while open chains the reverts, newest first", () => {
    const log: string[] = [];
    const run = (n: number) =>
      undoable({
        label: "Updated “x” in the backlog",
        kind: "success",
        id: "chain:a",
        apply: () => log.push(`apply${n}`),
        revert: () => log.push(`revert${n}`),
      });
    run(1);
    run(2);
    // The second call updated the first toast in place: its Undo covers both.
    toastSpy.mock.calls[1][1].action.onClick();
    expect(log).toEqual(["apply1", "apply2", "revert2", "revert1"]);
  });

  it("an older change in a chain says nothing when it finds the thing changed since", () => {
    let value = "agreed";
    const draft = () => {
      const before = value;
      undoable({
        label: "Back to draft",
        id: "chain:note",
        apply: () => (value = "draft"),
        revert: () => {
          if (stillSaved(value, "draft", "the team's values", before)) value = before;
        },
      });
    };
    draft();
    value = "agreed again";
    draft();
    const undo = toastSpy.mock.calls[1][1].action.onClick;
    toastSpy.mockClear();
    undo();
    // The value the newest change replaced is back: nothing was left undone.
    expect(value).toBe("agreed again");
    expect(toastSpy).not.toHaveBeenCalled();
    // The next Undo that can't go back still says so.
    draft();
    value = "a third time";
    toastSpy.mock.calls[0][1].action.onClick();
    expect(toastSpy).toHaveBeenLastCalledWith(
      "Not undone: the team's values changed again since.",
      { kind: "warning" }
    );
  });

  it("with chain: false a reused id keeps each Undo to its own change", () => {
    const log: string[] = [];
    const run = (n: number) =>
      undoable({
        label: "Saved your answers",
        id: "chain:off",
        chain: false,
        apply: () => {},
        revert: () => log.push(`revert${n}`),
      });
    run(1);
    run(2);
    expect(toastSpy.mock.calls[1][1].id).toBe("chain:off");
    // The newer toast replaced the older in place: its Undo takes back the second save only.
    toastSpy.mock.calls[1][1].action.onClick();
    expect(log).toEqual(["revert2"]);
    // And a chained toast with the same id afterwards starts its own chain.
    undoable({
      label: "Saved",
      id: "chain:off",
      apply: () => {},
      revert: () => log.push("revert3"),
    });
    toastSpy.mock.calls[2][1].action.onClick();
    expect(log).toEqual(["revert2", "revert3"]);
  });

  it("a closed or undone toast starts a fresh chain", () => {
    const log: string[] = [];
    const run = (n: number) =>
      undoable({
        label: "Sent",
        kind: "success",
        id: "chain:b",
        apply: () => {},
        revert: () => log.push(`revert${n}`),
      });
    run(1);
    toastSpy.mock.calls[0][1].onAutoClose();
    run(2);
    toastSpy.mock.calls[1][1].action.onClick();
    expect(log).toEqual(["revert2"]);
    run(3);
    toastSpy.mock.calls[2][1].action.onClick();
    expect(log).toEqual(["revert2", "revert3"]);
  });

  it("honours a custom duration", () => {
    undoable({ label: "Cleared", apply: () => {}, revert: () => {}, durationMs: 12_000 });
    expect(toastSpy.mock.calls[0][1].duration).toBe(12_000);
  });

  it("applies before the toast appears, and a manual dismiss forgets the toast", () => {
    // Clear toasts earlier tests left open in the module-level set.
    dismissUndoToasts();
    toastSpy.dismiss.mockReset();
    const order: string[] = [];
    toastSpy.mockImplementationOnce(() => {
      order.push("toast");
      return "t9";
    });
    undoable({ label: "Deleted", apply: () => order.push("apply"), revert: () => {} });
    expect(order).toEqual(["apply", "toast"]);

    toastSpy.mock.calls[0][1].onDismiss();
    dismissUndoToasts();
    expect(toastSpy.dismiss).not.toHaveBeenCalled();
  });
});

describe("removeWithUndo", () => {
  /** A functional setter over a plain variable, like a useState setter. */
  function listState<T>(initial: T[]) {
    const state = { list: initial };
    const update = (fn: (list: readonly T[]) => T[]) => {
      state.list = fn(state.list);
    };
    return { state, update };
  }

  it("removes the matching items and Undo puts them back where they were", () => {
    const { state, update } = listState(["a", "b", "c", "d"]);
    removeWithUndo({ label: "Deleted b and d", update, match: (x) => x === "b" || x === "d" });
    expect(state.list).toEqual(["a", "c"]);

    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps an edit made to another item before Undo", () => {
    const { state, update } = listState([
      { id: 1, v: "x" },
      { id: 2, v: "y" },
      { id: 3, v: "z" },
    ]);
    removeWithUndo({ label: "Deleted 2", update, match: (x) => x.id === 2 });
    // Item 3 edited while the toast is up.
    update((list) => list.map((x) => (x.id === 3 ? { ...x, v: "edited" } : x)));

    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list).toEqual([
      { id: 1, v: "x" },
      { id: 2, v: "y" },
      { id: 3, v: "edited" },
    ]);
  });

  it("survives an updater that runs twice (React StrictMode)", () => {
    const state = { list: ["a", "b"] };
    const update = (fn: (list: readonly string[]) => string[]) => {
      fn(state.list);
      state.list = fn(state.list);
    };
    removeWithUndo({ label: "Deleted b", update, match: (x) => x === "b" });
    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list).toEqual(["a", "b"]);
  });

  it("puts a removed last item back at the end when a new one went on top", () => {
    const row = (id: string, v = "") => ({ id, v });
    const { state, update } = listState([row("a"), row("b"), row("c")]);
    removeWithUndo({ label: "Deleted c", update, match: (x) => x.id === "c" });
    update((list) => [row("new"), ...list.map((x) => ({ ...x, v: "edited" }))]);
    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list.map((x) => x.id)).toEqual(["new", "a", "b", "c"]);
  });

  it("holds an item once that is there again already", () => {
    const { state, update } = listState(["a", "b"]);
    removeWithUndo({ label: "Deleted b", update, match: (x) => x === "b" });
    update((list) => [...list, "b"]);
    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list).toEqual(["a", "b"]);
  });

  it("puts a removed last item back at the end when the list has shrunk", () => {
    const { state, update } = listState(["a", "b", "c"]);
    removeWithUndo({ label: "Deleted c", update, match: (x) => x === "c" });
    update(() => ["a"]);
    toastSpy.mock.calls[0][1].action.onClick();
    expect(state.list).toEqual(["a", "c"]);
  });
});
