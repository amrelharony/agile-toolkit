import { describe, expect, it } from "vitest";
import {
  WCAG_CRITERIA,
  countsForNoLevel,
  criterionHint,
  criterionText,
  findCriterion,
} from "@/lib/a11y/wcag";
import { a11ySummary, a11yVerdict, byUrgency, missedHint, openByDay } from "@/lib/a11y/issues";
import type { A11yIssue } from "@/lib/stores/workspace-types";

const TODAY = "2026-06-30";
const issue = (id: string, patch: Partial<A11yIssue> = {}): A11yIssue => ({
  id,
  component: "Header",
  wcagCriterion: "1.4.3",
  severity: "serious",
  status: "open",
  openedAt: "2026-06-20",
  ...patch,
});

describe("WCAG 2.2 criteria", () => {
  it("holds all 86: 31 at A, 24 at AA, 31 at AAA, each once and in order", () => {
    const count = (l: string) => WCAG_CRITERIA.filter((c) => c.level === l).length;
    expect([count("A"), count("AA"), count("AAA")]).toEqual([31, 24, 31]);
    const ids = WCAG_CRITERIA.map((c) => c.id);
    expect(new Set(ids).size).toBe(86);
    expect([...ids].sort((a, b) => a.localeCompare(b, "en", { numeric: true }))).toEqual(ids);
  });

  it.each([
    ["1.4.3", "1.4.3"],
    [" SC 1.4.10 Reflow ", "1.4.10"],
    ["WCAG 2.2: 2.5.8", "2.5.8"],
    ["wcag143", "1.4.3"],
    ["wcag1410", "1.4.10"],
  ])("reads %j as %s", (typed, id) => expect(findCriterion(typed)?.id).toBe(id));

  it.each(["4.1.1", "9.9.9", "1.4.30", "Section 508", "1.4", "1.4.3.2", ""])(
    "finds none in %j",
    (typed) => expect(findCriterion(typed)).toBeNull()
  );

  it("reads all 86 by their official name, however it is typed", () => {
    for (const c of WCAG_CRITERIA) {
      expect(findCriterion(c.name)?.id, c.name).toBe(c.id);
      expect(findCriterion(` SC ${c.name.toUpperCase()}, Level ${c.level} `)?.id).toBe(c.id);
    }
    expect(findCriterion("contrast minimum")?.id).toBe("1.4.3");
    expect(findCriterion("WCAG 2.2 Reflow")?.id).toBe("1.4.10");
    // Part of a name, or an axe rule's id, isn't one.
    for (const typed of ["Contrast", "label", "color-contrast", "image-alt", "Level AA"])
      expect(findCriterion(typed), typed).toBeNull();
  });

  it("tells a best practice and the removed 4.1.1 from a level nobody looked up", () => {
    expect(["best-practice", "Best practice", "4.1.1", "wcag411"].every(countsForNoLevel)).toBe(
      true
    );
    expect(["label", "Section 508", "1.4.3", "Reflow"].some(countsForNoLevel)).toBe(false);
    expect(criterionHint("best practice")).toBe("A best practice, so it counts toward no level.");
  });

  it("keeps what it can't read as typed, and says so", () => {
    expect(criterionText("  Section 508 ")).toBe("Section 508");
    expect(criterionHint("Section 508")).toContain("its level isn't known");
    expect(criterionHint("4.1.1")).toContain("removed in WCAG 2.2");
    expect(criterionHint("1.4.3")).toBe("Contrast (Minimum), Level AA");
    expect(criterionHint(" ")).toBe("");
  });
});

describe("where the log stands", () => {
  it("counts each missed criterion once, by level, whatever the severity", () => {
    const s = a11ySummary(
      [
        issue("a"),
        issue("b", { component: "Footer", severity: "minor" }),
        issue("c", { wcagCriterion: "2.1.1", status: "in_progress" }),
        issue("d", { wcagCriterion: "1.4.6" }),
        issue("e", { wcagCriterion: "House rule 4" }),
        issue("f", { wcagCriterion: "1.1.1", status: "resolved", resolvedAt: "2026-06-25" }),
      ],
      TODAY
    );
    expect(s).toMatchObject({
      open: 5,
      failing: { A: ["2.1.1"], AA: ["1.4.3"], AAA: ["1.4.6"] },
      noLevel: 1,
      recent: { found: 6, fixed: 1 },
    });
    expect(a11yVerdict(s)).toBe(
      "Not at WCAG 2.2 Level AA: 2 criteria have an open issue (1 at A, 1 at AA). AA needs every one of them met, whatever the severity. In the last 4 weeks 6 came in and 1 was fixed, so the pile is growing."
    );
  });

  it("never reads issues it can't place as no open issue at A or AA", () => {
    // What a scan's rule names say: 4.1.2, 1.4.3 and 1.1.1 underneath.
    const scan = ["label", "color-contrast", "image-alt"].map((wcagCriterion, i) =>
      issue(`s${i}`, { wcagCriterion, openedAt: "2025-01-01" })
    );
    const s = a11ySummary(scan, TODAY);
    expect(s.noLevel).toBe(3);
    expect(a11yVerdict(s)).toBe(
      "3 open issues name no WCAG 2.2 criterion, so their level isn't known. Add it with Edit, or type best practice if none applies."
    );
    expect(missedHint(s)).toBe("3 open with no criterion");
    expect(a11yVerdict(a11ySummary([scan[0]], TODAY))).toMatch(
      /^1 open issue names no WCAG 2\.2 criterion, so its level isn't known\./
    );

    // Fixed ones, best practices and 4.1.1 leave nothing open to question.
    const settled = [
      { ...scan[0], status: "resolved" as const, resolvedAt: "2025-01-05" },
      issue("bp", { wcagCriterion: "best-practice", openedAt: "2025-01-01" }),
      issue("parsing", { wcagCriterion: "4.1.1", openedAt: "2025-01-01" }),
    ];
    expect(a11yVerdict(a11ySummary(settled, TODAY))).toMatch(/^No open issue at Level A or AA\./);

    // Beside a missed criterion the sentence stays, and the tile counts them.
    const both = a11ySummary([...scan, issue("known")], TODAY);
    expect(a11yVerdict(both)).toMatch(/^Not at WCAG 2\.2 Level AA: 1 criterion has/);
    expect(missedHint(both)).toBe("1.4.3; 3 open with no criterion");
  });

  it("never calls an empty backlog a pass", () => {
    const s = a11ySummary([issue("a", { wcagCriterion: "1.4.6", openedAt: "2025-01-01" })], TODAY);
    expect(a11yVerdict(s)).toBe(
      "No open issue at Level A or AA. That covers what was checked, so it isn't a pass on its own."
    );
  });

  it("counts the open ones in the fix time: three quick fixes don't hide four old issues", () => {
    const fixed = ["a", "b", "c"].map((id) =>
      issue(id, { status: "resolved", openedAt: "2026-06-01", resolvedAt: "2026-06-03" })
    );
    const old = ["d", "e", "f", "g"].map((id) => issue(id, { openedAt: "2026-01-01" }));
    expect(a11ySummary([...fixed, ...old], TODAY).fixTime).toEqual({
      read: 7,
      fixed: 3,
      medianDays: null,
    });
  });

  it("orders by severity, then A before AA, then age, with resolved last", () => {
    const list = [
      issue("done", { severity: "critical", status: "resolved", resolvedAt: "2026-06-21" }),
      issue("aa-new", { openedAt: "2026-06-29" }),
      issue("aa-old"),
      issue("a", { wcagCriterion: "2.1.1" }),
      issue("critical", { severity: "critical", wcagCriterion: "1.4.6" }),
    ];
    expect(list.sort(byUrgency(TODAY)).map((i) => i.id)).toEqual([
      "critical",
      "a",
      "aa-old",
      "aa-new",
      "done",
    ]);
  });

  it("draws one row a day, and a reopened issue is still open", () => {
    const rows = openByDay(
      [issue("a", { openedAt: "2026-06-28", resolvedAt: "2026-06-29", status: "open" })],
      TODAY
    );
    expect(rows.map((r) => [r.date, r.serious, r.total])).toEqual([
      ["2026-06-28", 1, 1],
      ["2026-06-29", 1, 1],
      ["2026-06-30", 1, 1],
    ]);
  });
});
