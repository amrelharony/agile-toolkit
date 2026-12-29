"use client";

/**
 * The team map as a picture: one lane per type that has teams (then "No
 * type yet") with the type's picture and paint, each team a box, and a line
 * for each link that hasn't ended: solid for collaborating, dashed with an
 * arrow from the team that offers to the team that uses it for "as a
 * service", dotted for facilitating (planned links fainter). A line goes
 * round the other teams' boxes. Our own drawing, not the book's shapes. It sits in a ChartFigure whose text
 * alternative is a table (From, Mode, To, Until, Status), and scales
 * through its viewBox, so a phone never scrolls sideways; below `sm` it
 * lays out two boxes a row (about 320 units wide), so the names and lane
 * labels stay near their own size rather than shrinking to about 7 px.
 * Loaded on first use (next/dynamic).
 */

import { InkBox } from "@/components/ink/diagram";
import { ChartFigure } from "@/components/shared/chart-card";
import { useMediaQuery } from "@/hooks/use-media-query";
import { NO_VALUE } from "@/lib/charts/chart-text";
import type { OrgTeam, TeamInteraction } from "@/lib/stores/workspace-types";
import { TEAM_MODE_INFO, TEAM_STATUS_LABEL } from "@/lib/team-topologies/labels";
import {
  MAP_PER_ROW_NARROW,
  dayText,
  layoutTopology,
  type TopologyLayout,
} from "@/lib/team-topologies/model";
import { cn } from "@/lib/utils";
import { typeArt } from "../type-art";
import { DrawnIn, KeyStroke, ModeStroke } from "./link-ink";

/** Below Tailwind's sm: two boxes a row, so the picture keeps its text near its own size. */
export const MAP_NARROW_QUERY = "(max-width: 639px)";
/** A tablet, where the open menu leaves the map a phone's width. */
const MAP_BESIDE_MENU_QUERY = "screen and (min-width: 768px) and (max-width: 1023px)";

/** The plate of a lane's name, from the lane's top left: its picture, then the words. */
const PLATE = { x: 10, y: -1, h: 22 };
/** A longer name takes two lines: its plate would cover the gap the lines go down. */
const NAME_CHARS = 14;
const NAME_LINE = 14;
const nameLines = (label: string) => boxLines(label, NAME_CHARS);
/** About as wide as the words are at 13 units. */
const plateWidth = (label: string) => 36 + Math.max(...nameLines(label).map((l) => l.length)) * 7.2;
const plateHeight = (label: string) => PLATE.h + (nameLines(label).length - 1) * NAME_LINE;

/** The layout with a taller lane for each name that takes two lines, all under it moved down. */
export function roomForNames(layout: TopologyLayout): TopologyLayout {
  const taller = layout.lanes.map((l) => ({ y: l.y, by: plateHeight(l.label) - PLATE.h }));
  const down = (y: number) => taller.reduce((at, l) => (y > l.y ? at + l.by : at), y);
  return {
    ...layout,
    height: down(layout.height),
    lanes: layout.lanes.map((l, i) => ({ ...l, y: down(l.y), height: l.height + taller[i].by })),
    nodes: layout.nodes.map((n) => ({ ...n, y: down(n.y) })),
    edges: layout.edges.map((e) => ({ ...e, points: e.points.map(([x, y]) => [x, down(y)]) })),
  };
}

/**
 * A line straight down a column, moved along both its boxes to pass beside the lanes'
 * names. Where a name is as wide as the boxes the line stays, and goes behind its letters.
 */
export function besidePlates(
  points: readonly (readonly [number, number])[],
  { lanes, nodes, nodeW }: Pick<TopologyLayout, "lanes" | "nodes" | "nodeW">
): readonly (readonly [number, number])[] {
  const [a, b] = points;
  if (points.length !== 2 || a[0] !== b[0]) return points;
  const [top, foot] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const ends = lanes
    .filter((l) => l.y + PLATE.y < foot && l.y + PLATE.y + plateHeight(l.label) > top)
    .map((l) => PLATE.x + plateWidth(l.label));
  const x = Math.max(...ends) + 8;
  const box = nodes.find((n) => a[0] > n.x && a[0] < n.x + nodeW);
  if (ends.length === 0 || x <= a[0] || !box || x > box.x + nodeW - 10) return points;
  return [
    [x, a[1]],
    [x, b[1]],
  ];
}

const KEY_ITEM = "flex min-w-0 items-center gap-2";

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
  const phone = useMediaQuery(MAP_NARROW_QUERY);
  const besideMenu = useMediaQuery(MAP_BESIDE_MENU_QUERY);
  const narrow = phone || besideMenu;
  const layout = roomForNames(
    layoutTopology(teams, links, narrow ? { perRow: MAP_PER_ROW_NARROW } : {})
  );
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
        className={cn("mx-auto h-auto w-full", narrow ? "max-w-md" : "max-w-2xl")}
        role="img"
        aria-label="Team map"
      >
        {layout.lanes.map((lane, i) => (
          <InkBox
            key={lane.id}
            x={4}
            y={lane.y - 4}
            w={layout.width - 8}
            h={lane.height + 8}
            r={10}
            paint={typeArt(lane.id).paint}
            seed={i + 3}
            width={1.6}
          />
        ))}
        {layout.lanes.map((lane, i) => (
          <InkBox
            key={lane.id}
            x={PLATE.x}
            y={lane.y + PLATE.y}
            w={plateWidth(lane.label)}
            h={plateHeight(lane.label)}
            r={4}
            seed={i + 7}
            width={1.4}
          />
        ))}
        {layout.edges.map((e, i) => (
          <ModeStroke
            key={e.id}
            mode={e.mode}
            status={e.status}
            points={besidePlates(e.points, layout)}
            seed={i + 2}
          />
        ))}
        {/* Over the lines, with a halo of its plate's colour, so a link that
            crosses a lane's name never runs through its letters. */}
        {layout.lanes.map((lane) => (
          <g key={lane.id}>
            <DrawnIn
              drawing={typeArt(lane.id).drawing}
              x={13}
              y={lane.y + (plateHeight(lane.label) - PLATE.h) / 2}
              size={20}
            />
            <text
              x={38}
              y={lane.y + 14.6}
              className="fill-text stroke-card"
              fontSize={13}
              fontWeight={600}
              strokeWidth={5}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {nameLines(lane.label).map((line, i, lines) => (
                <tspan key={line} x={38} dy={i ? NAME_LINE : 0}>
                  {/* The space keeps the name's two lines two words. */}
                  {i < lines.length - 1 ? `${line} ` : line}
                </tspan>
              ))}
            </text>
          </g>
        ))}
        {layout.nodes.map((n, i) => (
          <InkBox
            key={n.id}
            x={n.x}
            y={n.y}
            w={layout.nodeW}
            h={layout.nodeH}
            r={7}
            paint={typeArt(n.lane).paint}
            shade
            seed={i + 2}
          >
            <BoxName name={n.name} x={n.x + layout.nodeW / 2} y={n.y + layout.nodeH / 2} />
          </InkBox>
        ))}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub" aria-label="Key">
        <li className={KEY_ITEM}>
          <KeyStroke mode="collaboration" />
          Solid line: collaborating
        </li>
        <li className={KEY_ITEM}>
          <KeyStroke mode="x-as-a-service" />
          <span className="min-w-0">
            Dashed line with an arrow: as a service, towards the team that uses it
          </span>
        </li>
        <li className={KEY_ITEM}>
          <KeyStroke mode="facilitating" />
          Dotted line: facilitating
        </li>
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
