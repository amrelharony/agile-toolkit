/**
 * Which tools a visitor's chat offers the model on one request (visitor AI).
 *
 * Never the whole registry, and never more than VISITOR_LIMITS.maxTools (the
 * visitor route refuses a longer list). In order:
 *
 *  1. The KB's best matches for the visitor's recent words (the first
 *     RANKED_FIRST of them), so "add a risk" finds the risk actions on any page.
 *     A weak match ("ok go") ranks nothing: it would only be noise.
 *  2. The open page's own actions (pageActions: its groups, the groups it only
 *     reads and its single verbs, reads first), or the core workspace reads on
 *     a page with none, so "add a card" on /retro works even when the words
 *     rank something else higher.
 *  3. The rest of the ranked matches, while there is room.
 *  4. Every tool the history being sent already called: the request replays
 *     those calls, and an OpenAI-compatible endpoint rejects a tool_call whose
 *     function isn't in `tools`. Their slots are kept back first, so they are
 *     never cut. The history only ever holds calls that ran, each offered
 *     when it was made: the client takes a call it won't run out of the chat
 *     (runVisitorLoop), so naming an action is never a way to be offered it.
 *
 * A plain question ("what is WSJF?", "how do I run a retro?") gets no ranked
 * matches and no changes, so Amr just answers: only the open page's reads
 * (and the history's tools, when it has any), so he can still look at the
 * page when the question turns out to be about it ("how many cards?",
 * "what's left?", "which step are we on?"). Off a tool page that is nothing.
 * Telling such a question from one about the method by its words never
 * holds ("which phase is next?"), and answering from memory about a board he
 * could have read is the costlier mistake. One that names the Scrum Guide
 * also gets the Guide's two reads (SCRUM_GUIDE_READS), first, on any page,
 * so Amr answers from the Guide's text and its credit, not from memory.
 *
 * Two rules come before all of that:
 *
 *  - Actions marked `visitor: false` (the canvas ones, which broadcast to live
 *    room peers) are never offered, not even from history.
 *  - While this browser has a visitor live room open, in this tab or another
 *    (lib/realtime/live-visitor-room.ts), no action is offered at all, not even
 *    the history's. It is all or nothing, never by name or group: Amr still
 *    answers questions.
 */

import { registry, claudeNameFromId, zodToJsonSchema } from "@/lib/actions/registry";
import type { AnyToolAction } from "@/lib/actions/types";
import { inLiveVisitorRoom } from "@/lib/realtime/live-visitor-room";
import {
  VISITOR_LIMITS,
  cutToolDescription,
  type VisitorWireTool,
} from "@/lib/visitor-ai/contract";
import { getRegistryKbIndex, matchKb } from "./mascot/kb";
import { CORE_WORKSPACE_GROUPS, pageActions, toolNamesInHistory } from "./tool-selection";
import { resolvePageTool } from "./page-tool";
import type { ChatMessage } from "./types";

/** Ranked matches taken before the page's actions; the rest come after them. */
export const RANKED_FIRST = 12;

/** Whether an action may be offered to a visitor (anything not marked `visitor: false`). */
export function isVisitorAction(a: Pick<AnyToolAction, "visitor">): boolean {
  return a.visitor !== false;
}

/** Words that open a question about the method rather than a request to act. */
const QUESTION_LEAD =
  /^(how|what|what's|whats|why|when|where|who|which|is|are|does|do|should|could|would|can you explain|explain|tell me|describe|define|difference|meaning)\b/i;
/**
 * Words that point at the visitor's own data or ask for a change: any of these
 * and the question gets tools after all ("what's in my backlog?", "how do I add
 * a card here?"). A question about how the open page stands needs none of
 * them: a plain question still gets the page's reads (selectVisitorToolIds).
 */
const ACTS_ON_DATA =
  /\b(my|mine|our|ours|us|here|this|these|current|add|create|make|rename|delete|remove|move|update|edit|change|set|mark|vote|list|show|log|record|save|fill|assign|archive|clear|start|plan|draft|generate|import|summari[sz]e)\b/i;

/**
 * A plain question that names the Scrum Guide still gets the Guide's two
 * reads, so Amr answers from the text and its credit, not from memory.
 */
const NAMES_SCRUM_GUIDE = /\bscrum guide\b/i;
export const SCRUM_GUIDE_READS = [
  "tool.scrum_guide.search_guide",
  "tool.scrum_guide.read_section",
] as const;

/**
 * True for a plain question about agile or the toolkit: it reads as a question
 * and names nothing of the visitor's to read or change. Such a message gets
 * no ranked matches and no changes (selectVisitorToolIds).
 */
export function isPlainQuestion(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return false;
  const asks = QUESTION_LEAD.test(t) || t.endsWith("?");
  return asks && !ACTS_ON_DATA.test(t);
}

/** The text of the last user message, or "". */
function latestUserText(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    return m.content
      .map((c) => (c.type === "text" ? c.text : ""))
      .join(" ")
      .trim();
  }
  return "";
}

/** An action's group: its `toolId`, or its id up to the last dot. */
function actionGroup(a: { id: string; toolId?: string }): string {
  return a.toolId ?? a.id.slice(0, Math.max(0, a.id.lastIndexOf(".")));
}

type SelectableAction = { id: string; category: string; toolId?: string; visitor?: boolean };

/**
 * The action ids to offer, in the order above (pure; the registry is passed
 * in). Ids the registry doesn't know, and actions not open to visitors, are
 * skipped everywhere.
 */
export function selectVisitorToolIds(opts: {
  /** The registry's actions, in registry order. */
  actions: ReadonlyArray<SelectableAction>;
  /** KB-ranked action ids, best first. */
  rankedIds?: readonly string[];
  /** The open page's tool id (e.g. "retro"), or null. */
  toolId?: string | null;
  /** Dotted ids of the actions the history being sent already called. */
  historyIds?: readonly string[];
  /** A plain question: offer only the open page's own reads, nothing ranked and no change. */
  plainQuestion?: boolean;
  /** A plain question that names the Scrum Guide (offered the Guide's two reads first). */
  guideReads?: boolean;
  max?: number;
}): string[] {
  const max = Math.min(opts.max ?? VISITOR_LIMITS.maxTools, VISITOR_LIMITS.maxTools);
  const byId = new Map(opts.actions.map((a) => [a.id, a]));
  const offerable = (id: string) => {
    const a = byId.get(id);
    return a !== undefined && isVisitorAction(a);
  };

  // History first in priority (slots kept back), last in the list.
  const history = Array.from(new Set(opts.historyIds ?? []))
    .filter(offerable)
    .slice(0, max);

  const room = max - history.length;
  const seen = new Set(history);
  const picked: string[] = [];
  const add = (id: string) => {
    if (picked.length >= room || seen.has(id) || !offerable(id)) return;
    seen.add(id);
    picked.push(id);
  };

  // A plain question reads only what the page itself shows, never the core
  // workspace reads a page with no actions of its own gets: on /comics,
  // "who is on the team?" is about the comic's cast, not the visitor's roster.
  // One that names the Scrum Guide reads the Guide first, on any page.
  if (opts.plainQuestion) {
    if (opts.guideReads) for (const id of SCRUM_GUIDE_READS) add(id);
    if (opts.toolId) {
      for (const a of pageActions(opts.toolId, opts.actions, { core: false })) {
        if (a.category === "read") add(a.id);
      }
    }
    return [...picked, ...history];
  }

  const ranked = opts.rankedIds ?? [];
  for (const id of ranked.slice(0, RANKED_FIRST)) add(id);

  if (opts.toolId) {
    const inGroups = (groups: readonly string[]) =>
      groups.flatMap((g) => opts.actions.filter((a) => actionGroup(a) === g));
    // pageActions orders reads first; a page whose every own action is closed
    // to visitors still gets the core reads.
    let own = pageActions(opts.toolId, opts.actions).filter((a) => isVisitorAction(a));
    if (own.length === 0) {
      own = inGroups(CORE_WORKSPACE_GROUPS).filter((a) => a.category === "read");
    }
    for (const a of own) add(a.id);
  }

  for (const id of ranked.slice(RANKED_FIRST)) add(id);

  return [...picked, ...history];
}

/**
 * The KB's matches for the visitor's words, best first, or none when the best
 * of them is weak (a "low" or "none" confidence), so stray words never fill
 * the list with unrelated actions.
 */
function rankedActionIds(text: string): string[] {
  const res = matchKb(text, getRegistryKbIndex(), { limit: VISITOR_LIMITS.maxTools * 2 });
  if (res.confidence === "none" || res.confidence === "low") return [];
  return res.matches.map((m) => m.entry.id);
}

/**
 * One action as an OpenAI function tool, as the visitor route keeps it: the
 * description is cut here with the server's own cut (cutToolDescription), so
 * the model sees the same tool as when the whole description was sent, and the
 * part of a long description past the cut no longer counts against the
 * route's body cap. The
 * route's 48 KiB limit on all the tools together stays on the server: which
 * tools it may leave out depends on what the history calls.
 */
export function visitorWireTool(a: AnyToolAction): VisitorWireTool {
  return {
    type: "function",
    function: {
      name: claudeNameFromId(a.id),
      description: cutToolDescription(a.description),
      parameters: zodToJsonSchema(a.paramsSchema),
    },
  };
}

/**
 * The tools for one visitor request (see the file header). `rankText` is the
 * recent user text (recentUserText); `messages` is the history being sent,
 * whose last user message decides whether this is a plain question; `toolId`
 * is the open page's tool (an id, a path or a slug). Only the chosen actions'
 * schemas are built. None at all while a visitor live room is open in this
 * browser.
 */
export function buildVisitorTurnTools(
  rankText: string,
  messages: ChatMessage[],
  toolId: string | null | undefined
): VisitorWireTool[] {
  if (inLiveVisitorRoom()) return [];
  const actions = registry.list();
  const latest = latestUserText(messages);
  const plainQuestion = isPlainQuestion(latest);
  const historyIds = toolNamesInHistory(messages).map((name) => registry.resolve(name)?.id ?? name);
  const rankedIds = !plainQuestion && rankText ? rankedActionIds(rankText) : [];
  const ids = selectVisitorToolIds({
    actions,
    rankedIds,
    toolId: resolvePageTool(toolId)?.id ?? toolId ?? null,
    historyIds,
    plainQuestion,
    guideReads: NAMES_SCRUM_GUIDE.test(latest),
  });
  return ids.flatMap((id) => {
    const a = registry.get(id);
    return a ? [visitorWireTool(a)] : [];
  });
}
