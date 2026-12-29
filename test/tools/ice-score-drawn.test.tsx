import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IceRowValues, iceShare } from "@/app/(tools)/ice-score/ice-inputs";
import { scoreShare } from "@/components/prioritization/method-tool";
import { rankMethodRows } from "@/lib/prioritization/rank";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/** How full ICE's tubes are: each score of its ten steps, and an idea's beside the best one's. */

const widths = (fields: Record<string, number>) => {
  const row = {
    id: "r",
    framework: "ice",
    title: "An idea",
    fields,
    status: "scored",
    updatedAt: "2026-10-20T09:00:00.000Z",
  } as PrioritizationItem;
  const { container } = render(<IceRowValues ranked={rankMethodRows("ice", [row], [])[0]} />);
  return Array.from(container.querySelectorAll<HTMLElement>(".meter-fill"), (el) => el.style.width);
};

describe("ICE's drawings", () => {
  it("fills each score's tube by its own ten steps, an empty one not at all", () => {
    expect(widths({ impact: 6, confidence: 8, ease: 10 })).toEqual(["60%", "80%", "100%"]);
    expect(widths({ impact: 6 })).toEqual(["60%", "0%", "0%"]);
    // An off-scale score from an old backup stops at the end of its tube.
    expect([12, 3.5, -2, "7", undefined, "x"].map(iceShare)).toEqual([100, 35, 0, 70, 0, 0]);
  });

  it("fills a score's tube by the highest score, and draws none without one", () => {
    expect([432, 216, 0].map((s) => scoreShare(s, 432))).toEqual([100, 50, 0]);
    expect(scoreShare(null, 432)).toBeNull();
    expect(scoreShare(0, 0)).toBeNull();
  });
});
