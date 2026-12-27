/**
 * A dialog on the board closes at a press on its backdrop, and only then: a
 * drag that selects a field's text and lets go outside the box is a click
 * on the backdrop to the browser, and closed it with everything typed in it.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CardDetailModal } from "@/app/(tools)/canvas/components/card-detail-modal";
import { BoardDialogFrame } from "@/app/(tools)/canvas/components/board-dialog-frame";
import { cardFixture } from "./object-fixtures";

const dialogs = {
  "card details": (onClose: () => void) => (
    <CardDetailModal card={cardFixture({ id: "c1" })} onPatch={vi.fn()} onClose={onClose} />
  ),
  "a board dialog (Import, Share)": (onClose: () => void) => (
    <BoardDialogFrame
      label="Import"
      title="Import"
      closeLabel="Close import"
      onClose={onClose}
      dialogRef={{ current: null }}
      className=""
    >
      <input aria-label="Rows" />
    </BoardDialogFrame>
  ),
};

describe.each(Object.entries(dialogs))("%s", (_name, dialog) => {
  it("stays open through a drag out of a field, and closes at a press outside", () => {
    const onClose = vi.fn();
    render(dialog(onClose));
    const box = screen.getByRole("dialog");
    const backdrop = box.parentElement!;
    fireEvent.pointerDown(box.querySelector("input")!);
    fireEvent.pointerUp(backdrop);
    // The browser's click goes to what the press and the release share.
    fireEvent.click(backdrop, { detail: 1 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(backdrop);
    fireEvent.pointerUp(backdrop);
    fireEvent.click(backdrop, { detail: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it("card details takes the points the bar's Points does, 2.5 too", () => {
  render(
    <CardDetailModal card={cardFixture({ points: 2.5 })} onPatch={vi.fn()} onClose={vi.fn()} />
  );
  const points = screen.getByRole<HTMLInputElement>("spinbutton", { name: /Points/ });
  expect(points).toHaveValue(2.5);
  expect(points.checkValidity()).toBe(true);
});

it("card details gives focus back to where it was opened from", () => {
  const { rerender } = render(<button>Details</button>);
  screen.getByRole("button", { name: "Details" }).focus();
  rerender(
    <>
      <button>Details</button>
      <CardDetailModal card={cardFixture()} onPatch={vi.fn()} onClose={vi.fn()} />
    </>
  );
  // Its field has it now, as a person typing in it would.
  screen.getByRole("textbox", { name: "Title" }).focus();
  rerender(<button>Details</button>);
  expect(screen.getByRole("button", { name: "Details" })).toHaveFocus();
});
