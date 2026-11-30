"use client";

/**
 * A round's statements, collapsed by default: each one's dimension, its
 * mean (after reverse scoring) and how many answered. A statement fewer
 * than the round's minimum answered says "Fewer than {minN} answered" and
 * shows no mean, so nobody's answer can be read off a thin count. The
 * table scrolls sideways on its own on a phone (`ChartDataTable`), never
 * the page.
 */

import { ChartDataTable } from "@/components/shared/chart-data-table";
import type { ChartTable } from "@/lib/charts/chart-text";
import { scoreText } from "@/lib/assessments/format";
import type { RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";

/** The statements as table rows: statement, dimension, mean, answers. */
export function itemTableOf(inst: AssessmentInstrument, score: RoundScore): ChartTable {
  const of = `of ${scoreText(score.range.max)}`;
  return {
    columns: ["Statement", "Dimension", "Mean", "Answers"],
    caption: "Each statement's mean",
    rows: inst.items.map((item) => {
      const s = score.items.find((i) => i.id === item.id);
      const dim = inst.dimensions.find((d) => d.id === item.dimension);
      return [
        item.reversed ? `${item.text} (scored the other way)` : item.text,
        dim?.label ?? "",
        s && s.mean !== null ? `${scoreText(s.mean)} ${of}` : `Fewer than ${score.minN} answered`,
        s?.responses ?? 0,
      ];
    }),
  };
}

export function ItemTable({
  instrument,
  score,
  className,
}: {
  instrument: AssessmentInstrument;
  score: RoundScore;
  className?: string;
}) {
  const table = itemTableOf(instrument, score);
  return (
    <details className={className} data-testid="assessment-item-table">
      <summary className="flex w-fit cursor-pointer select-none items-center gap-1 text-sm font-medium text-text hover:text-accent pointer-coarse:min-h-11">
        Each statement ({table.rows.length})
      </summary>
      <ChartDataTable table={table} className="mt-2" />
    </details>
  );
}
