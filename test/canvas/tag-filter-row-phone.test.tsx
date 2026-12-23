import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { TagFilterRow } from "@/app/(tools)/canvas/components/tag-filter-row";

/**
 * The tag filter row under the board's top bars (mobile audit #19), which
 * end at 58 px with a mouse and, with 44 px controls, at 66 px on touch:
 * the row is later in the DOM at the same z, so any higher it would cover
 * the bottom of their controls.
 */

const tagged = [{ id: "o1", tags: ["risk"] }] as unknown as WhiteboardObject[];
const row = () => screen.getByLabelText("Filter objects by tag");

describe("TagFilterRow position", () => {
  it("sits centred, clear of the top bars with a mouse and on touch", () => {
    render(<TagFilterRow objects={tagged} />);
    expect(row()).toHaveClass(
      "top-[4.125rem]",
      "pointer-coarse:top-[4.625rem]",
      "left-1/2",
      "-translate-x-1/2",
      "max-w-[80vw]"
    );
  });

  it("has no placement of its own below sm, where the board is compact", () => {
    render(<TagFilterRow objects={tagged} />);
    expect(row().className).not.toMatch(/(^|\s)sm:|4\.25rem/);
  });
});

describe("TagFilterRow on a compact board and on touch (mobile-first PR 7)", () => {
  it("is hidden on a compact board from the first paint: its Board menu filters there", () => {
    render(<TagFilterRow objects={tagged} />);
    // `!`: the row's sm: placement classes sort after compact-board:.
    expect(row()).toHaveClass("compact-board:!hidden");
  });

  it("gives every chip a 44 px target on touch", () => {
    render(<TagFilterRow objects={tagged} />);
    const chip = screen.getByRole("button", { name: /risk/ });
    expect(chip).toHaveClass("min-touch-coarse");
  });
});
