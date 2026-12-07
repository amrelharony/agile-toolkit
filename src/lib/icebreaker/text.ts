import { shareableText } from "@/lib/realtime/sanitize";

/**
 * One line of the host's own game text (a pair's side, a teller's
 * statement, a list's line), made safe to show and share: one line, no
 * hidden or bidi characters, cut to `max`; "" for anything that isn't text.
 * The room's own rule (`shareableText`), so a game never sends what the
 * phones would refuse. A leaf of its own: the page's tab store reads with it
 * and loads nothing else of the games.
 */
export function cleanGameLine(text: unknown, max: number): string {
  return typeof text === "string" ? shareableText(text, max) : "";
}
