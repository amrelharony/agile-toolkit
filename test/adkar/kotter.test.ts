// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import {
  KOTTER_LABEL,
  KOTTER_STEPS,
  kotterChecked,
  kotterDayError,
  kotterGap,
  kotterGaps,
  kotterSummary,
  kotterSummaryText,
  withKotterStep,
} from "@/lib/adkar/kotter";
import { readKotter } from "@/lib/adkar/read";
import { normalizeInitiative } from "@/lib/adkar/model";

/**
 * ADKAR's Kotter check (P3.10): eight steps in our own words, each Not yet,
 * Partly or Done; the summary line names the first gap; the reader keeps
 * what is valid and drops the rest.
 */

const TODAY = "2026-11-30";

const initiative = (extra: Partial<AdkarInitiative> = {}): AdkarInitiative => ({
  id: "i1",
  name: "Trunk-based development",
  startDate: "2026-09-01",
  currentStage: "desire",
  stageHistory: [
    { stage: "awareness", enteredAt: "2026-09-01" },
    { stage: "desire", enteredAt: "2026-09-21" },
  ],
  ...extra,
});

describe("the Kotter check", () => {
  it("has eight steps in order, each with our own label", () => {
    expect(KOTTER_STEPS).toHaveLength(8);
    expect(KOTTER_STEPS.map((s) => KOTTER_LABEL[s])).toEqual([
      "People see why it can't wait",
      "A group with enough pull leads it",
      "There's a clear picture of where we're going",
      "Many people want to help",
      "What's in the way is being removed",
      "Early wins are shown",
      "We keep going after the first wins",
      "It's part of how we work now",
    ]);
  });

  it("counts done and partly steps and names the first gap", () => {
    const kotter = {
      urgency: { status: "done" as const },
      coalition: { status: "done" as const },
      vision: { status: "partly" as const },
      volunteers: { status: "done" as const },
    };
    expect(kotterSummary(kotter)).toEqual({ done: 3, partly: 1, firstGap: "vision" });
    expect(kotterGap(kotter)).toBe("vision");
    expect(kotterSummaryText(kotter)).toBe(
      "3 of 8 done. First gap: There's a clear picture of where we're going"
    );
    expect(kotterGaps(kotter)).toEqual(["vision", "barriers", "wins", "momentum", "anchor"]);
  });

  it("reads an unchecked initiative as nothing done, and all eight done as no gap", () => {
    expect(kotterSummaryText(undefined)).toBe(
      "0 of 8 done. First gap: People see why it can't wait"
    );
    expect(kotterChecked(undefined)).toBe(false);
    const all = Object.fromEntries(KOTTER_STEPS.map((s) => [s, { status: "done" }]));
    expect(kotterSummaryText(all)).toBe("All 8 done.");
    expect(kotterGap(all)).toBeNull();
  });

  it("sets a step, keeps or clears its note, and dates the check", () => {
    let i = withKotterStep(initiative(), "urgency", {
      status: "partly",
      note: "  Shown at the   all-hands ",
      on: TODAY,
    });
    expect(i.kotter?.urgency).toEqual({
      status: "partly",
      note: "Shown at the all-hands",
      on: TODAY,
    });
    i = withKotterStep(i, "urgency", { status: "done" });
    expect(i.kotter?.urgency).toEqual({
      status: "done",
      note: "Shown at the all-hands",
      on: TODAY,
    });
    i = withKotterStep(i, "urgency", { note: null });
    expect(i.kotter?.urgency).toEqual({ status: "done", on: TODAY });
    expect(withKotterStep(i, "wins", { note: "x".repeat(400) }).kotter?.wins?.note).toHaveLength(
      300
    );
  });

  it("refuses an impossible or future day", () => {
    expect(kotterDayError("2026-02-31", TODAY)).toBe("Pick a real day.");
    expect(kotterDayError("2026-12-01", TODAY)).toBe("It can't be checked in the future.");
    expect(kotterDayError(TODAY, TODAY)).toBeNull();
  });

  it("reads stored steps, dropping unknown steps, statuses and bad days", () => {
    expect(
      readKotter({
        urgency: { status: "done", on: "2026-11-01", note: " ok " },
        coalition: { status: "maybe" },
        made_up: { status: "done" },
        vision: { status: "partly", on: "not a day", note: 4 },
      })
    ).toEqual({
      urgency: { status: "done", on: "2026-11-01", note: "ok" },
      vision: { status: "partly" },
    });
    expect(readKotter({})).toBeUndefined();
    expect(readKotter("nope")).toBeUndefined();
  });

  it("survives the initiative's reader, which keeps the valid steps", () => {
    const read = normalizeInitiative(
      { ...initiative(), kotter: { urgency: { status: "done" }, wins: { status: "?" } } },
      TODAY
    );
    expect(read?.kotter).toEqual({ urgency: { status: "done" } });
    expect(normalizeInitiative(initiative(), TODAY)).not.toHaveProperty("kotter");
  });
});
