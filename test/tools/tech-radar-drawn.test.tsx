import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  DOT_RADIUS,
  NAME_HEIGHT,
  RADAR_CENTER,
  RADAR_RADIUS,
  RADAR_SIZE,
  placeBlips,
} from "@/app/(tools)/tech-radar/place-blips";
import { RadarChart } from "@/app/(tools)/tech-radar/radar-chart";

/**
 * The drawn radar: a tail on the dots that moved lately and on no other, and
 * the dots of both quadrants beside the rings' names clear of them. On a phone
 * the words and the numbers are larger, for a radar half as wide.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { TechRadarClient } from "@/app/(tools)/tech-radar/tech-radar-client";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const blip = (id: string, movedAt: string, addedAt?: string) => ({
  id,
  name: id,
  ring: "trial",
  quadrant: "tools",
  movedAt,
  addedAt,
});

beforeEach(() => localStorage.clear());

function open(blips: ReturnType<typeof blip>[]) {
  localStorage.setItem("agile-toolkit:tech-radar", JSON.stringify(blips));
  render(<TechRadarClient />);
  const radar = screen.getByRole("img", { name: "Technology radar chart" });
  return Array.from(radar.querySelectorAll("[data-tail]")).map((t) => t.getAttribute("data-tail"));
}

describe("the tail of a moved blip", () => {
  it("is on the ones the page counts as recently moved, and on no other", () => {
    const added = daysAgo(3);
    const tails = open([
      blip("moved", daysAgo(3), daysAgo(90)),
      blip("just added", added, added),
      blip("long ago", daysAgo(45), daysAgo(90)),
      blip("no date", "not a date"),
      blip("next year", daysAgo(-300)),
    ]);
    expect(tails).toEqual(["moved"]);
    expect(screen.getByText("Recently moved").parentElement!.nextElementSibling).toHaveTextContent(
      "1"
    );
  });

  it("is a line, also on a radar with one blip", () => {
    expect(open([blip("only", daysAgo(1))])).toEqual(["only"]);
    const d = document.querySelector("[data-tail]")!.getAttribute("d")!;
    expect(d).toMatch(/^(M[-\d.]+ [-\d.]+L[-\d.]+ [-\d.]+){3}$/);
  });
});

describe("the dots beside the rings' names", () => {
  it("stay off them, above the axis and below it", () => {
    for (const ring of [1, 2, 3]) {
      for (const sector of [0, 1]) {
        const wedge = Array.from({ length: 6 }, (_, i) => ({ id: `b-${i}`, ring, sector }));
        for (const { y } of placeBlips(wedge)) {
          expect(Math.abs(y - RADAR_CENTER) - DOT_RADIUS).toBeGreaterThan(NAME_HEIGHT / 2);
        }
      }
    }
  });
});

describe("a tail beside the rings' names", () => {
  it("lies on the side away from them", () => {
    for (let n = 0; n < 24; n++) {
      const only = { id: `t-${n}`, name: "t", num: 1, moved: true, ring: "assess" as const };
      const { container, unmount } = render(
        <RadarChart blips={[{ ...only, quadrant: n % 2 ? "tools" : "languages_frameworks" }]} />
      );
      const y = Number(container.querySelector("[data-blip-id] circle")!.getAttribute("cy"));
      const ends = container.querySelector("[data-tail]")!.getAttribute("d")!.split("L").slice(1);
      for (const end of ends) {
        const off = parseFloat(end.split(" ")[1]) - RADAR_CENTER;
        expect(Math.sign(off)).toBe(Math.sign(y - RADAR_CENTER));
        expect(Math.abs(off)).toBeGreaterThan(NAME_HEIGHT / 2);
      }
      unmount();
    }
  });
});

describe("the radar on a phone", () => {
  afterEach(() => vi.restoreAllMocks());

  const chart = (width: number) => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, width, width)
    );
    const { container } = render(
      <RadarChart
        blips={["a", "b", "c"].map((id, i) => ({
          id,
          name: id,
          num: i + 1,
          moved: false,
          ring: "hold",
          quadrant: "tools",
        }))}
      />
    );
    const svg = container.querySelector("svg")!;
    const px = (t: Element) => (Number(t.getAttribute("font-size")) * width) / RADAR_SIZE;
    return { svg, sizes: Array.from(svg.querySelectorAll("text")).map(px) };
  };

  it("writes its words and numbers at 12 px, as on a wide screen", () => {
    for (const width of [332, 460]) expect(Math.min(...chart(width).sizes)).toBeGreaterThan(11.9);
  });

  it("keeps every larger dot in its ring", () => {
    const { svg } = chart(332);
    for (const dot of Array.from(svg.querySelectorAll("[data-blip-id] circle"))) {
      const [x, y, r] = ["cx", "cy", "r"].map((a) => Number(dot.getAttribute(a)));
      const away = Math.hypot(x - RADAR_CENTER, y - RADAR_CENTER);
      expect(r).toBeGreaterThan(DOT_RADIUS);
      expect(away - r).toBeGreaterThan((RADAR_RADIUS * 3) / 4);
      expect(away + r).toBeLessThan(RADAR_RADIUS);
    }
  });
});
