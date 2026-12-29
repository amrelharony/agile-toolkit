import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { BOOTS, PINES } from "@/lib/ink/drawings/options/epic-roadmap";
import type { Point } from "@/lib/ink/draft";
import type { EpicHorizon } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { EpicFlag } from "./epic-mark";
import type { EpicView } from "./view";

/*
 * What lies ahead, a piece over each column of the board: the road at the team's
 * feet, the hill it climbs next, the mountains far off. Side by side the three
 * make one landscape; under each other on a phone each is a picture of its own.
 * The epics are the flags along the way, one for each card in the column, in the
 * same order. Decorative: the headings count them and the cards name them.
 */

const W = 300;
const H = 96;

interface Scene {
  /** The line the flags stand on: a curve from its first point to its last, bent towards the middle one. */
  line: readonly [Point, Point, Point];
  /** The part of that line that has room for them. */
  room: readonly [number, number];
  /** Further off is smaller. */
  flag: string;
  land: ReactNode;
  thing?: ReactNode;
}

const line = (d: string, tone = "ink-tone-ink", width = 2, dash?: string) => (
  <path
    className={cn("ink-rule", tone)}
    d={d}
    strokeWidth={width}
    strokeDasharray={dash}
    vectorEffect="non-scaling-stroke"
  />
);

const HILL = "M0 86Q14 86 26 78Q150 -4 280 76Q290 82 300 82";

// At a piece's sides the skyline is at 44, and the road between 54 and 68, so they run on into the next.
const SCENES: Record<EpicHorizon, Scene> = {
  now: {
    line: [
      [0, 86],
      [90, 60],
      [300, 54],
    ],
    room: [0.5, 0.97],
    flag: "h-11 w-8 -ml-1.5",
    land: (
      <>
        <path className="ink-paint ink-fill-moss" d="M0 44Q150 30 300 44L300 96L0 96Z" />
        {line("M0 44Q150 30 300 44", "ink-tone-ink", 1.75)}
        <path
          className="ink-paint ink-fill-paper"
          d="M0 86Q90 60 300 54L300 68Q170 74 128 96L0 96Z"
        />
        {line("M0 86Q90 60 300 54")}
        {line("M300 68Q170 74 128 96")}
        {line("M62 94Q120 68 300 61", "ink-tone-sub", 2.4, "9 9")}
      </>
    ),
    thing: (
      <InkArt drawing={BOOTS} still rich className="absolute bottom-1.5 left-[7%] h-14 w-14" />
    ),
  },
  next: {
    line: [
      [26, 78],
      [150, -4],
      [280, 76],
    ],
    room: [0.2, 0.8],
    // The top of the hill is near the edge of a phone's lower picture.
    flag: "h-7 w-[20.5px] -ml-[3.5px] md:h-8 md:w-6 md:-ml-1",
    land: (
      <>
        <path
          className="ink-tint"
          d="M0 40L24 31L46 41L78 28L110 42L200 42L226 30L250 41L276 32L300 42L300 60L0 60Z"
          style={{ fill: "var(--mark)" }}
        />
        {line(
          "M0 40L24 31L46 41L78 28L110 42L200 42L226 30L250 41L276 32L300 42",
          "ink-tone-sub",
          1.25
        )}
        <path className="ink-paint ink-fill-paper" d="M0 44Q150 50 300 44L300 96L0 96Z" />
        <path className="ink-tint ink-fill-moss" d="M0 44Q150 50 300 44L300 96L0 96Z" />
        {line("M0 44Q150 50 300 44", "ink-tone-sub", 1.25)}
        {["ink-fill-paper", "ink-fill-moss"].map((paint) => (
          <path key={paint} className={cn("ink-paint", paint)} d={`${HILL}L300 96L0 96Z`} />
        ))}
        {line(HILL)}
        <path
          className="ink-paint ink-fill-paper"
          d="M0 54Q70 58 100 64Q134 68 128 57Q122 48 146 36.6L153 36.6Q136 48 143 58Q148 80 100 78Q60 74 0 68Z"
        />
        {line("M0 54Q70 58 100 64Q134 68 128 57Q122 48 146 36.6")}
        {line("M153 36.6Q136 48 143 58Q148 80 100 78Q60 74 0 68")}
      </>
    ),
    thing: (
      <InkArt drawing={PINES} still rich className="absolute bottom-0.5 right-[8%] h-12 w-12" />
    ),
  },
  later: {
    line: [
      [20, 78],
      [150, 70],
      [290, 78],
    ],
    room: [0.04, 0.96],
    flag: "h-6 w-[17.6px] -ml-[3.5px]",
    land: (
      <>
        <path
          className="ink-tint"
          d="M0 42L28 30L46 48L98 12L130 44L160 24L200 52L234 30L268 54L300 42L300 96L0 96Z"
          style={{ fill: "var(--mark)" }}
        />
        {line(
          "M0 42L28 30L46 48L98 12L130 44L160 24L200 52L234 30L268 54L300 42",
          "ink-tone-sub",
          1.5
        )}
        {line("M84 21.6L93 29L100 23L107 31L113 27", "ink-tone-sub", 1.25)}
        {line("M150 30.6L157 36L164 29L171 31.8", "ink-tone-sub", 1.25)}
        {line("M46 48L62 62M130 44L118 58M200 52L210 64M268 54L258 66", "ink-tone-sub", 1.25)}
        <path className="ink-paint ink-fill-paper" d="M0 74Q150 62 300 74L300 96L0 96Z" />
        <path className="ink-tint ink-fill-moss" d="M0 74Q150 62 300 74L300 96L0 96Z" />
        {line("M0 74Q150 62 300 74", "ink-tone-sub", 1.25)}
      </>
    ),
  },
};

/** Where flag `i` of `n` stands, in hundredths of the picture's width and height. */
export function flagPlace(horizon: EpicHorizon, i: number, n: number): { x: number; y: number } {
  const { line: curve, room } = SCENES[horizon];
  const t = room[0] + ((room[1] - room[0]) * (i + 0.5)) / n;
  const along = (axis: 0 | 1) =>
    (1 - t) ** 2 * curve[0][axis] + 2 * t * (1 - t) * curve[1][axis] + t ** 2 * curve[2][axis];
  return { x: (along(0) / W) * 100, y: (along(1) / H) * 100 };
}

export function HorizonView({
  horizon,
  views,
  className,
}: {
  horizon: EpicHorizon;
  /** The column's epics, in its order. */
  views: readonly EpicView[];
  className?: string;
}) {
  const { land, thing, flag } = SCENES[horizon];
  return (
    <div
      className={cn(
        "relative h-20 overflow-hidden [--mark:var(--tool-pigment,var(--pigment-accent))] md:h-24",
        className
      )}
      aria-hidden="true"
      data-scene={horizon}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        {land}
      </svg>
      {thing}
      {views.map((v, i) => {
        const { x, y } = flagPlace(horizon, i, views.length);
        return (
          <span
            key={v.epic.id}
            className="absolute"
            style={{ left: `${x}%`, bottom: `${100 - y}%` }}
          >
            <EpicFlag
              color={v.color}
              schedule={v.schedule}
              className={cn("block max-w-none", flag)}
            />
          </span>
        );
      })}
    </div>
  );
}
