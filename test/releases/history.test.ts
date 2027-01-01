import { describe, expect, it } from "vitest";
import { gateResults, reopenRelease, shipRelease, withTeamGates } from "@/lib/releases/auto-gates";
import { releaseStats, shipEvents } from "@/lib/releases/model";
import type { Release, ReleaseReadiness } from "@/lib/stores/workspace-types";

const original = { id: "perf", label: "Performance", description: "p75 under budget" };
const revised = { ...original, label: "Field trial", description: "Test on three devices" };
const plan = (id: string): Release => ({
  id,
  name: id,
  plannedDate: "2026-12-22",
  status: "planning",
  gates: { perf: true },
});
const doc: ReleaseReadiness = { id: "team", gates: [original], releases: [] };
const ship = (id: string, fixes?: string) => shipRelease(plan(id), doc, {}, "2026-12-23", fixes);

describe("release history", () => {
  it("preserves shipped labels, criteria and results, including earlier ships, and rechecks plans", () => {
    const sent = ship("first");
    const open = shipRelease({ ...plan("second"), gates: {} }, doc, {}, "2026-12-23");
    const current = withTeamGates({ ...doc, releases: [sent, open, plan("third")] }, [revised]);
    expect(gateResults(sent, current, {})).toMatchObject([{ ...original, passed: true }]);
    expect(gateResults(open, current, {})).toMatchObject([{ ...original, passed: false }]);
    expect(gateResults(current.releases[2], current, {})).toMatchObject([
      { ...revised, passed: false },
    ]);
    const reopened = reopenRelease(sent, current);
    expect(reopened.previousShips?.[0].gateSnapshot).toEqual([original]);
    expect(gateResults(reopened, current, {})).toMatchObject([{ ...revised, passed: false }]);
    expect(releaseStats(current).skippedByGate).toMatchObject([
      { label: "Performance", skipped: 1, of: 2 },
    ]);
  });

  it("protects a legacy ship on the first edit without claiming to recover earlier edits", () => {
    const legacy = { ...ship("old"), gateSnapshot: undefined };
    const current = withTeamGates({ ...doc, releases: [legacy] }, [revised]);
    expect(gateResults(current.releases[0], current, {})).toMatchObject([
      { ...original, passed: true },
    ]);
  });

  it("invalidates changed conditions only, not a move or a change of whitespace", () => {
    const list = { ...doc, releases: [plan("third")] };
    const stricter = withTeamGates(list, [{ ...original, description: "p99 under budget" }]);
    expect(stricter.releases[0].gates.perf).toBeFalsy();
    expect(
      withTeamGates(list, [{ ...original, label: " Performance " }]).releases[0].gates.perf
    ).toBe(true);
    expect(list.releases[0].gates.perf).toBe(true);
  });
  it.each([
    [ship("a", "b"), ship("b", "a")],
    [ship("a", "b"), ship("b", "c"), ship("c", "a")],
  ])("breaks old circular fixes while preserving real same-day fixes", (...releases) => {
    const events = shipEvents({ ...doc, releases });
    expect(events.filter((s) => s.fixes)).toHaveLength(events.length - 1);
    expect(events.filter((s) => s.fixedBy)).toHaveLength(events.length - 1);
  });
});
