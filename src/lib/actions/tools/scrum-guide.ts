/**
 * Scrum Guide & Patterns — tool-local actions.
 *
 * Category: Performance & Career (the Library section)
 * Tool:     The 2020 Scrum Guide to read, shown unchanged with its credit,
 *           and the Scrum patterns the team uses, is trying or set aside.
 *
 * Agent surface: tool.scrum_guide.*
 * Backing CRUD : workspace.scrum_pattern_log.* (auto-generated). Singleton:
 *                one ScrumPatternLog under SCRUM_PATTERN_LOG_ID.
 *
 *   1. list_state    — the Guide's 8 parts, and the marked patterns by status.
 *   2. read_section  — one part of the Guide as plain text, with its credit.
 *   3. search_guide  — the parts that match some words, with a snippet each.
 *   4. find_patterns — patterns for a problem in plain words (no AI).
 *   5. get_pattern   — one pattern: our summary, symptoms, tools and its mark.
 *   6. mark_pattern  — mark a pattern using, trying or not now, or clear it.
 *
 * Every verb is open to a visitor's chat: it reads the Guide (public text
 * under its licence) or writes the visitor's own browser log. The Guide's
 * text and the pattern catalog load on first use (import()), because the
 * registry loads every action file. Every answer stays under 5,500
 * characters (the visitor cut is 6,000). The page logs history, not these.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  SCRUM_PATTERN_LOG_ID,
  SCRUM_PATTERN_LOG_KIND,
  type RetroBoard,
  type ScrumPatternLog,
  type ScrumPatternStatus,
} from "@/lib/stores/workspace-types";
import { GUIDE_ATTRIBUTION } from "@/lib/scrum-guide/credit";
import { GUIDE_SECTIONS, GUIDE_TOP_SECTIONS, guideSection } from "@/lib/scrum-guide/ids";
import { SCRUM_PATTERN_IDS, isPatternId } from "@/lib/scrum-patterns/ids";
import {
  PATTERN_NOTE_MAX,
  emptyPatternLog,
  findPatternLog,
  fitsPatternLog,
  markFor,
  patternEntry,
  patternName,
  readPatternLog,
  realMarks,
  sentToRetro,
  withMarkPatch,
  withStatus,
  withoutMark,
} from "@/lib/scrum-patterns/model";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const TOOL = "tool.scrum_guide";
const KIND_RETRO = "workspace:retroBoard";

/** A part's text a read gives at most; a longer part comes in parts. */
export const READ_PART_CHARS = 4500;

const ws = () => useWorkspaceStore.getState();

/** Where the log lives: the browser's workspace, or the user's rows on the server. */
interface PatternStore {
  getLog(): Promise<ScrumPatternLog | null>;
  putLog(log: ScrumPatternLog): Promise<void>;
  retroBoards(): Promise<RetroBoard[]>;
}

const browserStore: PatternStore = {
  getLog: async () => findPatternLog(ws().scrumPatternLogs),
  putLog: async (log) => ws().upsertScrumPatternLog(log),
  retroBoards: async () => ws().retroBoards ?? [],
};

function serverStore(userId: string): PatternStore {
  return {
    getLog: async () =>
      readPatternLog(
        (await serverGetEntity<ScrumPatternLog>(
          userId,
          SCRUM_PATTERN_LOG_KIND,
          SCRUM_PATTERN_LOG_ID
        )) ?? null
      ),
    putLog: async (log) => {
      await serverUpsertEntity<ScrumPatternLog>(userId, SCRUM_PATTERN_LOG_KIND, log);
    },
    retroBoards: async () => serverListEntities<RetroBoard>(userId, KIND_RETRO),
  };
}

/** The credit a quote of the Guide carries (first in every read, so a cut never loses it). */
export const GUIDE_CREDIT_FOR_AMR = {
  line: GUIDE_ATTRIBUTION.short,
  licence: GUIDE_ATTRIBUTION.licenceShort,
  licenceUrl: GUIDE_ATTRIBUTION.licenceUrl,
  sourceUrl: GUIDE_ATTRIBUTION.sourceUrl,
} as const;

/* ── list_state ─────────────────────────────────────────────────────── */

async function listState(store: PatternStore) {
  const [log, boards] = await Promise.all([store.getLog(), store.retroBoards()]);
  const marks = realMarks(log);
  const row = (m: (typeof marks)[number]) => ({
    patternId: m.patternId,
    name: patternName(m.patternId),
    since: m.since,
    hasNote: Boolean(m.note),
    sentToRetro: sentToRetro(m, boards),
  });
  return {
    guide: {
      title: GUIDE_ATTRIBUTION.title,
      year: 2020,
      parts: GUIDE_TOP_SECTIONS.map((s) => ({ id: s.id, title: s.title })),
      credit: GUIDE_CREDIT_FOR_AMR.line,
    },
    patterns: {
      total: SCRUM_PATTERN_IDS.length,
      using: marks.filter((m) => m.status === "using").map(row),
      trying: marks
        .filter((m) => m.status === "trying")
        .map((m) => ({ ...row(m), reviewedAt: m.reviewedAt ?? null })),
      notNow: marks.filter((m) => m.status === "not-now").map((m) => m.patternId),
    },
    examples: (log?.marks ?? []).filter((m) => isExampleId(m.id)).length,
  };
}

registry.register({
  id: `${TOOL}.list_state`,
  toolId: TOOL,
  name: "list_state",
  category: "read",
  description:
    "Summarise Scrum Guide & Patterns. Returns {guide: {title, year: 2020, parts: {id, title}[] (the Guide's 8 top-level parts; read one with read_section), credit}, patterns: {total (31 patterns the toolkit names), using: {patternId, name, since (the day it took this status), hasNote, sentToRetro}[], trying: {…the same, reviewedAt (the day the team last looked back, or null)}[], notNow: patternId[]}, examples (example marks, left out of the lists)}. sentToRetro is true only while its Retro Actions card still exists. Notes come from get_pattern.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── read_section ───────────────────────────────────────────────────── */

const SECTION_LIST = GUIDE_SECTIONS.map((s) => s.id).join(", ");

const ReadParams = z.object({
  sectionId: z.string().max(40).describe(`A part of the Guide, one of: ${SECTION_LIST}.`),
  part: z
    .number()
    .int()
    .min(1)
    .max(9)
    .optional()
    .describe("Which piece of a long part's text, from 1 (default 1); `parts` says how many."),
});

/** `text` cut into pieces of at most `max` characters, on line breaks where it can. */
export function textParts(text: string, max = READ_PART_CHARS): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    let rest = line;
    while (rest.length > max) {
      if (current) {
        out.push(current);
        current = "";
      }
      out.push(rest.slice(0, max));
      rest = rest.slice(max);
    }
    const joined = current ? `${current}\n${rest}` : rest;
    if (joined.length > max) {
      out.push(current);
      current = rest;
    } else current = joined;
  }
  if (current) out.push(current);
  return out;
}

async function readSection(p: z.infer<typeof ReadParams>) {
  const meta = guideSection(p.sectionId);
  if (!meta) return { found: false };
  const [{ GUIDE_2020 }, { guideBlockLines }] = await Promise.all([
    import("@/lib/scrum-guide/guide-2020"),
    import("@/lib/scrum-guide/search"),
  ]);
  const section = GUIDE_2020.sections.find((s) => s.id === meta.id);
  if (!section) return { found: false };
  const parts = textParts(guideBlockLines(section.blocks).join("\n"));
  const part = Math.min(p.part ?? 1, parts.length);
  return {
    found: true,
    credit: GUIDE_CREDIT_FOR_AMR,
    id: meta.id,
    title: meta.title,
    level: meta.level,
    children: GUIDE_SECTIONS.filter((s) => s.parent === meta.id).map((s) => ({
      id: s.id,
      title: s.title,
    })),
    text: parts[part - 1] ?? "",
    part,
    parts: parts.length,
  };
}

registry.register({
  id: `${TOOL}.read_section`,
  toolId: TOOL,
  name: "read_section",
  category: "read",
  description: `Read one part of the 2020 Scrum Guide as published, unchanged. Returns {found: false} for an unknown id, else {found: true, credit: {line, licence, licenceUrl, sourceUrl}, id, title (the Guide's own heading), level (2-4), children: {id, title}[] (its sub-parts, each read by its own id), text (the part's own paragraphs and list items, one a line, up to ${READ_PART_CHARS} characters), part, parts}. When you quote it, name the 2020 Scrum Guide by Ken Schwaber and Jeff Sutherland and its licence, CC BY-SA 4.0, as credit gives them, and quote the words exactly. sectionId is one of: ${SECTION_LIST}.`,
  paramsSchema: ReadParams,
  handler: async (params) => readSection(params),
});

/* ── search_guide ───────────────────────────────────────────────────── */

const SearchParams = z.object({
  query: z.string().trim().min(1).max(100).describe("Words to find, such as 'Sprint Goal'."),
});

async function searchGuideVerb(p: z.infer<typeof SearchParams>) {
  const [{ GUIDE_2020 }, { guideSearchSections, findInGuide }] = await Promise.all([
    import("@/lib/scrum-guide/guide-2020"),
    import("@/lib/scrum-guide/search"),
  ]);
  const { matches, total } = findInGuide(guideSearchSections(GUIDE_2020), p.query);
  // The snippets are the Guide's own words: the credit goes first, as in read_section.
  return { credit: GUIDE_CREDIT_FOR_AMR, matches, total };
}

registry.register({
  id: `${TOOL}.search_guide`,
  toolId: TOOL,
  name: "search_guide",
  category: "read",
  description:
    "Find the parts of the 2020 Scrum Guide that use some words, as the page's Find in the Guide does. Returns {credit: {line, licence, licenceUrl, sourceUrl}, matches: {sectionId, title, snippet (up to 200 characters of the part's text around the first hit)}[] (at most 8, best first; none for words it can't match), total (how many parts match in all, which can be more than the 8 listed)}. Snippets are cut. Before quoting, read the part with read_section and credit it as credit gives (the 2020 Scrum Guide by Ken Schwaber and Jeff Sutherland, CC BY-SA 4.0).",
  paramsSchema: SearchParams,
  handler: async (params) => searchGuideVerb(params),
});

/* ── find_patterns ──────────────────────────────────────────────────── */

const FindParams = z.object({
  problem: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe("What the team keeps hitting, in plain words. Leave names out."),
});

async function findPatterns(p: z.infer<typeof FindParams>) {
  const [{ matchPatterns }, { patternCard }] = await Promise.all([
    import("@/lib/scrum-patterns/match"),
    import("@/lib/scrum-patterns/catalog"),
  ]);
  return {
    matches: matchPatterns(p.problem).map((m) => {
      const entry = patternEntry(m.patternId);
      const card = patternCard(m.patternId);
      return {
        patternId: m.patternId,
        name: entry?.name ?? m.patternId,
        summary: card?.summary ?? "",
        url: entry?.url ?? "",
        tools: card?.tools ?? [],
      };
    }),
  };
}

registry.register({
  id: `${TOOL}.find_patterns`,
  toolId: TOOL,
  name: "find_patterns",
  category: "read",
  description:
    "Find Scrum patterns for a problem by its words, as the page's Find without AI does (no AI: the words are matched against each pattern's symptoms, name and summary). Returns {matches: {patternId, name, summary (the toolkit's own words), url (its page on scrumbook.org), tools (tool ids to try it with)}[]} (at most 5, best first; none when no word matches). Writes nothing; mark one with mark_pattern.",
  paramsSchema: FindParams,
  handler: async (params) => findPatterns(params),
});

/* ── get_pattern ────────────────────────────────────────────────────── */

const PATTERN_LIST = SCRUM_PATTERN_IDS.join(", ");

const PatternParams = z.object({
  patternId: z.string().max(60).describe(`One of: ${PATTERN_LIST}.`),
});

async function getPattern(store: PatternStore, p: z.infer<typeof PatternParams>) {
  const entry = patternEntry(p.patternId);
  if (!entry) return { found: false };
  const [{ patternCard }, log, boards] = await Promise.all([
    import("@/lib/scrum-patterns/catalog"),
    store.getLog(),
    store.retroBoards(),
  ]);
  const card = patternCard(entry.id);
  const mark = markFor(log, entry.id);
  return {
    found: true,
    patternId: entry.id,
    name: entry.name,
    language: entry.language,
    url: entry.url,
    summary: card?.summary ?? "",
    symptoms: card?.symptoms ?? [],
    tools: card?.tools ?? [],
    mark: mark
      ? {
          status: mark.status,
          since: mark.since,
          note: mark.note ?? null,
          reviewedAt: mark.reviewedAt ?? null,
          sentToRetro: sentToRetro(mark, boards),
          example: isExampleId(mark.id),
        }
      : null,
  };
}

registry.register({
  id: `${TOOL}.get_pattern`,
  toolId: TOOL,
  name: "get_pattern",
  category: "read",
  description: `One Scrum pattern with the team's mark. Returns {found: false} for an unknown id, else {found: true, patternId, name, language, url (its page on scrumbook.org), summary, symptoms (the troubles it helps with, in the toolkit's words), tools, mark: null | {status ('using', 'trying' or 'not-now'), since, note, reviewedAt, sentToRetro (only while the Retro Actions card exists), example (an example mark, not the team's)}}. patternId is one of: ${PATTERN_LIST}.`,
  paramsSchema: PatternParams,
  handler: async (params) => getPattern(browserStore, params),
  mcpHandler: async (params, ctx) => getPattern(serverStore(ctx.userId), params),
});

/* ── mark_pattern ───────────────────────────────────────────────────── */

const MarkParams = z.object({
  patternId: z.string().max(60).describe(`One of: ${PATTERN_LIST}.`),
  status: z
    .enum(["using", "trying", "not-now", "none"])
    .describe("using, trying, not-now (set aside for now), or none to clear the mark."),
  note: z
    .string()
    .max(PATTERN_NOTE_MAX)
    .optional()
    .describe("Replaces the mark's note (an empty string clears it). Leave names out."),
});

async function markPattern(store: PatternStore, p: z.infer<typeof MarkParams>) {
  if (!isPatternId(p.patternId)) return { set: false, reason: "unknown_pattern" };
  const now = new Date().toISOString();
  const current = (await store.getLog()) ?? emptyPatternLog(now);
  let next =
    p.status === "none"
      ? withoutMark(current, p.patternId, now)
      : withStatus(current, p.patternId, p.status as ScrumPatternStatus, {
          today: todayLocalISO(),
          now,
        });
  if (p.status !== "none" && p.note !== undefined) {
    next = withMarkPatch(next, p.patternId, { note: p.note }, now);
  }
  if (next === current) return { set: true, status: p.status, changed: false };
  if (!fitsPatternLog(next)) return { set: false, reason: "too_large" };
  await store.putLog(next);
  return { set: true, status: p.status, changed: true };
}

registry.register({
  id: `${TOOL}.mark_pattern`,
  toolId: TOOL,
  name: "mark_pattern",
  category: "write",
  confirmLabel: (p: z.infer<typeof MarkParams>) =>
    p.status === "none"
      ? `Clear the mark on ${patternName(p.patternId)}`
      : `Mark ${patternName(p.patternId)} as ${p.status === "not-now" ? "not now" : p.status}`,
  description: `Mark a Scrum pattern as one the team is using, trying or has set aside for now (not-now), or clear its mark with none. A new status starts its since day today and clears its look-back day (reviewedAt); the same status again changes nothing but the note. A real mark replaces an example mark of that pattern. Returns {set: false, reason: 'unknown_pattern' | 'too_large'} or {set: true, status, changed}. patternId is one of: ${PATTERN_LIST}.`,
  paramsSchema: MarkParams,
  handler: async (params) => markPattern(browserStore, params),
  mcpHandler: async (params, ctx) => markPattern(serverStore(ctx.userId), params),
});
