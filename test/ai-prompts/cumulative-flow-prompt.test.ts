// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateCFDPrompts } from "@/lib/ai-prompts/cumulative-flow";
import { addDays } from "@/lib/impediments/model";

/**
 * The Cumulative Flow prompts ask which bands are widening now, so the days
 * they list reach the latest one. The page passes its days oldest first.
 */

const days = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    date: addDays("2026-09-01", i),
    counts: { doing: i, done: 0 },
  }));

const datesIn = (entries: ReturnType<typeof days>) => {
  const prompts = generateCFDPrompts({
    columns: [
      { id: "doing", name: "Doing" },
      { id: "done", name: "Done" },
    ],
    entries,
    wipLimit: null,
  });
  // Both prompts read the same table.
  expect(prompts).toHaveLength(2);
  const [a, b] = prompts.map((p) => p.prompt.match(/\d{4}-\d{2}-\d{2}/g) ?? []);
  expect(b).toEqual(a);
  return { dates: a as string[], prompt: prompts[0].prompt };
};

describe("generateCFDPrompts", () => {
  it("lists every day of the page's default 30", () => {
    const entries = days(30);
    const { dates, prompt } = datesIn(entries);
    expect(dates).toEqual(entries.map((d) => d.date));
    expect(prompt).not.toContain("(Showing");
  });

  it("thins a longer range evenly and keeps its first and latest day", () => {
    const entries = days(90);
    const { dates, prompt } = datesIn(entries);
    expect(dates).toHaveLength(30);
    expect(new Set(dates).size).toBe(30);
    expect(dates[0]).toBe(entries[0].date);
    expect(dates[29]).toBe(entries[89].date);
    const at = dates.map((d) => entries.findIndex((e) => e.date === d));
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    expect(Math.min(...gaps)).toBe(3);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(4);
    expect(prompt).toContain("(Showing 30 of 90 days, spread evenly from the first to the latest)");
  });
});
