import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Calendar } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

/**
 * A compact StatCard label wraps to a second line instead of losing its end:
 * in Release Planner's 2-up forecast row on a phone, "To commit (P85)" showed
 * as "To commit (P…". jsdom has no layout, so these pin the classes that do it.
 */

describe("compact StatCard label", () => {
  it("wraps to more lines instead of truncating", () => {
    render(<StatCard variant="compact" label="To commit (P85)" icon={Calendar} value="Mar 28" />);
    const label = screen.getByText("To commit (P85)");
    expect(label).toHaveClass("line-clamp-3", "break-words", "min-w-0");
    expect(label).not.toHaveClass("truncate");
  });

  it("keeps the icon on the first line of a wrapped label", () => {
    const { container } = render(
      <StatCard variant="compact" label="Scope to forecast" icon={Calendar} value="207 pts" />
    );
    const row = screen.getByText("Scope to forecast").parentElement!;
    expect(row).toHaveClass("items-start");
    expect(row).not.toHaveClass("items-center");
    expect(container.querySelector("svg")).toHaveClass("shrink-0", "mt-px");
  });

  it("the default (hero) variant's label wraps too", () => {
    // Velocity's four tiles on a 1024 px screen: "Met the commit…".
    render(<StatCard label="Met the commitment" value="2 of 4" />);
    const label = screen.getByText("Met the commitment");
    expect(label).toHaveClass("line-clamp-3", "break-words", "min-w-0");
    expect(label).not.toHaveClass("truncate");
  });
});

describe("StatCard unit", () => {
  const said = (unit: string, variant: "default" | "compact") =>
    render(<StatCard variant={variant} label="Oldest" value={21} unit={unit} />).container
      .textContent;

  it("stands apart when it is a word, so it isn't read as one with the number", () => {
    for (const variant of ["default", "compact"] as const) {
      expect(said("sprints", variant)).toBe("Oldest21 sprints");
      expect(said("d", variant)).toBe("Oldest21d");
      expect(said("%", variant)).toBe("Oldest21%");
    }
  });
});
