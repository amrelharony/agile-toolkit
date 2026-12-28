/**
 * SE-15: the Mitigation rate turned green at 60% whatever was still open,
 * and accepting the three worst threats read "Open 0, Critical 0, rate
 * 100%" with the word "accepted" in no tile.
 */

import { describe, expect, it } from "vitest";
import { threatSummary } from "@/lib/threat-model/summary";
import type { Threat, ThreatStatus } from "@/lib/stores/workspace-types";

const threat = (id: string, severity: number, status: ThreatStatus, service = "billing") =>
  ({ id, service, category: "spoofing", severity, status, raisedAt: "2026-12-01" }) as Threat;

describe("threatSummary", () => {
  it("is never green for accepting the severe threats, and names each one", () => {
    const s = threatSummary([
      threat("a", 1, "mitigated"),
      threat("b", 2, "mitigated"),
      threat("c", 5, "accepted"),
      threat("d", 5, "accepted", "auth-api"),
      threat("e", 4, "accepted"),
    ]);
    // The number itself is as it was.
    expect(s.rate).toBe(1);
    expect(s.green).toBe(false);
    expect(s.severeOpen).toBe(0);
    expect(s.rateText).toBe("2 of 2 mitigated, 3 accepted left out");
    expect(s.acceptedText).toBe(
      "3 severe threats are accepted, not fixed: billing, Spoofing (5); auth-api, Spoofing (5); billing, Spoofing (4). They are not in the critical count or the rate."
    );
  });

  it("is not green at 60% while a level 4 or 5 is open or being mitigated", () => {
    const three = [1, 2, 3].map((n) => threat(`m${n}`, n, "mitigated"));
    for (const status of ["open", "mitigating"] as const) {
      const s = threatSummary([...three, threat("x", 5, status), threat("y", 4, status)]);
      expect(s).toMatchObject({ rate: 0.6, green: false, severeOpen: 2, acceptedText: null });
      expect(s.rateText).toBe("3 of 5 mitigated, 2 severe not yet");
    }
  });

  it("is green from 60% when only lesser threats are left", () => {
    const s = threatSummary([
      threat("a", 5, "mitigated"),
      threat("b", 4, "mitigated"),
      threat("c", 1, "mitigated"),
      threat("d", 3, "open"),
      threat("e", 2, "mitigating"),
      threat("f", 3, "accepted"),
    ]);
    expect(s).toMatchObject({ rate: 0.6, green: true, open: 1, accepted: 1, acceptedText: null });
    expect(s.rateText).toBe("3 of 5 mitigated, 1 accepted left out");
  });

  it("has no rate when every threat is accepted, or there are none", () => {
    const s = threatSummary([threat("a", 5, "accepted")]);
    expect(s).toMatchObject({ rate: null, green: false, rateText: "1 accepted left out" });
    expect(s.acceptedText).toBe(
      "1 severe threat is accepted, not fixed: billing, Spoofing (5). It is not in the critical count or the rate."
    );
    expect(threatSummary([])).toMatchObject({
      rate: null,
      green: false,
      rateText: null,
      note: "No threats yet.",
    });
  });

  it("names five and counts the rest", () => {
    const s = threatSummary([1, 2, 3, 4, 5, 6, 7].map((n) => threat(`t${n}`, 5, "accepted")));
    expect(s.acceptedText).toContain("; and 2 more.");
  });
});
