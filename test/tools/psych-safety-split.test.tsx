import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  PsychSafetyCounts,
  PsychSafetyQuestionId,
  PsychSafetyRound,
} from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import {
  PSYCH_SAFETY_ID,
  PSYCH_SAFETY_QUESTIONS,
  roundResult,
  splitText,
} from "@/lib/psych-safety/instrument";

/**
 * Eight people, four at each end of every statement, read "Team score 3/5"
 * with 3.0 on all seven, exactly like eight people in the middle. A saved
 * round now says how far apart people are, on the page and in what leaves it.
 */

const exported = vi.hoisted(() => ({ markdown: "" }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown: string }) => {
    exported.markdown = markdown;
    return null;
  },
}));
vi.mock("@/app/(tools)/psych-safety/radar", () => ({
  PsychSafetyRadar: () => null,
  RoundsKey: () => null,
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { PsychSafetyClient } from "@/app/(tools)/psych-safety/psych-safety-client";
import { radarText } from "@/app/(tools)/psych-safety/chart-text";
import { toMarkdown } from "@/app/(tools)/psych-safety/markdown";
import { psychSafetyVerdict } from "@/app/(tools)/psych-safety/verdict";
import { generatePsychSafetyPrompts } from "@/lib/ai-prompts/psych-safety";
import "@/lib/actions/tools/psych-safety";

type Counts = Record<PsychSafetyQuestionId, PsychSafetyCounts>;
const all = (c: PsychSafetyCounts, over: Partial<Counts> = {}): Counts =>
  ({
    ...Object.fromEntries(PSYCH_SAFETY_QUESTIONS.map((q) => [q.id, c])),
    ...over,
  }) as Counts;
const round = (counts: Counts, responses = 8, over: Partial<PsychSafetyRound> = {}) =>
  ({
    id: "r1",
    name: "Spring",
    date: "2026-12-01",
    source: "room",
    responses,
    counts,
    createdAt: "2026-12-01T10:00:00.000Z",
    ...over,
  }) as PsychSafetyRound;

const SPLIT = round(all([4, 0, 0, 0, 4]));
const NEUTRAL = round(all([0, 0, 8, 0, 0]));
const SENTENCE =
  "Team score 3/5 from 8 responses, but people are far apart on 7 statements: half answered at the safe end and half at the unsafe end.";

describe("a split team and a neutral one", () => {
  it("get different sentences from the same averages", () => {
    expect(roundResult(SPLIT)!.teamScore).toBe(roundResult(NEUTRAL)!.teamScore);
    expect(psychSafetyVerdict([SPLIT])).toBe(SENTENCE);
    expect(psychSafetyVerdict([NEUTRAL])).toBe(
      "Team score 3/5 from 8 responses; lowest: “If I make a mistake on this team, it is held against me.”."
    );
  });

  it("names the statement when it is one, and still says the lowest", () => {
    // Q4: 3 unsafe, 2 between, 3 safe. Q1 is the lowest: all agree they're held to mistakes.
    const one = round(all([0, 0, 0, 8, 0], { q1: [0, 0, 0, 8, 0], q4: [1, 2, 2, 3, 0] }));
    expect(psychSafetyVerdict([one])).toBe(
      "Team score 3/5 from 8 responses, but people are far apart on “It is safe to take a risk on this team.”: at least a third answered at the safe end and at least a third at the unsafe end. Lowest: “If I make a mistake on this team, it is held against me.”."
    );
  });

  it("comes after the change since the round before", () => {
    const before = round(all([0, 0, 8, 0, 0]), 8, { id: "r0", name: "Winter", date: "2026-09-01" });
    expect(psychSafetyVerdict([before, SPLIT])).toMatch(
      /^Team score 3\/5 from 8 responses, level with Winter; lowest: “.+”\. But people are far apart on 7 statements: half /
    );
  });

  it("counts the ends by what an answer means, reverse-scored statements too", () => {
    const r = roundResult(round(all([5, 1, 1, 1, 0])))!;
    expect(r.perQuestion.find((q) => q.id === "q1")!.ends).toEqual({
      safe: 6,
      middle: 1,
      unsafe: 1,
    });
    expect(r.perQuestion.find((q) => q.id === "q2")!.ends).toEqual({
      safe: 1,
      middle: 1,
      unsafe: 6,
    });
    expect(r.split).toEqual([]);
  });

  it("shows no counts under five answers, for a round or a statement", () => {
    expect(roundResult(round(all([2, 0, 0, 0, 2]), 4))).toBeNull();
    const thin = roundResult(round(all([0, 0, 8, 0, 0], { q2: [2, 0, 0, 0, 2] })))!;
    expect(thin.perQuestion.find((q) => q.id === "q2")!.ends).toBeNull();
    expect(thin.split).toEqual([]);
    expect(splitText(thin)).toBeNull();
    expect(toMarkdown([round(all([0, 0, 8, 0, 0], { q2: [2, 0, 0, 0, 2] }))])).toMatch(
      /\| Q2\. [^|]+\| No \| 4 \| — \| Withheld \| — \|/
    );
  });
});

describe("everything the round leaves in", () => {
  beforeEach(() => {
    exported.markdown = "";
    useWorkspaceStore.setState({
      psychSafetyLogs: [{ id: PSYCH_SAFETY_ID, responses: [], rounds: [SPLIT] }],
    });
  });

  it("the page: the sentence, each statement's counts and the list of rounds", () => {
    render(
      <TooltipProvider>
        <PsychSafetyClient />
      </TooltipProvider>
    );
    expect(screen.getByTestId("psych-safety-verdict")).toHaveTextContent(SENTENCE);
    const rows = within(screen.getByRole("list", { name: "Score per statement" })).getAllByRole(
      "listitem"
    );
    expect(rows).toHaveLength(7);
    for (const row of rows)
      expect(row).toHaveTextContent(
        "Far apart: 4 at the safe end, 0 in the middle, 4 at the unsafe end"
      );
    expect(screen.getByText(/team score 3\/5, far apart on 7 statements/)).toBeInTheDocument();
    expect(exported.markdown).toContain(SENTENCE);
    expect(exported.markdown).toMatch(/\| Q1\. [^|]+\| Yes \| 8 \| 3 \| 3 \| 4 \/ 0 \/ 4 \|/);
  });

  it("the chart in words, the AI prompt and the agent", async () => {
    const result = roundResult(SPLIT)!;
    expect(radarText(result, "Spring", null, null).summary).toContain(
      "People are far apart on 7 statements"
    );
    const [prompt] = generatePsychSafetyPrompts({
      roundName: "Spring",
      result,
      comparison: null,
    });
    expect(prompt.prompt).toContain("People are far apart on 7 statements");
    const state = (await registry
      .get("tool.psych_safety.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      rounds: { split: string[]; perQuestion: { ends: unknown }[] }[];
    };
    expect(state.rounds[0].split).toHaveLength(7);
    expect(state.rounds[0].perQuestion[0].ends).toEqual({ safe: 4, middle: 0, unsafe: 4 });
  });

  it("the Markdown's list of rounds tells a split one from one in the middle", () => {
    const later = round(all([0, 0, 8, 0, 0]), 8, { id: "r2", name: "Later", date: "2026-12-20" });
    const rows = toMarkdown([SPLIT, later]).split("\n");
    expect(rows.find((l) => l.startsWith(`| ${SPLIT.name} |`))).toMatch(
      /\| 8 \| 3 \(far apart on 7 statements\) \|$/
    );
    expect(rows.find((l) => l.startsWith("| Later |"))).toMatch(/\| 8 \| 3 \|$/);
  });

  it("the Markdown says it of an older round it details", () => {
    const later = round(all([0, 0, 8, 0, 0]), 8, { id: "r2", name: "Summer", date: "2026-12-20" });
    const md = toMarkdown([SPLIT, later], { shown: SPLIT, compared: null });
    expect(md).toContain("People are far apart on 7 statements: half answered at the safe end");
  });
});
