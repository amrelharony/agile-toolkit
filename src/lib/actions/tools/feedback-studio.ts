/**
 * Feedback Studio — tool-local actions.
 *
 * Category: Performance & Career (tools plan, phase 3, P3.3)
 *
 * Agent surface: tool.feedback_studio.*
 * Backing store: the tool store `agile-toolkit:feedback-studio` (notes and
 *                asks), read and written through lib/feedback-studio/state's
 *                normaliser; on the server the user's synced row, patched
 *                with serverPatchUserStateBlob (the key is on
 *                SERVER_WRITABLE_BLOB_KEYS). Results are the assessment
 *                engine's rows (`workspace:assessmentRound`), totals only.
 *
 *   1. list_state   — counts of the notes (never their text, who they are
 *                     for or any name; the example's counted apart), and
 *                     each round (the example's marked): about you or a
 *                     colleague (who reads "you" or "a colleague", never
 *                     the words typed for them), the role, how many were
 *                     asked, where it stands and its totals.
 *   2. compose      — a note composed from its parts with the checks, a
 *                     read: it writes nothing and reads no saved note.
 *   3. save_note    — save a note (the page's rules: required parts, caps,
 *                     the 40-note cap).
 *   4. set_up_round — set up a round about you or a colleague who asked.
 *   5. log_counts   — the totals from paper slips someone else counted, as
 *                     the page's count entry saves them; a round is asked
 *                     once.
 *
 * No verb returns note text, For, a plan or who a round is about, and none
 * touches a live room: running, revealing and saving a room stay on the
 * page. There is no verb for a summary, a plan or "told the group". The
 * page logs history, not these verbs. Every verb is the person's own data,
 * so none is kept from visitors.
 */

import { z } from "zod";
import { registry } from "../registry";
import { countWords, detailLine, quotedWords } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverGetUserStateBlob,
  serverListEntities,
  serverPatchUserStateBlob,
  serverUpsertEntity,
} from "../server-store";
import {
  ASSESSMENT_ROUND_KIND,
  type AssessmentRound,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { loadInstrument } from "@/lib/assessments/catalog";
import { checkCounts, withheldBelow } from "@/lib/assessments/counts";
import {
  minNFor,
  newAssessmentRoundId,
  readAssessmentRound,
  roundsFor,
} from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import {
  audienceFor,
  askStatus,
  newAskId,
  newNoteId,
  planAsk,
  planNote,
  localDayOf,
  recentAskFor,
  utcDayOf,
  roundNameFor,
} from "@/lib/feedback-studio/asks";
import {
  composeFeedback,
  feedbackChecks,
  missingParts,
  noteWords,
} from "@/lib/feedback-studio/checks";
import {
  FEEDBACK_FOR_MAX,
  FEEDBACK_KINDS,
  FEEDBACK_MODELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_MAX,
  FEEDBACK_PARTS_MAX,
} from "@/lib/feedback-studio/models";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_ROLES,
  FEEDBACK_ROLE_LABELS,
  FEEDBACK_STUDIO_STORE_KEY,
  FEEDBACK_TOO_BIG,
  normalizeFeedbackStudioState,
  type FeedbackAsk,
  type FeedbackStudioState,
} from "@/lib/feedback-studio/state";
import {
  feedbackStudioState,
  hydrateFeedbackStudio,
  updateFeedbackStudio,
} from "@/lib/feedback-studio/store";
import { nameKey } from "@/lib/team/names";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_TEAM = "workspace:teamMember";
const TOOL = "feedback-studio" as const;

/** What every write verb's description says about an open page (BUG-S14). */
const DIRTY_TAB =
  "Over MCP it writes the user's synced data; a page open with a change not yet saved keeps its own copy.";

/** Whether a write was stored, or why not. */
type WriteResult = "ok" | "too_large" | "failed";

/** Where the verbs read and write the notes, the asks, the rounds and the team list. */
interface Store {
  state: () => Promise<FeedbackStudioState>;
  /** Run a planner on the stored data and write what it returns (null: nothing). */
  write: (plan: (state: FeedbackStudioState) => FeedbackStudioState | null) => Promise<WriteResult>;
  rounds: () => Promise<unknown[]>;
  putRound: (row: AssessmentRound) => Promise<void>;
  roster: () => Promise<TeamMember[]>;
  /** Today, as this caller's day (YYYY-MM-DD). */
  today: () => string;
  /** A stored time's day in the same zone as `today`. */
  dayOf: (iso: string) => string;
}

const browserStore: Store = {
  state: async () => {
    await hydrateFeedbackStudio();
    return feedbackStudioState();
  },
  write: async (plan) => {
    await hydrateFeedbackStudio();
    const w = updateFeedbackStudio(plan);
    return w.ok ? "ok" : w.reason === "too_large" ? "too_large" : "failed";
  },
  rounds: async () => ws().assessmentRounds ?? [],
  putRound: async (row) => ws().upsertAssessmentRound(row),
  roster: async () => ws().teamMembers ?? [],
  today: () => todayLocalISO(),
  dayOf: localDayOf,
};

const serverStore = (userId: string): Store => ({
  state: async () =>
    normalizeFeedbackStudioState(await serverGetUserStateBlob(userId, FEEDBACK_STUDIO_STORE_KEY)),
  write: async (plan) => {
    const r = await serverPatchUserStateBlob(userId, FEEDBACK_STUDIO_STORE_KEY, (current) => {
      const next = plan(normalizeFeedbackStudioState(current));
      return next ? normalizeFeedbackStudioState(next) : null;
    });
    return r.written ? "ok" : r.reason === "too_large" ? "too_large" : "failed";
  },
  rounds: () => serverListEntities<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND),
  putRound: (row) => serverUpsertEntity<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND, row),
  roster: () => serverListEntities<TeamMember>(userId, KIND_TEAM),
  // A day in UTC: the round CRUD takes any day up to today in UTC+14.
  today: () => new Date().toISOString().slice(0, 10),
  dayOf: utcDayOf,
});

/** The team member with this name (never an example), by the name rule every tool uses. */
function memberIdFor(roster: readonly TeamMember[], name: string | undefined): string | undefined {
  const key = nameKey(name);
  if (!key) return undefined;
  return roster.find((m) => !isExampleId(m.id) && nameKey(m.name) === key)?.id;
}

/** This ask's saved rows: the others' round and the own view, read through the engine. */
function rowsOf(ask: FeedbackAsk, rows: readonly unknown[]) {
  const mine = roundsFor(rows, TOOL).filter((r) => r.pairId === ask.id);
  const last = <T>(xs: T[]): T | null => (xs.length > 0 ? xs[xs.length - 1] : null);
  return {
    others: last(mine.filter((r) => r.audience === audienceFor(ask, "others"))),
    own: last(mine.filter((r) => r.audience === "self")),
  };
}

/* ── list_state ──────────────────────────────────────────────────────── */

async function summarize(store: Store) {
  const state = await store.state();
  const rows = await store.rounds();
  // Example notes are never counted: only how many there are is said.
  const notes = state.notes.filter((n) => !isExampleId(n.id));
  const examples = state.notes.length - notes.length;
  const asks = await Promise.all(
    [...state.asks]
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
      .map(async (ask) => {
        const { others, own } = rowsOf(ask, rows);
        let othersOut = null;
        if (others) {
          const inst = await loadInstrument(others.instrumentId);
          const score = inst ? scoreRound(inst, others) : null;
          othersOut = {
            roundId: others.id,
            date: others.date,
            responses: others.responses,
            source: others.source,
            withheld: score ? score.items.filter((i) => !i.shown).map((i) => i.id) : [],
            dimensions: score
              ? score.dimensions.map((d) => ({
                  id: d.id,
                  label: d.label,
                  score: d.score === null ? null : Math.round(d.score * 100) / 100,
                  band: d.band?.label ?? null,
                }))
              : [],
          };
        }
        return {
          id: ask.id,
          example: isExampleId(ask.id),
          about: ask.about,
          // Who a round is about never leaves the page, yours included
          // ("Amr can read the totals, never those names").
          subject: ask.about === "me" ? "you" : "a colleague",
          role: ask.role,
          instrumentId: ask.instrumentId,
          invited: ask.invited,
          status: askStatus(ask, Boolean(others)),
          askedAt: ask.askedAt ?? null,
          sharedAt: ask.sharedAt ?? null,
          others: othersOut,
          ownView: own ? { roundId: own.id, date: own.date } : null,
          summaryKept: Boolean(others?.summary),
          updatedAt: ask.updatedAt,
        };
      })
  );
  return {
    notes: {
      total: notes.length,
      drafts: notes.filter((n) => n.status === "draft").length,
      given: notes.filter((n) => n.status === "given").length,
      byModel: Object.fromEntries(
        FEEDBACK_MODELS.map((m) => [m, notes.filter((n) => n.model === m).length])
      ) as Record<(typeof FEEDBACK_MODELS)[number], number>,
      examples,
    },
    asks,
  };
}

registry.register({
  id: "tool.feedback_studio.list_state",
  toolId: "tool.feedback_studio",
  name: "list_state",
  category: "read",
  description:
    "Summarise Feedback Studio without reading anyone's words: {notes:{total, drafts, given, byModel:{sbi, coin, wrap}, examples (example notes, left out of every other count)}, asks:{id, example, about ('me'|'colleague'), subject ('you'|'a colleague'), role, instrumentId, invited, status ('setup'|'asked'|'saved'|'shared'), askedAt|null, sharedAt|null, others:{roundId, date, responses, source, withheld (statement ids fewer than 5 answered), dimensions:{id, label, score|null, band|null}[]}|null, ownView:{roundId, date}|null, summaryKept, updatedAt}[]}, newest change first. Notes' text, who they are for, plans and the name typed for who a round is about are never returned.",
  paramsSchema: z.object({}),
  handler: () => summarize(browserStore),
  mcpHandler: (_p, ctx) => summarize(serverStore(ctx.userId)),
});

/* ── compose ─────────────────────────────────────────────────────────── */

const PartsParam = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(24).describe("The part's id (e.g. situation, behaviour)."),
      text: z.string().max(FEEDBACK_PART_MAX),
    })
  )
  .max(FEEDBACK_PARTS_MAX);

const PART_IDS_TEXT =
  "Parts by model: sbi = situation, behaviour, impact, next (optional); coin = context, observation, impact, next; wrap = context, seen, felt, matters, next.";

const ComposeParams = z.object({
  model: z.enum(FEEDBACK_MODELS).describe("sbi (situation, behaviour, impact), coin or wrap."),
  kind: z.enum(FEEDBACK_KINDS).optional().describe("keep or change (default change)."),
  parts: PartsParam.describe(PART_IDS_TEXT),
});

/** Parts as the page holds them, and the ids that aren't the model's. */
function partsOf(model: (typeof FEEDBACK_MODELS)[number], parts: z.infer<typeof PartsParam>) {
  const known = new Set(FEEDBACK_MODEL_DEFS[model].parts.map((p) => p.id));
  const out: Record<string, string> = {};
  const unknown: string[] = [];
  for (const p of parts) {
    const id = p.id.trim();
    if (known.has(id)) out[id] = p.text;
    else unknown.push(id);
  }
  return { parts: out, unknown };
}

registry.register({
  id: "tool.feedback_studio.compose",
  toolId: "tool.feedback_studio",
  name: "compose",
  category: "read",
  description: `Compose a feedback note from its parts, with the checks the page shows (judgements, absolutes, an impact that names no one it touched, length). Writes nothing and reads no saved note. ${PART_IDS_TEXT} Returns {text, words, checks: string[], missing: string[] (required parts' labels left empty), unknownParts: string[]}.`,
  paramsSchema: ComposeParams,
  handler: async (p) => {
    const { parts, unknown } = partsOf(p.model, p.parts);
    const kind = p.kind ?? "change";
    return {
      text: composeFeedback({ model: p.model, parts }),
      words: noteWords(p.model, parts),
      checks: feedbackChecks(p.model, kind, parts)
        .filter((c) => !c.text.startsWith("Fill in "))
        .map((c) => c.text),
      missing: missingParts(p.model, parts),
      unknownParts: unknown,
    };
  },
});

/* ── save_note ───────────────────────────────────────────────────────── */

const SaveParams = z.object({
  model: z.enum(FEEDBACK_MODELS).describe("sbi, coin or wrap."),
  kind: z.enum(FEEDBACK_KINDS).describe("keep (something to keep doing) or change."),
  for: z.string().max(FEEDBACK_FOR_MAX).optional().describe("Who the note is for."),
  parts: PartsParam.describe(PART_IDS_TEXT),
});

async function saveNote(store: Store, p: z.infer<typeof SaveParams>) {
  const { parts } = partsOf(p.model, p.parts);
  const roster = await store.roster();
  const forText = (p.for ?? "").trim();
  const id = newNoteId();
  const now = nowIso();
  let answer: ReturnType<typeof planNote> | null = null;
  const written = await store.write((state) => {
    answer = planNote(
      state,
      {
        model: p.model,
        kind: p.kind,
        for: forText,
        forMemberId: memberIdFor(roster, forText),
        parts,
      },
      id,
      now,
      { create: true }
    );
    return answer.ok ? answer.state : null;
  });
  const a = answer as ReturnType<typeof planNote> | null;
  if (!a) return { saved: false as const, code: "failed", reason: "The notes couldn't be read." };
  if (!a.ok) return { saved: false as const, code: a.code, reason: a.reason };
  if (written === "too_large") {
    return { saved: false as const, code: "too_large", reason: FEEDBACK_TOO_BIG };
  }
  if (written !== "ok") {
    return { saved: false as const, code: "failed", reason: "The note couldn't be saved." };
  }
  return { saved: true as const, noteId: id };
}

registry.register({
  id: "tool.feedback_studio.save_note",
  toolId: "tool.feedback_studio",
  name: "save_note",
  category: "write",
  requiresConfirmation: false,
  description: `Save a feedback note as a draft, with the page's rules: every required part filled, 500 characters a part, 120 for who it is for, 40 notes at most. ${PART_IDS_TEXT} Returns {saved: true, noteId} or {saved: false, code ('missing'|'full'|'too_large'), reason}. No verb ever returns a saved note's words. ${DIRTY_TAB}`,
  paramsSchema: SaveParams,
  handler: (p) => saveNote(browserStore, p),
  mcpHandler: (p, ctx) => saveNote(serverStore(ctx.userId), p),
});

/* ── set_up_round ────────────────────────────────────────────────────── */

const SetUpParams = z.object({
  about: z
    .enum(["me", "colleague"])
    .describe("me: upward feedback; colleague: a 360 they asked for."),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(FEEDBACK_LIMITS.subject)
    .describe('How the room will see the person, e.g. "Alex (Scrum Master)".'),
  role: z
    .enum(FEEDBACK_ROLES)
    .describe("scrum-master, product-owner, lead, teammate or general (any role)."),
  invited: z
    .number()
    .int()
    .min(0)
    .max(999)
    .describe(
      `How many people will be asked: ${FEEDBACK_LIMITS.invitedMin} to ${FEEDBACK_LIMITS.invitedMax}.`
    ),
  asked: z
    .boolean()
    .optional()
    .describe(
      "Required true for a colleague: they asked for this, and know everyone sees the totals."
    ),
});

async function setUpRound(store: Store, p: z.infer<typeof SetUpParams>) {
  const roster = await store.roster();
  const subjectMemberId = p.about === "colleague" ? memberIdFor(roster, p.subject) : undefined;
  const id = newAskId();
  const now = nowIso();
  let answer: ReturnType<typeof planAsk> | null = null;
  let before: FeedbackStudioState | null = null;
  const written = await store.write((state) => {
    before = state;
    answer = planAsk(
      state,
      {
        about: p.about,
        subject: p.subject,
        subjectMemberId,
        role: p.role,
        invited: p.invited,
        asked: p.asked,
      },
      id,
      now
    );
    return answer.ok ? answer.state : null;
  });
  const a = answer as ReturnType<typeof planAsk> | null;
  if (!a)
    return { created: false as const, code: "failed", reason: "The rounds couldn't be read." };
  if (!a.ok) return { created: false as const, code: a.code, reason: a.reason };
  if (written === "too_large") {
    return { created: false as const, code: "too_large", reason: FEEDBACK_TOO_BIG };
  }
  if (written !== "ok") {
    return { created: false as const, code: "failed", reason: "The round couldn't be saved." };
  }
  const inst = await loadInstrument(a.ask.instrumentId);
  const prior = before as FeedbackStudioState | null;
  const recent = prior
    ? recentAskFor(
        prior.asks,
        { about: p.about, subject: p.subject, subjectMemberId },
        store.today(),
        undefined,
        store.dayOf
      )
    : null;
  return {
    created: true as const,
    askId: id,
    instrumentId: a.ask.instrumentId,
    statements: inst ? inst.items.map((i) => ({ id: i.id, text: i.text })) : [],
    showsFrom: inst ? minNFor(inst, TOOL) : FEEDBACK_LIMITS.invitedMin,
    recentDays: recent ? recent.days : null,
  };
}

registry.register({
  id: "tool.feedback_studio.set_up_round",
  toolId: "tool.feedback_studio",
  name: "set_up_round",
  category: "write",
  requiresConfirmation: false,
  description: `Set up a feedback round on the page: about you (upward), or about a colleague who asked for it (a 360; asked must be true). The role picks the statements people rate. It runs on the page only (everyone's phones, one passed phone, or paper counts); results show from 5 answers. Returns {created: true, askId, instrumentId, statements:{id, text}[], showsFrom, recentDays|null (days since the same person was last asked, within 14)} or {created: false, code ('not_asked'|'too_few_invited'|'too_many_invited'|'unknown_role'|'subject'|'full'|'too_large'), reason}. ${DIRTY_TAB}`,
  paramsSchema: SetUpParams,
  handler: (p) => setUpRound(browserStore, p),
  mcpHandler: (p, ctx) => setUpRound(serverStore(ctx.userId), p),
});

/* ── log_counts ──────────────────────────────────────────────────────── */

const LogParams = z.object({
  askId: z.string().min(1).max(FEEDBACK_LIMITS.askId).describe("The round's id (see list_state)."),
  responses: z.number().int().min(1).max(999).describe("How many people answered (5 at least)."),
  counts: z
    .record(z.string().max(24), z.array(z.number().int().min(0).max(999)).max(11))
    .describe(
      "Statement id → how many people gave each answer, from 'Not at all true' to 'Completely true' (5 numbers)."
    ),
});

type LogInput = z.infer<typeof LogParams>;

/**
 * What log_counts saves, or why not: the round asked, its statements, and
 * the counts as checked, a statement with too few answers held back.
 * Shared with its confirm line, so the card reads the rules the write does.
 */
async function planLogCounts(store: Store, p: LogInput) {
  const no = (code: string, reason: string) => ({ logged: false as const, code, reason });
  const state = await store.state();
  const ask = state.asks.find((a) => a.id === p.askId);
  if (!ask) return no("not_found", "No round has that id.");
  if (isExampleId(ask.id)) return no("example", "The example round can't take counts.");
  const audience = audienceFor(ask, "others");
  const rows = await store.rounds();
  const saved = rows.some((raw) => {
    const r = readAssessmentRound(raw);
    return r?.toolId === TOOL && r.pairId === ask.id && r.audience === audience;
  });
  if (ask.askedAt || saved) {
    return no("asked", "This round was asked already. Set up a new round to ask again.");
  }
  const inst = await loadInstrument(ask.instrumentId);
  if (!inst) return no("not_found", "That round's statements couldn't be found.");
  const minN = minNFor(inst, TOOL);
  if (p.responses < minN) {
    return no(
      "too_few",
      `A round needs at least ${minN} people, so no one's answers can be singled out; this has ${p.responses}.`
    );
  }
  const check = checkCounts(inst, p.counts, p.responses, minN);
  if (!check.ok) return no("bad_counts", check.reason);
  const counts = withheldBelow(check.counts, minN);
  if (Object.keys(counts).length === 0) {
    return no(
      "bad_counts",
      `Every statement had fewer than ${minN} answers, so there is nothing to save.`
    );
  }
  return { ask, inst, audience, minN, responses: check.responses, counts };
}

async function logCounts(store: Store, p: LogInput) {
  const plan = await planLogCounts(store, p);
  if ("reason" in plan) return plan;
  const { ask, inst, audience, minN, counts } = plan;
  const now = nowIso();
  const row: AssessmentRound = {
    id: newAssessmentRoundId(),
    toolId: TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name: roundNameFor(ask, "others"),
    date: store.today(),
    audience,
    pairId: ask.id,
    source: "count",
    responses: plan.responses,
    minN,
    counts,
    createdAt: now,
    updatedAt: now,
  };
  // The row first: should the stamp fail, the row still blocks a second count.
  await store.putRound(row);
  await store.write((s) => ({
    ...s,
    asks: s.asks.map((a) => (a.id === ask.id ? { ...a, askedAt: now, updatedAt: now } : a)),
  }));
  const withheld = inst.items.filter((i) => !counts[i.id]).map((i) => i.id);
  return { logged: true as const, roundId: row.id, withheld };
}

/**
 * log_counts' confirm card line: the round as the page's list names it, by
 * who it is about and the role ("Round: “Alex” (Scrum Master)"), then how
 * many people answered and how many statements it keeps, never a
 * statement's id. It reads log_counts' own plan; null, for the arguments
 * read one by one, when log_counts would refuse.
 */
async function logCountsDetail(p: LogInput): Promise<string | null> {
  const plan = await planLogCounts(browserStore, p);
  if ("reason" in plan) return null;
  const { ask } = plan;
  return detailLine([
    ["Round", `${quotedWords(ask.subject)} (${FEEDBACK_ROLE_LABELS[ask.role]})`],
    ["Responses", String(plan.responses)],
    ["", countWords(Object.keys(plan.counts).length, "statement")],
  ]);
}

registry.register({
  id: "tool.feedback_studio.log_counts",
  toolId: "tool.feedback_studio",
  name: "log_counts",
  category: "write",
  requiresConfirmation: false,
  description: `Save the totals of a feedback round from paper slips that someone other than the person rated collected, shuffled and counted: never one person's answers. At least 5 people; a statement fewer than 5 answered is left out (withheld). A round is asked once: once its results showed or counts were saved, it refuses. Returns {logged: true, roundId, withheld: statement ids} or {logged: false, code ('not_found'|'example'|'asked'|'too_few'|'bad_counts'), reason}. ${DIRTY_TAB}`,
  paramsSchema: LogParams,
  confirmDetail: logCountsDetail,
  handler: (p) => logCounts(browserStore, p),
  mcpHandler: (p, ctx) => logCounts(serverStore(ctx.userId), p),
});
