/**
 * Hiring Kit — tool-local actions.
 *
 * Category: People Ops & Hiring (tools plan, phase 3)
 *
 * Agent surface: tool.hiring_kit.*
 * Backing CRUD : workspace.hiring_plan.* (the base's entity: the role, its
 *                competencies, questions and interview stages). Candidates,
 *                their scorecards, notes and decisions live in the kit's
 *                own tool store, which no action reads: this file imports
 *                nothing from lib/hiring/candidates and never names its key.
 *
 *   1. list_state         — every plan with its competencies, questions (and
 *                           their question checks), stages and gaps.
 *   2. suggest_questions  — read only: bank questions for a competency that
 *                           the plan doesn't have yet.
 *   3. add_questions      — add questions to a competency, typed or from the
 *                           bank; one that isn't about the work is never added.
 *   4. add_competency     — add a competency to a plan.
 *   5. set_status         — draft, open or closed (closedAt with it).
 *
 * Plans are read through lib/hiring/model's reader everywhere. Every write
 * checks the lock (lib/hiring/lock): once a plan has scores, its
 * competencies and questions stay as they are. Example plans are listed and
 * marked, and never written here. The page logs history, not these verbs.
 */

import { z } from "zod";
import { registry } from "../registry";
import { detailLine, quotedList, quotedWords } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverListEntities, serverUpsertEntity } from "../server-store";
import {
  HIRING_PLAN_KIND,
  HIRING_PLAN_STATUSES,
  HIRING_QUESTION_KINDS,
  type HiringPlan,
} from "@/lib/stores/workspace-types";
import { bankQuestion, bankSuggestions } from "@/lib/hiring/bank";
import { asksBeyondWork, questionFlags } from "@/lib/hiring/flags";
import { newCompetencyId, newQuestionId } from "@/lib/hiring/ids";
import { hiringPlanLockProblem, isLocked } from "@/lib/hiring/lock";
import {
  HIRING_MAX,
  HIRING_STATUS_LABEL,
  planGaps,
  questionsOf,
  readHiringPlans,
  withCompetency,
  withQuestions,
  withStatus,
  type NewQuestion,
} from "@/lib/hiring/model";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Where the verbs read and write plans: the browser's store, or the user's rows on the server. */
interface Store {
  plans: () => Promise<unknown[]>;
  put: (plan: HiringPlan) => Promise<void>;
}

const browserStore: Store = {
  plans: async () => ws().hiringPlans ?? [],
  put: async (plan) => ws().upsertHiringPlan(plan),
};

const serverStore = (userId: string): Store => ({
  plans: () => serverListEntities<HiringPlan>(userId, HIRING_PLAN_KIND),
  put: (plan) => serverUpsertEntity<HiringPlan>(userId, HIRING_PLAN_KIND, plan),
});

const PlanId = z.string().min(1).max(HIRING_MAX.id).describe("The plan's id (see list_state).");
const CompetencyId = z
  .string()
  .min(1)
  .max(HIRING_MAX.id)
  .describe("The competency's id inside the plan (see list_state).");

/** The plan by id, read clean, or a refusal code. */
async function planFor(
  store: Store,
  planId: string
): Promise<{ refused: "not_found" | "example" } | { plan: HiringPlan }> {
  const plan = readHiringPlans(await store.plans()).find((p) => p.id === planId);
  if (!plan) return { refused: "not_found" };
  if (isExampleId(plan.id)) return { refused: "example" };
  return { plan };
}

/** Write `next` over `current` unless the lock refuses it; stamps updatedAt. */
async function save(store: Store, current: HiringPlan, next: HiringPlan): Promise<boolean> {
  if (hiringPlanLockProblem(next, current).length > 0) return false;
  await store.put({ ...next, updatedAt: nowIso() });
  return true;
}

/* ── list_state ─────────────────────────────────────────────────────── */

async function listState(store: Store) {
  const plans = readHiringPlans(await store.plans());
  return {
    total: plans.filter((p) => !isExampleId(p.id)).length,
    plans: plans.map((p) => ({
      id: p.id,
      example: isExampleId(p.id),
      role: p.role,
      template: p.template,
      status: p.status,
      locked: isLocked(p),
      lockedAt: p.lockedAt ?? null,
      closedAt: p.closedAt ?? null,
      summary: p.summary ?? null,
      competencies: p.competencies.map((c) => ({
        id: c.id,
        name: c.name,
        why: c.why ?? null,
        weight: c.weight,
        low: c.low ?? null,
        high: c.high ?? null,
        questions: questionsOf(p, c.id).length,
      })),
      questions: p.questions.map((q) => ({
        id: q.id,
        competencyId: q.competencyId,
        text: q.text,
        kind: q.kind,
        lookFor: q.lookFor,
        followUps: q.followUps ?? [],
        flags: questionFlags(q.text),
      })),
      stages: p.stages.map((s) => ({
        id: s.id,
        name: s.name,
        minutes: s.minutes,
        interviewers: s.interviewers,
        questionIds: s.questionIds,
      })),
      gaps: planGaps(p),
      updatedAt: p.updatedAt,
    })),
  };
}

// ──────── tool.hiring_kit.list_state ────────
registry.register({
  id: "tool.hiring_kit.list_state",
  toolId: "tool.hiring_kit",
  name: "list_state",
  category: "read",
  description:
    "Read the Hiring Kit's plans: each role with its competencies, questions and interview stages. Returns {total (plans, examples left out), plans: {id, example, role, template, status: draft|open|closed, locked, lockedAt|null, closedAt|null, summary|null, competencies: {id, name, why|null, weight 1-3, low|null, high|null (what a weak and a strong answer look like), questions (how many)}[], questions: {id, competencyId, text, kind: past|situation|exercise, lookFor, followUps, flags: closed|leading|two-in-one|vague|not-about-work[]}[], stages: {id, name, minutes, interviewers, questionIds}[], gaps (what the plan still misses, as sentences), updatedAt}[]}. A locked plan has scores: its competencies and questions stay as they are. Candidates, their notes, scores and decisions are never listed: no action reads them.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── suggest_questions ──────────────────────────────────────────────── */

const SuggestParams = z.object({
  planId: PlanId,
  competencyId: CompetencyId,
  count: z.number().int().min(1).max(6).optional().describe("How many to suggest; default 6."),
});

/** Bank questions for a competency the plan doesn't have yet (by bank id or words). */
function suggestionsFor(plan: HiringPlan, competencyId: string, count: number) {
  const competency = plan.competencies.find((c) => c.id === competencyId);
  if (!competency) return null;
  return bankSuggestions(plan, competency)
    .slice(0, count)
    .map((q) => ({
      bankId: q.id,
      text: q.text,
      kind: q.kind,
      lookFor: [...q.lookFor],
      followUps: [...(q.followUps ?? [])],
    }));
}

async function suggestQuestions(store: Store, p: z.infer<typeof SuggestParams>) {
  const plan = readHiringPlans(await store.plans()).find((x) => x.id === p.planId);
  if (!plan) return { ok: false as const, reason: "not_found" as const };
  const questions = suggestionsFor(plan, p.competencyId, p.count ?? 6);
  if (!questions) return { ok: false as const, reason: "unknown_competency" as const };
  return { questions };
}

// ──────── tool.hiring_kit.suggest_questions ────────
registry.register({
  id: "tool.hiring_kit.suggest_questions",
  toolId: "tool.hiring_kit",
  name: "suggest_questions",
  category: "read",
  description:
    "Suggest questions from the Hiring Kit's own bank for one competency of a plan, leaving out the ones the plan already has (nothing is saved). The bank's questions for the competency come first, matched by its template or its name; otherwise the role's. Returns {questions: {bankId, text, kind, lookFor, followUps}[]}, or {ok: false, reason: 'not_found' | 'unknown_competency'}. Pass the bankIds to add_questions to add them.",
  paramsSchema: SuggestParams,
  handler: async (p) => suggestQuestions(browserStore, p),
  mcpHandler: async (p, ctx) => suggestQuestions(serverStore(ctx.userId), p),
});

/* ── add_questions ──────────────────────────────────────────────────── */

const Line = z.string().trim().min(1).max(HIRING_MAX.line);

const AddQuestionsParams = z.object({
  planId: PlanId,
  competencyId: CompetencyId,
  questions: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .min(1)
          .max(HIRING_MAX.question)
          .describe("One open question about real work, asking one thing."),
        kind: z
          .enum(HIRING_QUESTION_KINDS)
          .describe(
            "'past' (real past work), 'situation' (a realistic situation) or 'exercise' (a work sample)."
          ),
        lookFor: z
          .array(Line)
          .min(1)
          .max(HIRING_MAX.lookFors)
          .describe("What an interviewer could hear in a strong answer, 1 to 4 lines."),
        followUps: z.array(Line).max(HIRING_MAX.followUps).optional(),
      })
    )
    .max(6)
    .optional()
    .describe("Questions to add as written."),
  bankIds: z
    .array(z.string().min(1).max(HIRING_MAX.id))
    .max(6)
    .optional()
    .describe("Bank questions to add, by the bankId suggest_questions gave."),
});

type AddQuestionsResult =
  | { added: number; skipped: number; flags: { questionId: string; codes: string[] }[] }
  | {
      added: false;
      reason: "not_found" | "example" | "locked" | "full" | "unknown_competency" | "nothing_new";
    };

type AddQuestionsInput = z.infer<typeof AddQuestionsParams>;
type AddQuestionsRefusal = Extract<AddQuestionsResult, { added: false }>["reason"];

/**
 * The plan with add_questions' questions in, its competency, the ids that
 * went in and how many were left out, or why not. Shared with its confirm
 * line, so the card reads the rules the write does.
 */
function planAddQuestions(
  found: Awaited<ReturnType<typeof planFor>>,
  p: AddQuestionsInput
):
  | {
      plan: HiringPlan;
      next: HiringPlan;
      competency: HiringPlan["competencies"][number];
      added: string[];
      skipped: number;
    }
  | { reason: AddQuestionsRefusal } {
  if ("refused" in found) return { reason: found.refused };
  const { plan } = found;
  const competency = plan.competencies.find((c) => c.id === p.competencyId);
  if (!competency) return { reason: "unknown_competency" };
  if (isLocked(plan)) return { reason: "locked" };
  if (plan.questions.length >= HIRING_MAX.questions) return { reason: "full" };
  const typed: NewQuestion[] = (p.questions ?? []).map((q) => ({
    text: q.text,
    kind: q.kind,
    lookFor: q.lookFor,
    ...(q.followUps ? { followUps: q.followUps } : {}),
  }));
  const banked: NewQuestion[] = (p.bankIds ?? []).flatMap((id) => {
    const q = bankQuestion(id);
    return q
      ? [{ text: q.text, kind: q.kind, lookFor: q.lookFor, followUps: q.followUps, bankId: q.id }]
      : [];
  });
  const unknownBank = (p.bankIds ?? []).length - banked.length;
  // A question about something that isn't the work (in its words, what to
  // listen for or a follow-up) is never added.
  const items = [...typed, ...banked];
  const fair = items.filter((q) => !asksBeyondWork(q));
  const out = withQuestions(plan, p.competencyId, fair, newQuestionId);
  if (typeof out === "string") return { reason: "nothing_new" };
  if (hiringPlanLockProblem(out.plan, plan).length > 0) return { reason: "locked" };
  return {
    plan,
    next: out.plan,
    competency,
    added: out.added,
    skipped: out.skipped + (items.length - fair.length) + unknownBank,
  };
}

async function addQuestions(store: Store, p: AddQuestionsInput): Promise<AddQuestionsResult> {
  const planned = planAddQuestions(await planFor(store, p.planId), p);
  if ("reason" in planned) return { added: false, reason: planned.reason };
  if (!(await save(store, planned.plan, planned.next))) return { added: false, reason: "locked" };
  const addedIds = new Set(planned.added);
  return {
    added: planned.added.length,
    skipped: planned.skipped,
    flags: planned.next.questions
      .filter((q) => addedIds.has(q.id))
      .map((q) => ({ questionId: q.id, codes: questionFlags(q.text) }))
      .filter((f) => f.codes.length > 0),
  };
}

/**
 * add_questions' confirm card line: the plan by its role, the competency
 * by its name, and the first questions that go in, quoted, never a bank id
 * ("Questions: “Tell me about a time…”, … and 1 more"). It reads
 * add_questions' own plan, so a repeat or a question about something that
 * isn't the work is left out as the write leaves it out; null, for the
 * arguments read one by one, when add_questions would refuse.
 */
async function addQuestionsDetail(p: AddQuestionsInput): Promise<string | null> {
  const planned = planAddQuestions(await planFor(browserStore, p.planId), p);
  if ("reason" in planned) return null;
  const text = new Map(planned.next.questions.map((q) => [q.id, q.text]));
  return detailLine([
    ["Role", quotedWords(planned.plan.role)],
    ["Competency", quotedWords(planned.competency.name)],
    ["Questions", quotedList(planned.added.map((id) => text.get(id) ?? ""))],
  ]);
}

// ──────── tool.hiring_kit.add_questions ────────
registry.register({
  id: "tool.hiring_kit.add_questions",
  toolId: "tool.hiring_kit",
  name: "add_questions",
  category: "write",
  requiresConfirmation: false,
  description: `Add questions to one competency of a Hiring Kit plan: written ones (questions) and bank ones (bankIds from suggest_questions), ${HIRING_MAX.questions} questions a plan at most. A question the plan already has is skipped, and a question whose words, lookFor or followUps ask about something that isn't the work (age, family, health, beliefs, origin and the like) is never added. Returns {added (how many), skipped, flags: {questionId, codes}[] (the question checks raised on what was added: closed, leading, two-in-one, vague)}, or {added: false, reason: 'not_found' | 'example' (example plans change on the page) | 'locked' (the plan has scores: Save a copy on the page to change it) | 'full' | 'unknown_competency' | 'nothing_new'}.`,
  paramsSchema: AddQuestionsParams,
  confirmDetail: addQuestionsDetail,
  handler: (p) => addQuestions(browserStore, p),
  mcpHandler: (p, ctx) => addQuestions(serverStore(ctx.userId), p),
});

/* ── add_competency ─────────────────────────────────────────────────── */

const AddCompetencyParams = z.object({
  planId: PlanId,
  name: z.string().trim().min(1).max(HIRING_MAX.competencyName),
  why: z.string().trim().max(HIRING_MAX.why).optional().describe("Why it matters for the role."),
  weight: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .optional()
    .describe("1 (nice to have) to 3 (essential); default 2."),
  low: z.string().trim().max(HIRING_MAX.line).optional().describe("What a weak answer looks like."),
  high: z
    .string()
    .trim()
    .max(HIRING_MAX.line)
    .optional()
    .describe("What a strong answer looks like."),
});

async function addCompetency(store: Store, p: z.infer<typeof AddCompetencyParams>) {
  const found = await planFor(store, p.planId);
  if ("refused" in found) return { added: false as const, reason: found.refused };
  const { plan } = found;
  if (isLocked(plan)) return { added: false as const, reason: "locked" as const };
  if (plan.competencies.length >= HIRING_MAX.competencies) {
    return { added: false as const, reason: "full" as const };
  }
  const id = newCompetencyId();
  const next = withCompetency(
    plan,
    {
      name: p.name,
      weight: p.weight ?? 2,
      ...(p.why ? { why: p.why } : {}),
      ...(p.low ? { low: p.low } : {}),
      ...(p.high ? { high: p.high } : {}),
    },
    id
  );
  if (typeof next === "string") return { added: false as const, reason: "duplicate" as const };
  if (!(await save(store, plan, next))) return { added: false as const, reason: "locked" as const };
  return { added: true as const, competencyId: id };
}

// ──────── tool.hiring_kit.add_competency ────────
registry.register({
  id: "tool.hiring_kit.add_competency",
  toolId: "tool.hiring_kit",
  name: "add_competency",
  category: "write",
  requiresConfirmation: false,
  description: `Add a competency to a Hiring Kit plan, with its weight and what weak and strong answers look like (${HIRING_MAX.competencies} competencies a plan at most). Returns {added: true, competencyId}, or {added: false, reason: 'not_found' | 'example' | 'locked' (the plan has scores) | 'full' | 'duplicate' (a competency of that name is there)}.`,
  paramsSchema: AddCompetencyParams,
  handler: (p) => addCompetency(browserStore, p),
  mcpHandler: (p, ctx) => addCompetency(serverStore(ctx.userId), p),
});

/* ── set_status ─────────────────────────────────────────────────────── */

const SetStatusParams = z.object({
  planId: PlanId,
  status: z.enum(HIRING_PLAN_STATUSES).describe("'draft', 'open' or 'closed'."),
});

async function setStatus(store: Store, p: z.infer<typeof SetStatusParams>) {
  const found = await planFor(store, p.planId);
  if ("refused" in found) return { set: false as const, reason: found.refused };
  const { plan } = found;
  const next = withStatus(plan, p.status, nowIso());
  if (next !== plan) await save(store, plan, next);
  return { set: true as const, status: p.status };
}

/**
 * set_status' confirm card line: the plan by its role, then the status as
 * the plan's Status field labels it. Null, for the arguments read one by
 * one, when set_status would refuse (a plan it can't find, or an example).
 */
async function setStatusDetail(p: z.infer<typeof SetStatusParams>): Promise<string | null> {
  const found = await planFor(browserStore, p.planId);
  if ("refused" in found) return null;
  return detailLine([
    ["Role", quotedWords(found.plan.role)],
    ["Status", HIRING_STATUS_LABEL[p.status]],
  ]);
}

// ──────── tool.hiring_kit.set_status ────────
registry.register({
  id: "tool.hiring_kit.set_status",
  toolId: "tool.hiring_kit",
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: setStatusDetail,
  description:
    "Set a Hiring Kit plan's status: draft, open or closed. Closing stamps closedAt and reopening clears it; a locked plan can still change status. Removing a closed role's candidates stays on the page. Returns {set: true, status}, or {set: false, reason: 'not_found' | 'example'}.",
  paramsSchema: SetStatusParams,
  handler: (p) => setStatus(browserStore, p),
  mcpHandler: (p, ctx) => setStatus(serverStore(ctx.userId), p),
});
