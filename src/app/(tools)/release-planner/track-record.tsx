"use client";

/**
 * "How past forecasts held up": the item forecast checked against the
 * team's own history (lib/sprints/forecast-record), with the look ahead to
 * check and every past forecast in a table.
 */

import { useMemo, useState } from "react";
import { History } from "lucide-react";
import { ChartDataTable } from "@/components/shared/chart-data-table";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SectionCard } from "@/components/shared/section-card";
import { ToggleGroup } from "@/components/ui/toggle-group";
import type { ThroughputPoint } from "@/lib/flow";
import {
  RECORD_WEEKS_AHEAD,
  blockLabel,
  defaultWeeksAhead,
  forecastRecord,
  recordText,
  weeksForRecord,
  type ForecastRecord,
} from "@/lib/sprints/forecast-record";
import { RecordChart } from "./planner-art";

const RESULT = { below: "Below Commit", commit: "Commit met", coin: "Both met" };

function recordRows(record: ForecastRecord): (string | number)[][] {
  return record.checks.map((c) => [
    blockLabel(c),
    c.p85,
    c.finished,
    c.p50,
    c.finished < c.p85 ? RESULT.below : c.finished < c.p50 ? RESULT.commit : RESULT.coin,
  ]);
}

const COLUMNS = ["Weeks", "Commit (P85)", "Finished", "Coin flip (P50)", "Result"];

export function TrackRecordCard({
  history,
  window,
}: {
  /** Every complete week on file, oldest first. */
  history: readonly ThroughputPoint[];
  /** Weeks each forecast reads; undefined for all of them (typed weeks). */
  window: number | undefined;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const ahead = picked ?? defaultWeeksAhead(history.length);
  const record = useMemo(
    () => forecastRecord(history, { ahead, window }),
    [history, ahead, window]
  );
  const need = weeksForRecord(ahead);
  return (
    <SectionCard title="How past forecasts held up" icon={History}>
      <div className="space-y-4" data-track-record>
        <p className="text-sm text-sub">
          For each stretch below, this forecast is made again from only the weeks before it, then
          compared with what was finished. It checks the pace, not items added to the scope.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true" className="text-xs font-medium text-sub">
            Weeks ahead
          </span>
          <ToggleGroup<string>
            label="Weeks ahead"
            size="sm"
            value={String(ahead)}
            onValueChange={(v) => setPicked(Number(v))}
            options={RECORD_WEEKS_AHEAD.map((w) => ({ value: String(w), label: String(w) }))}
          />
        </div>
        {record.verdict !== "too-few" ? (
          <p role="status" className="text-sm font-medium text-text" data-testid="record-verdict">
            {recordText(record)}
          </p>
        ) : history.length < need ? (
          <NotEnoughData
            have={history.length}
            need={need}
            unit={["week of throughput", "weeks of throughput"]}
            what={`whether forecasts ${ahead} ${ahead === 1 ? "week" : "weeks"} ahead hold up`}
          />
        ) : (
          <p role="status" className="text-sm text-sub">
            Too few of these weeks had finished work before them to make a forecast from.
          </p>
        )}
        {record.checks.length > 0 && <RecordChart checks={record.checks} />}
        {record.checks.length > 0 && (
          <ChartDataTable
            table={{
              columns: COLUMNS,
              rows: recordRows(record),
              caption: "Items forecast and finished, oldest first",
            }}
          />
        )}
      </div>
    </SectionCard>
  );
}

/** The record as Markdown for the forecast's export; empty until there is a verdict. */
export function recordMarkdown(history: readonly ThroughputPoint[], window?: number): string {
  const record = forecastRecord(history, { ahead: defaultWeeksAhead(history.length), window });
  if (record.verdict === "too-few") return "";
  return [
    "",
    `## How past forecasts held up (${record.ahead} ${record.ahead === 1 ? "week" : "weeks"} ahead)`,
    "",
    recordText(record),
    "",
    `| ${COLUMNS.join(" | ")} |`,
    "|---|---:|---:|---:|---|",
    ...recordRows(record).map((r) => `| ${r.join(" | ")} |`),
    "",
  ].join("\n");
}
