import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { KpiLight } from "@/app/(tools)/health-dashboard/components/kpi-indicators";
import { KpiDial, LimitStrip, scaleOf } from "@/app/(tools)/health-dashboard/components/kpi-dial";
import {
  DEFAULT_THRESHOLDS,
  HEALTH_KPI_IDS,
  kpiStatus,
  type TrafficStatus,
} from "@/lib/health-dashboard/settings";

/** The dashboard's dials: the needle stands in the band whose light the KPI has. */

const COLOR: Record<TrafficStatus, string> = {
  green: "var(--success)",
  amber: "var(--warning)",
  red: "var(--danger)",
};

describe("a KPI's dial", () => {
  it("has the light's own colour under the needle, for every value", () => {
    for (const id of HEALTH_KPI_IDS) {
      for (let v = 0; v <= 100; v++) {
        const { bands } = scaleOf(id, DEFAULT_THRESHOLDS[id], v);
        const under = bands.find((b) => v < b.to) ?? bands[bands.length - 1];
        expect(under.color, `${id} at ${v}`).toBe(COLOR[kpiStatus(id, v)!]);
      }
    }
  });

  it("leaves out a band no value falls in", () => {
    const { bands } = scaleOf("critical-impediments", { green: 0, amber: 0 }, 0);
    expect(bands.map((b) => b.color)).toEqual([COLOR.green, COLOR.red]);
    const all = scaleOf("predictability", { green: 0, amber: 0 }, 50).bands;
    expect(all.map((b) => b.color)).toEqual([COLOR.green]);
  });

  it("runs on for a value further out, and stops at three times as far", () => {
    const at = (v: number | null) => scaleOf("open-blockers", { green: 0, amber: 2 }, v).max;
    expect(at(null)).toBe(4.5);
    expect(at(3)).toBe(4.5);
    expect(at(9)).toBe(9.5);
    expect(at(400)).toBe(12.5);
  });

  it("has no needle without a value", () => {
    const { container } = render(
      <KpiDial id="predictability" limits={{ green: 80, amber: 60 }} value={null} />
    );
    expect(container.querySelector("[data-gauge]")).toHaveAttribute("data-gauge", "empty");
  });

  it("stands in the scale's own place, and stops at its end past it", () => {
    const needle = (value: number) => {
      const { container, unmount } = render(
        <KpiDial id="open-blockers" limits={{ green: 0, amber: 2 }} value={value} />
      );
      const at = Number(container.querySelector("[data-gauge]")!.getAttribute("data-gauge"));
      unmount();
      return at;
    };
    // Green up to 0, amber up to 2: the scale runs from -0.5 to 4.5, and to 9.5 for a 9.
    expect(needle(0)).toBe(10);
    expect(needle(2)).toBe(50);
    expect(needle(9)).toBe(95);
    expect(needle(5000)).toBe(100);
  });
});

describe("the strip over the limits", () => {
  const widths = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLElement>(".meter-fill")).map((e) => e.style.width);

  it("is cut at the limits, with a flag only for a value", () => {
    const { container, rerender } = render(
      <LimitStrip id="predictability" limits={{ green: 80, amber: 60 }} value={67} />
    );
    expect(widths(container)).toEqual(["60%", "20%", "20%"]);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    rerender(<LimitStrip id="predictability" limits={{ green: 100, amber: 0 }} value={null} />);
    expect(widths(container)).toEqual(["100%"]);
    expect(container.querySelectorAll("svg")).toHaveLength(0);
  });
});

describe("a KPI's traffic light", () => {
  it("is named by its status, and by what is missing without one", () => {
    const { getByRole, rerender } = render(<KpiLight status="amber" emptyLabel="No data" />);
    expect(getByRole("img", { name: "Needs attention" }).querySelector("svg")).toHaveAttribute(
      "data-lit",
      "amber"
    );
    rerender(<KpiLight status={null} emptyLabel="Not enough data" />);
    expect(getByRole("img", { name: "Not enough data" }).querySelector("svg")).toHaveAttribute(
      "data-lit",
      "none"
    );
  });
});
