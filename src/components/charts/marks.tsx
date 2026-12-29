"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  type SVGProps,
} from "react";
import {
  DefaultLegendContent,
  LabelList,
  usePlotArea,
  useXAxisDomain,
  useYAxisDomain,
  type DefaultLegendContentProps,
} from "recharts";
import { textWidth } from "@/lib/charts/chart-text";
import { figure } from "./chart-theme";
import { barMark, columnMark, dotMark } from "./mark-shapes";

/**
 * The marks every chart shares (DNA-SPEC §9): slim bars with a rounded end where
 * the value is and a square one on the axis, and points that stand clear of
 * their line. Colour stays the caller's: these say only size and shape.
 */

export { barMark, columnMark, dotMark };

/** The air between two bars of one group, for the chart's `barGap`. */
export const GROUP_GAP = 2;

/**
 * How wide each of `bars` side by side may be, with `places` groups along a plot
 * this long: a good quarter of every place stays empty, so the groups read as
 * groups however narrow the chart. Pure, for tests.
 */
export function groupedBarSize(
  length: number | undefined,
  places: number,
  bars: number
): number | undefined {
  if (!length || places < 1 || bars < 1) return undefined;
  const room = (length / places) * 0.72 - GROUP_GAP * (bars - 1);
  return Math.max(2, Math.min(columnMark.maxBarSize, Math.floor(room / bars)));
}

/**
 * Bars that stand side by side for one name, kept together: `GROUP_GAP` apart
 * and centred on it. Capped on its own, each bar is centred in its share of the
 * place, and on a wide chart a pair stood as far apart as two strangers. Goes
 * inside the chart, round its `Bar`s; the chart takes `barGap={GROUP_GAP}`.
 */
export function BarGroup({
  places,
  bars,
  lying = false,
  children,
}: {
  /** How many names the axis has. */
  places: number;
  /** How many bars stand at each: a stack counts once. */
  bars: number;
  lying?: boolean;
  children: ReactNode;
}) {
  const plot = usePlotArea();
  const barSize = groupedBarSize(lying ? plot?.height : plot?.width, places, bars);
  return Children.map(children, (bar) =>
    isValidElement<{ barSize?: number }>(bar) ? cloneElement(bar, { barSize }) : bar
  );
}

/** The same point in a scatter, as its `shape`: it takes the colour of its `Scatter`. */
export function PointMark({ cx, cy, fill }: { cx?: number; cy?: number; fill?: string }) {
  if (cx === undefined || cy === undefined) return null;
  return <circle cx={cx} cy={cy} {...dotMark(fill ?? "var(--chart-1, #1958b3)")} />;
}

/**
 * A marker's line where it crosses bars: in a halo of paper, so it shows on them
 * whatever their colour. For the `shape` of a `ReferenceLine`.
 */
export function HaloLine({
  x1,
  y1,
  x2,
  y2,
  stroke,
  strokeWidth = 1,
  strokeDasharray,
}: SVGProps<SVGLineElement>): ReactElement<SVGElement> {
  const at = { x1, y1, x2, y2 };
  return (
    <g>
      <line {...at} stroke="var(--card, #ffffff)" strokeWidth={Number(strokeWidth) + 4} />
      <line
        {...at}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        className="recharts-reference-line-line"
      />
    </g>
  );
}

/** A pale bar in little, for a legend's key: the tint and its outline (the legend's 32-unit box). */
export function paleKey(color: string, opacity: number): ReactElement<SVGElement> {
  // Recharts types a legend's icon as an SVG element; it clones whatever is given.
  return (
    <path
      d="M1.5,5.5h29v21h-29z"
      fill={color}
      fillOpacity={opacity}
      stroke={color}
      strokeWidth={3}
      className="recharts-legend-icon"
    />
  ) as unknown as ReactElement<SVGElement>;
}

/**
 * Recharts' legend with the pale series' keys drawn pale: on its own it paints
 * every key solid, so two series of one colour got the same key. `pale` gives
 * the opacity by the series' name, or one for all (bands that lie on each
 * other). For `content` on a `Legend`.
 */
export function legendWithPale(pale: number | Readonly<Record<string, number>>) {
  return function PaleLegend(props: DefaultLegendContentProps) {
    const payload = (props.payload ?? []).map((entry) => {
      const opacity =
        typeof pale === "number" ? pale : entry.value === undefined ? undefined : pale[entry.value];
      return opacity === undefined || !entry.color
        ? entry
        : // Without its type: a "rect" is drawn before the icon is looked at.
          { ...entry, type: undefined, legendIcon: paleKey(entry.color, opacity) };
    });
    return <DefaultLegendContent {...props} payload={payload} />;
  };
}

/** Whether the widest figure stands clear of the next bar's, in a plot this wide. Pure, for tests. */
export function figuresFit(widest: string, plotWidth: number, bars: number): boolean {
  return !plotWidth || !bars || textWidth(widest) + 2 <= plotWidth / bars;
}

/**
 * The value at each bar's end, in the text's own ink: inside a `Bar` that has
 * the chart to itself. Leave about 20 px of margin above the plot, or 40 px to the
 * right of bars that lie down. Standing bars too close for their figures get none
 * at all, so no bar looks as if its own were missing: the axis, the tooltip and
 * the table still say them.
 */
export function BarValues({
  lying = false,
  format = figure,
  of,
  abreast = 1,
}: {
  lying?: boolean;
  format?: (value: number) => string;
  /** The row's field to print, when it isn't the one the bar is drawn from: a count over a share. */
  of?: string;
  /** How many standing bars with a figure share one column. */
  abreast?: number;
}) {
  const plot = usePlotArea();
  const columns = useXAxisDomain()?.length ?? 0;
  const ends = (useYAxisDomain() ?? []).filter((v): v is number => typeof v === "number");
  const widest = format(Math.max(0, ...ends.map(Math.abs)));
  if (!lying && !figuresFit(widest, plot?.width ?? 0, columns * abreast)) return null;
  return (
    <LabelList
      {...(of ? { dataKey: of } : {})}
      position={lying ? "right" : "top"}
      offset={6}
      fill="var(--text, #1d1a18)"
      fontSize={12}
      fontWeight={600}
      // A halo of the card, so a target line or a rule never strikes a figure out.
      stroke="var(--card, #ffffff)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
      formatter={
        ((v: unknown) => (typeof v === "number" ? format(v) : v)) as ComponentProps<
          typeof LabelList
        >["formatter"]
      }
    />
  );
}
