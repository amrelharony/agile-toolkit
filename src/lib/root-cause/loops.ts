/**
 * Root Cause's causal loop diagram: the things that go up or down, the
 * arrows between them (+ when both move the same way, − when they move
 * opposite ways, optionally "takes time"), and the loops the arrows close.
 * A loop with an even number of − arrows feeds itself (reinforcing, R);
 * an odd number holds itself back (balancing, B).
 *
 * A loop is named by its key: its node ids in loop order, starting from
 * the smallest, joined by ">". Moving a thing in the list or flipping an
 * arrow's sign leaves the key, so a loop keeps its name.
 *
 * Pure: no store, no browser globals. Every write keeps the caps the
 * workspace CRUD validates against (TOOL_LIST_MAX.loop*, LOOP_TEXT_MAX), so
 * what the page saves is what an agent can update, and the other way round.
 * Root Cause's next step reads `loopToAct` through `next-step.ts`, which
 * its lazy rule loads; `model.ts` reads a stored loop with `loop-read.ts`
 * only, so pages that read analyses don't carry this file.
 */

import {
  ENTITY_ROW_MAX_BYTES,
  LOOP_POLARITIES,
  LOOP_TEXT_MAX,
  TOOL_LIST_MAX,
  type LoopPolarity,
  type RootCauseAnalysis,
  type RootCauseLoop,
  type RootCauseLoopLink,
  type RootCauseLoopName,
  type RootCauseLoopNode,
} from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { loopLine, loopOf } from "./loop-read";

/** Loops found before the search stops (then `truncated`). */
export const LOOP_FIND_MAX = 200;
/** Steps (arrows followed) before the search stops (then `truncated`). */
export const LOOP_STEP_BUDGET = 50_000;
/** Loops the page and Amr show at most: the shortest. */
export const LOOPS_SHOWN = 20;
/** The most things one loop goes through. */
export const LOOP_LENGTH_MAX = 12;

export type LoopKind = "reinforcing" | "balancing";

export const LOOP_KIND_LABEL: Record<LoopKind, string> = {
  reinforcing: "Reinforcing",
  balancing: "Balancing",
};

/** One loop the arrows close. */
export interface FoundLoop {
  /** Its node ids in loop order, from the smallest, joined by ">". */
  key: string;
  /** Its node ids in loop order, from the smallest. */
  nodeIds: string[];
  /** The arrows, in loop order: the first leaves nodeIds[0]. */
  linkIds: string[];
  kind: LoopKind;
  /** R1, R2… and B1, B2…: shortest first, then by key. */
  label: string;
  /** How many of its arrows take time. */
  delays: number;
}

export interface LoopsFound {
  /** The shortest loops, at most LOOPS_SHOWN. */
  loops: FoundLoop[];
  /**
   * The list may be short: the search stopped early (LOOP_FIND_MAX found or
   * LOOP_STEP_BUDGET steps), or it found more than LOOPS_SHOWN.
   */
  truncated: boolean;
}

/** "There may be more loops than shown." when `truncated`. */
export const LOOPS_TRUNCATED_NOTE = "There may be more loops than shown.";

/* ── Reading ──────────────────────────────────────────────────────── */

// The reader lives in loop-read.ts, so model.ts can read a loop without the
// rest of this file; these names stay importable from here.
export {
  EMPTY_LOOP,
  LOOP_ID_MAX,
  LOOP_KEY_MAX,
  hasLoop,
  loopLine,
  loopOf,
  readLoop,
} from "./loop-read";

const isPolarity = (v: unknown): v is LoopPolarity =>
  typeof v === "string" && (LOOP_POLARITIES as readonly string[]).includes(v);

/* ── Finding the loops ─────────────────────────────────────────────── */

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The loops the arrows close (elementary cycles): from each thing, in id
 * order, a bounded search over things with a higher id, so each loop is
 * found once, from its smallest id. Loops longer than LOOP_LENGTH_MAX
 * aren't followed. The search stops at LOOP_FIND_MAX loops or
 * LOOP_STEP_BUDGET steps; the LOOPS_SHOWN shortest are kept (then by key)
 * and labelled R1… and B1… in that order.
 */
export function findLoops(loop: RootCauseLoop | undefined): LoopsFound {
  const nodes = loop?.nodes ?? [];
  const links = loop?.links ?? [];
  const known = new Set(nodes.map((n) => n.id));
  const out: Omit<FoundLoop, "label">[] = [];
  const adjacent = new Map<string, RootCauseLoopLink[]>();
  for (const l of links) {
    if (l.from === l.to || !known.has(l.from) || !known.has(l.to)) continue;
    const list = adjacent.get(l.from) ?? [];
    list.push(l);
    adjacent.set(l.from, list);
  }
  const order = Array.from(known).sort(byId);
  let steps = 0;
  let stopped = false;

  for (const start of order) {
    if (stopped) break;
    const path: string[] = [start];
    const via: RootCauseLoopLink[] = [];
    const onPath = new Set<string>([start]);
    const walk = (at: string): void => {
      for (const l of adjacent.get(at) ?? []) {
        if (stopped) return;
        if (++steps > LOOP_STEP_BUDGET) {
          stopped = true;
          return;
        }
        if (l.to === start) {
          const linkSet = [...via, l];
          const opposite = linkSet.filter((x) => x.polarity === "opposite").length;
          out.push({
            key: path.join(">"),
            nodeIds: [...path],
            linkIds: linkSet.map((x) => x.id),
            kind: opposite % 2 === 0 ? "reinforcing" : "balancing",
            delays: linkSet.filter((x) => x.delay === true).length,
          });
          if (out.length >= LOOP_FIND_MAX) {
            stopped = true;
            return;
          }
          continue;
        }
        if (byId(l.to, start) <= 0 || onPath.has(l.to) || path.length >= LOOP_LENGTH_MAX) continue;
        path.push(l.to);
        via.push(l);
        onPath.add(l.to);
        walk(l.to);
        onPath.delete(l.to);
        via.pop();
        path.pop();
      }
    };
    walk(start);
  }

  const sorted = out.sort((a, b) => a.nodeIds.length - b.nodeIds.length || byId(a.key, b.key));
  const kept = sorted.slice(0, LOOPS_SHOWN);
  let r = 0;
  let b = 0;
  return {
    loops: kept.map((l) => ({
      ...l,
      label: l.kind === "reinforcing" ? `R${++r}` : `B${++b}`,
    })),
    truncated: stopped || sorted.length > LOOPS_SHOWN,
  };
}

/** The loops that go through `nodeId`. */
export function loopsThrough(found: LoopsFound, nodeId: string): FoundLoop[] {
  return found.loops.filter((l) => l.nodeIds.includes(nodeId));
}

/** The loops that use the arrow `linkId`. */
export function loopsUsing(found: LoopsFound, linkId: string): FoundLoop[] {
  return found.loops.filter((l) => l.linkIds.includes(linkId));
}

/** The name the team gave a loop, or null. */
export function loopName(loop: RootCauseLoop, key: string): string | null {
  return (loop.names ?? []).find((n) => n.key === key)?.name ?? null;
}

/* ── Saying what a loop does ───────────────────────────────────────── */

/** "Checkout errors" → "checkout errors"; "API errors" stays. */
function lowerFirst(text: string): string {
  if (text.length < 2) return text.toLowerCase();
  const [a, b] = [text[0], text[1]];
  return b === b.toUpperCase() && b !== b.toLowerCase() ? text : a.toLowerCase() + text.slice(1);
}

/**
 * The loop's things and arrows from the one earliest in the list, so it
 * reads from where the team started (its key still starts at the smallest
 * id). Each arrow leaves the thing at the same place.
 */
function fromListStart(loop: RootCauseLoop, found: FoundLoop) {
  const order = new Map(loop.nodes.map((n, i) => [n.id, i]));
  const place = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER;
  let start = 0;
  found.nodeIds.forEach((id, i) => {
    if (place(id) < place(found.nodeIds[start])) start = i;
  });
  const turn = <T>(list: readonly T[]) => [...list.slice(start), ...list.slice(0, start)];
  return { nodeIds: turn(found.nodeIds), linkIds: turn(found.linkIds) };
}

/**
 * The loop in one sentence: "More checkout errors → more support tickets
 * → … → more checkout errors: each turn adds to the last (reinforcing)."
 * It starts at the loop's thing earliest in the list; each thing goes up
 * ("more") or down ("less") as the arrows carry that first rise around.
 */
export function describeLoop(loop: RootCauseLoop, found: FoundLoop): string {
  const text = new Map(loop.nodes.map((n) => [n.id, n.text]));
  const link = new Map(loop.links.map((l) => [l.id, l]));
  const { nodeIds, linkIds } = fromListStart(loop, found);
  let up = true;
  const words: string[] = [];
  nodeIds.forEach((id, i) => {
    words.push(`${up ? "more" : "less"} ${lowerFirst(text.get(id) ?? id)}`);
    if (link.get(linkIds[i])?.polarity === "opposite") up = !up;
  });
  words.push(`${up ? "more" : "less"} ${lowerFirst(text.get(nodeIds[0]) ?? "")}`);
  const sentence = words.join(" → ");
  const tail =
    found.kind === "reinforcing"
      ? "each turn adds to the last (reinforcing)"
      : "each turn holds it back (balancing)";
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}: ${tail}.`;
}

/** The loop's things in loop order, by their words, from the one earliest in the list. */
export function loopPath(loop: RootCauseLoop, found: FoundLoop): string[] {
  const text = new Map(loop.nodes.map((n) => [n.id, n.text]));
  return fromListStart(loop, found).nodeIds.map((id) => text.get(id) ?? id);
}

/**
 * The thing in the most loops: where acting may change the most. Ties go to
 * the one more arrows lead into, then to the list's order. Null with fewer
 * than two loops (one loop has no "busiest" thing).
 */
export function busiestNode(
  loop: RootCauseLoop | undefined,
  found: LoopsFound = findLoops(loop)
): RootCauseLoopNode | null {
  if (!loop || found.loops.length < 2) return null;
  let best: { node: RootCauseLoopNode; loops: number; into: number } | null = null;
  for (const node of loop.nodes) {
    const loops = found.loops.filter((l) => l.nodeIds.includes(node.id)).length;
    if (loops === 0) continue;
    const into = loop.links.filter((l) => l.to === node.id).length;
    if (!best || loops > best.loops || (loops === best.loops && into > best.into)) {
      best = { node, loops, into };
    }
  }
  return best?.node ?? null;
}

/** An analysis whose causal loop closes but has no root cause yet: where to act. */
export interface LoopToAct {
  analysis: RootCauseAnalysis;
  /** Loops its arrows close (at most the shown ones). */
  loops: number;
  /** The thing in the most loops, from two loops; else null. */
  busiest: RootCauseLoopNode | null;
}

/**
 * The first of `analyses` (in the order given: the next step passes them
 * newest first) whose causal loop closes at least one loop and that names
 * no root cause yet, with its busiest thing; null when none does.
 */
export function loopToAct(analyses: readonly RootCauseAnalysis[]): LoopToAct | null {
  for (const a of analyses) {
    if (!a.loop || a.loop.nodes.length < 2 || a.rootCause?.trim()) continue;
    const found = findLoops(a.loop);
    if (found.loops.length === 0) continue;
    return { analysis: a, loops: found.loops.length, busiest: busiestNode(a.loop, found) };
  }
  return null;
}

/* ── Changes (pure: each returns the next analysis, or why it can't) ── */

export type LoopNodeRefusal = "blank" | "loop_full" | "duplicate" | "too_big";
export type LoopLinkRefusal = "unknown_node" | "self_link" | "duplicate" | "links_full" | "too_big";
export type LoopNameRefusal = "unknown_loop" | "names_full" | "too_big";

export type LoopChange<R extends string> =
  | { ok: true; analysis: RootCauseAnalysis }
  | { ok: false; reason: R };

/** What the page says when a change is refused. */
export const LOOP_REFUSAL_TEXT: Record<
  LoopNodeRefusal | LoopLinkRefusal | LoopNameRefusal | "not_found",
  string
> = {
  blank: "Write the thing that goes up or down.",
  loop_full: `The loop holds ${TOOL_LIST_MAX.loopNodes} things, the most it can. Delete one to add another.`,
  duplicate: "That's on the loop already.",
  unknown_node: "Pick two things on the loop.",
  self_link: "An arrow goes from one thing to another.",
  links_full: `The loop holds ${TOOL_LIST_MAX.loopLinks} arrows, the most it can. Delete one to add another.`,
  unknown_loop: "That loop isn't there any more.",
  names_full: `The loop keeps ${TOOL_LIST_MAX.loopNames} names at most. Clear one to name another.`,
  too_big: "This analysis is too big to save. Shorten or remove some lines. Nothing was saved.",
  not_found: "That analysis isn't there any more.",
};

const touched = (a: RootCauseAnalysis, loop: RootCauseLoop, now: string): RootCauseAnalysis => ({
  ...a,
  loop,
  updatedAt: now,
});

/** The analysis fits its row (ENTITY_ROW_MAX_BYTES of UTF-8 JSON). */
export function analysisFitsRow(a: RootCauseAnalysis): boolean {
  return jsonBytes(a) <= ENTITY_ROW_MAX_BYTES;
}

function checked<R extends string>(next: RootCauseAnalysis): LoopChange<R | "too_big"> {
  return analysisFitsRow(next) ? { ok: true, analysis: next } : { ok: false, reason: "too_big" };
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether `text` is on the loop already, whatever its case (`except` aside). */
export function loopHasText(loop: RootCauseLoop, text: string, except?: string): boolean {
  const clean = loopLine(text, LOOP_TEXT_MAX.node);
  return loop.nodes.some((n) => n.id !== except && sameText(n.text, clean));
}

/** A new thing's words checked: words, room on the loop, not on it already. */
export function loopNodeProblem(
  loop: RootCauseLoop,
  text: string
): Exclude<LoopNodeRefusal, "too_big"> | null {
  if (!loopLine(text, LOOP_TEXT_MAX.node)) return "blank";
  if (loop.nodes.length >= TOOL_LIST_MAX.loopNodes) return "loop_full";
  if (loopHasText(loop, text)) return "duplicate";
  return null;
}

/** A thing added to the loop (the page and `add_loop_node` share this rule). */
export function withLoopNode(
  a: RootCauseAnalysis,
  text: string,
  id: string,
  now: string
): LoopChange<LoopNodeRefusal> {
  const loop = loopOf(a);
  const problem = loopNodeProblem(loop, text);
  if (problem) return { ok: false, reason: problem };
  const node = { id, text: loopLine(text, LOOP_TEXT_MAX.node) };
  return checked(touched(a, { ...loop, nodes: [...loop.nodes, node] }, now));
}

/** A thing's words changed in place: refused blank, gone, or another thing's words. */
export function withLoopNodeText(
  a: RootCauseAnalysis,
  nodeId: string,
  text: string,
  now: string
): LoopChange<"blank" | "duplicate" | "not_found" | "too_big"> {
  const loop = loopOf(a);
  const clean = loopLine(text, LOOP_TEXT_MAX.node);
  if (!clean) return { ok: false, reason: "blank" };
  if (!loop.nodes.some((n) => n.id === nodeId)) return { ok: false, reason: "not_found" };
  if (loopHasText(loop, clean, nodeId)) return { ok: false, reason: "duplicate" };
  return checked(
    touched(
      a,
      { ...loop, nodes: loop.nodes.map((n) => (n.id === nodeId ? { ...n, text: clean } : n)) },
      now
    )
  );
}

/** A thing moved one place earlier (-1) or later (1) in the list; null at an end. */
export function withLoopNodeMoved(
  a: RootCauseAnalysis,
  nodeId: string,
  by: -1 | 1,
  now: string
): RootCauseAnalysis | null {
  const loop = loopOf(a);
  const at = loop.nodes.findIndex((n) => n.id === nodeId);
  const to = at + by;
  if (at < 0 || to < 0 || to >= loop.nodes.length) return null;
  const nodes = [...loop.nodes];
  [nodes[at], nodes[to]] = [nodes[to], nodes[at]];
  return touched(a, { ...loop, nodes }, now);
}

/** What a delete took away, for Undo to put back where it was. */
export interface LoopRemoved {
  node?: { node: RootCauseLoopNode; at: number };
  links: { link: RootCauseLoopLink; at: number }[];
  names: RootCauseLoopName[];
}

/** The names of the loops `broken` (by key), and the rest. */
function splitNames(loop: RootCauseLoop, broken: ReadonlySet<string>) {
  const names = loop.names ?? [];
  return {
    kept: names.filter((n) => !broken.has(n.key)),
    dropped: names.filter((n) => broken.has(n.key)),
  };
}

/** The loop with `names`; a loop that had no names and keeps none stays without the field. */
const withNames = (loop: RootCauseLoop, names: RootCauseLoopName[]): RootCauseLoop => {
  const next: RootCauseLoop = { ...loop, names };
  if (names.length === 0 && !loop.names) delete next.names;
  return next;
};

/**
 * A thing taken off the loop, with its arrows and the names of the loops it
 * was on; null when it isn't there. `removed` is what Undo puts back.
 */
export function withoutLoopNode(
  a: RootCauseAnalysis,
  nodeId: string,
  now: string
): { analysis: RootCauseAnalysis; removed: LoopRemoved } | null {
  const loop = loopOf(a);
  const at = loop.nodes.findIndex((n) => n.id === nodeId);
  if (at < 0) return null;
  const broken = new Set(loopsThrough(findLoops(loop), nodeId).map((l) => l.key));
  const links = loop.links.flatMap((link, i) =>
    link.from === nodeId || link.to === nodeId ? [{ link, at: i }] : []
  );
  const { kept, dropped } = splitNames(loop, broken);
  const next = withNames(
    {
      nodes: loop.nodes.filter((n) => n.id !== nodeId),
      links: loop.links.filter((l) => l.from !== nodeId && l.to !== nodeId),
    },
    kept
  );
  return {
    analysis: touched(a, next, now),
    removed: { node: { node: loop.nodes[at], at }, links, names: dropped },
  };
}

/** An arrow taken away, with the names of the loops it closed; null when it isn't there. */
export function withoutLoopLink(
  a: RootCauseAnalysis,
  linkId: string,
  now: string
): { analysis: RootCauseAnalysis; removed: LoopRemoved } | null {
  const loop = loopOf(a);
  const at = loop.links.findIndex((l) => l.id === linkId);
  if (at < 0) return null;
  const broken = new Set(loopsUsing(findLoops(loop), linkId).map((l) => l.key));
  const { kept, dropped } = splitNames(loop, broken);
  const next = withNames({ ...loop, links: loop.links.filter((l) => l.id !== linkId) }, kept);
  return {
    analysis: touched(a, next, now),
    removed: { links: [{ link: loop.links[at], at }], names: dropped },
  };
}

/**
 * Undo of a delete: the thing, its arrows and its loops' names back in
 * their places. What came since stays; an arrow whose ends are gone, or
 * that's there again, and a name past the cap or there again, stay out.
 * Null when there's nothing to put back.
 */
export function withLoopRestored(
  a: RootCauseAnalysis,
  removed: LoopRemoved,
  now: string
): RootCauseAnalysis | null {
  const loop = loopOf(a);
  const nodes = [...loop.nodes];
  const back = removed.node;
  if (back) {
    if (nodes.some((n) => n.id === back.node.id)) return null;
    if (nodes.length >= TOOL_LIST_MAX.loopNodes) return null;
    nodes.splice(Math.min(back.at, nodes.length), 0, back.node);
  }
  const ids = new Set(nodes.map((n) => n.id));
  const links = [...loop.links];
  for (const { link, at } of removed.links) {
    if (links.length >= TOOL_LIST_MAX.loopLinks) break;
    if (!ids.has(link.from) || !ids.has(link.to)) continue;
    if (links.some((l) => l.id === link.id || (l.from === link.from && l.to === link.to))) continue;
    links.splice(Math.min(at, links.length), 0, link);
  }
  const names = [...(loop.names ?? [])];
  for (const n of removed.names) {
    if (names.length >= TOOL_LIST_MAX.loopNames) break;
    if (!names.some((x) => x.key === n.key)) names.push(n);
  }
  return touched(a, withNames({ nodes, links }, names), now);
}

export interface NewLoopLink {
  from: string;
  to: string;
  polarity: LoopPolarity;
  delay?: boolean;
}

/** A new arrow checked: two different things on the loop, not drawn yet, room for it. */
export function loopLinkProblem(
  loop: RootCauseLoop,
  link: Pick<NewLoopLink, "from" | "to">
): Exclude<LoopLinkRefusal, "too_big"> | null {
  const ids = new Set(loop.nodes.map((n) => n.id));
  if (!ids.has(link.from) || !ids.has(link.to)) return "unknown_node";
  if (link.from === link.to) return "self_link";
  if (loop.links.some((l) => l.from === link.from && l.to === link.to)) return "duplicate";
  if (loop.links.length >= TOOL_LIST_MAX.loopLinks) return "links_full";
  return null;
}

/** An arrow added (the page, Amr's suggestions and `add_loop_link` share this rule). */
export function withLoopLink(
  a: RootCauseAnalysis,
  link: NewLoopLink,
  id: string,
  now: string
): LoopChange<LoopLinkRefusal> {
  const loop = loopOf(a);
  const problem = loopLinkProblem(loop, link);
  if (problem) return { ok: false, reason: problem };
  const next: RootCauseLoopLink = {
    id,
    from: link.from,
    to: link.to,
    polarity: isPolarity(link.polarity) ? link.polarity : "same",
    ...(link.delay === true ? { delay: true } : {}),
  };
  return checked(touched(a, { ...loop, links: [...loop.links, next] }, now));
}

/** An arrow's sign or delay changed; null when it isn't there. */
export function withLoopLinkPatch(
  a: RootCauseAnalysis,
  linkId: string,
  patch: { polarity?: LoopPolarity; delay?: boolean },
  now: string
): RootCauseAnalysis | null {
  const loop = loopOf(a);
  if (!loop.links.some((l) => l.id === linkId)) return null;
  const links = loop.links.map((l) => {
    if (l.id !== linkId) return l;
    const next: RootCauseLoopLink = {
      ...l,
      ...(patch.polarity && isPolarity(patch.polarity) ? { polarity: patch.polarity } : {}),
    };
    if (patch.delay === true) next.delay = true;
    else if (patch.delay === false) delete next.delay;
    return next;
  });
  return touched(a, { ...loop, links }, now);
}

/**
 * Whether the loop `key` names is still drawn, read from the arrows rather
 * than the loops shown: two to LOOP_LENGTH_MAX different things, the
 * smallest id first (as findLoops keys it), each still on the loop with an
 * arrow to the next and from the last back to the first. A loop past the
 * LOOPS_SHOWN shortest, or past the search's budget, is still drawn.
 */
export function loopKeyDrawn(loop: RootCauseLoop, key: string): boolean {
  const ids = key.split(">");
  if (ids.length < 2 || ids.length > LOOP_LENGTH_MAX || new Set(ids).size !== ids.length)
    return false;
  if (ids.some((id) => byId(id, ids[0]) < 0)) return false;
  const nodes = new Set(loop.nodes.map((n) => n.id));
  const arrows = new Set(loop.links.map((l) => `${l.from}\u0000${l.to}`));
  return ids.every(
    (id, i) => nodes.has(id) && arrows.has(`${id}\u0000${ids[(i + 1) % ids.length]}`)
  );
}

/**
 * A loop named (blank clears its name). Names of loops that are gone (no
 * longer drawn, `loopKeyDrawn`) are dropped first, so leftovers never
 * block a new name at the cap. A name whose loop is still drawn is kept,
 * even when it's past the loops shown; only at the cap do the names of
 * loops not shown make room for a new one, the oldest first.
 */
export function withLoopName(
  a: RootCauseAnalysis,
  key: string,
  name: string,
  now: string
): LoopChange<LoopNameRefusal> {
  const loop = loopOf(a);
  const found = findLoops(loop);
  if (!found.loops.some((l) => l.key === key)) return { ok: false, reason: "unknown_loop" };
  const rest = (loop.names ?? []).filter((n) => n.key !== key && loopKeyDrawn(loop, n.key));
  const clean = loopLine(name, LOOP_TEXT_MAX.name);
  if (clean) {
    const shown = new Set(found.loops.map((l) => l.key));
    while (rest.length >= TOOL_LIST_MAX.loopNames) {
      const hidden = rest.findIndex((n) => !shown.has(n.key));
      if (hidden < 0) return { ok: false, reason: "names_full" };
      rest.splice(hidden, 1);
    }
  }
  const names = clean ? [...rest, { key, name: clean }] : rest;
  return checked(touched(a, { ...loop, names }, now));
}

/* ── Laying it out ─────────────────────────────────────────────────── */

/** The diagram's drawing box while the things fit on a circle. */
export const LOOP_VIEWBOX = { width: 360, height: 360 } as const;
/** A thing's box on the diagram. */
export const LOOP_NODE_BOX = { width: 104, height: 40 } as const;
/** The most things a circle holds with room for an arrow and its sign between any two boxes. */
const CIRCLE_MAX = 6;
/** From one row of boxes to the next, past a circle: a box and the room for an arrow with its sign. */
const ROW_STEP = 84;
/** The least room between the two boxes of a row, for the sign of the arrow from one to the other. */
const PAIR_GAP = 36;
/** Between a box and the drawing's edge. */
const BOX_EDGE = 4;
/** Under the last row when it has two boxes: the arrow between them dips below their middle. */
const PAIR_DIP = 14;

/** The narrowest drawing: two boxes in a row, and the room between them. */
export const LOOP_NARROWEST = 2 * (LOOP_NODE_BOX.width + BOX_EDGE) + PAIR_GAP;

/** Whether `count` things go round a circle, not down the tall oval. */
export const onCircle = (count: number) => count <= CIRCLE_MAX;

/** How wide to draw in `room` px, so a word is never smaller than it's set; 0 is "not known yet". */
export function loopWidth(room: number): number {
  if (!(room > 0)) return LOOP_VIEWBOX.width;
  return Math.min(LOOP_VIEWBOX.width, Math.max(LOOP_NARROWEST, Math.floor(room)));
}

/** The drawing box for `count` things: it grows down once a circle can't hold them. */
export function loopViewBox(
  count: number,
  width: number = LOOP_VIEWBOX.width
): { width: number; height: number } {
  if (onCircle(count)) return { width, height: LOOP_VIEWBOX.height };
  const rows = Math.floor(count / 2);
  return {
    width,
    height:
      LOOP_NODE_BOX.height + 2 * BOX_EDGE + rows * ROW_STEP + (count % 2 === 1 ? PAIR_DIP : 0),
  };
}

export interface LoopPoint {
  id: string;
  /** The centre of the thing's box. */
  x: number;
  y: number;
}

/**
 * The things on a circle in list order, the first at the top, going
 * clockwise. Past CIRCLE_MAX of them the circle is drawn out into a tall
 * oval, two boxes a row, so none covers another. On a narrower drawing the
 * circle gives in at the sides and grows as much up and down, and two boxes
 * side by side keep the room for an arrow and its sign between them. Every
 * box stays inside `loopViewBox`.
 */
export function loopLayout(
  nodes: readonly Pick<RootCauseLoopNode, "id">[],
  width: number = LOOP_VIEWBOX.width
): LoopPoint[] {
  const cx = width / 2;
  const cy = LOOP_VIEWBOX.height / 2;
  const roomUp = cy - LOOP_NODE_BOX.height / 2 - BOX_EDGE;
  const r = Math.min(cx - LOOP_NODE_BOX.width / 2 - BOX_EDGE, roomUp);
  const least = (LOOP_NODE_BOX.width + PAIR_GAP) / 2;
  if (!onCircle(nodes.length)) {
    const n = nodes.length;
    return nodes.map(({ id }, i) => {
      // Down the right side, then up the left; the first (and the last of an
      // even number's rows) sits alone in the middle.
      const row = Math.min(i, n - i);
      const side = row === 0 || row * 2 === n ? 0 : i < n / 2 ? 1 : -1;
      const down = (4 * row) / n - 1;
      const out = Math.max(least, r * Math.sqrt(1 - down * down));
      return {
        id,
        x: Math.round((cx + side * out) * 10) / 10,
        y: LOOP_NODE_BOX.height / 2 + BOX_EDGE + row * ROW_STEP,
      };
    });
  }
  if (nodes.length === 1) return [{ id: nodes[0].id, x: cx, y: cy }];
  const full = LOOP_VIEWBOX.width / 2 - LOOP_NODE_BOX.width / 2 - BOX_EDGE;
  const tall = Math.min(roomUp, full + (full - r));
  return nodes.map((n, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
    const across = r * Math.cos(angle);
    // At the top and the bottom of the circle a box is alone, in the middle.
    const out = Math.abs(across) < 1 ? 0 : Math.sign(across) * Math.max(least, Math.abs(across));
    return {
      id: n.id,
      x: Math.round((cx + out) * 10) / 10,
      y: Math.round((cy + tall * Math.sin(angle)) * 10) / 10,
    };
  });
}
