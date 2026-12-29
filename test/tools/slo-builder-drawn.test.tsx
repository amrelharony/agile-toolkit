import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { todayLocalISO } from "@/lib/utils/formatters";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { BudgetCandle } from "@/app/(tools)/slo-builder/budget-candle";
import { SloBuilderClient } from "@/app/(tools)/slo-builder/slo-builder-client";

/** How tall the wax stands, in the drawing's units, from its painted shape. */
const wax = (left: number, burned = false, none = false) => {
  const { container } = render(
    <BudgetCandle left={left} rate={none ? null : 0.4} burned={burned} none={none} />
  );
  const candle = container.querySelector("svg")!;
  const shape = Array.from(candle.querySelectorAll("path"), (p) => p.getAttribute("d") ?? "")
    .map((d) => /^M16 48L16 ([\d.]+)L34 \1L34 48Z$/.exec(d))
    .find(Boolean);
  return { state: candle.getAttribute("data-candle"), tall: shape ? 48 - Number(shape[1]) : 0 };
};

describe("SLO builder: the budget as a candle", () => {
  it("stands as tall as the share that is left, exactly", () => {
    expect(wax(100)).toEqual({ state: "100", tall: 34 });
    expect(wax(50)).toEqual({ state: "50", tall: 17 });
    expect(wax(38.8).tall).toBeCloseTo(34 * 0.388, 1);
    expect(wax(1).tall).toBeCloseTo(0.34, 2);
  });

  it("never stands taller than whole or below the dish", () => {
    expect(wax(140).tall).toBe(34);
    expect(wax(-20).tall).toBe(0);
  });

  it("is a puddle once burned, and an empty dish where no errors are allowed", () => {
    expect(wax(0, true)).toEqual({ state: "out", tall: 0 });
    expect(wax(0, false, true)).toEqual({ state: "none", tall: 0 });
  });

  it("burns only while errors are being logged", () => {
    const flames = (rate: number) =>
      render(
        <BudgetCandle left={60} rate={rate} burned={false} none={false} />
      ).container.querySelectorAll(".ink-fill-warning").length;
    expect([flames(0), flames(0.2), flames(2)]).toEqual([0, 1, 1]);
  });
});

describe("SLO builder: the budget's bar", () => {
  const bar = (target: number, errorMinutes?: number) => {
    useWorkspaceStore.setState({
      sloBuilders: [
        {
          id: "sloBuilder:current",
          slos: [{ id: "s", name: "api", sliDescription: "2xx", target, windowDays: 30 }],
          burns:
            errorMinutes === undefined
              ? []
              : [{ id: "b", sloId: "s", date: todayLocalISO(), errorMinutes }],
        },
      ] as never,
    });
    const { container, unmount } = render(<SloBuilderClient />);
    const card = container.querySelector("[data-slo]")!;
    const seen = {
      filled: card.querySelector<HTMLElement>(".meter-fill")?.style.width,
      spills: card.querySelector("[data-over]") !== null,
    };
    unmount();
    return seen;
  };

  it("fills by the share used, and spills only once it is over", () => {
    expect(bar(0.999)).toEqual({ filled: "0%", spills: false });
    expect(Number.parseFloat(bar(0.999, 10.8).filled ?? "")).toBeCloseTo(25);
    // 43.2 minutes is all of a 99.9% budget over 30 days, not more than it.
    expect(bar(0.999, 43.2)).toEqual({ filled: "100%", spills: false });
    expect(bar(0.999, 60)).toEqual({ filled: "100%", spills: true });
  });

  it("has nothing to fill where no errors are allowed, until one is logged", () => {
    expect(bar(1)).toEqual({ filled: undefined, spills: false });
    expect(bar(1, 1)).toEqual({ filled: "100%", spills: true });
  });
});
