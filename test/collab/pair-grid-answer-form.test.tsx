import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { PairGridAnswerForm, gridDraft } from "@/components/collab/vote-room/pair-grid-answer-form";
import { PairGridPictureProvider } from "@/components/collab/vote-room/pair-grid-picture";
import { pairDraftKey, type PairDraft, type PairSheet } from "@/lib/realtime/vote-room/pair";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { QV_OWN_PICTURE_PHONE } from "@/lib/site/workshop-disclosure";

/**
 * A phone's answers to Quick Vote's grid rounds (P3.8d): one spot per item
 * on a grid (or a picture), a radio group per item with a roving tab stop
 * and two-way arrow keys, unique cell names on each grid, Enter sends,
 * nothing picked to start with, and "Answer as two questions" giving the
 * same draft as the grid (on a 2×2 or XY plot only: a picture has none).
 */

const XY: PairSheet = {
  id: "qv:xy",
  title: "Where does each item sit?",
  prompts: { first: "How much value would it bring?", second: "How much effort would it take?" },
  answers: ["Low", "High"],
  items: [
    { id: "i1", text: "Search filters" },
    { id: "i2", text: "Dark mode" },
  ],
};

const PIN = (picture: string): PairSheet => ({
  id: `qv:pin:${picture}`,
  title: "Where are we?",
  prompts: { first: "Across", second: "Up" },
  answers: ["1", "2", "3", "4", "5"],
  items: [{ id: "i1", text: "Where are we now?" }],
});

function setup(sheet: PairSheet = XY, result: VoteSubmitResult = "sent") {
  const onSubmit = vi.fn<(draft: PairDraft) => Promise<VoteSubmitResult>>(async () => result);
  const view = render(<PairGridAnswerForm sheet={sheet} onSubmit={onSubmit} />);
  const grid = (name: string) => screen.getByRole("radiogroup", { name });
  const cell = (group: string, name: string) => within(grid(group)).getByRole("radio", { name });
  const send = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send answers" }));
    });
  };
  return { onSubmit, view, grid, cell, send };
}

describe("PairGridAnswerForm on a 2×2", () => {
  it("shows a grid per item, named by the item and described by the two questions", () => {
    const { grid } = setup();
    const first = grid("1. Search filters");
    expect(first).toHaveAccessibleDescription(
      "Across: How much value would it bring? Up: How much effort would it take?"
    );
    const radios = within(first).getAllByRole("radio");
    // Highest up first, each row lowest across first.
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Across: Low, up: High",
      "Across: High, up: High",
      "Across: Low, up: Low",
      "Across: High, up: Low",
    ]);
    for (const r of radios) expect(r).toHaveAttribute("aria-checked", "false");
    // One tab stop per grid, top left while nothing is picked.
    expect(radios.filter((r) => r.tabIndex === 0)).toEqual([radios[0]]);
    expect(grid("2. Dark mode")).toBeInTheDocument();
    // 44 px a cell on touch screens.
    expect(radios[0].className).toMatch(/min-h-11/);
    expect(radios[0].className).toMatch(/min-w-11/);
  });

  it("moves the spot with the arrow keys in both directions, picking as it goes", () => {
    const { cell } = setup();
    const start = cell("1. Search filters", "Across: Low, up: High");
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowRight" });
    const right = cell("1. Search filters", "Across: High, up: High");
    expect(right).toHaveAttribute("aria-checked", "true");
    expect(right).toHaveFocus();
    expect(right.tabIndex).toBe(0);
    fireEvent.keyDown(right, { key: "ArrowDown" });
    const down = cell("1. Search filters", "Across: High, up: Low");
    expect(down).toHaveAttribute("aria-checked", "true");
    expect(down).toHaveFocus();
    // At the edge nothing moves.
    fireEvent.keyDown(down, { key: "ArrowDown" });
    fireEvent.keyDown(down, { key: "ArrowRight" });
    expect(down).toHaveFocus();
    fireEvent.keyDown(down, { key: "ArrowLeft" });
    expect(cell("1. Search filters", "Across: Low, up: Low")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    // The other item's grid is untouched.
    for (const r of within(screen.getByRole("radiogroup", { name: "2. Dark mode" })).getAllByRole(
      "radio"
    )) {
      expect(r).toHaveAttribute("aria-checked", "false");
    }
  });

  it("asks for a spot on every item, with focus on the first one missing", async () => {
    const { cell, onSubmit } = setup();
    fireEvent.click(cell("1. Search filters", "Across: High, up: Low"));
    // Enter on a cell sends.
    await act(async () => {
      fireEvent.keyDown(cell("1. Search filters", "Across: High, up: Low"), { key: "Enter" });
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Tap a spot for this item.");
    expect(cell("2. Dark mode", "Across: Low, up: High")).toHaveFocus();
  });

  it("sends the pair round's own draft, across first, then clears", async () => {
    const { cell, send, onSubmit } = setup();
    fireEvent.click(cell("1. Search filters", "Across: High, up: Low"));
    fireEvent.click(cell("2. Dark mode", "Across: Low, up: High"));
    await send();
    expect(onSubmit).toHaveBeenCalledWith({
      [pairDraftKey("i1", "first")]: 1,
      [pairDraftKey("i1", "second")]: 0,
      [pairDraftKey("i2", "first")]: 0,
      [pairDraftKey("i2", "second")]: 1,
    });
    // Nothing of the answers stays.
    for (const r of screen.getAllByRole("radio")) {
      expect(r).toHaveAttribute("aria-checked", "false");
    }
  });

  it("says why a send failed, in the kit's words", async () => {
    const { cell, send } = setup(XY, "closed");
    fireEvent.click(cell("1. Search filters", "Across: High, up: Low"));
    fireEvent.click(cell("2. Dark mode", "Across: High, up: Low"));
    await send();
    expect(screen.getByRole("alert")).toHaveTextContent("This round has closed.");
  });

  it("answers as two questions on request, giving the same draft as the grid", async () => {
    const { cell, send, onSubmit } = setup();
    fireEvent.click(cell("1. Search filters", "Across: High, up: Low"));
    fireEvent.click(cell("2. Dark mode", "Across: Low, up: High"));
    await send();
    const fromGrid = onSubmit.mock.calls[0][0];

    fireEvent.click(screen.getByRole("button", { name: "Answer as two questions" }));
    expect(screen.queryByRole("radiogroup", { name: "1. Search filters" })).toBeNull();
    const ask = (item: string, q: string, answer: string) =>
      fireEvent.click(
        within(screen.getByRole("radiogroup", { name: `${item}: ${q}` })).getByRole("radio", {
          name: answer,
        })
      );
    ask("Search filters", XY.prompts.first, "High");
    ask("Search filters", XY.prompts.second, "Low");
    ask("Dark mode", XY.prompts.first, "Low");
    ask("Dark mode", XY.prompts.second, "High");
    await send();
    expect(onSubmit.mock.calls[1][0]).toEqual(fromGrid);
    // And back.
    fireEvent.click(screen.getByRole("button", { name: "Answer on the grid" }));
    expect(screen.getByRole("radiogroup", { name: "1. Search filters" })).toBeInTheDocument();
  });

  it("builds the draft with nulls for an item not picked", () => {
    expect(gridDraft(XY, { i1: { across: 1, up: 1 } })).toEqual({
      "i1/first": 1,
      "i1/second": 1,
      "i2/first": null,
      "i2/second": null,
    });
  });
});

describe("PairGridAnswerForm on a picture", () => {
  it("names each spot by its column and row, and describes the drawing", () => {
    const { grid } = setup(PIN("road"));
    const group = grid("1. Where are we now?");
    const names = within(group)
      .getAllByRole("radio")
      .map((r) => r.getAttribute("aria-label"));
    expect(names).toHaveLength(25);
    expect(new Set(names).size).toBe(25);
    expect(names[0]).toBe("Column 1 of 5, row 1 of 5");
    expect(names).toContain("Column 4 of 5, row 2 of 5");
    expect(group).toHaveAccessibleDescription(
      "Road: A road winding from the bottom left up to a flag at the top right."
    );
    expect(screen.getByText("For each question, tap one spot on the picture.")).toBeInTheDocument();
    expect(screen.queryByText(QV_OWN_PICTURE_PHONE)).toBeNull();
  });

  it("tells a phone to look at the shared screen for the host's own picture", () => {
    setup(PIN("own"));
    expect(screen.getByText(QV_OWN_PICTURE_PHONE)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("draws the host's own picture behind the grid on the host's screen only", () => {
    const onSubmit = vi.fn(async () => "sent" as VoteSubmitResult);
    render(
      <PairGridPictureProvider url="blob:host-picture">
        <PairGridAnswerForm sheet={PIN("own")} onSubmit={onSubmit} />
      </PairGridPictureProvider>
    );
    expect(screen.queryByText(QV_OWN_PICTURE_PHONE)).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:host-picture");
    expect(
      screen.getByRole("radiogroup", { name: "1. Where are we now?" })
    ).toHaveAccessibleDescription("The host's own picture.");
  });

  it("offers no two-question switch: its rows count from the top, and the questions can't show the picture", () => {
    for (const picture of ["road", "own"]) {
      const { view } = setup(PIN(picture));
      expect(screen.queryByRole("button", { name: "Answer as two questions" })).toBeNull();
      expect(screen.getByRole("radiogroup", { name: "1. Where are we now?" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("sends column and row as the two answers: across from the left, up from the bottom", async () => {
    const { cell, send, onSubmit } = setup(PIN("grid"));
    fireEvent.click(cell("1. Where are we now?", "Column 4 of 5, row 2 of 5"));
    await send();
    expect(onSubmit).toHaveBeenCalledWith({ "i1/first": 3, "i1/second": 3 });
  });
});
