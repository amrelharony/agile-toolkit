// @vitest-environment node
/**
 * The golden test for open-space.proceedings: a canned model answer gives
 * the summary, its themes and actions for real sessions; an unknown id or an
 * action a session already holds is dropped, an over-long line salvaged; a
 * malformed answer is refused (the page then offers the fallback); the
 * fallback is valid with and without notes; the input never holds a
 * convener or an owner; and the fitted largest input fits the request
 * budget in 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  PROCEEDINGS_MAX,
  fitProceedingsInput,
  openSpaceProceedingsTask,
  proceedingsAskFor,
  proceedingsFallback,
  readProceedings,
} from "@/lib/ai/tasks/open-space";
import {
  openSpaceProceedingsTask as proceedingsRef,
  proceedingsText,
} from "@/lib/ai/tasks/open-space.lite";
import { openSpaceProceedingsPrompt } from "@/lib/ai/tasks/open-space.server";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const task = openSpaceProceedingsTask;
const AT = "2026-11-20T09:00:00.000Z";

const session = (
  id: string,
  text: string,
  over: Partial<OpenSpaceSession> = {}
): OpenSpaceSession => ({ id, text, col: "big", row: "s1", order: 0, ...over });

const event = (sessions: OpenSpaceSession[]): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  spaces: [
    { id: "big", name: "Big room" },
    { id: "small", name: "Small room" },
  ],
  slots: [
    { id: "s1", label: "10:00" },
    { id: "s2", label: "11:00" },
  ],
  sessions,
  status: "open",
  createdAt: AT,
  updatedAt: AT,
});

const real = () =>
  event([
    session("x", "Flaky tests", {
      owner: "Ana",
      interest: 4,
      notes: ["They block two merges a week."],
      actions: [{ id: "a1", text: "Quarantine the flakiest ten", owner: "Bo" }],
    }),
    session("y", "Release notes", {
      col: "small",
      owner: "Cy",
      interest: 9,
      notes: ["Nobody reads them."],
    }),
    session("z", "Not placed", { col: null, row: null, interest: 20 }),
  ]);

describe("open-space.proceedings", () => {
  it("is a reasoning task for the owner and visitors alike, with its ref", () => {
    expect(task).toMatchObject({
      id: "open-space.proceedings",
      toolId: "open-space",
      tier: "full",
      effort: "low",
      maxTokens: 6144,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(proceedingsRef.id).toBe(task.id);
    expect(proceedingsRef.fallback).toBe(task.fallback);
  });

  it("builds its input from the sessions that ran, most wanted first, with no names", () => {
    const ask = proceedingsAskFor(real())!;
    expect(ask.input).toEqual({
      theme: "What slows our releases down?",
      sessions: [
        { id: "s1", title: "Release notes", notes: ["Nobody reads them."], actions: [] },
        {
          id: "s2",
          title: "Flaky tests",
          notes: ["They block two merges a week."],
          actions: ["Quarantine the flakiest ten"],
        },
      ],
    });
    expect(ask.ids).toEqual({ s1: "y", s2: "x" });
    expect(ask).toMatchObject({ read: 2, of: 2, trimmed: false });
    expect(JSON.stringify(ask.input)).not.toMatch(/Ana|Bo\b|Cy\b/);
    expect(task.input.safeParse(ask.input).success).toBe(true);
    // Nothing to summarise without notes, or without a theme.
    expect(proceedingsAskFor(event([session("x", "Docs")]))).toBeNull();
    expect(proceedingsAskFor({ ...real(), theme: "" })).toBeNull();
  });

  it("reads a typical answer against the event", () => {
    const answer = `\`\`\`json
{"summary": "Two sessions looked at what slows releases: flaky tests and unread notes.",
 "themes": [{"name": "Trust in the pipeline", "sessionIds": ["s1", "s2"]}],
 "actions": [
   {"sessionId": "s2", "text": "Track flaky tests on the team board"},
   {"sessionId": "s2", "text": "quarantine the flakiest TEN"},
   {"sessionId": "s9", "text": "An unknown session"},
   {"sessionId": "s1", "text": "Ask readers what they want from the notes"}
 ]}
\`\`\``;
    const parsed = parseAnswer(answer, task.output);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const ask = proceedingsAskFor(real())!;
    const items = readProceedings(parsed.data, ask, real());
    expect(items.map((i) => i.kind)).toEqual(["summary", "action", "action"]);
    expect(items[0]).toMatchObject({ themes: ["Trust in the pipeline"] });
    expect(items[1]).toMatchObject({
      sessionId: "x",
      session: "Flaky tests",
      text: "Track flaky tests on the team board",
    });
    expect(items[2]).toMatchObject({ sessionId: "y" });
    expect(proceedingsText(items[0] as { text: string; themes: string[] })).toBe(
      "Two sessions looked at what slows releases: flaky tests and unread notes.\n\nThemes: Trust in the pipeline."
    );
  });

  it("salvages an over-long line and refuses a malformed answer", () => {
    const parsed = parseAnswer(
      JSON.stringify({
        summary: "x".repeat(900),
        actions: [{ sessionId: "s1", text: "y".repeat(400) }],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.summary).toHaveLength(PROCEEDINGS_MAX.summary);
    expect(parsed.data.actions![0].text).toHaveLength(PROCEEDINGS_MAX.action);
    expect(parseAnswer("I can't help with that.", task.output).ok).toBe(false);
    expect(parseAnswer('{"themes": []}', task.output).ok).toBe(false);
  });

  it("falls back to a summary only, valid with and without notes", () => {
    const withNotes = proceedingsAskFor(real())!.input;
    const out = proceedingsFallback(withNotes);
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out).toEqual({
      summary: "2 sessions ran. The most wanted were “Release notes” and “Flaky tests”.",
      themes: [],
      actions: [],
    });
    const bare = task.input.parse({
      theme: "Why?",
      sessions: [{ id: "s1", title: "Docs", notes: [], actions: [] }],
    });
    expect(proceedingsFallback(bare).summary).toBe("1 session ran. The most wanted was “Docs”.");
    expect(task.output.safeParse(proceedingsFallback(bare)).success).toBe(true);
    // Input the schema refuses: the fallback throws rather than answer badly.
    expect(() => proceedingsFallback({ theme: "", sessions: [] })).toThrow();
    expect(() => proceedingsFallback({ theme: "Why?", sessions: [] })).toThrow();
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const three = (n: number) => "界".repeat(n);
    const largest = {
      theme: three(PROCEEDINGS_MAX.theme),
      sessions: Array.from({ length: PROCEEDINGS_MAX.sessions }, (_, i) => ({
        id: `s${i + 1}`,
        title: three(PROCEEDINGS_MAX.title),
        notes: Array.from({ length: PROCEEDINGS_MAX.notes }, () => three(PROCEEDINGS_MAX.note)),
        actions: Array.from({ length: PROCEEDINGS_MAX.actions }, () =>
          three(PROCEEDINGS_MAX.action)
        ),
      })),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    const size = (input: unknown) => jsonBytes({ task: task.id, input });
    expect(size(largest)).toBeGreaterThan(TOOL_AI_BODY_BUDGET);
    const fitted = fitProceedingsInput(largest);
    expect(size(fitted)).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
    expect(task.input.safeParse(fitted).success).toBe(true);
    // Every session with notes keeps its title; notes and actions were trimmed from the end.
    expect(fitted.sessions).toHaveLength(PROCEEDINGS_MAX.sessions);
    expect(fitted.sessions[0].notes.length).toBeGreaterThan(0);
    // Sessions without notes go first.
    const mixed = {
      ...largest,
      sessions: largest.sessions.map((s, i) => (i % 2 ? { ...s, notes: [] } : s)),
    };
    expect(fitProceedingsInput(mixed).sessions.every((s) => s.notes.length > 0)).toBe(true);
    // An input that fits stays as it is.
    const small = proceedingsAskFor(real())!.input;
    expect(fitProceedingsInput(small)).toBe(small);
  });

  it("says in the page's words how much it read", () => {
    const many = event(
      Array.from({ length: 48 }, (_, i) =>
        session(`x${i}`, `Session ${i} ${"界".repeat(150)}`, {
          col: null,
          row: null,
          notes: Array.from({ length: 6 }, () => "界".repeat(280)),
        })
      )
    );
    const ask = proceedingsAskFor(many)!;
    expect(ask.trimmed).toBe(true);
    expect(jsonBytes({ task: task.id, input: ask.input })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("drops an action for a session the fitter left out of the input", () => {
    const heavy = Array.from({ length: 30 }, (_, i) =>
      session(`h${i}`, `Session ${i}`, {
        interest: 10,
        notes: Array.from({ length: 6 }, (_, n) => `${n} ${"界".repeat(270)}`),
      })
    );
    // Placed, an action and no notes, least wanted: the first to go.
    const light = session("quiet", "Quiet room", {
      interest: 0,
      actions: [{ id: "qa", text: "Book the room again" }],
    });
    const e = event([...heavy, light]);
    const ask = proceedingsAskFor(e)!;
    expect(ask.of).toBe(31);
    expect(ask.input.sessions.map((s) => s.id)).not.toContain("s31");
    expect(ask.ids).not.toHaveProperty("s31");
    expect(Object.keys(ask.ids)).toEqual(ask.input.sessions.map((s) => s.id));
    const parsed = parseAnswer(
      JSON.stringify({
        summary: "Thirty sessions ran.",
        actions: [
          { sessionId: "s31", text: "Ask the quiet room what it needs" },
          { sessionId: "s1", text: "Share the notes" },
        ],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const actions = readProceedings(parsed.data, ask, e).filter((i) => i.kind === "action");
    expect(actions).toEqual([
      expect.objectContaining({ sessionId: "h0", text: "Share the notes" }),
    ]);
  });

  it("has a prompt that keeps to the notes and names nobody", () => {
    const system = buildTaskSystem(task, openSpaceProceedingsPrompt);
    expect(system).toMatch(/Invent no names, dates, numbers or decisions/);
    const user = buildTaskUser(openSpaceProceedingsPrompt, task.input.parse(task.sample));
    expect(user).toContain("Theme: What would make our platform easier to build on?");
    expect(user).toContain("s1 | Self-service test environments");
    expect(user).toContain("  note: Teams wait two days for an environment today.");
    expect(user).toContain("  action: Draft the three templates");
  });
});
