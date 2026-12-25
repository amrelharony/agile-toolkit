import type { z } from "zod";
import type { ActionContext } from "./context";

/**
 * A `ToolAction` is the atomic unit the MCP server speaks. Every callable
 * verb in the toolkit — from `workspace.sprint.create` to
 * `tool.canvas.add_sticky` — is one of these.
 *
 * The handler MUST be pure-ish: it can read/write Zustand stores and
 * call other actions, but it should not depend on React render state or
 * mounted components. Action modules are imported by the server-side MCP
 * route handler; anything that needs the DOM should go through the
 * imperative-handle registry, not through the action directly.
 */
export type ActionCategory = "read" | "write" | "intent";

export interface ToolAction<P = unknown, R = unknown> {
  /** Full id `${toolId}.${name}` — used by both Anthropic tool-use and MCP. */
  id: string;
  /** Tool group: `workspace`, `tool.canvas`, `intent`, etc. */
  toolId: string;
  /** Short verb: `create`, `move`, `cast_vote`. */
  name: string;
  category: ActionCategory;
  /** One-line description shown to the agent. */
  description: string;
  /** Longer guidance (multi-line). Optional. */
  longDescription?: string;
  paramsSchema: z.ZodType<P>;
  resultSchema?: z.ZodType<R>;
  /**
   * Whether a caller with a person in front of it should ask before running
   * this. `write` and `intent` default to true; `read` to false.
   *
   * This and the four fields below (`confirmLabel`, `confirmDetail`,
   * `wordsSchema`, `visitor`) described the actions to the in-app AI chat and
   * its confirm card. The chat was removed, so nothing reads the four any more
   * and new actions can leave them out. MCP has no card: it never read them.
   */
  requiresConfirmation?: boolean;
  /**
   * What the confirm card's button says, as a short verb phrase in sentence
   * case ("Delete this risk", "Clear the skills matrix"); the card asks it as
   * its question too. Set it on actions that ask (`requiresConfirmation: true`
   * and the intents), where the words worked out from the name would read
   * badly. Without it the card uses the tool's name and the verb from the name.
   * An action whose one verb can go either way works it out from the checked
   * params instead (Audience Wall's set_open: "Close the wall" or "Open the
   * wall"), so the button says which will happen.
   */
  confirmLabel?: string | ((params: P) => string);
  /**
   * The confirm card's detail line, in the page's own words, for an action
   * whose arguments read badly when written out one by one: a column key
   * where the page shows the column's label, a code where it shows a name, a
   * 0-based position, a 0..1 rate the page shows as a percent, or an id that
   * is the only thing saying what is being changed. Gets the checked params;
   * may read the store (it runs in the browser, before the card shows).
   * Return null or an empty string to fall back to the arguments written out
   * one by one, which is also what the card showed if this threw. Never an id, a key or JSON.
   */
  confirmDetail?: (params: P) => string | null | undefined | Promise<string | null | undefined>;
  /**
   * Where the confirm card reads the arguments' words from, in place of
   * paramsSchema; it never checks anything. The generated workspace update
   * takes its patch as a plain record (lib/actions/define-crud.ts checks the
   * merged record later), so its card would see no field's schema and show a
   * status as stored ("in_progress"). This one names the entity's own fields
   * under `patch`, so the card says "In progress".
   */
  wordsSchema?: z.ZodType<unknown>;
  /**
   * Whether the visitor chat could offer this action. False marks the actions
   * whose effects go beyond the visitor's own tab, such as the canvas actions,
   * which broadcast to the people in a live room.
   */
  visitor?: boolean;
  /**
   * Runs the action. MCP is the only caller in the app, and it runs this only
   * for an action with no `mcpHandler`: a fix made here alone reaches nobody
   * when there is one.
   */
  handler: (params: P, ctx: ActionContext) => Promise<R>;
  /**
   * Optional server-only handler used when `ctx.source === "mcp"`. MCP
   * requests run server-side where the browser Zustand workspace store
   * is a fresh empty singleton — actions that read or write workspace
   * data via `useWorkspaceStore.getState()` would silently no-op for
   * the real user. The mcpHandler reads/writes Supabase directly via
   * `src/lib/actions/server-store.ts` using `ctx.userId` (resolved
   * from the PAT bearer). Omit to fall back to `handler`.
   */
  mcpHandler?: (params: P, ctx: ActionContext) => Promise<R>;
}

/** Untyped variant used by the registry's internal storage. */
export type AnyToolAction = ToolAction<unknown, unknown>;
