import type { z } from "zod";
import type { ActionContext } from "./context";

/**
 * A `ToolAction` is the atomic unit the agent runtime and MCP server
 * speak. Every callable verb in the toolkit — from `workspace.sprint.create`
 * to `tool.canvas.add_sticky` — is one of these.
 *
 * The handler MUST be pure-ish: it can read/write Zustand stores and
 * call other actions, but it should not depend on React render state or
 * mounted components. Action modules are imported by the server-side
 * agent and MCP route handlers; anything that needs the DOM should go
 * through the imperative-handle registry, not through the action
 * directly.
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
  /** When true, the in-app agent UI prompts for confirmation before
   *  executing. `write` and `intent` default to true; `read` to false.
   *  A delete, remove, reset, clear or archive (by `name`) always asks in the
   *  agent chat, whatever this says (lib/agent/execute-tool.ts). */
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
   * one by one (lib/agent/execute-tool.ts describeParams), which is also what
   * the card shows if this throws. Never an id, a key or JSON.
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
   * Whether Amr may offer this action to a signed-out visitor's chat
   * (visitor AI). Defaults to true: an action runs in the visitor's own tab on
   * their own browser data, and every non-read one asks first. Set false for
   * actions whose effects go beyond that tab on their own, such as the canvas
   * actions, which broadcast to the people in a live room. A visitor live room
   * is handled separately: while this browser has one open, in any tab, the
   * visitor chat offers no actions at all (lib/realtime/live-visitor-room.ts).
   */
  visitor?: boolean;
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
