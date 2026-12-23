import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { matrixResult, sharePercents } from "@/lib/weighted/model";
import { matrixToMarkdown } from "@/app/(tools)/weighted-decision/markdown";
import { buildExample } from "@/app/(tools)/weighted-decision/example";
import { CriteriaPanel } from "@/app/(tools)/weighted-decision/criteria-panel";
import { generateWeightedPrompts } from "@/lib/ai-prompts/weighted-decision";

/**
 * Audit V3 T113: each criterion's share was rounded on its own, so weights
 * 3/2/2/1 read 38%, 25%, 25% and 13%, 101% in all. The shares are now
 * whole percents that add up to 100 (largest remainder, a tie to the
 * earlier criterion) on the page, in the Markdown and in the AI prompt.
 */

const ex = buildExample("2026-12-15T00:00:00.000Z");
const r = matrixResult(ex.matrix.id, ex.criteria, ex.options);
const NAMES = ["Cost", "SDK coverage", "Self-hosting", "Support"];

describe("Weighted Decision: weight shares add up to 100% (T113)", () => {
  it("rounds 3/2/2/1 to 38, 25, 25 and 12", () => {
    expect(r.criteria.map((c) => c.share)).toEqual([0.375, 0.25, 0.25, 0.125]);
    const p = sharePercents(r.criteria);
    expect(r.criteria.map((c) => p.get(c.id))).toEqual([38, 25, 25, 12]);
  });

  it("adds to 100 for thirds, and leaves out a criterion not counted", () => {
    const thirds = ["a", "b", "c"].map((id) => ({
      id,
      name: id,
      weight: 1,
      active: true,
      share: 1 / 3,
    }));
    const off = { id: "z", name: "z", weight: 0, active: false, share: 0 };
    const p = sharePercents([...thirds, off]);
    expect([p.get("a"), p.get("b"), p.get("c")]).toEqual([34, 33, 33]);
    expect(p.has("z")).toBe(false);
    expect(sharePercents([off]).size).toBe(0);
  });

  it("the Markdown, the AI prompt and the page show the same percents", () => {
    const md = matrixToMarkdown(ex.matrix, r, ex.options);
    const shares = md
      .split("\n")
      .filter((l) => NAMES.some((n) => l.startsWith(`| ${n} |`)))
      .map((l) => l.split("|")[3].trim());
    expect(shares).toEqual(["38%", "25%", "25%", "12%"]);

    const prompt = generateWeightedPrompts({ result: r, options: ex.options, matrix: ex.matrix })
      .map((p) => p.prompt)
      .join("\n");
    expect(prompt).toMatch(/Cost[^\n]*38%/);
    expect(prompt).toMatch(/Support[^\n]*12%/);
    expect(prompt).not.toMatch(/Support[^\n]*13%/);

    render(
      <TooltipProvider>
        <CriteriaPanel
          criteria={ex.criteria}
          shares={r.criteria}
          weightSum={8}
          onAdd={() => {}}
          onPatch={() => {}}
          onDelete={() => {}}
        />
      </TooltipProvider>
    );
    expect(screen.getByText("38%")).toBeInTheDocument();
    expect(screen.getByText("12%")).toBeInTheDocument();
    expect(screen.queryByText("13%")).toBeNull();
  });
});
