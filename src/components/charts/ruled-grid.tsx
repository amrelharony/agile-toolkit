import { draftLine } from "@/lib/ink/draft";
import { chartTheme } from "./chart-theme";

interface RuledProps {
  x1?: number | string;
  y1?: number | string;
  x2?: number | string;
  y2?: number | string;
  index?: number;
}

/** One line of a chart's grid, ruled by hand: its ends on the value, its middle within half a pixel of it. */
function RuledLine({ x1 = 0, y1 = 0, x2 = 0, y2 = 0, index = 0 }: RuledProps) {
  return (
    <path
      d={draftLine(Number(x1), Number(y1), Number(x2), Number(y2), { seed: index + 3, bow: 0.7 })}
      fill="none"
      stroke={chartTheme.gridColor}
      strokeLinecap="round"
    />
  );
}

/**
 * The lines behind a chart (DNA-SPEC §9), spread into Recharts' CartesianGrid.
 * They cross the way the value is read, and only that way: rows behind bars and
 * lines, columns behind bars that lie down, both where a point has two values.
 */
export const ruledRows = { horizontal: RuledLine, vertical: false } as const;
export const ruledColumns = { horizontal: false, vertical: RuledLine } as const;
export const ruledNet = { horizontal: RuledLine, vertical: RuledLine } as const;
