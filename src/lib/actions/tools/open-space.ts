/**
 * Open Space — tool-local actions.
 *
 * Category: Workshops & Facilitation (tools plan, phase 3)
 *
 * Agent surface: tool.open_space.*
 * Backing CRUD : workspace.open_space_event.* (create, list, update,
 *                delete): one OpenSpaceEvent per event, under its own id
 *                ("ospace_…"), kind OPEN_SPACE_KIND.
 *
 *   1. list_state     — every event, newest first, with its agenda: each
 *                       session's space, slot, Going, notes and actions,
 *                       where each action was sent (only targets still
 *                       there), the sessions not placed and what to look
 *                       at. Examples are listed and marked, never counted.
 *   2. start_event    — a new, open event with spaces and time slots.
 *   3. add_sessions   — sessions in the marketplace (not placed yet).
 *   4. place_session  — a session into a space and a slot, or back out.
 *   5. suggest_layout — a layout for the sessions not placed yet. Reads.
 *   6. add_notes      — a session's notes and actions.
 *   7. set_status     — close the event, or open it again.
 *
 * Every read goes through lib/open-space/model's reader, and every write
 * stamps updatedAt as the page does and checks the row's size first.
 * Writes to example events are refused ("example"). Sending actions on
 * stays on the page. Nothing here reaches other people: every verb is the
 * visitor's own data. The live board's room verbs are the Audience Wall's
 * (tool.audience_wall.*), which reach it while it is open.
 */

import { z } from "zod";
import { registry } from "../registry";
import { detailLine, quotedList, quotedWords, shownList, type DetailField } from "../confirm-words";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  OPEN_SPACE_KIND,
  OPEN_SPACE_STATUSES,
  type HandoffLink,
  type HandoffRouteId,
  type OpenSpaceEvent,
  type OpenSpaceSession,
  type OpenSpaceSlot,
  type OpenSpaceSpace,
  type RetroBoard,
  type Story,
} from "@/lib/stores/workspace-types";
import { backlogStoryRoute } from "@/lib/handoffs/targets/backlog-story";
import { retroActionRoute } from "@/lib/handoffs/targets/retro-action";
import { moveCard, type BoardCell } from "@/lib/boards/model";
import {
  DEFAULT_SLOTS,
  DEFAULT_SPACE_NAMES,
  OPEN_SPACE_MAX,
  agendaProblems,
  blankOpenSpace,
  cutLine,
  fitsRow,
  goingOf,
  isDay,
  isPlaced,
  layoutOf,
  lineKey,
  newActionId,
  newOpenSpaceEventId,
  newSession,
  newSessionId,
  oneLine,
  placeName,
  readOpenSpaceEvent,
  readOpenSpaceEvents,
  realEvents,
  slotOf,
  slotsFrom,
  spaceOf,
  spacesFrom,
  suggestLayout,
  unplacedSessions,
  withStatus,
} from "@/lib/open-space/model";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

const TOOL = "tool.open_space";
const KIND_STORY = "workspace:story";
const KIND_RETRO = "workspace:retroBoard";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  list: () => Promise<unknown[]>;
  get: (id: string) => Promise<unknown | null>;
  put: (e: OpenSpaceEvent) => Promise<void>;
  /** Whether a sent action's target is still there (a deleted one can be sent again). */
  alive: (link: HandoffLink) => Promise<boolean>;
}

const browserStore: Store = {
  list: async () => ws().openSpaceEvents ?? [],
  get: async (id) => (ws().openSpaceEvents ?? []).find((e) => e.id === id) ?? null,
  put: async (e) => ws().upsertOpenSpaceEvent(e),
  alive: async (l) =>
    l.route === "retro-action"
      ? retroActionRoute.exists(l.targetId)
      : l.route === "backlog-story"
        ? backlogStoryRoute.exists(l.targetId)
        : false,
};

function serverStore(userId: string): Store {
  let stories: Promise<Set<string>> | undefined;
  let cards: Promise<Set<string>> | undefined;
  const storyIds = () =>
    (stories ??= serverListEntities<Story>(userId, KIND_STORY).then(
      (rows) => new Set(rows.map((s) => s.id))
    ));
  const cardIds = () =>
    (cards ??= serverListEntities<RetroBoard>(userId, KIND_RETRO).then(
      (boards) =>
        new Set(boards.flatMap((b) => (Array.isArray(b.cards) ? b.cards : [])).map((c) => c.id))
    ));
  return {
    list: () => serverListEntities<OpenSpaceEvent>(userId, OPEN_SPACE_KIND),
    get: (id) => serverGetEntity<OpenSpaceEvent>(userId, OPEN_SPACE_KIND, id),
    put: async (e) => {
      await serverUpsertEntity<OpenSpaceEvent>(userId, OPEN_SPACE_KIND, e);
    },
    alive: async (l) =>
      l.route === "retro-action"
        ? (await cardIds()).has(l.targetId)
        : l.route === "backlog-story"
          ? (await storyIds()).has(l.targetId)
          : false,
  };
}

/** The event to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ event: OpenSpaceEvent } | { reason: "not_found" | "example" }> {
  const e = readOpenSpaceEvent(await store.get(id));
  if (!e) return { reason: "not_found" };
  if (isExampleId(e.id)) return { reason: "example" };
  return { event: e };
}

/** Save a write, stamped, unless the row would pass its size. */
async function save(store: Store, e: OpenSpaceEvent): Promise<boolean> {
  const next = { ...e, updatedAt: nowIso() };
  if (!fitsRow(next)) return false;
  await store.put(next);
  return true;
}

/* ── tool.open_space.list_state ──────────────────────────────────── */

async function sentRoutes(store: Store, links: readonly HandoffLink[] | undefined) {
  const out: HandoffRouteId[] = [];
  for (const l of links ?? []) if (await store.alive(l)) out.push(l.route);
  return out;
}

async function describeSession(store: Store, e: OpenSpaceEvent, s: OpenSpaceSession) {
  const slot = slotOf(e, s);
  const space = spaceOf(e, s);
  return {
    id: s.id,
    title: s.text,
    detail: s.note ?? null,
    convener: s.owner ?? null,
    going: goingOf(s),
    slot: slot?.label ?? null,
    slotId: slot?.id ?? null,
    space: space?.name ?? null,
    spaceId: space?.id ?? null,
    notes: s.notes ?? [],
    actions: await Promise.all(
      (s.actions ?? []).map(async (a) => ({
        id: a.id,
        text: a.text,
        owner: a.owner ?? null,
        sentTo: await sentRoutes(store, a.sentTo),
      }))
    ),
  };
}

async function listState(store: Store) {
  const events = readOpenSpaceEvents(await store.list());
  return {
    total: realEvents(events).length,
    events: await Promise.all(
      events.map(async (e) => ({
        id: e.id,
        example: isExampleId(e.id),
        title: e.title,
        theme: e.theme,
        date: e.date ?? null,
        status: e.status,
        closedAt: e.closedAt ?? null,
        spaces: e.spaces.map((s) => ({ id: s.id, name: s.name, seats: s.seats ?? null })),
        slots: e.slots.map((s) => ({
          id: s.id,
          label: s.label,
          start: s.start ?? null,
          minutes: s.minutes ?? null,
        })),
        sessions: await Promise.all(e.sessions.map((s) => describeSession(store, e, s))),
        unplaced: unplacedSessions(e).length,
        problems: agendaProblems(e).map((p) => p.text),
        proceedings: e.proceedings ?? null,
        updatedAt: e.updatedAt,
      }))
    ),
  };
}

registry.register({
  id: `${TOOL}.list_state`,
  toolId: TOOL,
  name: "list_state",
  category: "read",
  description:
    "Summarise the open space events, newest first. Returns {total (examples left out), events:{id, example (true for one from Load example), title, theme (the question it is about), date|null, status ('open'|'closed'), closedAt|null, spaces:{id, name, seats|null}[], slots:{id, label, start|null ('HH:MM'), minutes|null}[], sessions:{id, title, detail|null, convener|null, going (how many said they'd go), slot|null and slotId|null, space|null and spaceId|null (null: not placed on the agenda yet), notes, actions:{id, text, owner|null, sentTo (the routes it was sent on whose target is still there: 'retro-action', 'backlog-story')}[]}[], unplaced (sessions not placed yet), problems (what to look at on the agenda, as sentences), proceedings|null, updatedAt}[]}. Create, edit or delete an event with workspace.open_space_event.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── tool.open_space.start_event ─────────────────────────────────── */

const StartParams = z.object({
  title: z.string().trim().min(1).max(OPEN_SPACE_MAX.title).describe("The event's title."),
  theme: z
    .string()
    .trim()
    .min(1)
    .max(OPEN_SPACE_MAX.theme)
    .describe("The theme as a question, such as 'What would make our releases boring?'."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isDay, "a calendar day")
    .optional()
    .describe("When it is, YYYY-MM-DD."),
  spaces: z
    .array(z.string().trim().min(1).max(OPEN_SPACE_MAX.spaceName))
    .min(1)
    .max(OPEN_SPACE_MAX.spaces)
    .optional()
    .describe("The rooms or corners sessions run in. Default: Space A to Space D."),
  slots: z
    .array(z.string().trim().min(1).max(OPEN_SPACE_MAX.slotLabel))
    .min(1)
    .max(OPEN_SPACE_MAX.slots)
    .optional()
    .describe(
      "The time slots, in order; a label 'HH:MM' is also its start. Default: 10:00, 11:00 and 13:30. Eight at most: a second day is a second event."
    ),
});

async function startEvent(store: Store, params: z.infer<typeof StartParams>) {
  const spaces = spacesFrom((params.spaces ?? []).map((name) => ({ name })));
  const slots = slotsFrom((params.slots ?? []).map((label) => ({ label })));
  const now = nowIso();
  const e = blankOpenSpace({
    id: newOpenSpaceEventId(),
    title: params.title,
    theme: params.theme,
    ...(params.date ? { date: params.date } : {}),
    spaces: spaces.length > 0 ? spaces : spacesFrom(DEFAULT_SPACE_NAMES.map((name) => ({ name }))),
    slots: slots.length > 0 ? slots : slotsFrom(DEFAULT_SLOTS),
    now,
  });
  await store.put(e);
  return { created: true as const, eventId: e.id };
}

registry.register({
  id: `${TOOL}.start_event`,
  toolId: TOOL,
  name: "start_event",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start an open space event: its title, its theme as a question, a date, and the spaces and time slots of its agenda. It starts open, with no sessions. Returns {created: true, eventId}. If the page has a live board open, the page keeps showing the event the board is for, and says the new one is there.",
  paramsSchema: StartParams,
  handler: (params) => startEvent(browserStore, params),
  mcpHandler: (params, ctx) => startEvent(serverStore(ctx.userId), params),
});

/* ── tool.open_space.add_sessions ────────────────────────────────── */

const AddSessionsParams = z.object({
  eventId: z.string().min(1).describe("The event's id (see list_state)."),
  sessions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(OPEN_SPACE_MAX.title).describe("The session's title."),
        convener: z
          .string()
          .trim()
          .max(OPEN_SPACE_MAX.owner)
          .optional()
          .describe("Who convenes it."),
        detail: z
          .string()
          .trim()
          .max(OPEN_SPACE_MAX.detail)
          .optional()
          .describe("What it's about."),
        going: z
          .number()
          .int()
          .min(0)
          .max(OPEN_SPACE_MAX.going)
          .optional()
          .describe("How many said they'd go."),
      })
    )
    .min(1)
    .max(10),
});

type AddSessionsInput = z.infer<typeof AddSessionsParams>;

/** Whether an event, stamped as save writes it, still fits its row. */
const fits = (e: OpenSpaceEvent) => fitsRow({ ...e, updatedAt: nowIso() });

/**
 * The event with add_sessions' sessions in, the sessions that went in and
 * whether the event filled up, or why none could. Shared with its confirm
 * line, so the card reads the rules the write does.
 */
function planAddSessions(
  found: Awaited<ReturnType<typeof writable>>,
  params: AddSessionsInput
):
  | { event: OpenSpaceEvent; next: OpenSpaceEvent; added: OpenSpaceSession[]; full: boolean }
  | { reason: "not_found" | "example" | "full" | "already_there" | "too_big" } {
  if (!("event" in found)) return { reason: found.reason };
  let e = found.event;
  const keys = new Set(e.sessions.map((s) => lineKey(s.text)));
  const added: OpenSpaceSession[] = [];
  let full = false;
  for (const fields of params.sessions) {
    const key = lineKey(fields.title);
    if (!key || keys.has(key)) continue;
    if (e.sessions.length >= OPEN_SPACE_MAX.sessions) {
      full = true;
      break;
    }
    keys.add(key);
    const session = newSession(e, { id: newSessionId(), ...fields });
    e = { ...e, sessions: [...e.sessions, session] };
    added.push(session);
  }
  if (added.length === 0) return { reason: full ? "full" : "already_there" };
  if (!fits(e)) return { reason: "too_big" };
  return { event: found.event, next: e, added, full };
}

async function addSessions(store: Store, params: AddSessionsInput) {
  const n = params.sessions.length;
  const plan = planAddSessions(await writable(store, params.eventId), params);
  if ("reason" in plan) return { added: false as const, skipped: n, reason: plan.reason };
  if (!(await save(store, plan.next)))
    return { added: false as const, skipped: n, reason: "too_big" as const };
  const added = plan.added.length;
  return { added, skipped: n - added, ...(plan.full ? { reason: "full" as const } : {}) };
}

/**
 * add_sessions' confirm card line: the event by its title and the first
 * sessions that go into its marketplace, quoted ("Sessions: “Flaky tests”,
 * “Pairing” and 1 more"). It reads add_sessions' own plan, so a title the
 * event holds is left out as the write leaves it out; null, for the
 * arguments read one by one, when add_sessions would refuse.
 */
async function addSessionsDetail(params: AddSessionsInput): Promise<string | null> {
  const plan = planAddSessions(await writable(browserStore, params.eventId), params);
  if ("reason" in plan) return null;
  return detailLine([
    ["Event", quotedWords(plan.event.title)],
    ["Sessions", quotedList(plan.added.map((s) => s.text))],
  ]);
}

registry.register({
  id: `${TOOL}.add_sessions`,
  toolId: TOOL,
  name: "add_sessions",
  category: "write",
  requiresConfirmation: false,
  description: `Add sessions to an event's marketplace, not placed on the agenda yet (place them with place_session, or ask suggest_layout). A title the event already holds (case ignored) is skipped; an event holds ${OPEN_SPACE_MAX.sessions} sessions. Returns {added, skipped, reason?}: {added: false, reason: 'not_found' | 'example' (example events aren't changed) | 'already_there' | 'full' | 'too_big'}, or reason 'full' beside a count when only some fitted.`,
  paramsSchema: AddSessionsParams,
  confirmDetail: addSessionsDetail,
  handler: (params) => addSessions(browserStore, params),
  mcpHandler: (params, ctx) => addSessions(serverStore(ctx.userId), params),
});

/* ── tool.open_space.place_session ───────────────────────────────── */

const PlaceParams = z.object({
  eventId: z.string().min(1).describe("The event's id (see list_state)."),
  sessionId: z.string().min(1).describe("The session's id (see list_state)."),
  slot: z
    .string()
    .trim()
    .min(1)
    .max(OPEN_SPACE_MAX.slotLabel)
    .nullable()
    .describe("The time slot's id or label; null with space null takes it off the agenda."),
  space: z
    .string()
    .trim()
    .min(1)
    .max(OPEN_SPACE_MAX.spaceName)
    .nullable()
    .describe("The space's id or name; null with slot null takes it off the agenda."),
});

type PlaceReason =
  | "not_found"
  | "example"
  | "needs_both"
  | "unknown_slot"
  | "unknown_space"
  | "taken"
  | "too_big";

type PlaceInput = z.infer<typeof PlaceParams>;

const refusePlace = (reason: PlaceReason) => ({ placed: false as const, reason });

/**
 * Where place_session puts the session, or why not (all but "too_big",
 * which save checks): the event as it is and with the session moved, the
 * session, and the slot and space it goes to (none when it comes off the
 * agenda). Shared with its confirm line, so the card reads the rules the
 * write does.
 */
function planPlace(
  found: { event: OpenSpaceEvent } | { reason: "not_found" | "example" },
  params: PlaceInput
):
  | {
      event: OpenSpaceEvent;
      next: OpenSpaceEvent;
      session: OpenSpaceSession;
      slot: OpenSpaceSlot | null;
      space: OpenSpaceSpace | null;
    }
  | ReturnType<typeof refusePlace> {
  if (!("event" in found)) return refusePlace(found.reason);
  const e = found.event;
  const session = e.sessions.find((s) => s.id === params.sessionId);
  if (!session) return refusePlace("not_found");
  let to: BoardCell;
  let slot: OpenSpaceSlot | null = null;
  let space: OpenSpaceSpace | null = null;
  if (params.slot === null && params.space === null) to = { col: null, row: null };
  else if (params.slot === null || params.space === null) return refusePlace("needs_both");
  else {
    slot =
      e.slots.find((s) => s.id === params.slot) ??
      e.slots.find((s) => lineKey(s.label) === lineKey(params.slot ?? "")) ??
      null;
    if (!slot) return refusePlace("unknown_slot");
    space =
      e.spaces.find((s) => s.id === params.space) ??
      e.spaces.find((s) => lineKey(s.name) === lineKey(params.space ?? "")) ??
      null;
    if (!space) return refusePlace("unknown_space");
    to = { col: space.id, row: slot.id };
  }
  const moved = moveCard(e.sessions, session.id, to, layoutOf(e));
  if (moved.refused) return refusePlace(to.col === null ? "not_found" : "taken");
  return { event: e, next: { ...e, sessions: moved.cards }, session, slot, space };
}

async function placeSession(store: Store, params: PlaceInput) {
  const plan = planPlace(await writable(store, params.eventId), params);
  if ("reason" in plan) return plan;
  const { event: e, next, session } = plan;
  if (next.sessions !== e.sessions && !(await save(store, next))) return refusePlace("too_big");
  const now = next.sessions.find((s) => s.id === session.id) ?? session;
  return {
    placed: true as const,
    slot: slotOf(next, now)?.label ?? null,
    space: spaceOf(next, now)?.name ?? null,
    clashes: agendaProblems(next)
      .filter((p) => p.kind !== "unplaced" && p.sessionIds.includes(session.id))
      .map((p) => p.text),
  };
}

/**
 * place_session's confirm card line: the session by its title, then the
 * space and the time slot as the agenda labels them, or, when it comes off
 * the agenda, where it was ("Garden, 10:00", as the board names a cell),
 * never their ids. It reads place_session's own plan; null, for the
 * arguments read one by one, when place_session would refuse.
 */
async function placeSessionDetail(params: PlaceInput): Promise<string | null> {
  const plan = planPlace(await writable(browserStore, params.eventId), params);
  if ("reason" in plan) return null;
  const { event: e, session, slot, space } = plan;
  const fields: DetailField[] = [["Session", quotedWords(session.text)]];
  if (slot && space)
    fields.push(["Space", oneLine(space.name)], ["Time slot", oneLine(slot.label)]);
  else if (isPlaced(e, session)) fields.push(["From", placeName(e, session)]);
  return detailLine(fields);
}

registry.register({
  id: `${TOOL}.place_session`,
  toolId: TOOL,
  name: "place_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "Place a session on an event's agenda: in a time slot and a space (each by id, or by label or name, case ignored), or take it off the agenda with slot and space both null. A space holds one session a slot. Returns {placed: true, slot|null, space|null, clashes (sentences: the convener in two sessions at once, more going than the space seats)} or {placed: false, reason: 'not_found' | 'example' | 'needs_both' (give both, or neither) | 'unknown_slot' | 'unknown_space' | 'taken' (another session is there) | 'too_big' (the event is too big to save)}.",
  paramsSchema: PlaceParams,
  // One verb either way: the button says which will happen.
  confirmLabel: ({ slot, space }) =>
    slot === null && space === null ? "Take this session off the agenda" : "Place this session",
  confirmDetail: placeSessionDetail,
  handler: (params) => placeSession(browserStore, params),
  mcpHandler: (params, ctx) => placeSession(serverStore(ctx.userId), params),
});

/* ── tool.open_space.suggest_layout ──────────────────────────────── */

const SuggestParams = z.object({
  eventId: z.string().min(1).describe("The event's id (see list_state)."),
});

async function suggest(store: Store, params: z.infer<typeof SuggestParams>) {
  const e = readOpenSpaceEvent(await store.get(params.eventId));
  if (!e) return { ok: false as const, reason: "not_found" as const };
  const { placements, unplaced, notes } = suggestLayout(e);
  const title = (id: string) => e.sessions.find((s) => s.id === id)?.text ?? "";
  return {
    placements: placements.map((p) => ({
      sessionId: p.sessionId,
      title: title(p.sessionId),
      slotId: p.slot,
      slot: e.slots.find((s) => s.id === p.slot)?.label ?? p.slot,
      spaceId: p.space,
      space: e.spaces.find((s) => s.id === p.space)?.name ?? p.space,
    })),
    unplaced: unplaced.map((id) => ({ sessionId: id, title: title(id) })),
    notes,
  };
}

registry.register({
  id: `${TOOL}.suggest_layout`,
  toolId: TOOL,
  name: "suggest_layout",
  category: "read",
  description:
    "Suggest where an event's unplaced sessions could go on its agenda, around the ones already placed: the most wanted spread one per time slot, a convener never in two sessions at once, each in the smallest free space that seats its Going. It writes nothing: place each with place_session, or the host presses Use this layout on the page. Returns {placements:{sessionId, title, slotId, slot, spaceId, space}[], unplaced:{sessionId, title}[] (no free place left), notes}, or {ok: false, reason: 'not_found'}.",
  paramsSchema: SuggestParams,
  handler: (params) => suggest(browserStore, params),
  mcpHandler: (params, ctx) => suggest(serverStore(ctx.userId), params),
});

/* ── tool.open_space.add_notes ───────────────────────────────────── */

const AddNotesParams = z
  .object({
    eventId: z.string().min(1).describe("The event's id (see list_state)."),
    sessionId: z.string().min(1).describe("The session's id (see list_state)."),
    notes: z
      .array(z.string().trim().min(1).max(OPEN_SPACE_MAX.note))
      .max(OPEN_SPACE_MAX.notes)
      .optional()
      .describe("What the session found, one note each."),
    actions: z
      .array(
        z.object({
          text: z.string().trim().min(1).max(OPEN_SPACE_MAX.action),
          owner: z.string().trim().max(OPEN_SPACE_MAX.owner).optional(),
        })
      )
      .max(OPEN_SPACE_MAX.actions)
      .optional()
      .describe("What happens next, each with who does it."),
  })
  .refine((p) => (p.notes?.length ?? 0) + (p.actions?.length ?? 0) > 0, {
    message: "give at least one note or action",
  });

type AddNotesInput = z.infer<typeof AddNotesParams>;
type NoteAction = NonNullable<OpenSpaceSession["actions"]>[number];

/**
 * The event with add_notes' notes and actions on the session, the session,
 * the notes and actions that went in and whether a list filled up, or why
 * none could. Shared with its confirm line, so the card reads the rules the
 * write does.
 */
function planAddNotes(
  found: Awaited<ReturnType<typeof writable>>,
  params: AddNotesInput
):
  | {
      next: OpenSpaceEvent;
      session: OpenSpaceSession;
      newNotes: string[];
      newActions: NoteAction[];
      full: boolean;
    }
  | { reason: string } {
  if (!("event" in found)) return { reason: found.reason };
  const e = found.event;
  const session = e.sessions.find((s) => s.id === params.sessionId);
  if (!session) return { reason: "not_found" };
  const notes = [...(session.notes ?? [])];
  const actions = [...(session.actions ?? [])];
  const newNotes: string[] = [];
  const newActions: NoteAction[] = [];
  let full = false;
  for (const raw of params.notes ?? []) {
    const note = cutText(raw.trim(), OPEN_SPACE_MAX.note).trimEnd();
    if (notes.some((n) => lineKey(n) === lineKey(note))) continue;
    if (notes.length >= OPEN_SPACE_MAX.notes) {
      full = true;
      continue;
    }
    notes.push(note);
    newNotes.push(note);
  }
  for (const a of params.actions ?? []) {
    const text = cutLine(a.text, OPEN_SPACE_MAX.action);
    if (actions.some((x) => lineKey(x.text) === lineKey(text))) continue;
    if (actions.length >= OPEN_SPACE_MAX.actions) {
      full = true;
      continue;
    }
    const owner = cutLine(a.owner ?? "", OPEN_SPACE_MAX.owner);
    const action: NoteAction = { id: newActionId(), text, ...(owner ? { owner } : {}) };
    actions.push(action);
    newActions.push(action);
  }
  if (newNotes.length + newActions.length === 0) return { reason: full ? "full" : "already_there" };
  const next: OpenSpaceEvent = {
    ...e,
    sessions: e.sessions.map((s) =>
      s.id === session.id
        ? {
            ...s,
            ...(notes.length > 0 ? { notes } : {}),
            ...(actions.length > 0 ? { actions } : {}),
          }
        : s
    ),
  };
  if (!fits(next)) return { reason: "too_big" };
  return { next, session, newNotes, newActions, full };
}

async function addNotes(store: Store, params: AddNotesInput) {
  const asked = (params.notes?.length ?? 0) + (params.actions?.length ?? 0);
  const refuse = (reason: string) => ({ added: false as const, skipped: asked, reason });
  const plan = planAddNotes(await writable(store, params.eventId), params);
  if ("reason" in plan) return refuse(plan.reason);
  if (!(await save(store, plan.next))) return refuse("too_big");
  const added = plan.newNotes.length + plan.newActions.length;
  return { added, skipped: asked - added, ...(plan.full ? { reason: "full" } : {}) };
}

/**
 * add_notes' confirm card line: the session by its title, then the first
 * notes and actions that go in, quoted, an action with who does it ("“Book
 * the room” (Ana)"). It reads add_notes' own plan, so a note or action the
 * session holds is left out as the write leaves it out; null, for the
 * arguments read one by one, when add_notes would refuse.
 */
async function addNotesDetail(params: AddNotesInput): Promise<string | null> {
  const plan = planAddNotes(await writable(browserStore, params.eventId), params);
  if ("reason" in plan) return null;
  const fields: DetailField[] = [["Session", quotedWords(plan.session.text)]];
  if (plan.newNotes.length > 0) fields.push(["Notes", quotedList(plan.newNotes)]);
  if (plan.newActions.length > 0) {
    const said = plan.newActions.map((a) =>
      a.owner ? `${quotedWords(a.text)} (${oneLine(a.owner)})` : quotedWords(a.text)
    );
    fields.push(["Actions", shownList(said)]);
  }
  return detailLine(fields);
}

registry.register({
  id: `${TOOL}.add_notes`,
  toolId: TOOL,
  name: "add_notes",
  category: "write",
  requiresConfirmation: false,
  description: `Add notes and actions to one session of an event (its proceedings). A session holds ${OPEN_SPACE_MAX.notes} notes and ${OPEN_SPACE_MAX.actions} actions; one it already has (case ignored) is skipped. Sending an action on to Retro Actions or the backlog stays on the page. Returns {added, skipped, reason?}: {added: false, reason: 'not_found' | 'example' | 'already_there' | 'full' | 'too_big'}, or reason 'full' beside a count when only some fitted.`,
  paramsSchema: AddNotesParams,
  confirmDetail: addNotesDetail,
  handler: (params) => addNotes(browserStore, params),
  mcpHandler: (params, ctx) => addNotes(serverStore(ctx.userId), params),
});

/* ── tool.open_space.set_status ──────────────────────────────────── */

const SetStatusParams = z.object({
  eventId: z.string().min(1).describe("The event's id (see list_state)."),
  status: z
    .enum(OPEN_SPACE_STATUSES)
    .describe("'closed' once the event is over (its closing day is kept), or 'open' again."),
});

async function setStatus(store: Store, params: z.infer<typeof SetStatusParams>) {
  const found = await writable(store, params.eventId);
  if (!("event" in found)) return { set: false as const, reason: found.reason };
  const e = found.event;
  if (e.status === params.status) return { set: true as const, status: e.status };
  if (!(await save(store, withStatus(e, params.status, nowIso())))) {
    return { set: false as const, reason: "too_big" as const };
  }
  return { set: true as const, status: params.status };
}

/**
 * set_status' confirm card line: the event by its title. Null, for the
 * arguments read one by one, when set_status would refuse (an event it
 * can't find, or an example).
 */
async function setStatusDetail(params: z.infer<typeof SetStatusParams>): Promise<string | null> {
  const found = await writable(browserStore, params.eventId);
  return "event" in found ? detailLine([["Event", quotedWords(found.event.title)]]) : null;
}

registry.register({
  id: `${TOOL}.set_status`,
  toolId: TOOL,
  name: "set_status",
  category: "write",
  requiresConfirmation: false,
  // One verb either way, in the event's own buttons' words (Close the event, Reopen).
  confirmLabel: ({ status }) => (status === "closed" ? "Close this event" : "Reopen this event"),
  confirmDetail: setStatusDetail,
  description:
    "Close an open space event once it is over, or open it again. Returns {set: true, status}, or {set: false, reason: 'not_found' | 'example' | 'too_big' (the event is too big to save)}.",
  paramsSchema: SetStatusParams,
  handler: (params) => setStatus(browserStore, params),
  mcpHandler: (params, ctx) => setStatus(serverStore(ctx.userId), params),
});
