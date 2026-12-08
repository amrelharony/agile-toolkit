// @vitest-environment node
/**
 * The golden test for liberating-structures.invite: a canned model answer
 * gives the questions and the tip, a bad item is dropped and an over-long
 * one shortened, a malformed answer is refused (the page then offers the
 * card's question), the fallback is valid and within the card's cap for
 * every structure with a 300-character goal, the server builds the
 * structure from the catalog (the browser sends only its id), and the
 * largest input fits the request budget in 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { getAiTask } from "@/lib/ai/registry";
import { getAiPrompt } from "@/lib/ai/registry.server";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  LS_INVITE_CONTEXT_MAX,
  LS_INVITE_GOAL_MAX,
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_REFRAME_LINE_MAX,
  LS_REFRAME_PROBLEMS_MAX,
  lsInviteFallback,
  lsInviteTask,
  lsReframeFallback,
  lsReframeTask,
} from "@/lib/ai/tasks/liberating-structures";
import {
  LS_REFRAME_PROBLEM_MAX,
  hmwFrom,
  lsInviteTask as lsInviteRef,
  lsReframeTask as lsReframeRef,
  reframesFor,
} from "@/lib/ai/tasks/liberating-structures.lite";
import { lsInvitePrompt, lsReframePrompt } from "@/lib/ai/tasks/liberating-structures.server";
import { LS_CATALOG, LS_INVITE_MAX } from "@/lib/liberating-structures/catalog";
import { WORKSHOP_INVITE_MAX, WORKSHOP_ITEM_MAX } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const task = lsInviteTask;
const ok = { structureId: "ls-1-2-4-all", goal: "Fewer late releases", context: "" };

describe("liberating-structures.invite", () => {
  it("is a small, quick task anyone may use, in the registry with its prompt and ref", () => {
    expect(task).toMatchObject({
      id: "liberating-structures.invite",
      toolId: "liberating-structures",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(getAiTask(task.id)).toBe(task);
    expect(getAiPrompt(task.id)).toBe(lsInvitePrompt);
    expect(lsInviteRef.id).toBe(task.id);
    expect(lsInviteRef.fallback).toBe(task.fallback);
    // A question fits the card and a run's invite.
    expect(LS_INVITE_LINE_MAX).toBe(LS_INVITE_MAX);
    expect(LS_INVITE_LINE_MAX).toBe(WORKSHOP_INVITE_MAX);
  });

  it("caps its input to the catalog's ids and the fields' lengths", () => {
    const input = task.input;
    expect(input.safeParse(ok).success).toBe(true);
    expect(input.safeParse({ ...ok, structureId: "ls-nope" }).success).toBe(false);
    expect(input.safeParse({ ...ok, goal: "   " }).success).toBe(false);
    expect(input.safeParse({ ...ok, goal: "x".repeat(LS_INVITE_GOAL_MAX + 1) }).success).toBe(
      false
    );
    expect(input.safeParse({ ...ok, context: "x".repeat(LS_INVITE_CONTEXT_MAX + 1) }).success).toBe(
      false
    );
    expect(input.safeParse({ ...ok, people: 1 }).success).toBe(false);
    expect(input.safeParse({ ...ok, people: 10_001 }).success).toBe(false);
    expect(input.safeParse({ ...ok, people: 2.5 }).success).toBe(false);
    expect(input.safeParse({ ...ok, people: 12 }).success).toBe(true);
    for (const s of LS_CATALOG) {
      expect(input.safeParse({ ...ok, structureId: s.id }).success, s.id).toBe(true);
    }
  });

  it("reads a typical model answer", () => {
    const answer = `Here are some options:
\`\`\`json
{"invitations": [
  "What would make our releases land on the day we promise?",
  "  What slows a release down between done and shipped? "
], "tip": "Read it twice, slowly, before the first minute alone."}
\`\`\``;
    expect(parseAnswer(answer, task.output)).toEqual({
      ok: true,
      data: {
        invitations: [
          "What would make our releases land on the day we promise?",
          "What slows a release down between done and shipped?",
        ],
        tip: "Read it twice, slowly, before the first minute alone.",
      },
    });
  });

  it("drops a question too short to ask and shortens an over-long one", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        invitations: ["Why?", "Q".repeat(250), "What gets in the way of our releases?"],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.invitations).toHaveLength(2);
      expect(parsed.data.invitations[0].length).toBeLessThanOrEqual(LS_INVITE_LINE_MAX);
      expect(parsed.data.invitations[1]).toBe("What gets in the way of our releases?");
    }
  });

  it("refuses a malformed answer or one with no question, so the page falls back", () => {
    expect(parseAnswer("Sorry, I can't help with that.", task.output).ok).toBe(false);
    expect(parseAnswer('{"invitations": []}', task.output).ok).toBe(false);
    expect(parseAnswer('{"invitation": "What now?"}', task.output).ok).toBe(false);
  });

  it("answers without AI with the card's question, valid for every structure", () => {
    expect(task.fallback(task.input.parse(ok))).toEqual({
      invitations: ["What ideas do you have for fewer late releases?"],
    });
    for (const goal of [
      "Our onboarding",
      "x".repeat(LS_INVITE_GOAL_MAX),
      "界".repeat(LS_INVITE_GOAL_MAX),
    ]) {
      for (const s of LS_CATALOG) {
        const out = task.fallback(task.input.parse({ ...ok, goal, structureId: s.id }));
        expect(task.output.safeParse(out).success, `${s.id} ${goal.length}`).toBe(true);
        expect(out.invitations).toHaveLength(1);
        expect(out.invitations[0].length, s.id).toBeLessThanOrEqual(LS_INVITE_MAX);
        expect(out.invitations[0], s.id).not.toMatch(/\[[^\]]*\]/);
      }
    }
  });

  it("throws on a structure the catalog doesn't have, rather than answer nothing", () => {
    expect(() => lsInviteFallback({ ...ok, structureId: "ls-nope" })).toThrow();
    expect(() => lsInviteRef.fallback({ ...ok, structureId: "" })).toThrow();
  });

  it("builds the structure on the server from the catalog, the data inside the block", () => {
    const system = buildTaskSystem(task, lsInvitePrompt);
    expect(system).toContain("open question");
    expect(system).toContain("under 25 words");
    expect(system).toContain("No names of people");
    expect(system).toContain(`up to ${LS_INVITE_ITEMS_MAX}`);
    const user = buildTaskUser(lsInvitePrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("Structure: 1-2-4-All");
    expect(user).toContain("How it runs: 1: alone · 2: in pairs · 4: in fours · All: whole group");
    expect(user).toContain("What the group is meeting about: Fewer late releases");
    expect(user).toContain("How many people: 8");
    const bare = buildTaskUser(
      lsInvitePrompt,
      task.input.parse({ ...ok, structureId: "ls-open-space" })
    );
    expect(bare).toContain("How it runs: one open session at the group's pace");
    expect(bare).toContain("About the group: (nothing written)");
    expect(bare).toContain("How many people: (not given)");
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const three = (n: number) => "界".repeat(n);
    const longestId = LS_CATALOG.reduce((a, b) => (b.id.length > a.id.length ? b : a)).id;
    const largest = {
      structureId: longestId,
      goal: three(LS_INVITE_GOAL_MAX),
      context: three(LS_INVITE_CONTEXT_MAX),
      people: 10_000,
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });
});

/*
 * liberating-structures.reframe (P3.8 a2): a canned answer gives one "How
 * might we" per problem by id, ids it didn't send are dropped, a malformed
 * answer is refused, the fallback quotes a 280-character problem and stays
 * within 200, and the largest input fits in 3-byte text.
 */
describe("liberating-structures.reframe", () => {
  const reframe = lsReframeTask;
  const input = {
    problems: [
      { id: "p1", text: "Release sign-off waits for one person" },
      { id: "p2", text: "Stories are too big to finish in a sprint" },
    ],
  };

  it("is a small, quick task, in the registry with its prompt and ref", () => {
    expect(reframe).toMatchObject({
      id: "liberating-structures.reframe",
      toolId: "liberating-structures",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(getAiTask(reframe.id)).toBe(reframe);
    expect(getAiPrompt(reframe.id)).toBe(lsReframePrompt);
    expect(lsReframeRef.id).toBe(reframe.id);
    expect(lsReframeRef.fallback).toBe(reframe.fallback);
    expect(LS_REFRAME_PROBLEM_MAX).toBe(WORKSHOP_ITEM_MAX);
  });

  it("caps its input: 1 to 12 problems, each an id and up to 280 characters", () => {
    expect(reframe.input.safeParse(input).success).toBe(true);
    expect(reframe.input.safeParse({ problems: [] }).success).toBe(false);
    expect(
      reframe.input.safeParse({
        problems: Array.from({ length: LS_REFRAME_PROBLEMS_MAX + 1 }, (_, i) => ({
          id: `p${i}`,
          text: "A problem",
        })),
      }).success
    ).toBe(false);
    expect(
      reframe.input.safeParse({ problems: [{ id: "p1", text: "x".repeat(281) }] }).success
    ).toBe(false);
    expect(reframe.input.safeParse({ problems: [{ id: "", text: "A problem" }] }).success).toBe(
      false
    );
  });

  it("reads a canned answer, and the page keeps only the problems it sent, in order", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        reframes: [
          { id: "p2", text: "How might we split stories so each fits in a sprint?" },
          { id: "zz", text: "How might we do something nobody asked about?" },
          { id: "p1", text: "How might we sign off a release without waiting for one person?" },
          { id: "p1", text: "How might we answer the same problem twice?" },
        ],
      }),
      reframe.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(reframesFor(input, parsed.data)).toEqual([
      { id: "p1", text: "How might we sign off a release without waiting for one person?" },
      { id: "p2", text: "How might we split stories so each fits in a sprint?" },
    ]);
  });

  it("refuses a malformed answer, so the page falls back", () => {
    expect(parseAnswer("I can't do that.", reframe.output).ok).toBe(false);
    expect(parseAnswer('{"reframe": []}', reframe.output).ok).toBe(false);
  });

  it("answers without AI with our template, one per problem, within 200 characters", () => {
    const out = reframe.fallback(reframe.input.parse(input));
    expect(out.reframes).toEqual([
      {
        id: "p1",
        text: "How might we change things so that “Release sign-off waits for one person” stops getting in our way?",
      },
      {
        id: "p2",
        text: "How might we change things so that “Stories are too big to finish in a sprint” stops getting in our way?",
      },
    ]);
    for (const text of ["x".repeat(280), "界".repeat(280)]) {
      const long = reframe.fallback(reframe.input.parse({ problems: [{ id: "p1", text }] }));
      expect(reframe.output.safeParse(long).success).toBe(true);
      expect(long.reframes[0].text.length).toBeLessThanOrEqual(LS_REFRAME_LINE_MAX);
      expect(long.reframes[0].text.length).toBeLessThanOrEqual(183);
      expect(long.reframes[0].text).toContain("…”");
    }
    expect(hmwFrom("  Flaky\n tests  ")).toBe(
      "How might we change things so that “Flaky tests” stops getting in our way?"
    );
  });

  it("throws on an input its schema refuses, rather than answer what the schema refuses", () => {
    expect(() => lsReframeFallback({ problems: [] })).toThrow();
    expect(() => lsReframeFallback({ problems: [{ id: "p1", text: "   " }] })).toThrow();
    expect(() => lsReframeFallback({ problems: [{ id: "p1", text: "x".repeat(281) }] })).toThrow();
  });

  it("sends only the problems' ids and words, inside the block", () => {
    const system = buildTaskSystem(reframe, lsReframePrompt);
    expect(system).toContain("How might we");
    expect(system).toContain("No names of people");
    const user = buildTaskUser(lsReframePrompt, reframe.input.parse(input));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("p1: Release sign-off waits for one person");
    expect(user).toContain("p2: Stories are too big to finish in a sprint");
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const largest = {
      problems: Array.from({ length: LS_REFRAME_PROBLEMS_MAX }, (_, i) => ({
        id: `${"界".repeat(60)}${String(i).padStart(4, "0")}`,
        text: "界".repeat(LS_REFRAME_PROBLEM_MAX),
      })),
    };
    expect(reframe.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: reframe.id, input: largest })).toBeLessThanOrEqual(
      TOOL_AI_BODY_BUDGET
    );
  });
});
