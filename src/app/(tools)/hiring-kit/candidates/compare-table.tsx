"use client";

import { useMemo } from "react";
import { Meter } from "@/components/ink/meter";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import {
  compareRows,
  meanText,
  weightedText,
  type CompareRow,
} from "@/lib/hiring/candidates/debrief";
import type { HiringCandidate } from "@/lib/hiring/candidates/model";
import type { HiringPlan } from "@/lib/stores/workspace-types";

const NOT_SCORED = "Not scored";

/**
 * Compare's hint, true at every width: it names the rows as compareRows
 * picks them, and sorting without naming a control (a phone has a "Sort
 * by" select in place of column headings).
 */
export const COMPARE_HINT =
  "Candidates whose debrief has opened or who have a decision: the panel's mean for each competency. Sort by any column.";

/** Under the hint, only while some average rests on much less of the plan than another. */
export const COMPARE_THIN_LINE =
  "When you sort by weighted evidence, candidates scored on much less of the plan than others come last: their average leaves more of it out.";

/** A mean out of 4, in the one colour every candidate has; a dashed line when there is none. */
function OutOfFour({ value }: { value: number | null }) {
  return (
    <span className="ml-auto mt-1 block w-20" aria-hidden="true">
      {value === null ? (
        <span className="block border-b-2 border-dashed border-border" />
      ) : (
        <Meter value={value} max={4} places={4} fill="bg-info" small />
      )}
    </span>
  );
}

/**
 * Compare: the plan's candidates whose debrief has opened or who have a
 * decision, with the panel mean per competency (its weight in the heading)
 * and the weighted evidence: how much of the plan it rests on when that
 * isn't all, and any low score on a weight-3 competency it averages away.
 * Rows stay in the order the candidates were added until a column is
 * chosen to sort (aria-sort); nothing labels a rank.
 */
export function CompareTable({
  plan,
  candidates,
}: {
  plan: HiringPlan;
  candidates: readonly HiringCandidate[];
}) {
  const rows = useMemo(() => compareRows(candidates, plan), [candidates, plan]);
  const columns = useMemo<DataTableColumn<CompareRow>[]>(
    () => [
      {
        key: "candidate",
        header: "Candidate",
        primary: true,
        cell: (r) => r.candidate.label,
        sortValue: (r) => r.candidate.label,
      },
      ...plan.competencies.map(
        (c): DataTableColumn<CompareRow> => ({
          key: `c-${c.id}`,
          header: `${c.name} (weight ${c.weight})`,
          align: "right",
          cell: (r) => {
            const v = r.panel[c.id];
            return (
              <>
                {v === null || v === undefined ? NOT_SCORED : meanText(v)}
                <OutOfFour value={v ?? null} />
              </>
            );
          },
          sortValue: (r) => r.panel[c.id] ?? null,
        })
      ),
      {
        key: "weighted",
        header: "Weighted evidence",
        align: "right",
        cell: (r) => (
          <>
            {weightedText(r.weighted) || NOT_SCORED}
            <OutOfFour value={r.weighted.value} />
            {r.low.map((c) => (
              <span key={c.id} className="block text-xs text-text">
                Low on {c.name} (weight {c.weight}): {meanText(c.mean)}
              </span>
            ))}
          </>
        ),
        sortValue: (r) => (r.thin ? null : r.weighted.value),
      },
    ],
    [plan.competencies]
  );
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="hiring-compare" className="min-w-0 space-y-2">
      <h3 id="hiring-compare" className="font-display text-base text-text">
        Compare
      </h3>
      <p className="text-sm text-sub">{COMPARE_HINT}</p>
      {rows.some((r) => r.thin && r.weighted.value !== null) && (
        <p className="text-sm text-sub">{COMPARE_THIN_LINE}</p>
      )}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.candidate.id}
        caption={`Compare candidates for ${plan.role}`}
      />
    </section>
  );
}
