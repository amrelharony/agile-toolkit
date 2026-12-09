import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { TagFilterRow } from "@/app/(tools)/canvas/components/tag-filter-row";

/**
 * The tag filter row under the board toolbar (mobile audit #19). On touch
 * the toolbar is 54 px tall (44 px controls), ending at 62 px below `sm`
 * and 66 px from `sm` up, so at top-14 (56 px) the row, later in the DOM
 * at the same z, covered the bottom of its controls. Below `sm` it also
 * starts right of the tool rail, which runs in the same band.
 */

const tagged = [{ id: "o1", tags: ["risk"] }] as unknown as WhiteboardObject[];
const row = () => screen.getByLabelText("Filter objects by tag");

describe("TagFilterRow position", () => {
  it("sits centred at top-14 with a mouse and clears the 66 px touch toolbar", () => {
    render(<TagFilterRow objects={tagged} />);
    expect(row()).toHaveClass(
      "top-14",
      "pointer-coarse:top-[4.5rem]",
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
