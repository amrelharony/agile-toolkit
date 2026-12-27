import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IconButton } from "@/components/ui/icon-button";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * A tooltip opens on focus where the focus ring shows, for a keyboard. A row
 * removed by a tap passes focus to the next row's button: its tooltip used to
 * open there, over the message with the Undo on a phone.
 */

/** Whether the browser shows the focus ring, which jsdom can't tell. */
function ring(shown: boolean) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) {
    return s === ":focus-visible" ? shown : matches.call(this, s);
  });
}

const focusEdit = (onFocus = vi.fn()) => {
  render(
    <TooltipProvider>
      <IconButton label="Edit the row" icon={<svg />} onFocus={onFocus} />
    </TooltipProvider>
  );
  act(() => screen.getByRole("button", { name: "Edit the row" }).focus());
  return onFocus;
};

afterEach(() => vi.restoreAllMocks());

describe("a tooltip and focus", () => {
  it("stays shut when focus came from a tap elsewhere", () => {
    ring(false);
    const onFocus = focusEdit();
    expect(screen.getByRole("button", { name: "Edit the row" })).toHaveFocus();
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it("opens for a keyboard", () => {
    ring(true);
    focusEdit();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Edit the row");
  });
});
