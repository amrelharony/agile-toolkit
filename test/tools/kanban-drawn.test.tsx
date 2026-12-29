import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ClassMark, WipPlaces } from "@/app/(tools)/kanban/lane-parts";
import { BeforeAfter, MixMeter, scaleEnd } from "@/app/(tools)/kanban/workflow/workflow-art";

/** What Kanban's drawings are worked out from: counts, shares and places on a ruler. */

const places = (count: number, limit: number) => {
  const { container } = render(<WipPlaces count={count} limit={limit} />);
  const [inside, past] = Array.from(container.querySelectorAll<HTMLElement>("[data-tally]"));
  return {
    drawn: container.childElementCount,
    inside: inside?.dataset.tally,
    past: past?.dataset.tally,
    meter: container.querySelector(".meter-fill") as HTMLElement | null,
    over: container.querySelector("[data-over]"),
  };
};

describe("a lane's WIP places", () => {
  it("draws nothing without a limit", () => {
    expect(places(4, 0).drawn).toBe(0);
  });

  it("keeps the free places, and puts what is over past the gate", () => {
    expect(places(0, 3)).toMatchObject({ inside: "0/3", past: undefined });
    expect(places(2, 5)).toMatchObject({ inside: "2/5", past: undefined });
    expect(places(3, 3)).toMatchObject({ inside: "3/3", past: undefined });
    expect(places(5, 3)).toMatchObject({ inside: "3/3", past: "2/2" });
  });

  it("is a bar once there are too many places to count", () => {
    const half = places(10, 20);
    expect(half.meter?.style.width).toBe("50%");
    expect(half.over).toBeNull();
    const spilt = places(60, 20);
    expect(spilt.meter?.style.width).toBe("100%");
    expect(spilt.over).not.toBeNull();
  });
});

describe("a card's class of service", () => {
  it("has a picture only when it is treated differently", () => {
    expect(render(<ClassMark cls="standard" />).container.innerHTML).toBe("");
    for (const cls of ["expedite", "fixed_date", "intangible"] as const) {
      expect(render(<ClassMark cls={cls} />).container.querySelector("svg")).not.toBeNull();
    }
  });
});

describe("the target mix", () => {
  const widths = (...typed: (string | undefined)[]) => {
    const { container } = render(
      <MixMeter parts={typed.map((t, i) => ({ id: `${i}`, typed: t }))} />
    );
    return {
      shares: Array.from(container.querySelectorAll<HTMLElement>(".meter-fill"))
        .slice(1)
        .map((el) => Math.round(parseFloat(el.style.width) * 10) / 10),
      over: container.querySelector("[data-over]") !== null,
    };
  };

  it("fills the tube by the shares typed, and spills past 100", () => {
    expect(widths("40", "40", "15", "5")).toEqual({ shares: [40, 40, 15, 5], over: false });
    expect(widths("40", "", undefined, "nonsense")).toEqual({ shares: [40], over: false });
    expect(widths("", "", "", "")).toEqual({ shares: [], over: false });
    expect(widths("100", "50", "50", "0")).toEqual({ shares: [50, 25, 25], over: true });
  });
});

describe("before and after a version", () => {
  it("ends its scale a little past the bigger figure", () => {
    expect(scaleEnd([0, 0])).toBe(1);
    expect(scaleEnd([0.1, 2.7])).toBe(3);
    expect(scaleEnd([11, 7])).toBe(15);
    expect(scaleEnd([100, 98])).toBe(150);
  });

  it("puts both on the ruler, and nothing while one side is missing", () => {
    const { container } = render(<BeforeAfter before={3} after={6} />);
    const dots = Array.from(container.querySelectorAll<HTMLElement>(".rounded-full"));
    expect(dots.map((d) => d.style.left)).toEqual(["40%", "80%"]);
    expect(render(<BeforeAfter before={null} after={6} />).container.innerHTML).toBe("");
  });
});
