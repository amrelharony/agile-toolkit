// @vitest-environment node
/**
 * The golden test for team-assessments.summary (the assessment engine's
 * summary task): a canned model answer gives the expected summary, a bad
 * answer is salvaged or refused, the fallback answers the sample, the
 * prompt reads statement text from the server's catalog (never the
 * browser) and names no one, and the largest input fits the body budget in
 * 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { assessmentSummaryFallback } from "@/lib/assessments/summary";
import { teamAssessmentsSummaryTask } from "@/lib/ai/tasks/team-assessments";
import { teamAssessmentsSummaryPrompt } from "@/lib/ai/tasks/team-assessments.server";
import {
  teamAssessmentsSummaryFallback,
  teamAssessmentsSummaryTask as ref,
} from "@/lib/ai/tasks/team-assessments.lite";
import { scaleRange } from "@/lib/assessments/bands";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { ASSESSMENT_AI_SENDS } from "@/lib/site/assessment-disclosure";
import { readTeamRounds, summaryInputFor } from "@/lib/team-assessments/rounds";
import {
  allChecks,
  check,
  every,
  stakeholdersRound,
  teamRound,
} from "../../team-assessments/fixtures";

const task = teamAssessmentsSummaryTask;

describe("team-assessments.summary", () => {
  it("is a small task for the owner and visitors alike, on the engine's fallback", () => {
    expect(task).toMatchObject({
      id: "team-assessments.summary",
      toolId: "team-assessments",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
    expect(teamAssessmentsSummaryFallback).toBe(assessmentSummaryFallback);
    expect(task.input.safeParse(task.sample).success).toBe(true);
  });

  it("reads a typical model answer", () => {
    const parsed = parseAnswer(
      '```json\n{"summary": "Helping each other is strong; focus is scattered.", "focus": [{"dimensionId": "focus", "text": "Agree one Sprint Goal.", "toolId": "sprint-goal"}], "questions": ["What pulls us apart?"]}\n```',
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data).toEqual({
        summary: "Helping each other is strong; focus is scattered.",
        focus: [{ dimensionId: "focus", text: "Agree one Sprint Goal.", toolId: "sprint-goal" }],
        questions: ["What pulls us apart?"],
      });
    }
  });

  it("salvages a crowded answer and refuses one with no summary", () => {
    const crowded = JSON.stringify({
      summary: "S.",
      focus: [
        ...Array.from({ length: 4 }, (_, k) => ({ dimensionId: "focus", text: `Try ${k}.` })),
        { dimensionId: "help", text: "Bad tool.", toolId: "nowhere" },
      ],
      questions: ["a?", "b?", "c?", "d?"],
    });
    const parsed = parseAnswer(crowded, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.focus).toHaveLength(3);
      expect(parsed.data.questions).toHaveLength(3);
    }
    expect(parseAnswer('{"focus": [], "questions": []}', task.output).ok).toBe(false);
  });

  it("falls back to the engine's summary of the sample", () => {
    const out = task.fallback(task.input.parse(task.sample));
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.summary).toMatch(/^The strongest area is Helping each other/);
    expect(out.focus.map((f) => f.dimensionId)).toEqual(["focus", "pace"]);
  });

  it("builds the prompt on the server: the check and its statements from the catalog, no names", () => {
    const system = buildTaskSystem(task, teamAssessmentsSummaryPrompt);
    expect(system).toContain("Who answered: a team.");
    expect(system).toContain("never name anyone");
    expect(system).toContain("JSON");
    const user = buildTaskUser(teamAssessmentsSummaryPrompt, task.input.parse(task.sample));
    expect(user).toContain("<user_content>");
    expect(user).toContain("Check: Sample check");
    expect(user).toContain("Answered by 6 people; only the totals are known.");
    expect(user).toContain("Changes are against the round before this one.");
    expect(user).toContain(
      "- focus: Shared focus (Whether the team knows what matters now and works on it together.): 2.42 of 5. Band: Scattered. Change: down 0.5."
    );
    // Statement text and dimension words come from the server's copy, by id.
    expect(user).toContain(
      "Our work pulls us in too many directions at once. (Shared focus): 2.17 of 5 (worded the other way"
    );
    expect(user).toContain("sprint-goal (Sprint Goal");
  });

  it("ignores statement ids the server doesn't know, and an unknown check", () => {
    const user = buildTaskUser(
      teamAssessmentsSummaryPrompt,
      task.input.parse({
        ...task.sample,
        instrumentId: "not-a-check",
        items: [{ id: "x-planted", dimensionId: "focus", mean: 3 }],
      })
    );
    expect(user).toContain("Check: not-a-check");
    expect(user).not.toContain("x-planted");
    expect(user).not.toContain("The lowest and highest statements");
    // Without the check on the server, the input's own label stands.
    expect(user).toContain("- focus: Shared focus: 2.42 of 5.");
  });

  it("uses the server's dimension labels over the browser's for a check it knows", () => {
    const user = buildTaskUser(
      teamAssessmentsSummaryPrompt,
      task.input.parse({
        ...task.sample,
        dimensions: task.sample.dimensions.map((d) =>
          d.id === "help" ? { ...d, label: "Planted label" } : d
        ),
      })
    );
    expect(user).not.toContain("Planted label");
    expect(user).toContain("- help: Helping each other (");
  });

  it("caps its input, and its largest input fits the body budget in 3-byte text", () => {
    const w = (n: number) => "界".repeat(n);
    const dims = Array.from({ length: 12 }, (_, k) => ({
      id: `${String(k).padStart(2, "0")}${"d".repeat(38)}`,
      label: w(60),
      score: 3,
      band: w(40),
      next: w(200),
      toolId: "retro" as const,
      delta: 1.25,
    }));
    const largest = task.input.parse({
      ...task.sample,
      instrumentId: "i".repeat(40),
      dimensions: dims,
      items: Array.from({ length: 8 }, (_, k) => ({
        id: `${k}${"s".repeat(39)}`,
        dimensionId: dims[k].id,
        mean: 3,
      })),
      leading: dims.map((d) => d.id),
    });
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
    expect(task.input.safeParse({ ...task.sample, dimensions: [...dims, dims[0]] }).success).toBe(
      false
    );
    expect(
      task.input.safeParse({ ...task.sample, dimensions: [{ ...dims[0], label: w(61) }] }).success
    ).toBe(false);
  });
});

/* ── Team Assessments' own checks (the tools plan's P3.1) ─────────────── */

describe("team-assessments.summary on the tool's ten checks", () => {
  /** A round of `inst` with dimensions spread low to high, as a real round reads. */
  const spread = (inst: AssessmentInstrument) =>
    Object.fromEntries(
      inst.dimensions.map((d, i) => [d.id, Math.min(scaleRange(inst.scale).max, 2 + (i % 3) * 0.7)])
    );

  it("builds an input the schema takes from every check, and a valid answer without AI", async () => {
    for (const inst of await allChecks()) {
      const before = teamRound(inst, every(inst, 2), { id: "asmt_before", date: "2026-10-01" });
      const now = teamRound(inst, spread(inst), { id: "asmt_now" });
      const rounds = readTeamRounds([before, now]);
      const { input } = summaryInputFor(inst, rounds[1], rounds);
      expect(task.input.safeParse(input).success, inst.id).toBe(true);
      expect(input.compare).toBe("previous");
      expect(task.output.safeParse(task.fallback(input)).success, inst.id).toBe(true);

      const alone = summaryInputFor(inst, rounds[0], rounds.slice(0, 1)).input;
      expect(alone.compare, inst.id).toBeUndefined();
      expect(task.output.safeParse(task.fallback(alone)).success, inst.id).toBe(true);
    }
  });

  it("goes by the band where one skill holds a zone back, with and without AI", async () => {
    const inst = await check("fluency-zones");
    const round = teamRound(inst, every(inst, 3), {}, 5);
    Object.assign(round.counts, {
      "delivering-1": [0, 0, 0, 5],
      "delivering-2": [0, 0, 0, 5],
      "delivering-3": [0, 2, 3, 0],
      "strengthening-1": [0, 0, 4, 1],
    });
    const { input } = summaryInputFor(inst, round, [round]);
    expect(input.dimensions.find((d) => d.id === "delivering")).toMatchObject({
      score: 3.53,
      level: 0,
      heldBy: ["delivering-3"],
    });
    expect(task.input.safeParse(input).success).toBe(true);
    // It called Delivering the strongest area, and all three steps were about other zones.
    const out = task.fallback(input);
    expect(out.summary).toBe(
      "The strongest area is Strengthening at 3.07 of 4 (Usual, not yet under pressure); the lowest is Delivering at 3.53 of 4 (Not yet fluent), held back by its weakest statement."
    );
    expect(out.focus[0].dimensionId).toBe("delivering");
    const user = buildTaskUser(teamAssessmentsSummaryPrompt, input);
    expect(user).toContain("Held back by: “Our code stays easy to change as it grows.”.");
    expect(user.match(/Held back by/g)).toHaveLength(1);
    // Two, and what the schema refuses.
    const two = { ...input, dimensions: input.dimensions.map((d) => ({ ...d })) };
    two.dimensions[1].heldBy = ["delivering-3", "delivering-2"];
    expect(task.fallback(two).summary).toMatch(/, held back by its 2 weakest statements\.$/);
    for (const bad of [{ level: -1 }, { level: 0.5 }, { heldBy: ["a", "b", "c", "d", "e"] }]) {
      const worse = {
        ...input,
        dimensions: input.dimensions.map((d, i) => (i === 1 ? { ...d, ...bad } : d)),
      };
      expect(task.input.safeParse(worse).success).toBe(false);
      expect(() => task.fallback(worse)).toThrow();
    }
  });

  it("answers without AI when every dimension but one is held back", async () => {
    for (const inst of await allChecks()) {
      const targets = { ...every(inst, null), [inst.dimensions[0].id]: 2.5 };
      const r = readTeamRounds([teamRound(inst, targets)]);
      const { input } = summaryInputFor(inst, r[0], r);
      expect(task.input.safeParse(input).success, inst.id).toBe(true);
      const out = task.fallback(input);
      expect(task.output.safeParse(out).success, inst.id).toBe(true);
      expect(out.focus.map((f) => f.dimensionId)).toEqual([inst.dimensions[0].id]);
    }
  });

  it("fits the body budget for every check at its largest, in 3-byte text", async () => {
    const w = (s: string | undefined) => (s === undefined ? s : "界".repeat(s.length));
    for (const inst of await allChecks()) {
      const r = readTeamRounds([teamRound(inst, spread(inst))]);
      const { input } = summaryInputFor(inst, r[0], r);
      const wide = {
        ...input,
        instrumentId: "i".repeat(32),
        dimensions: input.dimensions.map((d) => ({
          ...d,
          id: d.id.padEnd(32, "d"),
          label: w(d.label) as string,
          band: w(d.band),
          next: w(d.next),
        })),
        items: input.items.map((it) => ({
          ...it,
          id: it.id.padEnd(32, "s"),
          dimensionId: it.dimensionId.padEnd(32, "d"),
        })),
        leading: input.leading?.map((id) => id.padEnd(32, "d")),
      };
      expect(task.input.safeParse(wide).success, inst.id).toBe(true);
      expect(jsonBytes({ task: task.id, input: wide }), inst.id).toBeLessThanOrEqual(
        TOOL_AI_BODY_BUDGET
      );
    }
  });
});

/* ── P3.1b: the stakeholders' Zombie Scrum set and its pair ───────────── */

describe("team-assessments.summary on the stakeholders' set (P3.1b)", () => {
  const pairOfRounds = async () => {
    const zombie = await check("zombie-scrum");
    const outside = await check("zombie-scrum-outside");
    const before = stakeholdersRound(outside, every(outside, 3), {
      id: "asmt_out_before",
      date: "2026-10-01",
    });
    const team = teamRound(zombie, every(zombie, 4), {
      id: "asmt_team",
      date: "2026-11-01",
      pairId: "pair_1",
    });
    const theirs = stakeholdersRound(
      outside,
      { needs: 3, release: 2, learning: 3.5, autonomy: null },
      { id: "asmt_out", date: "2026-11-02", pairId: "pair_1" }
    );
    return { zombie, outside, rounds: readTeamRounds([before, team, theirs]) };
  };

  it("builds an input the schema takes, compared only with the stakeholders' round before, and a valid answer without AI", async () => {
    const { outside, rounds } = await pairOfRounds();
    const theirs = rounds.find((r) => r.id === "asmt_out")!;
    const { input, previous } = summaryInputFor(outside, theirs, rounds);
    expect(task.input.safeParse(input).success).toBe(true);
    expect(input.audience).toBe("stakeholders");
    expect(input.compare).toBe("previous");
    // The round before is the stakeholders' own, never the team's round paired with it.
    expect(previous?.responses).toBe(10);
    expect(input.dimensions.find((d) => d.id === "release")?.delta).toBe(-1);
    expect(task.output.safeParse(task.fallback(input)).success).toBe(true);
  });

  it("never sends the stakeholders' compare while the AI line doesn't name it", async () => {
    const { zombie, outside, rounds } = await pairOfRounds();
    // The line and the input go together: until the line names the
    // stakeholders' round (Decision D2), no input compares with it.
    const named = /stakeholder/i.test(ASSESSMENT_AI_SENDS);
    for (const r of rounds) {
      const inst = r.instrumentId === "zombie-scrum" ? zombie : outside;
      const { input } = summaryInputFor(inst, r, rounds);
      if (!named) expect(input.compare, r.id).not.toBe("stakeholders");
      // Nothing of the pair travels: no pair id, round name or date.
      const text = JSON.stringify(input);
      expect(text).not.toContain("pair_1");
      expect(text).not.toContain("2026-11-0");
    }
  });
});
