"use client";

/**
 * The four key value areas' progress as a compass rose on an angular web (a
 * diamond, so it doesn't read as Psych Safety's round radar), theme colours
 * only. An area that isn't measured is an empty point in dashes, labelled "not
 * measured"; ChartFigure gives a summary and a table.
 *
 * The side labels grow outwards from their spokes, a line per word group
 * with "not measured" on a line of its own, so Unrealized Value and
 * Ability to Innovate never run into each other or past the edge.
 */

import { ChartFigure } from "@/components/shared/chart-card";
import { EBM_VALUE_AREAS, type EbmValueArea } from "@/lib/stores/workspace-types";
import { AREA_LABEL, AREA_PROGRESS_BASIS, scoreText } from "@/lib/ebm/model";
import { draftWeb } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import styles from "./radar.module.css";
import { Rose, type AreaScores } from "./rose";

/** The drawing's box and the diamond in it, in viewBox units. */
export const RADAR_BOX = { width: 356, height: 284, cx: 178, cy: 142, radius: 85 } as const;
/** The labels' font size and line height, in viewBox units; a wide page sets them smaller (radar.module.css). */
export const RADAR_FONT = 12;
const LINE = 14;
const GAP = 6;
const { width: WIDTH, height: HEIGHT, cx: CX, cy: CY, radius: RADIUS } = RADAR_BOX;

/** The web, ruled by hand once; the scores on it are plotted exactly. */
const WEB = draftWeb(CX, CY, RADIUS, EBM_VALUE_AREAS.length, [0.25, 0.5, 0.75, 1]);

export interface RadarLabel {
  x: number;
  /** The first line's baseline. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: string[];
}

/**
 * Axis `i`'s label: above the top spoke and below the bottom one on one
 * line, centred; beside the right spoke growing right and the left spoke
 * growing left, the area's name on two lines and "not measured", or the
 * score, on a third, centred on the spoke.
 */
export function radarLabel(i: number, area: EbmValueArea, measured: boolean): RadarLabel {
  const name = AREA_LABEL[area];
  if (i % 2 === 0) {
    return {
      x: CX,
      y: i === 0 ? CY - RADIUS - (measured ? 27 : 9) : CY + RADIUS + 18,
      anchor: "middle",
      lines: [measured ? name : `${name}: not measured`],
    };
  }
  const words = name.split(" ");
  const last = words.pop() ?? name;
  const lines = [words.join(" "), last, ...(measured ? [] : ["not measured"])].filter(Boolean);
  const right = i === 1;
  return {
    x: right ? CX + RADIUS + GAP : CX - RADIUS - GAP,
    y: CY - LINE + 3,
    anchor: right ? "start" : "end",
    lines,
  };
}

export function EbmRadar({ scores, className }: { scores: AreaScores; className?: string }) {
  const measured = EBM_VALUE_AREAS.filter((a) => scores[a] !== undefined);
  const summary =
    measured.length === 0
      ? "No area is measured yet: add a measure with a reading and a target."
      : EBM_VALUE_AREAS.map((a) => `${AREA_LABEL[a]} ${scoreText(scores[a])}`).join(", ") +
        `. Area progress is a guide, not a grade: each is an ${AREA_PROGRESS_BASIS}.`;
  return (
    <ChartFigure
      label="Area progress"
      summary={summary}
      table={{
        columns: ["Key value area", "Area progress"],
        rows: EBM_VALUE_AREAS.map((a) => [AREA_LABEL[a], scoreText(scores[a])]),
      }}
      plotClassName={styles.box}
    >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={cn("mx-auto h-auto w-full max-w-[35rem]", className)}
        aria-hidden="true"
      >
        <path className="ink-rule" d={WEB.web} stroke="var(--rule)" strokeWidth={1.25} />
        <path className="ink-rule" d={WEB.rim} stroke="var(--border)" strokeWidth={1.25} />
        <Rose cx={CX} cy={CY} r={RADIUS} scores={scores} />
        {EBM_VALUE_AREAS.map((a, i) => {
          const score = scores[a];
          const label = radarLabel(i, a, score !== undefined);
          // The score on its own line under the name.
          const y = label.y + (label.lines.length - 1) * LINE + (i % 2 ? 17 : 18);
          return (
            <g key={a}>
              <text
                x={label.x}
                y={label.y}
                fontSize={RADAR_FONT}
                fill="var(--sub)"
                textAnchor={label.anchor}
                className={cn("font-data", styles.name)}
                data-area={a}
              >
                {label.lines.map((line, k) => (
                  <tspan key={line} x={label.x} dy={k === 0 ? 0 : LINE}>
                    {line}
                  </tspan>
                ))}
              </text>
              {score !== undefined && (
                <text
                  x={label.x}
                  y={y}
                  fontSize={15}
                  fill="var(--text)"
                  textAnchor={label.anchor}
                  className={cn("font-data font-semibold", styles.score)}
                >
                  {scoreText(score)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </ChartFigure>
  );
}
