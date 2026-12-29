/**
 * Which opening this visit gets. Every one of them comes round once before any comes
 * round again: they are dealt from a shuffled pack kept in this browser, so a visitor
 * who comes every day sees something new for about fifteen weeks. The next one is dealt
 * ahead, so the head script (OPENING_BOOT_SCRIPT, lib/theme/opening-boot.ts) knows
 * before the first paint which place to leave room for. Whatever is drawn for home after a
 * pack was shuffled goes on top of it, so somebody who has been before sees the new ones
 * first.
 *
 * Pure: the storage, the clock and the dice are passed in.
 */

import { OPENING_KEY } from "@/lib/theme/opening-boot";
import { FIRST, OPENINGS, isEvening, openingOf, type Opening } from "./openings";
import { castOf, sceneOf, type SheetId } from "./scenes";

/** Where the pack is kept; all it needs of a Storage. */
export type Keep = Pick<Storage, "getItem" | "setItem">;

interface Pack {
  /** Dealt next. */
  next?: string;
  /** Its place, for the head script. */
  place?: string;
  /** Still in the pack, the top one last. */
  left?: string[];
  /** How many openings there were then; the ones after that in the list are new. */
  of?: number;
}

/** As many as there were before a pack said so. */
const AT_FIRST = 79;

function read(storage: Keep | null): Pack {
  try {
    const kept = JSON.parse(storage?.getItem(OPENING_KEY) ?? "{}") as Pack | null;
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}

function shuffled(random: () => number, but: SheetId, from = 0): SheetId[] {
  const list = OPENINGS.slice(from)
    .map((o) => o.code)
    .filter((code) => code !== but);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Whether it's an hour for the evening's openings. */
export const isLate = (now: Date): boolean => now.getHours() >= 18 || now.getHours() < 5;

/** Deal the next one after `last`: somebody else, somewhere else, at the right time of day. */
function deal(
  left: SheetId[],
  last: Opening,
  late: boolean,
  random: () => number
): SheetId | undefined {
  const before = castOf(sceneOf(last));
  const other = (o: Opening) =>
    o.place !== last.place && !castOf(sceneOf(o)).some((id) => before.includes(id));
  const fits = [
    // After dark every other visit gets one of the evening's, while there are any.
    ...(late && random() < 0.5 ? [(o: Opening) => isEvening(o) && other(o)] : []),
    (o: Opening) => (late || !isEvening(o)) && other(o),
    (o: Opening) => (late || !isEvening(o)) && o.code !== last.code,
    (o: Opening) => o.code !== last.code,
  ];
  for (const fit of fits) {
    for (let i = left.length - 1; i >= 0; i--) {
      const o = openingOf(left[i]);
      if (o && fit(o)) return left.splice(i, 1)[0];
    }
  }
  return undefined;
}

/** This visit's opening. The one after it is dealt at once, so a reload already gets that. */
export function pickOpening(
  storage: Keep | null,
  now: Date = new Date(),
  random: () => number = Math.random
): Opening {
  const pack = read(storage);
  const known = (code: unknown): code is SheetId => typeof code === "string" && !!openingOf(code);
  const code = known(pack.next) ? pack.next : FIRST;
  const opening = openingOf(code) as Opening;
  let left = Array.isArray(pack.left) ? pack.left.filter(known) : [];
  const had = typeof pack.of === "number" ? pack.of : AT_FIRST;
  // Dealt out: shuffle them all again.
  if (!left.length) left = shuffled(random, code);
  else if (had < OPENINGS.length) {
    const added = shuffled(random, code, had).filter((c) => !left.includes(c));
    left = [...left, ...added];
  }
  const next = deal(left, opening, isLate(now), random) ?? FIRST;
  try {
    storage?.setItem(
      OPENING_KEY,
      JSON.stringify({
        next,
        place: openingOf(next)?.place,
        left,
        of: OPENINGS.length,
      } satisfies Pack)
    );
  } catch {
    // Full or blocked: every visit gets the first one, which is better than none.
  }
  return opening;
}
