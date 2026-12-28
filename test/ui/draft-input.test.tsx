import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DraftInput } from "@/app/(tools)/burndown/sprint-shell";

/**
 * A word in an empty number box ("eight" pasted, a lone "-") changes no
 * value, so React's onChange never hears of it. Burndown's daily log let it
 * stand there as if it were saved.
 */
const unread = (box: HTMLElement, badInput: boolean) =>
  Object.defineProperty(box, "validity", { configurable: true, value: { badInput } });

it("refuses text the box can't read, also where its value never changed", () => {
  const onCommit = vi.fn();
  render(<DraftInput type="number" aria-label="Left" value="" onCommit={onCommit} />);
  const box = screen.getByLabelText("Left");
  unread(box, true);
  fireEvent.blur(box);
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a number.");
  expect(box).toHaveAttribute("aria-invalid", "true");
  expect(onCommit).not.toHaveBeenCalled();
  // Emptied again, there is nothing left to say.
  unread(box, false);
  fireEvent.blur(box);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("lets Escape drop it", () => {
  render(<DraftInput type="number" aria-label="Left" value="" onCommit={vi.fn()} />);
  const box = screen.getByLabelText<HTMLInputElement>("Left");
  unread(box, true);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(screen.getByRole("alert")).toBeInTheDocument();
  const set = vi.spyOn(box, "value", "set");
  fireEvent.keyDown(box, { key: "Escape" });
  expect(set).toHaveBeenCalledWith("");
  expect(screen.queryByRole("alert")).toBeNull();
});
