import { describe, expect, it, vi } from "vitest";
import { labelInSentence } from "@/lib/assessments/format";
import { groupLabel, wrapLabel } from "@/app/(tools)/flow-games/group-label";
import { boxLines } from "@/app/(tools)/team-topologies/components/team-map";
import { markersByBucket } from "@/app/(tools)/cycle-time/charts";
import { PERCENTILE_MARKERS } from "@/app/(tools)/cycle-time/chart-text";
import { chartTheme } from "@/components/charts/chart-theme";
import {
  loadedOverallPanel,
  loadedOverallStart,
  preloadOverall,
} from "@/app/(tools)/retro/components/overall-chunks";

/**
 * The small helpers behind the Phase 3 browser-pass fixes: a round's label
 * inside a sentence keeps its month's capital, a chart's group label wraps
 * between words, a team box's long name takes two lines, two cycle-time
 * percentiles in one bucket share one label, and the overall retro's form and
 * panel are kept once fetched.
 */

describe("labelInSentence", () => {
  it("lowers a plain first word and leaves a date's month alone", () => {
    expect(labelInSentence("Last round")).toBe("last round");
    expect(labelInSentence("28 Oct 2026")).toBe("28 Oct 2026");
    expect(labelInSentence("Round 28 Oct 2026")).toBe("round 28 Oct 2026");
  });

  it("leaves an acronym or a one-letter word as it was", () => {
    expect(labelInSentence("Q4 check")).toBe("Q4 check");
    expect(labelInSentence("SAFe round")).toBe("SAFe round");
    expect(labelInSentence("A round")).toBe("A round");
  });
});

describe("groupLabel", () => {
  it("shortens a group's name to what its width holds", () => {
    const name = "Round 2: one at a time";
    expect(groupLabel(name, 12)).toEqual(["Round 2: one", "at a time"]);
    expect(groupLabel(name, 5)).toEqual(["Round", "2"]);
    expect(groupLabel(name, 3)).toEqual(["2"]);
    expect(groupLabel("Batches of 20", 5)).toEqual(["20"]);
  });
});

describe("wrapLabel", () => {
  it("wraps between words within the width", () => {
    expect(wrapLabel("Batches of 20", 8)).toEqual(["Batches", "of 20"]);
    expect(wrapLabel("Batches of 20", 20)).toEqual(["Batches of 20"]);
  });

  it("keeps a word longer than the width whole on its own line", () => {
    expect(wrapLabel("Unfinished work", 5)).toEqual(["Unfinished", "work"]);
  });
});

describe("boxLines", () => {
  it("keeps a short name on one line", () => {
    expect(boxLines("Payments")).toEqual(["Payments"]);
  });

  it("splits a long name between words, never mid-word", () => {
    expect(boxLines("Engineering Enablement")).toEqual(["Engineering", "Enablement"]);
  });

  it("cuts only what two lines can't hold", () => {
    const [first, second] = boxLines("Customer Identity and Access Management Platform");
    expect(first).toBe("Customer Identity");
    expect(second.endsWith("…")).toBe(true);
    expect(second.length).toBeLessThanOrEqual(18);
  });
});

describe("markersByBucket", () => {
  it("puts two percentiles in one bucket on one line, in order", () => {
    const groups = markersByBucket({ median: 3, p85: 9, p95: 12 });
    expect(groups.map((g) => [g.bucket, g.marks.map((m) => m.label)])).toEqual([
      ["3-4 days", ["P50"]],
      ["8-14 days", ["P85", "P95"]],
    ]);
  });

  it("leaves out a percentile not yet quoted", () => {
    expect(markersByBucket({ median: 2, p85: null, p95: null })).toEqual([
      { bucket: "2 days", marks: [PERCENTILE_MARKERS[0]] },
    ]);
  });

  it("never draws P50 in the bars' colour", () => {
    expect(PERCENTILE_MARKERS[0].color).not.toBe(chartTheme.colors.cyan);
  });
});

describe("the overall retro's chunks", () => {
  it("keeps the form and the panel once fetched, so a board draws them at once", async () => {
    expect(loadedOverallStart()).toBeNull();
    expect(loadedOverallPanel()).toBeNull();
    preloadOverall();
    await vi.waitFor(
      () => {
        expect(loadedOverallStart()).toBeTypeOf("function");
        expect(loadedOverallPanel()).toBeTypeOf("function");
      },
      { timeout: 15000, interval: 50 }
    );
  });
});
