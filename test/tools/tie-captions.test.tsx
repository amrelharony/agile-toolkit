import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PrioritizationItem, Workspace } from "@/lib/stores/workspace-types";

/**
 * Audit V3 R04, T100, T104 and T105: initiatives that tie for the top
 * score are named together, whichever order they were entered in, in the
 * chart summaries of RICE, WSJF and Cost of Delay (the figure's visible
 * text and its accessible description) and in Cost of Delay's verdict, so
 * in its Markdown export and AI prompt too. Before, a stable sort kept the
 * tied rows in stored order and the sentences took the first one: one
 * initiative "led" and its equal "followed", and Cost of Delay said "Do
 * first" of the one entered first.
 */

// Recharts' ResponsiveContainer needs it; jsdom doesn't ship one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { RICE_TOOL } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { WSJF_TOOL } from "@/app/(tools)/wsjf/wsjf-client";
import { COD_TOOL } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { codVerdict } from "@/app/(tools)/cost-of-delay/verdict";
import { toMarkdown as codMarkdown } from "@/app/(tools)/cost-of-delay/markdown";
import { rankMethodRows, type RankedRow } from "@/lib/prioritization/rank";
import type { MethodId } from "@/lib/prioritization/methods";
import type { MethodToolConfig } from "@/components/prioritization/method-tool";

afterEach(() => cleanup());

type Fields = Record<string, number | string>;
const TODAY = "2026-10-27";

const item = (framework: MethodId, title: string, fields: Fields): PrioritizationItem => ({
  id: `${framework}-${title}`,
  framework: framework as PrioritizationItem["framework"],
  title,
  fields,
  status: "scored",
  updatedAt: "2026-12-01T09:00:00.000Z",
});

/** The rows ranked as the page ranks them on TODAY, stored in the order given. */
const ranked = (framework: MethodId, rows: [string, Fields][]): RankedRow[] =>
  rankMethodRows(
    framework,
    rows.map(([title, fields]) => item(framework, title, fields)),
    [],
    { today: TODAY }
  );

/** The chart's summary, as the figure's text and its accessible description. */
function summaryOf(tool: MethodToolConfig, label: string, rows: RankedRow[]): string {
  const Panels = tool.Panels!;
  render(<Panels rows={rows} />);
  const figure = screen.getByRole("figure", { name: label });
  const summary = figure.querySelector("p")?.textContent ?? "";
  expect(figure).toHaveAccessibleDescription(summary);
  cleanup();
  return summary;
}

// 100 a week and 5,200 a year are both 1,300 a quarter: RICE 1,040.
const RICE_A: Fields = { reach: 100, reachPeriod: "week", impact: 2, confidence: 80, effort: 2 };
const RICE_B: Fields = { reach: 5200, reachPeriod: "year", impact: 2, confidence: 80, effort: 2 };
const RICE_LOW: Fields = { reach: 650, impact: 2, confidence: 80, effort: 2 };

describe("RICE chart summary names a tie at the top", () => {
  const label = "Top 10 by RICE";

  it("names both tied initiatives, in either entry order, and no follower", () => {
    const ab = summaryOf(
      RICE_TOOL,
      label,
      ranked("rice", [
        ["Alpha", RICE_A],
        ["Bravo", RICE_B],
      ])
    );
    const ba = summaryOf(
      RICE_TOOL,
      label,
      ranked("rice", [
        ["Bravo", RICE_B],
        ["Alpha", RICE_A],
      ])
    );
    expect(ab).toBe("“Alpha” and “Bravo” tie at RICE 1,040.");
    expect(ba).toBe("“Bravo” and “Alpha” tie at RICE 1,040.");
  });

  it("names the runner-up after the tie, and keeps one leader's sentence", () => {
    expect(
      summaryOf(
        RICE_TOOL,
        label,
        ranked("rice", [
          ["Low", RICE_LOW],
          ["Alpha", RICE_A],
          ["Bravo", RICE_B],
        ])
      )
    ).toBe("“Alpha” and “Bravo” tie at RICE 1,040; “Low” follows at 520.");
    expect(
      summaryOf(
        RICE_TOOL,
        label,
        ranked("rice", [
          ["Low", RICE_LOW],
          ["Alpha", RICE_A],
        ])
      )
    ).toBe("“Alpha” leads at RICE 1,040; “Low” follows at 520.");
  });

  it("names a tie that runs past the top 10, and no runner-up the chart doesn't show", () => {
    const tied = Array.from({ length: 11 }, (_, i): [string, Fields] => [`T${i + 1}`, RICE_A]);
    const summary = summaryOf(RICE_TOOL, label, ranked("rice", [...tied, ["Low", RICE_LOW]]));
    expect(summary).toBe(
      "“T1”, “T2”, “T3”, “T4”, “T5”, “T6”, “T7”, “T8”, “T9”, “T10” and “T11” tie at RICE 1,040."
    );
  });
});

// (8 + 5 + 3) ÷ 2 and (5 + 8 + 3) ÷ 2: cost of delay 16, WSJF 8.00.
const WSJF_A: Fields = { businessValue: 8, timeCriticality: 5, rrOe: 3, jobSize: 2 };
const WSJF_B: Fields = { businessValue: 5, timeCriticality: 8, rrOe: 3, jobSize: 2 };
const WSJF_LOW: Fields = { businessValue: 3, timeCriticality: 2, rrOe: 1, jobSize: 3 };

describe("WSJF chart summary names a tie at the top", () => {
  const label = "Top 10 by WSJF";

  it("names both tied features, in either entry order, and no follower", () => {
    const ab = summaryOf(
      WSJF_TOOL,
      label,
      ranked("wsjf", [
        ["Alpha", WSJF_A],
        ["Bravo", WSJF_B],
      ])
    );
    const ba = summaryOf(
      WSJF_TOOL,
      label,
      ranked("wsjf", [
        ["Bravo", WSJF_B],
        ["Alpha", WSJF_A],
      ])
    );
    expect(ab).toBe("“Alpha” and “Bravo” tie at WSJF 8.00.");
    expect(ba).toBe("“Bravo” and “Alpha” tie at WSJF 8.00.");
  });

  it("names three tied features and the runner-up", () => {
    expect(
      summaryOf(
        WSJF_TOOL,
        label,
        ranked("wsjf", [
          ["Alpha", WSJF_A],
          ["Low", WSJF_LOW],
          ["Bravo", WSJF_B],
          ["Charlie", WSJF_A],
        ])
      )
    ).toBe("“Alpha”, “Bravo” and “Charlie” tie at WSJF 8.00; “Low” follows at 2.00.");
  });
});

// $1,500 a week over 1.5 weeks and $1,000 a week over 1 week: CD3 1,000.
const COD_A: Fields = { perWeekUsd: 1500, durationWeeks: 1.5, urgency: "standard" };
const COD_B: Fields = { perWeekUsd: 1000, durationWeeks: 1, urgency: "standard" };
const COD_LOW: Fields = { perWeekUsd: 500, durationWeeks: 1, urgency: "standard" };
const NOW = new Date(2026, 9, 27, 12);
const LANE_NOTE =
  "The list orders by lane first, so an expedite or a fixed date can come before a higher CD3.";

describe("Cost of Delay names a tie at the top", () => {
  const label = "Top 10 by CD3";
  const ab = () =>
    ranked("cost-of-delay", [
      ["Alpha", COD_A],
      ["Bravo", COD_B],
    ]);
  const ba = () =>
    ranked("cost-of-delay", [
      ["Bravo", COD_B],
      ["Alpha", COD_A],
    ]);

  it("the chart summary names both, in either entry order", () => {
    expect(summaryOf(COD_TOOL, label, ab())).toBe(
      `“Alpha” and “Bravo” tie for the highest CD3 at 1,000. ${LANE_NOTE}`
    );
    expect(summaryOf(COD_TOOL, label, ba())).toBe(
      `“Bravo” and “Alpha” tie for the highest CD3 at 1,000. ${LANE_NOTE}`
    );
  });

  it("the chart summary ties on CD3 alone, across lanes, and names the runner-up", () => {
    const rows = ranked("cost-of-delay", [
      ["Low", COD_LOW],
      ["Alpha", COD_A],
      ["Rush", { perWeekUsd: 2000, durationWeeks: 2, urgency: "expedite" }],
    ]);
    expect(summaryOf(COD_TOOL, label, rows)).toBe(
      `“Rush” and “Alpha” tie for the highest CD3 at 1,000; “Low” follows at 500. ${LANE_NOTE}`
    );
  });

  it("the verdict says do both first, in either entry order", () => {
    expect(codVerdict(ab(), TODAY)).toBe("Do first: “Alpha” and “Bravo” tie at CD3 1,000.");
    expect(codVerdict(ba(), TODAY)).toBe("Do first: “Bravo” and “Alpha” tie at CD3 1,000.");
    const after = ranked("cost-of-delay", [
      ["Low", COD_LOW],
      ["Alpha", COD_A],
      ["Rush", { perWeekUsd: 10, durationWeeks: 1, urgency: "expedite" }],
      ["Bravo", COD_B],
    ]);
    expect(codVerdict(after, TODAY)).toBe(
      "Expedite “Rush” now. Of the rest, “Alpha” and “Bravo” tie for first at CD3 1,000."
    );
  });

  it("the verdict ties within a lane only: an equal CD3 in a later lane comes after", () => {
    const rows = ranked("cost-of-delay", [
      ["Later", { ...COD_B, urgency: "intangible" }],
      ["Alpha", COD_A],
    ]);
    expect(codVerdict(rows, TODAY)).toBe("Do first: “Alpha” (CD3 1,000).");
  });

  it("names fixed dates that tie on the day they land, latest start and CD3", () => {
    // Both land by 30 Nov after 2 weeks of work, CD3 1,000. One team does them
    // one after the other, so the first has to start 4 weeks before.
    const same = ranked("cost-of-delay", [
      [
        "F1",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2026-11-30" },
      ],
      [
        "F2",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2026-11-30" },
      ],
    ]);
    expect(codVerdict(same, TODAY)).toBe(
      "“F1” and “F2” must land by 30 Nov: start the first by 2 Nov."
    );
    // Work that fits in before them goes first.
    const wait = ranked("cost-of-delay", [
      ["Alpha", COD_A],
      [
        "F1",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2027-01-29" },
      ],
      [
        "F2",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2027-01-29" },
      ],
      ["Bravo", COD_B],
    ]);
    expect(codVerdict(wait, TODAY)).toBe(
      "Do first: “Alpha” and “Bravo” tie at CD3 1,000. “F1” and “F2” can wait: start the first by 1 Jan 2027 to land them by 29 Jan 2027."
    );
    // The same latest start (16 Nov) from different landing days is no tie: the
    // one that lands first goes first, early enough to leave time for the other.
    const apart = ranked("cost-of-delay", [
      [
        "F1",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2026-11-30" },
      ],
      [
        "F2",
        { perWeekUsd: 3000, durationWeeks: 3, urgency: "fixed_date", fixedDate: "2026-12-07" },
      ],
    ]);
    expect(codVerdict(apart, TODAY)).toBe(
      "“F1” must start by 2 Nov to land by 30 Nov and leave time for “F2”."
    );
    // Both had to start by 13 Oct to land by 10 Nov.
    const late = ranked("cost-of-delay", [
      [
        "L1",
        { perWeekUsd: 2000, durationWeeks: 4, urgency: "fixed_date", fixedDate: "2026-11-10" },
      ],
      [
        "L2",
        { perWeekUsd: 2000, durationWeeks: 4, urgency: "fixed_date", fixedDate: "2026-11-10" },
      ],
    ]);
    // Neither date can be made any more, so what waiting costs decides: they tie on it.
    expect(codVerdict(late, TODAY)).toBe(
      "Do first: “L1” and “L2” tie at CD3 500. “L1” is late: it had to start by 13 Oct to land by 10 Nov, and “L2” is late too."
    );
    // The same day and weeks with a higher CD3 is not a tie: the registry ranks it first.
    const ahead = ranked("cost-of-delay", [
      [
        "F1",
        { perWeekUsd: 2000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2026-11-30" },
      ],
      [
        "F2",
        { perWeekUsd: 4000, durationWeeks: 2, urgency: "fixed_date", fixedDate: "2026-11-30" },
      ],
    ]);
    expect(codVerdict(ahead, TODAY)).toBe(
      "“F2” must start by 2 Nov to land by 30 Nov and leave time for “F1”."
    );
  });

  it("the Markdown export and the AI prompt carry the tie", () => {
    for (const rows of [ab(), ba()]) {
      const md = codMarkdown(rows, NOW);
      const last = md.trim().split("\n").pop();
      expect(last).toMatch(
        /^\*\*Do first: “(Alpha|Bravo)” and “(Alpha|Bravo)” tie at CD3 1,000\.\*\*$/
      );
      expect(last).toContain("Alpha");
      expect(last).toContain("Bravo");
      const prompt = COD_TOOL.prompts!(rows, null as unknown as Workspace)[0].prompt;
      expect(prompt).toMatch(
        /Verdict: Do first: “(Alpha|Bravo)” and “(Alpha|Bravo)” tie at CD3 1,000\./
      );
      expect(prompt).toContain("“Alpha”");
      expect(prompt).toContain("“Bravo”");
    }
  });
});
