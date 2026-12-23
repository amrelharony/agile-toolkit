import { z } from "zod";
import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import type { AnyToolAction } from "@/lib/actions/types";
import {
  DETAIL_FIELDS,
  dateWords,
  detailLine,
  isUuidId,
  quotedWords,
  type DetailField,
} from "@/lib/actions/confirm-words";
import { phrase, toolLabel, verbPhrase } from "./tool-label";
import type { ConfirmPrompt, ToolResultBlock, ToolUseBlock } from "./types";

interface ExecuteOptions {
  userId: string;
  /** Resolves true to proceed with a write/intent action, false to deny. `prompt` says what will run, in words. */
  confirm: (prompt: ConfirmPrompt) => Promise<boolean>;
  /**
   * When true (Approve all), skip confirm() for write/intent actions, except a
   * destructive one (isDestructiveAction), which always asks. Read still no-prompt.
   */
  autoApprove: boolean;
  /** Turn abort signal — stopping the turn (Stop, New chat, a thread switch)
   *  cancels an in-flight handler so the loop doesn't stay parked (and
   *  `streaming`) for up to the 30s timeout. Closing the panel doesn't. */
  signal?: AbortSignal;
  /**
   * Ask before EVERY non-read action, even one whose `requiresConfirmation`
   * is false, and ignore `autoApprove`. The visitor chat sets it: a visitor
   * approves each change Amr makes to their tools.
   */
  forceConfirmWrites?: boolean;
  /**
   * Only the tools offered this turn may run (the visitor chat). A name this
   * returns false for gets "Tool not available" before it is even looked up,
   * so a model can't reach an action it was never given. It is asked again
   * after a confirmation, since the answer can change while the card waits.
   */
  isAllowed?: (name: string) => boolean;
}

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
 * all, which is what lets the owner's chat say "Amr asks before deleting or
 * resetting anything". A read never is.
 */
export function isDestructiveAction(action: Pick<AnyToolAction, "name" | "category">): boolean {
  if (action.category === "read") return false;
  const [first = ""] = action.name.toLowerCase().split(/[^a-z0-9]+/);
  return DESTRUCTIVE_VERBS.has(first);
}

/**
 * A promise that rejects when `signal` aborts OR after `timeoutMs`, plus a
 * `cleanup` to call once the race settles. Without the cleanup, the timeout
 * timer keeps running (and fires) up to `timeoutMs` after the handler already
 * returned, and the abort listener stays attached — every tool call would leak
 * a dangling timer + listener across a multi-tool turn.
 */
function raceGuards(
  signal: AbortSignal | undefined,
  timeoutMs: number
): { promise: Promise<never>; cleanup: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Handler timeout after ${timeoutMs}ms`)), timeoutMs);
    if (!signal) return;
    if (signal.aborted) return reject(new Error("cancelled"));
    onAbort = () => reject(new Error("cancelled"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  };
  return { promise, cleanup };
}

/**
 * Run a single tool_use block, returning an Anthropic tool_result block
 * to feed back into the next API turn.
 *
 * Action lookup:
 *   - Try the block's exact name first (MCP format with dots).
 *   - Fall back to the dot-decoded form (Anthropic format with underscores).
 *
 * The registry's `id` is the canonical form (`workspace.sprint.create`);
 * Anthropic names munge dots to underscores (`workspace_sprint_create`),
 * so both lookups together cover both transports.
 */
// Hard cap on the size of a tool-use input. Real action params are
// always under a few KB; anything larger is a misbehaving / malicious
// model trying to exhaust memory or stall Zod validation. Same shape
// as the MCP body cap (1 MiB).
const MAX_INPUT_BYTES = 1_048_576;

export async function executeToolUse(
  block: ToolUseBlock,
  opts: ExecuteOptions
): Promise<ToolResultBlock> {
  // The turn was stopped before we got to this tool — answer it
  // with an error result rather than running it, so the tool_call isn't left
  // orphaned in the transcript.
  if (opts.signal?.aborted) {
    return { type: "tool_result", tool_use_id: block.id, content: "Cancelled.", is_error: true };
  }
  if (opts.isAllowed && !opts.isAllowed(block.name)) {
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: `Tool not available: ${block.name}`,
      is_error: true,
    };
  }
  const action = registry.resolve(block.name);
  if (!action) {
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: `Unknown tool: ${block.name}`,
      is_error: true,
    };
  }

  // Reject oversized inputs BEFORE schema validation — Zod walking a
  // 10 MB nested object is slow enough to look like a hang.
  try {
    const approx = JSON.stringify(block.input ?? {});
    if (approx.length > MAX_INPUT_BYTES) {
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content: `Input too large (${approx.length} bytes > ${MAX_INPUT_BYTES}).`,
        is_error: true,
      };
    }
  } catch {
    // JSON.stringify can throw on circular refs in `input` itself
    // (would arrive only via in-process injection, never from the wire).
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: "Input is not JSON-serialisable.",
      is_error: true,
    };
  }

  // Validate input — the model occasionally drifts from the schema.
  const parsed = (
    action.paramsSchema as {
      safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { message: string } };
    }
  ).safeParse(block.input);
  if (!parsed.success) {
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: `Invalid input for ${action.id}: ${parsed.error?.message ?? "schema violation"}`,
      is_error: true,
    };
  }

  // Confirmation gate for write / intent:
  //  - an action asks when it declares requiresConfirmation (writes and
  //    intents default to true), unless Approve all is on;
  //  - a destructive one (delete, remove, reset, clear, archive) always asks,
  //    whatever it declares, and Approve all can't switch that off;
  //  - forceConfirmWrites (visitors) asks for every non-read action whatever
  //    it declares, and Approve all can't switch that off either.
  const writes = action.category !== "read";
  const destructive = isDestructiveAction(action);
  const needsConfirm =
    destructive ||
    (action.requiresConfirmation ?? writes) ||
    (opts.forceConfirmWrites === true && writes);
  const skipConfirm = opts.autoApprove && opts.forceConfirmWrites !== true && !destructive;
  if (needsConfirm && !skipConfirm) {
    const ok = await opts.confirm(await describeAction(action, parsed.data, destructive));
    if (!ok) {
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content: `User denied execution of ${action.id}.`,
        is_error: true,
      };
    }
    // The card can wait a long time, and what may run can change meanwhile
    // (a visitor opens a live room). Ask again before running.
    if (opts.isAllowed && !opts.isAllowed(block.name)) {
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content: `Tool not available: ${block.name}`,
        is_error: true,
      };
    }
  }

  const ctx = makeContext(opts.userId, "agent");
  // Race the handler against a 30 s timeout and the abort signal. Without the
  // timeout a hung/looping handler would wedge the whole agent turn (the
  // streaming loop awaits this result); abort wins if the turn is stopped
  // mid-handler (Stop, New chat, a thread switch, sign-out, a profile change),
  // so the loop unwinds immediately. Closing the panel doesn't abort.
  // guards.cleanup tears down the timer + listener once the race settles.
  const HANDLER_TIMEOUT_MS = 30_000;
  const guards = raceGuards(opts.signal, HANDLER_TIMEOUT_MS);
  try {
    const result = await Promise.race([action.handler(parsed.data, ctx), guards.promise]);
    return {
      type: "tool_result",
      tool_use_id: block.id,
      // JSON.stringify returns `undefined` (not a string) for a void/undefined
      // handler result; coerce to "null" so the tool_result content is always a
      // string — an undefined content drops the field and yields an invalid
      // block in the next API turn. (Mirrors the MCP transport's coercion.)
      content: JSON.stringify(result) ?? "null",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      type: "tool_result",
      tool_use_id: block.id,
      content: `Handler error: ${msg}`,
      is_error: true,
    };
  } finally {
    guards.cleanup();
  }
}

// ── The confirm card's words ────────────────────────────────────────────

/** What the card names a list of ids by: their count, never the ids. */
const ID_LIST_LABEL = "Items";

/** Verbs whose thing goes into the tool ("Add a card to Retro Board?"). */
const TO_VERBS: ReadonlySet<string> = new Set([
  "add",
  "assign",
  "attach",
  "invite",
  "link",
  "post",
]);
/** Verbs whose thing leaves the tool ("Delete this sprint from your workspace?"). */
const FROM_VERBS: ReadonlySet<string> = new Set([
  "archive",
  "clear",
  "delete",
  "detach",
  "remove",
  "unlink",
]);
/** Verbs that, with nothing after them, act on the whole tool ("Reset Health Check?"). */
const WHOLE_TOOL_VERBS: ReadonlySet<string> = new Set(["clear", "reset"]);
/** Verbs that make something new: "a card", where any other verb says "this card". */
const NEW_VERBS: ReadonlySet<string> = new Set([
  "add",
  "cast",
  "create",
  "log",
  // "Open a round", "Open an incident": both open_* actions put up a new one.
  "open",
  "post",
  "raise",
  "record",
  "start",
  "suggest",
]);
/**
 * Second words that make a verb one phrase of its own: "Score and save",
 * "Check in", "Save to prioritization", "Step back", "Open or close the
 * wall". Such a verb gets no "this" or "a" put inside it.
 */
const PARTICLES: ReadonlySet<string> = new Set([
  "and",
  "back",
  "by",
  "in",
  "on",
  "or",
  "out",
  "to",
  "up",
]);
/** First words that already say which one, or read better bare ("Toggle done"). */
const NO_ARTICLE: ReadonlySet<string> = new Set([
  "a",
  "all",
  "an",
  "current",
  "done",
  "each",
  "every",
  "its",
  "my",
  "new",
  "next",
  "our",
  "settings",
  "state",
  "that",
  "the",
  "their",
  "these",
  "this",
  "those",
  "your",
]);

/**
 * What a confirm card asks before `action` runs, in words: the tool's name and
 * the verb from tool-label, a question, and the checked arguments humanised.
 * The card, its step caption and a screen reader read these, so nothing here
 * is an action id, a key name or JSON; the raw arguments are only in the
 * owner's Details on the step, never on the card. The detail line is the
 * action's own confirmDetail when it has one and it gives words, else the
 * arguments written out one by one, read against the action's wordsSchema
 * when it has one (a workspace update's patch, by the entity's own fields).
 */
async function describeAction(
  action: AnyToolAction,
  input: unknown,
  destructive: boolean
): Promise<ConfirmPrompt> {
  const { confirmLabel, ...words } = confirmWords(action, input);
  return {
    ...words,
    detail:
      (await ownDetail(action, input)) ??
      describeParams(input, action.wordsSchema ?? action.paramsSchema),
    destructive,
    ...(confirmLabel ? { confirmLabel } : {}),
  };
}

/** The action's own detail line (confirmDetail), or null when it has none, gives none or throws. */
async function ownDetail(action: AnyToolAction, input: unknown): Promise<string | null> {
  if (!action.confirmDetail) return null;
  try {
    const written = await action.confirmDetail(input);
    return typeof written === "string" && written.trim() ? written.trim() : null;
  } catch {
    return null;
  }
}

/**
 * The card's words: the verb, the tool's name and the question. Exported so a
 * test can read every registered action's question without building its
 * arguments; without `params`, a label worked out from them is left out and
 * the question comes from the verb ("Open or close the wall in Audience
 * Wall?"). The card always has its checked params.
 */
export function confirmWords(
  action: Pick<AnyToolAction, "id" | "name" | "confirmLabel">,
  params?: unknown
): Pick<ConfirmPrompt, "verb" | "title" | "question" | "confirmLabel"> {
  const label = toolLabel(action.id);
  const verb = label.verb || verbPhrase(keyWords(action.name)) || "Go ahead";
  const own = action.confirmLabel;
  const written =
    typeof own === "function" ? (params === undefined ? undefined : own(params)) : own;
  const confirmLabel = written?.trim() || undefined;
  return {
    verb,
    title: label.tool,
    question: confirmLabel ? `${confirmLabel}?` : askQuestion(label.tool, verb),
    ...(confirmLabel ? { confirmLabel } : {}),
  };
}

/** The question for a verb in a tool: "Add a card to Retro Board?", "Reset Health Check?". */
function askQuestion(tool: string, verb: string): string {
  const where = tool === "Workspace" ? "your workspace" : tool;
  const [head = "", ...object] = verb.split(" ");
  const lead = head.toLowerCase();
  if (object.length === 0) {
    if (WHOLE_TOOL_VERBS.has(lead)) return `${head} ${where}?`;
    if (FROM_VERBS.has(lead)) return `${head} this from ${where}?`;
    return `${head} in ${where}?`;
  }
  // A phrase of its own, whole: "Score and save in RICE Scoring Calculator?".
  // One that ends in "in" takes "on": "Check in on OKR Tracker?", not "in in".
  if (PARTICLES.has(object[0].toLowerCase())) {
    const last = object[object.length - 1].toLowerCase();
    return `${verb} ${last === "in" ? "on" : "in"} ${where}?`;
  }
  const into = TO_VERBS.has(lead) ? "to" : FROM_VERBS.has(lead) ? "from" : "in";
  return `${head} ${withArticle(lead, object)} ${into} ${where}?`;
}

/** Words in -s that are no plural ("Create a canvas", not "Create canvas"). */
const SINGULAR_IN_S: ReadonlySet<string> = new Set(["canvas"]);

/** The verb's thing with the article it reads best with: "a card", "this card", "the order", "stories". */
function withArticle(verb: string, object: string[]): string {
  const thing = object.join(" ");
  const first = object[0].toLowerCase();
  const last = object[object.length - 1].toLowerCase();
  // Already says which, a participle on its own ("Mark resolved", not "a
  // weighted criterion" or "this red team finding"), or a plural ("Add
  // stories"). A singular in -is or -us is no plural: "a root cause
  // analysis", "a hypothesis", "the status"; nor is a canvas.
  const participle = object.length === 1 && /(?:ed|ing)$/.test(first);
  const plural = /[^s]s$/.test(last) && !/(?:is|us)$/.test(last) && !SINGULAR_IN_S.has(last);
  if (NO_ARTICLE.has(first) || participle || plural) return thing;
  if (verb === "set") return `the ${thing}`;
  if (!NEW_VERBS.has(verb)) return `this ${thing}`;
  return `${indefinite(object[0])} ${thing}`;
}

/** "a" or "an", by the word's first sound: "an OKR", "an update", "a user". */
function indefinite(word: string): "a" | "an" {
  // An acronym is said letter by letter: "an RFC", "a KPI".
  if (word.length > 1 && word === word.toUpperCase())
    return /^[AEFHILMNORSX]/.test(word) ? "an" : "a";
  return /^(?:[aeio]|u[b-df-hj-np-tv-z]{2})/i.test(word) ? "an" : "a";
}

/** A key's or a name's words in lower case: "columnKey" → column, key; "cast_vote" → cast, vote. */
function keyWords(key: string): string[] {
  return (
    key
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

/**
 * Argument names whose words read like a form's field names ("To name") or
 * say nothing a person knows ("Class", "Odd"), in the words the page uses.
 */
const KEY_LABELS: Readonly<Record<string, string>> = {
  class: "Class of service",
  fromName: "From",
  odd: "With an odd number of people",
  toIndex: "Position",
  toName: "To",
};

/** A switch's phrase, and the argument that, when given, makes the switch do nothing. */
interface SwitchPhrase {
  readonly phrase: string;
  readonly unless?: string;
}

/**
 * Switches that read as a phrase of their own when on ("Everyone on the
 * Team page", not "From roster: yes"), and are left out when off: off is
 * what happens without them. One with `unless` is left out too when that
 * argument is given, as the action then ignores it (the Team Mixer's
 * fromRoster with its own people), so the card never says what won't happen.
 */
const SWITCH_PHRASES: Readonly<Record<string, SwitchPhrase>> = {
  force: { phrase: "Replaces any open round" },
  fresh: { phrase: "Forgets earlier rounds" },
  fromRoster: { phrase: "Everyone on the Team page", unless: "people" },
};

/** Arguments that hold a 0-based position: the card counts from 1, as a person does. */
const ZERO_BASED_KEYS: ReadonlySet<string> = new Set(["toIndex"]);

/** How many objects deep the card reads fields: a patch, and an object inside it. */
const NESTED_DEPTH = 2;

/** An argument's name in words: "columnKey" → "Column", "capacityPoints" → "Capacity points". */
function keyLabel(key: string): string {
  const own = KEY_LABELS[key];
  if (own) return own;
  const words = keyWords(key);
  // "Key" says nothing a person needs ("columnKey" is the column).
  if (words.length > 1 && words[words.length - 1] === "key") words.pop();
  return phrase(words);
}

/**
 * Whether the card leaves a value out as an id: a UUID, bare or behind a
 * short prefix ("list_3f2a…", "role-3f2a…"), under any key. Nothing that
 * only looks generated is dropped: a service called "order-service2", a
 * component "checkout-buttons2" or a flag "checkout_v2_rollout" is the one
 * thing saying what the reader approves. An argument named for an id is
 * left out by its name (isIdKey). The few that take an id of another form,
 * or an id or a name (the Picker's list, source and role; the Decision
 * Log's chosenOption; the Dependency Map's from and to), say what it points
 * at in their own words (confirmDetail).
 */
function hiddenAsId(value: string): boolean {
  return isUuidId(value);
}

/**
 * Arguments that hold a record's id under a name that doesn't say so. Only
 * names no action uses for anything else: a product canvas line's `links`
 * hold ids, but a Wardley map's and a causal loop's hold objects, so
 * update_item names its links in its own confirmDetail instead.
 */
const ID_VALUE_KEYS: ReadonlySet<string> = new Set([
  "copiedFrom",
  "supersededBy",
  "duplicateOf",
  "mergeInto",
  "pairWith",
]);

/** An id or a list of ids ("id", "sprintId", "parentID", "ids", "item_ids", "supersededBy"): no use to a person. */
function isIdKey(key: string): boolean {
  return ID_VALUE_KEYS.has(key) || /^ids?$/i.test(key) || /(?:Ids?|IDs?|_ids?)$/.test(key);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A lower-case slug: "went-well", "in_progress", "start". "PAY-12" and free text aren't. */
const SLUG = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** A schema with its wrappers off (optional, nullable, default, readonly, catch, a pipe's typed side). */
function unwrapSchema(schema: unknown): unknown {
  let s = schema;
  for (let depth = 0; depth < 8 && s instanceof z.ZodType; depth++) {
    const def = (s as unknown as { _zod: { def: Record<string, unknown> } })._zod.def;
    if (def.innerType instanceof z.ZodType) s = def.innerType;
    else if (s instanceof z.ZodPipe) s = def.in instanceof z.ZodTransform ? def.out : def.in;
    else break;
  }
  return s;
}

/** The schema of one field of an object schema, or undefined (a record, a union, no schema). */
function fieldSchema(schema: unknown, key: string): unknown {
  const obj = unwrapSchema(schema);
  return obj instanceof z.ZodObject ? (obj.shape as Record<string, unknown>)[key] : undefined;
}

/**
 * A value the schema says is internal, so the card says it in words: one of
 * an enum's values, or a lower-case slug under a `…Key` argument (a retro
 * column's key). Free text, a tracker key ("PAY-12") and a value the enum
 * doesn't have (an update's patch is checked only later) stay quoted.
 */
function isInternalValue(schema: unknown, key: string, value: string): boolean {
  const own = unwrapSchema(schema);
  if (own instanceof z.ZodEnum) return (own.options as readonly unknown[]).includes(value);
  return /(?:Key|_key)$/.test(key) && SLUG.test(value);
}

/** An internal value in words: "went-well" → "Went well", "in_progress" → "In progress". */
function internalWords(value: string): string {
  const words = value.trim().split(/[-_\s]+/);
  return phrase(words.filter(Boolean));
}

/** "1 item", "3 items": what a list the card doesn't write out comes to. */
function itemCount(n: number): string {
  return `${n} ${n === 1 ? "item" : "items"}`;
}

/**
 * One value in words: quoted text, a date ("8 Dec 2026"), a number, yes or
 * no, a short list or a count; "" to leave it out (a UUID, bare or prefixed,
 * whatever key holds it; see hiddenAsId). A list of ids is counted, never
 * written out.
 */
function valueWords(v: unknown, key?: string): string {
  if (typeof v === "string") return hiddenAsId(v) ? "" : (dateWords(v) ?? quotedWords(v));
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) {
    if (v.length === 0) return "";
    const scalars = v.every((x) => typeof x === "string" || typeof x === "number");
    const ids = v.every((x) => typeof x === "string" && hiddenAsId(x));
    if (scalars && !ids && v.length <= DETAIL_FIELDS) {
      return v
        .map((x) => valueWords(x, key))
        .filter(Boolean)
        .join(", ");
    }
    return itemCount(v.length);
  }
  return "";
}

/** One argument's value in words, by its key and its schema (see valueWords). */
function fieldWords(key: string, value: unknown, schema: unknown): string {
  if (typeof value === "string" && !hiddenAsId(value) && isInternalValue(schema, key, value)) {
    return internalWords(value);
  }
  if (typeof value === "number" && Number.isInteger(value) && ZERO_BASED_KEYS.has(key)) {
    return String(value + 1);
  }
  return valueWords(value, key);
}

/**
 * The arguments as [name, value] pairs in words. Ids are left out (a list of
 * them is counted), by their key or, under any key, when the value is one,
 * and an object's own fields stand in for it, two levels down, so a
 * workspace create's `entity` or an update's `patch` reads as its fields,
 * and so does an object inside it (a test session's charter, a product
 * canvas's intake), where the card used to show nothing for it.
 * `schema` is the arguments' schema, so a value it calls internal (an enum's,
 * a column's key) reads as words, unquoted. A switch with a phrase of its
 * own (SWITCH_PHRASES) reads as that phrase when on.
 */
function fieldsOf(input: unknown, schema: unknown, depth = 0): DetailField[] {
  if (!isPlainObject(input)) return [];
  const out: DetailField[] = [];
  for (const [key, value] of Object.entries(input)) {
    if (isIdKey(key)) {
      if (Array.isArray(value) && value.length > 0) out.push([ID_LIST_LABEL, String(value.length)]);
      continue;
    }
    const own = fieldSchema(schema, key);
    if (isPlainObject(value)) {
      if (depth < NESTED_DEPTH) out.push(...fieldsOf(value, own, depth + 1));
      continue;
    }
    const switched = typeof value === "boolean" ? SWITCH_PHRASES[key] : undefined;
    if (switched) {
      const ignored = switched.unless !== undefined && input[switched.unless] !== undefined;
      if (value && !ignored) out.push([switched.phrase, ""]);
      continue;
    }
    const words = fieldWords(key, value, own);
    const name = keyLabel(key);
    if (words && name) out.push([name, words]);
  }
  return out;
}

/** The arguments in a line: `Column: Went well · Text: “flaky CI”`, at most DETAIL_FIELDS, then a count. */
function describeParams(input: unknown, schema: unknown): string {
  return detailLine(fieldsOf(input, schema));
}
