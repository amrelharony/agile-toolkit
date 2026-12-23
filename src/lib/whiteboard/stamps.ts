/**
 * Stamps: an emoji a person leaves on an object, there until they take it
 * off (the board's reactions, keys 1 to 6, fade).
 *
 * They are kept on the object, by person, each person's own in a slot of
 * its own with a count of their changes to it (`at`). Two people stamping
 * one note in the same moment is the usual case, not a rare one, and a
 * whole object goes to whoever wrote it last (diff-sync); a slot at a
 * time, the later of the two, nobody's is lost, and everyone ends up with
 * the same. That is also why someone's last stamp taken off leaves an
 * empty slot: with none, an older copy would bring it back.
 *
 * A stamp is no edit of the object: it takes no undo step, an undo leaves
 * the stamps as they are, and a copy starts without any.
 */

import type { ObjectStamps, StampSlot, WhiteboardObject } from "@/lib/stores/workspace-types";
import { takesPin } from "./comment-pin";

/** The six stamps, in order: the board's quick reactions. */
export const STAMPS = [
  { emoji: "👍", name: "thumbs up" },
  { emoji: "❤️", name: "heart" },
  { emoji: "😂", name: "laughing" },
  { emoji: "🎉", name: "party" },
  { emoji: "🤔", name: "thinking" },
  { emoji: "👀", name: "eyes" },
] as const;

export type StampEmoji = (typeof STAMPS)[number]["emoji"];

/** Most people one object keeps stamps of, and the most one of them has on it. */
export const MAX_STAMP_PEOPLE = 500;
export const MAX_STAMPS_EACH = STAMPS.length;

/** Whether `o` takes stamps: anything with a box, as a comment does. */
export const takesStamps = takesPin;

/** Whether `person` has `emoji` on `o`. */
export function hasStamp(o: WhiteboardObject, person: string, emoji: string): boolean {
  return o.stamps?.[person]?.e.includes(emoji) ?? false;
}

/** `o`'s stamps with `person`'s `emoji` put on, or taken off. */
export function withStamp(
  o: WhiteboardObject,
  person: { id: string; name?: string },
  emoji: StampEmoji,
  on: boolean
): ObjectStamps {
  const slot = o.stamps?.[person.id];
  const others = (slot?.e ?? []).filter((e) => e !== emoji);
  const next: StampSlot = {
    e: on ? [...others, emoji] : others,
    at: (slot?.at ?? 0) + 1,
    ...(person.name ? { n: person.name } : {}),
  };
  return { ...o.stamps, [person.id]: next };
}

/**
 * Two copies' stamps as one: each person's slot from the copy where it is
 * later (`at`). `a` or `b` itself when it already says it all.
 */
export function mergeStamps(
  a: ObjectStamps | undefined,
  b: ObjectStamps | undefined
): ObjectStamps | undefined {
  if (!b || a === b) return a;
  if (!a) return b;
  const out: ObjectStamps = { ...a };
  let fromB = 0;
  for (const [person, slot] of Object.entries(b)) {
    const held = a[person];
    if (held && !laterSlot(slot, held)) continue;
    out[person] = slot;
    fromB += 1;
  }
  if (fromB === 0) return a;
  return fromB === Object.keys(out).length ? b : out;
}

/** Whether slot `x` is the later. At the same count (one person, two tabs), an order both sides agree on. */
function laterSlot(x: StampSlot, y: StampSlot): boolean {
  if (x.at !== y.at) return x.at > y.at;
  return x.e.join() > y.e.join();
}

/** `o` with `stamps` as its own: `o` itself when it has them already. */
export function withStamps<T extends WhiteboardObject>(o: T, stamps: ObjectStamps | undefined): T {
  if (o.stamps === stamps) return o;
  const next = { ...o };
  if (stamps) next.stamps = stamps;
  else delete next.stamps;
  return next;
}

/**
 * `updates` with the stamps `board` has by now: a write made from a copy
 * read a moment ago (a drag's, a bar's) leaves on what landed since.
 */
export function keepingStamps(
  updates: WhiteboardObject[],
  board: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const stamped = new Map<string, ObjectStamps>();
  for (const o of board) if (o.stamps) stamped.set(o.id, o.stamps);
  if (stamped.size === 0) return updates;
  return updates.map((o) => withStamps(o, mergeStamps(o.stamps, stamped.get(o.id))));
}

/** One emoji on an object: how many people's, and whose. */
export interface StampCount {
  emoji: string;
  /** What a screen reader calls it. */
  name: string;
  people: { id: string; name?: string }[];
}

const NAMES = new Map<string, string>(STAMPS.map((s) => [s.emoji, s.name]));

/** The stamps on `o`, one entry per emoji in the picker's order, one it doesn't know after them. */
export function stampCounts(o: WhiteboardObject): StampCount[] {
  if (!o.stamps) return [];
  const found = new Map<string, StampCount>();
  for (const [id, slot] of Object.entries(o.stamps)) {
    for (const emoji of slot.e) {
      const count = found.get(emoji) ?? { emoji, name: NAMES.get(emoji) ?? emoji, people: [] };
      count.people.push({ id, ...(slot.n ? { name: slot.n } : {}) });
      found.set(emoji, count);
    }
  }
  const known = STAMPS.flatMap((s) => found.get(s.emoji) ?? []);
  return known.concat(Array.from(found.values()).filter((c) => !NAMES.has(c.emoji)));
}

/** "👍 2  🎉 1": the stamps in a line of text, for an export. */
export function stampsLine(o: WhiteboardObject): string {
  return stampCounts(o)
    .map((c) => `${c.emoji} ${c.people.length}`)
    .join("  ");
}
