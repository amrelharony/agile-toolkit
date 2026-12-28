// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateA11yPrompts } from "@/lib/ai-prompts/a11y-tracker";
import { generateAdkarPrompts } from "@/lib/ai-prompts/adkar";
import { generateAsyncStandupPrompts } from "@/lib/ai-prompts/async-standup";
import { generateControlMapPrompts } from "@/lib/ai-prompts/control-map";
import { generateIncidentCommanderPrompts } from "@/lib/ai-prompts/incident-commander";
import { generatePostMortemPrompts } from "@/lib/ai-prompts/post-mortem";
import { generateReleaseReadinessPrompts } from "@/lib/ai-prompts/release-readiness";
import { generateRfcTrackerPrompts } from "@/lib/ai-prompts/rfc-tracker";
import { generateRunbookScorerPrompts } from "@/lib/ai-prompts/runbook-scorer";
import { generateThreatModelPrompts } from "@/lib/ai-prompts/threat-model";
import type { PromptDefinition } from "@/lib/ai-prompts/types";
import { generateWorkingAgreementPrompts } from "@/lib/ai-prompts/working-agreement";

/**
 * The tools whose lists already hold the newest rows first, or that ask about
 * what is still to be done: a table that can't hold them all keeps the rows
 * its questions are about, and says how many it leaves out.
 * "Row 1." is the first of the list the page passes.
 */

const list = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i + 1));
const rows = (prompt: string) => Array.from(prompt.matchAll(/Row (\d+)\./g), (m) => Number(m[1]));
const each = (prompts: PromptDefinition[], check: (prompt: string) => void) => {
  expect(prompts.length).toBeGreaterThan(1);
  for (const p of prompts) check(p.prompt);
};

describe("prompts over what is still to be done", () => {
  it("Threat Model: the open threats, the most severe first, before the mitigated ones", () => {
    const threats = list(30, (i) => ({
      service: "Checkout",
      category: "tampering",
      severity: i === 30 ? 5 : 3,
      status: i > 28 ? "open" : "mitigated",
      description: `Row ${i}.`,
    }));
    each(
      generateThreatModelPrompts({
        threats,
        totalOpen: 2,
        standing: "Mitigation: 9 of 10 mitigated.",
        servicesCount: 1,
      }),
      (p) => {
        expect(rows(p).slice(0, 3)).toEqual([30, 29, 1]);
        expect(p).toContain("(Showing 25 of 30 threats, the open ones first)");
      }
    );
  });

  it("Control Map: the controls not started and in progress before the verified ones", () => {
    const controls = list(30, (i) => ({
      controlId: `C${i}`,
      framework: "SOC 2",
      title: `Row ${i}.`,
      status: i === 30 ? "not_started" : i === 29 ? "in_progress" : "verified",
      evidenceCount: 1,
    }));
    const byFramework = [{ framework: "SOC 2", total: 30, implemented: 28 }];
    each(
      generateControlMapPrompts({ controls, totalControls: 30, pctVerified: 93, byFramework }),
      (p) => {
        expect(rows(p).slice(0, 3)).toEqual([30, 29, 1]);
        expect(p).toContain("(Showing 25 of 30 controls, the least finished first)");
      }
    );
  });

  it("Runbook Scorer: the lowest hygiene first, the ones not scored yet last", () => {
    const runbooks = list(24, (i) => ({
      name: `Row ${i}.`,
      hygiene: i === 1 ? null : i === 24 ? 1.2 : 4,
    }));
    each(
      generateRunbookScorerPrompts({
        runbooks,
        avgHygiene: 3.9,
        scoredCount: 23,
        staleCount: 1,
        freshnessUnscored: 1,
        untestedCount: 0,
        testedUnanswered: 1,
      }),
      (p) => {
        expect(rows(p).slice(0, 3)).toEqual([24, 2, 3]);
        expect(rows(p)).not.toContain(1);
        expect(p).toContain("(Showing 20 of 24 runbooks, the lowest hygiene first)");
      }
    );
  });
});

describe("prompts over a list that is cut say so", () => {
  it("when it has more rows than the table, and not when it fits", () => {
    const issue = (i: number) => ({
      component: `Row ${i}.`,
      wcagCriterion: "1.1.1",
      severity: "major",
      status: "open",
      ageDays: 1,
    });
    const a11y = (n: number) =>
      generateA11yPrompts({
        issues: list(n, issue),
        totalOpen: n,
        bySeverity: {},
        componentsAffected: n,
        verdict: "",
        fixTime: "",
      });
    each(a11y(26), (p) => expect(p).toContain("(Showing 25 of 26 issues, the most urgent first)"));
    each(a11y(25), (p) => expect(p).not.toContain("(Showing"));
  });

  it.each<[string, PromptDefinition[], string]>([
    [
      "Async Standup",
      generateAsyncStandupPrompts({
        updates: list(28, (i) => ({
          id: `u${i}`,
          date: "2026-12-01",
          member: `Row ${i}.`,
          yesterday: "",
          today: "",
          blockers: "",
        })),
      }),
      "the latest 25 of 28 updates",
    ],
    [
      "Incident Commander",
      generateIncidentCommanderPrompts({
        incidents: list(16, (i) => ({
          title: `Row ${i}.`,
          severity: "sev2",
          status: "resolved",
          openedAt: "2026-12-01",
          timelineCount: 0,
        })),
        openCount: 0,
        recovery: "",
        bySeverity: {},
      }),
      "the latest 15 of 16 incidents",
    ],
    [
      "Post-mortem",
      generatePostMortemPrompts({
        postmortems: list(14, (i) => ({
          title: `Row ${i}.`,
          status: "draft",
          incidentDate: "2026-12-01",
          contributingFactors: [],
          actionCount: 0,
          openActionCount: 0,
        })),
        drafts: 14,
        inReview: 0,
        publishedThisQuarter: 0,
        overdueActions: 0,
      }),
      "the latest 12 of 14 post-mortems",
    ],
    [
      "RFC Tracker",
      generateRfcTrackerPrompts({
        rfcs: list(17, (i) => ({
          title: `Row ${i}.`,
          author: "Dev lead",
          status: "in_review",
          openedAt: "2026-01-05",
          reviewers: [],
          commentCount: 0,
        })),
        drafts: 0,
        inReview: 17,
        decidedThisMonth: 0,
        avgTimeToDecide: null,
      }),
      "the latest 15 of 17 RFCs",
    ],
    [
      "ADKAR",
      generateAdkarPrompts({
        initiatives: list(16, (i) => ({
          name: `Row ${i}.`,
          currentStage: "desire",
          stagesCompleted: [],
          startDate: "2026-12-01",
        })),
        perStage: {},
        pctReinforcement: 0,
        medianDaysPerStage: null,
        verdict: "",
      }),
      "the latest 15 of 16 initiatives",
    ],
    [
      "Release Readiness",
      generateReleaseReadinessPrompts({
        releases: list(13, (i) => ({
          name: `Row ${i}.`,
          status: "Shipped",
          plannedDate: "2026-12-01",
          gatesPassed: 1,
          gatesTotal: 1,
          openGates: [],
        })),
        stats: {
          shipped: 0,
          onTime: 0,
          pct: null,
          avgGatesOpen: null,
          rolledBack: 0,
          fixed: 0,
          moved: 0,
          onTimeFirst: 0,
          avgDaysPastFirst: null,
          skippedByGate: [],
        },
        skipped: [],
      }),
      "the latest 12 of 13 releases",
    ],
    [
      "Working Agreement",
      generateWorkingAgreementPrompts({
        rules: list(23, (i) => ({
          id: `r${i}`,
          category: "Meetings",
          text: `Row ${i}.`,
          agreedBy: [],
        })),
        meta: { version: 0 },
        lastCheckIn: null,
      }),
      "20 of 23 rules",
    ],
  ])("%s", (_tool, prompts, note) =>
    each(prompts, (p) => expect(p).toContain(`(Showing ${note})`))
  );
});
