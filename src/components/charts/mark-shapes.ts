/**
 * The size and shape of a chart's marks (DNA-SPEC §9), as plain values: a page
 * that loads Recharts only when its chart draws (`lazy-chart.tsx`) takes them from
 * here, for `marks.tsx` brings the library with it. Colour stays the caller's.
 */

type Corners = [number, number, number, number];

/** Bars that stand on the axis. A histogram's fill their bins instead. */
export const columnMark = { maxBarSize: 28, radius: [4, 4, 0, 0] as Corners };
/** Bars that lie on their side. */
export const barMark = { maxBarSize: 24, radius: [0, 4, 4, 0] as Corners };

/**
 * A point on a line: 8 px of the line's own colour in a ring of paper, so two
 * that touch still read as two. Give it to `dot`; a series with a point a day
 * for months takes `false`.
 */
export function dotMark(color: string) {
  return {
    r: 5,
    fill: color,
    // An area hands its own paleness down to its points.
    fillOpacity: 1,
    stroke: "var(--card, #ffffff)",
    strokeWidth: 2,
    // A dashed line would dash the ring too.
    strokeDasharray: "",
  };
}
