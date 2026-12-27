/**
 * The A/B Calculator's writes, on the one store its agent verbs and next
 * step read (workspace.abTests). Store writes stamp nothing: the page
 * stamps createdAt and updatedAt, as the workspace CRUD does for agents.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { TOOL_LIST_MAX, type AbTest } from "@/lib/stores/workspace-types";
import { putBack } from "@/lib/utils/put-back";
import { putBackList } from "@/lib/utils/put-back-list";

const ws = () => useWorkspaceStore.getState();

/** Every stored row, fresh (not a render's copy). */
export const currentTests = (): AbTest[] => ws().abTests ?? [];

export const findTest = (id: string): AbTest | undefined => currentTests().find((t) => t.id === id);

export function saveTest(t: AbTest): AbTest {
  ws().upsertAbTest(t);
  return t;
}

/** Remove a row, returning it (for Undo), or null when it was already gone. */
export function removeTest(id: string): AbTest | null {
  const t = findTest(id);
  if (!t) return null;
  ws().removeAbTest(id);
  return t;
}

const lines = (note: string | undefined) => (note ?? "").split("\n");

/**
 * The test as it is `now` with one change to its guardrails and note lines
 * taken back (`prev` before it, `saved` after), for an Undo: a decision, a
 * status or a note written since stays. Null when the guardrail that comes
 * back finds no room, others having taken it since. `onKept` hears of a check
 * that stays, because it was set again since.
 */
export function checksPutBack(
  now: AbTest,
  prev: AbTest,
  saved: AbTest,
  onKept?: () => void
): AbTest | null {
  const next = { ...putBack(now, prev, saved) };
  // Others added or removed since: only the ones this change touched.
  if (next.guardrails === now.guardrails) {
    const guardrails = putBackList(
      now.guardrails ?? [],
      prev.guardrails ?? [],
      saved.guardrails ?? [],
      (g) => g.name.trim().toLowerCase(),
      onKept
    );
    if (guardrails.length > Math.max(TOOL_LIST_MAX.abGuardrails, prev.guardrails?.length ?? 0)) {
      return null;
    }
    if (guardrails.length > 0) next.guardrails = guardrails;
    else delete next.guardrails;
  }
  // A note written on since: only the lines this change added go.
  if (now.note !== saved.note && prev.note !== saved.note) {
    const note = putBackList(lines(now.note), lines(prev.note), lines(saved.note), (l) => l)
      .join("\n")
      .trim();
    if (note) next.note = note;
    else delete next.note;
  }
  return next;
}
