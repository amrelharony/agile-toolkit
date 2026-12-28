import { describe, it, expect } from "vitest";
import { changePoints } from "@/lib/analytics/changepoint";
import { changepointMarkers } from "@/app/(tools)/velocity/changepoints";

/**
 * Velocity: the change-point test runs on the finished sprints only, so its
 * index must be looked up in that same list. It was looked up in the full
 * sprint list, so planned (unfinished) sprints listed before the finished
 * ones pushed every marker onto the wrong sprint.
 */

const sprints = [
  // Planned rows (completed 0) ahead of the finished ones.
  { name: "Plan A", completed: 0 },
  { name: "Plan B", completed: 0 },
  { name: "S1", completed: 10 },
  { name: "S2", completed: 10 },
  { name: "S3", completed: 10 },
  { name: "S4", completed: 10 },
  { name: "S5", completed: 10 },
  { name: "S6", completed: 10 },
  { name: "S7", completed: 10 },
  { name: "S8", completed: 10 },
  { name: "S9", completed: 10 },
  { name: "S10", completed: 10 },
  { name: "S11", completed: 30 },
  { name: "S12", completed: 30 },
  { name: "S13", completed: 30 },
  { name: "S14", completed: 30 },
  { name: "S15", completed: 30 },
];
// The client's rule: a sprint is finished once it has completed points.
const finished = sprints.filter((s) => s.completed > 0);

describe("Velocity changepoint markers", () => {
  it("anchors each marker to the first finished sprint at the new pace", () => {
    const points = changePoints(finished.map((s) => s.completed));
    expect(points.map((cp) => cp.index)).toEqual([10]);

    // S11 is the first at 30. The old test marked S15, four sprints late; the
    // old lookup, sprints[10], would land two rows early on S9.
    const markers = changepointMarkers(finished);
    expect(markers.map((m) => m.annotation.x)).toEqual(["S11"]);
    expect(markers[0].annotation.detail).toBe(
      "Completed points a sprint rose from about 10 to 30 at S11."
    );
    expect(sprints[points[0].index].name).toBe("S9");
    for (const m of markers) {
      expect(m.annotation.detail).toContain(`at ${m.annotation.x}.`);
    }
  });

  it("says it goes by the working day when the sprints differ in length", () => {
    const [marker] = changepointMarkers(finished, { perDay: true });
    expect(marker.annotation.detail).toBe(
      "Completed points a working day rose from about 10 to 30 at S11."
    );
  });

  it("has no markers below MIN_SAMPLE.changePoint (8) finished sprints", () => {
    expect(changepointMarkers(finished.slice(0, 3))).toEqual([]);
    // A jump in the last of seven is still noise, not a new pace.
    expect(changepointMarkers([...finished.slice(0, 6), { name: "S7", completed: 60 }])).toEqual(
      []
    );
  });
});
