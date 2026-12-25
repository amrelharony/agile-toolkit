"use client";

/**
 * The team map as a picture: one lane per type that has teams (then "No
 * type yet"), each team a box, and a line for each link that hasn't ended:
 * solid for collaborating, dashed with an arrow from the team that offers
 * to the team that uses it for "as a service", dotted for facilitating
 * (planned links fainter). A line goes round the other teams' boxes. Our
 * own drawing, not the book's shapes. It sits in a ChartFigure whose text
 * alternative is a table (From, Mode, To, Until, Status), and scales
 * through its viewBox, so a phone never scrolls sideways; below `sm` it
 * lays out two boxes a row (about 320 units wide), so the names and lane
 * labels stay near their own size rather than shrinking to about 7 px.
 * Loaded on first use (next/dynamic).
 */

import { useId } from "react";
import { ChartFigure } from "@/components/shared/chart-card";
import { useMediaQuery } from "@/hooks/use-media-query";
import { NO_VALUE } from "@/lib/charts/chart-text";
import type { OrgTeam, TeamInteraction } from "@/lib/stores/workspace-types";
import { TEAM_MODE_INFO, TEAM_STATUS_LABEL } from "@/lib/team-topologies/labels";
import { MAP_PER_ROW_NARROW, dayText, layoutTopology } from "@/lib/team-topologies/model";

/** Below Tailwind's sm: two boxes a row, so the picture keeps its text near its own size. */
export const MAP_NARROW_QUERY = "(max-width: 639px)";

const DASH: Record<TeamInteraction["mode"], string | undefined> = {
  collaboration: undefined,
  "x-as-a-service": "8 5",
  facilitating: "2 5",
};

/** About how many characters of a name fit one line of a box. */
const LINE_CHARS = 18;

/** `text` cut to `max` characters, with "…" when it was longer. */
const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * A box's name as one line, or two when it is too long for one (split
 * between words), so "Engineering Enablement" reads whole rather than
 * "Engineering Enabl…". Only what still doesn't fit is cut.
 */
export function boxLines(name: string, max = LINE_CHARS): string[] {
  const text = name.replace(/\s+/g, " ").trim();
  if (text.length <= max) return [text];
  const words = text.split(" ");
  let first = "";
  let i = 0;
  while (i < words.length && (first ? `${first} ${words[i]}` : words[i]).length <= max) {
    first = first ? `${first} ${words[i]}` : words[i];
    i += 1;
  }
  // One word longer than a line: cut it, as before.
  if (!first) return [cut(text, max)];
  return [first, cut(words.slice(i).join(" "), max)];
}

export function TeamMap({
  teams,
  links,
}: {
  teams: readonly OrgTeam[];
  links: readonly TeamInteraction[];
}) {
  const uid = useId().replace(/:/g, "");
  const narrow = useMediaQuery(MAP_NARROW_QUERY);
  const layout = layoutTopology(teams, links, narrow ? { perRow: MAP_PER_ROW_NARROW } : {});
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const live = links.filter((l) => l.status !== "ended");
  const lanes = layout.lanes.map((l) => l.label.toLowerCase());
  const summary =
    teams.length === 0
      ? "No teams on the map yet."
      : `${teams.length} ${teams.length === 1 ? "team" : "teams"} in ${lanes.length} ${lanes.length === 1 ? "lane" : "lanes"}, with ${live.length} ${live.length === 1 ? "link" : "links"} that haven't ended.`;
  const table = {
    columns: ["From", "Mode", "To", "Until", "Status"],
    caption: "How teams work together",
    rows: links.map((l) => [
      nameOf(l.from),
      TEAM_MODE_INFO[l.mode].label,
      nameOf(l.to),
      l.until && TEAM_MODE_INFO[l.mode].ends ? dayText(l.until) : NO_VALUE,
      TEAM_STATUS_LABEL[l.status],
    ]),
  };

  return (
    <ChartFigure label="Team map" summary={summary} table={table} className="min-w-0">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        // Never wider than about its own size: on a wide screen the boxes'
        // names stay near 14 px instead of growing to twice that.
        className="mx-auto h-auto w-full max-w-2xl"
        role="img"
        aria-label="Team map"
      >
        <defs>
          <marker
            id={`${uid}-arrow`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" className="fill-sub" />
          </marker>
        </defs>
        {layout.lanes.map((lane) => (
          <g key={lane.id}>
            <rect
              x={4}
              y={lane.y - 4}
              width={layout.width - 8}
              height={lane.height + 8}
              rx={10}
              className="fill-card stroke-border"
              strokeWidth={1}
            />
          </g>
        ))}
        {layout.edges.map((e) => (
          <polyline
            key={e.id}
            points={e.points.map((p) => p.join(",")).join(" ")}
            fill="none"
            strokeLinejoin="round"
            className="stroke-text"
            strokeWidth={2}
            strokeDasharray={DASH[e.mode]}
            strokeOpacity={e.status === "planned" ? 0.4 : 0.85}
            markerEnd={e.mode === "x-as-a-service" ? `url(#${uid}-arrow)` : undefined}
          />
        ))}
        {/* Over the lines, with a halo of the lane's colour, so a link that
            crosses a lane's name never runs through its letters. */}
        {layout.lanes.map((lane) => (
          <text
            key={lane.id}
            x={14}
            y={lane.y + 14}
            className="fill-sub stroke-card"
            fontSize={13}
            fontWeight={600}
            strokeWidth={5}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {lane.label}
          </text>
        ))}
        {layout.nodes.map((n) => (
          <g key={n.id}>
            <rect
              x={n.x}
              y={n.y}
              width={layout.nodeW}
              height={layout.nodeH}
              rx={8}
              className="fill-bg stroke-accent"
              strokeWidth={1.5}
            />
            <BoxName name={n.name} x={n.x + layout.nodeW / 2} y={n.y + layout.nodeH / 2} />
          </g>
        ))}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub" aria-label="Key">
        <li>Solid line: collaborating</li>
        <li>Dashed line with an arrow: as a service, towards the team that uses it</li>
        <li>Dotted line: facilitating</li>
      </ul>
    </ChartFigure>
  );
}

/** A box's name, centred on (x, y): one line at 14, or two at 13. */
function BoxName({ name, x, y }: { name: string; x: number; y: number }) {
  const lines = boxLines(name);
  if (lines.length === 1) {
    return (
      <text x={x} y={y + 5} textAnchor="middle" className="fill-text" fontSize={14}>
        {lines[0]}
      </text>
    );
  }
  return (
    <text x={x} y={y - 4} textAnchor="middle" className="fill-text" fontSize={13}>
      <tspan x={x}>{lines[0]}</tspan>
      <tspan x={x} dy={15}>
        {lines[1]}
      </tspan>
    </text>
  );
}
