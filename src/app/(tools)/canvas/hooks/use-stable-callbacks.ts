"use client";

import { useRef } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any callback's arguments
type AnyCallback = (...args: any[]) => unknown;

/**
 * Callbacks that keep one identity for the board's life, each calling the
 * latest of its kind: what every object on the board is handed.
 *
 * The board's object handlers close over the objects, the selection and
 * the camera, so a drag frame (which writes the moved objects) or a pan
 * used to make each of them anew. Every memoised ObjectRenderer then saw a
 * new prop and drew again: a 300-sticky board drew 300 stickies 60 times a
 * second to move one (test/canvas/render-isolation). A stand-in here reads
 * the latest one through a ref when it is called, as use-canvas-shortcuts
 * reads the board through `latestRef`, so the objects that didn't change
 * keep every prop they had.
 *
 * Kept as the caller gives it: a callback left out (`undefined`, a
 * viewer's) stays out, and comes back with the same stand-in.
 */
export function useStableCallbacks<T extends { [K in keyof T]: AnyCallback | undefined }>(
  callbacks: T
): T {
  const latestRef = useRef(callbacks);
  latestRef.current = callbacks;
  const standInsRef = useRef<Partial<Record<keyof T, AnyCallback>>>({});
  const out = {} as T;
  for (const key of Object.keys(callbacks) as (keyof T)[]) {
    if (!callbacks[key]) {
      out[key] = undefined as T[keyof T];
      continue;
    }
    const standIns = standInsRef.current;
    standIns[key] ??= (...args) => (latestRef.current[key] as AnyCallback | undefined)?.(...args);
    out[key] = standIns[key] as T[keyof T];
  }
  return out;
}
