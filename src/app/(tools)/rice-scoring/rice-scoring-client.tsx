"use client";

import dynamic from "next/dynamic";
import { Calculator } from "lucide-react";
import {
  MethodTool,
  shortName,
  type MethodToolConfig,
} from "@/components/prioritization/method-tool";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { TooltipProvider } from "@/components/ui/tooltip";
import { generateRicePrompts } from "@/lib/ai-prompts/rice-scoring";
import type { ChartText } from "@/lib/charts/chart-text";
import { RICE_ACTIONS } from "@/lib/history/event-actions";
import { AMR_BRICK_TOWER } from "@/lib/mascot/pictures/brick-tower";
import { RICE } from "@/lib/prioritization/methods";
import { toNumber } from "@/lib/prioritization/methods/fields";
import {
  REACH_PERIOD_LABEL,
  reachPeopleText,
  reachPerQuarter,
  reachRule,
} from "@/lib/prioritization/methods/rice";
import type { RankedRow } from "@/lib/prioritization/rank";
import { leadSentence, leaders, sameRank } from "@/lib/prioritization/ties";
import { cutText } from "@/lib/utils/cut-text";
import { OUTLIER_MIN, outliersOf, scoredRows } from "./analysis";
import { buildExample } from "./example";
import { toMarkdown } from "./markdown";
import { RiceInputs, RiceRowValues } from "./rice-inputs";
import { riceVerdict } from "./verdict";

// Recharts loads with the chart, not the page; the placeholder fills the
// chart's fixed-height box while it does.
const RiceScoreChart = dynamic(
  part(() => import("./charts").then((m) => m.RiceScoreChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

/** The chart shows this many initiatives, highest first. */
const CHART_TOP = 10;

/** A number for a CSV cell: rounded, never a display string ("2,133.3" sorts as text). */
const csvNumber = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * The chart's summary sentence and its rows as a table. Every initiative
 * that ties for first (the same rank) is named, never just the first one
 * stored; the runner-up only when the chart shows it.
 */
function chartText(scored: readonly RankedRow[], top: readonly RankedRow[]): ChartText {
  const name = (r: RankedRow) => `“${shortName(r.row.title)}”`;
  const at = (r: RankedRow) => RICE.format(r.result.score as number, r.extraPlaces);
  const { lead, next } = leaders(scored, sameRank);
  const shown = next && lead.length < top.length ? { name: name(next), at: at(next) } : null;
  const summary = leadSentence(
    lead.map(name),
    at(lead[0]),
    { one: "leads at RICE", tie: "tie at RICE" },
    shown
  );
  return {
    summary,
    table: {
      columns: ["Rank", "Initiative", "RICE"],
      rows: top.map((r) => [r.rank ?? "—", r.row.title, at(r)]),
      caption: "Top initiatives by RICE",
    },
  };
}

/** Under the list: the top-10 chart, and the outlier check behind Advanced analysis. */
function RicePanels({ rows }: { rows: readonly RankedRow[] }) {
  const scored = scoredRows(rows);
  const top = scored.slice(0, CHART_TOP);
  const outliers = outliersOf(rows);
  const flagged = outliers ? scored.filter((r) => outliers.has(r.row.id)) : [];
  const text = top.length >= 2 ? chartText(scored, top) : null;
  return (
    <>
      <SectionCard title={`Top ${CHART_TOP} by RICE`} icon={Calculator}>
        {text ? (
          <ChartFigure
            label={`Top ${CHART_TOP} by RICE`}
            summary={text.summary}
            table={text.table}
            caption="Top initiatives by RICE"
            plotClassName="h-72"
          >
            <RiceScoreChart
              data={top.map((r) => {
                // Rank-prefixed, so two initiatives with the same (or the
                // same truncated) title stay two bars.
                const t = r.row.title.length > 16 ? `${cutText(r.row.title, 16)}…` : r.row.title;
                return {
                  title: `#${r.rank} ${t}`,
                  score: Number((r.result.score as number).toFixed(1 + r.extraPlaces)),
                };
              })}
            />
          </ChartFigure>
        ) : (
          <NotEnoughData
            amr
            have={scored.length}
            need={2}
            unit={["initiative", "initiatives"]}
            action="Score"
            what="them side by side"
          />
        )}
      </SectionCard>
      <AdvancedAnalysis summary="Advanced analysis: outlier scores">
        {outliers === null ? (
          <NotEnoughData
            have={scored.length}
            need={OUTLIER_MIN}
            unit={["initiative", "initiatives"]}
            action="Score"
            what="which scores sit far from the rest"
          />
        ) : flagged.length === 0 ? (
          <p className="text-sm text-sub">
            No score sits far from the rest (more than 1.5 times the spread of the middle half).
          </p>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="text-text">
              {flagged.length === 1 ? "This score sits" : "These scores sit"} far from the rest:
              re-check the inputs before acting on {flagged.length === 1 ? "it" : "them"}. A typo in
              reach or effort is the usual cause.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sub">
              {flagged.map((r) => (
                <li key={r.row.id}>
                  <span className="text-text">{r.row.title}</span>: RICE{" "}
                  {RICE.format(r.result.score as number, r.extraPlaces)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </AdvancedAnalysis>
    </>
  );
}

/**
 * One CSV row: the inputs as shown, the reach per quarter the score used,
 * the score. Numbers go in as numbers (rounded as the screen rounds them),
 * so a spreadsheet sorts them as numbers.
 */
function csvRow(r: RankedRow): (string | number)[] {
  const reach = toNumber(r.values.reach);
  const { period, people } = reachRule(r.values);
  return [
    r.rank ?? "",
    r.row.title,
    reach ?? "",
    REACH_PERIOD_LABEL[period],
    reach === undefined ? "" : csvNumber(reachPerQuarter(reach, period, people), 1),
    r.values.impact ?? "",
    r.values.confidence ?? "",
    r.values.effort ?? "",
    r.result.score === null ? "" : csvNumber(r.result.score, 1 + r.extraPlaces),
    reachPeopleText(people, period),
  ];
}

/**
 * RICE on the shared method-tool shell: add (the reach period remembered
 * from the last initiative), edit in place, Undo, the example, the export
 * and the live backlog binding come from MethodTool; every score and rank
 * from the method registry.
 */
export const RICE_TOOL: MethodToolConfig = {
  methodId: "rice",
  toolId: "rice-scoring",
  title: "RICE Scoring Calculator",
  description:
    "Score initiatives by Reach × Impact × Confidence ÷ Effort. Reach counts per week, month, quarter or year and is compared per quarter, with people who come back counted once.",
  icon: Calculator,
  picture: AMR_BRICK_TOWER,
  noun: { one: "initiative", many: "initiatives" },
  titleLabel: "Initiative title",
  titlePlaceholder: "e.g. Saved searches",
  listLabel: "Initiatives, highest RICE first",
  emptyText: "No initiatives yet. Add one above, or load an example to see a ranked backlog.",
  history: RICE_ACTIONS,
  // The period is a unit, shown and editable, never a score: it starts on
  // the last initiative's, else per quarter (what Reach always meant).
  initialDraft: { reachPeriod: "quarter" },
  remember: ["reachPeriod"],
  buildExample: () => buildExample(),
  verdict: riceVerdict,
  toMarkdown: (rows) => toMarkdown(rows),
  csv: (rows) => ({
    headers: [
      "Rank",
      "Title",
      "Reach",
      "Reach period",
      "Reach per quarter",
      "Impact",
      "Confidence %",
      "Effort (person-months)",
      "RICE",
      "Who comes",
    ],
    rows: rows.map(csvRow),
  }),
  // The rows as they read: reach with its period and per quarter, the effort floor's warning.
  prompts: (rows, workspace) =>
    generateRicePrompts(
      { rows, outliers: outliersOf(rows), verdict: riceVerdict(rows) },
      workspace
    ),
  Inputs: RiceInputs,
  RowValues: RiceRowValues,
  Panels: RicePanels,
};

export function RiceScoringClient() {
  return (
    // The app root has a provider; this one keeps the rows' icon-button
    // tooltips working wherever the page renders on its own.
    <TooltipProvider delayDuration={300}>
      <MethodTool config={RICE_TOOL} />
    </TooltipProvider>
  );
}
