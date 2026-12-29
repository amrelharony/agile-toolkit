import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { sayDoScale, spreadArt, SPREAD_DOTS } from "@/app/(tools)/velocity/drawn";
import { SprintRow } from "@/app/(tools)/velocity/sprint-row";
import type { VelocityRow } from "@/app/(tools)/velocity/view";
import { sayDoRatio } from "@/lib/sprints/metrics";
import type { Sprint } from "@/lib/stores/workspace-types";

/** What the Velocity page draws from its numbers stands where the numbers say. */

vi.mock("@/components/motion/transition-link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

/** The y of the band's two edges and of every dot, from the drawing's own paths. */
function read(points: number[], spread: number) {
  const [band, mean, dots] = spreadArt(points, spread).strokes;
  const ys = Array.from(band.d.matchAll(/[ML][\d.]+ ([\d.]+)/g), (m) => Number(m[1]));
  return {
    top: Math.min(...ys),
    bottom: Math.max(...ys),
    mean: Number(/M3 ([\d.]+)/.exec(mean.d)?.[1]),
    dots: Array.from(dots.d.matchAll(/M([\d.]+) ([\d.]+)/g), (m) => [Number(m[1]), Number(m[2])]),
  };
}

describe("the spread's picture", () => {
  it("puts every sprint above or below the mean by its own distance, and the band one spread each way", () => {
    const { top, bottom, mean, dots } = read([20, 30, 40], 10);
    expect(mean).toBe(24);
    expect([top, bottom]).toEqual([6, 42]);
    expect(dots.map(([, y]) => y)).toEqual([42, 24, 6]);
    expect(dots.map(([x]) => x)).toEqual([7, 24, 41]);
  });

  it("keeps a sprint far outside the band inside the picture", () => {
    const { top, dots } = read([10, 10, 10, 50], 20);
    // The mean is 20: the last sprint is 30 over it, the band 20.
    expect(dots[3][1]).toBe(6);
    expect(top).toBe(12);
  });

  it("is flat when every sprint did the same", () => {
    const { top, bottom, dots } = read([30, 30, 30], 0);
    expect([top, bottom]).toEqual([24, 24]);
    expect(new Set(dots.map(([, y]) => y))).toEqual(new Set([24]));
  });

  it("shows the latest sprints when there are more than fit", () => {
    const { dots } = read(
      Array.from({ length: 30 }, (_, i) => i),
      8.8
    );
    expect(dots).toHaveLength(SPREAD_DOTS);
    // Only the later half is over the mean.
    expect(dots.every(([, y]) => y < 24)).toBe(true);
  });
});

describe("the scale of the say/do meters", () => {
  it("always has room past the commitment, and stops at twice it", () => {
    expect(sayDoScale([])).toBe(120);
    expect(sayDoScale([0, 85, 97])).toBe(120);
    expect(sayDoScale([90, 132])).toBe(140);
    expect(sayDoScale([90, 500])).toBe(200);
  });
});

describe("a sprint's say/do meter", () => {
  const sprint: Sprint = {
    id: "s1",
    name: "Sprint 1",
    startDate: "2026-01-05",
    endDate: "2026-01-18",
    status: "completed",
    pointsPlanned: 20,
  };
  const show = (committed: number, completed: number, sayDoTop = 120) => {
    const row: VelocityRow = {
      id: "s1",
      name: "Sprint 1",
      committed,
      completed,
      status: "completed",
      finished: true,
      sayDo: sayDoRatio(committed, completed),
      perDay: null,
      personDays: null,
    };
    const { container } = render(
      <SprintRow
        row={row}
        sprint={sprint}
        selected={false}
        readOnly
        sayDoTop={sayDoTop}
        today="2026-02-01"
      />
    );
    return container;
  };

  it("fills by the percentage beside it, with the commitment's flag at 100", () => {
    const row = show(20, 18);
    expect(screen.getByText(/Say\/do 90%/)).toBeInTheDocument();
    const fill = row.querySelector<HTMLElement>(".meter-fill")!;
    expect(fill.style.width).toBe("75%");
    expect(fill).toHaveClass("bg-success");
    const flag = row.querySelector(".meter")!.parentElement!.querySelector("svg")!;
    const at = /calc\(([\d.]+)% - 2.5px\)/.exec(flag.getAttribute("style") ?? "")?.[1];
    expect(Number(at)).toBeCloseTo((100 / 120) * 100, 3);
  });

  it("is empty for nothing done, full past twice the commitment, and absent without one", () => {
    expect(show(20, 0).querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("0%");
    const over = show(10, 45, 200);
    expect(over.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("100%");
    expect(over.querySelector("[data-over]")).not.toBeNull();
    const none = show(0, 12);
    expect(none.querySelector(".meter")).toBeNull();
    expect(within(none).getByText("No commitment to compare with")).toBeInTheDocument();
  });
});
