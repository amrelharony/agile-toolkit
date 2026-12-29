import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hasCurve, kanoCurve } from "@/app/(tools)/kano-model/kano-art";
import { featureView, kanoRows } from "@/app/(tools)/kano-model/model";
import { BetterWorsePlot } from "@/app/(tools)/kano-model/results";
import { FeatureRow } from "@/app/(tools)/kano-model/rows";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/** Kano's drawn parts: each feature's own curve, and the map its Better and Worse put it on. */

const counts = (A: number, O: number, M: number, I: number, R = 0, Q = 0) => ({
  kanoA: A,
  kanoO: O,
  kanoM: M,
  kanoI: I,
  kanoR: R,
  kanoQ: Q,
  kanoN: A + O + M + I + R + Q,
});
const feature = (id: string, fields: Record<string, number | string>) =>
  ({
    id,
    framework: "kano",
    title: `Feature ${id}`,
    fields,
    status: "scored",
    updatedAt: "2026-10-20T09:00:00.000Z",
  }) as PrioritizationItem;

describe("a feature's Kano curve", () => {
  it("runs from Worse without it to Better with it, on one scale up and down", () => {
    // 24 is "feels nothing"; a full 1 is 19 away from it, up or down.
    expect(kanoCurve(1, -1)).toMatchObject({ from: 43, to: 5 });
    expect(kanoCurve(0.5, -0.5)).toMatchObject({ from: 33.5, to: 14.5 });
    expect(kanoCurve(0, 0)).toEqual({ from: 24, to: 24, line: "M5 24Q36 24 67 24" });
    // A figure past 1 from a damaged backup stays in the picture.
    expect(kanoCurve(3, -7)).toMatchObject({ from: 43, to: 5 });
  });

  it("bends early for what only hurts when it's missing, late for a delight", () => {
    const bend = (b: number, w: number) => Number(/Q([\d.]+) /.exec(kanoCurve(b, w).line)?.[1]);
    expect(bend(0, -1)).toBe(5);
    expect(bend(1, 0)).toBe(67);
    // As much one way as the other: straight through the middle.
    expect(bend(0.7, -0.7)).toBe(36);
  });

  const drawnIn = (fields: Record<string, number | string>) => {
    const { container, unmount } = render(
      <TooltipProvider>
        <FeatureRow
          feature={featureView(kanoRows([feature("a", fields)])[0])}
          onEdit={() => {}}
          onRemove={() => {}}
        />
      </TooltipProvider>
    );
    const seen = {
      curve: container.querySelector("[data-kano-curve]") !== null,
      faces: Array.from(container.querySelectorAll('[data-ink^="face-"]'), (el) =>
        el.getAttribute("data-ink")
      ),
    };
    unmount();
    return seen;
  };

  it("is drawn from three answers on, and never against the category's name", () => {
    expect(drawnIn(counts(1, 2, 1, 1)).curve).toBe(true);
    expect(drawnIn(counts(1, 1, 0, 0)).curve).toBe(false);
    expect(drawnIn(counts(1, 1, 1, 1, 9)).curve).toBe(false);
    expect([hasCurve("reverse"), hasCurve("questionable"), hasCurve("must-be")]).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("gives way to the two faces of the one person asked", () => {
    expect(drawnIn({ functional: "like", dysfunctional: "live_with" })).toEqual({
      curve: false,
      faces: ["face-likes", "face-puts-up"],
    });
    expect(drawnIn({})).toEqual({ curve: false, faces: [] });
    expect(drawnIn({ category: "must-be" })).toEqual({ curve: false, faces: [] });
  });
});

describe("the Better vs Worse map", () => {
  it("puts 0 and 1 as far from its edges as each other, and a half in the middle", () => {
    const { container } = render(
      <BetterWorsePlot
        rows={kanoRows([
          feature("a", counts(0, 9, 0, 0)),
          feature("b", counts(0, 0, 0, 9)),
          feature("c", counts(2, 2, 2, 2)),
        ])}
      />
    );
    const at = Array.from(
      container.querySelectorAll<HTMLElement>("[title^='Feature'][style*=left]"),
      (el) => [el.title, el.style.left, el.style.top]
    );
    const spot = (id: string) => at.find(([t]) => t === `Feature ${id}`)?.slice(1);
    expect(spot("a")).toEqual(["calc(94% + 0px)", "calc(6% + 0px)"]);
    expect(spot("b")).toEqual(["calc(6% + 0px)", "calc(94% + 0px)"]);
    expect(spot("c")).toEqual(["calc(50% + 0px)", "calc(50% + 0px)"]);
  });
});
