/**
 * The Community of Practice Kit's AI tasks, the lite half pages import (no
 * zod; the defs, with their schemas, are `community-of-practice.ts` and load
 * on first AI use):
 *   - community-of-practice.draft_charter: lines for the charter's sections
 *     from the community's name, kind and brief, and the lines already there;
 *   - community-of-practice.suggest_topics: topic ideas from what the
 *     community cares about and shares, and the titles of its topics and
 *     recent sessions.
 *
 * Without AI, `charterDraftFallback` answers with the brief's first sentence
 * in "What we care about" (when there is a brief and that section is empty),
 * then the starter line of each section that holds nothing yet; and
 * `topicIdeasFallback` with our own starter topics (lib/community/starters)
 * that the community doesn't have yet.
 *
 * Neither input ever holds a name: no member, coordinator, host or
 * proposer, and never a pulse answer or count. At their caps the charter's
 * input is about 11,500 characters (about 34 KB in 3-byte text) and the
 * topics' about 13,900 (about 42 KB), both under TOOL_AI_BODY_BUDGET (golden
 * tests check), so neither needs a fitter.
 */

import { lazyAiTask } from "../task-ref";
import { CHARTER_FORMAT, CHARTER_LEAD } from "@/lib/community/charter";
import { STARTER_TOPICS } from "@/lib/community/starters";
import {
  COMMUNITY_BRIEF_MAX,
  COMMUNITY_KINDS,
  type CommunitySession,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import type {
  CharterDraftInput,
  CharterDraftOutput,
  TopicIdeasInput,
  TopicIdeasOutput,
} from "./community-of-practice";
export type {
  CharterDraftInput,
  CharterDraftOutput,
  TopicIdeasInput,
  TopicIdeasOutput,
} from "./community-of-practice";

/* ── Caps ─────────────────────────────────────────────────────────── */

export const COP_NAME_MAX = 200;
export const COP_BRIEF_MAX = COMMUNITY_BRIEF_MAX;
export const COP_SECTION_ID_MAX = 32;
/** The charter lines sent: the first of each section, in the charter's order. */
export const COP_EXISTING_MAX = 40;
export const COP_EXISTING_PER_SECTION = 6;
export const COP_LINE_MAX = 200;
/** What a charter draft gives back. */
export const COP_DRAFT_ITEMS_MAX = 30;

export const COP_DOMAIN_MAX = 300;
export const COP_PRACTICE_MAX = 10;
export const COP_PRACTICE_LINE_MAX = 300;
/** The newest topic titles sent, open or done, with no proposer. */
export const COP_TOPICS_IN_MAX = 40;
/** The newest session titles sent. */
export const COP_SESSIONS_IN_MAX = 12;
export const COP_TITLE_MAX = 200;
/** What a topics answer gives back. */
export const COP_IDEAS_MAX = 8;
export const COP_IDEA_TITLE_MAX = 120;
export const COP_IDEA_WHY_MAX = 200;

/* ── Shared ───────────────────────────────────────────────────────── */

/** One line, trimmed, cut to `max` without splitting a character. */
const cutLine = (text: string, max: number) =>
  cutText(text.replace(/\s+/g, " ").trim(), max).trimEnd();

/** A line's text for comparing: case and spaces don't count (lib/sectioned's lineKey, copied). */
const lineKey = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

const kindOf = (kind: string): CharterDraftInput["kind"] =>
  (COMMUNITY_KINDS as readonly string[]).includes(kind)
    ? (kind as CharterDraftInput["kind"])
    : "community";

/* ── draft_charter ────────────────────────────────────────────────── */

/**
 * The charter draft's input from a community: its name, kind and brief, and
 * the first six lines of each section in the charter's order (40 at most).
 * Members, coordinators and topics never go.
 */
export function charterDraftInputFor(
  c: Pick<PracticeCommunity, "name" | "kind" | "brief" | "sections">
): CharterDraftInput {
  const existing: CharterDraftInput["existing"] = [];
  for (const def of CHARTER_FORMAT.sections) {
    const lines = (c.sections[def.id] ?? [])
      .map((i) => cutLine(i.text, COP_LINE_MAX))
      .filter(Boolean)
      .slice(0, COP_EXISTING_PER_SECTION);
    for (const text of lines) {
      if (existing.length >= COP_EXISTING_MAX) break;
      existing.push({ section: def.id, text });
    }
  }
  return {
    name: cutLine(c.name, COP_NAME_MAX) || "Our community",
    kind: kindOf(c.kind),
    brief: cutText((c.brief ?? "").trim(), COP_BRIEF_MAX).trim(),
    existing,
  };
}

/** The brief's first sentence, as one line ("" with no brief). */
export function firstSentence(brief: string): string {
  const text = brief.replace(/\s+/g, " ").trim();
  if (!text) return "";
  return (text.split(/(?<=[.!?])\s/)[0] ?? "").trim();
}

/**
 * The charter draft without AI: the brief's first sentence in "What we care
 * about" (when there is a brief and the section holds nothing), then the
 * starter line, with [brackets] to fill in, of each section that holds
 * nothing yet.
 */
export function charterDraftFallback(i: CharterDraftInput): CharterDraftOutput {
  const filled = new Set(i.existing.map((e) => e.section));
  const have = new Set(i.existing.map((e) => lineKey(e.text)));
  const items: CharterDraftOutput["items"] = [];
  const sentence = cutLine(firstSentence(i.brief), COP_LINE_MAX);
  if (sentence && !filled.has(CHARTER_LEAD) && !have.has(lineKey(sentence))) {
    items.push({ section: CHARTER_LEAD, text: sentence });
    filled.add(CHARTER_LEAD);
  }
  for (const def of CHARTER_FORMAT.sections) {
    if (filled.has(def.id) || !def.starter || have.has(lineKey(def.starter))) continue;
    items.push({ section: def.id, text: cutLine(def.starter, COP_LINE_MAX) });
  }
  return { items: items.slice(0, COP_DRAFT_ITEMS_MAX) };
}

/* ── suggest_topics ───────────────────────────────────────────────── */

/**
 * The topic ideas' input from a community and its sessions: its name and
 * kind, what it cares about (the charter's first line), what it shares (10
 * lines), the 40 newest topic titles (open or done, never who proposed
 * them) and the 12 newest session titles (never their host or notes).
 */
export function topicIdeasInputFor(
  c: Pick<PracticeCommunity, "name" | "kind" | "sections" | "topics">,
  sessions: readonly Pick<CommunitySession, "title" | "date" | "createdAt">[]
): TopicIdeasInput {
  const domain = cutLine(c.sections[CHARTER_LEAD]?.[0]?.text ?? "", COP_DOMAIN_MAX);
  const practice = (c.sections.practice ?? [])
    .map((i) => cutLine(i.text, COP_PRACTICE_LINE_MAX))
    .filter(Boolean)
    .slice(0, COP_PRACTICE_MAX);
  const topics = (c.topics ?? [])
    .filter((t) => t.status !== "dropped")
    .map((t, idx) => ({ t, idx }))
    .sort((a, b) => b.t.createdAt.localeCompare(a.t.createdAt) || b.idx - a.idx)
    .map(({ t }) => cutLine(t.title, COP_TITLE_MAX))
    .filter(Boolean)
    .slice(0, COP_TOPICS_IN_MAX);
  const recent = [...sessions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map((s) => cutLine(s.title, COP_TITLE_MAX))
    .filter(Boolean)
    .slice(0, COP_SESSIONS_IN_MAX);
  return {
    name: cutLine(c.name, COP_NAME_MAX) || "Our community",
    kind: kindOf(c.kind),
    domain,
    practice,
    topics,
    sessions: recent,
  };
}

/** Topic ideas without AI: our starter topics the community doesn't have yet, the first 8. */
export function topicIdeasFallback(i: TopicIdeasInput): TopicIdeasOutput {
  const have = new Set([...i.topics, ...i.sessions].map(lineKey));
  return {
    topics: STARTER_TOPICS.filter((s) => !have.has(lineKey(s.title)))
      .slice(0, COP_IDEAS_MAX)
      .map((s) => ({
        title: cutLine(s.title, COP_IDEA_TITLE_MAX),
        why: cutLine(s.why, COP_IDEA_WHY_MAX),
      })),
  };
}

/* ── The refs ─────────────────────────────────────────────────────── */

export const communityCharterTask = lazyAiTask<CharterDraftInput, CharterDraftOutput>(
  {
    id: "community-of-practice.draft_charter",
    toolId: "community-of-practice",
    fallback: charterDraftFallback,
  },
  () => import("./community-of-practice").then((m) => m.communityCharterTask)
);

export const communityTopicsTask = lazyAiTask<TopicIdeasInput, TopicIdeasOutput>(
  {
    id: "community-of-practice.suggest_topics",
    toolId: "community-of-practice",
    fallback: topicIdeasFallback,
  },
  () => import("./community-of-practice").then((m) => m.communityTopicsTask)
);
