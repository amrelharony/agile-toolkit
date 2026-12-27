// @vitest-environment node
/**
 * Scrum Master Growth's own records (lib/sm-growth/model): the readers
 * every page, verb and next step goes through, the audit's score with
 * "Not sure" kept apart, the forms' checks, the plan's rules, the ideas
 * from the check's bands, the live-link test, and the Markdown export.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { smGrowthToMarkdown } from "@/app/(tools)/sm-growth/markdown";
import { buildExample } from "@/app/(tools)/sm-growth/example";
import { loadInstrument } from "@/lib/assessments/catalog";
import { defaultRoundName, roundsFor } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import * as audit from "@/lib/sm-growth/audit";
import {
  SM_OPEN_STEPS_MAX,
  addStepProblem,
  auditContentOf,
  auditNames,
  auditScore,
  ideaOf,
  ideasFor,
  isOnPlan,
  liveRoutes,
  openStepCount,
  pastDayProblem,
  readAudits,
  readSteps,
  retroCardIds,
  sectionScoreText,
  sentToRetro,
  validateAudit,
  validateEvidence,
  validateGrowthStep,
  withStatus,
  withoutExamples,
} from "@/lib/sm-growth/model";
import type { SmAudit, SmAuditAnswer, SmGrowthStep } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const content = auditContentOf(audit);
let inst: AssessmentInstrument;
beforeAll(async () => {
  inst = (await loadInstrument("sm-competency"))!;
});

const AT = "2026-11-01T10:00:00.000Z";

/** Every line answered `answer`, except those in `except`. */
function answersAll(
  answer: SmAuditAnswer,
  except: Record<string, SmAuditAnswer> = {}
): Record<string, SmAuditAnswer> {
  return Object.fromEntries(content.items.map((i) => [i.id, except[i.id] ?? answer]));
}

function auditOf(answers: Record<string, SmAuditAnswer>, o: Partial<SmAudit> = {}): SmAudit {
  return {
    id: "saud_a1",
    version: 1,
    day: "2026-11-20",
    lines: Object.entries(answers).map(([itemId, answer]) => ({ itemId, answer })),
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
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

describe("readAudits", () => {
  it("drops rows without an id or a real day, keeps a repeated id once, and sorts oldest first", () => {
    const rows = readAudits([
      auditOf({ "sprint-length": "yes" }, { id: "b", day: "2026-11-20" }),
      { id: "", day: "2026-11-01", lines: [] },
      { id: "x", day: "2026-02-31", lines: [] },
      "junk",
      auditOf({ "sprint-length": "no" }, { id: "a", day: "2026-10-01" }),
      auditOf({ "sprint-length": "no" }, { id: "b", day: "2026-09-01" }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("keeps known answers, one line per item, links on the two retro routes only", () => {
    const [row] = readAudits([
      {
        id: "a",
        day: "2026-11-20",
        version: 0,
        lines: [
          { itemId: "sprint-length", answer: "not-sure" },
          { itemId: "sprint-length", answer: "yes" },
          { itemId: "daily-short", answer: "maybe" },
          { itemId: "Bad Id", answer: "yes" },
          {
            itemId: "daily-goal",
            answer: "no",
            sentTo: [
              { route: "retro-action", targetId: "c1", at: AT },
              { route: "kanban", targetId: "k1", at: AT },
              { route: "retro-topic", targetId: "", at: AT },
            ],
          },
          { itemId: "made-up-line", answer: "yes" },
        ],
        note: "  kept  ",
      },
    ]);
    expect(row.version).toBe(1);
    expect(row.note).toBe("kept");
    expect(row.lines).toEqual([
      { itemId: "sprint-length", answer: "not-sure" },
      {
        itemId: "daily-goal",
        answer: "no",
        sentTo: [{ route: "retro-action", targetId: "c1", at: AT }],
      },
      { itemId: "made-up-line", answer: "yes" },
    ]);
    // With the content, a line it doesn't know is dropped too.
    expect(
      readAudits([{ id: "a", day: "2026-11-20", lines: row.lines }], content)[0].lines.map(
        (l) => l.itemId
      )
    ).toEqual(["sprint-length", "daily-goal"]);
  });
});

describe("readSteps", () => {
  it("reads unknown statuses as To do, unknown sources as own, and drops bad days", () => {
    const [s] = readSteps([
      { ...step(), status: "someday", source: "magic", due: "2026-13-01", doneAt: "x" },
    ]);
    expect(s.status).toBe("todo");
    expect(s.source).toBe("own");
    expect(s.due).toBeUndefined();
    expect(s.doneAt).toBeUndefined();
  });

  it("drops rows without an id, an area id or text, and keeps a repeated id once", () => {
    const rows = readSteps([
      step({ id: "a" }),
      { ...step({ id: "b" }), area: "Not An Id" },
      { ...step({ id: "c" }), text: "   " },
      step({ id: "a", text: "second" }),
      null,
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a"]);
    expect(rows[0].text).toBe("Open every event with its purpose");
  });

  it("cuts text and evidence to their caps: 10 pieces of 500", () => {
    const evidence = Array.from({ length: 14 }, (_, i) => ({
      id: `e${i}`,
      day: "2026-11-01",
      text: "x".repeat(700),
    }));
    const [s] = readSteps([step({ text: "y".repeat(300), why: "z".repeat(300), evidence })]);
    expect(s.text).toHaveLength(200);
    expect(s.why).toHaveLength(200);
    expect(s.evidence).toHaveLength(10);
    expect(s.evidence![0].text).toHaveLength(500);
  });
});

describe("auditNames", () => {
  it("names an audit by its day, numbering two on one day in the order saved", () => {
    const names = auditNames([
      { id: "a", day: "2026-11-01" },
      { id: "b", day: "2026-12-01" },
      { id: "c", day: "2026-12-01" },
      { id: "d", day: "2026-12-01" },
    ]);
    expect(Object.fromEntries(names)).toEqual({
      a: "1 Nov 2026",
      b: "1 Dec 2026 (1)",
      c: "1 Dec 2026 (2)",
      d: "1 Dec 2026 (3)",
    });
  });
});

describe("auditScore", () => {
  it("scores Yes 2, Partly 1, No 0, keeps Not sure out of the points and counts it per section", () => {
    const answers = answersAll("yes", {
      "sprint-goal-known": "partly",
      "sprint-length": "no",
      "sprint-protected": "not-sure",
    });
    const scored = auditScore(auditOf(answers), content);
    const sprint = scored.sections.find((s) => s.id === "sprint")!;
    expect(sprint).toMatchObject({ lines: 4, yes: 1, partly: 1, no: 1, notSure: 1 });
    // 3 + 0 + ... : Yes 2 + Partly 1 + No 0 = 3 of 6 possible.
    expect(sprint).toMatchObject({ points: 3, possible: 6, pct: 50 });
    expect(sectionScoreText(sprint)).toBe("50%, 3 of 6 points");
    expect(scored.notSure).toBe(1);
    expect(scored.open.map((o) => o.item.id)).toEqual(["sprint-goal-known", "sprint-length"]);
    expect(scored.unsure.map((o) => o.item.id)).toEqual(["sprint-protected"]);
  });

  it("gives a section of only Not sure no score", () => {
    const answers = answersAll("yes", {
      "daily-goal": "not-sure",
      "daily-short": "not-sure",
      "daily-plan": "not-sure",
    });
    const daily = auditScore(auditOf(answers), content).sections.find((s) => s.id === "daily")!;
    expect(daily.pct).toBeNull();
    expect(sectionScoreText(daily)).toBe("All not sure");
  });
});

describe("the forms' checks", () => {
  it("validateAudit needs every line, takes Not sure as an answer, and names the first missing line", () => {
    const all = answersAll("not-sure");
    const ok = validateAudit(all, content);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.lines).toHaveLength(content.items.length);
    const missing = { ...all };
    delete missing["plan-why"];
    delete missing["daily-plan"];
    const bad = validateAudit(missing, content);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.missing.map((i) => i.id)).toEqual(["plan-why", "daily-plan"]);
      expect(bad.message).toBe(
        `Answer every line, "Not sure" included. 2 lines have no answer yet, starting with: ${content.items.find((i) => i.id === "plan-why")!.text}`
      );
    }
  });

  it("validateGrowthStep needs an area and text up to 200, with an optional real due day", () => {
    const areas = ["events", "product"];
    expect(validateGrowthStep({ area: "", text: " ", due: "" }, areas)).toEqual({
      ok: false,
      errors: { area: "Pick an area.", text: "Write the step." },
    });
    expect(
      validateGrowthStep({ area: "events", text: "x".repeat(201), due: "2026-02-30" }, areas)
    ).toEqual({
      ok: false,
      errors: { text: "Keep it to 200 characters.", due: "Pick a day, or leave it blank." },
    });
    expect(validateGrowthStep({ area: "events", text: " Try it ", due: "" }, areas)).toEqual({
      ok: true,
      values: { area: "events", text: "Try it" },
    });
  });

  it("validateEvidence needs text and a day that isn't in the future", () => {
    expect(validateEvidence({ day: "2026-12-02", text: "" }, "2026-12-01")).toEqual({
      ok: false,
      errors: { day: "Pick today or a day before it.", text: "Write what you tried." },
    });
    expect(pastDayProblem("2026-12-01", "2026-12-01")).toBeNull();
  });
});

describe("the plan", () => {
  it("counts only real open steps, and refuses a duplicate or a 31st open step", () => {
    const open = Array.from({ length: SM_OPEN_STEPS_MAX - 1 }, (_, i) =>
      step({ id: `s${i}`, text: `Step ${i}` })
    );
    const steps = [
      ...open,
      step({ id: exampleId("ex"), text: "Example step" }),
      step({ id: "done", text: "Done one", status: "done" }),
    ];
    expect(openStepCount(steps)).toBe(SM_OPEN_STEPS_MAX - 1);
    expect(addStepProblem(steps, { area: "events", text: "  step 3 " })).toBe("duplicate");
    expect(addStepProblem(steps, { area: "product", text: "Step 3" })).toBeNull();
    expect(addStepProblem(steps, { area: "product", text: "New" }, 2)).toBe("full");
    // A dropped step is off the plan, so it can be added again.
    expect(isOnPlan([step({ status: "dropped" })], "events", step().text)).toBe(false);
  });

  it("dates Done and clears the day when it leaves Done", () => {
    const done = withStatus(step(), "done", "2026-11-30");
    expect(done).toMatchObject({ status: "done", doneAt: "2026-11-30" });
    expect(withStatus(done, "done", "2026-12-05").doneAt).toBe("2026-11-30");
    expect(withStatus(done, "todo", "2026-12-05").doneAt).toBeUndefined();
  });

  it("offers each area's three ideas from the bands, and finds a step's idea for its tool", () => {
    const ideas = ideasFor(inst, "product");
    expect(ideas.map((i) => i.band)).toEqual(["Starting out", "Growing", "Strong"]);
    expect(ideas.every((i) => i.text.length > 0 && i.area === "product")).toBe(true);
    expect(ideaOf(inst, { area: "product", text: ` ${ideas[1].text.toUpperCase()} ` })).toEqual(
      ideas[1]
    );
    expect(ideaOf(inst, { area: "product", text: "Something else" })).toBeUndefined();
  });

  it("names a new check by the person's own checks only, never the example's", () => {
    const own = { id: "asmt_1", toolId: "sm-growth", instrumentId: "sm-competency" };
    const ex = { ...own, id: exampleId("smg-check-1") };
    const rows: unknown[] = [ex, { ...ex, id: exampleId("smg-check-2") }, own, null, "junk"];
    expect(withoutExamples(rows)).toEqual([own, null, "junk"]);
    expect(withoutExamples(undefined)).toEqual([]);
    expect(defaultRoundName(withoutExamples(rows), "sm-growth", "sm-competency")).toBe("Round 2");
    expect(defaultRoundName(withoutExamples([ex]), "sm-growth", "sm-competency")).toBe("Round 1");
  });

  it("counts a send only while its retro card is still on a board", () => {
    const cards = retroCardIds([{ cards: [{ id: "c1" }, { id: "c2" }] }, { cards: "junk" }, null]);
    expect(Array.from(cards)).toEqual(["c1", "c2"]);
    const links = [
      { route: "retro-action" as const, targetId: "c1", at: AT },
      { route: "retro-topic" as const, targetId: "gone", at: AT },
    ];
    expect(liveRoutes(links, cards)).toEqual(["retro-action"]);
    expect(sentToRetro({ itemId: "x", answer: "no", sentTo: links.slice(1) }, cards)).toBe(false);
  });

  it("counts a send while a copy of its card is on a later retro, the first one deleted", () => {
    const cards = retroCardIds([{ cards: [{ id: "c2", carriedFrom: "c1" }] }]);
    const sentTo = [{ route: "retro-action" as const, targetId: "c1", at: AT }];
    expect(sentToRetro({ itemId: "x", answer: "no", sentTo }, cards)).toBe(true);
  });
});

describe("smGrowthToMarkdown", () => {
  it("exports the latest check, the audit's sections and needs work, and the plan by status", () => {
    const ex = buildExample(new Date("2026-12-01T12:00:00Z"));
    const md = smGrowthToMarkdown(
      {
        instrument: inst,
        checks: roundsFor(ex.checks, "sm-growth", "sm-competency", "self"),
        content,
        audits: readAudits(ex.audits, content),
        steps: readSteps(ex.steps),
      },
      { today: "2026-12-01" }
    );
    expect(md.startsWith("# Scrum Master Growth\n\n## My check\n\n### Round 2")).toBe(true);
    expect(md).toContain("#### Dimensions");
    expect(md).toContain("| Events that work | 4 of 5 | Strong | up 1.5, a notable change |");
    expect(md).toContain("Compared with Round 1");
    expect(md).toContain("## Scrum audit");
    expect(md).toContain("| The Sprint and its goal | 88%, 7 of 8 points | 0 |");
    expect(md).toContain(
      "- No: Key stakeholders come to the Sprint Review and give real feedback."
    );
    expect(md).toContain("1 line was Not sure.");
    expect(md).toContain("### Doing");
    expect(md).toMatch(
      /### Done\n\n- Open every event by saying its purpose and when it will end\. \(Events that work, done \d+ \w+ 2026\)/
    );
    expect(md).toMatch(/ {2}- \d+ \w+ 2026: The team now asks for the purpose/);
  });

  it("says so when there is no check, audit or step yet", () => {
    const md = smGrowthToMarkdown(
      { instrument: inst, checks: [], content: null, audits: [], steps: [] },
      { today: "2026-12-01" }
    );
    expect(md).toContain("No check yet.");
    expect(md).toContain("No audit yet.");
    expect(md).toContain("No steps yet.");
  });

  it("marks an open step overdue and escapes the table cells", () => {
    const md = smGrowthToMarkdown(
      {
        instrument: inst,
        checks: [],
        content: null,
        audits: [],
        steps: [step({ text: "Pipe | here", due: "2026-11-01", status: "doing" })],
      },
      { today: "2026-12-01" }
    );
    expect(md).toContain("- Pipe \\| here (Events that work, due 1 Nov 2026 (overdue))");
  });
});
