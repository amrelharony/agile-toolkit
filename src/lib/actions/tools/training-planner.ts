/**
 * Training Planner — tool-local actions.
 *
 * Category: Workshops & Facilitation (tools plan, phase 3)
 *
 * Agent surface: tool.training_planner.*
 * Backing CRUD : workspace.training_plan.* (create, list, update, delete):
 *                one plan per session, under its own id ("tplan_…"), kind
 *                TRAINING_PLAN_KIND.
 *
 *   1. list_state   — every plan with its objectives, modules and their 4Cs
 *                     parts, totals, What to check, sessions logged and open
 *                     questions, newest change first. Example plans are
 *                     listed and marked, but left out of the total.
 *   2. add_module   — a module of given parts (its minutes their sum), or of
 *                     given minutes split the default way.
 *   3. set_part     — one part's minutes, activity or tool.
 *   4. log_delivery — a session that ran (today or before), with how many
 *                     came, the ROTI's counts and what to change.
 *   5. add_question — an open question to take to a community later.
 *
 * Every write reads the plan through lib/training/model, refuses an example
 * plan ("example"), keeps a module to 240 minutes ("too_long", the page's
 * rule), checks the plan's one row against ENTITY_ROW_MAX_BYTES ("too_big")
 * and stamps updatedAt, as the page does. Sending questions to a community
 * stays on the page; a question's sentTo lists only the routes whose topic
 * is still there. The page logs history, not these verbs. Nothing here
 * reaches other people: every verb is the visitor's own data.
 */

import { z } from "zod";
import { registry } from "../registry";
import { dateWords, detailLine, quotedList, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  COMMUNITY_KIND,
  FOUR_CS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  TRAINING_MODULE_MAX_MINUTES,
  TRAINING_PLAN_KIND,
  type FourC,
  type HandoffRouteId,
  type TrainingDelivery,
  type TrainingModule,
  type TrainingPart,
  type TrainingPlan,
  type TrainingQuestion,
} from "@/lib/stores/workspace-types";
import { findTopic, readCommunities } from "@/lib/community/read";
import {
  DEFAULT_MODULE_MINUTES,
  MODULE_MINUTES_MIN,
  PEOPLE_MAX,
  ROTI_COUNT_MAX,
  ROTI_POINTS,
  TRAINING_QUESTION_MAX,
  TRAINING_TITLE_MAX,
  blankModule,
  coveredObjectives,
  fitsRow,
  isDay,
  moduleMinutes,
  newTrainingItemId,
  normalizeTrainingPlan,
  partsText,
  planTotals,
  readPlans,
  rotiAverage,
  rotiResponses,
  rotiWords,
  trainingGaps,
  withPart,
} from "@/lib/training/model";
import { FOUR_C_LABEL, TRAINING_TOOL_IDS, isTrainingToolId } from "@/lib/training/parts";
import { getToolById } from "@/lib/constants/tools";
import { unitAfter } from "@/lib/utils/unit-after";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** The latest calendar day anywhere now (UTC+14): a day written in any time zone is never "future". */
const latestToday = () => new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (plan: TrainingPlan) => Promise<void>;
  /** The communities, as stored (read through lib/community/read). */
  communities: () => Promise<unknown[]>;
}

const browserStore: Store = {
  list: async () => ws().trainingPlans ?? [],
  get: async (id) => (ws().trainingPlans ?? []).find((p) => p.id === id) ?? null,
  put: async (plan) => ws().upsertTrainingPlan(plan),
  communities: async () => ws().practiceCommunities ?? [],
};

const serverStore = (userId: string): Store => ({
  list: () => serverListEntities<TrainingPlan>(userId, TRAINING_PLAN_KIND),
  get: (id) => serverGetEntity<TrainingPlan>(userId, TRAINING_PLAN_KIND, id),
  put: async (plan) => {
    await serverUpsertEntity<TrainingPlan>(userId, TRAINING_PLAN_KIND, plan);
  },
  communities: () => serverListEntities(userId, COMMUNITY_KIND),
});

/* ── list_state ─────────────────────────────────────────────────────── */

async function listState(store: Store) {
  const plans = readPlans(await store.list()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  const communities = readCommunities(await store.communities());
  /** A question's routes whose target is still there: a removed topic can be sent again. */
  const liveRoutes = (q: TrainingQuestion) =>
    (q.sentTo ?? [])
      .filter((l) => l.route !== "community-topic" || findTopic(communities, l.targetId) !== null)
      .map((l) => l.route as HandoffRouteId);
  return {
    total: plans.filter((p) => !isExampleId(p.id)).length,
    plans: plans.map((p) => {
      const covered = coveredObjectives(p);
      const totals = planTotals(p);
      return {
        id: p.id,
        example: isExampleId(p.id),
        title: p.title,
        audience: p.audience ?? null,
        minutes: p.minutes ?? null,
        date: p.date ?? null,
        startTime: p.startTime ?? null,
        communityId: p.communityId ?? null,
        skillId: p.skillId ?? null,
        objectives: p.objectives.map((o) => ({
          id: o.id,
          text: o.text,
          covered: covered.has(o.id),
        })),
        total: totals.total,
        breaks: totals.breaks,
        modules: p.modules.map((m) => ({
          id: m.id,
          title: m.title,
          minutes: moduleMinutes(m),
          breakAfter: m.breakAfter ?? 0,
          parts: m.parts.map((part) => ({
            c: part.c,
            minutes: part.minutes,
            activity: part.activity,
            tool: part.tool ?? null,
          })),
          serves: m.serves ?? [],
        })),
        gaps: trainingGaps(p).map((g) => g.text),
        deliveries: (p.deliveries ?? []).map((d) => ({
          id: d.id,
          date: d.date,
          people: d.people ?? null,
          roti: d.roti ? { responses: rotiResponses(d.roti), average: rotiAverage(d.roti) } : null,
          source: d.source,
          change: d.change ?? null,
        })),
        questions: (p.questions ?? []).map((q) => ({
          id: q.id,
          text: q.text,
          sentTo: liveRoutes(q),
        })),
        updatedAt: p.updatedAt,
      };
    }),
  };
}

// ──────── tool.training_planner.list_state ────────
registry.register({
  id: "tool.training_planner.list_state",
  toolId: "tool.training_planner",
  name: "list_state",
  category: "read",
  description:
    "Summarise the training plans, newest change first. Each module has four timed parts in this order, the 4Cs: 'connections', 'concepts', 'practice' (Concrete practice) and 'conclusions'; a module runs 240 minutes at most. Returns {total (example plans left out), plans:{id, example (true for an example from Load example), title, audience|null, minutes|null (the time you have), date|null, startTime|null, communityId|null, skillId|null, objectives:{id, text, covered (a module serves it)}[], total (modules plus breaks, minutes), breaks, modules:{id, title, minutes, breakAfter, parts:{c, minutes, activity, tool|null}[], serves (objective ids)}[], gaps (What to check, as sentences), deliveries:{id, date, people|null, roti:{responses, average|null (0-4, from 3 answers)}|null, source ('room'|'count'|'typed'), change|null}[], questions:{id, text, sentTo (the routes it was sent on whose topic is still there; one whose topic was removed can be sent again)}[], updatedAt}[]}. Create, edit or delete a plan with workspace.training_plan.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── Writes ─────────────────────────────────────────────────────────── */

/** The plan to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ plan: TrainingPlan } | { reason: "not_found" | "example" }> {
  const plan = normalizeTrainingPlan(await store.get(id));
  if (!plan) return { reason: "not_found" };
  if (isExampleId(plan.id)) return { reason: "example" };
  return { plan };
}

/** Whether `next`, stamped as save writes it, fits the plan's row. */
const fits = (next: TrainingPlan) => fitsRow({ ...next, updatedAt: nowIso() });

/** Write `next`, stamped, unless its row is too big. */
async function save(store: Store, next: TrainingPlan): Promise<boolean> {
  const stamped = { ...next, updatedAt: nowIso() };
  if (!fitsRow(stamped)) return false;
  await store.put(stamped);
  return true;
}

const ToolParam = z
  .enum(TRAINING_TOOL_IDS)
  .describe(
    "A tool that helps in this part, by id: 'card-decks', 'example-mapping', 'facilitator-timers', 'icebreaker', 'liberating-structures', 'picker', 'planning-poker', 'quick-vote', 'quiz', 'retro', 'scrum-guide' or 'team-mixer'."
  );

const PartParam = z.object({
  c: z.enum(FOUR_CS).describe("'connections', 'concepts', 'practice' or 'conclusions'."),
  minutes: z.number().int().min(0).max(TRAINING_MODULE_MAX_MINUTES).optional(),
  activity: z.string().trim().max(TOOL_TEXT_MAX.text).optional().describe("What happens."),
  tool: z.string().max(64).optional().describe("A tool's id (see tool in set_part)."),
});

const AddModuleParams = z.object({
  planId: z.string().min(1).describe("The plan's id (see list_state)."),
  title: z.string().trim().min(1).max(TRAINING_TITLE_MAX),
  minutes: z
    .number()
    .int()
    .min(MODULE_MINUTES_MIN)
    .max(TRAINING_MODULE_MAX_MINUTES)
    .optional()
    .describe("Its length when no part carries minutes, split 15/25/45/15 (default 30)."),
  serves: z
    .array(z.string().min(1).max(64))
    .max(TOOL_LIST_MAX.trainingObjectives)
    .optional()
    .describe("The plan's objective ids it serves."),
  parts: z
    .array(PartParam)
    .max(FOUR_CS.length)
    .optional()
    .describe("Its parts; when any carries minutes, the module's minutes are their sum."),
});

type AddModuleReason =
  | "not_found"
  | "example"
  | "full"
  | "unknown_objective"
  | "unknown_tool"
  | "too_long"
  | "too_big";

type AddModuleInput = z.infer<typeof AddModuleParams>;

const refuseModule = (reason: AddModuleReason) => ({ added: false as const, reason });

/**
 * The module add_module appends and the plan with it, or why not (all but
 * "too_big", which save checks on the stamped row). Shared with its confirm
 * line, so the card reads the rules the write does.
 */
function planAddModule(
  found: { plan: TrainingPlan } | { reason: "not_found" | "example" },
  params: AddModuleInput
): { plan: TrainingPlan; module: TrainingModule } | ReturnType<typeof refuseModule> {
  if (!("plan" in found)) return refuseModule(found.reason);
  const plan = found.plan;
  if (plan.modules.length >= TOOL_LIST_MAX.trainingModules) return refuseModule("full");
  const objectiveIds = new Set(plan.objectives.map((o) => o.id));
  const serves = Array.from(new Set(params.serves ?? []));
  if (serves.some((id) => !objectiveIds.has(id))) return refuseModule("unknown_objective");
  const given = new Map<FourC, z.infer<typeof PartParam>>();
  for (const p of params.parts ?? []) if (!given.has(p.c)) given.set(p.c, p);
  if (Array.from(given.values()).some((p) => p.tool !== undefined && !isTrainingToolId(p.tool))) {
    return refuseModule("unknown_tool");
  }
  const timed = Array.from(given.values()).some((p) => p.minutes !== undefined);
  const base = blankModule(
    newTrainingItemId(),
    params.title,
    timed ? 0 : (params.minutes ?? DEFAULT_MODULE_MINUTES),
    serves
  );
  const parts: TrainingPart[] = base.parts.map((part) => {
    const p = given.get(part.c);
    if (!p) return part;
    const activity =
      p.activity !== undefined ? cutText(p.activity, TOOL_TEXT_MAX.text) : part.activity;
    return {
      ...part,
      ...(timed ? { minutes: p.minutes ?? 0 } : {}),
      activity,
      ...(p.tool ? { tool: p.tool } : {}),
    };
  });
  if (moduleMinutes({ parts }) > TRAINING_MODULE_MAX_MINUTES) return refuseModule("too_long");
  const made: TrainingModule = { ...base, parts };
  return { plan: { ...plan, modules: [...plan.modules, made] }, module: made };
}

async function addModule(store: Store, params: AddModuleInput) {
  const planned = planAddModule(await writable(store, params.planId), params);
  if ("reason" in planned) return planned;
  if (!(await save(store, planned.plan))) return refuseModule("too_big");
  const made = planned.module;
  return { added: true as const, moduleId: made.id, minutes: moduleMinutes(made) };
}

/**
 * add_module's confirm card line, as the plan's module card shows it: the
 * title with its minutes ("“Why Scrum” (30 min)"), the objectives it serves
 * by their text, never their ids, and its parts with their minutes when the
 * call gives parts. It reads add_module's own plan of the module; null, for
 * the arguments read one by one, when add_module would refuse (a plan the
 * tab doesn't have, an example, an objective the plan doesn't have).
 */
async function addModuleDetail(params: AddModuleInput): Promise<string | null> {
  const found = await writable(browserStore, params.planId);
  const planned = planAddModule(found, params);
  if ("reason" in planned) return null;
  const made = planned.module;
  const objectives = planned.plan.objectives;
  const served = (made.serves ?? []).map((id) => objectives.find((o) => o.id === id)?.text ?? "");
  const fields: DetailField[] = [
    ["Module", `${quotedWords(made.title)} (${moduleMinutes(made)} min)`],
    ["Serves", quotedList(served)],
    ["Parts", params.parts?.length ? partsText(made) : ""],
  ];
  return detailLine(fields.filter(([, words]) => words));
}

// ──────── tool.training_planner.add_module ────────
registry.register({
  id: "tool.training_planner.add_module",
  toolId: "tool.training_planner",
  name: "add_module",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a module to a training plan, after its last one. With parts that carry minutes, the module's minutes are their sum (a part left out gets 0); otherwise it runs `minutes` (default 30) split 15/25/45/15 over connections, concepts, practice and conclusions. Returns {added: true, moduleId, minutes}, or {added: false, reason: 'not_found' | 'example' (example plans aren't changed) | 'full' (12 modules at most) | 'unknown_objective' | 'unknown_tool' | 'too_long' (a module runs 240 minutes at most: split it in two) | 'too_big' (the plan is too big to save)}.",
  paramsSchema: AddModuleParams,
  confirmDetail: addModuleDetail,
  handler: (params) => addModule(browserStore, params),
  mcpHandler: (params, ctx) => addModule(serverStore(ctx.userId), params),
});

const SetPartParams = z.object({
  planId: z.string().min(1).describe("The plan's id (see list_state)."),
  moduleId: z.string().min(1).describe("The module's id (see list_state)."),
  c: z.enum(FOUR_CS).describe("'connections', 'concepts', 'practice' or 'conclusions'."),
  minutes: z.number().int().min(0).max(TRAINING_MODULE_MAX_MINUTES).optional(),
  activity: z.string().trim().max(TOOL_TEXT_MAX.text).optional().describe("What happens."),
  tool: z
    .union([ToolParam, z.null()])
    .optional()
    .describe("A tool that helps, or null to take the tool off."),
});

type SetPartInput = z.infer<typeof SetPartParams>;
type SetPartReason = "not_found" | "example" | "unknown_tool" | "too_long" | "too_big";

/**
 * The plan with set_part's part changed, the module as it was and as it
 * will be, or why not. Shared with its confirm line, so the card reads the
 * rules the write does.
 */
function planSetPart(
  found: Awaited<ReturnType<typeof writable>>,
  params: SetPartInput
):
  | { next: TrainingPlan; target: TrainingModule; module: TrainingModule }
  | { reason: SetPartReason } {
  if (!("plan" in found)) return { reason: found.reason };
  const plan = found.plan;
  const target = plan.modules.find((m) => m.id === params.moduleId);
  if (!target) return { reason: "not_found" };
  if (params.tool && !isTrainingToolId(params.tool)) return { reason: "unknown_tool" };
  const changed = withPart(target, params.c, {
    ...(params.minutes !== undefined ? { minutes: params.minutes } : {}),
    ...(params.activity !== undefined ? { activity: params.activity } : {}),
    ...(params.tool !== undefined ? { tool: params.tool ?? undefined } : {}),
  });
  if (!changed.ok) return { reason: "too_long" };
  const next = {
    ...plan,
    modules: plan.modules.map((m) => (m.id === target.id ? changed.module : m)),
  };
  if (!fits(next)) return { reason: "too_big" };
  return { next, target, module: changed.module };
}

async function setPart(store: Store, params: SetPartInput) {
  const refuse = (reason: SetPartReason) => ({ updated: false as const, reason });
  const plan = planSetPart(await writable(store, params.planId), params);
  if ("reason" in plan) return refuse(plan.reason);
  if (!(await save(store, plan.next))) return refuse("too_big");
  return { updated: true as const, moduleMinutes: moduleMinutes(plan.module) };
}

/**
 * set_part's confirm card line, in the module card's words: the part by
 * its 4Cs name and the module by its title ("Concrete practice in “Why
 * Scrum”"), then what changes: its minutes, what happens ("Clears what
 * happens" for none) and the tool by its name ("Takes the tool off" for
 * null). It reads set_part's own plan; null, for the arguments read one by
 * one, when set_part would refuse.
 */
async function setPartDetail(params: SetPartInput): Promise<string | null> {
  const plan = planSetPart(await writable(browserStore, params.planId), params);
  if ("reason" in plan) return null;
  const part = plan.module.parts.find((p) => p.c === params.c);
  const fields: DetailField[] = [
    [`${FOUR_C_LABEL[params.c]} in ${quotedWords(plan.target.title)}`, ""],
  ];
  if (params.minutes !== undefined) fields.push(["Minutes", String(params.minutes)]);
  if (params.activity !== undefined) {
    fields.push(
      part?.activity ? ["What happens", quotedWords(part.activity)] : ["Clears what happens", ""]
    );
  }
  if (params.tool !== undefined) {
    const tool = params.tool ? getToolById(params.tool) : undefined;
    fields.push(params.tool ? ["Tool", tool?.name ?? params.tool] : ["Takes the tool off", ""]);
  }
  return detailLine(fields);
}

// ──────── tool.training_planner.set_part ────────
registry.register({
  id: "tool.training_planner.set_part",
  toolId: "tool.training_planner",
  name: "set_part",
  category: "write",
  requiresConfirmation: false,
  description:
    "Change one part of a training module: its minutes (0-240), what happens (activity) or the tool that helps (null takes it off). Returns {updated: true, moduleMinutes}, or {updated: false, reason: 'not_found' (no such plan or module) | 'example' | 'unknown_tool' | 'too_long' (the module would run past 240 minutes) | 'too_big'}.",
  paramsSchema: SetPartParams,
  confirmDetail: setPartDetail,
  handler: (params) => setPart(browserStore, params),
  mcpHandler: (params, ctx) => setPart(serverStore(ctx.userId), params),
});

const LogDeliveryParams = z.object({
  planId: z.string().min(1).describe("The plan's id (see list_state)."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    // A day that isn't on the calendar ("2026-02-30") is refused here, not answered 'future'.
    .refine(isDay, { message: "a day on the calendar" })
    .describe("The day it ran, YYYY-MM-DD (a day on the calendar): today or before."),
  people: z.number().int().min(1).max(PEOPLE_MAX).optional().describe("How many came."),
  roti: z
    .array(z.number().int().min(0).max(ROTI_COUNT_MAX))
    .length(ROTI_POINTS)
    .optional()
    .describe("The ROTI's five counts: how many answered 0 (a waste of time) up to 4."),
  change: z
    .string()
    .trim()
    .max(TOOL_TEXT_MAX.text)
    .optional()
    .describe("What to change next time."),
  moduleIds: z
    .array(z.string().min(1).max(64))
    .max(TOOL_LIST_MAX.trainingModules)
    .optional()
    .describe("The modules it ran, by id."),
});

type LogDeliveryInput = z.infer<typeof LogDeliveryParams>;
type LogDeliveryReason = "not_found" | "example" | "full" | "future" | "unknown_module" | "too_big";

/**
 * The plan with log_delivery's session logged, and the session, or why
 * not. Shared with its confirm line, so the card reads the rules the write
 * does.
 */
function planDelivery(
  found: Awaited<ReturnType<typeof writable>>,
  params: LogDeliveryInput
): { next: TrainingPlan; delivery: TrainingDelivery } | { reason: LogDeliveryReason } {
  if (!("plan" in found)) return { reason: found.reason };
  const plan = found.plan;
  if (params.date > latestToday()) return { reason: "future" };
  if ((plan.deliveries ?? []).length >= TOOL_LIST_MAX.trainingDeliveries) return { reason: "full" };
  const moduleIds = new Set(plan.modules.map((m) => m.id));
  const ran = Array.from(new Set(params.moduleIds ?? []));
  if (ran.some((id) => !moduleIds.has(id))) return { reason: "unknown_module" };
  const change = params.change?.trim();
  const roti = params.roti && params.roti.some((n) => n > 0) ? params.roti : undefined;
  const delivery: TrainingDelivery = {
    id: newTrainingItemId(),
    date: params.date,
    ...(params.people !== undefined ? { people: params.people } : {}),
    ...(roti ? { roti } : {}),
    source: "typed" as const,
    ...(change ? { change } : {}),
    ...(ran.length > 0 ? { moduleIds: ran } : {}),
    createdAt: nowIso(),
  };
  const next = { ...plan, deliveries: [...(plan.deliveries ?? []), delivery] };
  if (!fits(next)) return { reason: "too_big" };
  return { next, delivery };
}

async function logDelivery(store: Store, params: LogDeliveryInput) {
  const refuse = (reason: LogDeliveryReason) => ({ logged: false as const, reason });
  const plan = planDelivery(await writable(store, params.planId), params);
  if ("reason" in plan) return refuse(plan.reason);
  if (!(await save(store, plan.next))) return refuse("too_big");
  return { logged: true as const, deliveryId: plan.delivery.id };
}

/**
 * log_delivery's confirm card line, in the plan's Sessions words: the plan
 * by its title, the session by its day and how many came ("2 Dec 2026, 12
 * people"), and its ROTI as the Sessions list says it ("ROTI 3.2 of 4 from
 * 5 answers"). It reads log_delivery's own plan; null, for the arguments
 * read one by one, when log_delivery would refuse.
 */
async function logDeliveryDetail(params: LogDeliveryInput): Promise<string | null> {
  const found = await writable(browserStore, params.planId);
  const plan = planDelivery(found, params);
  if ("reason" in plan || !("plan" in found)) return null;
  const d = plan.delivery;
  const session = [
    dateWords(d.date) ?? d.date,
    d.people !== undefined ? `${d.people} ${unitAfter(d.people, "people")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const fields: DetailField[] = [
    ["Plan", quotedWords(found.plan.title)],
    ["Session", session],
  ];
  if (d.roti) fields.push([rotiWords(d.roti), ""]);
  if (d.change) fields.push(["Change next time", quotedWords(d.change)]);
  return detailLine(fields);
}

// ──────── tool.training_planner.log_delivery ────────
registry.register({
  id: "tool.training_planner.log_delivery",
  toolId: "tool.training_planner",
  name: "log_delivery",
  category: "write",
  requiresConfirmation: false,
  // The page's own words: Sessions, "Log a session".
  confirmLabel: "Log this session",
  description:
    "Log a session of a training plan that ran (source 'typed'): the day, how many came, the ROTI's five counts and what to change next time. Returns {logged: true, deliveryId}, or {logged: false, reason: 'not_found' | 'example' | 'full' (24 sessions at most) | 'future' (a session is logged on the day it ran, today or before) | 'unknown_module' | 'too_big'}.",
  paramsSchema: LogDeliveryParams,
  confirmDetail: logDeliveryDetail,
  handler: (params) => logDelivery(browserStore, params),
  mcpHandler: (params, ctx) => logDelivery(serverStore(ctx.userId), params),
});

const AddQuestionParams = z.object({
  planId: z.string().min(1).describe("The plan's id (see list_state)."),
  text: z.string().trim().min(1).max(TRAINING_QUESTION_MAX).describe("The open question."),
});

const questionKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

async function addQuestion(store: Store, params: z.infer<typeof AddQuestionParams>) {
  const refuse = (reason: "not_found" | "example" | "full" | "duplicate" | "too_big") => ({
    added: false as const,
    reason,
  });
  const found = await writable(store, params.planId);
  if (!("plan" in found)) return refuse(found.reason);
  const plan = found.plan;
  const questions = plan.questions ?? [];
  if (questions.length >= TOOL_LIST_MAX.trainingQuestions) return refuse("full");
  const text = params.text.replace(/\s+/g, " ").trim();
  if (questions.some((q) => questionKey(q.text) === questionKey(text))) return refuse("duplicate");
  const question = { id: newTrainingItemId(), text };
  if (!(await save(store, { ...plan, questions: [...questions, question] }))) {
    return refuse("too_big");
  }
  return { added: true as const, questionId: question.id };
}

// ──────── tool.training_planner.add_question ────────
registry.register({
  id: "tool.training_planner.add_question",
  toolId: "tool.training_planner",
  name: "add_question",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add an open question to a training plan, to take to a community of practice later (sending it stays on the page). Returns {added: true, questionId}, or {added: false, reason: 'not_found' | 'example' | 'full' (20 at most) | 'duplicate' (the plan has it) | 'too_big'}.",
  paramsSchema: AddQuestionParams,
  handler: (params) => addQuestion(browserStore, params),
  mcpHandler: (params, ctx) => addQuestion(serverStore(ctx.userId), params),
});
