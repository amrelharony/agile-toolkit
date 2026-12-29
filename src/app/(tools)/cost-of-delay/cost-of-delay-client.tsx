"use client";

import dynamic from "next/dynamic";
import { BarChart3, Clock } from "lucide-react";
import {
  MethodTool,
  shortName,
  type MethodToolConfig,
} from "@/components/prioritization/method-tool";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { InkArt } from "@/components/ink/ink-art";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useToday } from "@/hooks/use-today";
import { generateCostOfDelayPrompts } from "@/lib/ai-prompts/cost-of-delay";
import type { ChartText } from "@/lib/charts/chart-text";
import { COD_ACTIONS } from "@/lib/history/event-actions";
import { COINS_THROUGH_THE_GLASS } from "@/lib/ink/drawings/options/cost-of-delay";
import { AMR_TIME_COSTS } from "@/lib/mascot/pictures/time-costs";
import { COST_OF_DELAY } from "@/lib/prioritization/methods";
import { formatNumber } from "@/lib/prioritization/methods/fields";
import { COD_URGENCY_LABEL, type CodUrgency } from "@/lib/prioritization/methods/cost-of-delay";
import type { RankedRow } from "@/lib/prioritization/rank";
import { leadSentence, leaders } from "@/lib/prioritization/ties";
import { todayIso } from "@/lib/sprints/series";
import { LANE_ART } from "./cod-art";
import { CodInputs, CodRowValues } from "./cod-inputs";
import { buildExample } from "./example";
import { codGroups, fixedDateStart, laneOf, waitingPerWeek } from "./lanes";
import { toMarkdown } from "./markdown";
import { codVerdict } from "./verdict";

// Recharts loads with the chart, not the page; the placeholder fills the
// chart's fixed-height box while it does.
const CostOfDelayChart = dynamic(
  part(() => import("./charts").then((m) => m.CostOfDelayChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

/** The chart shows this many initiatives, highest CD3 first. */
const CHART_TOP = 10;

/** A lane's name for the chart table and the CSV. */
function laneName(r: RankedRow): string {
  const id = laneOf(r);
  return id === "unscored"
    ? "Not scored"
    : id === "none"
      ? "No profile yet"
      : COD_URGENCY_LABEL[id as CodUrgency];
}

/**
 * The chart's summary sentence and its rows as a table. `byCd3` is every
 * scored initiative, highest CD3 first: all that share the highest CD3 are
 * named (the chart has no lanes, so a tie is an equal CD3, not a rank),
 * never just the first one stored; the runner-up only when the chart shows it.
 */
function chartText(byCd3: readonly RankedRow[], top: readonly RankedRow[]): ChartText {
  const name = (r: RankedRow) => `“${shortName(r.row.title)}”`;
  const at = (r: RankedRow) => COST_OF_DELAY.format(r.result.score as number, r.extraPlaces);
  const { lead, next } = leaders(byCd3, (a, b) => a.result.score === b.result.score);
  const shown = next && lead.length < top.length ? { name: name(next), at: at(next) } : null;
  const head = leadSentence(
    lead.map(name),
    at(lead[0]),
    { one: "has the highest CD3 at", tie: "tie for the highest CD3 at" },
    shown
  );
  return {
    summary: `${head} The list orders by lane first, so an expedite or a fixed date can come before a higher CD3.`,
    table: {
      columns: ["Initiative", "CD3", "Lane"],
      rows: top.map((r) => [r.row.title, at(r), laneName(r)]),
      caption: "Initiatives by CD3",
    },
  };
}

/**
 * Under the lanes: what waiting costs per week across the scored
 * initiatives (in place of the old "total cost of delay", which summed
 * different delays), and the CD3 chart.
 */
function CodPanels({ rows }: { rows: readonly RankedRow[] }) {
  const scored = rows.filter((r) => r.result.score !== null);
  // The chart compares CD3 alone, highest first (the list's lanes say what goes first).
  const byCd3 = [...scored].sort((a, b) => (b.result.score as number) - (a.result.score as number));
  const top = byCd3.slice(0, CHART_TOP);
  const text = top.length >= 2 ? chartText(byCd3, top) : null;
  const { perWeek, count } = waitingPerWeek(rows);
  return (
    <SectionCard title={`Top ${CHART_TOP} by CD3`} icon={BarChart3}>
      <div className="space-y-4">
        {count > 0 && (
          <div className="taped mt-2 flex items-center gap-3 rounded-lg border border-border bg-surface p-3 sm:gap-4 sm:p-4">
            <InkArt
              drawing={COINS_THROUGH_THE_GLASS}
              still
              rich
              className="h-12 w-12 shrink-0 sm:h-24 sm:w-24"
            />
            <p className="min-w-0 text-sm text-text">
              Waiting costs{" "}
              <span className="block break-words font-data text-2xl font-bold [overflow-wrap:anywhere] sm:text-4xl">
                ${formatNumber(perWeek, 2)}
              </span>{" "}
              per week across {count} scored {count === 1 ? "initiative" : "initiatives"}.
            </p>
          </div>
        )}
        {text ? (
          <ChartFigure
            label={`Top ${CHART_TOP} by CD3`}
            summary={text.summary}
            table={text.table}
            caption="Initiatives by CD3"
            plotClassName="h-72"
          >
            <CostOfDelayChart
              data={top.map((r) => ({
                title: r.row.title,
                cd3: Number((r.result.score as number).toFixed(2 + r.extraPlaces)),
              }))}
            />
          </ChartFigure>
        ) : (
          <NotEnoughData
            have={scored.length}
            need={2}
            unit={["initiative", "initiatives"]}
            action="Score"
            what="them side by side"
            amr
          />
        )}
      </div>
    </SectionCard>
  );
}

/**
 * Cost of Delay on the shared method-tool shell, scored as CD3 (cost of
 * delay per week ÷ duration): add, edit in place, Undo, the example, the
 * export and the backlog link come from MethodTool; CD3, the lanes and the
 * latest starts from the method registry. The list groups by lane, each
 * row numbered by its place in the queue.
 */
export const COD_TOOL: MethodToolConfig = {
  methodId: "cost-of-delay",
  toolId: "cost-of-delay",
  title: "Cost-of-Delay Tracker",
  description:
    "CD3 = cost of delay per week ÷ duration in weeks, ordered by urgency profile: expedite now, fixed dates in time to land, then standard and intangible work by CD3.",
  icon: Clock,
  picture: AMR_TIME_COSTS,
  noun: { one: "initiative", many: "initiatives" },
  titleLabel: "Initiative title",
  titlePlaceholder: "e.g. One-tap wallet checkout",
  submitLabel: "Add",
  listLabel: "Initiatives by lane",
  emptyText:
    "No initiatives yet. Add one above, or load an example queue with every urgency profile.",
  history: COD_ACTIONS,
  buildExample: () => buildExample(),
  verdict: (rows) => codVerdict(rows),
  toMarkdown: (rows) => toMarkdown(rows),
  csv: (rows) => {
    const today = todayIso();
    return {
      headers: [
        "Lane",
        "Title",
        "Cost of delay per week ($)",
        "Duration (weeks)",
        "CD3",
        "Must land by",
        "Latest start",
      ],
      rows: rows.map((r) => {
        const start = fixedDateStart(r, today);
        const places = 2 + r.extraPlaces;
        return [
          laneName(r),
          r.row.title,
          r.values.perWeekUsd ?? "",
          r.values.durationWeeks ?? "",
          // A number, rounded as on screen: "4,000" would import as text.
          r.result.score === null ? "" : Math.round(r.result.score * 10 ** places) / 10 ** places,
          start?.fixedDate ?? "",
          start?.latestStart ?? "",
        ];
      }),
    };
  },
  prompts: (rows, workspace) =>
    generateCostOfDelayPrompts({ rows, verdict: codVerdict(rows) }, workspace),
  Inputs: CodInputs,
  RowValues: CodRowValues,
  wideValues: true,
  groups: (rows) => codGroups(rows).map((g) => ({ ...g, art: LANE_ART[g.id] })),
  Panels: CodPanels,
};

export function CostOfDelayClient() {
  // Drawn again on a new day: the verdict and the CSV read it as they are made.
  useToday();
  return (
    // The app root has a provider; this one keeps the rows' icon-button
    // tooltips working wherever the page renders on its own.
    <TooltipProvider delayDuration={300}>
      <MethodTool config={COD_TOOL} />
    </TooltipProvider>
  );
}
