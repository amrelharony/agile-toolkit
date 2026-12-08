/**
 * Scrum Master Growth's example: two self-checks three months apart
 * (Events that work rising, Helping the Product Owner lowest), one Scrum
 * audit with three No or Partly lines and one Not sure, and four steps on
 * the plan, one done with two pieces of evidence. Every id is an example
 * id, so nothing here is ever sent, counted or offered on to another tool.
 * Our own words throughout.
 */

import type {
  AssessmentRound,
  SmAudit,
  SmAuditAnswer,
  SmGrowthStep,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

/** Each statement's rating (1–5), area by area, as the two checks answer them. */
const FIRST: Record<string, number> = {
  "emp-visible": 4,
  "emp-explain": 4,
  "emp-evidence": 3,
  "emp-adapt": 3,
  "evt-purpose": 2,
  "evt-timebox": 3,
  "evt-quiet": 2,
  "evt-outcome": 3,
  "self-assign": 3,
  "self-questions": 3,
  "self-conflict": 2,
  "self-skills": 3,
  "done-shared": 4,
  "done-hold": 3,
  "done-revisit": 3,
  "done-debt": 3,
  "clear-track": 4,
  "clear-escalate": 3,
  "clear-protect": 3,
  "clear-coach": 3,
  "prod-goal": 2,
  "prod-backlog": 2,
  "prod-stakeholders": 1,
  "prod-refine": 2,
  "org-teach": 3,
  "org-barriers": 2,
  "org-network": 3,
  "org-measures": 3,
  "refl-feedback": 2,
  "refl-learn": 3,
  "refl-try": 3,
  "refl-notes": 4,
};

/** Three months on: events much better, the Product Owner still lowest. */
const SECOND: Record<string, number> = {
  ...FIRST,
  "evt-purpose": 4,
  "evt-timebox": 4,
  "evt-quiet": 4,
  "evt-outcome": 4,
  "self-conflict": 3,
  "prod-backlog": 3,
  "refl-feedback": 3,
};

/** A self round's counts: one answer per statement, at its point. */
function countsOf(ratings: Record<string, number>): Record<string, number[]> {
  return Object.fromEntries(
    Object.entries(ratings).map(([id, value]) => {
      const row = [0, 0, 0, 0, 0];
      row[value - 1] = 1;
      return [id, row];
    })
  );
}

/** The day `n` days before `now`, YYYY-MM-DD (local). */
function dayBefore(now: Date, n: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The audit's answers: Yes unless listed. */
const AUDIT_NOT_YES: Record<string, SmAuditAnswer> = {
  "sprint-protected": "partly",
  "review-stakeholders": "no",
  "backlog-goal": "partly",
  "role-outside": "not-sure",
};

/** The audit's line ids, in the content's order (lib/sm-growth/audit). */
const AUDIT_LINE_IDS = [
  "sprint-goal-known",
  "sprint-length",
  "sprint-protected",
  "sprint-scope-agreed",
  "plan-why",
  "plan-forecast",
  "plan-how",
  "daily-goal",
  "daily-short",
  "daily-plan",
  "review-stakeholders",
  "review-next",
  "review-backlog",
  "retro-commit",
  "retro-followed",
  "retro-real-issues",
  "retro-dod",
  "backlog-goal",
  "backlog-ordered",
  "backlog-one-owner",
  "backlog-refined",
  "done-written",
  "done-held",
  "done-usable",
  "role-coach",
  "role-impediments",
  "role-outside",
  "role-feedback",
];

export interface SmGrowthExample {
  checks: AssessmentRound[];
  audits: SmAudit[];
  steps: SmGrowthStep[];
}

/** The example, dated around `now`. */
export function buildExample(now: Date): SmGrowthExample {
  const at = now.toISOString();
  const check = (key: string, name: string, days: number, ratings: Record<string, number>) => ({
    id: exampleId(key),
    toolId: "sm-growth" as const,
    instrumentId: "sm-competency",
    version: 1,
    name,
    date: dayBefore(now, days),
    audience: "self" as const,
    source: "self" as const,
    responses: 1,
    minN: 1,
    counts: countsOf(ratings),
    createdAt: at,
    updatedAt: at,
  });
  const checks: AssessmentRound[] = [
    check("smg-check-1", "Round 1", 98, FIRST),
    check("smg-check-2", "Round 2", 7, SECOND),
  ];
  const audits: SmAudit[] = [
    {
      id: exampleId("smg-audit-1"),
      version: 1,
      day: dayBefore(now, 5),
      lines: AUDIT_LINE_IDS.map((itemId) => ({ itemId, answer: AUDIT_NOT_YES[itemId] ?? "yes" })),
      createdAt: at,
      updatedAt: at,
    },
  ];
  const steps: SmGrowthStep[] = [
    {
      id: exampleId("smg-step-1"),
      area: "events",
      text: "Open every event by saying its purpose and when it will end.",
      source: "own",
      status: "done",
      doneAt: dayBefore(now, 20),
      evidence: [
        {
          id: exampleId("smg-ev-1"),
          day: dayBefore(now, 60),
          text: "Started each planning with its purpose on the board. We finished on time twice in a row.",
        },
        {
          id: exampleId("smg-ev-2"),
          day: dayBefore(now, 25),
          text: "The team now asks for the purpose if I forget to say it.",
        },
      ],
      createdAt: at,
      updatedAt: at,
    },
    {
      id: exampleId("smg-step-2"),
      area: "product",
      text: "Pair with the Product Owner for half an hour each week on the top of the backlog.",
      why: "Helping the Product Owner is my lowest area.",
      source: "own",
      status: "doing",
      due: dayBefore(now, -14),
      createdAt: at,
      updatedAt: at,
    },
    {
      id: exampleId("smg-step-3"),
      area: "product",
      text: "Invite two key stakeholders to the next Sprint Review and ask what they need to see.",
      source: "own",
      status: "todo",
      createdAt: at,
      updatedAt: at,
    },
    {
      id: exampleId("smg-step-4"),
      area: "reflection",
      text: "Ask the team for one thing I should keep and one I should change.",
      source: "own",
      status: "todo",
      due: dayBefore(now, -30),
      createdAt: at,
      updatedAt: at,
    },
  ];
  return { checks, audits, steps };
}
