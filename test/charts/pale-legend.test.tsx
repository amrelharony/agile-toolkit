import { render } from "@testing-library/react";
import { Area, AreaChart, Bar, BarChart, Legend } from "recharts";
import { describe, expect, it } from "vitest";
import { legendWithPale } from "@/components/charts/marks";

const data = [{ cause: "prompt", open: 2, closed: 1 }];
const content = legendWithPale({ closed: 0.2 });
const bands = legendWithPale(0.5);

/** The key beside a name: Recharts names both parts of an entry by class. */
function keyOf(container: HTMLElement, name: string) {
  const item = Array.from(container.querySelectorAll(".recharts-legend-item")).find(
    (li) => li.textContent === name
  );
  return item?.querySelector(".recharts-legend-icon");
}

describe("legendWithPale", () => {
  it("draws the pale series' key as pale as its bars, and leaves the other solid", () => {
    const { container } = render(
      <BarChart width={300} height={200} data={data}>
        <Legend content={content} />
        <Bar dataKey="open" fill="#5b4a99" isAnimationActive={false} />
        <Bar dataKey="closed" fill="#5b4a99" fillOpacity={0.2} isAnimationActive={false} />
      </BarChart>
    );
    expect(keyOf(container, "closed")).toHaveAttribute("fill-opacity", "0.2");
    expect(keyOf(container, "closed")).toHaveAttribute("stroke", "#5b4a99");
    expect(keyOf(container, "open")).toBeInTheDocument();
    expect(keyOf(container, "open")).not.toHaveAttribute("fill-opacity");
  });

  it("draws every key pale for bands that all are", () => {
    const { container } = render(
      <AreaChart width={300} height={200} data={data}>
        <Legend content={bands} />
        <Area dataKey="open" fill="#5b4a99" fillOpacity={0.5} isAnimationActive={false} />
        <Area dataKey="closed" fill="#2e7a3a" fillOpacity={0.5} isAnimationActive={false} />
      </AreaChart>
    );
    expect(keyOf(container, "open")).toHaveAttribute("fill-opacity", "0.5");
    expect(keyOf(container, "closed")).toHaveAttribute("fill-opacity", "0.5");
  });
});
