import { describe, expect, it } from "vitest";
import { buildExample } from "@/app/(tools)/sprint-compare/example";
import { sprintRadarText } from "@/app/(tools)/sprint-compare/chart-text";
import { toMarkdown } from "@/app/(tools)/sprint-compare/markdown";
import { defaultPins } from "@/app/(tools)/sprint-compare/pins";
import { buildRows, coverage, radarData, scoresBySprint } from "@/app/(tools)/sprint-compare/view";
import { isFinishedSprint } from "@/lib/sprints/compare";
import { sprintsNewestFirst } from "@/lib/sprints/series";

/**
 * T019: an average over fewer dimensions isn't the same measure. In the
 * example, Sprint 2 (no Quality score, 5 of 6) "leads" Sprint 4 only
 * because its missing dimension doesn't count; every average says how
 * many dimensions it covers, and the headline says they differ.
 */
function exampleRows() {
  const ex = buildExample("2026-12-15");
  const sprints = sprintsNewestFirst(ex.sprints);
  const scores = scoresBySprint(sprints, {
    stories: [],
    series: ex.series,
    goals: ex.goals,
    moodEntries: ex.moodEntries,
    healthChecks: ex.healthChecks,
  });
  return buildRows(defaultPins(sprints, ex.series, isFinishedSprint), sprints, scores);
}

describe("Sprint Comparison averages say what they cover", () => {
  it("puts n/6 beside each average and says in the headline that they differ", () => {
    const rows = exampleRows().filter((r) => r.average !== null);
    const s2 = rows.find((r) => r.name === "Sprint 2")!;
    const s3 = rows.find((r) => r.name === "Sprint 3")!;
    expect([s2.average, coverage(s2.scores)]).toEqual([9.6, "5/6"]);
    expect([s3.average, coverage(s3.scores)]).toEqual([5.9, "6/6"]);

    const headline = sprintRadarText(
      radarData(rows),
      rows.map((r) => ({ id: r.id, name: r.name }))
    ).summary;
    expect(headline).toContain(
      "Sprint 2 has the highest average score (9.6 out of 10 over 5/6 dimensions) and Sprint 3 the lowest (5.9 over 6/6)."
    );
    expect(headline).toContain(
      "The averages cover different dimensions, so they don't compare like for like."
    );
  });

  it("writes each average with its coverage in the Markdown", () => {
    const rows = exampleRows();
    const md = toMarkdown(rows, new Date(2026, 11, 15));
    const avg = md.split("\n").find((l) => l.startsWith("| **Average** |"))!;
    expect(avg).toContain("**9.6** (5/6)");
    expect(avg).toContain("**5.9** (6/6)");
    expect(md).toContain(
      "Each average covers only its sprint's scored dimensions (5/6 = five of six)."
    );
  });
});
