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
 * A change the owner is always asked about: a write or intent whose name
 * starts with delete, remove, reset, clear or archive (`delete`,
 * `remove_check_in`, `archive_dimension`; not `unarchive`). It asks even when
 * the action declares `requiresConfirmation: false` and even under Approve
 * all (lib/agent/execute-tool.ts), which is what lets the owner's chat say
 * "Amr asks before deleting or resetting anything". A read never is.
 *
 * The same rule gives an MCP tool its `destructiveHint`
 * (registry.toMcpTools), so an outside client is told about the same actions.
 */
export function isDestructiveAction(action: Pick<AnyToolAction, "name" | "category">): boolean {
  if (action.category === "read") return false;
  const [first = ""] = action.name.toLowerCase().split(/[^a-z0-9]+/);
  return DESTRUCTIVE_VERBS.has(first);
}
