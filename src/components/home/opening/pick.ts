/**
 * Which opening this visit gets. Every one of them comes round once before any comes
 * round again: they are dealt from a shuffled pack kept in this browser, so a visitor
 * who comes every day sees something new for about eleven weeks. The next one is dealt
 * ahead, so the head script (OPENING_BOOT_SCRIPT, lib/theme/opening-boot.ts) knows
 * before the first paint which place to leave room for.
 *
 * Pure: the storage, the clock and the dice are passed in.
 */

import type { StageId } from "@/components/agent/mascot/engine/company/stage-sheets";
import { standsOf } from "@/components/agent/mascot/engine/company/visit";
import { OPENING_KEY } from "@/lib/theme/opening-boot";
import { FIRST, OPENINGS, actOf, isEvening, openingOf, type Opening } from "./openings";

/** Where the pack is kept; all it needs of a Storage. */
export type Keep = Pick<Storage, "getItem" | "setItem">;

interface Pack {
  /** Dealt next. */
  next?: string;
  /** Its place, for the head script. */
  place?: string;
  /** Still in the pack, the top one last. */
  left?: string[];
}

function read(storage: Keep | null): Pack {
  try {
    const kept = JSON.parse(storage?.getItem(OPENING_KEY) ?? "{}") as Pack | null;
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}

const castOf = (o: Opening): readonly string[] => standsOf(actOf(o)).cast.map(([id]) => id);

function shuffled(random: () => number, but?: string): string[] {
  const list = OPENINGS.map((o) => o.code as string).filter((code) => code !== but);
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
  left: string[],
  last: Opening,
  late: boolean,
  random: () => number
): string | undefined {
  const other = (o: Opening) =>
    o.place !== last.place && !castOf(o).some((id) => castOf(last).includes(id));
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
  const known = (code: unknown): code is StageId => typeof code === "string" && !!openingOf(code);
  const code = known(pack.next) ? pack.next : FIRST;
  const opening = openingOf(code) as Opening;
  let left = Array.isArray(pack.left) ? pack.left.filter(known) : [];
  // Dealt out: shuffle them all again, whatever has been added since among them.
  if (!left.length) left = shuffled(random, code) as StageId[];
  const next = deal(left, opening, isLate(now), random) ?? FIRST;
  try {
    storage?.setItem(
      OPENING_KEY,
      JSON.stringify({ next, place: openingOf(next)?.place, left } satisfies Pack)
    );
  } catch {
    // Full or blocked: every visit gets the first one, which is better than none.
  }
  return opening;
}
