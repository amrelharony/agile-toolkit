// @vitest-environment node
/**
 * The golden tests for the Management Kit's AI task, management-kit.areas:
 * a typical answer reads into decision areas; an over-long, empty or broken
 * answer is salvaged or refused, and a level the answer slips in is
 * dropped; the answer without AI is our starter list, the note's words
 * first and the board's own areas left out; input the schema refuses
 * throws; the largest input fits the body budget in 3-byte text; and the
 * input a board builds holds only its note and its areas: never its title,
 * leader or team, nor a round's counts.
 *
 * And for management-kit.behaviours: a typical answer reads into lines; an
 * over-long or broken answer is salvaged or falls back, and a line for a
 * value that isn't agreed is dropped by the page's matcher; the answer
 * without AI gives each deck value's two lines and a line to fill in for a
 * value of the team's own, leaving out lines the set has; the largest input
 * fits in 3-byte text; and the input a set builds holds its agreed values,
 * note and lines only: never its title, points, counts or anyone's sort.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  MANAGEMENT_KIT_AREAS_CAPS,
  MANAGEMENT_KIT_BEHAVIOURS_CAPS,
  behaviourLinesFor,
  managementKitAreasFallback,
  managementKitAreasInput,
  managementKitAreasTask,
  managementKitBehavioursFallback,
  managementKitBehavioursInput,
  managementKitBehavioursTask,
  type ManagementKitAreasAiInput,
  type ManagementKitBehavioursAiInput,
} from "@/lib/ai/tasks/management-kit";
import {
  managementKitAreasTask as areasRef,
  managementKitBehavioursTask as behavioursRef,
} from "@/lib/ai/tasks/management-kit.lite";
import {
  managementKitAreasPrompt,
  managementKitBehavioursPrompt,
} from "@/lib/ai/tasks/management-kit.server";
import { DELEGATION_STARTERS, VALUES_DECK } from "@/lib/management-kit/decks";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { buildExample } from "@/app/(tools)/management-kit/example";

describe("management-kit.areas", () => {
  it("is a quick list task any visitor may use", () => {
    expect(managementKitAreasTask).toMatchObject({
      id: "management-kit.areas",
      toolId: "management-kit",
      tier: "flash",
      effort: "low",
    });
    expect(managementKitAreasTask.maxTokens).toBeGreaterThanOrEqual(4096);
    expect(managementKitAreasTask.ownerOnly).toBeUndefined();
    expect(areasRef.fallback).toBe(managementKitAreasTask.fallback);
  });

  it("caps its input and output", () => {
    const ok: ManagementKitAreasAiInput = { context: "", existing: [] };
    const input = managementKitAreasTask.input;
    expect(input.safeParse(ok).success).toBe(true);
    expect(input.safeParse({ ...ok, context: "x".repeat(1001) }).success).toBe(false);
    expect(input.safeParse({ ...ok, existing: Array(41).fill("Area") }).success).toBe(false);
    expect(input.safeParse({ ...ok, existing: ["x".repeat(201)] }).success).toBe(false);
    expect(input.safeParse({ ...ok, existing: [" "] }).success).toBe(false);
    const output = managementKitAreasTask.output;
    expect(output.safeParse({ areas: [] }).success).toBe(true);
    expect(output.safeParse({ areas: Array(13).fill({ text: "A" }) }).success).toBe(false);
    expect(output.safeParse({ areas: [{ text: "" }] }).success).toBe(false);
  });

  it("reads a typical model answer", () => {
    const answer =
      'Here you go:\n```json\n{"areas": [{"text": "  Who answers support tickets ", "situation": "A customer emails the team directly."}, {"text": "How we pick our tech debt"}]}\n```';
    expect(parseAnswer(answer, managementKitAreasTask.output)).toEqual({
      ok: true,
      data: {
        areas: [
          {
            text: "Who answers support tickets",
            situation: "A customer emails the team directly.",
          },
          { text: "How we pick our tech debt" },
        ],
      },
    });
  });

  it("salvages an answer: twelve kept, long text shortened, empty items and levels dropped", () => {
    const areas: unknown[] = Array.from({ length: 15 }, (_, i) => ({
      text: `Area ${i}`,
      level: 5,
    }));
    areas[1] = { text: "x".repeat(260), situation: "y".repeat(400) };
    areas[2] = { text: "" };
    areas[3] = 7;
    const parsed = parseAnswer(JSON.stringify({ areas }), managementKitAreasTask.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.areas.length).toBeLessThanOrEqual(MANAGEMENT_KIT_AREAS_CAPS.areas);
      expect(parsed.data.areas.some((a) => a.text === "")).toBe(false);
      for (const a of parsed.data.areas) {
        expect(a.text.length).toBeLessThanOrEqual(MANAGEMENT_KIT_AREAS_CAPS.text);
        expect((a.situation ?? "").length).toBeLessThanOrEqual(MANAGEMENT_KIT_AREAS_CAPS.situation);
        // A level the model slipped in never reaches the page.
        expect(a).not.toHaveProperty("level");
      }
    }
    expect(parseAnswer("Sorry, I can't.", managementKitAreasTask.output)).toEqual({ ok: false });
  });

  it("falls back to our starters, the note's words first, the board's own left out", () => {
    const out = managementKitAreasFallback({
      context: "We keep arguing about holidays and the training budget",
      existing: ["Choosing the tools we use"],
    });
    expect(out.areas).toHaveLength(MANAGEMENT_KIT_AREAS_CAPS.areas);
    expect(
      out.areas
        .slice(0, 2)
        .map((a) => a.text)
        .sort()
    ).toEqual(["How we spend the training budget", "When we take time off"].sort());
    expect(out.areas.map((a) => a.text)).not.toContain("Choosing the tools we use");
    expect(out.areas.every((a) => !("level" in a))).toBe(true);
    expect(managementKitAreasTask.output.safeParse(out).success).toBe(true);
  });

  it("is valid with an empty note, in the list's order, and empty once every starter is there", () => {
    const plain = managementKitAreasFallback({ context: "", existing: [] });
    expect(plain.areas.map((a) => a.text)).toEqual(
      DELEGATION_STARTERS.slice(0, 12).map((s) => s.text)
    );
    const repeats = managementKitAreasFallback({
      context: "",
      existing: DELEGATION_STARTERS.slice(0, 18).map((s) => `  ${s.text.toUpperCase()} `),
    });
    expect(repeats.areas.map((a) => a.text)).toEqual(
      DELEGATION_STARTERS.slice(18).map((s) => s.text)
    );
    const none = managementKitAreasFallback({
      context: "",
      existing: DELEGATION_STARTERS.map((s) => s.text),
    });
    expect(none).toEqual({ areas: [] });
    expect(managementKitAreasTask.output.safeParse(none).success).toBe(true);
  });

  it("throws on input its schema refuses", () => {
    expect(() => managementKitAreasFallback({ context: "x".repeat(1001), existing: [] })).toThrow();
    expect(() => managementKitAreasFallback({ context: "", existing: [""] })).toThrow();
    expect(() =>
      managementKitAreasFallback({ context: "", existing: Array(41).fill("A") })
    ).toThrow();
    expect(() => managementKitAreasFallback(null as never)).toThrow();
  });

  it("builds the input from a board: its note and areas, never its title, leader, team or rounds", () => {
    const [board] = buildExample(new Date("2026-11-20T09:00:00.000Z")).delegationBoards;
    const input = managementKitAreasInput(board);
    expect(input).toEqual({
      context: board.note,
      existing: board.areas.map((a) => a.text),
    });
    const json = JSON.stringify(input);
    for (const planted of [board.title, board.leader, board.team, "0,0,1,3,1,0,0"]) {
      expect(json).not.toContain(planted);
    }
    expect(json).not.toContain("counts");
    expect(json).not.toContain("level");
    expect(managementKitAreasTask.input.safeParse(input).success).toBe(true);
    expect(managementKitAreasInput({ areas: [] })).toEqual({ context: "", existing: [] });
  });

  it("fits the body budget at its caps in 3-byte text", () => {
    const t = (n: number) => "語".repeat(n);
    const largest: ManagementKitAreasAiInput = {
      context: t(MANAGEMENT_KIT_AREAS_CAPS.context),
      existing: Array.from({ length: MANAGEMENT_KIT_AREAS_CAPS.existing }, () =>
        t(MANAGEMENT_KIT_AREAS_CAPS.text)
      ),
    };
    expect(managementKitAreasTask.input.safeParse(largest).success).toBe(true);
    const body = { task: managementKitAreasTask.id, input: largest };
    expect(jsonBytes(body)).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds its prompt on the server: never a level, the note and areas as data", () => {
    const system = buildTaskSystem(managementKitAreasTask, managementKitAreasPrompt);
    expect(system).toContain(
      "Never suggest a delegation level or who should decide; the team votes on that."
    );
    expect(system).not.toMatch(/Management 3\.0|Delegation Poker/);
    const user = buildTaskUser(managementKitAreasPrompt, {
      context: "",
      existing: ["The release date"],
    });
    expect(user).toBe(
      "<user_content>\nWhat the board is for: (not written yet)\n\nDecision areas already on the board:\n- The release date\n</user_content>"
    );
  });
});

describe("management-kit.behaviours", () => {
  const B = MANAGEMENT_KIT_BEHAVIOURS_CAPS;

  it("is a quick list task any visitor may use, with the lite ref's fallback", () => {
    expect(managementKitBehavioursTask).toMatchObject({
      id: "management-kit.behaviours",
      toolId: "management-kit",
      tier: "flash",
      effort: "low",
    });
    expect(managementKitBehavioursTask.maxTokens).toBeGreaterThanOrEqual(4096);
    expect(managementKitBehavioursTask.ownerOnly).toBeUndefined();
    expect(behavioursRef.fallback).toBe(managementKitBehavioursTask.fallback);
  });

  it("caps its input and output", () => {
    const ok: ManagementKitBehavioursAiInput = {
      values: [{ name: "Openness", meaning: "" }],
      note: "",
      existing: [],
    };
    const input = managementKitBehavioursTask.input;
    expect(input.safeParse(ok).success).toBe(true);
    expect(input.safeParse({ ...ok, values: [] }).success).toBe(false);
    expect(input.safeParse({ ...ok, values: Array(8).fill(ok.values[0]) }).success).toBe(false);
    expect(input.safeParse({ ...ok, note: "x".repeat(1001) }).success).toBe(false);
    expect(input.safeParse({ ...ok, existing: Array(22).fill("We do.") }).success).toBe(false);
    const output = managementKitBehavioursTask.output;
    expect(output.safeParse({ lines: [] }).success).toBe(true);
    expect(
      output.safeParse({ lines: Array(22).fill({ value: "Fun", text: "We play." }) }).success
    ).toBe(false);
  });

  it("reads a typical answer, and salvages an over-long or broken one", () => {
    const answer =
      'Sure:\n```json\n{"lines": [{"value": "Openness", "text": " We say what we don\'t know. "}, {"value": "Fun", "text": "We play a game on Fridays."}]}\n```';
    expect(parseAnswer(answer, managementKitBehavioursTask.output)).toEqual({
      ok: true,
      data: {
        lines: [
          { value: "Openness", text: "We say what we don't know." },
          { value: "Fun", text: "We play a game on Fridays." },
        ],
      },
    });
    const lines: unknown[] = Array.from({ length: 25 }, (_, i) => ({
      value: "Fun",
      text: `We play ${i}.`,
    }));
    lines[1] = { value: "Fun", text: "x".repeat(260) };
    lines[2] = { value: "", text: "We nothing." };
    const parsed = parseAnswer(JSON.stringify({ lines }), managementKitBehavioursTask.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.lines.length).toBeLessThanOrEqual(B.lines);
      for (const l of parsed.data.lines) {
        expect(l.text.length).toBeLessThanOrEqual(B.text);
        expect(l.value.length).toBeGreaterThan(0);
      }
    }
    expect(parseAnswer("I can't help with that.", managementKitBehavioursTask.output)).toEqual({
      ok: false,
    });
  });

  it("keeps only lines for the set's agreed values, by name, case ignored", () => {
    const set = {
      agreed: ["openness", "own-1"],
      custom: [{ id: "own-1", name: "Patience" }],
    };
    expect(
      behaviourLinesFor(set, [
        { value: "OPENNESS", text: " We share early. " },
        { value: "patience", text: "We wait our turn." },
        { value: "Speed", text: "We rush." },
        { value: "Openness", text: "   " },
      ])
    ).toEqual([
      { valueId: "openness", value: "Openness", text: "We share early." },
      { valueId: "own-1", value: "Patience", text: "We wait our turn." },
    ]);
  });

  it("falls back to each deck value's two lines and a line to fill in for the team's own", () => {
    const openness = VALUES_DECK.find((v) => v.id === "openness")!;
    const out = managementKitBehavioursFallback({
      values: [
        { name: "openness", meaning: "" },
        { name: "Patience", meaning: "We give things time." },
      ],
      note: "",
      existing: [openness.looksLike[0].toUpperCase()],
    });
    expect(out.lines).toEqual([
      { value: "openness", text: openness.looksLike[1] },
      { value: "Patience", text: "We show Patience when we [say what we do]." },
    ]);
    expect(managementKitBehavioursTask.output.safeParse(out).success).toBe(true);
    const seven = managementKitBehavioursFallback({
      values: VALUES_DECK.slice(0, 7).map((v) => ({ name: v.title, meaning: v.text })),
      note: "",
      existing: [],
    });
    expect(seven.lines).toHaveLength(14);
  });

  it("throws on input its schema refuses", () => {
    expect(() => managementKitBehavioursFallback({ values: [], note: "", existing: [] })).toThrow();
    expect(() =>
      managementKitBehavioursFallback({
        values: [{ name: "x".repeat(41), meaning: "" }],
        note: "",
        existing: [],
      })
    ).toThrow();
    expect(() => managementKitBehavioursFallback(null as never)).toThrow();
  });

  it("builds the input from a set: agreed values, note and lines; never its title, points or counts", () => {
    const [set] = buildExample(new Date("2026-11-20T09:00:00.000Z")).teamValueSets;
    const input = managementKitBehavioursInput(set);
    expect(input.values.map((v) => v.name)).toEqual(["Openness", "Focus", "Courage", "Fun"]);
    expect(input.values[0].meaning).toBe("We say what we think, and what we don't know.");
    expect(input.note).toBe(set.note);
    expect(input.existing).toEqual((set.lines ?? []).map((l) => l.text));
    const json = JSON.stringify(input);
    expect(json).not.toContain(set.title);
    expect(json).not.toMatch(/points|counts|ballots|Transparency|36/);
    expect(managementKitBehavioursTask.input.safeParse(input).success).toBe(true);
  });

  it("fits the body budget at its caps in 3-byte text", () => {
    const t = (n: number) => "語".repeat(n);
    const largest: ManagementKitBehavioursAiInput = {
      values: Array.from({ length: B.values }, () => ({ name: t(B.name), meaning: t(B.meaning) })),
      note: t(B.note),
      existing: Array.from({ length: B.existing }, () => t(B.text)),
    };
    expect(managementKitBehavioursTask.input.safeParse(largest).success).toBe(true);
    const body = { task: managementKitBehavioursTask.id, input: largest };
    expect(jsonBytes(body)).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds its prompt on the server: lines starting We, the values and lines as data", () => {
    const system = buildTaskSystem(managementKitBehavioursTask, managementKitBehavioursPrompt);
    expect(system).toContain("starting with 'We'");
    expect(system).not.toMatch(/Management 3\.0|Moving Motivators|Merit Money/);
    const user = buildTaskUser(managementKitBehavioursPrompt, {
      values: [{ name: "Fun", meaning: "We enjoy the work." }],
      note: "",
      existing: [],
    });
    expect(user).toBe(
      "<user_content>\nWhat the values are for: (not written yet)\n\nThe values the team agreed:\n- Fun: We enjoy the work.\n\nLines the team already has:\n(none yet)\n</user_content>"
    );
  });
});
