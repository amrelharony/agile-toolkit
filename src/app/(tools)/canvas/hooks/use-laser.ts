"use client";

import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { Vec2 } from "@/lib/geometry/bbox";
import type { SimplePresence } from "@/lib/realtime/use-presence";
import { laserEnd, laserPoint, laserTrailAt, type LaserTrail } from "../lib/laser-trail";
import type { SweepGesture, SweepPointer } from "../lib/sweep-gesture";

/** The clock the trails' times are on. */
export const laserNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * The board's laser trails (lib/laser-trail), by pointer: this person's
 * own, under their presence id, and each teammate's. Ephemeral: never
 * saved, never sent as anything but the presence cursor's `laser` flag.
 */
interface LaserState {
  trails: Readonly<Record<string, LaserTrail>>;
  /** `id`'s pointer is at `at` (world), pointing in `color`. */
  point: (id: string, color: string, at: Vec2, now?: number) => void;
  /** `id` stopped pointing: its trail fades (or goes, `reduced`). */
  end: (id: string, reduced?: boolean) => void;
  /** Drops what no longer shows at `now`. */
  prune: (now: number, reduced: boolean) => void;
  /** Every trail goes (another board). */
  clear: () => void;
}

export const useLaserStore = create<LaserState>()((set) => ({
  trails: {},
  point: (id, color, at, now = laserNow()) =>
    set((s) => {
      const before = s.trails[id];
      const after = laserPoint(before, color, at.x, at.y, now);
      return after === before ? s : { trails: { ...s.trails, [id]: after } };
    }),
  end: (id, reduced = false) =>
    set((s) => {
      const before = s.trails[id];
      if (!before || (!before.live && !reduced)) return s;
      const trails = { ...s.trails };
      if (reduced) delete trails[id];
      else trails[id] = laserEnd(before);
      return { trails };
    }),
  prune: (now, reduced) =>
    set((s) => {
      let changed = false;
      const trails: Record<string, LaserTrail> = {};
      for (const [id, trail] of Object.entries(s.trails)) {
        const left = laserTrailAt(trail, now, reduced);
        if (left !== trail) changed = true;
        if (left) trails[id] = left;
      }
      return changed ? { trails } : s;
    }),
  clear: () => set((s) => (Object.keys(s.trails).length > 0 ? { trails: {} } : s)),
}));

/** A presence publish: the cursor, and whether it's a laser pointer. */
type PublishLaser = (patch: { cursor?: Vec2; laser?: true | undefined }) => void;

/**
 * The Laser's drag (Canvas round 2, PR 12): while its pointer is down, it
 * draws this person's trail here and tells the room through the presence
 * cursor (`laser: true`, which rides the cursor's own ~16 a second, so it
 * costs no events of its own); its lift, or a cancel, turns the flag off.
 * It never makes, selects or moves anything. A finger's draws, and two
 * fingers pan the board as always (the pinch cancels it).
 */
export function useLaserPointer(params: {
  /** This person's presence id and colour (the trail's key and colour). */
  self: { id: string; color: string };
  publish: PublishLaser;
  reduced: boolean;
}): SweepGesture {
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const pressRef = useRef<{ pointerId: number; pointerType: string; last: Vec2 } | null>(null);
  const [gesture] = useState<SweepGesture>(() => {
    const at = (world: Vec2) => {
      const { self } = paramsRef.current;
      useLaserStore.getState().point(self.id, self.color, world);
    };
    const stop = (world: Vec2) => {
      pressRef.current = null;
      const { self, publish, reduced } = paramsRef.current;
      useLaserStore.getState().end(self.id, reduced);
      // With the cursor, so it goes through the same throttle as the
      // pointing's moves and lands after the last of them.
      publish({ cursor: world, laser: undefined });
    };
    return {
      press: (p: SweepPointer, world: Vec2) => {
        pressRef.current = { pointerId: p.pointerId, pointerType: p.pointerType, last: world };
        at(world);
        paramsRef.current.publish({ cursor: world, laser: true });
      },
      holds: (pointerId) => pressRef.current?.pointerId === pointerId,
      move: (world) => {
        const press = pressRef.current;
        if (!press) return;
        press.last = world;
        at(world);
      },
      lift: (world) => {
        if (pressRef.current) stop(world);
      },
      cancel: () => {
        const press = pressRef.current;
        if (press) stop(press.last);
      },
      pointerType: () => pressRef.current?.pointerType ?? null,
    };
  });
  return gesture;
}

/**
 * Teammates' lasers, from their presence: a member whose cursor carries
 * `laser: true` adds to their trail as it moves; one whose flag went (or
 * who left) has their trail end, to fade out.
 */
export function usePeerLasers(
  members: readonly SimplePresence[],
  selfId: string,
  reduced: boolean
): void {
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  useEffect(() => {
    const store = useLaserStore.getState();
    const pointing = new Set<string>();
    for (const m of members) {
      if (m.id === selfId || !m.laser || !m.cursor) continue;
      pointing.add(m.id);
      store.point(m.id, m.color, m.cursor);
    }
    for (const [id, trail] of Object.entries(useLaserStore.getState().trails)) {
      if (id !== selfId && trail.live && !pointing.has(id)) store.end(id, reducedRef.current);
    }
  }, [members, selfId]);
}
