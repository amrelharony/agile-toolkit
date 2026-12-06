// @vitest-environment node
/**
 * The golden test for meddlers.challenges: challenges to try a game's team
 * structures against. A canned model answer reads into challenges, a bad
 * one is salvaged, the input never holds anyone's name or label (only how
 * many are in each team), the largest input fits the request budget in
 * 3-byte text, and the fallback draws three deck cards not in the game,
 * the same ones for the same game.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  MEDDLERS_FALLBACK_DRAWS,
  meddlersChallengesFallback,
  meddlersChallengesInputFor,
  meddlersChallengesTask as task,
} from "@/lib/ai/tasks/meddlers";
import { meddlersChallengesTask as ref } from "@/lib/ai/tasks/meddlers.lite";
import { meddlersChallengesPrompt } from "@/lib/ai/tasks/meddlers.server";
import { CHALLENGE_DECK } from "@/lib/meddlers/deck";
import { MEDDLERS_MAX, type MeddlersGame } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const AT = "2026-11-20T09:00:00.000Z";
const game: MeddlersGame = {
  id: "meddlers_1",
  title: "Next year's teams",
  context: "Two products launch.",
  peopleFrom: "names",
  people: [
    { id: "person-1", label: "Ana Secret", memberId: "m1" },
    { id: "person-2", label: "Sam Hidden" },
  ],
  structures: [
    {
      id: "structure-1",
      name: "Today",
      today: true,
      teams: [{ id: "team-1", name: "Payments", people: ["person-1", "person-2"] }],
    },
    {
      id: "structure-2",
      name: "Split",
      teams: [
        { id: "team-1", name: "Payins", type: "stream-aligned", people: ["person-1"] },
        { id: "team-2", name: "Payouts", people: [] },
      ],
    },
  ],
  challenges: [{ id: "challenge-1", text: CHALLENGE_DECK[0].text, deckId: CHALLENGE_DECK[0].id }],
  ratings: [],
  createdAt: AT,
  updatedAt: AT,
};

describe("meddlers.challenges", () => {
  it("is a small, quick task anyone may run, with its ref's own fallback", () => {
    expect(task).toMatchObject({
      id: "meddlers.challenges",
      toolId: "meddlers",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
  });

  it("builds its input from the game with team sizes, never a person's name or label", () => {
    const input = meddlersChallengesInputFor(game);
    expect(input).toEqual({
      title: "Next year's teams",
      context: "Two products launch.",
      structures: [
        { name: "Today", teams: [{ name: "Payments", people: 2 }] },
        {
          name: "Split",
          teams: [
            { name: "Payins", type: "stream-aligned", people: 1 },
            { name: "Payouts", people: 0 },
          ],
        },
      ],
      existing: [CHALLENGE_DECK[0].text],
    });
    expect(JSON.stringify(input)).not.toMatch(/Ana Secret|Sam Hidden|m1/);
    expect(task.input.safeParse(input).success).toBe(true);
  });

  it("reads a typical model answer and keeps the good part of a bad one", () => {
    expect(
      parseAnswer(
        '{"challenges":[{"text":"A partner asks for a white-label version."}]}',
        task.output
      )
    ).toEqual({
      ok: true,
      data: { challenges: [{ text: "A partner asks for a white-label version." }] },
    });
    const parsed = parseAnswer(
      JSON.stringify({
        challenges: [{ text: "" }, { nope: 1 }, { text: "The cloud bill doubles." }],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.challenges).toEqual([{ text: "The cloud bill doubles." }]);
  });

  it("answers without AI with three cards not in the game, the same for the same game", () => {
    const input = meddlersChallengesInputFor(game);
    const out = meddlersChallengesFallback(input);
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.challenges).toHaveLength(MEDDLERS_FALLBACK_DRAWS);
    expect(out.challenges.map((c) => c.text)).not.toContain(CHALLENGE_DECK[0].text);
    expect(new Set(out.challenges.map((c) => c.text)).size).toBe(3);
    expect(meddlersChallengesFallback(input)).toEqual(out);
    expect(ref.fallback(input)).toEqual(out);
    // Every card in: nothing left to draw, and still a valid answer.
    const all = { ...input, existing: CHALLENGE_DECK.map((c) => c.text) };
    expect(meddlersChallengesFallback(all)).toEqual({ challenges: [] });
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const three = (n: number) => "界".repeat(n);
    const largest = {
      title: three(MEDDLERS_MAX.title),
      context: three(MEDDLERS_MAX.context),
      structures: Array.from({ length: MEDDLERS_MAX.structures }, () => ({
        name: three(60),
        teams: Array.from({ length: MEDDLERS_MAX.teams }, () => ({
          name: three(60),
          type: "complicated-subsystem" as const,
          people: MEDDLERS_MAX.people,
        })),
      })),
      existing: Array.from({ length: MEDDLERS_MAX.challenges }, () =>
        three(MEDDLERS_MAX.challenge)
      ),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds the prompt on the server, the game inside the data block", () => {
    const system = buildTaskSystem(task, meddlersChallengesPrompt);
    expect(system).toContain("challenges");
    expect(system).toContain("Never invent names of people");
    const user = buildTaskUser(meddlersChallengesPrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("Browse (stream-aligned), 4 people");
  });
});
