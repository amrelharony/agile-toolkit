/**
 * A weekly story's "Try this week" line: its limit and how a stored one reads.
 * Mirrors comic_stories_try_action_check (160 in migration 0035, 400 since
 * 0043, for the weekly editions' longer lines). Pure, for the portal, the
 * routes and the pages alike.
 */

import { cleanText } from "./extras";

/**
 * The longest line the database takes. The story's own routes hold it to
 * STORY_LIMITS.tryAction, the same number.
 */
export const TRY_ACTION_MAX = 400;

/** A stored line, trimmed and without control characters: whole, or null. */
export function readTryAction(raw: unknown): string | null {
  return cleanText(raw, TRY_ACTION_MAX);
}
