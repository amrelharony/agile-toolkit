import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DomainMiniature, MapGround, RecipeSteps } from "@/app/(tools)/cynefin/domain-map";
import { DOMAINS, DOMAIN_IDS } from "@/lib/cynefin/model";

/** The drawn map: what it paints, and that its arrows leave the recipes as they read. */
describe("Cynefin's drawn map", () => {
  it.each(DOMAIN_IDS)("keeps the %s recipe word for word on its arrows", (d) => {
    const { container } = render(
      <p>
        <RecipeSteps recipe={DOMAINS[d].recipe} tint={d} />
      </p>
    );
    expect(container.textContent).toBe(DOMAINS[d].recipe);
  });

  it("shows a recipe without steps as its sentence", () => {
    const { container } = render(<RecipeSteps recipe="Ask around first." tint="complex" />);
    expect(container.textContent).toBe("Ask around first.");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("paints and pins only the domain the answers point to", () => {
    const { container, rerender } = render(<DomainMiniature lit={null} />);
    const painted = () => container.querySelectorAll('.ink-paint:not([class*="paper"])');
    expect(painted()).toHaveLength(0);
    rerender(<DomainMiniature lit="chaotic" />);
    // The region and the pin's head.
    expect(Array.from(painted(), (p) => p.getAttribute("class"))).toEqual([
      "ink-paint ink-fill-danger",
      "ink-paint ink-fill-warning",
    ]);
  });

  it("hatches a longer cliff the more problems stand along it, and stays valid path data", () => {
    const hatches = (rows: number) => {
      const { container, unmount } = render(<MapGround rows={rows} />);
      const paths = Array.from(container.querySelectorAll("path"), (p) => p.getAttribute("d")!);
      unmount();
      expect(paths.every((d) => !/NaN|undefined|Infinity/.test(d))).toBe(true);
      return paths[paths.length - 1].match(/M/g)!.length;
    };
    expect(hatches(1)).toBeGreaterThan(hatches(0));
    expect(hatches(500)).toBe(59);
  });
});
