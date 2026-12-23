/**
 * What a line's or an arrow's ends are stuck to, as it is stored
 * (canvas/lib/stuck-ends keeps them there).
 */

import type { WhiteboardLine, WhiteboardObject } from "@/lib/stores/workspace-types";

/** One of a line's two ends. */
export type LineEnd = "start" | "end";

/** Where on an object: across and down its box, 0 to 1, before its turn. */
export type Spot = [number, number];

/** What an end is stuck to, and where on it. */
export interface StuckEnd {
  id: string;
  at: Spot;
}

export const isLine = (o: WhiteboardObject | undefined | null): o is WhiteboardLine =>
  o?.type === "line" || o?.type === "arrow";

/** What `end` is stuck to, or null. */
export function stuckEnd(line: WhiteboardLine, end: LineEnd): StuckEnd | null {
  const id = end === "start" ? line.fromId : line.toId;
  const at = end === "start" ? line.fromAt : line.toAt;
  return id && at ? { id, at } : null;
}

/** The fields that stick `end` there, or let it go. */
export function endFields(end: LineEnd, stuck: StuckEnd | null): Partial<WhiteboardLine> {
  return end === "start"
    ? { fromId: stuck?.id, fromAt: stuck?.at }
    : { toId: stuck?.id, toAt: stuck?.at };
}

/**
 * A copied line's ends, in place: stuck to the copy of what the original
 * was stuck to (`copyOf`), or to nothing.
 */
export function restickCopy(
  copy: WhiteboardObject,
  copyOf: (id: string) => string | undefined
): void {
  if (!isLine(copy)) return;
  for (const end of ["start", "end"] as const) {
    const s = stuckEnd(copy, end);
    const id = s && copyOf(s.id);
    Object.assign(copy, endFields(end, s && id ? { id, at: s.at } : null));
  }
}
