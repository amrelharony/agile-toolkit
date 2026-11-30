/**
 * The Guess the teammate game open on everyone's phones on this page, for
 * Amr's browser verbs: while it is live, `remove_person` refuses anyone its
 * deck holds ("in_room"), as the page's Remove does ("End the game
 * first."). Over MCP there is no tab to ask, so a delete goes through; the
 * room keeps its own snapshot.
 *
 * The page registers the game's people while its room is live and clears
 * them when it closes; nothing else is kept. Plain module: no React, no
 * realtime import, no AI.
 */

export interface KnowLiveGame {
  kind: "game";
  /** The people the game's deck holds, by profile id. */
  profileIds: readonly string[];
}

let current: KnowLiveGame | null = null;

/** Set (or clear, with null) the game that is live on this page. */
export function registerKnowLive(game: KnowLiveGame | null): void {
  current = game ? { kind: "game", profileIds: [...game.profileIds] } : null;
}

/** The game live on this page, or null when there is none. */
export function knowLive(): KnowLiveGame | null {
  return current;
}

/** Whether a live game holds this person. */
export function inLiveGame(profileId: string): boolean {
  return current?.profileIds.includes(profileId) ?? false;
}
