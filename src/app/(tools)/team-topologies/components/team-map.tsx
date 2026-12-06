"use client";

/**
 * The team map as a picture: one lane per type that has teams (then "No
 * type yet"), each team a box, and a line for each link that hasn't ended:
 * solid for collaborating, dashed with an arrow from the team that offers
 * to the team that uses it for "as a service", dotted for facilitating
 * (planned links fainter). Our own drawing, not the book's shapes. It sits
 * in a ChartFigure whose text alternative is a table (From, Mode, To,
 * Until, Status), and scales through its viewBox, so a phone never scrolls
 * sideways; below `sm` it lays out two boxes a row (about 320 units wide),
 * so the names and lane labels stay near their own size rather than
 * shrinking to about 7 px. Loaded on first use (next/dynamic).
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

/** A box's text, cut to fit its width. */
const fit = (name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name);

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
        className="h-auto w-full max-w-full"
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
            <text x={14} y={lane.y + 14} className="fill-sub" fontSize={13} fontWeight={600}>
              {lane.label}
            </text>
          </g>
        ))}
        {layout.edges.map((e) => (
          <line
            key={e.id}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            className="stroke-text"
            strokeWidth={2}
            strokeDasharray={DASH[e.mode]}
            strokeOpacity={e.status === "planned" ? 0.4 : 0.85}
            markerEnd={e.mode === "x-as-a-service" ? `url(#${uid}-arrow)` : undefined}
          />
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
            <text
              x={n.x + layout.nodeW / 2}
              y={n.y + layout.nodeH / 2 + 5}
              textAnchor="middle"
              className="fill-text"
              fontSize={14}
            >
              {fit(n.name)}
            </text>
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
