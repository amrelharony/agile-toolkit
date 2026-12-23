/**
 * Scrum Master Growth — tool-local actions.
 *
 * Category: Performance & Career (the tools plan's P3.5)
 *
 * Agent surface: tool.sm_growth.*
 * Backing rows : the assessment engine's rounds (ASSESSMENT_ROUND_KIND, only
 *                toolId "sm-growth" rows of the sm-competency check), the
 *                Scrum audits (SM_AUDIT_KIND) and the growth plan's steps
 *                (SM_GROWTH_STEP_KIND); the retro boards for the sent flags.
 *
 *   1. list_state   — the latest check's areas and bands, the one before it,
 *                     the latest audit's sections and open lines, and the
 *                     plan's open steps (counts for the rest).
 *   2. get_step     — one step in full, with its evidence.
 *   3. record_check — save a self-check from the person's answers, as the
 *                     page's Save my answers does.
 *   4. record_audit — save a Scrum audit from the person's answers.
 *   5. add_step     — put a step on the growth plan.
 *   6. set_step     — move a step, set its due day, or add evidence.
 *
 * Everything here is the person's own data, so every verb is open to
 * visitors. Example rows are left out of the reads and refused on writes
 * ("example"). Every row goes through the tool's readers (`roundsFor`,
 * `readAudits`, `readSteps`), and a line counts as sent to the retro only
 * while its card is still on a board. The page logs history, not the verbs.
 * The check and the audit's lines load on first use (dynamic imports).
 * Every result stays under 6,000 characters: the lists shrink to fit.
 */

import { z } from "zod";
import {
  countWords,
  dateWords,
  detailLine,
  quotedWords,
  shownList,
  type DetailField,
} from "../confirm-words";
import { registry } from "../registry";
import { serverListEntities, serverUpsertEntity } from "../server-store";
import { loadInstrument } from "@/lib/assessments/catalog";
import { addSheet } from "@/lib/assessments/counts";
import { defaultRoundName, newAssessmentRoundId, roundsFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  SM_COMPETENCY_ID,
  SM_EVIDENCE_MAX,
  SM_EVIDENCE_TEXT_MAX,
  SM_GROWTH_TOOL,
  SM_ANSWER_LABELS,
  SM_OPEN_STEPS_MAX,
  SM_STATUS_LABELS,
  SM_STEP_TEXT_MAX,
  addDays,
  addStepProblem,
  auditContentOf,
  auditScore,
  isOpenStep,
  isRealDay,
  newAuditId,
  newEvidenceId,
  newStepId,
  openStepCount,
  readAudits,
  readSteps,
  retroCardIds,
  sentToRetro,
  withStatus,
  withoutExamples,
  type SmAuditContent,
} from "@/lib/sm-growth/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  SM_AUDIT_ANSWERS,
  SM_AUDIT_KIND,
  SM_GROWTH_STEP_KIND,
  SM_GROWTH_STEP_STATUSES,
  type AssessmentRound,
  type SmAudit,
  type SmGrowthStep,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const KIND_RETRO = "workspace:retroBoard";

/** The most characters a result may have; the lists shrink below it. */
export const SM_GROWTH_RESULT_MAX = 5_500;

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  rounds: () => Promise<unknown[]>;
  audits: () => Promise<unknown[]>;
  steps: () => Promise<unknown[]>;
  boards: () => Promise<unknown[]>;
  putRound: (r: AssessmentRound) => Promise<void>;
  putAudit: (a: SmAudit) => Promise<void>;
  putStep: (s: SmGrowthStep) => Promise<void>;
}

const browserStore: Store = {
  rounds: async () => ws().assessmentRounds ?? [],
  audits: async () => ws().smAudits ?? [],
  steps: async () => ws().smGrowthSteps ?? [],
  boards: async () => ws().retroBoards ?? [],
  putRound: async (r) => ws().upsertAssessmentRound(r),
  putAudit: async (a) => ws().upsertSmAudit(a),
  putStep: async (s) => ws().upsertSmGrowthStep(s),
};

const serverStore = (userId: string): Store => ({
  rounds: () => serverListEntities<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND),
  audits: () => serverListEntities<SmAudit>(userId, SM_AUDIT_KIND),
  steps: () => serverListEntities<SmGrowthStep>(userId, SM_GROWTH_STEP_KIND),
  boards: () => serverListEntities(userId, KIND_RETRO),
  putRound: async (r) => {
    await serverUpsertEntity<AssessmentRound>(userId, ASSESSMENT_ROUND_KIND, r);
  },
  putAudit: async (a) => {
    await serverUpsertEntity<SmAudit>(userId, SM_AUDIT_KIND, a);
  },
  putStep: async (s) => {
    await serverUpsertEntity<SmGrowthStep>(userId, SM_GROWTH_STEP_KIND, s);
  },
});

/** The check, loaded (the bundler caches the module after its first load). */
async function loadCheck(): Promise<AssessmentInstrument> {
  const inst = await loadInstrument(SM_COMPETENCY_ID);
  if (!inst) throw new Error("Scrum Master Growth's check couldn't be loaded.");
  return inst;
}

/** The audit's lines, loaded. */
async function loadAudit(): Promise<SmAuditContent> {
  return auditContentOf(await import("@/lib/sm-growth/audit"));
}

const round2 = (n: number | null | undefined) =>
  n === null || n === undefined ? null : Math.round(n * 100) / 100;

/** The latest day a write may be dated: the server's day is UTC on a typical deploy, so the day after it is allowed too. */
const latestDay = (onServer: boolean) => {
  const today = todayLocalISO();
  return onServer ? addDays(today, 1) : today;
};

const size = (v: unknown) => JSON.stringify(v).length;

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay, { message: "a day on the calendar (YYYY-MM-DD)" });

/* ── list_state ─────────────────────────────────────────────────────── */

async function listState(store: Store) {
  const [inst, content, rawRounds, rawAudits, rawSteps, boards] = await Promise.all([
    loadCheck(),
    loadAudit(),
    store.rounds(),
    store.audits(),
    store.steps(),
    store.boards(),
  ]);
  const checks = roundsFor(rawRounds, SM_GROWTH_TOOL, SM_COMPETENCY_ID, "self").filter(
    (r) => !isExampleId(r.id)
  );
  const audits = readAudits(rawAudits, content).filter((a) => !isExampleId(a.id));
  const steps = readSteps(rawSteps).filter((s) => !isExampleId(s.id));
  const cards = retroCardIds(boards);

  const latest = checks[checks.length - 1];
  const before = checks[checks.length - 2];
  const check = latest
    ? (() => {
        const score = scoreRound(inst, latest);
        return {
          roundId: latest.id,
          day: latest.date,
          overall: round2(score.overall?.score),
          areas: score.dimensions.map((d) => ({
            id: d.id,
            mean: round2(d.score),
            band: d.score === null ? null : (d.band?.label ?? null),
          })),
        };
      })()
    : null;
  const previous = before
    ? {
        roundId: before.id,
        day: before.date,
        overall: round2(scoreRound(inst, before).overall?.score),
      }
    : null;

  const audit = audits[audits.length - 1];
  const scored = audit ? auditScore(audit, content) : null;
  const open = steps.filter(isOpenStep);
  // Doing before To do, each in the plan's order.
  const openOrdered = [
    ...open.filter((s) => s.status === "doing"),
    ...open.filter((s) => s.status === "todo"),
  ];

  const build = (auditLines: number, openSteps: number, cut: number) => ({
    areas: inst.dimensions.map((d) => ({ id: d.id, label: d.label })),
    check,
    previous,
    checks: checks.length,
    audit:
      audit && scored
        ? {
            auditId: audit.id,
            day: audit.day,
            sections: scored.sections.map((s) => ({
              id: s.id,
              label: s.label,
              pct: s.pct,
              notSure: s.notSure,
            })),
            open: scored.open.slice(0, auditLines).map(({ item, line }) => ({
              itemId: item.id,
              text: cutText(item.text, Math.min(100, cut)),
              answer: line.answer,
              sentToRetro: sentToRetro(line, cards),
            })),
            moreOpen: Math.max(0, scored.open.length - auditLines),
          }
        : null,
    steps: {
      open: openOrdered.slice(0, openSteps).map((s) => ({
        id: s.id,
        area: s.area,
        text: cutText(s.text, Math.min(120, cut)),
        status: s.status,
        due: s.due ?? null,
        evidence: s.evidence?.length ?? 0,
      })),
      moreOpen: Math.max(0, openOrdered.length - openSteps),
      done: steps.filter((s) => s.status === "done").length,
      dropped: steps.filter((s) => s.status === "dropped").length,
    },
  });
  // Shrink the lists, then the texts, until the result fits.
  for (const [lines, stepsShown, cut] of [
    [10, 15, 120],
    [10, 10, 120],
    [6, 8, 80],
    [4, 5, 60],
    [2, 3, 40],
    [0, 0, 0],
  ] as const) {
    const out = build(lines, stepsShown, cut);
    if (size(out) <= SM_GROWTH_RESULT_MAX) return out;
  }
  return build(0, 0, 0);
}

registry.register({
  id: "tool.sm_growth.list_state",
  toolId: "tool.sm_growth",
  name: "list_state",
  category: "read",
  description:
    "Summarise Scrum Master Growth, the user's own growth as a Scrum Master: a self-check in eight areas, a Scrum audit of how the team's Scrum runs, and a growth plan of steps with evidence. Returns {areas: {id, label}[] (the check's areas, for add_step), check: {roundId, day, overall (mean 1-5)|null, areas: {id, mean (1-5)|null, band ('Starting out'|'Growing'|'Strong')|null}[]}|null (the latest check), previous: {roundId, day, overall}|null (the one before it), checks (how many), audit: {auditId, day, sections: {id, label, pct (0-100: Yes 2, Partly 1, No 0 over the points possible; 'Not sure' left out)|null, notSure}[], open: {itemId, text, answer ('no'|'partly'), sentToRetro (true while its retro card is still there)}[] (at most 10), moreOpen}|null (the latest audit), steps: {open: {id, area, text, status ('doing'|'todo'), due|null, evidence (how many)}[] (at most 15, Doing first), moreOpen, done, dropped}}. Example rows are left out. Step details and evidence come from get_step.",
  paramsSchema: z.object({}),
  handler: () => listState(browserStore),
  mcpHandler: (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── get_step ───────────────────────────────────────────────────────── */

const GetStepParams = z.object({
  stepId: z.string().min(1).max(64).describe("The step's id (see list_state)."),
});

async function getStep(store: Store, params: z.infer<typeof GetStepParams>) {
  const step = readSteps(await store.steps()).find((s) => s.id === params.stepId);
  if (!step || isExampleId(step.id)) return { found: false as const };
  const build = (cut: number) => ({
    found: true as const,
    id: step.id,
    area: step.area,
    text: step.text,
    why: step.why ?? null,
    status: step.status,
    due: step.due ?? null,
    doneAt: step.doneAt ?? null,
    source: step.source,
    evidence: (step.evidence ?? []).map((e) => ({ day: e.day, text: cutText(e.text, cut) })),
  });
  for (const cut of [400, 250, 150, 80, 40]) {
    const out = build(cut);
    if (size(out) <= SM_GROWTH_RESULT_MAX) return out;
  }
  return build(0);
}

registry.register({
  id: "tool.sm_growth.get_step",
  toolId: "tool.sm_growth",
  name: "get_step",
  category: "read",
  description:
    "One step of the user's growth plan in full. Params: {stepId}. Returns {found: true, id, area (the check's area id), text, why|null, status ('todo'|'doing'|'done'|'dropped'), due (YYYY-MM-DD)|null, doneAt|null, source ('own' typed on the page; 'idea' picked from an area's ideas; 'ai' added by Amr or kept from Ask Amr's summary; 'fallback' kept from the summary suggested without AI), evidence: {day, text}[] (what the user tried; long texts cut)} or {found: false} (no such step, or an example's).",
  paramsSchema: GetStepParams,
  handler: (params) => getStep(browserStore, params),
  mcpHandler: (params, ctx) => getStep(serverStore(ctx.userId), params),
});

/* ── record_check ───────────────────────────────────────────────────── */

const RecordCheckParams = z.object({
  answers: z
    .record(z.string().max(24), z.number().int().min(1).max(5))
    .describe(
      "Statement id → the user's own rating: 1 'Not yet', 2 'Sometimes', 3 'Usually', 4 'Reliably', 5 'I help others do it'. Every statement of the check."
    ),
  day: Day.optional().describe(
    "The day of the check, YYYY-MM-DD, not in the future; default today."
  ),
});

/** The check record_check would save, or why it refuses: shared by the handler and its card. */
async function planCheck(
  store: Store,
  params: z.infer<typeof RecordCheckParams>,
  onServer: boolean
) {
  const inst = await loadCheck();
  const unknown = Object.keys(params.answers).filter((id) => !inst.items.some((i) => i.id === id));
  if (unknown.length > 0) return { reason: "unknown_item", items: unknown.slice(0, 10) };
  const values = inst.scale.points.map((p) => p.value);
  const missing = inst.items
    .filter((i) => !i.optional && !values.includes(params.answers[i.id] as number))
    .map((i) => i.id);
  if (missing.length > 0) return { reason: "missing", missing: missing.slice(0, 10) };
  const day = params.day ?? todayLocalISO();
  if (day > latestDay(onServer)) return { reason: "future_day" };
  const sheet = Object.fromEntries(
    Object.entries(params.answers).map(([id, v]) => [id, values.indexOf(v)])
  );
  // As the page names it: the example's checks aren't counted.
  const name = defaultRoundName(withoutExamples(await store.rounds()), SM_GROWTH_TOOL, inst.id);
  return { inst, day, name, sheet };
}

/** "My check: “Round 2”, 15 Nov 2026 · 32 statements rated · 4 Not yet, 28 Reliably". */
async function recordCheckDetail(params: z.infer<typeof RecordCheckParams>) {
  const plan = await planCheck(browserStore, params, false);
  if ("reason" in plan) return null;
  const ratings = Object.values(params.answers);
  // How many of each rating, in the scale's own words and order.
  const rated = plan.inst.scale.points
    .map((p) => [p.label, ratings.filter((v) => v === p.value).length] as const)
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}`);
  return detailLine([
    ["My check", `${quotedWords(plan.name)}, ${dateWords(plan.day) ?? plan.day}`],
    ["", `${countWords(ratings.length, "statement")} rated`],
    ["", shownList(rated, rated.length)],
  ]);
}

async function recordCheck(
  store: Store,
  params: z.infer<typeof RecordCheckParams>,
  onServer: boolean
) {
  const plan = await planCheck(store, params, onServer);
  if ("reason" in plan) return { recorded: false as const, ...plan };
  const { inst, day, name, sheet } = plan;
  const now = nowIso();
  const row: AssessmentRound = {
    id: newAssessmentRoundId(),
    toolId: SM_GROWTH_TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name,
    date: day,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts: addSheet({}, inst, sheet),
    createdAt: now,
    updatedAt: now,
  };
  await store.putRound(row);
  return { recorded: true as const, roundId: row.id };
}

registry.register({
  id: "tool.sm_growth.record_check",
  toolId: "tool.sm_growth",
  name: "record_check",
  category: "write",
  requiresConfirmation: false,
  description:
    "Save the user's own Scrum Master self-check, as the page's Save my answers does (one person's answers, kept as a self round). Ask the user for each rating; never guess them. Params: {answers: {statementId: 1-5} for every statement (the page shows each one's wording), day? (YYYY-MM-DD, not in the future; default today; over MCP the server's UTC day and the day after it are accepted)}. Returns {recorded: true, roundId} or {recorded: false, reason: 'missing' (with missing: the statement ids not answered, at most 10) | 'unknown_item' (with items) | 'future_day'}. Statement ids, area by area: emp-visible, emp-explain, emp-evidence, emp-adapt; evt-purpose, evt-timebox, evt-quiet, evt-outcome; self-assign, self-questions, self-conflict, self-skills; done-shared, done-hold, done-revisit, done-debt; clear-track, clear-escalate, clear-protect, clear-coach; prod-goal, prod-backlog, prod-stakeholders, prod-refine; org-teach, org-barriers, org-network, org-measures; refl-feedback, refl-learn, refl-try, refl-notes.",
  paramsSchema: RecordCheckParams,
  confirmDetail: recordCheckDetail,
  handler: (params) => recordCheck(browserStore, params, false),
  mcpHandler: (params, ctx) => recordCheck(serverStore(ctx.userId), params, true),
});

/* ── record_audit ───────────────────────────────────────────────────── */

const RecordAuditParams = z.object({
  answers: z
    .record(z.string().max(24), z.enum(SM_AUDIT_ANSWERS))
    .describe("Audit line id → 'yes', 'partly', 'no' or 'not-sure', for every line of the audit."),
  day: Day.optional().describe(
    "The day of the audit, YYYY-MM-DD, not in the future; default today."
  ),
});

/** The audit record_audit would save, or why it refuses: shared by the handler and its card. */
async function planAudit(params: z.infer<typeof RecordAuditParams>, onServer: boolean) {
  const content = await loadAudit();
  const known = new Set(content.items.map((i) => i.id));
  const unknown = Object.keys(params.answers).filter((id) => !known.has(id));
  if (unknown.length > 0) return { reason: "unknown_item", items: unknown.slice(0, 10) };
  const missing = content.items.filter((i) => !params.answers[i.id]).map((i) => i.id);
  if (missing.length > 0) return { reason: "missing", missing: missing.slice(0, 10) };
  const day = params.day ?? todayLocalISO();
  if (day > latestDay(onServer)) return { reason: "future_day" };
  return { content, day };
}

/** "Scrum audit: 8 Dec 2026 · 28 lines answered · 20 Yes, 5 Partly, 2 No, 1 Not sure". */
async function recordAuditDetail(params: z.infer<typeof RecordAuditParams>) {
  const plan = await planAudit(params, false);
  if ("reason" in plan) return null;
  const { content, day } = plan;
  // How many lines got each answer, as the page's buttons read.
  const answered = SM_AUDIT_ANSWERS.map(
    (a) =>
      [SM_ANSWER_LABELS[a], content.items.filter((i) => params.answers[i.id] === a).length] as const
  )
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}`);
  return detailLine([
    ["Scrum audit", dateWords(day) ?? day],
    ["", `${countWords(content.items.length, "line")} answered`],
    ["", shownList(answered, answered.length)],
  ]);
}

async function recordAudit(
  store: Store,
  params: z.infer<typeof RecordAuditParams>,
  onServer: boolean
) {
  const plan = await planAudit(params, onServer);
  if ("reason" in plan) return { recorded: false as const, ...plan };
  const { content, day } = plan;
  const now = nowIso();
  const audit: SmAudit = {
    id: newAuditId(),
    version: content.version,
    day,
    lines: content.items.map((i) => ({ itemId: i.id, answer: params.answers[i.id] })),
    createdAt: now,
    updatedAt: now,
  };
  await store.putAudit(audit);
  return { recorded: true as const, auditId: audit.id };
}

registry.register({
  id: "tool.sm_growth.record_audit",
  toolId: "tool.sm_growth",
  name: "record_audit",
  category: "write",
  requiresConfirmation: false,
  description: `Save a Scrum audit, the user's own checklist of how the team's Scrum runs, from their answers. Ask the user for each answer; never guess them. Params: {answers: {lineId: 'yes'|'partly'|'no'|'not-sure'} for every line (28 lines; 'not-sure' is an answer), day? (YYYY-MM-DD, not in the future; default today; over MCP the server's UTC day and the day after it are accepted)}. Returns {recorded: true, auditId} or {recorded: false, reason: 'missing' (with missing: the line ids not answered, at most 10) | 'unknown_item' (with items) | 'future_day'}. Line ids: sprint-goal-known, sprint-length, sprint-protected, sprint-scope-agreed, plan-why, plan-forecast, plan-how, daily-goal, daily-short, daily-plan, review-stakeholders, review-next, review-backlog, retro-commit, retro-followed, retro-real-issues, retro-dod, backlog-goal, backlog-ordered, backlog-one-owner, backlog-refined, done-written, done-held, done-usable, role-coach, role-impediments, role-outside, role-feedback.`,
  paramsSchema: RecordAuditParams,
  confirmDetail: recordAuditDetail,
  handler: (params) => recordAudit(browserStore, params, false),
  mcpHandler: (params, ctx) => recordAudit(serverStore(ctx.userId), params, true),
});

/* ── add_step ───────────────────────────────────────────────────────── */

const AddStepParams = z.object({
  area: z.string().min(1).max(24).describe("The check's area id it grows (list_state's areas)."),
  text: z
    .string()
    .trim()
    .min(1)
    .max(SM_STEP_TEXT_MAX)
    .describe("The step, doable in a sprint or two."),
  why: z.string().trim().max(SM_STEP_TEXT_MAX).optional().describe("Why it matters."),
  due: Day.optional().describe("When to finish it, YYYY-MM-DD."),
});

/** The step add_step would put on the plan, or why it refuses: shared by the handler and its card. */
async function planAddStep(store: Store, params: z.infer<typeof AddStepParams>) {
  const inst = await loadCheck();
  const area = inst.dimensions.find((d) => d.id === params.area);
  if (!area) return { reason: "unknown_area" };
  const text = params.text.trim();
  const problem = addStepProblem(readSteps(await store.steps()), { area: area.id, text });
  if (problem) return { reason: problem };
  return { areaLabel: area.label, text };
}

/** "Area: Helping the Product Owner · Step: “Pair with the Product Owner weekly” · Due: 20 Dec 2026 · 1 more". */
async function addStepDetail(params: z.infer<typeof AddStepParams>) {
  const plan = await planAddStep(browserStore, params);
  if ("reason" in plan) return null;
  const why = params.why?.trim();
  // In the plan form's order: Area, Step, Due; then the why the step card shows.
  const fields: DetailField[] = [
    ["Area", plan.areaLabel],
    ["Step", quotedWords(plan.text)],
  ];
  if (params.due) fields.push(["Due", dateWords(params.due) ?? params.due]);
  if (why) fields.push(["Why", quotedWords(why)]);
  return detailLine(fields);
}

async function addStep(store: Store, params: z.infer<typeof AddStepParams>) {
  const plan = await planAddStep(store, params);
  if ("reason" in plan) return { added: false as const, reason: plan.reason };
  const { text } = plan;
  const now = nowIso();
  const why = params.why?.trim();
  const step: SmGrowthStep = {
    id: newStepId(),
    area: params.area,
    text,
    ...(why ? { why } : {}),
    source: "ai",
    status: "todo",
    ...(params.due ? { due: params.due } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await store.putStep(step);
  return { added: true as const, stepId: step.id };
}

registry.register({
  id: "tool.sm_growth.add_step",
  toolId: "tool.sm_growth",
  name: "add_step",
  category: "write",
  requiresConfirmation: false,
  description:
    "Put a step on the user's growth plan, in To do. Params: {area (an area id from list_state's areas), text (≤200, a step doable in a sprint or two), why? (≤200), due? (YYYY-MM-DD)}. Returns {added: true, stepId} or {added: false, reason: 'unknown_area' | 'duplicate' (the same step is already on the plan in that area) | 'full' (30 steps are open, the most a plan keeps: the user finishes or drops one first)}.",
  paramsSchema: AddStepParams,
  confirmDetail: addStepDetail,
  handler: (params) => addStep(browserStore, params),
  mcpHandler: (params, ctx) => addStep(serverStore(ctx.userId), params),
});

/* ── set_step ───────────────────────────────────────────────────────── */

const SetStepParams = z.object({
  stepId: z.string().min(1).max(64).describe("The step's id (see list_state)."),
  status: z.enum(SM_GROWTH_STEP_STATUSES).optional(),
  due: Day.nullable().optional().describe("When to finish it, YYYY-MM-DD; null clears it."),
  evidence: z
    .string()
    .trim()
    .min(1)
    .max(SM_EVIDENCE_TEXT_MAX)
    .optional()
    .describe("What the user tried and what changed, added as today's evidence."),
});

/** The step set_step would save, or why it refuses: shared by the handler and its card. */
async function planSetStep(store: Store, params: z.infer<typeof SetStepParams>) {
  const steps = readSteps(await store.steps());
  const step = steps.find((s) => s.id === params.stepId);
  if (!step) return { reason: "not_found" };
  if (isExampleId(step.id)) return { reason: "example" };
  // The browser's day here; over MCP the server's (UTC on a typical deploy).
  const today = todayLocalISO();
  let next: SmGrowthStep = { ...step };
  if (params.status && params.status !== step.status) {
    const reopens = isOpenStep({ status: params.status }) && !isOpenStep(step);
    if (reopens && openStepCount(steps) >= SM_OPEN_STEPS_MAX) return { reason: "full" };
    next = withStatus(next, params.status, today);
  }
  if (params.due !== undefined) {
    if (params.due === null) delete next.due;
    else next.due = params.due;
  }
  if (params.evidence !== undefined) {
    const evidence = next.evidence ?? [];
    if (evidence.length >= SM_EVIDENCE_MAX) return { reason: "evidence_full" };
    next.evidence = [
      ...evidence,
      { id: newEvidenceId(), day: today, text: params.evidence.trim() },
    ];
  }
  return { step, next };
}

/** "Step: “Open every event with its purpose” · Status: Done · Clears the due date · 1 more". */
async function setStepDetail(params: z.infer<typeof SetStepParams>) {
  const plan = await planSetStep(browserStore, params);
  if ("reason" in plan) return null;
  const { step, next } = plan;
  const fields: DetailField[] = [["Step", quotedWords(step.text)]];
  if (next.status !== step.status) fields.push(["Status", SM_STATUS_LABELS[next.status]]);
  if (params.due === null) fields.push(["Clears the due date", ""]);
  else if (params.due) fields.push(["Due", dateWords(params.due) ?? params.due]);
  if (params.evidence !== undefined) {
    fields.push(["Adds evidence", quotedWords(params.evidence.trim())]);
  }
  return detailLine(fields);
}

async function setStep(store: Store, params: z.infer<typeof SetStepParams>) {
  const plan = await planSetStep(store, params);
  if ("reason" in plan) return { updated: false as const, reason: plan.reason };
  await store.putStep({ ...plan.next, updatedAt: nowIso() });
  return { updated: true as const };
}

registry.register({
  id: "tool.sm_growth.set_step",
  toolId: "tool.sm_growth",
  name: "set_step",
  category: "write",
  requiresConfirmation: false,
  description:
    "Change a step on the user's growth plan: {stepId, status? ('todo'|'doing'|'done'|'dropped'; done dates it today), due? (YYYY-MM-DD; null clears it), evidence? (≤500: what the user tried and what changed, added with today's day)}. Returns {updated: true} or {updated: false, reason: 'not_found' | 'example' (example steps aren't changed) | 'evidence_full' (a step keeps 10 pieces of evidence) | 'full' (reopening it would pass the 30 open steps a plan keeps)}.",
  paramsSchema: SetStepParams,
  confirmDetail: setStepDetail,
  handler: (params) => setStep(browserStore, params),
  mcpHandler: (params, ctx) => setStep(serverStore(ctx.userId), params),
});
