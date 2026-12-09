/**
 * Coaching Studio — tool-local actions.
 *
 * Category: Coaching & 1:1 Frameworks (tools plan, phase 3)
 *
 * Agent surface: tool.coaching_studio.*
 * Backing store: the workspace's coaching sessions, coaching agreements,
 *                stance readings and practice plans. No workspace.* CRUD
 *                reaches them on purpose: they hold a coachee's words and
 *                other people's names. These verbs are the only way in.
 *
 *   1. list_state        — what kind each record is, its dates and counts,
 *                          made labels, the titles of sessions about your
 *                          own situation and your own stance split; never
 *                          what's written in them, a person's name or a
 *                          team round's totals.
 *   2. suggest_questions — a step's purpose, our questions and the Card
 *                          Decks coaching cards that fit it. It takes no
 *                          words.
 *   3. start_session     — a session about your own situation only.
 *   4. add_lines         — lines in one step of your own session.
 *   5. set_status        — mark your own session done, or open again.
 *   6. log_stances       — your own 20 points over the stances.
 *
 * No verb writes into, or reads text from, a session with someone you
 * coach (`not_self`). Example rows are listed and marked, left out of the
 * totals, and never changed (`example`). Sending lines on, agreements, the
 * talk and the practice stay on the page; the page logs history, not
 * these verbs. Every refusal is {flag: false, reason}.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  dateWords,
  detailLine,
  quotedList,
  quotedWords,
  shownList,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { builtInDeck } from "@/lib/card-decks/decks";
import { reviewDue } from "@/lib/coaching/agreement";
import { COACH_FORMATS, coachStep, commitmentStep, type CoachStepDef } from "@/lib/coaching/models";
import {
  agreementLabel,
  blankSession,
  dueActions,
  findSession,
  fitsRow,
  isDay,
  newCoachingItemId,
  newReadingId,
  newSessionId,
  oneLine,
  readAgreements,
  readSessions,
  sessionLabel,
  stepItems,
  withSessionStatus,
  withStepItems,
} from "@/lib/coaching/model";
import { readPracticePlans, readStanceReadings } from "@/lib/coaching/rows";
import { OWN_SCENE, sceneById } from "@/lib/coaching/scenes";
import {
  latestReading,
  misreadShare,
  sharesOf,
  stanceInfo,
  validateReading,
} from "@/lib/coaching/stances";
import { lineKey, roomLeft } from "@/lib/sectioned/model";
import { todayIso } from "@/lib/sprints/series";
import {
  COACH_MODELS,
  COACHING_AGREEMENT_KIND,
  COACHING_MAX,
  COACHING_SESSION_KIND,
  PRACTICE_PLAN_KIND,
  STANCE_IDS,
  STANCE_READING_KIND,
  type CoachingAgreement,
  type CoachingItem,
  type CoachingSession,
  type PracticePlan,
  type StanceId,
  type StanceReading,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  sessions: () => Promise<unknown[]>;
  session: (id: string) => Promise<unknown | null>;
  putSession: (s: CoachingSession) => Promise<void>;
  agreements: () => Promise<unknown[]>;
  readings: () => Promise<unknown[]>;
  putReading: (r: StanceReading) => Promise<void>;
  plans: () => Promise<unknown[]>;
}

const browserStore: Store = {
  sessions: async () => ws().coachingSessions ?? [],
  session: async (id) => (ws().coachingSessions ?? []).find((s) => s.id === id) ?? null,
  putSession: async (s) => ws().upsertCoachingSession(s),
  agreements: async () => ws().coachingAgreements ?? [],
  readings: async () => ws().stanceReadings ?? [],
  putReading: async (r) => ws().upsertStanceReading(r),
  plans: async () => ws().practicePlans ?? [],
};

const serverStore = (userId: string): Store => ({
  sessions: () => serverListEntities<CoachingSession>(userId, COACHING_SESSION_KIND),
  session: (id) => serverGetEntity<CoachingSession>(userId, COACHING_SESSION_KIND, id),
  putSession: async (s) => {
    await serverUpsertEntity<CoachingSession>(userId, COACHING_SESSION_KIND, s);
  },
  agreements: () => serverListEntities<CoachingAgreement>(userId, COACHING_AGREEMENT_KIND),
  readings: () => serverListEntities<StanceReading>(userId, STANCE_READING_KIND),
  putReading: async (r) => {
    await serverUpsertEntity<StanceReading>(userId, STANCE_READING_KIND, r);
  },
  plans: () => serverListEntities<PracticePlan>(userId, PRACTICE_PLAN_KIND),
});

/* ── list_state ───────────────────────────────────────────────────── */

/** Each stance's whole percent of a reading's points. */
function percents(points: StanceReading["points"]): Record<StanceId, number> {
  const shares = sharesOf(points);
  const out = {} as Record<StanceId, number>;
  for (const id of STANCE_IDS) out[id] = Math.round(shares[id] * 100);
  return out;
}

function sessionSummary(s: CoachingSession, today: string) {
  const format = COACH_FORMATS[s.model];
  const own = s.self;
  return {
    id: s.id,
    example: isExampleId(s.id),
    label: sessionLabel(s),
    model: s.model,
    self: own,
    // Only a session about your own situation shows its title: the others may name the person.
    ...(own ? { title: s.title } : {}),
    date: s.date,
    status: s.status,
    steps: format.sections.map((def) => ({
      id: def.id,
      label: def.label,
      count: stepItems(s, def.id).length,
      max: def.max,
    })),
    // A person's own numbers stay on the page, as their words do.
    scale:
      own && s.model === "oskar"
        ? { now: s.scale?.now ?? null, wanted: s.scale?.wanted ?? null }
        : null,
    due: dueActions(s, today).length,
    updatedAt: s.updatedAt,
  };
}

function agreementSummary(a: CoachingAgreement, today: string) {
  return {
    id: a.id,
    example: isExampleId(a.id),
    label: agreementLabel(a),
    status: a.status,
    parties: a.parties.map((p) => ({ role: p.role, agreed: Boolean(p.agreedAt) })),
    reviewOn: a.reviewOn ?? null,
    reviewDue: reviewDue(a, today),
  };
}

function planSummary(p: PracticePlan) {
  return {
    id: p.id,
    example: isExampleId(p.id),
    // Only a scene's id: a stored scene may hold anything, setup text included.
    scene: sceneById(p.scene) ? p.scene : OWN_SCENE,
    stance: p.stance,
    push: p.push,
    takeaways: p.takeaways.length,
    practices: p.practices,
    lastPractisedAt: p.lastPractisedAt ?? null,
  };
}

async function listState(store: Store) {
  const today = todayIso();
  const [rawSessions, rawAgreements, rawReadings, rawPlans] = await Promise.all([
    store.sessions(),
    store.agreements(),
    store.readings(),
    store.plans(),
  ]);
  const sessions = readSessions(rawSessions);
  const agreements = readAgreements(rawAgreements);
  const readings = readStanceReadings(rawReadings).filter((r) => !isExampleId(r.id));
  const plans = readPracticePlans(rawPlans);
  const real = <T extends { id: string }>(rows: readonly T[]) =>
    rows.filter((r) => !isExampleId(r.id));
  const latest = latestReading(readings, "self");
  return {
    sessions: sessions.map((s) => sessionSummary(s, today)),
    agreements: agreements.map((a) => agreementSummary(a, today)),
    stances: {
      latestSelf: latest ? { date: latest.date, shares: percents(latest.points) } : null,
      misreadShare: latest ? misreadShare(latest) : null,
      selfReadings: readings.filter((r) => r.source === "self").length,
      teamRounds: readings.filter((r) => r.source === "team").length,
    },
    practices: plans.map(planSummary),
    totals: {
      sessions: real(sessions).length,
      openSessions: real(sessions).filter((s) => s.status === "open").length,
      agreements: real(agreements).length,
      selfReadings: readings.filter((r) => r.source === "self").length,
      teamRounds: readings.filter((r) => r.source === "team").length,
      practices: real(plans).length,
    },
  };
}

// ──────── tool.coaching_studio.list_state ────────
registry.register({
  id: "tool.coaching_studio.list_state",
  toolId: "tool.coaching_studio",
  name: "list_state",
  category: "read",
  description:
    "Summarise Coaching Studio: sessions (GROW 'grow', OSKAR 'oskar' or Clean Language 'clean'), coaching agreements, stance readings and practice plans. Returns {sessions: {id, example, label (made, e.g. 'GROW session · 3 Dec 2026'), model, self (about your own situation), title (sessions about your own situation only), date, status ('open'|'done'), steps: {id, label, count, max}[], scale: {now, wanted}|null (your own OSKAR sessions), due (actions past their date), updatedAt}[], agreements: {id, example, label, status ('draft'|'agreed'|'ended'), parties: {role, agreed}[], reviewOn|null, reviewDue}[], stances: {latestSelf: {date, shares (each stance's whole percent)}|null, misreadShare (whole percent)|null, selfReadings, teamRounds}, practices: {id, example, scene (a built-in scene's id, or 'own'), stance, push, takeaways (a count), practices, lastPractisedAt|null}[], totals: {sessions, openSessions, agreements, selfReadings, teamRounds, practices} (examples left out)}. It never returns what's written in any record, a person's name, the title of a session with someone else, an agreement's or a plan's words, or any team round's totals.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── suggest_questions ────────────────────────────────────────────── */

const SuggestParams = z.object({
  model: z
    .enum(COACH_MODELS)
    .describe("'grow' (GROW), 'oskar' (OSKAR) or 'clean' (Clean Language)."),
  step: z
    .string()
    .min(1)
    .max(32)
    .describe(
      "The step's id: GROW goal, reality, options, will; OSKAR outcome, scaling, know-how, affirm, action, review; Clean Language outcome, explore, next."
    ),
});

function suggestQuestions(params: z.infer<typeof SuggestParams>) {
  const def = coachStep(params.model, params.step);
  if (!def) return { found: false as const, reason: "unknown_step" as const };
  const deck = builtInDeck("coaching");
  const cards = (def.cards ?? []).flatMap((id) => {
    const card = deck?.cards.find((c) => c.id === id);
    return card ? [{ id: card.id, text: card.text }] : [];
  });
  return {
    model: params.model,
    step: def.id,
    label: def.label,
    purpose: def.purpose,
    questions: [...def.questions],
    cards,
  };
}

// ──────── tool.coaching_studio.suggest_questions ────────
registry.register({
  id: "tool.coaching_studio.suggest_questions",
  toolId: "tool.coaching_studio",
  name: "suggest_questions",
  category: "read",
  description:
    "Suggest questions for one step of a coaching talk: GROW, OSKAR or Clean Language. Returns {model, step, label, purpose, questions, cards: {id, text}[] (Card Decks' coaching cards that fit)}, or {found: false, reason: 'unknown_step'}. Clean Language's questions hold {X}: fill {X} with the person's own words, adding nothing of yours. It takes no words and reads no session.",
  paramsSchema: SuggestParams,
  handler: async (params) => suggestQuestions(params),
  mcpHandler: async (params) => suggestQuestions(params),
});

/* ── start_session ────────────────────────────────────────────────── */

const StartParams = z.object({
  model: z
    .enum(COACH_MODELS)
    .describe(
      "'grow' (a clear goal to work towards), 'oskar' (stuck: build on what works) or 'clean' (their own images, nothing added)."
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(COACHING_MAX.title)
    .describe("A topic, not a name: what the session is about."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("The session's day, YYYY-MM-DD; today when left out."),
});

async function startSession(store: Store, params: z.infer<typeof StartParams>) {
  if (params.date && !isDay(params.date))
    return { created: false as const, reason: "bad_date" as const };
  const now = nowIso();
  const s = blankSession({
    id: newSessionId(),
    model: params.model,
    title: params.title,
    self: true,
    date: params.date ?? todayIso(),
    now,
  });
  await store.putSession(s);
  return { created: true as const, sessionId: s.id };
}

// ──────── tool.coaching_studio.start_session ────────
registry.register({
  id: "tool.coaching_studio.start_session",
  toolId: "tool.coaching_studio",
  name: "start_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a coaching session about your own situation, open, with no lines yet. A session with someone you coach is started on the page only. Returns {created: true, sessionId}, or {created: false, reason: 'bad_date'}. Add lines with add_lines.",
  paramsSchema: StartParams,
  handler: (params) => startSession(browserStore, params),
  mcpHandler: (params, ctx) => startSession(serverStore(ctx.userId), params),
});

/* ── add_lines ────────────────────────────────────────────────────── */

const AddLinesParams = z.object({
  sessionId: z.string().min(1).max(64).describe("The session's id (see list_state)."),
  step: z
    .string()
    .min(1)
    .max(32)
    .describe("The step's id in the session's model (see list_state)."),
  lines: z
    .array(z.string().trim().min(1).max(COACHING_MAX.item))
    .min(1)
    .max(10)
    .describe("The lines, one thought each."),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "For the action step only (GROW will, OSKAR action, Clean Language next): when they're due, YYYY-MM-DD."
    ),
});

type AddReason =
  | "not_found"
  | "example"
  | "not_self"
  | "unknown_step"
  | "full"
  | "duplicate"
  | "done"
  | "too_large"
  | "bad_date";

const refuse = (reason: AddReason) => ({ added: false as const, count: 0, reason });

/** The session to write, or why not: only your own, open, real session. */
async function ownSession(
  store: Store,
  id: string
): Promise<{ session: CoachingSession } | { reason: "not_found" | "example" | "not_self" }> {
  const session = findSession([await store.session(id)].filter(Boolean), id);
  if (!session) return { reason: "not_found" };
  if (isExampleId(session.id)) return { reason: "example" };
  if (!session.self) return { reason: "not_self" };
  return { session };
}

/**
 * The session with add_lines' lines in its step, the step, the session as
 * it is and the lines that go in (a line the step holds is skipped, and
 * the rest cut to its room), or why not. Shared with its confirm line, so
 * the card reads the rules the write does.
 */
function planAddLines(
  found: Awaited<ReturnType<typeof ownSession>>,
  params: z.infer<typeof AddLinesParams>
):
  | { session: CoachingSession; def: CoachStepDef; added: CoachingItem[]; next: CoachingSession }
  | { reason: AddReason } {
  if (!("session" in found)) return { reason: found.reason };
  const s = found.session;
  if (s.status === "done") return { reason: "done" };
  const def = coachStep(s.model, params.step);
  if (!def) return { reason: "unknown_step" };
  const due = def.commitment ? params.due : undefined;
  if (due && !isDay(due)) return { reason: "bad_date" };
  const current = stepItems(s, def.id);
  if (roomLeft(def, current) === 0) return { reason: "full" };
  const seen = new Set(current.map((i) => lineKey(i.text)));
  let room = roomLeft(def, current);
  const added: CoachingItem[] = [];
  let duplicates = 0;
  for (const raw of params.lines) {
    const text = cutText(oneLine(raw), COACHING_MAX.item);
    const key = lineKey(text);
    if (!text) continue;
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    if (room <= 0) break;
    seen.add(key);
    added.push({ id: newCoachingItemId(), text, ...(due ? { due } : {}) });
    room--;
  }
  if (added.length === 0) return { reason: duplicates > 0 ? "duplicate" : "full" };
  const next = withStepItems(s, def.id, [...current, ...added], nowIso());
  if (!fitsRow(next)) return { reason: "too_large" };
  return { session: s, def, added, next };
}

async function addLines(store: Store, params: z.infer<typeof AddLinesParams>) {
  const plan = planAddLines(await ownSession(store, params.sessionId), params);
  if ("reason" in plan) return refuse(plan.reason);
  await store.putSession(plan.next);
  const count = plan.added.length;
  return { added: true as const, count, skipped: params.lines.length - count };
}

/**
 * add_lines' confirm card line: the session by its title, the step by the
 * label its card shows ("Reality", not "reality"), and the first lines that
 * go in, with the action step's due day as the step shows it ("by 12 Dec
 * 2026"). It reads add_lines' own plan; null, for the arguments read one by
 * one, when add_lines would refuse.
 */
async function addLinesDetail(params: z.infer<typeof AddLinesParams>): Promise<string | null> {
  const plan = planAddLines(await ownSession(browserStore, params.sessionId), params);
  if ("reason" in plan) return null;
  const due = plan.added[0]?.due;
  const day = due ? dateWords(due) : null;
  const lines = quotedList(plan.added.map((i) => i.text));
  return detailLine([
    ["Session", quotedWords(plan.session.title)],
    ["Step", plan.def.label],
    ["Lines", day ? `${lines}, by ${day}` : lines],
  ]);
}

// ──────── tool.coaching_studio.add_lines ────────
registry.register({
  id: "tool.coaching_studio.add_lines",
  toolId: "tool.coaching_studio",
  name: "add_lines",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: addLinesDetail,
  description: `Add lines to one step of your own coaching session (one about your own situation, still open), up to the room the step has left; a line it already holds is skipped. Your own sessions only: a session with someone you coach is never written by Amr. 'due' (YYYY-MM-DD) goes only on the action step (${COACH_MODELS.map((m) => `${COACH_FORMATS[m].name} ${commitmentStep(m).id}`).join(", ")}). Returns {added: true, count, skipped}, or {added: false, count: 0, reason}: 'not_found', 'example' (example sessions aren't changed), 'not_self' (a session with someone you coach), 'unknown_step', 'full', 'duplicate', 'done' (open it again first), 'too_large' or 'bad_date'.`,
  paramsSchema: AddLinesParams,
  handler: (params) => addLines(browserStore, params),
  mcpHandler: (params, ctx) => addLines(serverStore(ctx.userId), params),
});

/* ── set_status ───────────────────────────────────────────────────── */

const SetStatusParams = z.object({
  sessionId: z.string().min(1).max(64).describe("The session's id (see list_state)."),
  status: z.enum(["open", "done"]).describe("'done' once the talk is over, or 'open' to carry on."),
});

async function setStatus(store: Store, params: z.infer<typeof SetStatusParams>) {
  const found = await ownSession(store, params.sessionId);
  if (!("session" in found)) return { set: false as const, reason: found.reason };
  const s = found.session;
  if (s.status === params.status) return { set: true as const, status: s.status };
  await store.putSession(withSessionStatus(s, params.status, nowIso()));
  return { set: true as const, status: params.status };
}

/**
 * set_status' confirm card line: the session by its title. Null, for the
 * arguments read one by one, when set_status would refuse (a session it
 * can't find, an example, or one with someone you coach).
 */
async function setStatusDetail(params: z.infer<typeof SetStatusParams>): Promise<string | null> {
  const found = await ownSession(browserStore, params.sessionId);
  return "session" in found ? detailLine([["Session", quotedWords(found.session.title)]]) : null;
}

// ──────── tool.coaching_studio.set_status ────────
registry.register({
  id: "tool.coaching_studio.set_status",
  toolId: "tool.coaching_studio",
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  // One verb either way, in the session's own buttons' words (Mark done, Open again).
  confirmLabel: ({ status }) =>
    status === "done" ? "Mark this session done" : "Open this session again",
  confirmDetail: setStatusDetail,
  description:
    "Mark your own coaching session done, or open it again. Your own sessions only: a session with someone you coach is changed on the page. Returns {set: true, status}, or {set: false, reason: 'not_found' | 'example' | 'not_self'}.",
  paramsSchema: SetStatusParams,
  handler: (params) => setStatus(browserStore, params),
  mcpHandler: (params, ctx) => setStatus(serverStore(ctx.userId), params),
});

/* ── log_stances ──────────────────────────────────────────────────── */

const LogStancesParams = z.object({
  points: z
    .record(z.string(), z.number().int().min(0).max(COACHING_MAX.readingPoints))
    .describe(
      `Whole points by stance, adding up to exactly ${COACHING_MAX.readingPoints}: ${STANCE_IDS.join(", ")}. Leave out a stance with none.`
    ),
  note: z.string().trim().max(COACHING_MAX.note).optional().describe("A short note on the month."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "The reading's day, YYYY-MM-DD: today or before (it records time already spent); today when left out."
    ),
});

/**
 * The latest day a reading may carry. In the browser, today; on the server,
 * whose day isn't the user's, today where the day starts first (UTC+14), as
 * the workspace CRUDs' past days, so a user ahead of UTC can still log on
 * their own today.
 */
const latestReadingDay = (onServer: boolean): string =>
  onServer ? new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10) : todayIso();

const isStance = (id: string): id is StanceId => (STANCE_IDS as readonly string[]).includes(id);

type LogStancesInput = z.infer<typeof LogStancesParams>;

/**
 * The reading log_stances saves, or why not. Shared with its confirm line,
 * so the card reads the rules the write does.
 */
function planReading(
  params: LogStancesInput,
  onServer: boolean
):
  | { reading: StanceReading }
  | { refused: "unknown_stance" | "bad_date" }
  | { refused: "bad_total"; left: number } {
  const keys = Object.keys(params.points);
  if (keys.some((k) => !isStance(k))) return { refused: "unknown_stance" };
  const points: Partial<Record<StanceId, number>> = {};
  for (const k of keys) if (isStance(k)) points[k] = params.points[k];
  const checked = validateReading(points);
  if (!checked.ok) return { refused: "bad_total", left: checked.left };
  // A reading records time already spent. A day still to come would stay the
  // latest reading, and quiet the stances next step, until that day came.
  if (params.date && (!isDay(params.date) || params.date > latestReadingDay(onServer)))
    return { refused: "bad_date" };
  const note = params.note ? cutText(params.note.trim(), COACHING_MAX.note) : "";
  return {
    reading: {
      id: newReadingId(),
      date: params.date ?? todayIso(),
      source: "self",
      points: checked.points,
      ...(note ? { note } : {}),
      createdAt: nowIso(),
    },
  };
}

async function logStances(store: Store, params: LogStancesInput, onServer: boolean) {
  const plan = planReading(params, onServer);
  if ("refused" in plan) {
    return plan.refused === "bad_total"
      ? { logged: false as const, reason: plan.refused, left: plan.left }
      : { logged: false as const, reason: plan.refused };
  }
  const { reading } = plan;
  await store.putReading(reading);
  return { logged: true as const, readingId: reading.id, misreadShare: misreadShare(reading) };
}

/**
 * log_stances' confirm card line: the stances by their names on the page,
 * most points first, with their points ("Coach (8 points), Facilitator (6
 * points) and 2 more"), then the day when one is given and the note. It
 * reads log_stances' own plan; null, for the arguments read one by one,
 * when log_stances would refuse.
 */
async function logStancesDetail(params: LogStancesInput): Promise<string | null> {
  const plan = planReading(params, false);
  if ("refused" in plan) return null;
  const { reading } = plan;
  const spread = STANCE_IDS.flatMap((id) => {
    const n = reading.points[id] ?? 0;
    return n > 0 ? [{ id, n }] : [];
  })
    .sort((a, b) => b.n - a.n)
    .map(({ id, n }) => `${stanceInfo(id).name} (${countWords(n, "point")})`);
  const fields: DetailField[] = [["Stances", shownList(spread)]];
  if (params.date) fields.push(["Day", dateWords(reading.date) ?? reading.date]);
  if (reading.note) fields.push(["Note", quotedWords(reading.note)]);
  return detailLine(fields);
}

// ──────── tool.coaching_studio.log_stances ────────
registry.register({
  id: "tool.coaching_studio.log_stances",
  toolId: "tool.coaching_studio",
  name: "log_stances",
  category: "write",
  requiresConfirmation: false,
  description: `Log where your own time went as a Scrum Master: ${COACHING_MAX.readingPoints} whole points spread over the stances (the eight, then the four easy to slip into: note-taker, process-police, team-boss, go-between). Returns {logged: true, readingId, misreadShare (the four's whole percent)}, or {logged: false, reason: 'bad_total' (the points don't add up to ${COACHING_MAX.readingPoints}; left says how many are still to spread) | 'unknown_stance' | 'bad_date' (not a day, or one still to come)}.`,
  paramsSchema: LogStancesParams,
  confirmDetail: logStancesDetail,
  handler: (params) => logStances(browserStore, params, false),
  mcpHandler: (params, ctx) => logStances(serverStore(ctx.userId), params, true),
});
