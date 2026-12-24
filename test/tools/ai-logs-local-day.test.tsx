import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Hallucination,
  HitlReview,
  LLMEval,
  RedTeamFinding,
  RlhfPair,
} from "@/lib/stores/workspace-types";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

/**
 * The AI logs (LLM Eval Tracker, HITL Quality, RLHF Log, Hallucination Log,
 * AI Red-Team) save the time in UTC. The list, the chart, the CSV and the AI
 * prompt date an entry by the reader's own day: one logged at 00:30 in Cairo
 * is today's, not yesterday's.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { headers: string[]; rows: unknown[][] },
  charts: [] as { date?: string }[][],
}));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { csvData: { headers: string[]; rows: unknown[][] } }) => {
    seen.csv = props.csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// The charts and the run panel load lazily; keep the days a chart is given.
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub(props: { data?: { date?: string }[] }) {
      if (Array.isArray(props.data)) seen.charts.push(props.data);
      return null;
    },
}));

import { AIRedTeamClient } from "@/app/(tools)/ai-red-team/ai-red-team-client";
import { HallucinationLogClient } from "@/app/(tools)/hallucination-log/hallucination-log-client";
import { HitlQualityClient } from "@/app/(tools)/hitl-quality/hitl-quality-client";
import { LLMEvalTrackerClient } from "@/app/(tools)/llm-eval-tracker/llm-eval-tracker-client";
import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { generateAIRedTeamPrompts } from "@/lib/ai-prompts/ai-red-team";
import { generateHallucinationLogPrompts } from "@/lib/ai-prompts/hallucination-log";
import { generateLLMEvalPrompts } from "@/lib/ai-prompts/llm-eval-tracker";

const evalRun = (recordedAt: string): LLMEval => ({
  id: `e-${recordedAt}`,
  model: "Lime",
  dataset: "golden",
  score: 0.9,
  recordedAt,
});
const review = (loggedAt: string): HitlReview => ({
  id: `r-${loggedAt}`,
  feature: "Search",
  rating: 4,
  agreedWithModel: true,
  loggedAt,
});
const pair = (loggedAt: string): RlhfPair => ({
  id: `p-${loggedAt}`,
  prompt: "Which reply is better?",
  responseA: "A",
  responseB: "B",
  winner: "A",
  loggedAt,
});
const incident = (loggedAt: string): Hallucination => ({
  id: `h-${loggedAt}`,
  input: "What is the refund window?",
  actual: "90 days",
  severity: "high",
  loggedAt,
});
const finding = (loggedAt: string): RedTeamFinding => ({
  id: `f-${loggedAt}`,
  attackVector: "prompt injection",
  severity: "high",
  successful: true,
  loggedAt,
});

/** [tool, its page, its rows, whether its list prints the day, its prompts]. */
const LOGS: [
  string,
  () => ReactElement,
  (at: string) => object,
  boolean,
  (at: string) => string,
][] = [
  [
    "LLM Eval Tracker",
    () => <LLMEvalTrackerClient />,
    (at) => ({ llmEvals: [evalRun(at)] }),
    true,
    (at) => generateLLMEvalPrompts({ evals: [evalRun(at)], regressions: [] })[0].prompt,
  ],
  [
    "HITL Quality",
    () => <HitlQualityClient />,
    (at) => ({ hitlReviews: [review(at)] }),
    true,
    () => "",
  ],
  ["RLHF Log", () => <RlhfLogClient />, (at) => ({ rlhfPairs: [pair(at)] }), true, () => ""],
  [
    "Hallucination Log",
    () => <HallucinationLogClient />,
    (at) => ({ hallucinations: [incident(at)] }),
    false,
    (at) => generateHallucinationLogPrompts({ items: [incident(at)] })[0].prompt,
  ],
  [
    "AI Red-Team",
    () => <AIRedTeamClient />,
    (at) => ({ redTeamFindings: [finding(at)] }),
    false,
    (at) => generateAIRedTeamPrompts({ items: [finding(at)] })[0].prompt,
  ],
];

beforeEach(() => {
  seen.csv = null;
  seen.charts = [];
  useWorkspaceStore.setState({
    llmEvals: [],
    hitlReviews: [],
    rlhfPairs: [],
    hallucinations: [],
    redTeamFindings: [],
  });
});

describe("the AI logs", () => {
  it.each(LOGS)(
    "%s dates an entry by the reader's own day",
    async (_tool, page, rows, listed, prompt) => {
      const check = (at: string, day: string) => {
        useWorkspaceStore.setState(rows(at));
        render(page());
        if (listed) expect(screen.getByText(new RegExp(`^${day}`))).toBeInTheDocument();
        expect(seen.csv?.rows[0][0]).toBe(day);
        const text = prompt(at);
        if (text) expect(text).toContain(day);
        cleanup();
      };
      await inZone("Africa/Cairo", () => check(CAIRO_NEW_YEAR, "2027-01-01"));
      await inZone("America/New_York", () => check(NEW_YORK_EVENING, "2026-12-24"));
    }
  );

  it("HITL Quality averages a day's reviews over the reader's day, not the UTC one", async () => {
    await inZone("Africa/Cairo", () => {
      // 23:00 on 31 December, then 00:30 and 10:00 on 1 January.
      const times = ["2026-12-31T21:00:00.000Z", CAIRO_NEW_YEAR, "2027-01-01T08:00:00.000Z"];
      useWorkspaceStore.setState({ hitlReviews: times.map(review) });
      render(<HitlQualityClient />);
      expect(seen.charts.at(-1)).toMatchObject([
        { date: "2026-12-31", n: 1 },
        { date: "2027-01-01", n: 2 },
      ]);
    });
  });

  it("LLM Eval Tracker's chart names the reader's day", async () => {
    await inZone("Africa/Cairo", () => {
      useWorkspaceStore.setState({ llmEvals: [evalRun(CAIRO_NEW_YEAR)] });
      render(<LLMEvalTrackerClient />);
      expect(seen.charts.at(-1)).toMatchObject([{ date: "2027-01-01" }]);
    });
  });
});
