import { toast } from "@/lib/utils/toast";

export interface UndoableAction {
  /** What happened, past tense: "Deleted “Late standups”", "Cleared 12 cards". */
  label: string;
  description?: string;
  /** Perform the change. */
  apply: () => void;
  /** Put things back exactly as they were before `apply`. */
  revert: () => void;
  /** How long the Undo button stays available (default 8 s). */
  durationMs?: number;
  /**
   * `"undo"` (default) for a destructive change: always shown, never merged.
   * `"success"` for a change that destroys nothing (a write to another
   * tool, a hand-off): it follows the success policy (waits for a dialog to
   * close or typing to stop) and keeps its Undo button.
   */
  kind?: "undo" | "success";
  /**
   * Toast id. With `kind: "success"`, a repeat with the same id while the
   * toast is still open updates it in place, and its Undo then takes back
   * every change the toast covers, newest first.
   */
  id?: string;
  /**
   * Whether a repeat with the same `id` while the toast is open chains the
   * reverts (default true, see `id`). With false the newer toast's Undo
   * takes back only its own change: for a pinned id whose label speaks of
   * one change ("Saved your answers"), where two saves are two rounds.
   */
  chain?: boolean;
  /**
   * Keep the toast when the page changes (default false: see
   * `dismissUndoToasts`). Only for a `revert` that writes to a store and so
   * works from any page, and a change that moves to another page itself.
   */
  keepOnNavigate?: boolean;
}

/**
 * Run a change and offer Undo in a toast (`kind: "success"` for one that
 * destroys nothing).
 *
 * Most deletes in the tools were instant and permanent, and only three tools
 * had any undo. Capture whatever `revert` needs before calling (the deleted
 * item, the previous list) — this helper only sequences the calls and the
 * toast. Undo works once; a second click is ignored.
 *
 *   const card = cards.find((c) => c.id === id)!;
 *   undoable({
 *     label: `Deleted “${card.text}”`,
 *     apply: () => removeCard(id),
 *     revert: () => restoreCard(card),
 *   });
 */
export function undoable({
  label,
  description,
  apply,
  revert,
  durationMs = 8000,
  kind = "undo",
  id: toastId,
  chain = true,
  keepOnNavigate = false,
}: UndoableAction) {
  apply();
  let undone = false;
  // A toast id reused while its toast is still open updates that toast in
  // place (the executor's dedupe), which replaces its Undo button. Chain the
  // reverts so that Undo still takes back everything the toast covers,
  // newest first: two edits to one backlog item, two hand-offs that share a
  // title. `chain: false` keeps each change's Undo to itself.
  const chainKey = chain ? toastId : undefined;
  const now = Date.now();
  const prev = chainKey !== undefined ? revertChains.get(chainKey) : undefined;
  const fullRevert =
    prev && now - prev.at < CHAIN_MAX_AGE_MS
      ? () => {
          revert();
          prev.revert();
        }
      : revert;
  if (chainKey !== undefined) revertChains.set(chainKey, { revert: fullRevert, at: now });
  const endChain = () => {
    if (chainKey !== undefined && revertChains.get(chainKey)?.revert === fullRevert) {
      revertChains.delete(chainKey);
    }
  };
  // Always the plain helper: the kind (not the helper) decides the policy.
  const id = toast(label, {
    // Undo toasts always show (even in a ceremony or Focus), stay 8 s and
    // are never merged with another Undo. A success keeps the Undo button
    // and the 8 s, and follows the success policy.
    kind,
    ...(toastId !== undefined ? { id: toastId } : {}),
    description,
    duration: durationMs,
    // Every Undo toast can be closed, whatever its kind and on any device.
    closeButton: true,
    onDismiss: () => {
      openUndoToasts.delete(id);
      endChain();
    },
    onAutoClose: () => {
      openUndoToasts.delete(id);
      endChain();
    },
    action: {
      label: "Undo",
      onClick: () => {
        if (undone) return;
        undone = true;
        endChain();
        fullRevert();
      },
    },
  });
  if (id !== undefined && !keepOnNavigate) openUndoToasts.add(id);
  return id;
}

/**
 * Remove the items `match` picks from a list held in state, with Undo.
 *
 * `update` is a functional setter (a useState / usePersisted setter, or a
 * wrapper around a store action). Undo puts each removed item back at its
 * old position in the list as it is then, so an edit made to another item
 * in the meantime survives — restoring a snapshot of the whole list would
 * silently throw that edit away.
 *
 *   removeWithUndo({
 *     label: `Deleted “${step.title}”`,
 *     update: setSteps,
 *     match: (s) => s.id === step.id,
 *   });
 */
export function removeWithUndo<T>({
  label,
  description,
  update,
  match,
  durationMs,
}: {
  label: string;
  description?: string;
  update: (fn: (list: readonly T[]) => T[]) => void;
  match: (item: T) => boolean;
  durationMs?: number;
}) {
  let removed: { item: T; index: number }[] = [];
  return undoable({
    label,
    description,
    durationMs,
    apply: () =>
      update((list) => {
        // Reset first: React may run an updater twice (StrictMode).
        removed = [];
        const kept: T[] = [];
        list.forEach((item, index) => {
          if (match(item)) removed.push({ item, index });
          else kept.push(item);
        });
        return kept;
      }),
    revert: () =>
      update((list) => {
        const next = [...list];
        for (const { item, index } of removed) next.splice(Math.min(index, next.length), 0, item);
        return next;
      }),
  });
}

/** Undo toasts still on screen, but for those kept across pages (`keepOnNavigate`). */
const openUndoToasts = new Set<string | number>();

/**
 * The revert behind each open toast id (see `undoable`). An entry ends when
 * its toast closes or is undone; one older than this is never chained (a
 * toast the policy dropped fires no close callback).
 */
const revertChains = new Map<string, { revert: () => void; at: number }>();
const CHAIN_MAX_AGE_MS = 60_000;

/**
 * Close every open Undo toast that belongs to its page. The app shell calls
 * this on navigation: a revert that restores a page's local state can't work
 * once that page has unmounted, and an Undo that silently does nothing is
 * worse than none.
 */
export function dismissUndoToasts(): void {
  openUndoToasts.forEach((id) => toast.dismiss(id));
  openUndoToasts.clear();
  revertChains.clear();
}
