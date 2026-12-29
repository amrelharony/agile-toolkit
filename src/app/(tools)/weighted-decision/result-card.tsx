"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { ChartSketch } from "@/components/charts/chart-sketch";
import Link from "@/components/motion/transition-link";
import { AlertTriangle, BookCheck } from "lucide-react";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { AmrStill } from "@/components/shared/amr-still";
import { Ruler } from "@/components/ink/ruler";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { part } from "@/components/shared/page-part";
import { getHandoffRoute, liveLink } from "@/lib/handoffs/registry";
import type { HandoffLink } from "@/lib/handoffs/types";
import { AMR_TWO_CUPS } from "@/lib/mascot/pictures/two-cups";
import type { WeightedMatrix, WeightedOption } from "@/lib/stores/workspace-types";
import {
  SENSITIVITY_LIMIT,
  changePercent,
  decisionSourceOf,
  flipWorthSaying,
  formatTotal,
  sendError,
  sensitivityText,
  tieText,
  type MatrixResult,
} from "@/lib/weighted/model";
import { cn } from "@/lib/utils";
import { totalsChartText } from "./markdown";
import { weighing } from "./weigh";
import { OptionScales } from "./weigh-art";

// Recharts loads with the chart, not the page; the box keeps the space meanwhile.
const WeightedScoreChart = dynamic(
  part(() => import("./charts").then((m) => m.WeightedScoreChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

const ROUTES = ["decision"] as const;

/**
 * The result: the verdict, a tie or a close call named, the complete
 * options' totals as a chart (with its summary and table), the full
 * sensitivity table under Advanced analysis, and "Send to decision record",
 * which proposes a record with the options in rank order and the leader as
 * the recommendation, leaving the outcome to the team.
 */
export function ResultCard({
  matrix,
  options,
  result,
  onLinksChange,
  getLinks,
}: {
  matrix: WeightedMatrix;
  options: readonly WeightedOption[];
  result: MatrixResult;
  onLinksChange: (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => void;
  getLinks: () => readonly HandoffLink[] | undefined;
}) {
  const complete = result.options.filter((o) => o.total !== null);
  const text = totalsChartText(result);
  const bars = complete.map((o) => ({
    name: `${o.rank}. ${o.name}`,
    total: Math.round((o.total ?? 0) * 100) / 100,
    // Every tied option, as the table stars them.
    leader: result.tie ? result.tie.ids.includes(o.id) : o.id === result.leaderId,
  }));
  const flip = flipWorthSaying(result);
  const callouts = Boolean(result.tie || flip);
  const why = sendError(matrix, result);
  const link = liveLink(matrix.sentTo, "decision");
  const decided = link ? getHandoffRoute("decision").isDone?.(link.targetId) === true : false;
  const active = result.criteria.filter((c) => c.active);
  const scales = useMemo(() => weighing(result, options), [result, options]);

  return (
    <div className="space-y-4 @container">
      {/* The scales stand beside the words where there is room for both. */}
      <div
        className={cn(
          "space-y-4",
          scales &&
            "@[44rem]:grid @[44rem]:grid-cols-[23rem_minmax(0,1fr)] @[44rem]:content-center @[44rem]:gap-x-8 @[44rem]:gap-y-4 @[44rem]:space-y-0"
        )}
      >
        <p
          className={cn(
            "text-sm font-medium text-text",
            scales && "@[44rem]:col-start-2",
            scales && (callouts ? "@[44rem]:self-end" : "@[44rem]:self-center")
          )}
        >
          {result.verdict}
        </p>
        {scales && (
          <div
            className={cn(
              "@[44rem]:col-start-1 @[44rem]:row-start-1",
              callouts && "@[44rem]:row-span-2"
            )}
          >
            <OptionScales weighing={scales} />
          </div>
        )}
        {callouts && (
          <div className={cn("space-y-4", scales && "@[44rem]:col-start-2")}>
            {result.tie && (
              <p
                role="status"
                className="flex items-center gap-3 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-text"
              >
                <AmrStill picture={AMR_TWO_CUPS} size="sm" decorative />
                Too close to call: {tieText(result)}. Scores are judgements, so treat it as a tie
                and talk it through.
              </p>
            )}
            {flip && (
              <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-text">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                {sensitivityText(flip)} Check that weight before you decide.
              </p>
            )}
          </div>
        )}
      </div>

      {complete.length > 0 ? (
        <ChartFigure
          label="Weighted totals"
          summary={text.summary}
          table={text.table}
          caption="Weighted totals"
          plotClassName="h-64"
        >
          <WeightedScoreChart data={bars} />
        </ChartFigure>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
          {text.summary}
        </p>
      )}

      <AdvancedAnalysis summary="How sensitive is the result?">
        {result.sensitivityChecked ? (
          <div className="table-wrap-responsive">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Weight change that flips the leader, per criterion
              </caption>
              <thead>
                <tr className="text-left text-xs text-sub">
                  <th scope="col" className="p-2">
                    Criterion
                  </th>
                  <th scope="col" className="p-2">
                    Weight
                  </th>
                  <th scope="col" className="p-2">
                    Change that flips the leader
                  </th>
                </tr>
              </thead>
              <tbody>
                {active.map((c) => {
                  const f = result.sensitivity.find((s) => s.criterionId === c.id);
                  return (
                    <tr key={c.id} className="border-t border-border">
                      <th scope="row" className="p-2 text-left font-normal">
                        <span className="block max-w-40 break-words sm:max-w-80">{c.name}</span>
                      </th>
                      <td className="p-2 font-mono">{c.weight}</td>
                      <td className="p-2">
                        <Ruler
                          min={c.weight * (1 - SENSITIVITY_LIMIT)}
                          max={c.weight * (1 + SENSITIVITY_LIMIT)}
                          ticks={2}
                          marks={[
                            { kind: "now", at: c.weight },
                            ...(f
                              ? [{ kind: "flag" as const, at: f.weightAt, color: "var(--warning)" }]
                              : []),
                          ]}
                          className="mb-1 max-w-40 sm:max-w-64"
                        />
                        <span className="block max-w-40 break-words sm:max-w-80">
                          {f
                            ? `${changePercent(f.changePct)}% ${f.direction} (to ${formatTotal(f.weightAt)}): ${f.newLeader} leads`
                            : `None within ±${Math.round(SENSITIVITY_LIMIT * 100)}%`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <NotEnoughData
            have={Math.min(complete.length, active.length)}
            need={2}
            unit={[
              "fully scored option (and weighted criterion)",
              "fully scored options (and weighted criteria)",
            ]}
            action="Score"
            what="how sensitive the result is to each weight"
          />
        )}
        <p className="text-xs text-sub">
          For each criterion, the smallest change to its weight (up to{" "}
          {Math.round(SENSITIVITY_LIMIT * 100)}% either way) that hands the lead to another fully
          scored option.
        </p>
      </AdvancedAnalysis>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <SendToMenu
          routes={ROUTES}
          item={decisionSourceOf(matrix, result)}
          sentTo={matrix.sentTo}
          onLinksChange={onLinksChange}
          getLinks={getLinks}
          itemLabels={{ decision: "Decision record (proposed)" }}
          // Once sent, the menu's "Sent · Open" stays reachable whatever the
          // matrix says now; the reason only stops a first send.
          disabled={why !== null && !link}
        />
        {link ? (
          <Link
            href={getHandoffRoute("decision").targetHref(link.targetId)}
            className="inline-flex items-center gap-1 text-xs text-success underline-offset-2 hover:underline"
          >
            <BookCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {decided ? "Decided in the Decision Log · Open" : "Proposed in the Decision Log · Open"}
          </Link>
        ) : why ? (
          <span className="text-xs text-sub">{why}</span>
        ) : (
          <span className="text-xs text-sub">
            Send the result to a decision record: the team writes down what it decides.
          </span>
        )}
      </div>
    </div>
  );
}
