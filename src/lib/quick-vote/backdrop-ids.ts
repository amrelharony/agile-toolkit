/**
 * The pictures a "Pin on a picture" round can be pinned on: their ids and
 * names only, so the page, the round check and Amr's actions can name them
 * without loading the drawings (./backdrops.ts, which load with the grid).
 *
 * `own` is the host's own picture: it stays on the host's screen, is never
 * stored or sent, and only its id is kept with the round.
 *
 * Pure, no imports.
 */

/** Quick Vote's own ink drawings, in the order the picker shows them. */
export const PIN_BACKDROP_IDS = ["grid", "target", "road", "mountain", "weather", "sea"] as const;
export type PinBackdropId = (typeof PIN_BACKDROP_IDS)[number];

/** The host's own picture (kept as this id only: the file is never stored or sent). */
export const OWN_BACKDROP = "own";

/** A picture a round may name: a drawing, or the host's own. */
export type PinBackdrop = PinBackdropId | typeof OWN_BACKDROP;

/** The picture a new pin round starts on. */
export const DEFAULT_BACKDROP: PinBackdropId = "grid";

const NAMES: Record<PinBackdrop, string> = {
  grid: "Plain grid",
  target: "Target",
  road: "Road",
  mountain: "Mountain",
  weather: "Weather",
  sea: "Sea",
  own: "Your own picture",
};

export function isPinBackdropId(v: unknown): v is PinBackdropId {
  return typeof v === "string" && (PIN_BACKDROP_IDS as readonly string[]).includes(v);
}

export function isPinBackdrop(v: unknown): v is PinBackdrop {
  return v === OWN_BACKDROP || isPinBackdropId(v);
}

/** A picture's name, as the picker shows it; null for an id that isn't one. */
export function backdropName(id: string | null | undefined): string | null {
  return isPinBackdrop(id) ? NAMES[id] : null;
}

/**
 * The line a saved round says about its picture: which drawing, or that it
 * was the host's own and isn't kept. Null for an id that isn't one.
 */
export function pinnedOnLine(id: string | null | undefined): string | null {
  if (id === OWN_BACKDROP) return "Pinned on your own picture (not saved).";
  return isPinBackdropId(id) ? `Pinned on the ${NAMES[id].toLowerCase()} picture.` : null;
}
