import { describe, expect, it } from "vitest";
import {
  ACT_SECTION,
  OWASP_2026,
  SECTIONS,
  addedSinceNote,
  checklistState,
  riskText,
  withItem,
  withSection,
} from "@/lib/ai-safety/checklist";
import type { AiSafetyChecklist } from "@/lib/stores/workspace-types";

/**
 * AI-20: six of OWASP's ten risks for 2026 had no item, so an assistant that
 * pays refunds without approval could score 20 of 20, and the injection item
 * passed when "the system prompt is robust".
 */

/** The ids a list saved before December 2026 has its ticks under. */
const FIRST_20 = [
  ...["pii-scrub", "data-retention", "logging-policy", "consent"],
  ...["prompt-injection", "jailbreak", "rate-limit", "secrets"],
  ...["content-policy", "harmful-content", "bias-tested", "kid-safety"],
  ...["fallback", "monitor", "incident-runbook", "rollback"],
  ...["nist-govern", "nist-map", "nist-measure", "nist-manage"],
];
const saved = (ids: string[], over: Partial<AiSafetyChecklist> = {}): AiSafetyChecklist => ({
  id: "aiSafetyChecklist:current",
  checks: Object.fromEntries(ids.map((id) => [id, true])),
  ...over,
});
const items = SECTIONS.flatMap((s) => s.items);
const NEW_FIVE = [
  ...["output-checked", "checked-sources"],
  ...["act-approval", "retrieval-access"],
  "answers-sourced",
];

describe("the items", () => {
  it("are the first 20 under their old ids, but for the one that asks for more, and five new", () => {
    const ids = items.map((i) => i.id);
    expect(new Set(ids).size).toBe(25);
    expect(ids.filter((id) => !FIRST_20.includes(id)).sort()).toEqual(
      ["injection-harm", ...NEW_FIVE].sort()
    );
    expect(FIRST_20.filter((id) => !ids.includes(id))).toEqual(["prompt-injection"]);
  });

  it("only the two an AI without actions or documents can't get wrong can be closed", () => {
    const closable = SECTIONS.filter((s) => s.notApplicable);
    expect(closable.map((s) => [s.id, s.notApplicable, s.items.map((i) => i.id)])).toEqual([
      [
        ACT_SECTION,
        "Doesn't apply: this AI can't act or look anything up",
        ["act-approval", "retrieval-access"],
      ],
    ]);
    // A chatbot still has output, a model from somewhere and answers people act on.
    const left = SECTIONS.filter((s) => !s.notApplicable).flatMap((s) => s.items);
    const covered = new Set(left.flatMap((i) => i.risks ?? []));
    const gone = Object.keys(OWASP_2026).filter((r) => !covered.has(r as "LLM01"));
    expect(gone).toEqual(["LLM03", "LLM09"]);
  });

  it("answer each of OWASP's ten risks for 2026 at least once", () => {
    const covered = new Set(items.flatMap((i) => i.risks ?? []));
    expect(Array.from(covered).sort()).toEqual(Object.keys(OWASP_2026).sort());
    expect(Object.keys(OWASP_2026)).toHaveLength(10);
    expect(riskText("LLM03")).toBe("LLM03:2026 Excessive Agency");
  });

  it("no longer ask for a robust system prompt", () => {
    const text = items.map((i) => i.text).join("\n");
    expect(text).not.toMatch(/system prompt/i);
    expect(items.find((i) => i.id === "injection-harm")!.text).toBe(
      "Injected instructions, also through retrieved content, can't cause real harm (tested)"
    );
  });
});

describe("checklistState", () => {
  it("a list finished on the first 20 items keeps 19: the injection tick said less", () => {
    const state = checklistState(saved(FIRST_20));
    expect([state.checkedCount, state.totalItems, state.completeness]).toEqual([19, 25, 0.76]);
    const open = state.sections.flatMap((s) => s.items.filter((i) => !i.checked));
    expect(open.map((i) => i.text)).toEqual([
      "Injected instructions, also through retrieved content, can't cause real harm (tested)",
      "Output is checked before it reaches a browser, a database or a command",
      "Models, data and plugins come from sources we checked",
      "Paying, sending and deleting need a person's approval, checked by the system that does it",
      "Retrieval returns only what this user may see",
      "Answers people act on show their source",
    ]);
  });

  it("leaves a section that doesn't apply out of the count, and keeps its ticks", () => {
    const list = withSection(saved([...FIRST_20, "act-approval"]), ACT_SECTION, false);
    const closed = checklistState(list);
    expect([closed.checkedCount, closed.totalItems, closed.completeness]).toEqual([19, 23, 0.83]);
    const opened = checklistState(withSection(list, ACT_SECTION, true));
    expect([opened.checkedCount, opened.totalItems]).toEqual([20, 25]);
  });

  it("only closes the section that has a box for it", () => {
    const state = checklistState(saved([], { notApplicable: ["privacy", ACT_SECTION] }));
    expect(state.sections.filter((s) => !s.applies).map((s) => s.id)).toEqual([ACT_SECTION]);
  });

  it("doesn't count a key that names no item, and is all open for nothing saved", () => {
    expect(checklistState(saved(["pii-scrub", "made-up"])).checkedCount).toBe(1);
    for (const nothing of [null, undefined]) {
      expect(checklistState(nothing)).toMatchObject({ checkedCount: 0, totalItems: 25 });
    }
  });
});

describe("addedSinceNote", () => {
  const GREW = "You ticked all 20 items this list used to have, and 5 were added since.";
  const REOPENED =
    "The item on injected instructions now asks for more than “Prompt-injection tests passed (system prompt is robust)”, which you ticked, so it is open again.";

  it("tells a list finished earlier what is new, until everything new is done", () => {
    let list = saved(FIRST_20);
    expect(addedSinceNote(list)).toBe(`${GREW} ${REOPENED}`);
    // One click used to make it go away.
    list = withItem(list, "act-approval", true);
    expect(addedSinceNote(list)).toBe(`${GREW} ${REOPENED}`);
    expect(addedSinceNote(withSection(list, ACT_SECTION, false))).toBe(`${GREW} ${REOPENED}`);
    list = withItem(list, "injection-harm", true);
    expect(addedSinceNote(list)).toBe(GREW);
    list = NEW_FIVE.reduce((l, id) => withItem(l, id, true), list);
    expect(checklistState(list).completeness).toBe(1);
    expect(addedSinceNote(list)).toBeNull();
  });

  it("says that the injection tick no longer counts, also on a list that wasn't finished", () => {
    const list = saved(FIRST_20.filter((id) => id !== "rollback"));
    expect(checklistState(list)).toMatchObject({ checkedCount: 18, totalItems: 25 });
    expect(addedSinceNote(list)).toBe(REOPENED);
    // Answered either way, it has been read.
    for (const answer of [true, false]) {
      expect(addedSinceNote(withItem(list, "injection-harm", answer))).toBeNull();
    }
  });

  it("says nothing to anyone else", () => {
    expect(addedSinceNote(null)).toBeNull();
    expect(addedSinceNote(saved([]))).toBeNull();
    expect(addedSinceNote(saved(FIRST_20.filter((id) => id !== "prompt-injection")))).toBeNull();
    // A list started now, ticked from the top down.
    let fresh = saved([]);
    for (const { id } of items) {
      fresh = withItem(fresh, id, true);
      expect(addedSinceNote(fresh)).toBeNull();
    }
  });
});

describe("withItem and withSection", () => {
  it("change one thing and keep the rest of the document", () => {
    const list = saved(["consent"], { notApplicable: [ACT_SECTION] });
    const next = withItem(list, "secrets", true);
    expect(next.checks).toEqual({ consent: true, secrets: true });
    expect(next.notApplicable).toEqual([ACT_SECTION]);
    expect(withSection(next, ACT_SECTION, false).notApplicable).toEqual([ACT_SECTION]);
    expect(list.checks).toEqual({ consent: true });
  });
});
