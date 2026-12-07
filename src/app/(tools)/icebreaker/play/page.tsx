import type { Metadata } from "next";
import { PlayView } from "./play-view";

/**
 * /icebreaker/play#bingo=… and #clues=…: a player's own bingo card, or
 * their own escape clues. Its own route, so it never loads the Ice Breaker
 * page; the round is in the link's fragment, which browsers never send to
 * the server. Each link is one team's game, so it stays out of search
 * results (and robots.ts lists it as private).
 */
export const metadata: Metadata = {
  title: "Your card",
  description:
    "Your own bingo card or escape clues for a team warm-up, made on this device from the link. Nothing you tap leaves it.",
  robots: { index: false, follow: false },
};

export default function IcebreakerPlayPage() {
  return <PlayView />;
}
