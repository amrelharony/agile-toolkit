// @vitest-environment node
/**
 * The golden test for reteaming.checklist: checklist lines for a planned
 * team change. A canned model answer reads into lines, a bad one is
 * salvaged or refused, the input never holds anyone's label, role, owner
 * or the notes, the largest input fits the request budget in 3-byte text,
 * and the fallback (the pattern's lines, then the common ones) answers
 * validly without repeating what's there.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import {
  RETEAMING_CHECKLIST_MAX_ITEMS,
  reteamingChecklistFallback,
  reteamingChecklistInputFor,
  reteamingChecklistTask as task,
} from "@/lib/ai/tasks/reteaming";
import { reteamingChecklistTask as ref } from "@/lib/ai/tasks/reteaming.lite";
import { reteamingChecklistPrompt } from "@/lib/ai/tasks/reteaming.server";
import { COMMON_LINES, patternOf } from "@/lib/reteaming/patterns";
import { RETEAMING_MAX, type Reteaming } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

const AT = "2026-11-20T09:00:00.000Z";
const change: Reteaming = {
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  why: "Too many for one stand-up.",
  date: "2026-12-20",
  teams: ["Payments", "Cards"],
  people: [
    { id: "p1", label: "Ana Secret", from: "Payments", to: "Cards", role: "Lead dev" },
    { id: "p2", label: "Sam Hidden", from: "Payments", to: "Payments" },
  ],
  checklist: [
    {
      id: "c1",
      text: "Agree what each new team will own",
      when: "before",
      owner: "Owner Name",
      due: "2026-12-10",
    },
  ],
  notes: "Private notes about people",
  createdAt: AT,
  updatedAt: AT,
};

describe("reteaming.checklist", () => {
  it("is a small, quick task anyone may run, with its ref's own fallback", () => {
    expect(task).toMatchObject({
      id: "reteaming.checklist",
      toolId: "reteaming",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
  });

  it("builds its input from the change without anyone's label, role, owner or the notes", () => {
    const input = reteamingChecklistInputFor(change);
    expect(input).toEqual({
      title: "Payments splits",
      pattern: "grow-and-split",
      why: "Too many for one stand-up.",
      teams: [
        { name: "Payments", before: 2, after: 1 },
        { name: "Cards", before: 0, after: 1 },
      ],
      moves: 1,
      existing: [{ text: "Agree what each new team will own", when: "before" }],
    });
    const sent = JSON.stringify(input);
    for (const secret of ["Ana Secret", "Sam Hidden", "Lead dev", "Owner Name", "Private notes"]) {
      expect(sent).not.toContain(secret);
    }
    expect(task.input.safeParse(input).success).toBe(true);
  });

  it("reads a typical model answer", () => {
    const answer =
      'Sure:\n```json\n{"items":[{"text":"Book a first stand-up for each new team","when":"day"},{"text":"Ask each team what slowed them down after a month","when":"after"}]}\n```';
    expect(parseAnswer(answer, task.output)).toEqual({
      ok: true,
      data: {
        items: [
          { text: "Book a first stand-up for each new team", when: "day" },
          { text: "Ask each team what slowed them down after a month", when: "after" },
        ],
      },
    });
  });

  it("keeps the good lines of a partly bad answer", () => {
    const answer = JSON.stringify({
      items: [
        { text: "Tell everyone", when: "someday" },
        { text: "", when: "before" },
        { text: "Hand over the on-call rota", when: "before" },
      ],
    });
    const parsed = parseAnswer(answer, task.output);
    expect(parsed.ok).toBe(true);
    if (parsed.ok)
      expect(parsed.data.items).toEqual([{ text: "Hand over the on-call rota", when: "before" }]);
  });

  it("answers without AI with the pattern's lines then the common ones, none already there", () => {
    const out = reteamingChecklistFallback(reteamingChecklistInputFor(change));
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.items).toHaveLength(RETEAMING_CHECKLIST_MAX_ITEMS);
    const lines = patternOf("grow-and-split").lines.slice(1);
    expect(out.items.slice(0, lines.length)).toEqual(
      lines.map((l) => ({ text: l.text, when: l.when }))
    );
    expect(out.items[lines.length]).toEqual(COMMON_LINES[0]);
    expect(out.items.map((i) => i.text)).not.toContain("Agree what each new team will own");
    // The ref answers the same without loading the schemas.
    expect(ref.fallback(reteamingChecklistInputFor(change))).toEqual(out);
  });

  it("fits the request budget at its caps in 3-byte text", () => {
    const three = (n: number) => "界".repeat(n);
    const largest = {
      title: three(RETEAMING_MAX.title),
      pattern: "grow-and-split" as const,
      why: three(RETEAMING_MAX.why),
      teams: Array.from({ length: RETEAMING_MAX.teams }, () => ({
        name: three(RETEAMING_MAX.team),
        before: 99,
        after: 99,
      })),
      moves: RETEAMING_MAX.people,
      existing: Array.from({ length: RETEAMING_MAX.checklist }, () => ({
        text: three(RETEAMING_MAX.item),
        when: "before" as const,
      })),
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThanOrEqual(TOOL_AI_BODY_BUDGET);
  });

  it("builds the prompt on the server, the change inside the data block", () => {
    const system = buildTaskSystem(task, reteamingChecklistPrompt);
    expect(system).toContain("checklist");
    expect(system).toContain("Never invent names");
    const user = buildTaskUser(reteamingChecklistPrompt, task.input.parse(task.sample));
    expect(user.startsWith("<user_content>")).toBe(true);
    expect(user).toContain("Payments: 11 → 0");
    expect(user).toContain("(before) Agree what each new team will own");
  });
});
