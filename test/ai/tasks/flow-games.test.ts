// @vitest-environment node
/**
 * Golden tests for Flow Games' AI task: the prompt the server builds (the
 * rounds' numbers, no names), a typical answer read into the output, a bad
 * one salvaged or refused, the fallback for each of the five games, the
 * largest input in 3-byte text within the body budget, and no name from a
 * planted roster in what the page sends.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  FLOW_GAMES_AI as CAP,
  FLOW_METRIC_KEYS,
  fallbackFlowDebrief,
  flowGamesDebriefTask,
  type FlowDebriefInput,
} from "@/lib/ai/tasks/flow-games";
import { flowGamesDebriefPrompt } from "@/lib/ai/tasks/flow-games.server";
import { debriefInputFor, planRecordRound, planStartRun } from "@/lib/flow-games/model";
import { FLOW_GAMES_INITIAL } from "@/lib/flow-games/state";

const task = flowGamesDebriefTask;
const valid = (out: unknown) => task.output.safeParse(out).success;

describe("flow-games.debrief", () => {
  it("is a quick task, open to visitors, with 26 metric keys", () => {
    expect(task).toMatchObject({ toolId: "flow-games", tier: "flash", maxTokens: 4096 });
    expect(task.ownerOnly).toBeUndefined();
    expect(FLOW_METRIC_KEYS).toHaveLength(26);
  });

  it("sends the game and each row's numbers, and asks for no blame and no names", () => {
    const user = buildTaskUser(flowGamesDebriefPrompt, task.input.parse(task.sample));
    expect(user).toContain("Game: Penny game (about batch size");
    expect(user).toContain(
      "- Batches of 1: first_out_s 8, all_done_s 46, idle_s 24, real_first_out_s 9, real_all_done_s 41"
    );
    const withNote = task.input.parse({
      game: "ball-point",
      rounds: [
        { label: "Round 1", numbers: [{ key: "actual", value: 12 }], note: "Stand in a circle" },
      ],
    });
    expect(buildTaskUser(flowGamesDebriefPrompt, withNote)).toContain("  Note: Stand in a circle");
    const system = buildTaskSystem(task, flowGamesDebriefPrompt);
    expect(system).toContain("No blame and no names");
    expect(system).toContain("Plain text");
  });

  it("reads a typical answer, keeping five questions", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        questions: ["One?", "Two?", "Three?", "Four?", "Five?", "Six?"],
        takeaway: "Small batches got coins out sooner.",
      }),
      task.output
    );
    expect(parsed.ok && parsed.data.questions).toHaveLength(5);
    expect(parsed.ok && parsed.data.takeaway).toBe("Small batches got coins out sooner.");
    // Questions alone still read; no questions at all don't.
    expect(parseAnswer('{"questions": ["Why?"]}', task.output).ok).toBe(true);
    expect(parseAnswer('{"questions": [], "takeaway": "x"}', task.output).ok).toBe(false);
  });

  it("refuses an input it can't take: an unknown key, no rows, too many", () => {
    expect(
      task.input.safeParse({
        game: "penny",
        rounds: [{ label: "A", numbers: [{ key: "name", value: 1 }] }],
      }).success
    ).toBe(false);
    expect(task.input.safeParse({ game: "penny", rounds: [] }).success).toBe(false);
    expect(() => fallbackFlowDebrief({ game: "penny", rounds: [] })).toThrow(
      "Play or simulate a round first."
    );
    expect(() =>
      fallbackFlowDebrief({ game: "chess" as never, rounds: task.sample.rounds })
    ).toThrow();
  });
});

const row = (label: string, numbers: Record<string, number>, note?: string) => ({
  label,
  numbers: Object.entries(numbers).map(([key, value]) => ({
    key: key as (typeof FLOW_METRIC_KEYS)[number],
    value,
  })),
  ...(note ? { note } : {}),
});

describe("the fallback, for each game", () => {
  it("compares batch sizes in a penny game", () => {
    const out = fallbackFlowDebrief(task.sample);
    expect(out.questions[0]).toBe(
      "With batches of 1 the first coins came out 20 times sooner. Where do we still pass work on in big batches?"
    );
    expect(out.questions).toContain(
      "How close were the real coins to the page's numbers, and what slowed us down?"
    );
    expect(out.takeaway).toBe(
      "Batches of 1 got the first coins out after 8 s; batches of 20 took 160 s."
    );
    expect(valid(out)).toBe(true);
  });

  it("compares the rules in a dot game", () => {
    const input: FlowDebriefInput = {
      game: "dots",
      rounds: [
        row("Round 1: push in batches", { done: 5, in_progress: 12, rejected: 2, minutes: 3 }),
        row("Round 2: one at a time", { done: 9, in_progress: 6, rejected: 0, minutes: 3 }),
      ],
    };
    const out = fallbackFlowDebrief(input);
    expect(out.questions[0]).toBe(
      "Round 2: one at a time finished 3 notes a minute against 1.7 in round 1: push in batches. What made the difference?"
    );
    expect(out.questions[1]).toMatch(/^Round 1: push in batches left 12 notes in progress/);
    expect(valid(out)).toBe(true);
  });

  it("compares rounds in ball pass", () => {
    const out = fallbackFlowDebrief({
      game: "ball-point",
      rounds: [
        row("Round 1", { estimate: 20, actual: 12, dropped: 6 }),
        row("Round 2", { estimate: 25, actual: 22, dropped: 1 }),
      ],
    });
    expect(out.questions[0]).toBe(
      "We went from 12 balls in round 1 to 22 in round 2. Which change helped most?"
    );
    expect(out.questions[1]).toBe(
      "Our estimates were off by about 5.5 balls a round. What made them hard to get right?"
    );
    expect(out.takeaway).toBe("Round 2 passed 22 balls, up from 12 in round 1.");
    expect(valid(out)).toBe(true);
  });

  it("compares limits in a coin-flip kanban game", () => {
    const out = fallbackFlowDebrief({
      game: "featureban",
      rounds: [
        row("Round 1: no limits", { throughput: 3, lead_days: 17.5, unfinished: 9 }),
        row("Round 2: limits 3 and 2", { throughput: 4, lead_days: 8, unfinished: 2 }),
      ],
    });
    expect(out.questions[0]).toMatch(
      /^Lead time was about 17.5 days in round 1: no limits and 8 in round 2/
    );
    expect(out.takeaway).toBe(
      "Round 2: limits 3 and 2 finished cards in about 8 days, against 17.5."
    );
    expect(valid(out)).toBe(true);
  });

  it("compares teams with the never-invest line in debt dice", () => {
    const out = fallbackFlowDebrief({
      game: "dice-of-debt",
      rounds: [
        row("Team 1", { total_value: 150, baseline_value: 133, rush_count: 1 }),
        row("Team 2", { total_value: 120, baseline_value: 133 }),
      ],
    });
    expect(out.questions[0]).toBe(
      "Team 1 delivered 150 against 133 without investing. When did investing start to pay off?"
    );
    expect(out.questions).toContain(
      "Rushing added debt every time. Where do we take shortcuts today?"
    );
    expect(valid(out)).toBe(true);
  });

  it("asks what follows from the numbers, one of a thing in the singular", () => {
    const one = fallbackFlowDebrief({
      game: "ball-point",
      rounds: [row("Round 1", { estimate: 1, actual: 1, dropped: 1 })],
    }).questions;
    expect(one[0]).toBe("Our estimates were right every round. What made them easy to get right?");
    expect(one[1]).toBe("1 ball fell. What did going faster cost us?");
    const limits = fallbackFlowDebrief({
      game: "featureban",
      rounds: [
        row("Round 1: no limits", { lead_days: 18.6, unfinished: 1 }),
        row("Round 2: no limits", { lead_days: 2.2, unfinished: 0 }),
      ],
    }).questions;
    expect(limits[0]).toMatch(/2\.2 in round 2: no limits\. What made the difference\?$/);
    expect(limits.join(" ")).toContain("left 1 card unfinished.");
    const debt = (total_value: number) =>
      fallbackFlowDebrief({
        game: "dice-of-debt",
        rounds: [row("Team 1", { total_value, baseline_value: 84 })],
      }).questions[0];
    expect(debt(82)).toBe(
      "Team 1 delivered 82 against 84 without investing. What kept us from doing better?"
    );
    expect(debt(84)).toMatch(/What would investing have changed\?$/);
  });

  it("answers a single row with no comparison, still valid", () => {
    for (const game of ["penny", "dots", "ball-point", "featureban", "dice-of-debt"] as const) {
      const out = fallbackFlowDebrief({ game, rounds: [row("Round 1", {})] });
      expect(out.questions.length, game).toBeGreaterThan(0);
      expect(valid(out), game).toBe(true);
    }
  });
});

describe("the budget and the names", () => {
  it("fits the body budget at every cap, in 3-byte text", () => {
    const wide = (n: number) => "語".repeat(n);
    const input = {
      game: "dots" as const,
      rounds: Array.from({ length: CAP.rounds }, () => ({
        label: wide(CAP.label),
        numbers: FLOW_METRIC_KEYS.slice(0, CAP.numbers).map((key) => ({
          key,
          value: -CAP.value + 0.5,
        })),
        note: wide(CAP.note),
      })),
    };
    expect(task.input.safeParse(input).success).toBe(true);
    expect(jsonBytes({ task: task.id, input })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
    // The fallback copes with it too, within its caps.
    expect(valid(fallbackFlowDebrief(input))).toBe(true);
  });

  it("never sends a name from the team's roster", () => {
    const roster = ["Anastasia Quill", "Bartholomew Oak", "Celestine Vane"];
    let s = FLOW_GAMES_INITIAL;
    const start = planStartRun(
      s,
      { game: "dots", players: roster },
      { id: "fg_00000001", now: "2026-12-01T09:00:00.000Z" }
    );
    if (!start.ok) throw new Error(start.reason);
    s = start.state;
    const rec = planRecordRound(
      s,
      "fg_00000001",
      { game: "dots", round: { rule: "single", minutes: 3, done: 6, inProgress: 2, rejected: 1 } },
      "2026-12-01T09:05:00.000Z"
    );
    if (!rec.ok) throw new Error(rec.reason);
    const input = debriefInputFor(rec.run)!;
    expect(task.input.safeParse(input).success).toBe(true);
    const text = JSON.stringify(input);
    for (const name of roster) {
      for (const part of name.split(" ")) expect(text).not.toContain(part);
    }
    expect(buildTaskUser(flowGamesDebriefPrompt, task.input.parse(input))).not.toMatch(
      /Anastasia|Bartholomew|Celestine/
    );
  });
});
