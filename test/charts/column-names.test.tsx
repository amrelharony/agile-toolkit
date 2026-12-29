import { render } from "@testing-library/react";
import { Bar, BarChart } from "recharts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColumnNames, columnRoom } from "@/components/charts/column-names";

describe("the names under a standing chart", () => {
  afterEach(() => vi.restoreAllMocks());

  it("get their column's width, and never less than a sprint's usual name needs", () => {
    expect(columnRoom(900, 9)).toBe(92);
    expect(columnRoom(900, 40)).toBe(72);
    expect(columnRoom(undefined, 0)).toBe(72);
  });

  it("cuts a long name to its column and leaves the others alone", () => {
    const data = ["Sprint 1", "The one before the summer holidays", "Sprint 3"].map((name) => ({
      name,
      points: 5,
    }));
    const { container } = render(
      <BarChart width={400} height={200} data={data}>
        <ColumnNames columns={data.length} />
        <Bar dataKey="points" isAnimationActive={false} />
      </BarChart>
    );
    const names = Array.from(
      container.querySelectorAll(".recharts-cartesian-axis-tick-value"),
      (el) => el.textContent
    );
    expect(names).toHaveLength(3);
    expect(names[0]).toBe("Sprint 1");
    expect(names[1]).toMatch(/^The one .*…$/);
    expect(names[2]).toBe("Sprint 3");
  });

  it("names the first, the newest and some between when not all fit", () => {
    // jsdom measures nothing: a letter is 6 px here, so a name is about 50.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      return new DOMRect(0, 0, (this.textContent ?? "").length * 6, 12);
    });
    const data = Array.from({ length: 30 }, (_, i) => ({ name: `Sprint ${i + 1}`, points: 5 }));
    const { container } = render(
      <BarChart width={400} height={200} data={data}>
        <ColumnNames columns={data.length} />
        <Bar dataKey="points" isAnimationActive={false} />
      </BarChart>
    );
    const named = Array.from(
      container.querySelectorAll(".recharts-cartesian-axis-tick-value"),
      (el) => Number(el.textContent?.replace("Sprint ", ""))
    );
    expect(named.length).toBeGreaterThan(2);
    expect(named.length).toBeLessThan(30);
    expect(named[0]).toBe(1);
    expect(named.at(-1)).toBe(30);
  });
});
