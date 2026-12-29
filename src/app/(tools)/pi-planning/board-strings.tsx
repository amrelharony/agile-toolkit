"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dot } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { StateMark, type LinkState } from "../dependency-map/map-art";
import { waitsOnTeam, type DependencyView } from "./load";
import type { PiState } from "./store";

/**
 * The strings on the program board: one from each dependency's slip to the team
 * it waits on. They hang in the gaps between the iterations, so they cover no
 * words, and end on that team's name strip in the mark its status chip shows.
 * Decorative: the slip says the same in words, and phones have the words alone.
 */

/** A dependency and the team on this board it waits on. */
export interface StringLink {
  itemId: string;
  teamId: string;
  /** Null while it isn't on the Dependency Map. */
  state: LinkState | null;
}

/** The strings the board has: none to a team that isn't on it, or to its own. */
export function stringLinks(
  state: Pick<PiState, "teams">,
  views: ReadonlyMap<string, DependencyView>
): StringLink[] {
  return Array.from(views.values()).flatMap((view) => {
    const to = state.teams.find((t) => waitsOnTeam(view, t.name));
    if (!to || to.id === view.item.teamId) return [];
    return [
      {
        itemId: view.item.id,
        teamId: to.id,
        state: view.overdue ? ("overdue" as const) : (view.status ?? null),
      },
    ];
  });
}

/** Where a string starts: its slip's right edge, and the middle of the gap beside it. */
export interface SlipPlace {
  x: number;
  y: number;
  gap: number;
}
/** A team's name strip, top and bottom. */
export interface StripPlace {
  top: number;
  bottom: number;
}

export interface BoardString {
  itemId: string;
  state: LinkState | null;
  d: string;
  from: { x: number; y: number };
  /** Its end, on the edge of the team's strip nearest the slip. */
  to: { x: number; y: number };
}

/** Strings side by side in one gap, from its middle outwards. */
const BESIDE = [-3.5, 3.5, 0, -6, 6] as const;
/** More strings than this are lines alone: their marks would hide each other. */
export const MARKS_MAX = 60;
/** Marks of strings that end at the same place stand under each other. */
const MARK_STEP = 15;

const n = (v: number) => Math.round(v * 10) / 10;

/** Hangs each string in the gap beside its slip, down or up to the strip it goes to. */
export function hangStrings(
  links: readonly StringLink[],
  slips: ReadonlyMap<string, SlipPlace>,
  strips: ReadonlyMap<string, StripPlace>
): BoardString[] {
  const step = links.length > MARKS_MAX ? 0 : MARK_STEP;
  const inGap = new Map<number, number>();
  const atStrip = new Map<string, number>();
  return links.flatMap(({ itemId, teamId, state }) => {
    const slip = slips.get(itemId);
    const strip = strips.get(teamId);
    if (!slip || !strip) return [];
    const beside = inGap.get(slip.gap) ?? 0;
    inGap.set(slip.gap, beside + 1);
    const down = strip.top > slip.y;
    const end = `${teamId} ${slip.gap} ${down}`;
    const stacked = atStrip.get(end) ?? 0;
    atStrip.set(end, stacked + 1);
    const x = slip.gap + BESIDE[beside % BESIDE.length];
    const way = down ? 1 : -1;
    const y = (down ? strip.top : strip.bottom) - way * (stacked % 3) * step;
    const turn = slip.y + way * Math.min(16, Math.abs(y - slip.y) / 2);
    // A string hangs, it isn't ruled: it sways a little on the way.
    const sway = beside % 2 ? -1.6 : 1.6;
    return [
      {
        itemId,
        state,
        d: `M${n(slip.x)} ${n(slip.y)}Q${n(x)} ${n(slip.y)} ${n(x)} ${n(turn)}Q${n(x + sway)} ${n((turn + y) / 2)} ${n(x)} ${n(y)}`,
        from: { x: n(slip.x), y: n(slip.y) },
        to: { x: n(x), y: n(y) },
      },
    ];
  });
}

const TONE: Record<LinkState, string> = {
  open: "ink-tone-accent",
  "at-risk": "ink-tone-warning",
  overdue: "ink-tone-danger",
  resolved: "ink-tone-success",
};

/** Reads where the slips and the strips lie on the board, from the board's own corner. */
function placesOn(board: HTMLElement) {
  const origin = board.getBoundingClientRect();
  const slips = new Map<string, SlipPlace>();
  const strips = new Map<string, StripPlace>();
  board.querySelectorAll<HTMLElement>("[data-slip]").forEach((el) => {
    const cell = el.closest("[data-cell]");
    if (!cell) return;
    const box = el.getBoundingClientRect();
    // From the line that names the other team, where there is one.
    const line = el.querySelector("[data-waits]")?.getBoundingClientRect();
    slips.set(el.dataset.slip ?? "", {
      x: box.right - origin.left,
      y: (line ? line.top + 10 : box.top + 20) - origin.top,
      gap: cell.getBoundingClientRect().right - origin.left + GAP_HALF,
    });
  });
  board.querySelectorAll<HTMLElement>("[data-strip]").forEach((el) => {
    const box = el.getBoundingClientRect();
    strips.set(el.dataset.strip ?? "", {
      top: box.top - origin.top,
      bottom: box.bottom - origin.top,
    });
  });
  return { slips, strips };
}

/** Half the room between two iterations (`gap-x-2.5`). */
const GAP_HALF = 5;

export function BoardStrings({
  state,
  views,
  editing,
}: {
  state: PiState;
  views: ReadonlyMap<string, DependencyView>;
  /** What the board's editor is open on: opening it moves the slips below. */
  editing: unknown;
}) {
  const lines = useRef<SVGSVGElement>(null);
  const links = useMemo(() => stringLinks(state, views), [state, views]);
  const [strings, setStrings] = useState<BoardString[]>([]);

  const hang = useCallback(() => {
    const board = lines.current?.parentElement;
    if (!board) return;
    const { slips, strips } = placesOn(board);
    const next = hangStrings(links, slips, strips);
    setStrings((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, [links]);

  useEffect(() => {
    hang();
    const board = lines.current?.parentElement;
    if (!board || links.length === 0 || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(hang);
    watch.observe(board);
    return () => watch.disconnect();
  }, [hang, links.length, state, editing]);

  const layer =
    "pointer-events-none absolute inset-0 hidden h-full w-full overflow-visible md:block print:hidden";
  return (
    <>
      <svg
        ref={lines}
        className={cn(layer, "z-10")}
        aria-hidden="true"
        focusable="false"
        data-strings={strings.length}
      >
        {strings.map((s) => (
          <path
            key={s.itemId}
            className={cn("ink-rule", s.state ? TONE[s.state] : "ink-tone-sub")}
            d={s.d}
            strokeWidth={s.state === null ? 1.6 : 2.2}
            strokeDasharray={s.state === "resolved" ? "7 5" : s.state === null ? "1 5" : undefined}
            data-string={s.state ?? "not on the map"}
          />
        ))}
      </svg>
      {strings.length > 0 && strings.length <= MARKS_MAX && (
        <svg className={cn(layer, "z-30")} aria-hidden="true" focusable="false">
          {strings.map((s) => (
            <g key={s.itemId}>
              <path
                className={cn("ink-rule", s.state ? TONE[s.state] : "ink-tone-sub")}
                d={dot(s.from.x, s.from.y)}
                strokeWidth={6}
              />
              {s.state && (
                <g transform={`translate(${s.to.x} ${s.to.y}) scale(1)`}>
                  <StateMark state={s.state} />
                </g>
              )}
            </g>
          ))}
        </svg>
      )}
    </>
  );
}
