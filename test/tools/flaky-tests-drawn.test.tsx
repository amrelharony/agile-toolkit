import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StatusArt } from "@/app/(tools)/flaky-tests/status-art";
import { TestCard } from "@/app/(tools)/flaky-tests/test-card";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FlakyTest } from "@/lib/stores/workspace-types";

/** What a flaky test's card draws from its numbers: the jar's label, the tube and its flag. */

const TODAY = "2026-06-30";
const show = (over: Partial<FlakyTest>) => {
  const test: FlakyTest = {
    id: "t",
    name: "checkout",
    failures: 3,
    runs: 40,
    failureRate: 0.075,
    status: "active",
    firstSeenAt: "2026-06-01",
    ...over,
  };
  const on = vi.fn();
  const { container } = render(
    <TooltipProvider>
      <TestCard
        test={test}
        today={TODAY}
        editing={false}
        onEdit={on}
        onCancel={on}
        onSave={on}
        onStatus={on}
        onRemove={on}
      />
    </TooltipProvider>
  );
  const art = container.querySelector<SVGElement>("svg[data-ink]")!;
  const tube = container.querySelector<HTMLElement>(".meter")!;
  return {
    art: art.dataset.ink,
    label: art.parentElement!.textContent,
    fill: tube.querySelector<HTMLElement>(".meter-fill")!,
    flag: tube.parentElement!.querySelector<SVGElement>(":scope > svg")!,
    dashed: tube.parentElement!.parentElement!.className.includes("border-dashed"),
  };
};

describe("a flaky test's picture", () => {
  it.each([
    ["active", null, false, "flaky-flicker", ""],
    ["fixed", null, false, "flaky-plaster", ""],
    ["quarantined", 0, false, "flaky-jar", "0"],
    ["quarantined", 13, false, "flaky-jar", "13"],
    ["quarantined", 14, true, "flaky-jar-cracked", "14"],
    ["quarantined", 1200, true, "flaky-jar-cracked", "999+"],
    ["quarantined", null, false, "flaky-jar", "?"],
  ] as const)("is, %s for %s days, too long: %s, %s", (status, days, tooLong, ink, label) => {
    const { container } = render(<StatusArt status={status} days={days} tooLong={tooLong} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-ink", ink);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toBe(label);
  });

  it("cracks the jar on the day the page starts to warn", () => {
    expect(show({ status: "quarantined", quarantinedAt: "2026-06-17" })).toMatchObject({
      art: "flaky-jar",
      label: "13",
    });
    expect(show({ status: "quarantined", quarantinedAt: "2026-06-16" })).toMatchObject({
      art: "flaky-jar-cracked",
      label: "14",
    });
  });
});

describe("the tube beside a rate", () => {
  it.each([
    ["never failed", { failures: 0, runs: 40 }, "0%", false],
    ["one run in three hundred", { failures: 1, runs: 320 }, "0.3125%", false],
    ["at the limit", { failures: 8, runs: 40 }, "20%", false],
    ["past it", { failures: 9, runs: 40 }, "22.5%", true],
    ["every time", { failures: 40, runs: 40 }, "100%", true],
    ["past it, but fixed", { failures: 9, runs: 40, status: "fixed" as const }, "22.5%", false],
  ])("holds the rate itself: %s", (_, counts, width, high) => {
    const { fill, flag, dashed } = show(counts);
    expect(fill.style.width).toBe(width);
    expect(fill.classList.contains("bg-danger")).toBe(high);
    expect(flag.style.left).toContain("20%");
    expect(dashed).toBe(false);
  });

  it("is only dashed in while the rate is a guess", () => {
    expect(show({ failures: 3, runs: 9 }).dashed).toBe(true);
    expect(show({ failures: 3, runs: 10 }).dashed).toBe(false);
    const none = show({ failures: undefined, runs: undefined, failureRate: undefined as never });
    expect(none.dashed).toBe(true);
    expect(none.fill.style.width).toBe("0%");
  });
});
