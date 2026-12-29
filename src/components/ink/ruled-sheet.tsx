import { memo } from "react";
import { draftBox, draftLine } from "@/lib/ink/draft";

/** One cell of the sheet, in the drawing's own units; the page stretches it to the real one. */
const CELL = 100;

/** The lines between the cells, and the one round them. */
function rule(rows: number, columns: number): { lines: string; edge: string } {
  const [w, h] = [columns * CELL, rows * CELL];
  let lines = "";
  for (let c = 1; c < columns; c++)
    lines += draftLine(c * CELL, 0, c * CELL, h, { seed: c + 2, bow: 1.5 });
  for (let r = 1; r < rows; r++)
    lines += draftLine(0, r * CELL, w, r * CELL, { seed: r + 20, bow: 4 });
  return { lines, edge: draftBox(0, 0, w, h, { seed: 5, r: 8, bow: 3 }) };
}

/**
 * The ruled sheet a table of counts lies on. It hangs in the table's first cell
 * (which is `relative`) and is as many cells wide and high as the table, so the
 * rows are all of one height and the columns of one width. Give the wrapper
 * `pb-0.5 pr-0.5`: room for the outline.
 */
export const RuledSheet = memo(function RuledSheet({
  rows,
  columns,
}: {
  rows: number;
  columns: number;
}) {
  const { lines, edge } = rule(rows, columns);
  return (
    <svg
      viewBox={`0 0 ${columns * CELL} ${rows * CELL}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute left-0 top-0 z-[1] max-w-none overflow-visible"
      style={{ width: `${columns * 100}%`, height: `${rows * 100}%` }}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-sub"
        d={lines}
        strokeWidth={1.25}
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="ink-rule ink-tone-ink"
        d={edge}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
});
