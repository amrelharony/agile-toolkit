import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { TeamFlow, flowLines, lineWidth, type FlowPerson } from "@/components/boards/team-flow";

const go = (from: number | null, to: number | null, n = 1): FlowPerson[] =>
  Array.from({ length: n }, () => ({ from, to }));

describe("flowLines", () => {
  it("draws nothing for nobody, or for people in no team before or after", () => {
    expect(flowLines([], 2, 2)).toEqual({ lines: [], joining: 0, leaving: 0 });
    expect(flowLines(go(null, null, 3), 2, 2).lines).toEqual([]);
  });

  it("runs a team's one line from the middle of its row to the middle of the other", () => {
    const { lines } = flowLines(go(0, 1, 4), 2, 4);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ from: 0, to: 1, count: 4 });
    expect(lines[0].y1).toBeCloseTo(25);
    expect(lines[0].y2).toBeCloseTo(37.5);
  });

  it("shares a team's row between its lines by their people, in the order they arrive", () => {
    const { lines } = flowLines([...go(0, 1, 1), ...go(0, 0, 3)], 1, 2);
    const up = lines.find((l) => l.to === 0)!;
    const down = lines.find((l) => l.to === 1)!;
    // Three quarters of the share in the upper line, a quarter in the lower one.
    expect(up.y1).toBeCloseTo(50 - 0.125 * 56);
    expect(down.y1).toBeCloseTo(50 + 0.375 * 56);
  });

  it("gives people who join or leave a row of their own, after the last team", () => {
    const flow = flowLines([...go(null, 0, 2), ...go(1, null)], 2, 1);
    expect(flow).toMatchObject({ joining: 2, leaving: 1 });
    // Three rows before (two teams and the joiners), two after (a team and the leavers).
    expect(flow.lines.find((l) => l.from === null)!.y1).toBeCloseTo((2.5 / 3) * 100);
    expect(flow.lines.find((l) => l.to === null)!.y2).toBeCloseTo(75);
  });

  it("keeps every line inside the picture with many teams and people", () => {
    const crowd = Array.from({ length: 60 }, (_, i) => ({ from: i % 12, to: (i * 7) % 11 }));
    for (const l of flowLines(crowd, 12, 11).lines) {
      expect(l.y1).toBeGreaterThan(0);
      expect(l.y1).toBeLessThan(100);
      expect(l.y2).toBeGreaterThan(0);
      expect(l.y2).toBeLessThan(100);
    }
  });
});

describe("lineWidth", () => {
  it("is twice as thick for twice as many people, and never too thick for its row", () => {
    expect(lineWidth(2, 4)).toBeCloseTo(lineWidth(1, 4) * 2);
    expect(lineWidth(40, 40)).toBeCloseTo(11);
    expect(lineWidth(20, 40)).toBeCloseTo(5.5);
    // One among very many still shows.
    expect(lineWidth(1, 40)).toBeCloseTo(1.4);
  });
});

describe("TeamFlow", () => {
  const before = [{ name: "Checkout", tone: "wood" as const }, { name: "Search" }];
  const after = [{ name: "Buying" }];

  it("shows both sides, how many are in each team, and one line for each way people go", () => {
    const { container } = render(
      <TeamFlow
        before={before}
        after={after}
        people={[...go(0, 0, 3), ...go(1, null), ...go(null, 0)]}
        outside={{ before: "Joining", after: "Leaving" }}
      />
    );
    const picture = container.firstElementChild!;
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(picture.textContent).toBe("Checkout3Search1Joining1Buying4Leaving1");
    expect(
      Array.from(picture.querySelectorAll("[data-flow]"), (p) => p.getAttribute("data-flow"))
    ).toEqual(["3", "1", "1"]);
  });

  it("draws fourteen heads at most, and says how many more there are", () => {
    const { container } = render(
      <TeamFlow
        before={before}
        after={after}
        people={go(0, 0, 50)}
        outside={{ before: "Joining", after: "Leaving" }}
      />
    );
    const tallies = Array.from(container.querySelectorAll("[data-tally]"), (t) =>
      t.getAttribute("data-tally")
    );
    expect(tallies).toEqual(["14/14", "14/14"]);
    expect(container.textContent).toBe("Checkout50+36Search0Buying50+36");
  });

  it("draws nothing when nobody goes anywhere", () => {
    const { container } = render(
      <TeamFlow
        before={before}
        after={after}
        people={go(null, null, 2)}
        outside={{ before: "Joining", after: "Leaving" }}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
