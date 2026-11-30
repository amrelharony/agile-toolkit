/**
 * Feedback Studio's store (`agile-toolkit:feedback-studio`), shared by the
 * page and Amr's verbs in the same tab, so a note or round Amr sets up
 * shows on the page at once.
 *
 * It skips hydration at load like every tool store; the page and the verbs
 * call `hydrateFeedbackStudio()` before they read or write, so a write
 * never lands on the empty starting state and overwrites what was saved.
 * Writes go through `updateFeedbackStudio`, which starts from the clean
 * data (./state.ts), stores it clean and refuses a write past the synced
 * row's cap, or one that would leave more notes or asks than the store
 * keeps (the reader would silently drop the oldest).
 *
 * No "use client": the verbs import it, and on the server the store is an
 * empty, unpersisted stand-in the MCP handlers never use (they patch the
 * user's synced row with serverPatchUserStateBlob).
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  FEEDBACK_STUDIO_INITIAL,
  FEEDBACK_STUDIO_STORE,
  feedbackStateFits,
  feedbackStudioOverCap,
  normalizeFeedbackStudioState,
  type FeedbackStudioState,
} from "./state";

export { FEEDBACK_STUDIO_STORE_KEY } from "./state";

export const useFeedbackStudio = createPersistedStore<FeedbackStudioState>(
  FEEDBACK_STUDIO_STORE,
  FEEDBACK_STUDIO_INITIAL
);

/** Read back what this browser saved, once. */
export async function hydrateFeedbackStudio(): Promise<void> {
  const persist = useFeedbackStudio.persist;
  if (!persist || persist.hasHydrated()) return;
  try {
    await persist.rehydrate();
  } catch {
    /* storage blocked: the store works in memory */
  }
}

/** Whether this browser's saved data has been read back (writes wait for it). */
export function feedbackStudioReady(): boolean {
  return useFeedbackStudio.persist?.hasHydrated() ?? false;
}

/** The store's data, clean. */
export function feedbackStudioState(): FeedbackStudioState {
  const s = useFeedbackStudio.getState();
  return normalizeFeedbackStudioState({ notes: s.notes, asks: s.asks });
}

/**
 * Why a write didn't happen: not read back yet, nothing to write, too big
 * to save, or more notes or asks than the store keeps.
 */
export type FeedbackWrite =
  | { ok: true }
  | { ok: false; reason: "not_ready" | "unchanged" | "too_large" | "full" };

/**
 * Change the data, starting from the clean copy. Every write waits for
 * `hydrateFeedbackStudio`: before it the store holds only the empty
 * starting state, and persisting that would overwrite what was saved. A
 * write that would pass the synced row's cap is refused, and so is one
 * that holds more notes or asks than the store keeps: the reader keeps the
 * newest, so the oldest would go without a word.
 */
export function updateFeedbackStudio(
  fn: (state: FeedbackStudioState) => FeedbackStudioState | null
): FeedbackWrite {
  if (!feedbackStudioReady()) return { ok: false, reason: "not_ready" };
  const before = feedbackStudioState();
  const next = fn(before);
  if (!next) return { ok: false, reason: "unchanged" };
  if (feedbackStudioOverCap(next)) return { ok: false, reason: "full" };
  const clean = normalizeFeedbackStudioState(next);
  // A write that doesn't grow the data is always taken (a delete, a clear).
  if (!feedbackStateFits(clean) && jsonBytes(clean) > jsonBytes(before)) {
    return { ok: false, reason: "too_large" };
  }
  useFeedbackStudio.setState({ notes: clean.notes, asks: clean.asks });
  return { ok: true };
}
