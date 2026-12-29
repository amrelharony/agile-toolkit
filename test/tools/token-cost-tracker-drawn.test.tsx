import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FeatureRoll, PurseMeter, purseMarks } from "@/app/(tools)/token-cost-tracker/spend-drawn";

describe("the month against its budget", () => {
  it("fills the purse by share, and ends the line at the budget", () => {
    expect(purseMarks(250, 600, 1000)).toEqual({ rim: 1, spent: 0.25, projected: 0.6 });
  });

  it("puts what goes past the budget outside the purse, on the same scale", () => {
    expect(purseMarks(300, 1200, 600)).toEqual({ rim: 0.5, spent: 0.25, projected: 1 });
    expect(purseMarks(800, 400, 200)).toEqual({ rim: 0.25, spent: 1, projected: 0.5 });
  });

  it("holds credits at nothing", () => {
    expect(purseMarks(-40, -52, 100)).toEqual({ rim: 1, spent: 0, projected: 0 });
  });

  it("has no picture without a budget, and no flag without a projection", () => {
    const none = render(<PurseMeter spent={5} projected={9} budget={0} danger />);
    expect(none.container).toBeEmptyDOMElement();
    const { container } = render(
      <PurseMeter spent={0} projected={0} budget={1000} danger={false} />
    );
    expect(container).toHaveTextContent("Budget $1000.00");
    expect(container).not.toHaveTextContent("Projected");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("a feature's roll of coins", () => {
  const roll = (cost: number | null, dearest: number) =>
    render(<FeatureRoll cost={cost} dearest={dearest} />).container
      .firstElementChild as HTMLElement;
  const width = (el: HTMLElement) => (el.firstElementChild as HTMLElement).style.width;

  it("is as long as its share of the dearest", () => {
    expect(width(roll(30, 120))).toBe("25%");
    expect(width(roll(120, 120))).toBe("100%");
  });

  it("is empty for a credit, also when every feature is one", () => {
    expect(width(roll(-18.5, 120))).toBe("0%");
    expect(width(roll(-2, -2))).toBe("0%");
  });

  it("is a dashed box, not nothing, for a cost nobody knows", () => {
    expect(roll(null, 120)).toHaveAttribute("data-roll", "unknown");
  });
});
