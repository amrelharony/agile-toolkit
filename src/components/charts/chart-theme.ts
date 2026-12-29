export const chartTheme = {
  // Theme variables (globals.css) with the comic's values as fallbacks, so
  // PNG exports — which render the SVG outside the page's CSS — still get a
  // colour. The names are the old palette's; each token keeps a distinct hue.
  colors: {
    cyan: "var(--chart-1, #1958b3)",
    magenta: "var(--chart-2, #b0306f)",
    green: "var(--chart-3, #2e7a3a)",
    amber: "var(--chart-4, #96600f)",
    purple: "var(--chart-5, #5d4a9c)",
    red: "var(--danger, #9c1c2e)",
    blue: "var(--info, #174f9c)",
  },
  background: "var(--bg, #f7f1e6)",
  cardBackground: "var(--surface, #fdf9f0)",
  // The quieter line: grids in full ink would fight the series.
  gridColor: "var(--rule, #d8cfbf)",
  axisColor: "var(--sub, #574e44)",
  tooltipStyle: {
    backgroundColor: "var(--surface, #fdf9f0)",
    border: "1.5px solid var(--border, #2b2622)",
    borderRadius: "6px",
    color: "var(--text, #1d1a18)",
    fontFamily: "var(--font-mono, monospace)",
    fontSize: "12px",
  },
  legendStyle: {
    // As wide as the chart, not the room between its side margins: with a
    // negative left margin the keys ran up to the card's edge on a phone.
    left: 0,
    width: "100%",
    color: "var(--sub, #574e44)",
    fontSize: "12px",
    fontFamily: "var(--font-inter, sans-serif)",
  },
};

const axisText = { fill: chartTheme.axisColor, fontSize: 12 };

/**
 * The axis the marks stand on: one quiet line and its names, no tick marks. The names keep
 * clear of the "0" beside them.
 */
export const baseAxis = {
  tick: axisText,
  tickMargin: 6,
  axisLine: { stroke: chartTheme.gridColor },
  tickLine: false,
} as const;

/** A figure as the page beside the chart writes it: "40,000". */
export const figure = (value: unknown): string =>
  typeof value === "number" && Math.abs(value) >= 1000
    ? value.toLocaleString("en-US")
    : String(value ?? "");

/** The axis a value is read from: its figures alone, for the ruled grid draws its lines. */
export const valueAxis = {
  tick: axisText,
  axisLine: false,
  tickLine: false,
  tickFormatter: figure,
} as const;

/**
 * A radar's scale, up its top spoke: on any other the figures lie on their side.
 * The name over that spoke stands 5 px clear of the last one.
 */
export const radarScale = {
  angle: 90,
  tick: axisText,
  stroke: chartTheme.gridColor,
} as const;

/**
 * Words inside the plot ("WIP limit 5"), in a halo of the card, so a line that
 * runs behind them never strikes them out: spread into a marker's `label`.
 */
export const onPlot = {
  fontSize: 12,
  stroke: "var(--card, #ffffff)",
  strokeWidth: 3,
  strokeLinejoin: "round",
  paintOrder: "stroke",
} as const;

/** The tooltip of a chart of typed names: no wider than a phone's chart, whatever the name. */
export const nameTooltipStyle = {
  ...chartTheme.tooltipStyle,
  maxWidth: 190,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
} as const;

/**
 * What every `Legend` takes: the shared look, and its keys in the order the series
 * are drawn. Left to itself Recharts sorts them by name, so severities read
 * Critical, High, Low, Medium.
 */
export const chartLegend = { wrapperStyle: chartTheme.legendStyle, itemSorter: null };

/** The same for a `Tooltip` that lists more than one series: its `itemSorter`. */
export const asDrawn = () => 0;

export const CHART_COLORS = [
  "var(--chart-1, #1958b3)",
  "var(--chart-2, #b0306f)",
  "var(--chart-3, #2e7a3a)",
  "var(--chart-4, #96600f)",
  "var(--chart-5, #5d4a9c)",
  "var(--danger, #9c1c2e)",
  "var(--info, #174f9c)",
];
