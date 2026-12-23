import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  NewBoardForm,
  validateBoardDraft,
  type BoardDraft,
} from "@/app/(tools)/relative-sizing/new-board-form";
import { bucketsFor, planCreateBoard } from "@/lib/relative-sizing/model";
import { RELATIVE_SIZING_INITIAL } from "@/lib/relative-sizing/state";

/**
 * Relative Sizing (audit V3 T134): a title pasted twice makes one card, and
 * the form says the repeat was left out; the planner the page and the agent
 * share keeps a typed title once too, whatever its case.
 */

const NOW = "2026-12-15T00:00:00.000Z";
const PASTE = "Sign in\nSearch\nSearch\n\nCheckout";
const draft = (pasted = PASTE): BoardDraft => ({
  title: "Checkout backlog",
  source: "paste",
  pasted,
  bucketSet: "fibonacci",
  custom: "",
});

describe("Relative Sizing: a repeated title", () => {
  it("keeps one card per pasted title", () => {
    const v = validateBoardDraft(draft(), []);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.values.items.map((i) => i.title)).toEqual(["Sign in", "Search", "Checkout"]);
    expect(v.values.repeated).toBe(1);
  });

  it("says the repeat is left out, under the pasted titles", () => {
    const onCreate = vi.fn();
    render(<NewBoardForm unsized={[]} initialSource="paste" onCreate={onCreate} />);
    fireEvent.change(screen.getByRole("textbox", { name: /^Story titles, one per line/ }), {
      target: { value: PASTE },
    });
    expect(
      screen.getByText("1 repeated line was left out: a board has one card per title.")
    ).toBeInTheDocument();
  });

  it("says repeats and lines past the board's 100 in the same tense", () => {
    render(<NewBoardForm unsized={[]} initialSource="paste" onCreate={vi.fn()} />);
    const lines = ["Sign in", "Sign in", "Search", "Search"];
    for (let i = 1; i <= 102; i++) lines.push(`Story ${i}`);
    fireEvent.change(screen.getByRole("textbox", { name: /^Story titles, one per line/ }), {
      target: { value: lines.join("\n") },
    });
    expect(
      screen.getByText(
        "2 repeated lines were left out: a board has one card per title. 4 more lines were left out. A board holds 100."
      )
    ).toBeInTheDocument();
  });

  it("drops a typed repeat in the planner the page and the agent share", () => {
    const r = planCreateBoard(
      RELATIVE_SIZING_INITIAL,
      {
        title: "Checkout",
        bucketSet: "fibonacci",
        buckets: bucketsFor("fibonacci"),
        items: [{ title: "Search" }, { title: "search " }, { title: "Checkout" }],
      },
      { boardId: "sizing_b", itemId: (i) => `i${i}` },
      NOW
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.board.items.map((i) => i.title)).toEqual(["Search", "Checkout"]);
  });

  it("keeps two backlog stories that share a title: they are different stories", () => {
    const r = planCreateBoard(
      RELATIVE_SIZING_INITIAL,
      {
        title: "Checkout",
        bucketSet: "fibonacci",
        buckets: bucketsFor("fibonacci"),
        items: [
          { title: "Search", storyId: "s1" },
          { title: "Search", storyId: "s2" },
        ],
      },
      { boardId: "sizing_c", itemId: (i) => `i${i}` },
      NOW
    );
    expect(r.ok && r.board.items.map((i) => i.storyId)).toEqual(["s1", "s2"]);
  });
});
