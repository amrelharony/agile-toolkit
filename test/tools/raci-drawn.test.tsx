import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CellChips } from "@/app/(tools)/raci/cell-chips";
import { LetterRow, RoleFace, accountableLimit } from "@/app/(tools)/raci/raci-art";
import { RACI_LETTERS, RACI_LOAD } from "@/lib/raci/model";

/** The matrix's pictures: as many shapes as letters held, and the limit where the checks put it. */

const row = (props: Partial<Parameters<typeof LetterRow>[0]> = {}) => {
  const { container } = render(<LetterRow letter="A" count={3} most={5} {...props} />);
  const svg = container.querySelector("svg")!;
  return {
    svg,
    shapes: svg.querySelectorAll("g").length,
    blocks: svg.querySelectorAll("rect").length,
    width: Number(svg.getAttribute("width")),
    apart: Array.from(svg.querySelectorAll("g:has(.ink-fill-warning)"), (g) =>
      Number(g.getAttribute("transform")!.match(/translate\((\S+)/)![1])
    ),
  };
};

describe("a role's letters, counted out", () => {
  it("draws one shape a letter, and nothing for none", () => {
    expect(row().shapes).toBe(3);
    expect(row({ count: 0 }).svg.childElementCount).toBe(0);
    expect(row({ count: 0, most: 0 }).width).toBe(0);
  });

  it("keeps one scale for every row, in the same room however many there are", () => {
    expect(row({ count: 1 }).width).toBe(row({ count: 5 }).width);
    const many = row({ count: 40, most: 60 });
    expect(many.blocks).toBe(40);
    expect(many.width).toBe(72);
  });

  it("sets the ones over the limit apart, in the colour of its check", () => {
    expect(row({ count: 4, limit: 4 }).apart).toEqual([]);
    expect(row({ count: 5 }).apart).toEqual([]);
    const over = row({ count: 5, limit: 4 }).apart;
    // The fifth of five shapes of 14.4 units, and the space before it.
    expect(over).toHaveLength(1);
    expect(over[0]).toBeCloseTo(4 * 14.4 + 5);
  });

  it("has the limit of the checks: half of four or more activities", () => {
    expect(accountableLimit(RACI_LOAD.minActivitiesForShare - 1)).toBeNull();
    expect([4, 7, 8].map(accountableLimit)).toEqual([2, 3, 4]);
  });
});

describe("the letters of a cell", () => {
  it("paints the held ones only; the buttons keep their names and state", () => {
    render(<CellChips letters={["A", "R"]} label="Release, Sam" onChange={() => {}} />);
    const painted = (name: string) =>
      screen.getByRole("button", { name }).querySelector(".ink-tint") !== null;
    expect(["Responsible", "Accountable", "Consulted", "Informed"].map(painted)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([...RACI_LETTERS]);
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(2);
  });
});

describe("the face over a column", () => {
  it("is for the eye alone, whoever it is", () => {
    for (const kind of ["person", "left", "group"] as const) {
      const { container } = render(<RoleFace name="Priya Shah" kind={kind} />);
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    }
  });
});
