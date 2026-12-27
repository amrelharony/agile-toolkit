import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { A11yOpenIssuesChart } from "@/app/(tools)/a11y-tracker/charts";
import { OpenVulnsChart } from "@/app/(tools)/vuln-burndown/charts";

/**
 * Recharts sorts a legend by name unless told otherwise, so the severities
 * read Critical, High, Low, Medium. They go worst first, as they are drawn.
 */

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

const legend = (container: HTMLElement) =>
  Array.from(container.querySelectorAll(".recharts-legend-item-text")).map((e) => e.textContent);

describe("the severities in a chart's legend", () => {
  it("go worst first in Vulnerability Burn-Down", () => {
    const { container } = render(
      <OpenVulnsChart
        width={600}
        height={240}
        colors={{ critical: "#a00", high: "#a50", medium: "#aa0", low: "#0a0" }}
        data={[
          { date: "2026-10-01", critical: 1, high: 2, medium: 3, low: 4 },
          { date: "2026-10-08", critical: 1, high: 1, medium: 3, low: 5 },
        ]}
      />
    );
    expect(legend(container)).toEqual(["Critical", "High", "Medium", "Low"]);
  });

  it("go worst first in the Accessibility Audit Tracker, the total after them", () => {
    const { container } = render(
      <A11yOpenIssuesChart
        width={600}
        height={240}
        severityColor={{ critical: "#a00", serious: "#a50", moderate: "#aa0", minor: "#0a0" }}
        data={[
          { date: "2026-10-01", critical: 1, serious: 2, moderate: 3, minor: 4, total: 10 },
          { date: "2026-10-08", critical: 1, serious: 1, moderate: 3, minor: 5, total: 10 },
        ]}
      />
    );
    expect(legend(container)).toEqual(["Critical", "Serious", "Moderate", "Minor", "Total open"]);
  });
});
