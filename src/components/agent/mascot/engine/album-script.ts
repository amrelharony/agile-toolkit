/**
 * How the album's sheets are timed: a line of `slot:ms` beats, written the way a
 * timing sheet is read. `1:500 2-5:180 [7:900 8:900]x3` holds the first picture half
 * a second, runs 2 to 5 at 180 ms each, then takes 7 and 8 in turn three times.
 * A range may run backwards (`4-1:90`).
 *
 * Pure, with no imports, so both his own clips (album-clips.ts) and his visitors'
 * acts (company/acts.ts) use it.
 */

/** One picture of a sheet, 1 to 8, and how long it shows. */
export type Beat = readonly [slot: number, ms: number];

const BEAT = /^([1-8])(?:-([1-8]))?:(\d+)$/;

/** Read a line of beats. It throws on anything it can't read: these are written by hand. */
export function beats(line: string): Beat[] {
  const out: Beat[] = [];
  let group: Beat[] | null = null;
  const words = line
    .replace(/\[/g, " [ ")
    .replace(/\]/g, " ] ")
    .replace(/\]\s+x/g, "]x")
    .trim()
    .split(/\s+/);
  for (const word of words) {
    if (word === "[") {
      if (group) throw new Error(`a group in a group: ${line}`);
      group = [];
      continue;
    }
    const end = /^\](?:x(\d+))?$/.exec(word);
    if (end) {
      if (!group) throw new Error(`a group closed that never opened: ${line}`);
      const n = Number(end[1] ?? 1);
      for (let i = 0; i < n; i++) out.push(...group);
      group = null;
      continue;
    }
    const m = BEAT.exec(word);
    if (!m) throw new Error(`not a beat: ${word} in ${line}`);
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    const ms = Number(m[3]);
    const step = to < from ? -1 : 1;
    for (let slot = from; slot !== to + step; slot += step) (group ?? out).push([slot, ms]);
  }
  if (group) throw new Error(`a group left open: ${line}`);
  return out;
}

/** How long a run of beats takes, in ms. */
export const beatsMs = (list: readonly Beat[]): number => list.reduce((sum, [, ms]) => sum + ms, 0);

/** The slot showing `ms` into a run of beats; past the end, its last (or round again). */
export function slotAt(list: readonly Beat[], ms: number, loop = false): number {
  const total = beatsMs(list);
  let t = Math.max(0, ms);
  if (loop && total > 0) t %= total;
  for (const [slot, hold] of list) {
    if (t < hold) return slot;
    t -= hold;
  }
  return list[list.length - 1][0];
}
