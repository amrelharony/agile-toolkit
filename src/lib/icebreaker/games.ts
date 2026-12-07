/**
 * Which Ice Breaker activities can be played on the page ("Play it here"),
 * and how. Tiny on purpose: the page loads it with the catalog, and every
 * game, deck and the quiz engine load only on first use.
 *
 * Pure: no React, no store, no AI.
 */

/** The games the page can run. */
export const ICEBREAKER_GAMES = [
  "two-truths",
  "rather",
  "spectrum",
  "draw",
  "bingo",
  "escape",
] as const;
export type IcebreakerGame = (typeof ICEBREAKER_GAMES)[number];

/** Catalog id → the game it plays. */
export const PLAYABLE: Readonly<Record<string, IcebreakerGame>> = Object.freeze({
  "q-1": "two-truths",
  "q-5": "rather",
  "q-11": "spectrum",
  "g-3": "draw",
  "ag-6": "bingo",
  "g-11": "escape",
});

/** The games this build plays. Guess the Drawing, Bingo and Escape the Release come next. */
export const PLAYABLE_BUILT: readonly IcebreakerGame[] = Object.freeze([
  "two-truths",
  "rather",
  "spectrum",
]);

/** The games that can also run on everyone's phones (the quiz room). */
export const LIVE_GAMES: readonly IcebreakerGame[] = Object.freeze([
  "two-truths",
  "rather",
  "escape",
]);

export function isIcebreakerGame(v: unknown): v is IcebreakerGame {
  return typeof v === "string" && (ICEBREAKER_GAMES as readonly string[]).includes(v);
}

/** The game an activity plays here, or null when it has none (or none built yet). */
export function gameOfActivity(activityId: string | null | undefined): IcebreakerGame | null {
  if (!activityId) return null;
  const game = PLAYABLE[activityId];
  return game && PLAYABLE_BUILT.includes(game) ? game : null;
}

/** The activity a built game belongs to (for `?play=<game>`), or null. */
export function activityOfGame(game: string | null | undefined): string | null {
  if (!isIcebreakerGame(game) || !PLAYABLE_BUILT.includes(game)) return null;
  return Object.keys(PLAYABLE).find((id) => PLAYABLE[id] === game) ?? null;
}

/** Whether a game can be played on everyone's phones too. */
export function playsLive(game: IcebreakerGame): boolean {
  return LIVE_GAMES.includes(game);
}
