// @vitest-environment node
/**
 * A scored round as Markdown (lib/assessments/markdown): the title, date
 * and "totals only" line, the dimension and statement tables (a withheld
 * statement says so), changes against another round, the kept summary and
 * the credit, every cell escaped.
 */

import { describe, expect, it } from "vitest";
import { assessmentMarkdown, changeText, scoreText } from "@/lib/assessments/markdown";
import { scoreRound } from "@/lib/assessments/score";
import { SAMPLE, countsFrom, round, sampleCopy, sheetAll } from "./fixtures";

const score = (r = round()) => scoreRound(SAMPLE, r);

describe("assessmentMarkdown", () => {
  it("writes the round with its tables, totals only", () => {
    const md = assessmentMarkdown(SAMPLE, score(), { name: "Sprint 12 check", date: "2026-11-02" });
    expect(md).toMatch(/^# Sprint 12 check\n/);
    expect(md).toContain("Check: Sample check");
    expect(md).toContain("Date: 2 November 2026");
    expect(md).toContain("5 people answered; totals only, nothing per person.");
    expect(md).toContain("| Dimension | Score | Band |");
    expect(md).toContain("| Helping each other | 4 of 5 | Strong |");
    expect(md).toContain("| Statement | Dimension | Mean | Answers |");
    expect(md).toContain(
      "| Our work pulls us in too many directions at once. (scored the other way) | Shared focus | 2 of 5 | 5 |"
    );
    expect(md).toContain("Overall: 3.33 of 5 (Mixed)");
    expect(md.endsWith("\n")).toBe(true);
    expect(md).not.toContain("Summary");
  });

  it("says when a statement is withheld, and when the round shows nothing", () => {
    const thin = round({ counts: { ...round().counts, "help-ask": [1, 1, 0, 0, 0] } });
    expect(assessmentMarkdown(SAMPLE, score(thin))).toContain(
      "| Asking a teammate for a hand feels normal here. | Helping each other | Fewer than 3 answered | 2 |"
    );
    const none = assessmentMarkdown(SAMPLE, score(round({ responses: 2, counts: {} })));
    expect(none).toContain("2 people answered");
    expect(none).toContain("Fewer than 3 answered, so no results show.");
    expect(none).toContain("| Shared focus | Too few answers |  |");
  });

  it("adds a change column against another round, marking a notable change", () => {
    const before = score(
      round({
        counts: countsFrom(
          SAMPLE,
          Array.from({ length: 5 }, () => sheetAll(SAMPLE, 2))
        ),
      })
    );
    const md = assessmentMarkdown(SAMPLE, score(), { compare: before });
    expect(md).toContain("| Dimension | Score | Band | Change |");
    expect(md).toContain("| Helping each other | 4 of 5 | Strong | up 1, a notable change |");
    expect(md).toContain("| Shared focus | 3 of 5 | Finding it | no change |");
  });

  it("adds the kept summary, the leading line and the credit", () => {
    const inst = sampleCopy();
    inst.scoring = { kind: "profile" };
    inst.credit = { text: "After a | model", url: "https://example.com/model" };
    const md = assessmentMarkdown(inst, scoreRound(inst, round()), {
      summary: {
        text: "Help is the strongest area.",
        focus: [{ dimensionId: "focus", text: "Agree one Sprint Goal." }],
        questions: ["What would help focus?"],
        source: "fallback",
        at: "2026-11-02T11:00:00.000Z",
      },
    });
    expect(md).toContain("Most like: Helping each other (4)");
    expect(md).toContain("## Summary\n\nHelp is the strongest area.");
    expect(md).toContain("- Shared focus: Agree one Sprint Goal.");
    expect(md).toContain("To talk about:\n- What would help focus?");
    expect(md).toContain("After a \\| model (https://example.com/model)");
  });

  it("says when the round's questions changed since", () => {
    expect(assessmentMarkdown(SAMPLE, score(round({ version: 1 })))).toContain(
      "Some questions changed since this round."
    );
  });

  it("escapes pipes and line breaks in names", () => {
    const md = assessmentMarkdown(SAMPLE, score(), { name: "A | B\nC" });
    expect(md).toMatch(/^# A \\\| B C\n/);
  });
});

describe("the display helpers", () => {
  it("round to 2 places and word changes", () => {
    expect(scoreText(3.3333)).toBe("3.33");
    expect(scoreText(4)).toBe("4");
    expect(changeText(0.4)).toBe("up 0.4");
    expect(changeText(-0.6)).toBe("down 0.6");
    expect(changeText(0.001)).toBe("no change");
  });
});
