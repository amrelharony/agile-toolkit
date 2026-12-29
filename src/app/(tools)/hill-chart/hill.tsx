"use client";

/**
 * The hill: one smooth bump drawn with the pen (./hill-art), the left half
 * "Still working it out", the right half "Getting it done", and a numbered
 * token per scope that drags along the curve (one linear axis from 0 to 100,
 * the maths of lib/utils/matrix). Footprints lead to a token from where it
 * was at the check-in compared with. Each dot is a slider: arrow keys move it 5 (Shift 15),
 * Home and End go to the feet of the hill; each move is announced, and the
 * move is saved once, when it ends (the pointer lifts, Enter, the dot loses
 * focus, or the keys pause). Only the dots take `touch-none`, so a swipe
 * over the empty hill still scrolls the page on a phone. The scopes list
 * under it is the other keyboard and screen-reader path.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { cn } from "@/lib/utils";
import { nudge, valueAtFraction, type MatrixAxis } from "@/lib/utils/matrix";
import type { HillScope } from "@/lib/stores/workspace-types";
import {
  HILL_DONE,
  HILL_TOP,
  SIDE_LABEL,
  positionText,
  sideOf,
  type ScopeMovement,
} from "@/lib/hill-chart/model";
import {
  Boulder,
  HILL_PAD,
  HILL_RATIO,
  HillScenery,
  HillTrails,
  ScopeToken,
  across,
  down,
  slopeAt,
} from "./hill-art";

/** The one axis: a whole number from 0 to 100. */
const AXIS: MatrixAxis = { kind: "linear", min: 0, max: HILL_DONE, step: 1 };
/** A keyboard move, and with Shift. */
const KEY_STEP = 5;
const SHIFT_STEP = 15;
/** Keys pausing this long save the move. */
const KEY_COMMIT_MS = 700;
/** A press that moves less than this is a tap, not a drag. */
const DRAG_PX = 4;

/** How far each dot on the same spot sits above the one before it, in px. */
const STACK_STEP = 12;
/** Half a dot (44 px on touch) with the ring of a stuck one. */
const DOT_ROOM = 26;

/** Room above the drawing for a stack of dots that is taller than it: none for a dot or two. */
function roomAbove(scopes: readonly HillScope[]): string | undefined {
  const count = new Map<number, number>();
  for (const s of scopes) count.set(s.position, (count.get(s.position) ?? 0) + 1);
  const over = Array.from(count)
    .filter(([, n]) => n > 1)
    .map(
      ([p, n]) =>
        `calc(${(n - 1) * STACK_STEP + DOT_ROOM}px - ${(down(p) * HILL_RATIO * 100).toFixed(2)}%)`
    );
  return over.length > 0 ? `max(0px, ${over.join(", ")})` : undefined;
}

export interface HillViewProps {
  scopes: readonly HillScope[];
  /** Ids of the stuck scopes: their dots get the warning ring and a boulder in the way. */
  stuckIds: ReadonlySet<string>;
  /** How each scope moved since a check-in, by its id: where its footprints start. */
  since?: ReadonlyMap<string, Pick<ScopeMovement, "from">>;
  /** Save a move (once, when it ends). */
  onMove: (scopeId: string, position: number) => void;
  className?: string;
}

/** From a token's middle to the boulder's, along the slope: further where the token is bigger. */
const AHEAD = "[--ahead:1.85rem] @lg:[--ahead:2.1rem] @lg:pointer-coarse:[--ahead:2.3rem]";
/** On a small hill, a phone's, tokens are small too, or near ones lie over each other. */
const TOKEN_SIZE = "h-6 w-6 @lg:h-8 @lg:w-8 @lg:pointer-coarse:h-9 @lg:pointer-coarse:w-9";

export function HillView({ scopes, stuckIds, since, onMove, className }: HillViewProps) {
  const announce = useAnnounce();
  const boxRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<{ id: string; position: number } | null>(null);
  const pendingRef = useRef<{ id: string; position: number } | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number; x: number; moved: boolean } | null>(null);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (keyTimer.current) clearTimeout(keyTimer.current);
    },
    []
  );

  const byId = new Map(scopes.map((s) => [s.id, s]));

  const setMove = (next: { id: string; position: number } | null) => {
    pendingRef.current = next;
    setPending(next);
  };

  const commit = () => {
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyTimer.current = null;
    const p = pendingRef.current;
    if (!p) return;
    setMove(null);
    const s = byId.get(p.id);
    if (s && s.position !== p.position) onMove(p.id, p.position);
  };

  // A drag marks no text: in Safari it went on over the captions and stayed.
  useEffect(() => {
    const box = boxRef.current;
    const stop = (e: Event) => e.preventDefault();
    box?.addEventListener("selectstart", stop);
    return () => box?.removeEventListener("selectstart", stop);
  }, []);

  /** The position under a pointer, along the hill. */
  const positionAt = (clientX: number): number | null => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    const f = (clientX - rect.left) / rect.width;
    return valueAtFraction(AXIS, (f - HILL_PAD) / (1 - 2 * HILL_PAD));
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* capture is best effort: the drag still works over the dot */
    }
    dragRef.current = { id, pointerId: e.pointerId, x: e.clientX, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < DRAG_PX) return;
    d.moved = true;
    const position = positionAt(e.clientX);
    if (position !== null) setMove({ id: d.id, position });
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (!d.moved) return;
    const s = byId.get(d.id);
    const p = pendingRef.current;
    if (s && p) announce(positionText(s.title, p.position));
    commit();
  };
  const onPointerCancel = () => {
    dragRef.current = null;
    setMove(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, s: HillScope) => {
    if (e.key === "Enter") {
      if (pendingRef.current?.id === s.id) {
        e.preventDefault();
        commit();
      }
      return;
    }
    const base = pendingRef.current?.id === s.id ? pendingRef.current.position : s.position;
    const step = e.shiftKey ? SHIFT_STEP : KEY_STEP;
    const to: Record<string, number> = {
      ArrowRight: nudge(AXIS, base, step),
      ArrowUp: nudge(AXIS, base, step),
      ArrowLeft: nudge(AXIS, base, -step),
      ArrowDown: nudge(AXIS, base, -step),
      Home: 0,
      End: HILL_DONE,
    };
    if (!(e.key in to)) return;
    e.preventDefault();
    const position = to[e.key];
    setMove({ id: s.id, position });
    announce(positionText(s.title, position));
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyTimer.current = setTimeout(commit, KEY_COMMIT_MS);
  };

  /** Where a scope is now: the one being moved is where it's held. */
  const placeOf = (s: HillScope) => (pending?.id === s.id ? pending.position : s.position);
  const trails = scopes.flatMap((s) => {
    const from = since?.get(s.id)?.from;
    return typeof from === "number" ? [{ from, to: placeOf(s) }] : [];
  });

  // Dots on the same spot stack a little upwards, in list order.
  const seen = new Map<number, number>();

  return (
    <div
      className={cn("space-y-2 @container", className)}
      style={{ paddingTop: roomAbove(scopes) }}
    >
      <div ref={boxRef} className="relative aspect-video w-full">
        <HillScenery />
        <HillTrails moves={trails} />
        {scopes.map((s, i) => {
          const moving = pending?.id === s.id;
          const position = placeOf(s);
          const stack = seen.get(position) ?? 0;
          seen.set(position, stack + 1);
          const stuck = stuckIds.has(s.id);
          const [ux, uy] = slopeAt(position);
          return (
            <div
              key={s.id}
              role="slider"
              tabIndex={0}
              aria-label={s.title}
              aria-valuemin={0}
              aria-valuemax={HILL_DONE}
              aria-valuenow={position}
              aria-valuetext={positionText(s.title, position)}
              data-hill-dot={s.id}
              className={cn(
                "absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full transition-transform pointer-coarse:h-11 pointer-coarse:w-11",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
                moving && "scale-110 cursor-grabbing"
              )}
              style={{
                left: `${across(position) * 100}%`,
                top: `calc(${down(position) * 100}% - ${stack * STACK_STEP}px)`,
              }}
              onKeyDown={(e) => onKeyDown(e, s)}
              onBlur={() => {
                if (pendingRef.current?.id === s.id) commit();
              }}
              onPointerDown={(e) => onPointerDown(e, s.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            >
              {stuck && (
                <span
                  className={cn(
                    "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2",
                    AHEAD
                  )}
                  style={{
                    left: `calc(50% + var(--ahead) * ${ux.toFixed(3)} + ${(uy * 11).toFixed(1)}px)`,
                    top: `calc(50% + var(--ahead) * ${uy.toFixed(3)} - ${(ux * 11).toFixed(1)}px)`,
                  }}
                >
                  <Boulder />
                </span>
              )}
              {/* On touch the target stays 44 px and the token a little less, so a phone's hill shows. */}
              <ScopeToken
                number={i + 1}
                side={sideOf(position)}
                className={cn(
                  "rounded-full",
                  TOKEN_SIZE,
                  stuck && "ring-2 ring-warning ring-offset-2 ring-offset-bg"
                )}
              />
            </div>
          );
        })}
      </div>
      <div
        className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-sub @lg:grid-cols-[1fr_auto_1fr]"
        aria-hidden="true"
      >
        <span>← {SIDE_LABEL.uphill}</span>
        {/* The crest: a scope at 50 already counts as over the hill. */}
        <span className="order-last col-span-2 text-center @lg:order-none @lg:col-span-1">
          Top of the hill: {HILL_TOP} counts as over
        </span>
        <span className="text-right">{SIDE_LABEL.downhill} →</span>
      </div>
    </div>
  );
}
