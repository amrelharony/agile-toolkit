/**
 * Team Assessments — tool-local actions.
 *
 * Category: Team Health & Maturity (the tools plan's P3.1)
 *
 * Agent surface: tool.team_assessments.*
 * Backing CRUD : workspace.assessment_round.* (the assessment engine's
 *                rounds, filtered by toolId "team-assessments"; kind
 *                ASSESSMENT_ROUND_KIND).
 *
 *   1. list_state     — the checks and the rounds, each scored as the page
 *                       scores it, with its verdict and where it was sent
 *                       (newest first; examples listed and marked, but left
 *                       out of the totals).
 *   2. get_instrument — one check's scale and statements, to help type in
 *                       counts from paper.
 *   3. log_round      — save a round's counts (totals only), as the page's
 *                       count entry does.
 *   4. set_round      — rename, redate, set the sprint or the note, and
 *                       pair or unpair a Zombie Scrum round (P3.1b).
 *   5. remove_round   — delete a round.
 *   6. log_conflict_view — save a coach's own view of a conflict, from
 *                       Levels of conflict (P3.1b).
 *
 * A coach's own conflict views reach Amr only as {id, example, date,
 * level}: their situation's name, note and counts never leave the page
 * through these verbs (CONFLICT_CHECK_NOTE says so). The engine's round
 * CRUD (workspace.assessment_round.*) reads the same rows, so what it may
 * list of a view, and its refusal to update one, live in
 * lib/team-assessments/private-views. Views never count in the totals and
 * never carry a summary or a send.
 *
 * Every row is read through the tool's reader (lib/team-assessments/rounds:
 * the engine's floor, the tool's checks, each check's audience). A round
 * holds totals per statement, never anyone's answers, and nothing here
 * returns more. Writes to example rounds are refused ("example"), and every
 * write passes `teamRoundProblem`. No verb writes a summary or a focus
 * line: those come only from the page's accept step. A round's or a focus
 * line's sends count only while their card or impediment is still there.
 * Nothing here reaches other people: every verb is the visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import { countWords, dateWords, detailLine, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverDeleteEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { instrumentMeta, loadInstrument } from "@/lib/assessments/catalog";
import { addSheet, checkCounts, withheldBelow } from "@/lib/assessments/counts";
import { defaultRoundName, minNFor, newAssessmentRoundId } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  ASSESSMENT_ROUND_KIND,
  type AssessmentRound,
  type Sprint,
} from "@/lib/stores/workspace-types";
import {
  CONFLICT_CHECK,
  TEAM_ASSESSMENTS_TOOL,
  TEAM_ASSESSMENT_CHECKS,
  checkAudience,
  checkWays,
} from "@/lib/team-assessments/checks";
import { conflictLevel } from "@/lib/team-assessments/conflict";
import {
  isConflictView,
  linkTargetsOf,
  liveRoutes,
  pairIdFor,
  pairOf,
  pairProblem,
  readTeamRounds,
  teamRoundProblem,
  type LinkTargets,
} from "@/lib/team-assessments/rounds";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { addDays } from "@/lib/impediments/model";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_SPRINT = "workspace:sprint";
const KIND_RETRO = "workspace:retroBoard";
const KIND_IMPEDIMENT = "workspace:impediment";

/** The most a round's name and note hold (the engine's ASSESSMENT_ROUND_MAX). */
const NAME_MAX = 80;
const NOTE_MAX = 1000;

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  rounds: () => Promise<unknown[]>;
  put: (r: AssessmentRound) => Promise<void>;
  remove: (id: string) => Promise<void>;
  sprints: () => Promise<Sprint[]>;
  /** The retro cards and impediments a round's sends can reach now. */
  targets: () => Promise<LinkTargets>;
}

const browserStore: Store = {
  rounds: async () => ws().assessmentRounds ?? [],
  put: async (r) => ws().upsertAssessmentRound(r),
  remove: async (id) => ws().removeAssessmentRound(id),
  sprints: async () => ws().sprints ?? [],
  targets: async () => linkTargetsOf({ boards: ws().retroBoards, impediments: ws().impediments }),
};

const serverStore = (userId: string): Store => ({
  rounds: () => serverListEntities<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND),
  put: async (r) => {
    await serverUpsertEntity<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND, r);
  },
  remove: (id) => serverDeleteEntity(userId, ASSESSMENT_ROUND_KIND, id),
  sprints: () => serverListEntities<Sprint>(userId, KIND_SPRINT),
  targets: async () => {
    const [boards, impediments] = await Promise.all([
      serverListEntities(userId, KIND_RETRO),
      serverListEntities(userId, KIND_IMPEDIMENT),
    ]);
    return linkTargetsOf({ boards, impediments });
  },
});

/** Every check, loaded (the bundler caches each module after its first load). */
async function loadChecks(): Promise<AssessmentInstrument[]> {
  const loaded = await Promise.all(TEAM_ASSESSMENT_CHECKS.map((id) => loadInstrument(id)));
  return loaded.filter((i): i is AssessmentInstrument => i !== null);
}

/** A coach's own view as Amr sees it: its date and level, never its situation, note or answers. */
function viewOf(inst: AssessmentInstrument | undefined, r: AssessmentRound) {
  return {
    id: r.id,
    example: isExampleId(r.id),
    date: r.date,
    level: inst ? (conflictLevel(inst, scoreRound(inst, r))?.n ?? null) : null,
  };
}

const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** The server's day is UTC on a typical deploy, not the user's: the day after it is allowed too. */
const latestDay = (onServer: boolean) => {
  const today = todayLocalISO();
  return onServer ? addDays(today, 1) : today;
};

/** A round as the page's pair section names one: "“Outside view”, 2 Nov 2026". */
const roundWords = (r: AssessmentRound) => {
  const day = dateWords(r.date);
  return day ? `${quotedWords(r.name)}, ${day}` : quotedWords(r.name);
};

/**
 * A round on a confirm card: under its check's name as the page heads its
 * results ("Five layers of teamwork: “Round 1”, 2 Nov 2026"), or, for a
 * coach's own conflict view, as "Your view".
 */
const roundField = (r: AssessmentRound, checkName?: string): DetailField =>
  isConflictView(r)
    ? ["Your view", roundWords(r)]
    : [checkName ?? instrumentMeta(r.instrumentId)?.name ?? "Round", roundWords(r)];

/* ── list_state ─────────────────────────────────────────────────────── */

const ListParams = z.object({
  instrument: z
    .enum(TEAM_ASSESSMENT_CHECKS)
    .optional()
    .describe("Only this check's rounds (an id from instruments)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("At most this many rounds and conflict views, newest first (default 20)."),
});

async function listState(store: Store, params: z.infer<typeof ListParams>) {
  const [checks, raw, targets] = await Promise.all([loadChecks(), store.rounds(), store.targets()]);
  const byId = new Map(checks.map((c) => [c.id, c]));
  const all = readTeamRounds(raw);
  // The team's and stakeholders' rounds; a coach's own conflict views apart, never counted.
  const rounds = all.filter((r) => !isConflictView(r));
  const views = all.filter(isConflictView);
  const real = rounds.filter((r) => !isExampleId(r.id));
  const byInstrument = Object.fromEntries(
    TEAM_ASSESSMENT_CHECKS.filter((id) => id !== CONFLICT_CHECK).map((id) => [id, 0])
  ) as Record<string, number>;
  for (const r of real) byInstrument[r.instrumentId] = (byInstrument[r.instrumentId] ?? 0) + 1;
  const limit = params.limit ?? 20;
  const shown = rounds
    .filter((r) => !params.instrument || r.instrumentId === params.instrument)
    .reverse()
    .slice(0, limit);
  const viewsShown =
    params.instrument && params.instrument !== CONFLICT_CHECK
      ? []
      : [...views].reverse().slice(0, limit);
  const conflict = byId.get(CONFLICT_CHECK);
  return {
    total: real.length,
    byInstrument,
    instruments: checks.map((c) => ({
      id: c.id,
      name: c.name,
      family: c.family,
      audience: checkAudience(c.id),
      ways: [...checkWays(c.id)],
      minN: minNFor(c, "team-assessments"),
      sensitive: c.sensitive === true,
      dimensions: c.dimensions.map((d) => ({ id: d.id, label: d.label })),
      items: c.items.length,
    })),
    rounds: shown.flatMap((r) => {
      const inst = byId.get(r.instrumentId);
      if (!inst) return [];
      const score = scoreRound(inst, r);
      return [
        {
          id: r.id,
          example: isExampleId(r.id),
          instrument: r.instrumentId,
          audience: r.audience,
          name: r.name,
          date: r.date,
          sprintId: r.sprintId ?? null,
          source: r.source,
          responses: r.responses,
          minN: r.minN,
          verdict: verdictLine(inst, score).text,
          overall: score.overall ? round2(score.overall.score) : null,
          dimensions: score.dimensions.map((d) => ({
            id: d.id,
            label: d.label,
            score: round2(d.score),
            band: d.band?.label ?? null,
          })),
          withheld: score.items.filter((i) => !i.shown).length,
          summary: r.summary
            ? {
                text: r.summary.text,
                focus: r.summary.focus.map((f) => ({
                  dimensionId: f.dimensionId,
                  text: f.text,
                  sent: liveRoutes(f.sentTo, targets),
                })),
              }
            : null,
          sent: liveRoutes(r.sentTo, targets),
          paired: pairOf(r, rounds)?.id ?? null,
          updatedAt: r.updatedAt,
        },
      ];
    }),
    conflictViews: viewsShown.map((v) => viewOf(conflict, v)),
  };
}

registry.register({
  id: "tool.team_assessments.list_state",
  toolId: "tool.team_assessments",
  name: "list_state",
  category: "read",
  description:
    "Summarise Team Assessments: short team checks answered on phones or paper, kept only as totals per statement (never anyone's answers), and a coach's own views of conflicts. Returns {total, byInstrument (rounds per check), instruments: {id, name, family, audience ('team'; 'stakeholders' for zombie-scrum-outside, the Zombie Scrum check's stakeholders' set; 'self' for conflict-level, Levels of conflict, answered alone), ways ('room' live round or count entry, 'device' one phone passed round, 'self' answered alone), minN (results wait for this many answers: 5 on sensitive checks, 1 on conflict-level, else 3), sensitive, dimensions: {id, label}[], items (how many statements)}[], rounds: {id, example (true for an example from Load example), instrument, audience, name, date, sprintId|null, source ('room'|'count'|'device'), responses, minN, verdict (the sentence the page shows above the results), overall|null, dimensions: {id, label, score|null (null: too few answers), band|null}[], withheld (statements held back for too few answers), summary: {text, focus: {dimensionId, text, sent (routes whose card or impediment is still there)}[]}|null, sent (the round's own retro topic, while its card is there), paired (the id of the Zombie Scrum round of the other audience paired with it, or null), updatedAt}[], conflictViews: {id, example, date, level (1-5, the highest level of conflict whose signals show; null: none)}[]} newest first. A conflict view is the user's alone: you see only its date and level, never its situation or answers, and it never counts in total or byInstrument. total and byInstrument leave example rounds out. Statement text comes only from get_instrument.",
  paramsSchema: ListParams,
  handler: (params) => listState(browserStore, params),
  mcpHandler: (params, ctx) => listState(serverStore(ctx.userId), params),
});

/* ── get_instrument ─────────────────────────────────────────────────── */

const GetParams = z.object({
  instrument: z.enum(TEAM_ASSESSMENT_CHECKS).describe("The check's id (see list_state)."),
});

/** How a check is read, in one sentence. */
function scoringText(inst: AssessmentInstrument): string {
  const s = inst.scoring;
  if (s.kind === "profile") {
    return "The dimension that scores highest is the one the team sounds most like.";
  }
  if (s.kind === "ladder" && s.mode === "highest") {
    return `Levels in order: the highest one whose signals score ${s.at} or more is how far it has gone.`;
  }
  if (s.kind === "ladder") {
    return `Dimensions build on each other in order: the first one under ${s.at} is where to start.`;
  }
  return "Each dimension's score is the mean of its statements (reverse-scored ones turned round); the lowest is where to start.";
}

async function getInstrument(params: z.infer<typeof GetParams>) {
  const inst = await loadInstrument(params.instrument);
  if (!inst) return { ok: false as const, reason: "That isn't one of Team Assessments' checks." };
  return {
    id: inst.id,
    name: inst.name,
    credit: inst.credit?.text ?? null,
    scale: inst.scale.points.map((p) => ({ value: p.value, label: p.label })),
    scoring: scoringText(inst),
    minN: minNFor(inst, "team-assessments"),
    sensitive: inst.sensitive === true,
    items: inst.items.map((i) => ({
      id: i.id,
      dimension: i.dimension,
      text: i.text,
      reversed: i.reversed === true,
      optional: i.optional === true,
    })),
  };
}

registry.register({
  id: "tool.team_assessments.get_instrument",
  toolId: "tool.team_assessments",
  name: "get_instrument",
  category: "read",
  description:
    "One check's scale and statements, in the order phones show them, to help type in counts from paper (or, for conflict-level, a coach's own answers for log_conflict_view). Returns {id, name, credit|null, scale: {value, label}[] (the counts' order), scoring (how it is read, one sentence), minN, sensitive (true: count it from paper slips only, never a show of hands), items: {id, dimension, text, reversed (worded the other way: scored turned round), optional (people may skip it)}[]}.",
  paramsSchema: GetParams,
  handler: (params) => getInstrument(params),
  mcpHandler: (params) => getInstrument(params),
});

/* ── log_round ──────────────────────────────────────────────────────── */

const LogParams = z.object({
  instrument: z.enum(TEAM_ASSESSMENT_CHECKS).describe("The check's id (see list_state)."),
  name: z
    .string()
    .trim()
    .max(NAME_MAX)
    .optional()
    .describe("The round's name; blank: 'Round N' for that check."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("When it was taken, YYYY-MM-DD; default today."),
  sprintId: z.string().max(64).optional().describe("An existing sprint's id."),
  counts: z
    .record(z.string().max(24), z.array(z.number().int().min(0).max(999)).max(11))
    .describe(
      "Statement id → how many gave each answer, one count per scale point in the scale's order (raw, as answered; get_instrument lists the statements and the scale)."
    ),
  responses: z.number().int().min(1).max(999).describe("How many people answered."),
});

type LogInput = z.infer<typeof LogParams>;

/**
 * The round log_round saves, or why not: the check and the row as it will
 * be written (thin statements held back, the name 'Round N' when none is
 * given). Shared with its confirm line, so the card reads the rules the
 * write does.
 */
async function planLogRound(store: Store, params: LogInput, onServer: boolean) {
  const inst = await loadInstrument(params.instrument);
  if (!inst) {
    return { logged: false as const, reason: "That isn't one of Team Assessments' checks." };
  }
  if (inst.id === CONFLICT_CHECK) {
    return {
      logged: false as const,
      reason: "Use log_conflict_view: this check is for one person.",
    };
  }
  const date = params.date ?? todayLocalISO();
  const audience = checkAudience(inst.id);
  const problem = teamRoundProblem({ instrumentId: inst.id, audience, date }, latestDay(onServer));
  if (problem) return { logged: false as const, reason: problem };
  if (params.sprintId && !(await store.sprints()).some((s) => s.id === params.sprintId)) {
    return { logged: false as const, reason: `No sprint with id "${params.sprintId}".` };
  }
  const minN = minNFor(inst, "team-assessments");
  const checked = checkCounts(inst, params.counts, params.responses, minN);
  if (!checked.ok) return { logged: false as const, reason: checked.reason };
  const counts = withheldBelow(checked.counts, minN);
  if (Object.keys(counts).length === 0) {
    return {
      logged: false as const,
      reason: `Every statement had fewer than ${minN} answers, so there is nothing to save.`,
    };
  }
  const now = nowIso();
  const name =
    cutText(params.name?.trim() ?? "", NAME_MAX) ||
    defaultRoundName(await store.rounds(), TEAM_ASSESSMENTS_TOOL, inst.id);
  const row: AssessmentRound = {
    id: newAssessmentRoundId(),
    toolId: TEAM_ASSESSMENTS_TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name,
    date,
    audience,
    ...(params.sprintId ? { sprintId: params.sprintId } : {}),
    source: "count",
    responses: checked.responses,
    minN,
    counts,
    createdAt: now,
    updatedAt: now,
  };
  return { inst, row };
}

async function logRound(store: Store, params: LogInput, onServer: boolean) {
  const plan = await planLogRound(store, params, onServer);
  if ("reason" in plan) return plan;
  const { inst, row } = plan;
  await store.put(row);
  const score = scoreRound(inst, row);
  return {
    logged: true as const,
    roundId: row.id,
    verdict: verdictLine(inst, score).text,
    dimensions: score.dimensions.map((d) => ({
      id: d.id,
      label: d.label,
      score: round2(d.score),
      band: d.band?.label ?? null,
    })),
  };
}

/**
 * log_round's confirm card line: the round under its check's name, as the
 * page heads its results, with its name and day, then how many people
 * answered and how many statements it keeps ("Five layers of teamwork:
 * “Round 2”, 8 Dec 2026 · Responses: 6 · 25 statements"), and its sprint by
 * name; never a statement's id. It reads log_round's own plan; null, for
 * the arguments read one by one, when log_round would refuse.
 */
async function logRoundDetail(params: LogInput): Promise<string | null> {
  const plan = await planLogRound(browserStore, params, false);
  if ("reason" in plan) return null;
  const { inst, row } = plan;
  const fields: DetailField[] = [
    roundField(row, inst.name),
    ["Responses", String(row.responses)],
    ["", countWords(Object.keys(row.counts).length, "statement")],
  ];
  const sprint = row.sprintId
    ? (await browserStore.sprints()).find((s) => s.id === row.sprintId)
    : undefined;
  if (sprint) fields.push(["Sprint", quotedWords(sprint.name)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.team_assessments.log_round",
  toolId: "tool.team_assessments",
  name: "log_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Save a round of a team check as totals only, as the page's Enter counts does: answers counted on paper, or by a show of hands only on a check that isn't sensitive (sensitive in list_state and get_instrument: Five layers of teamwork, Team dynamics, Team stage, Team journey and the Culture check are counted from paper slips only, so nobody's answer is seen). For the Zombie Scrum check's stakeholders, log zombie-scrum-outside (saved as a stakeholders' round; pair it with set_round). Not for conflict-level: use log_conflict_view. Params: {instrument, name? (≤80; blank: 'Round N'), date?: YYYY-MM-DD (not in the future; default today; pass the user's local date: over MCP the default is the server's (UTC) day, and the day after it is still accepted), sprintId? (an existing sprint), counts: {statementId: [n per scale point]} (get_instrument lists them), responses (people who answered)}. Needs at least the check's minN people (5 on sensitive checks, else 3) and no statement with more answers than people; a statement with fewer than minN answers is held back. Returns {logged: true, roundId, verdict, dimensions: {id, label, score|null, band|null}[]} or {logged: false, reason}.",
  paramsSchema: LogParams,
  confirmDetail: logRoundDetail,
  handler: (params) => logRound(browserStore, params, false),
  mcpHandler: (params, ctx) => logRound(serverStore(ctx.userId), params, true),
});

/* ── log_conflict_view ──────────────────────────────────────────────── */

const ConflictParams = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(NAME_MAX)
    .describe("The situation, described without people's names, e.g. 'Release-date disagreement'."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("When, YYYY-MM-DD; default today."),
  answers: z
    .record(z.string().max(24), z.number().int().min(1).max(3))
    .describe(
      "Statement id → the answer's value on the scale: 1 'Not seen', 2 'Now and then', 3 'Often'. Every statement of conflict-level (get_instrument lists them)."
    ),
});

type ConflictInput = z.infer<typeof ConflictParams>;

/**
 * The view log_conflict_view saves, or why not: Levels of conflict and the
 * row as it will be written, every statement answered on its scale. Shared
 * with its confirm line, so the card reads the rules the write does.
 */
async function planConflictView(params: ConflictInput, onServer: boolean) {
  const inst = await loadInstrument(CONFLICT_CHECK);
  if (!inst) return { logged: false as const, reason: "Levels of conflict couldn't be loaded." };
  const values = inst.scale.points.map((p) => p.value);
  const sheet: Record<string, number> = {};
  for (const [id, value] of Object.entries(params.answers)) {
    if (!inst.items.some((i) => i.id === id)) {
      return { logged: false as const, reason: `"${id}" isn't a statement of ${inst.name}.` };
    }
    const at = values.indexOf(value);
    if (at < 0) {
      return { logged: false as const, reason: `${id} needs a value from 1 to ${values.length}.` };
    }
    sheet[id] = at;
  }
  const missing = inst.items.filter((i) => sheet[i.id] === undefined).length;
  if (missing > 0) {
    return {
      logged: false as const,
      reason: `Answer every statement: ${missing} ${missing === 1 ? "is" : "are"} missing.`,
    };
  }
  const now = nowIso();
  const row: AssessmentRound = {
    id: newAssessmentRoundId(),
    toolId: TEAM_ASSESSMENTS_TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name: cutText(params.name.trim(), NAME_MAX),
    date: params.date ?? todayLocalISO(),
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts: addSheet({}, inst, sheet),
    createdAt: now,
    updatedAt: now,
  };
  const problem = teamRoundProblem(row, latestDay(onServer));
  if (problem) return { logged: false as const, reason: problem };
  return { inst, row };
}

async function logConflictView(store: Store, params: ConflictInput, onServer: boolean) {
  const plan = await planConflictView(params, onServer);
  if ("reason" in plan) return plan;
  const { inst, row } = plan;
  await store.put(row);
  return { logged: true as const, roundId: row.id, level: viewOf(inst, row).level };
}

/**
 * log_conflict_view's confirm card line: the view by its situation and day,
 * as the page's list names it, the level it reaches by the check's label
 * ("Level 3: Trying to win"; "No clear level" when none shows) and how many
 * statements were answered, never a statement's id or an answer. It reads
 * log_conflict_view's own plan; null, for the arguments read one by one,
 * when log_conflict_view would refuse.
 */
async function logConflictViewDetail(params: ConflictInput): Promise<string | null> {
  const plan = await planConflictView(params, false);
  if ("reason" in plan) return null;
  const { inst, row } = plan;
  const level = conflictLevel(inst, scoreRound(inst, row));
  return detailLine([
    roundField(row),
    [level ? level.label : "No clear level", ""],
    ["", countWords(Object.keys(params.answers).length, "statement")],
  ]);
}

registry.register({
  id: "tool.team_assessments.log_conflict_view",
  toolId: "tool.team_assessments",
  name: "log_conflict_view",
  category: "write",
  requiresConfirmation: false,
  description:
    "Save the user's own view of a conflict with Levels of conflict (conflict-level), answered alone about what they see and hear; it never opens a room and is never sent to another tool. Params: {name (the situation, ≤80; describe it without people's names), date?: YYYY-MM-DD (not in the future; default today; over MCP the server's UTC day and the day after it are accepted), answers: {statementId: 1 'Not seen' | 2 'Now and then' | 3 'Often'} for every statement get_instrument lists}. Returns {logged: true, roundId, level (1-5, the highest level whose signals show; null: none)} or {logged: false, reason}. Afterwards you see only its date and level.",
  paramsSchema: ConflictParams,
  confirmDetail: logConflictViewDetail,
  handler: (params) => logConflictView(browserStore, params, false),
  mcpHandler: (params, ctx) => logConflictView(serverStore(ctx.userId), params, true),
});

/* ── set_round ──────────────────────────────────────────────────────── */

const SetParams = z.object({
  roundId: z.string().min(1).describe("The round's id (see list_state)."),
  name: z.string().trim().min(1).max(NAME_MAX).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("YYYY-MM-DD, not in the future."),
  sprintId: z
    .string()
    .max(64)
    .nullable()
    .optional()
    .describe("An existing sprint's id; null clears it."),
  note: z.string().max(NOTE_MAX).optional().describe('The round\'s note; "" clears it.'),
  pairWith: z
    .string()
    .min(1)
    .nullable()
    .optional()
    .describe(
      "Zombie Scrum only: the id of the round of the other audience to pair it with (a team round with a stakeholders' round); null unpairs it."
    ),
});

/** A round to write, or why not; with the tool's rounds as read (for a pair's checks). */
async function writable(
  store: Store,
  id: string
): Promise<
  { round: AssessmentRound; rounds: AssessmentRound[] } | { reason: "not_found" | "example" }
> {
  const rounds = readTeamRounds(await store.rounds());
  const round = rounds.find((r) => r.id === id);
  if (!round) return { reason: "not_found" };
  if (isExampleId(round.id)) return { reason: "example" };
  return { round, rounds };
}

type SetRoundInput = z.infer<typeof SetParams>;

/**
 * What set_round writes, or why not: the round as it will be, the fields
 * that change, and for a pair the partner (and the partner's row as it will
 * be written too). Shared with its confirm line, so the card reads the rules
 * the write does.
 */
async function planSetRound(store: Store, params: SetRoundInput, onServer: boolean) {
  const found = await writable(store, params.roundId);
  if (!("round" in found)) return { updated: false as const, reason: found.reason };
  const r = found.round;
  const teamRounds = found.rounds.filter((x) => !isConflictView(x));
  const next: AssessmentRound = { ...r };
  const fields: string[] = [];
  // A pair writes both rows: the partner as it will be written, once everything else passes.
  let partner: AssessmentRound | null = null;
  let partnerNext: AssessmentRound | null = null;
  if (params.pairWith === null) {
    if (next.pairId !== undefined) {
      partner = pairOf(r, teamRounds);
      delete next.pairId;
      fields.push("pairId");
    }
  } else if (params.pairWith !== undefined) {
    const asked = teamRounds.find((x) => x.id === params.pairWith);
    const refused = pairProblem(r, asked, teamRounds);
    if (refused || !asked) {
      return { updated: false as const, reason: refused ?? "That round isn't there any more." };
    }
    partner = asked;
    const pairId = pairIdFor(r, partner);
    if (pairId !== r.pairId) {
      next.pairId = pairId;
      fields.push("pairId");
    }
    if (partner.pairId !== pairId) partnerNext = { ...partner, pairId, updatedAt: nowIso() };
  }
  if (params.name !== undefined && params.name !== r.name) {
    next.name = params.name;
    fields.push("name");
  }
  if (params.date !== undefined && params.date !== r.date) {
    next.date = params.date;
    fields.push("date");
  }
  if (params.sprintId !== undefined && (params.sprintId ?? undefined) !== r.sprintId) {
    if (params.sprintId === null) delete next.sprintId;
    else {
      if (!(await store.sprints()).some((s) => s.id === params.sprintId)) {
        return { updated: false as const, reason: `No sprint with id "${params.sprintId}".` };
      }
      next.sprintId = params.sprintId;
    }
    fields.push("sprintId");
  }
  if (params.note !== undefined) {
    const note = params.note.trim();
    if (note !== (r.note ?? "")) {
      if (note) next.note = note;
      else delete next.note;
      fields.push("note");
    }
  }
  const problem = teamRoundProblem(next, latestDay(onServer));
  if (problem) return { updated: false as const, reason: problem };
  if (fields.length > 0) next.updatedAt = nowIso();
  return { round: r, next, fields, partner, partnerNext, teamRounds };
}

async function setRound(store: Store, params: SetRoundInput, onServer: boolean) {
  const plan = await planSetRound(store, params, onServer);
  if ("reason" in plan) return plan;
  const { next, fields, partnerNext, teamRounds } = plan;
  if (fields.length > 0) await store.put(next);
  if (partnerNext) await store.put(partnerNext);
  if (isConflictView(next)) {
    // A coach's own view: Amr sees its date and level, never its situation or note.
    const inst = await loadInstrument(CONFLICT_CHECK);
    const { id, date, level } = viewOf(inst ?? undefined, next);
    return { updated: true as const, round: { id, date, level }, fields };
  }
  return {
    updated: true as const,
    round: {
      id: next.id,
      name: next.name,
      date: next.date,
      sprintId: next.sprintId ?? null,
      note: next.note ?? null,
      paired: partnerNext?.id ?? (next.pairId ? (pairOf(next, teamRounds)?.id ?? null) : null),
    },
    fields,
  };
}

/**
 * set_round's confirm card line: the round by its name, then what the call
 * changes in the page's words: the round it pairs with or is unpaired from,
 * named as the pair section names it, never by id; the name, the day it was
 * taken, the sprint and the note. It reads set_round's own plan, so a field
 * the round already has isn't named; null, for the arguments read one by
 * one, when set_round would refuse.
 */
async function setRoundDetail(params: SetRoundInput): Promise<string | null> {
  const plan = await planSetRound(browserStore, params, false);
  if ("reason" in plan) return null;
  const { round: r, next, partner } = plan;
  const changed = new Set(plan.fields);
  const view = isConflictView(r);
  const fields: DetailField[] = [[view ? "Your view" : "Round", quotedWords(r.name)]];
  if (partner && params.pairWith === null) fields.push([`Unpair from ${roundWords(partner)}`, ""]);
  else if (partner && (changed.has("pairId") || plan.partnerNext)) {
    fields.push(["Pair with", roundWords(partner)]);
  }
  if (changed.has("name")) {
    fields.push([view ? "The situation" : "Round name", quotedWords(next.name)]);
  }
  if (changed.has("date")) fields.push(["Taken on", dateWords(next.date) ?? ""]);
  if (changed.has("sprintId")) {
    const sprint = (ws().sprints ?? []).find((x) => x.id === next.sprintId);
    fields.push(sprint ? ["Sprint", quotedWords(sprint.name)] : ["No sprint", ""]);
  }
  if (changed.has("note")) {
    fields.push(next.note ? ["Note", quotedWords(next.note)] : ["Clears the note", ""]);
  }
  return detailLine(fields);
}

registry.register({
  id: "tool.team_assessments.set_round",
  toolId: "tool.team_assessments",
  name: "set_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Change a round's details: {roundId, name? (≤80), date? (YYYY-MM-DD, not in the future; over MCP the server's UTC day and the day after it are accepted), sprintId? (an existing sprint; null clears it), note? (≤1000; \"\" clears it), pairWith? (Zombie Scrum only: a round of the other audience, a team round with a stakeholders' round, neither already paired with another; both rows are written; null unpairs this one)}. Its counts never change. Returns {updated: true, round: {id, name, date, sprintId|null, note|null, paired (the paired round's id, or null)}, fields (what changed)} or {updated: false, reason: 'not_found' | 'example' (example rounds aren't changed) | a sentence}. For a conflict view (conflictViews in list_state), round is only {id, date, level}.",
  paramsSchema: SetParams,
  confirmDetail: setRoundDetail,
  handler: (params) => setRound(browserStore, params, false),
  mcpHandler: (params, ctx) => setRound(serverStore(ctx.userId), params, true),
});

/* ── remove_round ───────────────────────────────────────────────────── */

const RemoveParams = z.object({
  roundId: z.string().min(1).describe("The round's id (see list_state)."),
});

async function removeRound(store: Store, params: z.infer<typeof RemoveParams>) {
  const found = await writable(store, params.roundId);
  if (!("round" in found)) return { removed: false as const, reason: found.reason };
  await store.remove(found.round.id);
  return { removed: true as const };
}

/**
 * remove_round's confirm card line: the round under its check's name with
 * its name and day ("Five layers of teamwork: “Round 1”, 2 Nov 2026"), or a
 * coach's own view by its situation ("Your view: …"), never its id. Null,
 * for the arguments read one by one, when remove_round would refuse.
 */
async function removeRoundDetail(params: z.infer<typeof RemoveParams>): Promise<string | null> {
  const found = await writable(browserStore, params.roundId);
  if (!("round" in found)) return null;
  return detailLine([roundField(found.round)]);
}

registry.register({
  id: "tool.team_assessments.remove_round",
  toolId: "tool.team_assessments",
  name: "remove_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Delete a round by id (from list_state). The page offers Undo; an agent's removal is final, so confirm with the user first. Returns {removed: true} or {removed: false, reason: 'not_found' | 'example' (example rounds aren't removed here: Clear example on the page does it)}.",
  paramsSchema: RemoveParams,
  confirmDetail: removeRoundDetail,
  handler: (params) => removeRound(browserStore, params),
  mcpHandler: (params, ctx) => removeRound(serverStore(ctx.userId), params),
});
