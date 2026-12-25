import type { AnyToolAction } from "./types";

/** An action name's first word that makes the action destructive. */
const DESTRUCTIVE_VERBS: ReadonlySet<string> = new Set([
  "archive",
  "clear",
  "delete",
  "remove",
  "reset",
]);

/**
 * A change that takes something away: a write or intent whose name starts with
 * delete, remove, reset, clear or archive (`delete`, `remove_check_in`,
 * `archive_dimension`; not `unarchive`). A read never is. It gives an MCP tool
 * its `destructiveHint` (registry.toMcpTools), so an outside client can ask
 * first.
 */
export function isDestructiveAction(action: Pick<AnyToolAction, "name" | "category">): boolean {
  if (action.category === "read") return false;
  const [first = ""] = action.name.toLowerCase().split(/[^a-z0-9]+/);
  return DESTRUCTIVE_VERBS.has(first);
}
