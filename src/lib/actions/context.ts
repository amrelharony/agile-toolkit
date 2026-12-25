/**
 * Context passed to every action handler.
 *
 * - `userId` is the authenticated user (always present — auth gating
 *   happens at the route layer before the handler runs).
 * - `source` lets handlers branch on caller: a write action invoked from
 *   the UI might trigger a toast; the same action invoked over MCP
 *   skips the toast. Only "mcp" is passed in the app now; "agent" was the
 *   in-app chat, and the tests still pass it and "ui".
 * - `confirm` lets a caller with a person in front of it approve a handler
 *   marked `requiresConfirmation: true`. Nothing supplies it now: the in-app
 *   chat that asked was removed.
 */
export type ActionSource = "ui" | "agent" | "mcp";

export interface ActionContext {
  userId: string;
  source: ActionSource;
  /** Resolves true if approved, false if denied. MCP and UI callers leave it
   *  undefined and the handler must assume approval.
   *
   *  SECURITY NOTE: over MCP there is no interactive channel, so
   *  `requiresConfirmation` / `ctx.confirm` gates are NOT enforced — a valid
   *  PAT can invoke destructive/terminal actions with no out-of-band
   *  approval. `requiresConfirmation` is therefore a UI affordance, not a
   *  server-side authorization control. If you need to restrict what a PAT
   *  can do (e.g. a read-only or no-destructive token), gate it at the
   *  transport/route on the action's `category` — do not rely on this hook. */
  confirm?: (summary: string) => Promise<boolean>;
  /** Squad-profile scope for this call. Empty array = unscoped (the
   *  caller has full workspace reach, equivalent to the workspace
   *  owner). Non-empty = the caller is acting as one or more of these
   *  squad profiles; handlers may use this to filter reads and to
   *  attribute writes via history_events.squad_profile_id. Always
   *  defined (an array, possibly empty) so handlers can read it
   *  without null-checks. */
  squadProfileIds: string[];
}

export function makeContext(
  userId: string,
  source: ActionSource,
  confirm?: ActionContext["confirm"],
  squadProfileIds: readonly string[] = []
): ActionContext {
  return { userId, source, confirm, squadProfileIds: [...squadProfileIds] };
}
