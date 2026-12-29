import { Fragment, memo, useMemo } from "react";
import { lanePaint } from "@/components/boards/board-art";
import { PersonDot, TeamDot } from "@/components/boards/person-mark";
import { draftBox, nib } from "@/lib/ink/draft";
import { r1, seedFrom } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { structureOf, todayStructure } from "@/lib/meddlers/model";
import type {
  MeddlersGame,
  MeddlersStructure,
  MeddlersTeam,
  OrgTeamType,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * A structure as a picture: a lane per team in the shape of its type, and a dot
 * per person in the paint of the team they are in today. A team of one paint is
 * a team as it was; a mixed one shows at once whom a structure brings together.
 * All decorative: the board says who is where, in words.
 */

/** Each person's paint, by their id: the team they are in today. Nobody has one without a "today". */
export type TodaysPaints = ReadonlyMap<string, InkTone>;

export function todaysPaints(game: MeddlersGame): TodaysPaints {
  const paints = new Map<string, InkTone>();
  todayStructure(game)?.teams.forEach((t, i) =>
    t.people.forEach((id) => paints.set(id, lanePaint(i)))
  );
  return paints;
}

type Lane = Pick<MeddlersTeam, "type" | "people">;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Room for the point at the end of a stream-aligned team's banner. */
const pointOf = (b: Box) => Math.min(b.h * 0.36, 9);

/** The outline a team's type gives its lane; a plain slip without one. */
function outline(type: OrgTeamType | undefined, b: Box, seed: number): string {
  const [x2, y2] = [b.x + b.w, b.y + b.h];
  const at = (x: number, y: number) => `${r1(x)} ${r1(y)}`;
  switch (type) {
    // Work flows through it, to the customer.
    case "stream-aligned": {
      const p = pointOf(b);
      return `M${at(b.x, b.y)}L${at(x2 - p, b.y)}L${at(x2, b.y + b.h / 2)}L${at(x2 - p, y2)}L${at(b.x, y2)}Z`;
    }
    // Goes round and helps: no corners of its own.
    case "enabling":
      return draftBox(b.x, b.y, b.w, b.h, { seed, r: b.h / 2, bow: 0.3 });
    // One hard thing, cut to fit it.
    case "complicated-subsystem": {
      const c = b.h * 0.34;
      return `M${at(b.x + c, b.y)}L${at(x2 - c, b.y)}L${at(x2, b.y + c)}L${at(x2, y2 - c)}L${at(x2 - c, y2)}L${at(b.x + c, y2)}L${at(b.x, y2 - c)}L${at(b.x, b.y + c)}Z`;
    }
    default:
      return draftBox(b.x, b.y, b.w, b.h, { seed, r: Math.min(3.4, b.h / 4), bow: 0.4 });
  }
}

/** A lane: its paper, its pen line, and the thick foot of a platform others stand on. */
function Outline({
  type,
  box,
  seed,
  paint,
  width,
}: {
  type?: OrgTeamType;
  box: Box;
  seed: number;
  paint?: InkTone;
  width: number;
}) {
  const d = outline(type, box, seed);
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={d} />
      {paint && <path className={`ink-tint ink-fill-${paint}`} d={d} style={{ opacity: 0.45 }} />}
      <path className="ink-fill-ink" d={nib(d, width, seed)} />
      {type === "platform" && (
        <path
          className="ink-rule ink-tone-ink"
          d={`M${r1(box.x + 1)} ${r1(box.y + box.h - width * 0.6)}H${r1(box.x + box.w - 1)}`}
          strokeWidth={width * 2}
        />
      )}
    </>
  );
}

/** A team type's shape by itself, beside its word. */
export function TypeShape({
  type,
  paint,
  className,
}: {
  type?: OrgTeamType;
  paint?: InkTone;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 24"
      className={cn("pointer-events-none h-6 w-10 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-team-shape={type ?? "none"}
    >
      <Outline type={type} box={{ x: 2, y: 3, w: 36, h: 18 }} seed={4} paint={paint} width={2.2} />
      {/* High contrast has no paint on the shape: there the team's colour is a dot, as on its people. */}
      {paint && (
        <g className="hidden [.hc_&]:inline">
          <PersonDot tone={paint} cx={20} cy={12} r={5} />
        </g>
      )}
    </svg>
  );
}

/** The space between two people, as a share of one's radius. */
const GAP = 0.8;

export interface Standing {
  /** One person's size: the same in every lane, so a longer lane is a bigger team. */
  r: number;
  /** How many stand side by side before the next row. */
  across: number;
}

/** How people stand so that the fullest team is in `w` by `h`: in the rows that leave them largest. */
export function standing(most: number, w: number, h: number, largest: number): Standing {
  let best: Standing = { r: 0, across: Math.max(1, most) };
  for (let rows = 1; rows <= Math.max(1, most); rows++) {
    const across = Math.ceil(Math.max(1, most) / rows);
    const high = h / (rows * 2 + (rows - 1) * GAP);
    const wide = w / (across * 2 + (across - 1) * GAP);
    const r = Math.min(largest, high, wide);
    if (r <= best.r) break;
    best = { r, across };
  }
  return best;
}

/** Room left and right of the people in a lane. */
const sideOf = (h: number) => Math.min(5, h * 0.3);

/** A team's lane: as long as its people need, never shorter than its shape. */
function laneOf(team: Lane, x: number, y: number, h: number, { r, across }: Standing): Box {
  const n = Math.min(across, team.people.length);
  const people = n > 0 ? r * (n * 2 + (n - 1) * GAP) : 0;
  const box = { x, y, h, w: 0 };
  const end = team.type === "stream-aligned" ? pointOf({ ...box, w: h }) * 0.7 : 0;
  return { ...box, w: Math.max(h * 1.7, people + sideOf(h) * 2 + end) };
}

/** Where each of a lane's people stands. */
export function placesIn(n: number, box: Box, { r, across }: Standing): [number, number][] {
  const step = (2 + GAP) * r;
  const rows = Math.ceil(n / across);
  const top = box.y + box.h / 2 - ((rows - 1) * step) / 2;
  return Array.from({ length: n }, (_, i) => [
    box.x + sideOf(box.h) + r + (i % across) * step,
    top + Math.floor(i / across) * step,
  ]);
}

function People({
  team,
  box,
  stand,
  paints,
}: {
  team: Lane;
  box: Box;
  stand: Standing;
  paints: TodaysPaints;
}) {
  return (
    <>
      {placesIn(team.people.length, box, stand).map(([cx, cy], i) => {
        const tone = paints.get(team.people[i]);
        return (
          <g key={team.people[i]} data-person={tone ?? "none"}>
            <PersonDot tone={tone} cx={cx} cy={cy} r={stand.r} />
          </g>
        );
      })}
    </>
  );
}

const W = 120;
const H = 72;
const BETWEEN = 4;

/** The smallest a miniature is drawn for, so one small team isn't blown up. */
const LEAST = { w: 76, h: 46 };

/** A miniature's lanes: one under another, in two columns past five teams, and the paper they need. */
export function miniature(teams: readonly Lane[]): {
  stand: Standing;
  boxes: Box[];
  view: Box;
} {
  const columns = teams.length > 5 ? 2 : 1;
  const rows = Math.max(1, Math.ceil(teams.length / columns));
  const w = (W - 4 - BETWEEN * (columns - 1)) / columns;
  const h = Math.min(20, (H - 4 - BETWEEN * (rows - 1)) / rows);
  const most = Math.max(0, ...teams.map((t) => t.people.length));
  const stand = standing(most, w - sideOf(h) * 2 - h * 0.26, h * 0.7, 6);
  const boxes = teams.map((t, i) =>
    laneOf(t, 2 + Math.floor(i / rows) * (w + BETWEEN), 2 + (i % rows) * (h + BETWEEN), h, stand)
  );
  const wide = Math.max(0, ...boxes.map((b) => b.x + b.w)) + 2;
  const high = Math.max(0, ...boxes.map((b) => b.y + b.h)) + 2;
  const view = { x: 0, y: 0, w: Math.max(LEAST.w, wide), h: Math.max(LEAST.h, high) };
  return {
    stand,
    boxes,
    view: { ...view, x: Math.min(0, (wide - view.w) / 2), y: Math.min(0, (high - view.h) / 2) },
  };
}

const seedOf = (id: string) => (seedFrom(id) % 90) + 1;

/** A whole structure at a thumb's size. */
export const StructurePicture = memo(function StructurePicture({
  structure,
  paints,
  className,
}: {
  structure: MeddlersStructure;
  paints: TodaysPaints;
  className?: string;
}) {
  const { stand, boxes, view } = miniature(structure.teams);
  return (
    <svg
      viewBox={`${r1(view.x)} ${r1(view.y)} ${r1(view.w)} ${r1(view.h)}`}
      className={cn("pointer-events-none h-12 w-20 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-structure-picture={structure.teams.length}
    >
      {boxes.length === 0 && (
        <rect
          className="ink-rule ink-tone-sub"
          x={view.x + 6}
          y={view.y + 10}
          width={view.w - 12}
          height={view.h - 20}
          rx={4}
          strokeWidth={2.4}
          strokeDasharray="6 6"
        />
      )}
      {structure.teams.map((t, i) => (
        <Fragment key={t.id}>
          <Outline type={t.type} box={boxes[i]} seed={seedOf(t.id)} width={2.4} />
          <People team={t} box={boxes[i]} stand={stand} paints={paints} />
        </Fragment>
      ))}
    </svg>
  );
});

const NOTHING_YET: MeddlersStructure = { id: "", name: "", teams: [] };

/** A game at a glance, in the list of games: the structure it chose, or its newest. */
export function GamePicture({ game }: { game: MeddlersGame }) {
  const paints = useMemo(() => todaysPaints(game), [game]);
  const shown = structureOf(game, game.chosenId) ?? game.structures.at(-1) ?? NOTHING_YET;
  return <StructurePicture structure={shown} paints={paints} className="h-8 w-10" />;
}

const LANE_W = 157;
const LANE_H = 20;

/**
 * A structure's teams by name, a lane each: what a Compare card is about. `most`
 * is the fullest team of all the structures, so a person is as large in each.
 */
export const TeamLanes = memo(function TeamLanes({
  structure,
  paints,
  most,
  className,
}: {
  structure: MeddlersStructure;
  paints: TodaysPaints;
  most: number;
  className?: string;
}) {
  if (structure.teams.length === 0) return null;
  const stand = standing(most, LANE_W - sideOf(LANE_H) * 2 - 5, LANE_H * 0.74, 5.6);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none grid min-w-0 grid-cols-[fit-content(40%)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs text-sub",
        className
      )}
    >
      {structure.teams.map((t) => {
        const box = laneOf(t, 1.5, 2, LANE_H, stand);
        return (
          <Fragment key={t.id}>
            <span className="min-w-0 truncate">{t.name}</span>
            <svg viewBox="0 0 160 24" className="h-auto w-full max-w-[15rem]" focusable="false">
              <Outline type={t.type} box={box} seed={seedOf(t.id)} width={1.7} />
              <People team={t} box={box} stand={stand} paints={paints} />
            </svg>
          </Fragment>
        );
      })}
    </div>
  );
});

const PIP = 8;
const PIP_STEP = 10;

/** How far along the five pips a score reaches: 4.2 is four and a fifth of the last. */
export function pipsWidth(score: number): number {
  const s = Math.max(0, Math.min(5, score));
  const full = Math.floor(s);
  return full * PIP_STEP + (s - full) * PIP;
}

/** A score out of five as pips, filled as far as it goes. Its number stands beside it. */
export function ScorePips({ score, className }: { score: number | null; className?: string }) {
  const w = score === null ? 0 : pipsWidth(score);
  const circles = (className: string, strokeWidth?: number) =>
    [0, 1, 2, 3, 4].map((i) => (
      <circle
        key={i}
        className={className}
        cx={i * PIP_STEP + PIP / 2 + 1}
        cy={5}
        r={PIP / 2 - 0.6}
        strokeWidth={strokeWidth}
      />
    ));
  return (
    <svg
      viewBox="0 0 50 10"
      className={cn("pointer-events-none h-2.5 w-[3.125rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-pips={score ?? "none"}
    >
      {circles("ink-rule ink-tone-sub", 1.2)}
      {w > 0 && (
        <svg x={0} y={0} width={w + 1} height={10} overflow="hidden">
          {circles("ink-fill-ink")}
        </svg>
      )}
    </svg>
  );
}

/** Whose paint is whose: today's teams by name, beside a board that shows another structure. */
export function TodaysTeams({ game, className }: { game: MeddlersGame; className?: string }) {
  const today = todayStructure(game);
  if (!today || today.teams.length === 0) return null;
  return (
    <p
      aria-hidden="true"
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub",
        className
      )}
    >
      <span className="min-w-0 truncate font-medium">{today.name}:</span>
      {today.teams.map((t, i) => (
        <span key={t.id} className="flex min-w-0 max-w-full items-center gap-1">
          <TeamDot tone={lanePaint(i)} />
          <span className="min-w-0 truncate">{t.name}</span>
        </span>
      ))}
    </p>
  );
}
