import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  CATEGORY_ART,
  RuleOfTen,
  ShareMeter,
  figureArt,
  scalesArt,
} from "@/app/(tools)/quality-cost/cost-art";
import {
  BOTH_LEVEL,
  EXTERNAL_HEAVIER,
  INTERNAL_HEAVIER,
  PURSE,
} from "@/lib/ink/drawings/options/quality-cost";
import { COST_CATEGORIES } from "@/lib/quality/cost";

/** Quality costs, drawn: the coins are counted, and the scales tip the way the figures do. */

describe("the 1-10-100 strip", () => {
  it("lays out one coin, ten and a hundred, for the eye alone", () => {
    const { container } = render(<RuleOfTen />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    const piles = Array.from(container.querySelectorAll("[data-coins]"));
    expect(piles.map((p) => p.getAttribute("data-coins"))).toEqual(["1", "10", "100"]);
    // A pile of n coins has n - 1 rims between them.
    const drawn = piles.map((p) =>
      Array.from(p.querySelectorAll("g")).reduce(
        (sum, g) =>
          sum + 1 + (g.querySelector(".ink-rule")!.getAttribute("d")!.match(/M/g) ?? []).length,
        0
      )
    );
    expect(drawn).toEqual([1, 10, 100]);
  });

  it("says the paragraph's own figures", () => {
    const { container } = render(<RuleOfTen />);
    expect(container.textContent).toBe("$1to prevent$10to fix in-house$100in the field");
  });
});

describe("a tile's picture", () => {
  it("is painted for money, bare at $0 and in pencil where nothing was entered", () => {
    expect(figureArt("total", 1200)).toBe(PURSE);
    expect(figureArt("total", 0).name).toBe("cost-purse-none");
    expect(figureArt("total", null).name).toBe("cost-purse-outline");
  });

  it("tips the scales to the failure that costs more", () => {
    expect(scalesArt(4)).toBe(EXTERNAL_HEAVIER);
    expect(scalesArt(0.57)).toBe(INTERNAL_HEAVIER);
    expect(scalesArt(0)).toBe(INTERNAL_HEAVIER);
    expect(scalesArt(1)).toBe(BOTH_LEVEL);
    expect(scalesArt(null).name).toBe("cost-both-level-outline");
  });

  it("has one for each category", () => {
    const names = COST_CATEGORIES.map((c) => CATEGORY_ART[c].name);
    expect(new Set(names).size).toBe(COST_CATEGORIES.length);
  });
});

describe("a quarter's failure share", () => {
  const fill = (share: number) => {
    const { container } = render(<ShareMeter share={share} />);
    return container.querySelector<HTMLElement>(".meter-fill")!;
  };

  it("fills to the share, and turns red where the page's words do", () => {
    expect(fill(0.27).style.width).toBe("27%");
    // 30.4% reads as 30%: no warning in words, so none in paint.
    expect(fill(0.304)).toHaveClass("bg-accent");
    expect(fill(0.31)).toHaveClass("bg-danger");
  });
});
