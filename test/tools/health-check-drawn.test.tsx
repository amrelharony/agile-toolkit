import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { HEALTH_CHECK_DIMENSIONS, type HealthVotes } from "@/lib/stores/workspace-types";
import { DIMENSION_ART } from "@/lib/ink/drawings/options/health-check";
import { CARDS_MAX, MoveMark, SmallLight, moveEnds } from "@/app/(tools)/health-check/light-art";
import { DimensionRow, VotesBar } from "@/app/(tools)/health-check/dimension-row";

/** What the health check draws comes from its numbers: a lamp, a card a vote, a slope. */

const v = (green: number, yellow: number, red: number): HealthVotes => ({ green, yellow, red });
const dim = { key: "Speed", name: "Speed", custom: false };

const row = (light: "green" | "yellow" | "red" | null) => (
  <TooltipProvider>
    <ol>
      <DimensionRow
        dim={dim}
        light={light}
        score={undefined}
        move={null}
        prevLabel={null}
        invalid={false}
        onRate={vi.fn()}
        onNote={vi.fn()}
      />
    </ol>
  </TooltipProvider>
);

describe("a dimension's light", () => {
  it("has one lamp lit, the pressed one, and none before it is rated", () => {
    const { container, rerender } = render(row(null));
    expect(container.querySelectorAll('[data-lamp="on"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-lamp="off"]')).toHaveLength(3);
    rerender(row("yellow"));
    const lit = container.querySelectorAll('[data-lamp="on"]');
    expect(lit).toHaveLength(1);
    expect(lit[0].closest("button")).toBe(
      screen.getByRole("button", { name: "Yellow", pressed: true })
    );
  });

  it("has a picture for each of the eight dimensions", () => {
    for (const name of HEALTH_CHECK_DIMENSIONS) expect(DIMENSION_ART[name]).toBeDefined();
  });
});

describe("the votes", () => {
  it("are a card each, green first, and none where nobody voted", () => {
    const { container } = render(<VotesBar votes={v(4, 0, 2)} />);
    const groups = Array.from(container.querySelectorAll("[data-votes]"));
    expect(groups.map((g) => g.getAttribute("data-votes"))).toEqual(["green:4", "red:2"]);
    expect(groups.map((g) => g.querySelectorAll("svg").length)).toEqual([4, 2]);
  });

  it("become a bar once there are too many to count", () => {
    const { container, rerender } = render(<VotesBar votes={v(CARDS_MAX, 0, 0)} />);
    expect(container.querySelector(".meter")).toBeNull();
    rerender(<VotesBar votes={v(CARDS_MAX, 1, 0)} />);
    expect(container.querySelector("[data-votes]")).toBeNull();
    const fills = Array.from(container.querySelectorAll<HTMLElement>(".meter-fill"));
    expect(fills.map((f) => f.style.width)).toEqual(["93.75%", "6.25%"]);
    rerender(<VotesBar votes={v(0, 0, 0)} />);
    expect(container.textContent).toBe("");
  });
});

describe("how a dimension moved", () => {
  const ys = (c: HTMLElement) =>
    Array.from(c.querySelectorAll("circle")).map((e) => Number(e.getAttribute("cy")));

  it("climbs by as much as the light did", () => {
    const red = { light: "red", trend: "same" } as const;
    const ends = moveEnds(red, "green", undefined)!;
    expect(ends).toEqual({ from: "red", to: "green", start: 0, end: 1 });
    const { container, rerender } = render(<MoveMark {...ends} />);
    const whole = ys(container)[0] - ys(container)[1];
    rerender(<MoveMark {...moveEnds(red, "yellow", undefined)!} />);
    expect(ys(container)[0] - ys(container)[1]).toBeCloseTo(whole / 2);
    rerender(<MoveMark {...moveEnds(red, "red", undefined)!} />);
    expect(ys(container)[0]).toBe(ys(container)[1]);
    expect(moveEnds(undefined, "green", undefined)).toBeNull();
  });

  it("goes by the votes only where the light stayed and they moved", () => {
    const before = { light: "yellow", trend: "same", votes: v(4, 3, 1) } as const;
    expect(moveEnds(before, "yellow", v(0, 4, 4), true)).toMatchObject({
      start: 5.5 / 8,
      end: 2 / 8,
    });
    expect(moveEnds(before, "yellow", v(0, 4, 4))).toMatchObject({ start: 0.5, end: 0.5 });
  });
});

describe("a saved light", () => {
  it("is named, and stands where that lamp stands", () => {
    const at = (light: "red" | "yellow" | "green") => {
      const { container, unmount } = render(<SmallLight light={light} />);
      within(container).getByRole("img", { name: light[0].toUpperCase() + light.slice(1) });
      const big = Array.from(container.querySelectorAll("circle")).filter(
        (c) => Number(c.getAttribute("r")) > 4
      );
      expect(big).toHaveLength(1);
      const y = Number(big[0].getAttribute("cy"));
      unmount();
      return y;
    };
    expect(at("red")).toBeLessThan(at("yellow"));
    expect(at("yellow")).toBeLessThan(at("green"));
    expect(render(<SmallLight light={null} />).container.textContent).toBe("—");
  });
});
