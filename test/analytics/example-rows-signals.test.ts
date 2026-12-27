import { describe, expect, it } from "vitest";
import {
  detectRiskStacking,
  detectStaleImpediments,
  detectTechDebtAcceleration,
} from "@/lib/analytics/anti-patterns";
import { buildWorkspaceContext } from "@/lib/ai-prompts/cross-tool-context";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { buildExample as riskExample } from "@/app/(tools)/risk-register/example";
import { buildExample as debtExample } from "@/app/(tools)/tech-debt/example";
import { buildExample as decisionExample } from "@/app/(tools)/decision-log/example";
import { buildExample as impedimentExample } from "@/app/(tools)/impediments/example";
import type {
  Decision,
  Impediment,
  Risk,
  RiskScale,
  TechDebtItem,
  Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

/**
 * Since Phase 8 the Risk Register's and Tech Debt's "Load an example" save
 * their rows into workspace.risks / workspace.techDebt, as the Impediment
 * Tracker's and the Decision Log's do. Those rows (example- ids) aren't the
 * team's: the risk-stacking, debt acceleration and ageing insights, and the
 * workspace context every AI prompt gets, leave them out, as the dashboard
 * and the agents do.
 */

const workspace = (over: Partial<Workspace>): Workspace =>
  ({ ...useWorkspaceStore.getState(), ...over }) as unknown as Workspace;

const risk = (id: string, probability: RiskScale, impact: RiskScale): Risk => ({
  id,
  title: `Risk ${id}`,
  probability,
  impact,
  status: "open",
  raisedAt: "2026-10-01",
});

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const debt = (id: string, raisedDaysAgo: number): TechDebtItem => ({
  id,
  title: `Debt ${id}`,
  impact: 3,
  effort: 2,
  raisedAt: daysAgo(raisedDaysAgo),
});

describe("example rows in the insights", () => {
  it("an example-only register raises no risk-stacking signal", () => {
    const example = riskExample();
    // The example does hold three active high risks: they just aren't the team's.
    expect(example.filter((r) => r.probability * r.impact >= 10).length).toBeGreaterThanOrEqual(3);
    expect(detectRiskStacking(workspace({ risks: example }))).toBeNull();
  });

  it("counts only the team's high risks next to the example", () => {
    const own = [risk("a", 2, 5), risk("b", 4, 4), risk("c", 5, 3)];
    const signal = detectRiskStacking(workspace({ risks: [...riskExample(), ...own] }));
    expect(signal).toMatchObject({ title: "3 high-severity risks open" });
    expect(signal?.evidence).toEqual(["Risk a (P2×I5)", "Risk b (P4×I4)", "Risk c (P5×I3)"]);
  });

  it("the debt example doesn't push the team's recent debt over the acceleration threshold", () => {
    // "old" shows the register isn't just being filled in.
    const own = [debt("old", 200), debt("d1", 3), debt("d2", 10)];
    expect(
      detectTechDebtAcceleration(workspace({ techDebt: [...debtExample(), ...own] }))
    ).toBeNull();
    // Three of the team's own in the last 30 days do raise it.
    expect(
      detectTechDebtAcceleration(workspace({ techDebt: [...debtExample(), ...own, debt("d3", 1)] }))
    ).toMatchObject({ id: "TECH_DEBT_ACCELERATING" });
  });

  it("the AI workspace context counts no example risk and quotes no signal from them", () => {
    const context = buildWorkspaceContext(workspace({ risks: riskExample() }));
    expect(context).not.toContain("Open risks");
    expect(context).not.toContain("high-severity risks open");
    expect(
      buildWorkspaceContext(workspace({ risks: [...riskExample(), risk("mine", 1, 1)] }))
    ).toContain("Open risks: 1");
  });

  const blocker = (id: string): Impediment => ({
    id,
    title: `Blocker ${id}`,
    severity: "critical",
    raisedAt: daysAgo(30),
    source: "manual",
  });

  it("the example impediments raise no ageing signal and aren't counted as active", () => {
    const today = daysAgo(0);
    // Old enough to raise the signal, were they the team's.
    const example = [...impedimentExample(today), blocker(exampleId("old"))];
    expect(example.filter((i) => !i.resolvedAt).length).toBeGreaterThan(1);
    const only = workspace({ impediments: example });
    expect(detectStaleImpediments(only)).toBeNull();
    expect(buildWorkspaceContext(only)).not.toMatch(/impediment/i);

    const both = workspace({ impediments: [...example, blocker("mine")] });
    expect(detectStaleImpediments(both)?.evidence).toEqual([
      expect.stringMatching(/^Blocker mine \(critical\) has been open for 3[01] days$/),
    ]);
    expect(buildWorkspaceContext(both)).toContain("Active impediments: 1 (1 high/critical)");
  });

  it("the example decisions aren't counted as captured, in any template", () => {
    const mine: Decision = {
      id: "mine",
      title: "Use the managed queue",
      status: "accepted",
      decision: "Yes",
      date: "2026-10-01",
    };
    const example = decisionExample("2026-12-01");
    expect(new Set(example.map((d) => d.template ?? "adr")).size).toBe(3);
    expect(buildWorkspaceContext(workspace({ decisions: example }))).not.toContain(
      "Decisions captured"
    );
    expect(buildWorkspaceContext(workspace({ decisions: [...example, mine] }))).toContain(
      "Decisions captured: 1 (1 ADR)"
    );
  });
});
