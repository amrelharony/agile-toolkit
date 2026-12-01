// @vitest-environment node
/**
 * The golden test for scrum-guide.match_patterns: a canned answer gives
 * patterns with reasons, an unknown, skipped or repeated id is dropped by
 * the page's clean-up, a malformed answer gives the fallback, the fallback
 * matches symptom words (the lite ref's own function), the prompt is built on
 * the server with the catalog and the problem inside the block, and the
 * largest input fits the body budget in 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  MATCH_PROBLEM_MAX,
  MATCH_SKIP_MAX,
  matchPatternsInput,
  matchPatternsTask,
} from "@/lib/ai/tasks/scrum-guide";
import { matchPatternsTask as matchPatternsRef } from "@/lib/ai/tasks/scrum-guide.lite";
import { matchPatternsPrompt } from "@/lib/ai/tasks/scrum-guide.server";
import { SCRUM_PATTERN_IDS } from "@/lib/scrum-patterns/ids";
import { cleanMatches } from "@/lib/scrum-patterns/match";
import { TOOL_LIST_MAX } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const task = matchPatternsTask;

describe("scrum-guide.match_patterns", () => {
  it("is a small, quick task", () => {
    expect(task).toMatchObject({ tier: "flash", effort: "low", maxTokens: 4096 });
    expect(task.id).toBe("scrum-guide.match_patterns");
    expect(matchPatternsRef.fallback).toBe(task.fallback);
  });

  it("reads a typical model answer", () => {
    const parsed = parseAnswer(
      '```json\n{"matches":[{"patternId":"illegitimus-non-interruptus","why":"Urgent work breaks in mid-sprint."},{"patternId":"sprint-goal","why":"A clear goal helps say no."}]}\n```',
      task.output
    );
    expect(parsed).toEqual({
      ok: true,
      data: {
        matches: [
          { patternId: "illegitimus-non-interruptus", why: "Urgent work breaks in mid-sprint." },
          { patternId: "sprint-goal", why: "A clear goal helps say no." },
        ],
      },
    });
  });

  it("drops an unknown, a skipped and a repeated pattern on the page", () => {
    const parsed = parseAnswer(
      '{"matches":[{"patternId":"made-up","why":"No"},{"patternId":"vision","why":"Aim"},{"patternId":"vision","why":"Again"},{"patternId":"sprint-goal","why":"Marked"}]}',
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(cleanMatches(parsed.data.matches, ["sprint-goal"])).toEqual([
        { patternId: "vision", why: "Aim" },
      ]);
    }
  });

  it("refuses a malformed answer, so the fallback answers instead", () => {
    expect(parseAnswer("Sorry, I can't help with that.", task.output).ok).toBe(false);
    expect(parseAnswer('{"matches":"vision"}', task.output).ok).toBe(false);
    const out = task.fallback(task.input.parse(task.sample));
    expect(task.output.safeParse(out).success).toBe(true);
  });

  it("falls back to the symptoms' words, leaving out marked patterns", () => {
    const out = task.fallback({ problem: "We plan more than we finish", skip: [] });
    expect(out.matches[0]).toEqual({
      patternId: "yesterdays-weather",
      why: "It fits: We plan more than we finish.",
    });
    const skipped = task.fallback({
      problem: "We plan more than we finish",
      skip: ["yesterdays-weather"],
    });
    expect(skipped.matches.map((m) => m.patternId)).not.toContain("yesterdays-weather");
    expect(task.fallback({ problem: "zzz", skip: [] })).toEqual({ matches: [] });
    for (const m of out.matches) expect(SCRUM_PATTERN_IDS).toContain(m.patternId);
  });

  it("builds the prompt on the server, with the catalog and the problem in the block", () => {
    const system = buildTaskSystem(task, matchPatternsPrompt);
    expect(system).toContain("yesterdays-weather | Yesterday's Weather |");
    expect(system).toContain("empty list rather than force one");
    expect(
      buildTaskUser(matchPatternsPrompt, { problem: "Work breaks in", skip: ["vision"] })
    ).toBe("<user_content>\nProblem: Work breaks in\nAlready marked: vision\n</user_content>");
    expect(buildTaskUser(matchPatternsPrompt, { problem: "x", skip: [] })).toContain(
      "Already marked: none"
    );
  });

  it("builds its input from the page: the problem cut, the marked patterns once each", () => {
    const input = matchPatternsInput(`  ${"p".repeat(MATCH_PROBLEM_MAX + 50)}  `, [
      "vision",
      "vision",
      "kaizen-pulse",
    ]);
    expect(input.problem).toHaveLength(MATCH_PROBLEM_MAX);
    expect(input.skip).toEqual(["vision", "kaizen-pulse"]);
    expect(task.input.safeParse(input).success).toBe(true);
    expect(MATCH_SKIP_MAX).toBe(TOOL_LIST_MAX.patternMarks);
  });

  it("caps its input", () => {
    expect(task.input.safeParse({ problem: "", skip: [] }).success).toBe(false);
    expect(
      task.input.safeParse({ problem: "x".repeat(MATCH_PROBLEM_MAX + 1), skip: [] }).success
    ).toBe(false);
    expect(
      task.input.safeParse({
        problem: "x",
        skip: Array.from({ length: MATCH_SKIP_MAX + 1 }, () => "vision"),
      }).success
    ).toBe(false);
  });

  it("fits the largest input in the body budget, in 3-byte text", () => {
    const wide = (n: number) => "語".repeat(n);
    const largest = {
      problem: wide(MATCH_PROBLEM_MAX),
      skip: Array.from({ length: MATCH_SKIP_MAX }, () => wide(60)),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThan(TOOL_AI_BODY_BUDGET);
  });
});
