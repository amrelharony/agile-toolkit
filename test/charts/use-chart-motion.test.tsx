/** How a chart decides whether it may draw itself in (components/charts/use-chart-motion.ts). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const quiet = vi.hoisted(() => vi.fn<(route: string | null) => boolean>(() => false));
vi.mock("@/lib/notify/quiet-now", () => ({ isQuietNow: quiet }));
vi.mock("next/navigation", () => ({ usePathname: () => "/standup" }));

import { useChartMotion } from "@/components/charts/use-chart-motion";
import { DUR } from "@/lib/motion/durations";

describe("useChartMotion", () => {
  beforeEach(() => quiet.mockReset().mockReturnValue(false));

  it("draws in once in the data's time, and leaves reduced motion to Recharts", () => {
    const { result } = renderHook(() => useChartMotion());
    expect(result.current).toEqual({
      isAnimationActive: "auto",
      animationDuration: DUR.data,
      animationEasing: "ease",
    });
    expect(quiet).toHaveBeenCalledWith("/standup");
  });

  it("appears already drawn in a quiet context, and stays so when the quiet ends", () => {
    quiet.mockReturnValue(true);
    const { result, rerender } = renderHook(() => useChartMotion());
    expect(result.current.isAnimationActive).toBe(false);
    quiet.mockReturnValue(false);
    rerender();
    expect(result.current.isAnimationActive).toBe(false);
  });
});
