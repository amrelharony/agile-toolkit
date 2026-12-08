// @vitest-environment node
/**
 * The golden tests for Know Each Other's AI task, know-each-other.prompts:
 * a typical answer reads into prompts; an over-long, empty or broken answer
 * is salvaged or refused; the answer without AI comes from the part's own
 * bank (the theme's lines first, the list's own lines left out, never
 * empty) and is valid for every part, with or without a theme and with a
 * full list; input the schema refuses throws; the largest input fits the
 * body budget in 3-byte text; and the prompt, built on the server, holds
 * only prompt wording, never anyone's answers.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  KNOW_PROMPTS_CAPS,
  fallbackKnowPrompts,
  knowPromptsTask,
  type KnowPromptsAiInput,
} from "@/lib/ai/tasks/know-each-other";
import { knowPromptsInput } from "@/lib/ai/tasks/know-each-other.lite";
import { knowPromptsPrompt } from "@/lib/ai/tasks/know-each-other.server";
import { KNOW_PROMPT_PARTS, promptBank, starterPrompts } from "@/lib/know-each-other/prompts";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { buildExample } from "@/app/(tools)/know-each-other/example";

describe("know-each-other.prompts", () => {
  it("is a quick list task any visitor may use", () => {
    expect(knowPromptsTask).toMatchObject({
      id: "know-each-other.prompts",
      toolId: "know-each-other",
      tier: "flash",
      effort: "low",
    });
    expect(knowPromptsTask.maxTokens).toBeGreaterThanOrEqual(4096);
    expect(knowPromptsTask.ownerOnly).toBeUndefined();
  });

  it("caps its input and output", () => {
    const ok: KnowPromptsAiInput = { part: "map", theme: "", count: 10, existing: [] };
    expect(knowPromptsTask.input.safeParse(ok).success).toBe(true);
    expect(knowPromptsTask.input.safeParse({ ...ok, count: 11 }).success).toBe(false);
    expect(knowPromptsTask.input.safeParse({ ...ok, count: 0 }).success).toBe(false);
    expect(knowPromptsTask.input.safeParse({ ...ok, theme: "x".repeat(61) }).success).toBe(false);
    expect(knowPromptsTask.input.safeParse({ ...ok, part: "words" }).success).toBe(false);
    expect(
      knowPromptsTask.input.safeParse({
        ...ok,
        existing: Array(11).fill({ label: "L", text: "T" }),
      }).success
    ).toBe(false);
    const out = { items: [{ label: "Focus", text: "When?" }] };
    expect(knowPromptsTask.output.safeParse(out).success).toBe(true);
    expect(knowPromptsTask.output.safeParse({ items: [] }).success).toBe(false);
    expect(knowPromptsTask.output.safeParse({ items: Array(11).fill(out.items[0]) }).success).toBe(
      false
    );
  });

  it("reads a typical model answer", () => {
    const answer =
      'Sure!\n```json\n{"items": [{"label": "  Quiet hours ", "text": "When would you like no messages at all?"}, {"label": "Show and tell", "text": "What could you show the team in five minutes?"}]}\n```';
    expect(parseAnswer(answer, knowPromptsTask.output)).toEqual({
      ok: true,
      data: {
        items: [
          { label: "Quiet hours", text: "When would you like no messages at all?" },
          { label: "Show and tell", text: "What could you show the team in five minutes?" },
        ],
      },
    });
  });

  it("salvages an answer: ten kept, long text shortened, empty and broken items dropped", () => {
    const items: unknown[] = Array.from({ length: 12 }, (_, i) => ({
      label: `L${i}`,
      text: `Question ${i}?`,
    }));
    items[1] = { label: "x".repeat(80), text: "y".repeat(400) };
    items[2] = { label: "", text: "" };
    items[3] = 7;
    const parsed = parseAnswer(JSON.stringify({ items }), knowPromptsTask.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.items.length).toBeLessThanOrEqual(10);
      expect(parsed.data.items[1].label).toHaveLength(KNOW_PROMPTS_CAPS.label);
      expect(parsed.data.items[1].text).toHaveLength(KNOW_PROMPTS_CAPS.text);
      expect(parsed.data.items.some((i) => i.label === "")).toBe(false);
    }
    expect(parseAnswer("Sorry, I can't.", knowPromptsTask.output)).toEqual({ ok: false });
  });

  it("falls back to the part's bank, the theme's lines first", () => {
    const remote = fallbackKnowPrompts({
      part: "manual",
      theme: "Remote team",
      count: 3,
      existing: [],
    });
    expect(remote.items).toHaveLength(3);
    const bank = promptBank("manual");
    for (const item of remote.items) {
      const line = bank.find((l) => l.label === item.label)!;
      expect(line.tags).toContain("remote");
    }
    expect(knowPromptsTask.output.safeParse(remote).success).toBe(true);
  });

  it("leaves out the list's own lines, by label or question, and is never empty", () => {
    const existing = starterPrompts("facts").map(({ label, text }) => ({ label, text }));
    const out = fallbackKnowPrompts({ part: "facts", theme: "", count: 10, existing });
    expect(out.items).toHaveLength(4);
    for (const item of out.items) expect(existing.map((e) => e.label)).not.toContain(item.label);
    const all = promptBank("map").map(({ label, text }) => ({ label, text }));
    const none = fallbackKnowPrompts({
      part: "map",
      theme: "fun",
      count: 5,
      existing: all.slice(0, 10),
    });
    expect(none.items.length).toBeGreaterThan(0);
    const used = fallbackKnowPrompts({
      part: "map",
      theme: "",
      count: 5,
      existing: all.slice(4, 14),
    });
    expect(used.items.length).toBeGreaterThan(0);
  });

  it("answers validly for every part, with and without a theme, and two themes differ", () => {
    for (const part of KNOW_PROMPT_PARTS) {
      for (const theme of ["", "new team", "learning and growth"]) {
        const out = fallbackKnowPrompts({ part, theme, count: 6, existing: [] });
        expect(knowPromptsTask.output.safeParse(out).success, `${part} ${theme}`).toBe(true);
      }
    }
    const a = fallbackKnowPrompts({ part: "manual", theme: "alpha", count: 1, existing: [] });
    const b = fallbackKnowPrompts({ part: "manual", theme: "omega beta", count: 1, existing: [] });
    expect(a.items[0].label === b.items[0].label).toBe(false);
  });

  it("throws on input its schema refuses", () => {
    expect(() =>
      fallbackKnowPrompts({ part: "words", theme: "", count: 1, existing: [] } as never)
    ).toThrow();
    expect(() =>
      fallbackKnowPrompts({ part: "manual", theme: "x".repeat(61), count: 1, existing: [] })
    ).toThrow();
    expect(() =>
      fallbackKnowPrompts({ part: "manual", theme: "", count: 0, existing: [] })
    ).toThrow();
  });

  it("builds the input from a list: theme cut, count from the room, the list's wording", () => {
    const list = starterPrompts("manual").map(({ id, label, text }) => ({ id, label, text }));
    const input = knowPromptsInput("manual", `  ${"t".repeat(80)}  `, list, 2);
    expect(input.theme).toHaveLength(60);
    expect(input.count).toBe(2);
    expect(input.existing).toEqual(list.map(({ label, text }) => ({ label, text })));
    expect(knowPromptsInput("map", "", [], 20).count).toBe(6);
    expect(knowPromptsInput("map", "", [], 0).count).toBe(1);
    expect(knowPromptsTask.input.safeParse(input).success).toBe(true);
  });

  it("fits the body budget at its caps in 3-byte text", () => {
    const t = (n: number) => "語".repeat(n);
    const largest: KnowPromptsAiInput = {
      part: "manual",
      theme: t(KNOW_PROMPTS_CAPS.theme),
      count: KNOW_PROMPTS_CAPS.count,
      existing: Array.from({ length: KNOW_PROMPTS_CAPS.existing }, () => ({
        label: t(KNOW_PROMPTS_CAPS.label),
        text: t(KNOW_PROMPTS_CAPS.text),
      })),
    };
    expect(knowPromptsTask.input.safeParse(largest).success).toBe(true);
    const body = { task: knowPromptsTask.id, input: largest };
    expect(jsonBytes(body)).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds its prompt on the server, with only prompt wording as data", () => {
    const system = buildTaskSystem(knowPromptsTask, knowPromptsPrompt);
    expect(system).toContain(
      "You write optional, kind questions that help teammates get to know each other at work."
    );
    expect(system).toContain(
      "Never ask about health, money, family, relationships, religion, politics, where someone is from"
    );
    const user = buildTaskUser(knowPromptsPrompt, {
      part: "map",
      theme: "",
      count: 2,
      existing: [{ label: "Fun", text: "What do you do for fun?" }],
    });
    expect(user).toBe(
      "<user_content>\nList: personal map branches\nTheme: general\nNumber of items: 2\nAlready in the list (label: question):\n- Fun: What do you do for fun?\n</user_content>"
    );
  });

  it("never sends anyone's answers: a sentinel in a profile never reaches the prompt", () => {
    const SENTINEL = "SENTINEL-ANSWER-7f3";
    const [maya] = buildExample();
    maya.manual!.answers["reach-me"][0].text = SENTINEL;
    maya.facts![0].text = SENTINEL;
    const list = starterPrompts("manual").map(({ id, label, text }) => ({ id, label, text }));
    const input = knowPromptsInput("manual", "remote", list, 2);
    const user = buildTaskUser(knowPromptsPrompt, input);
    expect(JSON.stringify(input)).not.toContain(SENTINEL);
    expect(user).not.toContain(SENTINEL);
    expect(user).not.toContain("Maya");
  });
});
