/**
 * Scrum Master Growth's next steps (lib/sm-growth/next-step), through its
 * lazy rule: a Doing step past its due day, the latest audit's lines that
 * haven't reached the retro (60 days at most), a check 90 days old, and a
 * step for the lowest area when nothing is open. Example rows never count;
 * a line counts as sent only while its retro card is there.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { smGrowthNextSteps } from "@/lib/sm-growth/next-step";
import {
  emptyWorkspace,
  type AssessmentRound,
  type SmAudit,
  type SmGrowthStep,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const TODAY = "2026-12-01";
const AT = "2026-11-01T10:00:00.000Z";

/** A self-check on `date`: every statement at `value`, `low` areas' statements at 1. */
function check(date: string, o: { id?: string; low?: string[] } = {}): AssessmentRound {
  const prefixes: Record<string, string> = {
    empiricism: "emp-",
    events: "evt-",
    "self-managing": "self-",
    done: "done-",
    clearing: "clear-",
    product: "prod-",
    organisation: "org-",
    reflection: "refl-",
  };
  const lowPrefixes = (o.low ?? []).map((a) => prefixes[a]);
  const ids = [
    "emp-visible",
    "emp-explain",
    "emp-evidence",
    "emp-adapt",
    "evt-purpose",
    "evt-timebox",
    "evt-quiet",
    "evt-outcome",
    "self-assign",
    "self-questions",
    "self-conflict",
    "self-skills",
    "done-shared",
    "done-hold",
    "done-revisit",
    "done-debt",
    "clear-track",
    "clear-escalate",
    "clear-protect",
    "clear-coach",
    "prod-goal",
    "prod-backlog",
    "prod-stakeholders",
    "prod-refine",
    "org-teach",
    "org-barriers",
    "org-network",
    "org-measures",
    "refl-feedback",
    "refl-learn",
    "refl-try",
    "refl-notes",
  ];
  const counts = Object.fromEntries(
    ids.map((id) => [
      id,
      lowPrefixes.some((p) => id.startsWith(p)) ? [1, 0, 0, 0, 0] : [0, 0, 0, 1, 0],
    ])
  );
  return {
    id: o.id ?? `asmt_${date}`,
    toolId: "sm-growth",
    instrumentId: "sm-competency",
    version: 1,
    name: "Round 1",
    date,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts,
    createdAt: AT,
    updatedAt: AT,
  };
}

function audit(day: string, lines: SmAudit["lines"], id = "saud_a1"): SmAudit {
  return { id, version: 1, day, lines, createdAt: AT, updatedAt: AT };
}

function step(o: Partial<SmGrowthStep> = {}): SmGrowthStep {
  return {
    id: "gstep_s1",
    area: "events",
    text: "Open every event with its purpose",
    source: "own",
    status: "todo",
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

const ids = (steps: NextStep[]) => steps.map((s) => s.id);

const run = (ws: Partial<Workspace>) =>
  smGrowthNextSteps(
    {
      rounds: ws.assessmentRounds,
      audits: ws.smAudits,
      steps: ws.smGrowthSteps,
      boards: ws.retroBoards,
    },
    TODAY
  );

beforeAll(async () => {
  await loadNextStepRule("sm-growth");
});

describe("Scrum Master Growth's next steps", () => {
  it("gives nothing for an empty workspace, through the rule", () => {
    const rule = getNextStepRule("sm-growth")!;
    expect(rule.steps(rule.select(emptyWorkspace as Workspace))).toEqual([]);
  });

  it("1. asks to finish or move a Doing step past its due day, the most overdue first", () => {
    const steps = [
      step({ id: "a", status: "doing", due: "2026-11-28", text: "Later one" }),
      step({ id: "b", status: "doing", due: "2026-11-10", text: "Earlier one" }),
      step({ id: "c", status: "todo", due: "2026-11-01" }),
      step({ id: exampleId("d"), status: "doing", due: "2026-10-01" }),
    ];
    const [first] = run({ smGrowthSteps: steps });
    expect(first).toEqual({
      id: "sm-growth-overdue",
      label: 'Finish or move "Earlier one"',
      detail: "It was due on 10 Nov 2026.",
      href: "/sm-growth?step=b",
    });
    expect(run({ smGrowthSteps: [step({ status: "doing", due: TODAY })] })).toEqual([]);
  });

  it("2. takes the latest audit's unsent No and Partly lines to the retro, for 60 days", () => {
    const lines: SmAudit["lines"] = [
      { itemId: "sprint-length", answer: "no" },
      { itemId: "daily-goal", answer: "partly" },
      {
        itemId: "review-next",
        answer: "no",
        sentTo: [{ route: "retro-action", targetId: "card-1", at: AT }],
      },
      { itemId: "done-written", answer: "yes" },
      { itemId: "done-held", answer: "not-sure" },
    ];
    const boards = [{ id: "b1", cards: [{ id: "card-1" }] }] as unknown as Workspace["retroBoards"];
    const out = run({ smAudits: [audit("2026-11-20", lines)], retroBoards: boards });
    expect(out).toEqual([
      {
        id: "sm-growth-audit-lines",
        label: "Take 2 audit lines to the retro",
        detail: "From your Scrum audit of 20 Nov 2026.",
        href: "/sm-growth?round=saud_a1",
      },
    ]);
    // Its card deleted, the sent line counts again.
    expect(run({ smAudits: [audit("2026-11-20", lines)], retroBoards: [] })[0].label).toBe(
      "Take 3 audit lines to the retro"
    );
    // Too old, or only the latest counts, or an example: nothing.
    expect(run({ smAudits: [audit("2026-09-01", lines)] })).toEqual([]);
    expect(
      run({
        smAudits: [audit("2026-11-01", lines, "old"), audit("2026-11-20", [lines[3]], "new")],
      })
    ).toEqual([]);
    expect(run({ smAudits: [audit("2026-11-20", lines, exampleId("a"))] })).toEqual([]);
    expect(
      run({ smAudits: [audit("2026-11-20", [{ itemId: "sprint-length", answer: "no" }])] })[0].label
    ).toBe("Take 1 audit line to the retro");
  });

  it("3. asks to take the check again once the latest is 90 days old", () => {
    const steps = [step()];
    expect(ids(run({ assessmentRounds: [check("2026-09-02")], smGrowthSteps: steps }))).toEqual([
      "sm-growth-check-again",
    ]);
    expect(run({ assessmentRounds: [check("2026-09-03")], smGrowthSteps: steps })).toEqual([]);
    // The newest check counts, and examples never do.
    expect(
      run({
        assessmentRounds: [check("2026-01-01", { id: "old" }), check("2026-11-01", { id: "new" })],
        smGrowthSteps: steps,
      })
    ).toEqual([]);
    expect(
      run({ assessmentRounds: [check("2026-01-01", { id: exampleId("c") })], smGrowthSteps: steps })
    ).toEqual([]);
  });

  it("4. with a check and no open step, suggests a step for the lowest area", () => {
    const out = run({
      assessmentRounds: [check("2026-11-20", { low: ["product"] })],
      smGrowthSteps: [step({ status: "done" }), step({ id: exampleId("x") })],
    });
    expect(out).toEqual([
      {
        id: "sm-growth-pick-step",
        label: "Pick a step for Helping the Product Owner",
        detail: "It's the lowest area in your latest check, and your plan has no open step.",
        href: "/sm-growth?tab=plan",
      },
    ]);
    expect(run({ assessmentRounds: [check("2026-11-20")], smGrowthSteps: [step()] })).toEqual([]);
  });

  it("4. never calls one area the lowest when others score the same", () => {
    expect(run({ assessmentRounds: [check("2026-11-20")] })).toMatchObject([
      {
        label: "Pick a step for your plan",
        detail: "Every area scores the same in your latest check, and your plan has no open step.",
      },
    ]);
    expect(
      run({ assessmentRounds: [check("2026-11-20", { low: ["product", "done"] })] })[0].detail
    ).toBe("It's one of the lowest areas in your latest check, and your plan has no open step.");
  });

  it("keeps its order, and reads another tool's rounds as none", () => {
    const out = run({
      assessmentRounds: [
        check("2026-08-01", { low: ["events"] }),
        { ...check("2026-11-30"), id: "other", toolId: "team-assessments" },
      ],
      smAudits: [audit("2026-11-25", [{ itemId: "sprint-length", answer: "no" }])],
      smGrowthSteps: [step({ status: "doing", due: "2026-11-01" })],
    });
    expect(ids(out)).toEqual([
      "sm-growth-overdue",
      "sm-growth-audit-lines",
      "sm-growth-check-again",
    ]);
  });
});
