/** How fresh a runbook reads as its review, or the day it was set by hand, gets older. */

import { describe, expect, it } from "vitest";
import { daysSince, withFreshness } from "@/lib/runbooks/freshness";
import type { Runbook } from "@/lib/stores/workspace-types";

const runbook = (patch: Partial<Runbook> = {}): Runbook => ({
  id: "r",
  name: "DB failover",
  freshness: 5,
  completeness: 5,
  testedRecently: true,
  ...patch,
});
const read = (patch: Partial<Runbook>, today: string) =>
  withFreshness(runbook(patch), today).freshness;

describe("withFreshness", () => {
  it("falls as the review gets older, where it used to stay at the 5 it was saved with", () => {
    const reviewed = { lastReviewedAt: "2025-11-18" };
    expect(read(reviewed, "2025-12-18")).toBe(5); // 30 days
    expect(read(reviewed, "2025-12-19")).toBe(4);
    expect(read(reviewed, "2026-02-16")).toBe(4); // 90
    expect(read(reviewed, "2026-02-17")).toBe(3);
    expect(read(reviewed, "2026-05-17")).toBe(3); // 180
    expect(read(reviewed, "2026-05-18")).toBe(2);
    expect(read(reviewed, "2026-11-18")).toBe(2); // 365
    expect(read(reviewed, "2026-11-19")).toBe(1);
  });

  it("ages a value set by hand from the day it was set, whatever the review says", () => {
    const set = { freshnessSetAt: "2026-06-01", lastReviewedAt: "2024-01-10" };
    expect(read({ ...set, freshness: 4 }, "2026-06-01")).toBe(4);
    expect(read({ ...set, freshness: 4 }, "2026-08-30")).toBe(4); // 90 days on
    expect(read({ ...set, freshness: 4 }, "2026-08-31")).toBe(3);
    // One set low stays low until a review that old would be lower still.
    expect(read({ ...set, freshness: 2 }, "2026-08-31")).toBe(2);
    expect(read({ ...set, freshness: 2 }, "2027-06-02")).toBe(1);
  });

  it("takes the lower of the two for a runbook saved before the day was kept", () => {
    expect(read({ freshness: 2, lastReviewedAt: "2026-06-01" }, "2026-06-05")).toBe(2);
    expect(read({ freshness: 5, lastReviewedAt: "2025-01-01" }, "2026-06-05")).toBe(1);
  });

  it("has nothing to age from without a day, and leaves the record alone", () => {
    const r = runbook({ freshness: 3 });
    expect(withFreshness(r, "2030-01-01")).toBe(r);
    expect(read({ lastReviewedAt: "soon" }, "2030-01-01")).toBe(5);
  });
});

describe("daysSince", () => {
  it("counts calendar days, and a day still to come as today", () => {
    expect(daysSince("2026-03-28", "2026-03-30")).toBe(2); // over the clock change
    expect(daysSince("2026-04-02", "2026-03-30")).toBe(0);
    expect(daysSince(undefined, "2026-03-30")).toBeNull();
  });
});
