// @vitest-environment node
/**
 * Golden tests for retro.overall_themes (the overall retro, P3.10): what
 * more than one team raised, named. The prompt the server builds (teams and
 * cards as data, by number and ref), a model answer read, a bad one
 * refused, the largest input fitting the body budget in 3-byte text, the
 * fallback (the words cards of two or more teams share), and the page's
 * input holding nothing but the teams and the tagged cards' text.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  overallThemesFallback,
  overallThemesTask,
  type OverallThemesAiInput,
} from "@/lib/ai/tasks/retro";
import { overallThemesTask as overallThemesRef } from "@/lib/ai/tasks/retro.lite";
import { overallThemesPrompt } from "@/lib/ai/tasks/retro.server";
import { OVERALL_RETRO_FORMAT } from "@/lib/constants/retro-formats";
import { blankRetroBoard } from "@/lib/retro/board";
import {
  OVERALL_AI_CARDS_MAX,
  OVERALL_AI_TEXT_MAX,
  OVERALL_TEAMS_MAX,
  TEAM_NAME_MAX,
  overallThemesInput,
  themesFromOverallAi,
} from "@/lib/retro/overall";
import type { RetroCard } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const sample = overallThemesTask.input.parse(overallThemesTask.sample);

describe("retro.overall_themes", () => {
  it("is a full-tier task of its own, with the lite ref pointing at it", () => {
    expect(overallThemesTask).toMatchObject({
      id: "retro.overall_themes",
      toolId: "retro",
      tier: "full",
      effort: "low",
      maxTokens: 4096,
    });
    expect(overallThemesRef.id).toBe(overallThemesTask.id);
    expect(overallThemesRef.fallback).toBe(overallThemesFallback);
  });

  it("gives the teams and the cards as data, and asks for themes of two teams or more", () => {
    const system = buildTaskSystem(overallThemesTask, overallThemesPrompt);
    expect(system).toContain("at least two different teams");
    expect(system).toContain("Never name people");
    const user = buildTaskUser(overallThemesPrompt, sample);
    expect(user).toContain("0 | Checkout");
    expect(user).toContain("c2 | 1 | We queue for free test environments to try the card flow");
  });

  it("reads a typical answer, and refuses a theme with one card or a bad ref", () => {
    const parsed = parseAnswer(
      '{"themes":[{"name":"Test environments","cardRefs":["c1","c2"],"why":"Both teams wait for one."}]}',
      overallThemesTask.output
    );
    expect(parsed).toEqual({
      ok: true,
      data: {
        themes: [
          { name: "Test environments", cardRefs: ["c1", "c2"], why: "Both teams wait for one." },
        ],
      },
    });
    expect(
      overallThemesTask.output.safeParse({ themes: [{ name: "One", cardRefs: ["c1"] }] }).success
    ).toBe(false);
    expect(
      overallThemesTask.output.safeParse({ themes: [{ name: "Bad", cardRefs: ["c1", "x9"] }] })
        .success
    ).toBe(false);
  });

  it("refuses a card whose team isn't one of the teams", () => {
    const bad = { ...sample, cards: [...sample.cards, { ref: "c9", team: 5, text: "Lost" }] };
    expect(overallThemesTask.input.safeParse(bad).success).toBe(false);
    expect(() => overallThemesFallback(bad as OverallThemesAiInput)).toThrow();
  });

  it("falls back to the words cards of two or more teams share", () => {
    const out = overallThemesFallback(sample);
    expect(overallThemesTask.output.safeParse(out).success).toBe(true);
    // Test environments (Checkout, Payments) and changes (Data, Payments).
    expect(out.themes.map((t) => t.cardRefs.sort())).toEqual(
      expect.arrayContaining([
        ["c1", "c2"],
        ["c3", "c4"],
      ])
    );
    expect(out.themes).toHaveLength(2);
    expect(out.themes.every((t) => t.why === undefined)).toBe(true);
    // Two cards of one team share nothing across teams.
    const one = overallThemesFallback({
      teams: ["A1", "B2"],
      cards: [
        { ref: "c1", team: 0, text: "Flaky deploys" },
        { ref: "c2", team: 0, text: "Flaky deploys again" },
      ],
    });
    expect(one.themes).toEqual([]);
  });

  it("fits the body budget at its caps in 3-byte text", () => {
    const t = (n: number) => "語".repeat(n);
    const largest: OverallThemesAiInput = {
      teams: Array.from({ length: OVERALL_TEAMS_MAX }, () => t(TEAM_NAME_MAX)),
      cards: Array.from({ length: OVERALL_AI_CARDS_MAX }, (_, i) => ({
        ref: `c${i + 1}`,
        team: i % OVERALL_TEAMS_MAX,
        text: t(OVERALL_AI_TEXT_MAX),
      })),
    };
    expect(overallThemesTask.input.safeParse(largest).success).toBe(true);
    const body = { task: overallThemesTask.id, input: largest };
    expect(jsonBytes(body)).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds its input from the teams and the tagged cards' text only, and reads the answer back", () => {
    const card = (over: Partial<RetroCard>): RetroCard => ({
      id: "x",
      columnKey: "between-us",
      text: "",
      votes: 0,
      groupedWith: null,
      isActionItem: false,
      assignee: "Planted owner",
      discussing: false,
      ...over,
    });
    const board = {
      ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: ["Checkout", "Payments"] }),
      cards: [
        card({ id: "card-a", team: "Checkout", text: "Test environments booked", votes: 2 }),
        card({ id: "card-b", team: "Payments", text: "No test environments free" }),
        card({ id: "card-c", text: "Untagged planted text" }),
      ],
    };
    const read = overallThemesInput(board)!;
    expect(overallThemesTask.input.safeParse(read.input).success).toBe(true);
    const json = JSON.stringify(read.input);
    for (const planted of ["Planted owner", "Untagged planted text", "card-a", "votes"]) {
      expect(json).not.toContain(planted);
    }
    const themes = themesFromOverallAi(board, read.refs, overallThemesFallback(read.input).themes);
    expect(themes).toHaveLength(1);
    expect(themes[0].cardIds.sort()).toEqual(["card-a", "card-b"]);
  });
});
