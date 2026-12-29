/**
 * The pictures of a workshop run's method, worked out from its lines: Force
 * Field's pushes and holds against the change, How-Now-Wow's map and STAR's
 * star. Each says again what the lists under it say, so all of it is hidden
 * from screen readers, and each prints.
 */

import { Nib } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { MapDot } from "@/components/ink/map-dot";
import { draftLine } from "@/lib/ink/draft";
import { COLOUR_ART } from "@/lib/ink/drawings/options/liberating-structures-map";
import { r1 } from "@/lib/ink/rng";
import { COLOUR_LABEL, itemsOf } from "@/lib/liberating-structures/runs";
import type { WorkshopColour, WorkshopRun, WorkshopRunItem } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The lines that say something. */
const written = (run: WorkshopRun, id: string) => itemsOf(run, id).filter((i) => i.text.trim());

/* ---- Force Field ---- */

/** An arrow's length for each step of a force's strength, in pixels. */
const STEP = 24;
const HEAD = 14;

/** A block arrow, its tip on the post: as long as the force is strong, dashed until it is rated. */
function Force({ strength, push }: { strength?: number; push: boolean }) {
  const long = (strength ?? 1) * STEP;
  const x = (along: number) => r1(1.5 + (push ? along : long - along));
  const d =
    `M${x(0)} 8L${x(long - HEAD)} 7.6L${x(long - HEAD)} 2.4L${x(long)} 14` +
    `L${x(long - HEAD)} 25.6L${x(long - HEAD)} 20.4L${x(0)} 20Z`;
  return (
    <svg
      width={long + 3}
      height={28}
      viewBox={`0 0 ${long + 3} 28`}
      className="shrink-0"
      focusable="false"
      data-force={strength ?? "unrated"}
    >
      <path
        d={d}
        fill={strength ? (push ? "var(--success)" : "var(--danger)") : "none"}
        className={strength ? "ink-tone-ink" : "ink-tone-sub"}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeDasharray={strength ? undefined : "4 3"}
      />
      {strength && (
        <text
          x={x(long / 2)}
          y={18.2}
          textAnchor="middle"
          className="fill-bg font-data text-xs font-bold"
        >
          {strength}
        </text>
      )}
    </svg>
  );
}

function Side({ forces, push }: { forces: readonly WorkshopRunItem[]; push: boolean }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-2 py-4">
      {forces.map((f) => (
        <div
          key={f.id}
          className={cn(
            "flex min-w-0 flex-col gap-x-2 @lg:flex-row @lg:items-center",
            push ? "items-end @lg:justify-end" : "items-start @lg:flex-row-reverse @lg:justify-end"
          )}
        >
          <span
            className={cn(
              "line-clamp-3 min-w-0 break-words text-xs text-text",
              push ? "pr-2 text-right @lg:pr-0" : "pl-2 @lg:pl-0"
            )}
          >
            {f.text}
          </span>
          <Force strength={f.strength} push={push} />
        </div>
      ))}
    </div>
  );
}

/** The change on its post, what pushes it on from the left and what holds it back from the right. */
export function ForceFieldPicture({ run }: { run: WorkshopRun }) {
  const pushes = written(run, "push");
  const holds = written(run, "hold");
  if (pushes.length + holds.length === 0) return null;
  const change = written(run, "change")[0]?.text;
  return (
    <div
      className="@container rounded-lg border border-border bg-card p-3 sm:p-4"
      aria-hidden="true"
    >
      {change && (
        <p className="ink-box relative z-10 mx-auto line-clamp-3 w-fit max-w-full break-words px-3 py-1 text-center text-sm font-semibold text-text">
          {change}
        </p>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_1rem_minmax(0,1fr)] border-b-2 border-text">
        <Side forces={pushes} push />
        <div className="relative border-x-2 border-text">
          <svg className="absolute inset-0 h-full w-full" focusable="false">
            <rect width="100%" height="100%" className="ink-paint ink-fill-wood" />
          </svg>
        </div>
        <Side forces={holds} push={false} />
      </div>
    </div>
  );
}

/* ---- How-Now-Wow ---- */

/** The map's boxes, from the top left. Nobody looks for what is familiar and out of reach. */
const BOXES: readonly (WorkshopColour | null)[] = [null, "how", "now", "wow"];
/** Notes a box shows with their words; the rest are their numbers. */
const NOTES_SHOWN = 5;

const COLOUR_FILL: Record<WorkshopColour, string> = {
  now: "bg-info",
  how: "bg-warning",
  wow: "bg-success",
};
const COLOUR_WASH: Record<WorkshopColour, string> = {
  now: "bg-info/10",
  how: "bg-warning/10",
  wow: "bg-success/10",
};

/** An idea's number on the map, shown again beside its words in the list. */
export function ColourDot({ colour, n }: { colour: WorkshopColour; n: number }) {
  return <MapDot className={COLOUR_FILL[colour]}>{n}</MapDot>;
}

/** An axis's head: it points at "more". */
function AxisHead({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 12 12" className={cn("absolute h-3 w-3", className)} focusable="false">
      <path d="M1.4 10.6L6 1.6L10.8 10.4" className="ink-rule ink-tone-ink" strokeWidth={2} />
    </svg>
  );
}

/** Every coloured idea in its box: familiar to bold across, doable to out of reach going up. */
export function HowNowWowMap({ ideas }: { ideas: readonly WorkshopRunItem[] }) {
  const numbered = ideas.map((idea, i) => ({ idea, n: i + 1 }));
  if (!ideas.some((i) => i.colour && i.text.trim())) return null;
  return (
    <div
      className="grid grid-cols-[1.25rem_minmax(0,1fr)] rounded-lg border border-border bg-card p-3 text-xs text-sub sm:p-4"
      aria-hidden="true"
    >
      <div className="flex rotate-180 justify-around [writing-mode:vertical-rl]">
        <span>Doable</span>
        <span>Out of reach</span>
      </div>
      <div className="relative grid grid-cols-2 gap-2 border-b-2 border-l-2 border-text pb-2 pl-2 pt-1">
        <AxisHead className="-left-[7px] -top-1" />
        <AxisHead className="-bottom-[7px] -right-1 rotate-90" />
        {BOXES.map((colour) => {
          if (!colour) {
            return <div key="none" className="rounded-md border border-dashed border-border" />;
          }
          const here = numbered.filter(({ idea }) => idea.colour === colour && idea.text.trim());
          return (
            <div
              key={colour}
              className={cn("min-h-28 min-w-0 rounded-md p-2", COLOUR_WASH[colour])}
              data-colour-box={colour}
            >
              <div className="flex items-center gap-2">
                <InkArt
                  drawing={COLOUR_ART[colour]}
                  still
                  rich
                  className="ink-slot h-11 w-11 shrink-0"
                />
                <span className="text-sm font-semibold text-text">{COLOUR_LABEL[colour]}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {here.map(({ idea, n }, i) => (
                  <span
                    key={idea.id}
                    className={cn(
                      "flex min-w-0 max-w-full items-center gap-2",
                      i < NOTES_SHOWN && "sm:w-full"
                    )}
                  >
                    <ColourDot colour={colour} n={n} />
                    {i < NOTES_SHOWN && (
                      <span className="hidden min-w-0 truncate text-text sm:inline">
                        {idea.text}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="col-start-2 flex justify-around pt-2">
        <span>Familiar</span>
        <span>Bold</span>
      </div>
    </div>
  );
}

/* ---- STAR ---- */

const ARM = 65;
const C = 76;
/** Up, right, down, left. */
const WAYS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** A star whose points reach as far as each quality is rated; one not rated yet has no point. */
export function starPath(ratings: readonly (number | undefined)[]): string {
  const reach = WAYS.map((_, i) => ((ratings[i] ?? 0) / 5) * ARM);
  let d = "";
  WAYS.forEach(([x, y], i) => {
    const next = (i + 1) % WAYS.length;
    const [nx, ny] = WAYS[next];
    // Where two arms meet: a share of the shorter one, so a missing point folds to the middle.
    const waist = Math.min(reach[i], reach[next]) * 0.33;
    d += `${i ? "L" : "M"}${r1(C + x * reach[i])} ${r1(C + y * reach[i])}`;
    d += `L${r1(C + (x + nx) * waist)} ${r1(C + (y + ny) * waist)}`;
  });
  return `${d}Z`;
}

const LABEL_PLACE = [
  "col-span-3 row-start-1 text-center",
  "col-start-3 row-start-2 self-center text-left",
  "col-span-3 row-start-3 text-center",
  "col-start-1 row-start-2 self-center text-right",
] as const;

export function StarPicture({ ratings }: { ratings: readonly WorkshopRunItem[] }) {
  const four = ratings.slice(0, 4);
  if (four.length < 4 || !four.some((r) => r.strength)) return null;
  const d = starPath(four.map((r) => r.strength));
  return (
    <div
      className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)] gap-x-1.5 gap-y-1 text-xs sm:grid-cols-[minmax(0,1fr)_12rem_minmax(0,1fr)] sm:text-sm text-text"
      aria-hidden="true"
    >
      {four.map((r, i) => (
        <span key={r.id} className={cn("min-w-0 break-words", LABEL_PLACE[i])}>
          {r.text}
        </span>
      ))}
      <svg viewBox="0 0 152 152" className="col-start-2 row-start-2 w-full" focusable="false">
        <path d={starPath([5, 5, 5, 5])} className="ink-tint ink-fill-ink" />
        {WAYS.map(([x, y], i) => (
          <g key={i}>
            <Nib
              d={draftLine(C, C, C + x * ARM, C + y * ARM, { seed: i + 1, bow: 0.4 })}
              width={1.4}
              tone="sub"
              seed={i + 1}
            />
            {[1, 2, 3, 4, 5].map((step) => {
              const at = (step / 5) * ARM;
              return (
                <path
                  key={step}
                  d={`M${r1(C + x * at - y * 3)} ${r1(C + y * at - x * 3)}L${r1(C + x * at + y * 3)} ${r1(C + y * at + x * 3)}`}
                  className="ink-rule ink-tone-sub"
                  strokeWidth={1.4}
                />
              );
            })}
          </g>
        ))}
        <path d={d} className="ink-paint ink-fill-warning" />
        <path d={d} className="ink-rule ink-tone-ink" strokeWidth={2} data-star="" />
        {four.map((r, i) => {
          if (!r.strength) return null;
          const at = (r.strength / 5) * ARM;
          const [x, y] = WAYS[i];
          return (
            <g key={r.id}>
              <circle
                cx={C + x * at}
                cy={C + y * at}
                r={8.5}
                className="ink-tone-ink"
                fill="var(--card)"
                strokeWidth={1.6}
              />
              <text
                x={C + x * at}
                y={C + y * at + 4.2}
                textAnchor="middle"
                className="fill-text font-data text-xs font-bold"
              >
                {r.strength}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
