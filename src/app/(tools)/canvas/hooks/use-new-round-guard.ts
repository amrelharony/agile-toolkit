"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { sayBoardNote } from "../lib/board-note";

/** How long after Reveal turns into New round a press there is still taken as meant for Reveal. */
export const NEW_ROUND_GUARD_MS = 1000;

/**
 * Why a press on New round that came too soon did nothing (a board note).
 * It says what happened, never to press again: such a press is most often
 * a double-click's second, meant for Reveal, and New round clears
 * everyone's votes before they're read.
 */
export const NEW_ROUND_TOO_SOON_NOTE = "No new round: votes just revealed";

/**
 * A vote's Reveal turns into New round in its place, under the pointer
 * and the keyboard's focus, as this screen reveals or a teammate's reveal
 * lands. Whether a press on New round now comes too soon after that to be
 * meant for it: the second click of a double-click on Reveal, Enter
 * pressed twice, two people pressing Reveal together. New round clears
 * the votes for everyone, so such a press does nothing. `newRound`: the
 * control is New round now; one that was so from the start isn't held.
 * `voteIds`: the votes it acts on, for a control that stays put as the
 * selection changes (the bar, the More sheet). Picking other votes isn't
 * a reveal: a control that turns into New round with them isn't held.
 *
 * A press held so is never dropped without a word: the board says why
 * (NEW_ROUND_TOO_SOON_NOTE, in its status slot), so a double-click on
 * Reveal hears that nothing was cleared, and whoever meant a new round
 * knows it hasn't started.
 */
export function useNewRoundTooSoon(
  newRound: boolean,
  voteIds: readonly string[] = []
): () => boolean {
  const of = [...voteIds].sort().join(",");
  const since = useRef({ newRound, of, at: Number.NEGATIVE_INFINITY });
  useLayoutEffect(() => {
    const was = since.current;
    if (was.of !== of) since.current = { newRound, of, at: Number.NEGATIVE_INFINITY };
    else if (was.newRound !== newRound) since.current = { newRound, of, at: Date.now() };
  }, [newRound, of]);
  return useCallback(() => {
    const tooSoon = since.current.newRound && Date.now() - since.current.at < NEW_ROUND_GUARD_MS;
    if (tooSoon) sayBoardNote(NEW_ROUND_TOO_SOON_NOTE);
    return tooSoon;
  }, []);
}
