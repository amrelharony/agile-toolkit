import { describe, expect, it } from "vitest";
import { roundMarkdown } from "@/components/collab/vote-room/round-markdown";
import { allocationRoundFrom, kitResultOf } from "@/lib/hundred-dollar/allocation";
import {
  allocationBandEdges,
  allocationRoundMarkdown,
  type AllocationRoundResult,
} from "@/lib/realtime/vote-room/allocation";
import type { RoundResult } from "@/lib/realtime/vote-room/kinds";
import { PAIR_GRID_SHEET_ID } from "@/lib/realtime/vote-room/pair-layout";
import { wallRoundMarkdown } from "@/lib/realtime/wall-room/protocol";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * A round's Markdown gives the day it closed on the reader's own clock, as
 * the saved list on the page does: a round closed after midnight in Cairo
 * isn't yesterday's.
 */

const base = {
  roundId: "round-1",
  tool: "quick-vote" as const,
  title: "Which do we build first?",
  closedAt: CAIRO_NEW_YEAR,
  minN: 3,
  ballots: 4,
  source: "live" as const,
};
const pair = {
  ...base,
  kind: "pair" as const,
  prompts: { first: "Effort", second: "Value" },
  answers: ["Low", "High"],
  items: [{ id: "a", text: "Search", responses: 4, joint: [1, 1, 1, 1] }],
};
const split: AllocationRoundResult = {
  ...base,
  kind: "allocation",
  tool: "hundred-dollar-test",
  sheetId: "hundred-dollar-test",
  budget: 100,
  unit: "$",
  spendAll: true,
  spreadKnown: true,
  bandEdges: allocationBandEdges(100),
  items: [{ id: "a", text: "Search", total: 400, backers: null, bands: null }],
};

const ROUNDS: [string, RoundResult][] = [
  [
    "scale",
    {
      ...base,
      questionnaireId: "quick:roti",
      scale: {
        id: "yes-no",
        points: [
          { value: 1, label: "No" },
          { value: 2, label: "Yes" },
        ],
      },
      questions: [{ id: "q", text: "Worth it?", responses: 4, distribution: [1, 3] }],
    },
  ],
  [
    "choice",
    {
      ...base,
      kind: "choice",
      sheetId: "quick:poll",
      mode: "single",
      limit: 1,
      options: [{ id: "a", text: "Search", total: 4, backers: null }],
    },
  ],
  [
    "rank",
    {
      ...base,
      kind: "rank",
      sheetId: "quick:rank",
      options: [
        { id: "a", text: "Search", points: 4 },
        { id: "b", text: "Exports", points: 0 },
      ],
    },
  ],
  [
    "number",
    {
      ...base,
      kind: "number",
      sheetId: "quick:number",
      min: 0,
      max: 10,
      decimals: 0,
      unit: "",
      median: 5,
      spread: null,
    },
  ],
  ["pair", { ...pair, sheetId: "kano" }],
  ["grid", { ...pair, sheetId: PAIR_GRID_SHEET_ID }],
  ["allocation", split],
];

describe("a round's Markdown", () => {
  it.each(ROUNDS)("dates a %s round by the reader's own day", async (_kind, round) => {
    await inZone("Africa/Cairo", () => {
      expect(roundMarkdown(round)).toContain("in a live round, 2027-01-01");
    });
    await inZone("America/New_York", () => {
      const evening = roundMarkdown({ ...round, closedAt: NEW_YORK_EVENING });
      expect(evening).toContain("in a live round, 2026-12-24");
    });
  });

  it("dates a wall round the same way", async () => {
    await inZone("Africa/Cairo", () => {
      const md = wallRoundMarkdown({
        roundId: "round-1",
        tool: "audience-wall",
        prompt: "What next?",
        closedAt: CAIRO_NEW_YEAR,
        mode: "live",
        posts: [],
      });
      expect(md).toContain("0 posts, anonymous, 2027-01-01.");
    });
  });

  it("keeps the day a $100 Test round was given, in any time zone", async () => {
    const md = (date: string) =>
      allocationRoundMarkdown(
        kitResultOf(allocationRoundFrom(split, { id: "allocationRound_1", date }))
      );
    await inZone("Africa/Cairo", () => {
      expect(md("2027-01-01")).toContain("live round, 2027-01-01");
      // Backdated to the day before, which is also its UTC day.
      expect(md("2026-12-31")).toContain("live round, 2026-12-31");
    });
    // Noon UTC is already the next day here.
    await inZone("Pacific/Auckland", () => {
      expect(md("2026-12-20")).toContain("live round, 2026-12-20");
    });
  });
});
