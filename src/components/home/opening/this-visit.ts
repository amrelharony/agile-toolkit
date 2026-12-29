/**
 * The opening this visit has had: home opened again in the same visit shows how it ended.
 * A module of its own, since the panel wants to know its place before the show's code is
 * here (opening-panel.tsx).
 */

import type { Opening } from "./openings";

/** Gone from home for longer than this, coming back to it is a visit of its own. */
const SAME_VISIT_MS = 30 * 60_000;

let played: { code: string; place: string; at: number } | null = null;

export function notePlayed({ code, place }: Opening): void {
  played = { code, place, at: Date.now() };
}

export const playedLately = (): { code: string; place: string } | null =>
  played && Date.now() - played.at < SAME_VISIT_MS ? played : null;

/** Test-only. */
export function __forgetPlayedForTests(): void {
  played = null;
}
