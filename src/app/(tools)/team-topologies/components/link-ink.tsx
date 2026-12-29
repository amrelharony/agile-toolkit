import { Nib } from "@/components/ink/diagram";
import { draftHead, draftLine, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import { OPTION_PEN, type InkDrawing } from "@/lib/ink/types";
import type {
  OrgTeam,
  TeamInteraction,
  TeamInteractionMode,
  TeamInteractionStatus,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { typeArt } from "../type-art";

/** What the teams' links are drawn with: the same strokes on the map, in its key and in the list. */

type Point = readonly [number, number];

/** A round dot, then a gap. */
const DOTS = "0.1 7";

/** A line through `points`, its corners taken round as a hand does. */
export function roundedPath(points: readonly Point[], radius = 8): string {
  const toward = (a: Point, b: Point, by: number) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const t = Math.min(by, long / 2) / long;
    return `${r1(a[0] + (b[0] - a[0]) * t)} ${r1(a[1] + (b[1] - a[1]) * t)}`;
  };
  let d = `M${points[0].join(" ")}`;
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i];
    d += `L${toward(corner, points[i - 1], radius)}Q${corner.join(" ")} ${toward(corner, points[i + 1], radius)}`;
  }
  return `${d}L${points[points.length - 1].join(" ")}`;
}

/**
 * A link's line: solid for collaborating, dashed with an arrowhead for a service, dots for
 * facilitating. A planned one is pale.
 */
export function ModeStroke({
  mode,
  status,
  points,
  seed = 1,
}: {
  mode: TeamInteractionMode;
  status: TeamInteractionStatus;
  points: readonly Point[];
  seed?: number;
}) {
  const straight = points.length === 2;
  const [end, before] = [points[points.length - 1], points[points.length - 2]];
  const d = roundedPath(points);
  return (
    <g opacity={status === "planned" ? 0.6 : undefined} data-link={mode}>
      {/* Paper round each dot: one that falls on a lane's edge is still a dot. */}
      {mode === "facilitating" && (
        <path className="ink-rule stroke-card" d={d} strokeWidth={7} strokeDasharray={DOTS} />
      )}
      {mode === "collaboration" ? (
        <Nib
          d={straight ? draftLine(...points[0], ...end, { seed, bow: 1 }) : d}
          width={3}
          seed={seed}
        />
      ) : (
        <path
          className="ink-rule ink-tone-ink"
          d={d}
          strokeWidth={mode === "facilitating" ? 3.4 : 2.2}
          strokeDasharray={mode === "facilitating" ? DOTS : "7 5.5"}
        />
      )}
      {mode === "x-as-a-service" && (
        <Nib
          d={draftHead(...end, Math.atan2(end[1] - before[1], end[0] - before[0]), 10, seed)}
          width={2.6}
          seed={seed}
        />
      )}
    </g>
  );
}

/** A mode's line by itself, before its words in the map's key. */
export function KeyStroke({ mode }: { mode: TeamInteractionMode }) {
  return (
    <svg
      viewBox="0 0 44 14"
      className="pointer-events-none h-3.5 w-11 shrink-0"
      aria-hidden="true"
      focusable="false"
    >
      <ModeStroke
        mode={mode}
        status="active"
        points={[
          [2, 7],
          [42, 7],
        ]}
        seed={3}
      />
    </svg>
  );
}

const lines = new WeakMap<InkDrawing, string[]>();
/** The pen's outlines of a drawing, worked out once. */
function linesOf(drawing: InkDrawing): string[] {
  const known = lines.get(drawing);
  if (known) return known;
  const pen = drawing.pen ?? OPTION_PEN;
  const made = drawing.strokes.map((s, i) => nib(s.d, s.w ?? pen, i + 1));
  lines.set(drawing, made);
  return made;
}

/** A picture of a choice as a part of a bigger SVG, `size` units square. It prints with it. */
export function DrawnIn({
  drawing,
  x,
  y,
  size,
}: {
  drawing: InkDrawing;
  x: number;
  y: number;
  size: number;
}) {
  const outlines = linesOf(drawing);
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 48})`} data-drawn={drawing.name}>
      {drawing.strokes.map((s, i) => (
        <g key={i}>
          {s.fill && <path className="ink-paint ink-fill-paper" d={s.fillD ?? s.d} />}
          {s.fill && s.fill !== "paper" && (
            <path className={cn("ink-paint", `ink-fill-${s.fill}`)} d={s.fillD ?? s.d} />
          )}
          <path className={`ink-fill-${s.tone ?? "ink"}`} d={outlines[i]} />
        </g>
      ))}
    </g>
  );
}

/** Two teams by their types and the line between them, as the map draws it. Decorative. */
export function LinkPicture({
  link,
  teams,
}: {
  link: Pick<TeamInteraction, "from" | "to" | "mode" | "status">;
  teams: readonly Pick<OrgTeam, "id" | "type">[];
}) {
  const art = (id: string) => typeArt(teams.find((t) => t.id === id)?.type).drawing;
  return (
    <svg
      viewBox="0 0 128 40"
      className={cn(
        "pointer-events-none h-10 w-32 shrink-0",
        // Over and done: the words say "Ended".
        link.status === "ended" && "opacity-50"
      )}
      aria-hidden="true"
      focusable="false"
    >
      <DrawnIn drawing={art(link.from)} x={0} y={1} size={38} />
      <ModeStroke
        mode={link.mode}
        status={link.status}
        points={[
          [43, 20],
          [85, 20],
        ]}
        seed={2}
      />
      <DrawnIn drawing={art(link.to)} x={90} y={1} size={38} />
    </svg>
  );
}
