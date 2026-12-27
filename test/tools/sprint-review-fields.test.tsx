import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NumCell, ReviewDateField } from "@/app/(tools)/sprint-review/components/form-fields";

/** The Sprint Review's typed numbers and date: what can't be read never replaces what was saved. */

/** Types `value` as the browser reports it: text it can't read is blank, with badInput set. */
const type = (field: HTMLElement, value: string, badInput = false) => {
  Object.defineProperty(field, "validity", { configurable: true, value: { badInput } });
  fireEvent.change(field, { target: { value } });
};

describe("NumCell", () => {
  const cell = (onCommit: (n: number) => void) => {
    render(<NumCell value={30} onCommit={onCommit} ariaLabel="Committed points" zeroAsBlank />);
    return screen.getByRole("spinbutton", { name: "Committed points" });
  };

  it("keeps the saved number when the box can't be read, or goes under the minimum", () => {
    const onCommit = vi.fn();
    const box = cell(onCommit);
    type(box, "", true); // "5-"
    fireEvent.blur(box);
    expect(box).toHaveValue(30);
    type(box, "-5");
    fireEvent.blur(box);
    expect(box).toHaveValue(30);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("still saves a number and a box that was really emptied", () => {
    const onCommit = vi.fn();
    const box = cell(onCommit);
    type(box, "12.5");
    fireEvent.blur(box);
    expect(onCommit).toHaveBeenLastCalledWith(12.5);
    type(box, "");
    fireEvent.blur(box);
    expect(onCommit).toHaveBeenLastCalledWith(0);
  });
});

describe("ReviewDateField", () => {
  const date = (onCommit: (day: string) => void, value = "2026-12-24") => {
    render(<ReviewDateField label="Review date" value={value} onCommit={onCommit} />);
    return screen.getByLabelText("Review date");
  };

  it("saves nothing for a half-typed date or a year typed short, and says so", () => {
    const onCommit = vi.fn();
    const box = date(onCommit);
    type(box, "", true);
    fireEvent.blur(box);
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
    type(box, "0026-12-24");
    fireEvent.blur(box);
    expect(screen.getByRole("alert")).toHaveTextContent("Check the year.");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("says so too where no date was saved yet, until the box is cleared", () => {
    const onCommit = vi.fn();
    const box = date(onCommit, "");
    type(box, "", true);
    fireEvent.blur(box);
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
    type(box, "");
    fireEvent.blur(box);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("saves a cleared date once its last part goes", () => {
    const onCommit = vi.fn();
    const box = date(onCommit);
    type(box, "", true);
    fireEvent.blur(box);
    type(box, "");
    fireEvent.blur(box);
    expect(onCommit.mock.calls).toEqual([[""]]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("saves a whole date, and a cleared one", () => {
    const onCommit = vi.fn();
    const box = date(onCommit);
    type(box, "2026-12-23");
    expect(onCommit).toHaveBeenLastCalledWith("2026-12-23");
    type(box, "");
    expect(onCommit).toHaveBeenLastCalledWith("");
  });
});
