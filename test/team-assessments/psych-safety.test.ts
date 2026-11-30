// @vitest-environment node
/**
 * Psych Safety's team score beside a Team dynamics round
 * (lib/team-assessments/psych-safety, the tools plan's P3.1b): the newest
 * real Psych Safety round dated on the round's day or up to 92 days before
 * it whose team score shows; none too old, in the future, an example, or
 * withheld; and the line it reads as.
 */

import { describe, expect, it } from "vitest";
import * as psychSafety from "@/lib/psych-safety/instrument";
import {
  PSYCH_SAFETY_ID,
  type PsychSafetyCounts,
  type PsychSafetyLog,
  type PsychSafetyRound,
} from "@/lib/stores/workspace-types";
import {
  PSYCH_SAFETY_MISSING,
  psychSafetyLine,
  psychSafetyNear,
} from "@/lib/team-assessments/psych-safety";
import { exampleId } from "@/lib/utils/example-id";

/** Every question answered `point` (1–5) by `people`. */
function psRound(id: string, date: string, point: number, people = 6): PsychSafetyRound {
  const row = (): PsychSafetyCounts => {
    const r: PsychSafetyCounts = [0, 0, 0, 0, 0];
    r[point - 1] = people;
    return r;
  };
  return {
    id,
    name: `Round of ${date}`,
    date,
    source: "facilitator",
    responses: people,
    counts: { q1: row(), q2: row(), q3: row(), q4: row(), q5: row(), q6: row(), q7: row() },
    createdAt: `${date}T09:00:00.000Z`,
  };
}

const log = (...rounds: PsychSafetyRound[]): PsychSafetyLog[] => [
  { id: PSYCH_SAFETY_ID, responses: [], rounds },
];

describe("psychSafetyNear", () => {
  it("finds the newest real round on the day or up to 92 days before it", () => {
    const logs = log(
      psRound("ps_old", "2026-06-01", 4),
      psRound("ps_a", "2026-09-01", 4),
      psRound("ps_b", "2026-10-30", 4),
      psRound("ps_later", "2026-11-10", 4),
      psRound(exampleId("ps"), "2026-11-01", 4)
    );
    const near = psychSafetyNear(logs, "2026-11-02", psychSafety);
    expect(near).toMatchObject({
      roundId: "ps_b",
      name: "Round of 2026-10-30",
      date: "2026-10-30",
    });
    expect(near?.score).toBeGreaterThan(1);
    expect(near?.score).toBeLessThanOrEqual(5);
  });

  it("is null when every round is too old, below the minimum, or there's no log", () => {
    expect(
      psychSafetyNear(log(psRound("ps_old", "2026-07-01", 4)), "2026-11-02", psychSafety)
    ).toBeNull();
    expect(
      psychSafetyNear(log(psRound("ps_thin", "2026-10-30", 4, 3)), "2026-11-02", psychSafety)
    ).toBeNull();
    expect(psychSafetyNear([], "2026-11-02", psychSafety)).toBeNull();
    expect(psychSafetyNear(undefined, "2026-11-02", psychSafety)).toBeNull();
  });

  it("counts a round exactly 92 days before, and not one 93 days before", () => {
    expect(
      psychSafetyNear(log(psRound("ps_92", "2026-08-02", 4)), "2026-11-02", psychSafety)?.roundId
    ).toBe("ps_92");
    expect(
      psychSafetyNear(log(psRound("ps_93", "2026-08-01", 4)), "2026-11-02", psychSafety)
    ).toBeNull();
  });
});

describe("psychSafetyLine", () => {
  it("reads as the row and the export say it", () => {
    expect(
      psychSafetyLine({ roundId: "ps_b", score: 3.8, name: "Q3 round", date: "2026-11-03" })
    ).toBe("Psychological safety, from Psych Safety: 3.8 of 5 (Q3 round, 3 Nov 2026)");
    expect(PSYCH_SAFETY_MISSING).toBe("No Psych Safety round near this date.");
  });
});
