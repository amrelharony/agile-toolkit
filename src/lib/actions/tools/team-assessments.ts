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
 *   4. set_round      — rename, redate, set the sprint or the note.
 *   5. remove_round   — delete a round.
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverDeleteEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { loadInstrument } from "@/lib/assessments/catalog";
import { checkCounts, withheldBelow } from "@/lib/assessments/counts";
import { defaultRoundName, minNFor, newAssessmentRoundId } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  ASSESSMENT_ROUND_KIND,
  type AssessmentRound,
  type Sprint,
} from "@/lib/stores/workspace-types";
import {
  TEAM_ASSESSMENTS_TOOL,
  TEAM_CHECK_ORDER,
  TEAM_CHECK_WAYS,
  checkAudience,
} from "@/lib/team-assessments/checks";
import {
  linkTargetsOf,
  liveRoutes,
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
  const loaded = await Promise.all(TEAM_CHECK_ORDER.map((id) => loadInstrument(id)));
  return loaded.filter((i): i is AssessmentInstrument => i !== null);
}

const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** The server's day is UTC on a typical deploy, not the user's: the day after it is allowed too. */
const latestDay = (onServer: boolean) => {
  const today = todayLocalISO();
  return onServer ? addDays(today, 1) : today;
};

/* ── list_state ─────────────────────────────────────────────────────── */

const ListParams = z.object({
  instrument: z
    .enum(TEAM_CHECK_ORDER)
    .optional()
    .describe("Only this check's rounds (an id from instruments)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("At most this many rounds, newest first (default 20)."),
});

async function listState(store: Store, params: z.infer<typeof ListParams>) {
  const [checks, raw, targets] = await Promise.all([loadChecks(), store.rounds(), store.targets()]);
  const byId = new Map(checks.map((c) => [c.id, c]));
  const rounds = readTeamRounds(raw);
  const real = rounds.filter((r) => !isExampleId(r.id));
  const byInstrument = Object.fromEntries(TEAM_CHECK_ORDER.map((id) => [id, 0])) as Record<
    string,
    number
  >;
  for (const r of real) byInstrument[r.instrumentId] = (byInstrument[r.instrumentId] ?? 0) + 1;
  const shown = rounds
    .filter((r) => !params.instrument || r.instrumentId === params.instrument)
    .reverse()
    .slice(0, params.limit ?? 20);
  return {
    total: real.length,
    byInstrument,
    instruments: checks.map((c) => ({
      id: c.id,
      name: c.name,
      family: c.family,
      audience: checkAudience(c.id),
      ways: [...TEAM_CHECK_WAYS],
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
          updatedAt: r.updatedAt,
        },
      ];
    }),
  };
}

registry.register({
  id: "tool.team_assessments.list_state",
  toolId: "tool.team_assessments",
  name: "list_state",
  category: "read",
  description:
    "Summarise Team Assessments: short team checks answered on phones or paper, kept only as totals per statement (never anyone's answers). Returns {total, byInstrument (rounds per check), instruments: {id, name, family, audience ('team'), ways ('room' live round or count entry, 'device' one phone passed round), minN (results wait for this many answers: 5 on sensitive checks, else 3), sensitive, dimensions: {id, label}[], items (how many statements)}[], rounds: {id, example (true for an example from Load example), instrument, audience, name, date, sprintId|null, source ('room'|'count'|'device'), responses, minN, verdict (the sentence the page shows above the results), overall|null, dimensions: {id, label, score|null (null: too few answers), band|null}[], withheld (statements held back for too few answers), summary: {text, focus: {dimensionId, text, sent (routes whose card or impediment is still there)}[]}|null, sent (the round's own retro topic, while its card is there), updatedAt}[]} newest first. total and byInstrument leave example rounds out. Statement text comes only from get_instrument.",
  paramsSchema: ListParams,
  handler: (params) => listState(browserStore, params),
  mcpHandler: (params, ctx) => listState(serverStore(ctx.userId), params),
});

/* ── get_instrument ─────────────────────────────────────────────────── */

const GetParams = z.object({
  instrument: z.enum(TEAM_CHECK_ORDER).describe("The check's id (see list_state)."),
});

/** How a check is read, in one sentence. */
function scoringText(inst: AssessmentInstrument): string {
  const s = inst.scoring;
  if (s.kind === "profile") {
    return "The dimension that scores highest is the one the team sounds most like.";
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
    })),
  };
}

registry.register({
  id: "tool.team_assessments.get_instrument",
  toolId: "tool.team_assessments",
  name: "get_instrument",
  category: "read",
  description:
    "One team check's scale and statements, in the order phones show them, to help type in counts from paper. Returns {id, name, credit|null, scale: {value, label}[] (the counts' order), scoring (how it is read, one sentence), minN, sensitive (true: count it from paper slips only, never a show of hands), items: {id, dimension, text, reversed (worded the other way: scored turned round)}[]}.",
  paramsSchema: GetParams,
  handler: (params) => getInstrument(params),
  mcpHandler: (params) => getInstrument(params),
});

/* ── log_round ──────────────────────────────────────────────────────── */

const LogParams = z.object({
  instrument: z.enum(TEAM_CHECK_ORDER).describe("The check's id (see list_state)."),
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

async function logRound(store: Store, params: z.infer<typeof LogParams>, onServer: boolean) {
  const inst = await loadInstrument(params.instrument);
  if (!inst) {
    return { logged: false as const, reason: "That isn't one of Team Assessments' checks." };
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

registry.register({
  id: "tool.team_assessments.log_round",
  toolId: "tool.team_assessments",
  name: "log_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Save a round of a team check as totals only, as the page's Enter counts does: answers counted on paper, or by a show of hands only on a check that isn't sensitive (sensitive in list_state and get_instrument: Five layers of teamwork, Team dynamics, Team stage, Team journey and the Culture check are counted from paper slips only, so nobody's answer is seen). Params: {instrument, name? (≤80; blank: 'Round N'), date?: YYYY-MM-DD (not in the future; default today; pass the user's local date: over MCP the default is the server's (UTC) day, and the day after it is still accepted), sprintId? (an existing sprint), counts: {statementId: [n per scale point]} (get_instrument lists them), responses (people who answered)}. Needs at least the check's minN people (5 on sensitive checks, else 3) and no statement with more answers than people; a statement with fewer than minN answers is held back. Returns {logged: true, roundId, verdict, dimensions: {id, label, score|null, band|null}[]} or {logged: false, reason}.",
  paramsSchema: LogParams,
  handler: (params) => logRound(browserStore, params, false),
  mcpHandler: (params, ctx) => logRound(serverStore(ctx.userId), params, true),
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
});

/** A round to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ round: AssessmentRound } | { reason: "not_found" | "example" }> {
  const round = readTeamRounds(await store.rounds()).find((r) => r.id === id);
  if (!round) return { reason: "not_found" };
  if (isExampleId(round.id)) return { reason: "example" };
  return { round };
}

async function setRound(store: Store, params: z.infer<typeof SetParams>, onServer: boolean) {
  const found = await writable(store, params.roundId);
  if (!("round" in found)) return { updated: false as const, reason: found.reason };
  const r = found.round;
  const next: AssessmentRound = { ...r };
  const fields: string[] = [];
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
  if (fields.length > 0) {
    next.updatedAt = nowIso();
    await store.put(next);
  }
  return {
    updated: true as const,
    round: {
      id: next.id,
      name: next.name,
      date: next.date,
      sprintId: next.sprintId ?? null,
      note: next.note ?? null,
    },
    fields,
  };
}

registry.register({
  id: "tool.team_assessments.set_round",
  toolId: "tool.team_assessments",
  name: "set_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Change a round's details: {roundId, name? (≤80), date? (YYYY-MM-DD, not in the future; over MCP the server's UTC day and the day after it are accepted), sprintId? (an existing sprint; null clears it), note? (≤1000; \"\" clears it)}. Its counts never change. Returns {updated: true, round: {id, name, date, sprintId|null, note|null}, fields (what changed)} or {updated: false, reason: 'not_found' | 'example' (example rounds aren't changed) | a sentence}.",
  paramsSchema: SetParams,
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

registry.register({
  id: "tool.team_assessments.remove_round",
  toolId: "tool.team_assessments",
  name: "remove_round",
  category: "write",
  requiresConfirmation: false,
  description:
    "Delete a round by id (from list_state). The page offers Undo; an agent's removal is final, so confirm with the user first. Returns {removed: true} or {removed: false, reason: 'not_found' | 'example' (example rounds aren't removed here: Clear example on the page does it)}.",
  paramsSchema: RemoveParams,
  handler: (params) => removeRound(browserStore, params),
  mcpHandler: (params, ctx) => removeRound(serverStore(ctx.userId), params),
});
