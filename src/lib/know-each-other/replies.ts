/**
 * What the facilitator's page makes of a reply from a fill-in page: who it
 * is (a person here by name, else someone on the Team page, else a new
 * person), what it holds as counts only (never a fact's or an answer's
 * text), and the person's row with the reply's parts put in.
 *
 * A reply replaces only the parts it holds: its user manual, personal map,
 * game facts, or own words in one word set (the team's totals for that set
 * stay). Answers and branches match the facilitator's current lists by id,
 * then by label (case and spaces ignored; a list never holds one label
 * twice, so a match is never ambiguous); anything else gets a new head with
 * the reply's label, and shows under "From earlier prompts". Every answer,
 * map item and fact gets a new item id.
 *
 * Pure and server-safe: no store, no React.
 */

import { lineKey } from "@/lib/sectioned/model";
import {
  KNOW_MAX,
  type KnowFact,
  type KnowHead,
  type KnowPart,
  type KnowProfile,
  type KnowWindow,
  type SectionItem,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import { isExampleId } from "@/lib/utils/example-id";
import { realMembers } from "./model";
import type { KnowReply } from "./pack";
import type { KnowPromptLine } from "./prompts";
import { plural, wordSet } from "./words";

/** Who a reply is from, as this page knows them. */
export type ReplyMatch =
  | { kind: "profile"; profile: KnowProfile }
  | { kind: "member"; member: TeamMember }
  | { kind: "new" };

/**
 * A person here with the reply's name (examples left out, case and spaces
 * ignored), else someone on the Team page (examples left out), else a new
 * person.
 */
export function matchReply(
  reply: Pick<KnowReply, "name">,
  profiles: readonly KnowProfile[],
  roster: readonly TeamMember[] | undefined
): ReplyMatch {
  const key = nameKey(reply.name);
  const profile = profiles.find((p) => !isExampleId(p.id) && nameKey(p.name) === key);
  if (profile) return { kind: "profile", profile };
  const member = realMembers(roster).find((m) => nameKey(m.name) === key);
  return member ? { kind: "member", member } : { kind: "new" };
}

/** How much each part of a reply holds: answers, branches, facts and own words. */
export function replyCounts(reply: KnowReply): Record<KnowPart, number> {
  return {
    manual: reply.manual?.length ?? 0,
    map: reply.map?.length ?? 0,
    facts: reply.facts?.length ?? 0,
    words: reply.words?.picks.length ?? 0,
  };
}

/** "8 answers · 4 branches · 2 facts · 4 own words": counts only, never what anyone wrote. */
export function replyCountsLine(reply: KnowReply): string {
  const n = replyCounts(reply);
  const parts = [
    n.manual > 0 ? plural(n.manual, "answer") : "",
    n.map > 0 ? plural(n.map, "branch", "branches") : "",
    n.facts > 0 ? plural(n.facts, "fact") : "",
    n.words > 0 ? plural(n.words, "own word") : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

/** The parts a reply holds, in KNOW_PARTS order. */
export function replyParts(reply: KnowReply): KnowPart[] {
  const n = replyCounts(reply);
  return (["manual", "map", "facts", "words"] as const).filter((p) => n[p] > 0);
}

/** The lists a reply's answers and branches are matched against. */
export interface ReplyLists {
  manualPrompts: readonly KnowPromptLine[];
  mapBranches: readonly KnowPromptLine[];
}

/** Where new heads and items get their ids. */
export interface ReplyIds {
  head: () => string;
  item: () => string;
}

/**
 * The head a reply's answer or branch goes under: the list's line with its
 * id, else the one with its label, else a new head with the reply's label.
 */
function headFor(
  entry: { headId: string; label: string },
  list: readonly KnowPromptLine[],
  ids: ReplyIds
): KnowHead {
  const line =
    (entry.headId ? list.find((l) => l.id === entry.headId) : undefined) ??
    list.find((l) => lineKey(l.label) === lineKey(entry.label));
  return line ? { id: line.id, label: line.label } : { id: ids.head(), label: entry.label };
}

/**
 * The person with the reply's parts put in, each replacing that part only,
 * stamped `repliedAt` and `updatedAt`. A head two entries land on keeps the
 * first; the caps hold (10 prompts, 8 branches of 6, 3 facts, 4 words).
 */
export function withReply(
  p: KnowProfile,
  reply: KnowReply,
  lists: ReplyLists,
  now: string,
  ids: ReplyIds
): KnowProfile {
  const next: KnowProfile = { ...p, repliedAt: now, updatedAt: now };
  if (reply.manual?.length) {
    const heads: KnowHead[] = [];
    const answers: Record<string, SectionItem[]> = {};
    for (const a of reply.manual) {
      if (heads.length >= KNOW_MAX.prompts) break;
      const head = headFor(a, lists.manualPrompts, ids);
      if (heads.some((h) => h.id === head.id)) continue;
      heads.push(head);
      answers[head.id] = [{ id: ids.item(), text: a.text }];
    }
    next.manual = { heads, answers };
  }
  if (reply.map?.length) {
    const heads: KnowHead[] = [];
    const items: Record<string, SectionItem[]> = {};
    for (const b of reply.map) {
      if (heads.length >= KNOW_MAX.branches) break;
      const head = headFor(b, lists.mapBranches, ids);
      if (heads.some((h) => h.id === head.id)) continue;
      heads.push(head);
      items[head.id] = b.items
        .slice(0, KNOW_MAX.branchItems)
        .map((text) => ({ id: ids.item(), text }));
    }
    next.map = { heads, items };
  }
  if (reply.facts?.length) {
    next.facts = reply.facts
      .slice(0, KNOW_MAX.facts)
      .map((text): KnowFact => ({ id: ids.item(), text }));
  }
  const self = replySelf(reply);
  if (reply.words && self) {
    const { setId } = reply.words;
    const windows = p.windows ?? [];
    const old = windows.find((w) => w.setId === setId);
    const window: KnowWindow = { setId, self, ...(old?.peers ? { peers: old.peers } : {}) };
    next.windows = old
      ? windows.map((w) => (w.setId === setId ? window : w))
      : [...windows, window];
  }
  return next;
}

/** The own words a reply puts in (those in its word set, each once, at most 4), or null for none. */
function replySelf(reply: KnowReply): string[] | null {
  if (!reply.words?.picks.length) return null;
  const words = new Set(wordSet(reply.words.setId).words.map((w) => w.id));
  const self = Array.from(new Set(reply.words.picks.filter((w) => words.has(w)))).slice(
    0,
    KNOW_MAX.picks
  );
  return self.length > 0 ? self : null;
}

/**
 * Undo of a reply put in with `withReply`: the person as they are now, with
 * each part the reply put in back as it was in `before`, and nothing else
 * touched. Another reply's parts, edits to parts this reply didn't hold and
 * the team's picks in a Johari window all stay; own words go back only in
 * the reply's word set. `repliedAt` goes back only while it is still this
 * reply's stamp (`stamped`), so a later reply keeps its own.
 */
export function withoutReply(
  cur: KnowProfile,
  before: KnowProfile,
  reply: KnowReply,
  stamped: string,
  now: string
): KnowProfile {
  const next: KnowProfile = { ...cur, updatedAt: now };
  if (reply.manual?.length) {
    if (before.manual) next.manual = before.manual;
    else delete next.manual;
  }
  if (reply.map?.length) {
    if (before.map) next.map = before.map;
    else delete next.map;
  }
  if (reply.facts?.length) {
    if (before.facts) next.facts = before.facts;
    else delete next.facts;
  }
  if (reply.words && replySelf(reply)) {
    const { setId } = reply.words;
    const was = before.windows?.find((w) => w.setId === setId);
    const windows = cur.windows ?? [];
    const peers = windows.find((w) => w.setId === setId)?.peers;
    const back: KnowWindow = {
      setId,
      ...(was?.self ? { self: was.self } : {}),
      ...(peers ? { peers } : {}),
    };
    const keep = Boolean(back.self || back.peers);
    const others = windows.filter((w) => w.setId !== setId);
    const out = windows.some((w) => w.setId === setId)
      ? windows.flatMap((w) => (w.setId !== setId ? [w] : keep ? [back] : []))
      : keep
        ? [...others, back]
        : others;
    if (out.length > 0) next.windows = out;
    else delete next.windows;
  }
  if (cur.repliedAt === stamped) {
    if (before.repliedAt) next.repliedAt = before.repliedAt;
    else delete next.repliedAt;
  }
  return next;
}

/** A new person's row from a reply: their name as sent, then the reply's parts. */
export function profileFromReply(
  reply: KnowReply,
  id: string,
  lists: ReplyLists,
  now: string,
  ids: ReplyIds
): KnowProfile {
  return withReply(
    { id, name: reply.name, createdAt: now, updatedAt: now },
    reply,
    lists,
    now,
    ids
  );
}
