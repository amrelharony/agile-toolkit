import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MATURITY_DIMENSIONS } from "@/lib/constants/maturity-model";
import { MaturityRadar } from "@/app/(tools)/maturity/radar";

/**
 * The Maturity radar at phone width: the eight dimension names wrap over
 * two lines and the radar shrinks, so "Technical Excellence" and
 * "Stakeholder Engagement" at its left and right edges stay inside a
 * 375 px screen. On a wide plot the names stay on one line.
 */

afterEach(() => vi.restoreAllMocks());

const data = MATURITY_DIMENSIONS.map((d) => ({ subject: d.name, latest: 3, target: 4 }));

const linesAt = (width: number) => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, width, 360)
  );
  const { container } = render(<MaturityRadar data={data} />);
  return Array.from(container.querySelectorAll("[data-axis] tspan")).map((t) => t.textContent);
};

describe("the radar's dimension names", () => {
  it("wrap over two lines on a narrow plot", () => {
    const lines = linesAt(295);
    expect(lines).toEqual(
      expect.arrayContaining(["Stakeholder", "Engagement", "Technical", "Excellence"])
    );
    expect(lines).not.toContain("Stakeholder Engagement");
  });

  it("stay whole on a wide plot", () => {
    expect(linesAt(640)).toEqual(
      expect.arrayContaining(["Stakeholder Engagement", "Technical Excellence"])
    );
  });
});

describe("what the radar shows", () => {
  it("the latest levels, the ones before them in dashes and the target's ring", () => {
    const { container, rerender } = render(
      <MaturityRadar data={data.map((d) => ({ ...d, previous: 2 }))} />
    );
    expect(container.querySelectorAll("[data-point='3']")).toHaveLength(8);
    expect(container.querySelector("[data-series='before']")).not.toBeNull();
    expect(container.querySelector("[data-aim='4']")).not.toBeNull();
    expect(container).toHaveTextContent("PreviousLatestTarget 4");
    expect(container.querySelector("title")).toHaveTextContent(
      "Scrum Practices Previous: level 2 — Developing Latest: level 3 — Defined"
    );
    rerender(<MaturityRadar data={data} />);
    expect(container.querySelector("[data-series='before']")).toBeNull();
    expect(container).not.toHaveTextContent("Previous");
  });
});
