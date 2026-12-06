"use client";

import { useEffect, useMemo } from "react";
import { normalizeIcebreakerGames, type IcebreakerGamesState } from "@/lib/icebreaker/games-state";
import { hydrateIcebreakerGames, useIcebreakerGames } from "@/lib/icebreaker/games-store";

/**
 * The team's game lists, read clean (rehydrated on first use). A module of
 * its own, so each game's chunk loads it without the other games' editors.
 */
export function useGameLists(): IcebreakerGamesState {
  useEffect(() => {
    void hydrateIcebreakerGames();
  }, []);
  const lineups = useIcebreakerGames((s) => s.lineups);
  const statements = useIcebreakerGames((s) => s.statements);
  const bingoLists = useIcebreakerGames((s) => s.bingoLists);
  const drawWords = useIcebreakerGames((s) => s.drawWords);
  const escapeResults = useIcebreakerGames((s) => s.escapeResults);
  return useMemo(
    () => normalizeIcebreakerGames({ lineups, statements, bingoLists, drawWords, escapeResults }),
    [lineups, statements, bingoLists, drawWords, escapeResults]
  );
}
