// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AdkarInitiative, AdkarLeanChange } from "@/lib/stores/workspace-types";
import { ADKAR_ADD_MAX } from "@/lib/stores/workspace-types";
import {
  LEAN_STAGE_LABEL,
  isOverdue,
  leanAddProblem,
  leanAddText,
  leanOf,
  overdueExperiments,
  withExperiment,
  withLeanItem,
  withLeanItemBack,
  withOptionScores,
  withoutLeanItem,
} from "@/lib/adkar/lean-change";
import { LEAN_TEMPLATES } from "@/lib/adkar/lean-templates";
import { readLeanChange } from "@/lib/adkar/read";
import { normalizeInitiative } from "@/lib/adkar/model";

/**
 * ADKAR's Lean Change lens (P3.10): insights, options with value and cost,
 * experiments moving Getting ready → Trying it → Looking back → Done; the
 * same refusals for the page and Amr; the reader within the caps.
 */

const TODAY = "2026-11-30";

const initiative = (lean?: AdkarLeanChange): AdkarInitiative => ({
  id: "i1",
  name: "Trunk-based development",
  startDate: "2026-09-01",
  currentStage: "desire",
  stageHistory: [
    { stage: "awareness", enteredAt: "2026-09-01" },
    { stage: "desire", enteredAt: "2026-09-21" },
  ],
  ...(lean ? { leanChange: lean } : {}),
});

describe("adding and removing", () => {
  it("adds an insight dated today, an option with its scores and an experiment at Getting ready", () => {
    let i = withLeanItem(initiative(), "insight", { text: " Support  worries " }, "a", TODAY);
    i = withLeanItem(i, "option", { text: "One service first", value: 4, cost: 9 }, "b", TODAY);
    i = withLeanItem(
      i,
      "experiment",
      { text: "Flags on billing", expect: "Fast rollbacks", optionId: "b" },
      "c",
      TODAY
    );
    expect(leanOf(i)).toEqual({
      insights: [{ id: "a", text: "Support worries", on: TODAY }],
      options: [{ id: "b", text: "One service first", value: 4 }],
      experiments: [
        {
          id: "c",
          text: "Flags on billing",
          optionId: "b",
          expect: "Fast rollbacks",
          stage: "prepare",
        },
      ],
    });
    expect(LEAN_STAGE_LABEL.prepare).toBe("Getting ready");
  });

  it("refuses a blank, too long, repeated (case ignored) or full list's item, in words", () => {
    const lean = leanOf(withLeanItem(initiative(), "option", { text: "One service" }, "b", TODAY));
    expect(leanAddProblem(lean, "option", "   ")).toBe("empty");
    expect(leanAddProblem(lean, "option", "x".repeat(201))).toBe("too_long");
    expect(leanAddProblem(lean, "insight", "x".repeat(300))).toBeNull();
    expect(leanAddProblem(lean, "option", "ONE  service")).toBe("duplicate");
    // An insight can say what an option says: lists are checked one at a time.
    expect(leanAddProblem(lean, "insight", "One service")).toBeNull();
    const full: AdkarLeanChange = {
      insights: [],
      options: [],
      experiments: Array.from({ length: ADKAR_ADD_MAX.experiments }, (_, k) => ({
        id: `e${k}`,
        text: `Try ${k}`,
        stage: "prepare" as const,
      })),
    };
    expect(leanAddProblem(full, "experiment", "Another")).toBe("full");
    expect(leanAddText("full", "experiment")).toBe(
      "This change already has 12 experiments. Remove one to add another."
    );
    expect(leanAddText("duplicate", "option")).toBe("That option is already on the list.");
  });

  it("removes an option, unlinking its experiments, and puts both back on Undo", () => {
    let i = withLeanItem(initiative(), "option", { text: "A" }, "o1", TODAY);
    i = withLeanItem(i, "option", { text: "B" }, "o2", TODAY);
    i = withLeanItem(i, "experiment", { text: "Try A", optionId: "o1" }, "e1", TODAY);
    const gone = withoutLeanItem(i, "option", "o1");
    expect(leanOf(gone).options.map((o) => o.id)).toEqual(["o2"]);
    expect(leanOf(gone).experiments[0]).not.toHaveProperty("optionId");
    const back = withLeanItemBack(gone, "option", leanOf(i).options[0], 0, ["e1"]);
    expect(leanOf(back).options.map((o) => o.id)).toEqual(["o1", "o2"]);
    expect(leanOf(back).experiments[0].optionId).toBe("o1");
    // Twice is once.
    expect(leanOf(withLeanItemBack(back, "option", leanOf(i).options[0], 0)).options).toHaveLength(
      2
    );
  });

  it("scores an option and clears a score", () => {
    let i = withLeanItem(initiative(), "option", { text: "A" }, "o1", TODAY);
    i = withOptionScores(i, "o1", { value: 5, cost: 2 });
    expect(leanOf(i).options[0]).toMatchObject({ value: 5, cost: 2 });
    i = withOptionScores(i, "o1", { cost: null });
    expect(leanOf(i).options[0]).not.toHaveProperty("cost");
  });
});

describe("experiments", () => {
  const base = withLeanItem(initiative(), "experiment", { text: "Flags" }, "e1", TODAY);

  it("dates its first move past Getting ready, notes what was learned and the decision", () => {
    let i = withExperiment(base, "e1", { stage: "introduce" }, "2026-11-10");
    expect(leanOf(i).experiments[0]).toMatchObject({ stage: "introduce", startedOn: "2026-11-10" });
    i = withExperiment(i, "e1", { stage: "review", learned: " Faster ", decision: "keep" }, TODAY);
    expect(leanOf(i).experiments[0]).toMatchObject({
      stage: "review",
      startedOn: "2026-11-10",
      learned: "Faster",
      decision: "keep",
    });
    i = withExperiment(i, "e1", { decision: null, learned: "" }, TODAY);
    expect(leanOf(i).experiments[0]).not.toHaveProperty("decision");
    expect(leanOf(i).experiments[0]).not.toHaveProperty("learned");
  });

  it("is overdue past its look-back day until done", () => {
    const due = withExperiment(base, "e1", { reviewOn: "2026-11-20" }, TODAY);
    const e = leanOf(due).experiments[0];
    expect(isOverdue(e, TODAY)).toBe(true);
    expect(isOverdue(e, "2026-11-20")).toBe(false);
    expect(isOverdue({ ...e, stage: "done" }, TODAY)).toBe(false);
    expect(overdueExperiments(leanOf(due), TODAY).map((x) => x.id)).toEqual(["e1"]);
    // A day that isn't real leaves the stored one.
    expect(
      leanOf(withExperiment(due, "e1", { reviewOn: "2026-02-31" }, TODAY)).experiments[0].reviewOn
    ).toBe("2026-11-20");
  });
});

describe("the reader", () => {
  it("keeps valid rows within the caps, drops bad ones and dangling option links", () => {
    const read = readLeanChange({
      insights: [
        { id: "a", text: "Kept" },
        { id: "a", text: "Same id" },
        { id: "", text: "No id" },
        { id: "b", text: "   " },
        { id: "c", text: "Dated", on: "2026-11-01" },
      ],
      options: [
        { id: "o1", text: "Scored", value: 3, cost: 7 },
        { id: "o2", text: 5 },
      ],
      experiments: [
        { id: "e1", text: "Linked", optionId: "o1", stage: "introduce", decision: "keep" },
        { id: "e2", text: "Gone option", optionId: "o9", stage: "?", decision: "maybe" },
      ],
    });
    expect(read).toEqual({
      insights: [
        { id: "a", text: "Kept" },
        { id: "c", text: "Dated", on: "2026-11-01" },
      ],
      options: [{ id: "o1", text: "Scored", value: 3 }],
      experiments: [
        { id: "e1", text: "Linked", optionId: "o1", stage: "introduce", decision: "keep" },
        { id: "e2", text: "Gone option", stage: "prepare" },
      ],
    });
    const many = readLeanChange({
      insights: Array.from({ length: 30 }, (_, k) => ({ id: `i${k}`, text: "x".repeat(400) })),
    });
    expect(many?.insights).toHaveLength(ADKAR_ADD_MAX.insights);
    expect(many?.insights[0].text).toHaveLength(ADKAR_ADD_MAX.insight);
    expect(readLeanChange({ insights: [], options: [], experiments: [] })).toBeUndefined();
  });

  it("runs inside the initiative's reader", () => {
    const read = normalizeInitiative(
      { ...initiative(), leanChange: { insights: [{ id: "a", text: "Kept" }], options: "no" } },
      TODAY
    );
    expect(read?.leanChange).toEqual({
      insights: [{ id: "a", text: "Kept" }],
      options: [],
      experiments: [],
    });
  });
});

describe("the templates", () => {
  it("cover every barrier, Kotter step and curve stage, inside the output caps", () => {
    const all = [
      ...Object.values(LEAN_TEMPLATES.barrier).flat(),
      ...Object.values(LEAN_TEMPLATES.kotter),
      ...Object.values(LEAN_TEMPLATES.curve),
      ...LEAN_TEMPLATES.general,
    ];
    expect(Object.keys(LEAN_TEMPLATES.barrier)).toHaveLength(5);
    expect(Object.keys(LEAN_TEMPLATES.kotter)).toHaveLength(8);
    expect(Object.keys(LEAN_TEMPLATES.curve)).toHaveLength(7);
    for (const t of all) {
      expect(t.text.length).toBeLessThanOrEqual(200);
      expect((t.expect ?? "").length).toBeLessThanOrEqual(200);
      if (t.kind === "experiment") expect(t.expect).toBeTruthy();
    }
  });
});
