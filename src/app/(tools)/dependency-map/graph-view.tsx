"use client";

import { useMemo, type ReactNode } from "react";
import { SlideX } from "@/components/shared/slide-x";
import { ChartFigure } from "@/components/shared/chart-card";
import { draftBox, draftHead, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import type { DependencyEdge, DependencyNode, ISODateString } from "@/lib/stores/workspace-types";
import { DEPENDENCY_STATUS_LABEL, edgeStatus, isOverdue } from "@/lib/dependencies/edges";
import type { ChartTable } from "@/lib/charts/chart-text";
import { NO_VALUE, cutToWidth, plural } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import { dayLabel } from "./format";
import { isBlocking, layoutGraph } from "./graph";
import { StateMark, type LinkState } from "./map-art";
import { NODE_H, NODE_W, cardAt, graphSize, routeEdges } from "./routes";

/** Room for a name inside a node box. */
const LABEL_W = NODE_W - 20;
/** Past this many lines or cards the pen turns into a plain ruler. */
const DRAWN = 60;

/** Theme tokens only, so the graph follows dark, light and high contrast. */
const STROKE: Record<LinkState, string> = {
  open: "stroke-accent",
  "at-risk": "stroke-warning",
  overdue: "stroke-danger",
  resolved: "stroke-sub opacity-50",
};
const FILL: Record<LinkState, string> = {
  open: "fill-accent",
  "at-risk": "fill-warning",
  overdue: "fill-danger",
  resolved: "fill-sub opacity-50",
};

/** The state a dependency is drawn in. */
export function stateOf(e: DependencyEdge, today: ISODateString): LinkState {
  const s = edgeStatus(e);
  if (s === "resolved") return "resolved";
  if (isOverdue(e, today)) return "overdue";
  return s === "at-risk" ? "at-risk" : "open";
}

/** Paints that say nothing about a link's state. */
const TEAM_PAINT = ["info", "wood", "plum", "moss", "accent3", "accent2"] as const;

/** Each team's colour, in the order the teams come up; a colour comes back after the sixth. */
export function teamPaints(nodes: readonly DependencyNode[]): Map<string, InkTone> {
  const out = new Map<string, InkTone>();
  for (const { team } of nodes)
    if (team && !out.has(team)) out.set(team, TEAM_PAINT[out.size % TEAM_PAINT.length]);
  return out;
}

/** The edges as rows, for the figure's "View as table". */
export function graphTable(
  nodes: readonly DependencyNode[],
  edges: readonly DependencyEdge[],
  today: ISODateString
): ChartTable {
  const label = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;
  return {
    caption: "Dependencies on the map",
    columns: ["From", "Type", "To", "Status", "Due"],
    rows: edges.map((e) => [
      label(e.from),
      e.kind,
      label(e.to),
      `${DEPENDENCY_STATUS_LABEL[edgeStatus(e)]}${isOverdue(e, today) ? ", overdue" : ""}`,
      e.due ? dayLabel(e.due, true) : NO_VALUE,
    ]),
  };
}

/** A card's edge, its outline (heavy on the longest chain) and the marker's stroke round it. */
function cardPaths(seed: number, drawn: boolean, onChain: boolean) {
  const edge = draftBox(0, 0, NODE_W, NODE_H, { seed, r: 5, bow: 0.7 });
  return {
    edge,
    pen: drawn ? nib(edge, onChain ? 2.8 : 1.7, seed) : null,
    halo: onChain
      ? draftBox(-8, -8, NODE_W + 16, NODE_H + 16, { seed: seed + 80, r: 13, bow: 1 })
      : "",
  };
}

/** The team's strip, along the foot of the card. */
const STRIP = `M1 27L${NODE_W - 1} 27L${NODE_W - 1} ${NODE_H - 5}Q${NODE_W - 1} ${NODE_H - 1} ${NODE_W - 5} ${NODE_H - 1}L5 ${NODE_H - 1}Q1 ${NODE_H - 1} 1 ${NODE_H - 5}Z`;

/**
 * The map as a layered picture: a card for each node with its team on a
 * painted strip, providers on the left, the work that waits on them to the
 * right, arrows in the colour of their status (red overdue, amber at risk,
 * faded when resolved) with its mark on them, and dashed for "informs". The
 * longest chain is gone over with a marker and its cards are outlined.
 *
 * The lists below stay the accessible way to read and edit the map; the
 * figure carries a one-sentence summary and the same edges as a table, and
 * the SVG itself is hidden from assistive tech (ChartFigure does that).
 */
export function DependencyGraph({
  nodes,
  edges,
  today,
  critical,
  chain,
}: {
  nodes: readonly DependencyNode[];
  /** Clean edges only (both ends on the map). */
  edges: readonly DependencyEdge[];
  today: ISODateString;
  /** Node ids on the longest chain. */
  critical: ReadonlySet<string>;
  /** Edge ids on it. */
  chain?: ReadonlySet<string>;
}) {
  const layout = useMemo(() => layoutGraph(nodes, edges), [nodes, edges]);
  const { width, height } = graphSize(layout);
  const drawn = edges.length <= DRAWN && nodes.length <= DRAWN;
  const links = useMemo(
    () =>
      routeEdges(layout, edges).map((r, i) => {
        const state = stateOf(r.edge, today);
        const w = state === "overdue" ? 2.8 : r.edge.kind === "blocks" ? 2.3 : 1.9;
        const head = draftHead(r.tip[0], r.tip[1], r.angle, 9, i + 1);
        const dashed = r.edge.kind === "informs";
        return {
          ...r,
          state,
          w,
          head: drawn ? nib(head, w, i + 1) : head,
          line: drawn && !dashed ? nib(r.d, w, i + 1) : null,
          dashed,
        };
      }),
    [layout, edges, today, drawn]
  );
  const cards = useMemo(() => {
    const paints = teamPaints(nodes);
    return nodes.map((n, i) => ({
      n,
      ...cardAt(layout, n.id),
      paint: n.team ? paints.get(n.team) : undefined,
      onChain: critical.has(n.id),
      paths: cardPaths(i + 1, drawn, critical.has(n.id)),
    }));
  }, [nodes, layout, drawn, critical]);

  const blocking = edges.filter(isBlocking).length;
  const summary =
    edges.length === 0
      ? `${plural(nodes.length, "node")}, no dependencies drawn yet.`
      : `${plural(nodes.length, "node")} in ${plural(layout.columns.length, "column")}, ${plural(blocking, "blocking link")}${
          edges.length > blocking ? ` and ${edges.length - blocking} informs` : ""
        }. Arrows run from the side that delivers to the side that waits.`;

  return (
    <ChartFigure label="Dependency graph" summary={summary} table={graphTable(nodes, edges, today)}>
      <SlideX>
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block">
          {/* One stroke of the marker: the shapes share one coat, so none of it shows twice. */}
          <g className="ink-tint ink-fill-warning" style={{ opacity: 0.34 }}>
            {links.map(
              (l) => chain?.has(l.edge.id) && l.band && <path key={l.edge.id} d={l.band} />
            )}
            {cards.map(
              ({ n, x, y, onChain, paths }) =>
                onChain && <path key={n.id} d={paths.halo} transform={`translate(${x} ${y})`} />
            )}
          </g>

          {links.map((l) => (
            <g key={l.edge.id}>
              {l.line ? (
                <path className={FILL[l.state]} d={l.line} />
              ) : (
                <path
                  className={cn("ink-rule", STROKE[l.state])}
                  d={l.d}
                  strokeWidth={l.w}
                  strokeDasharray={l.dashed ? "4.5 5.5" : undefined}
                />
              )}
              <path
                className={drawn ? FILL[l.state] : cn("ink-rule", STROKE[l.state])}
                d={l.head}
                strokeWidth={drawn ? undefined : l.w}
              />
            </g>
          ))}

          {cards.map(({ n, x, y, paint, onChain, paths }) => (
            <g key={n.id} transform={`translate(${x},${y})`}>
              <path className="ink-shade" d={paths.edge} transform="translate(2.5 2.5)" />
              <path className="ink-paint ink-fill-paper" d={paths.edge} />
              {paint && (
                <path
                  className={cn("ink-tint", PAINT_CLASS[paint])}
                  d={STRIP}
                  style={{ opacity: 0.28 }}
                />
              )}
              {n.team && (
                <path
                  className="ink-rule ink-tone-sub"
                  d={`M1 27L${NODE_W - 1} 27`}
                  strokeWidth={1}
                />
              )}
              {paths.pen ? (
                <path className={onChain ? "fill-warning" : "ink-fill-ink"} d={paths.pen} />
              ) : (
                <path
                  className={cn("ink-rule", onChain ? "stroke-warning" : "ink-tone-ink")}
                  d={paths.edge}
                  strokeWidth={onChain ? 2.4 : 1.4}
                />
              )}
              <text
                x={10}
                y={n.team ? 14.5 : NODE_H / 2}
                dominantBaseline="central"
                fontSize={12}
                fontWeight={600}
                className="fill-text"
              >
                {cutToWidth(n.label, LABEL_W)}
              </text>
              {n.team && (
                <text x={10} y={37.5} dominantBaseline="central" fontSize={12} className="fill-sub">
                  {cutToWidth(n.team, LABEL_W)}
                </text>
              )}
            </g>
          ))}

          {/* Last, so no card and no other line covers a mark. */}
          {links.map(
            (l) =>
              l.state !== "open" && (
                <g key={l.edge.id} transform={`translate(${r1(l.mark[0])} ${r1(l.mark[1])})`}>
                  {/* A flag stands on its line, the others lie on it. */}
                  <g transform={l.state === "overdue" ? "translate(2 -8.6)" : undefined}>
                    <StateMark state={l.state} />
                  </g>
                </g>
              )
          )}
        </svg>
      </SlideX>
      <GraphKey />
    </ChartFigure>
  );
}

const PAINT_CLASS: Record<InkTone, string> = {
  ink: "ink-fill-ink",
  sub: "ink-fill-sub",
  paper: "ink-fill-paper",
  accent: "ink-fill-accent",
  accent2: "ink-fill-accent2",
  accent3: "ink-fill-accent3",
  success: "ink-fill-success",
  warning: "ink-fill-warning",
  danger: "ink-fill-danger",
  info: "ink-fill-info",
  moss: "ink-fill-moss",
  wood: "ink-fill-wood",
  plum: "ink-fill-plum",
};

/* ── The key ──────────────────────────────────────────────────────────── */

const SHAFT = "M1 11Q12 9.9 28 11";
const TIP = draftHead(30, 11, 0.05, 8, 2);
const KEY_LINE = nib(SHAFT, 2.2, 3);
const KEY_HEAD = nib(TIP, 2.1, 4);
const KEY_CARD = draftBox(4, 4, 24, 14, { seed: 6, r: 3 });
const KEY_CARD_LINE = nib(KEY_CARD, 2.4, 3);
const KEY_HALO = draftBox(0, 0, 32, 22, { seed: 8, r: 6 });

/** An arrow as the graph draws it, short. */
function KeyArrow({ state, dashed = false }: { state: LinkState; dashed?: boolean }) {
  return (
    <>
      {dashed ? (
        <path
          className={cn("ink-rule", STROKE[state])}
          d={SHAFT}
          strokeWidth={2}
          strokeDasharray="4 4.5"
        />
      ) : (
        <path className={FILL[state]} d={KEY_LINE} />
      )}
      <path className={FILL[state]} d={KEY_HEAD} />
      {state !== "open" && (
        <g
          transform={
            state === "overdue" ? "translate(15 4.8) scale(.8)" : "translate(13.6 11) scale(.8)"
          }
        >
          <StateMark state={state} />
        </g>
      )}
    </>
  );
}

const KEY: readonly { words: string; sample: ReactNode }[] = [
  { words: "Solid: blocks or needs", sample: <KeyArrow state="open" /> },
  { words: "Dashed: informs", sample: <KeyArrow state="open" dashed /> },
  { words: "Red: overdue", sample: <KeyArrow state="overdue" /> },
  { words: "Amber: at risk", sample: <KeyArrow state="at-risk" /> },
  { words: "Faded: resolved", sample: <KeyArrow state="resolved" /> },
  {
    words: "Outlined: on the longest chain",
    sample: (
      <>
        <path className="ink-tint ink-fill-warning" d={KEY_HALO} style={{ opacity: 0.34 }} />
        <path className="ink-paint ink-fill-paper" d={KEY_CARD} />
        <path className="fill-warning" d={KEY_CARD_LINE} />
      </>
    ),
  },
];

/** What each line and outline stands for: the graph's own marks, each beside its words. */
function GraphKey() {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-sub">
      {KEY.map(({ words, sample }, i) => (
        <span key={words} className="inline-flex items-center gap-2">
          <svg
            viewBox="0 0 32 22"
            className="h-[22px] w-8 shrink-0 overflow-visible"
            aria-hidden="true"
            focusable="false"
          >
            {sample}
          </svg>
          {words}
          {i < KEY.length - 1 && <span className="sr-only"> · </span>}
        </span>
      ))}
    </p>
  );
}
