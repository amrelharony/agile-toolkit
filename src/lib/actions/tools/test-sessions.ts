/**
 * Test Sessions — tool-local actions.
 *
 * Category: Quality Engineering
 *
 * Agent surface: tool.test_sessions.*
 *   1. list_state       — the sessions, newest first: each charter, length,
 *                         status and clock, notes by kind with their minutes
 *                         in, the debrief, and where each bug note went.
 *   2. plan_session     — plan a session from a charter.
 *   3. start_session    — start a planned session (stamps only: no timer).
 *   4. add_note         — a note, bug, question or idea on a session.
 *   5. end_session      — end a running session, with its debrief.
 *   6. send_bugs        — log a session's bug notes in Bug Triage.
 *   7. suggest_charters — charters from the ten lenses (no AI). Read only.
 * Backing CRUD: workspace.test_session.* (defineCrudActions in
 * workspace/index.ts: create, list, update, delete, each write stamped).
 *
 * One store: workspace.testSessions (kind "workspace:testSession"). A bug
 * note sent to Bug Triage records the link on the note (`sentTo`), and the
 * bug links back to it (sourceRef test-sessions, doc = the session). Over
 * MCP the bugs are written to the user's rows on the server. Example
 * sessions (ids "example-…") never send. The page's docked timer is the
 * browser's own: these verbs never claim it, and the page counts a started
 * session from `startedAt`. History is the page's to log.
 */

import { z } from "zod";
import { nanoid } from "nanoid";
import { registry } from "../registry";
import { detailLine, quotedList, quotedWords, type DetailField } from "../confirm-words";
import { serverListEntities, serverUpsertEntity } from "../server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BUG_REPORT_KIND,
  TEST_NOTE_KINDS,
  TEST_SESSION_COVERAGE,
  TEST_SESSION_KIND,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type BugReport,
  type HandoffLink,
  type TestSession,
} from "@/lib/stores/workspace-types";
import { withLink } from "@/lib/handoffs/links";
import { bugHref, buildBugReport, newBugId } from "@/lib/handoffs/targets/bug";
import { isExampleId } from "@/lib/utils/example-id";
import {
  COVERAGE_LABEL,
  DEFAULT_SESSION_MINUTES,
  NOTE_KIND_LABEL,
  SESSION_MINUTES_MAX,
  SESSION_MINUTES_MIN,
  bugLinkOf,
  canAddNote,
  charterSentence,
  chartersByLenses,
  minutesIn,
  minutesRan,
  newNote,
  newSession,
  noteCounts,
  noteToBug,
  readSessions,
  runningSession,
  sessionEndsAt,
  splitWords,
  unsentBugNotes,
} from "@/lib/test-sessions/model";

const ws = () => useWorkspaceStore.getState();

type Out = Record<string, unknown>;

/* ── The store adapter ───────────────────────────────────────────────── */

interface SessionStore {
  sessions(): Promise<TestSession[]>;
  put(session: TestSession): Promise<void>;
  /** Bug Triage's bugs, to read where a note went. */
  bugs(): Promise<BugReport[]>;
  /** Log a bug, built with its id already minted, in Bug Triage. */
  addBug(bug: BugReport): Promise<void>;
}

const browserStore: SessionStore = {
  sessions: async () => readSessions(ws().testSessions),
  put: async (session) => ws().upsertTestSession(session),
  bugs: async () => ws().bugReports ?? [],
  // The write the bug route's send makes (no toast: an agent has no Undo).
  addBug: async (bug) => ws().upsertBugReport(bug),
};

function serverStore(userId: string): SessionStore {
  return {
    sessions: async () =>
      readSessions(await serverListEntities<TestSession>(userId, TEST_SESSION_KIND)),
    put: async (session) => {
      await serverUpsertEntity<TestSession>(userId, TEST_SESSION_KIND, session);
    },
    bugs: () => serverListEntities<BugReport>(userId, BUG_REPORT_KIND),
    addBug: async (bug) => {
      await serverUpsertEntity<BugReport>(userId, BUG_REPORT_KIND, bug);
    },
  };
}

const nowIso = () => new Date().toISOString();
const stamped = (s: TestSession): TestSession => ({ ...s, updatedAt: nowIso() });

const SessionId = z.string().min(1).describe("The session's id (see list_state).");

/** The team's own sessions: the example's are left out. */
const ownSessions = (sessions: readonly TestSession[]) =>
  sessions.filter((s) => !isExampleId(s.id));

/** A session on a confirm card: its charter as the page's sentence ("Look at checkout, …"), quoted. */
const sessionField = (s: TestSession): DetailField => [
  "Session",
  quotedWords(charterSentence(s.charter)),
];

/* ── tool.test_sessions.list_state ───────────────────────────────────── */

const ListParams = z.object({
  status: z.enum(["planned", "running", "done", "all"]).optional().describe("Default all."),
});

async function listState(store: SessionStore, p: z.infer<typeof ListParams>): Promise<Out> {
  const sessions = await store.sessions();
  const bugs = new Map((await store.bugs()).map((b) => [b.id, b]));
  const now = Date.now();
  const status = p.status ?? "all";
  // The team's running session: an example's never counts, as on the page.
  const running = runningSession(ownSessions(sessions));
  return {
    running: running ? running.id : null,
    examples: sessions.filter((s) => isExampleId(s.id)).length,
    sessions: sessions
      .filter((s) => status === "all" || s.status === status)
      .map((s) => {
        const ends = sessionEndsAt(s);
        return {
          id: s.id,
          charter: s.charter,
          sentence: charterSentence(s.charter),
          tester: s.tester ?? null,
          storyId: s.storyId ?? null,
          area: s.area ?? null,
          minutes: s.minutes,
          status: s.status,
          startedAt: s.startedAt ?? null,
          endsAt: ends !== null ? new Date(ends).toISOString() : null,
          timeUp: s.status === "running" && ends !== null && now >= ends,
          endedAt: s.endedAt ?? null,
          minutesRan: minutesRan(s),
          coverage: s.coverage ?? null,
          split: s.split ?? null,
          debrief: s.debrief ?? null,
          example: isExampleId(s.id),
          noteCounts: noteCounts(s),
          unsentBugs: unsentBugNotes(s, (id) => bugs.has(id)).length,
          notes: s.notes.map((n) => {
            const link = bugLinkOf(n);
            const bug = link ? bugs.get(link.targetId) : undefined;
            return {
              id: n.id,
              at: n.at,
              kind: n.kind,
              text: n.text,
              minutesIn: minutesIn(n, s),
              bug: link
                ? {
                    targetId: link.targetId,
                    state: !bug ? "gone" : bug.status === "closed" ? "closed" : "open",
                  }
                : null,
            };
          }),
        };
      }),
  };
}

registry.register({
  id: "tool.test_sessions.list_state",
  toolId: "tool.test_sessions",
  name: "list_state",
  category: "read",
  description:
    "List Test Sessions as the page shows them, newest first. Params: status? (planned | running | done | all; default all). Returns {running (the team's running session's id; an example's never counts) | null, examples, sessions: {id, charter: {target, using?, toLearn}, sentence (the charter as a sentence), tester, storyId, area, minutes, status, startedAt, endsAt, timeUp (running past its time), endedAt, minutesRan, coverage, split: {testing, bugs, setup} | null, debrief, example, noteCounts: {note, bug, question, idea}, unsentBugs (bug notes not in Bug Triage yet), notes: {id, at, kind, text, minutesIn, bug: {targetId, state: 'open' | 'closed' | 'gone'} | null}[]}[]}.",
  paramsSchema: ListParams,
  handler: async (p) => listState(browserStore, p),
  mcpHandler: async (p, ctx) => listState(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.plan_session ─────────────────────────────────── */

const Blank = (v: string) => v.replace(/\s+/g, " ").trim() !== "";

const PlanParams = z.object({
  target: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .refine(Blank, { message: "can't be blank" })
    .describe("What the session looks at."),
  using: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .optional()
    .describe("Using what: data, a device, a role."),
  toLearn: z
    .string()
    .max(TOOL_TEXT_MAX.text)
    .refine(Blank, { message: "can't be blank" })
    .describe("What you want to learn."),
  minutes: z
    .number()
    .int()
    .min(SESSION_MINUTES_MIN)
    .max(SESSION_MINUTES_MAX)
    .optional()
    .describe(`Its length in minutes; default ${DEFAULT_SESSION_MINUTES}.`),
  tester: z.string().max(TOOL_TEXT_MAX.short).optional().describe("Who tests."),
  storyId: z.string().min(1).max(TOOL_TEXT_MAX.short).optional().describe("The story it tests."),
  area: z.string().max(TOOL_TEXT_MAX.short).optional().describe("The product area."),
});

const line = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

async function plan(store: SessionStore, p: z.infer<typeof PlanParams>): Promise<Out> {
  const session = newSession(
    {
      charter: {
        target: line(p.target),
        ...(line(p.using) ? { using: line(p.using) } : {}),
        toLearn: p.toLearn.trim(),
      },
      minutes: p.minutes ?? DEFAULT_SESSION_MINUTES,
      ...(line(p.tester) ? { tester: line(p.tester) } : {}),
      ...(p.storyId ? { storyId: p.storyId } : {}),
      ...(line(p.area) ? { area: line(p.area) } : {}),
    },
    `tsess_${nanoid(8)}`,
    nowIso()
  );
  await store.put(session);
  return { planned: true, id: session.id, sentence: charterSentence(session.charter) };
}

registry.register({
  id: "tool.test_sessions.plan_session",
  toolId: "tool.test_sessions",
  name: "plan_session",
  category: "write",
  requiresConfirmation: false,
  description: `Plan an exploratory test session from a charter, as the page's plan form does: what to look at (target), using what, and what to learn, with a length of ${SESSION_MINUTES_MIN}–${SESSION_MINUTES_MAX} minutes (default ${DEFAULT_SESSION_MINUTES}), a tester, the story it tests and the area. Params: target, using?, toLearn, minutes?, tester?, storyId?, area?. Returns {planned: true, id, sentence}.`,
  paramsSchema: PlanParams,
  handler: async (p) => plan(browserStore, p),
  mcpHandler: async (p, ctx) => plan(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.start_session ────────────────────────────────── */

/** The session start_session starts, or why not; its confirm card reads it too. */
function planStart(sessions: readonly TestSession[], p: { id: string }) {
  const session = sessions.find((s) => s.id === p.id);
  if (!session) return { refused: { started: false, reason: "not_found" } };
  // The page's Start is off for the example's sessions, and so is this.
  if (isExampleId(session.id)) return { refused: { started: false, reason: "example" } };
  if (session.status !== "planned") {
    return { refused: { started: false, reason: session.status } };
  }
  const other = runningSession(ownSessions(sessions));
  if (other) {
    return { refused: { started: false, reason: "another_running", runningId: other.id } };
  }
  return { session };
}

async function start(store: SessionStore, p: { id: string }): Promise<Out> {
  const plan = planStart(await store.sessions(), p);
  if (plan.refused) return plan.refused;
  const { session } = plan;
  const next = stamped({ ...session, status: "running", startedAt: nowIso() });
  await store.put(next);
  const ends = sessionEndsAt(next);
  return {
    started: true,
    id: next.id,
    startedAt: next.startedAt,
    endsAt: ends !== null ? new Date(ends).toISOString() : null,
  };
}

/**
 * start_session's confirm card line: the session by its charter, as the
 * page's sentence says it, and its tester. Null, for the arguments read
 * one by one, when the start would be refused (no such session, an
 * example's, one not planned, another running).
 */
async function startDetail(p: { id: string }): Promise<string | null> {
  const plan = planStart(await browserStore.sessions(), p);
  if ("refused" in plan) return null;
  const { session } = plan;
  const fields: DetailField[] = [sessionField(session)];
  if (session.tester) fields.push(["Tester", quotedWords(session.tester)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.test_sessions.start_session",
  toolId: "tool.test_sessions",
  name: "start_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a planned test session: it is running from now. One session runs at a time (an example's running session doesn't count, and the example's sessions never start). This stamps the start only: it claims no timer (the page's docked timer is the browser's own), and the page counts the session down from its start. Params: id. Returns {started: true, id, startedAt, endsAt} or {started: false, reason: 'not_found' | 'example' | 'running' | 'done' | 'another_running', runningId?}.",
  paramsSchema: z.object({ id: SessionId }),
  confirmDetail: startDetail,
  handler: async (p) => start(browserStore, p),
  mcpHandler: async (p, ctx) => start(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.add_note ─────────────────────────────────────── */

const NoteParams = z.object({
  id: SessionId,
  kind: z.enum(TEST_NOTE_KINDS).describe("note, bug, question or idea."),
  text: z
    .string()
    .max(TOOL_TEXT_MAX.capture)
    .refine((v) => v.trim() !== "", { message: "can't be blank" })
    .describe("One line."),
});

/** The session add_note adds to, or why not; its confirm card reads it too. */
function planNote(sessions: readonly TestSession[], p: z.infer<typeof NoteParams>) {
  const session = sessions.find((s) => s.id === p.id);
  if (!session) return { refused: { added: false, reason: "not_found" } };
  if (session.status === "planned") return { refused: { added: false, reason: "not_started" } };
  if (!canAddNote(session)) {
    return {
      refused: {
        added: false,
        reason: "full",
        message: `A session keeps at most ${TOOL_LIST_MAX.sessionNotes} notes.`,
      },
    };
  }
  return { session };
}

async function addNote(store: SessionStore, p: z.infer<typeof NoteParams>): Promise<Out> {
  const plan = planNote(await store.sessions(), p);
  if (plan.refused) return plan.refused;
  const { session } = plan;
  const note = newNote(p.kind, p.text, `tnote_${nanoid(8)}`, nowIso());
  await store.put(stamped({ ...session, notes: [...session.notes, note] }));
  return { added: true, id: session.id, noteId: note.id, minutesIn: minutesIn(note, session) };
}

/**
 * add_note's confirm card line: the session by its charter, then the note
 * headed by its kind as the page labels it ("Bug: “Card form loses the
 * name”"). Null, for the arguments read one by one, when the add would be
 * refused (no such session, one not started, a full one).
 */
async function noteDetail(p: z.infer<typeof NoteParams>): Promise<string | null> {
  const plan = planNote(await browserStore.sessions(), p);
  if ("refused" in plan) return null;
  return detailLine([sessionField(plan.session), [NOTE_KIND_LABEL[p.kind], quotedWords(p.text)]]);
}

registry.register({
  id: "tool.test_sessions.add_note",
  toolId: "tool.test_sessions",
  name: "add_note",
  category: "write",
  requiresConfirmation: false,
  description: `Add a note, bug, question or idea to a running or finished test session, stamped now with its minutes into the session. A planned session is refused ('not_started'); at most ${TOOL_LIST_MAX.sessionNotes} notes. Params: id, kind, text. Returns {added: true, id, noteId, minutesIn} or {added: false, reason: 'not_found' | 'not_started' | 'full'}.`,
  paramsSchema: NoteParams,
  confirmDetail: noteDetail,
  handler: async (p) => addNote(browserStore, p),
  mcpHandler: async (p, ctx) => addNote(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.end_session ──────────────────────────────────── */

const Percent = z.number().int().min(0).max(100);

const EndParams = z.object({
  id: SessionId,
  coverage: z
    .enum(TEST_SESSION_COVERAGE)
    .optional()
    .describe("How much of the charter it covered."),
  split: z
    .object({ testing: Percent, bugs: Percent, setup: Percent })
    .refine((s) => s.testing + s.bugs + s.setup === 100, {
      message: "the time split adds up to 100",
    })
    .optional()
    .describe("Where the time went, in whole percents that add up to 100."),
  debrief: z.string().max(TOOL_TEXT_MAX.text).optional().describe("What was learned, what's next."),
});

/** The session end_session ends (or whose debrief it updates), or why not; its confirm card reads it too. */
function planEnd(sessions: readonly TestSession[], p: { id: string }) {
  const session = sessions.find((s) => s.id === p.id);
  if (!session) return { refused: { ended: false, reason: "not_found" } };
  if (session.status === "planned") return { refused: { ended: false, reason: "not_started" } };
  return { session };
}

async function end(store: SessionStore, p: z.infer<typeof EndParams>): Promise<Out> {
  const plan = planEnd(await store.sessions(), p);
  if (plan.refused) return plan.refused;
  const { session } = plan;
  const debrief = p.debrief?.trim();
  const next: TestSession = {
    ...session,
    status: "done",
    endedAt: session.endedAt ?? nowIso(),
    ...(p.coverage ? { coverage: p.coverage } : {}),
    ...(p.split ? { split: p.split } : {}),
    ...(debrief ? { debrief } : {}),
  };
  await store.put(stamped(next));
  return {
    ended: true,
    id: next.id,
    alreadyEnded: session.status === "done",
    minutesRan: minutesRan(next),
    unsentBugs: unsentBugNotes(next, () => false).filter((n) => !bugLinkOf(n)).length,
  };
}

/**
 * end_session's confirm card line, in the words of the page's debrief: the
 * session by its charter ("Updates the debrief" when it ended already),
 * how much it covered ("Covered: Most of it"), where the time went
 * ("testing 70%, bugs 20%, setup 10%") and what was learned, quoted. Null,
 * for the arguments read one by one, when the end would be refused (no
 * such session, or one not started).
 */
async function endDetail(p: z.infer<typeof EndParams>): Promise<string | null> {
  const plan = planEnd(await browserStore.sessions(), p);
  if ("refused" in plan) return null;
  const { session } = plan;
  const fields: DetailField[] = [sessionField(session)];
  if (session.status === "done") fields.push(["Updates the debrief", ""]);
  if (p.coverage) fields.push(["Covered", COVERAGE_LABEL[p.coverage]]);
  if (p.split) fields.push(["Time", splitWords(p.split)]);
  const debrief = p.debrief?.trim();
  if (debrief) fields.push(["Learned", quotedWords(debrief)]);
  return detailLine(fields, fields.length);
}

registry.register({
  id: "tool.test_sessions.end_session",
  toolId: "tool.test_sessions",
  name: "end_session",
  category: "write",
  requiresConfirmation: false,
  description:
    "End a running test session now, with its debrief: how much of the charter it covered (all | most | some | little), where the time went (testing, bugs, setup in whole percents adding up to 100) and what was learned. On a finished session it updates the debrief. A planned session is refused ('not_started'). Params: id, coverage?, split?, debrief?. Returns {ended: true, id, alreadyEnded, minutesRan, unsentBugs (bug notes never sent: offer send_bugs)} or {ended: false, reason: 'not_found' | 'not_started'}.",
  paramsSchema: EndParams,
  confirmDetail: endDetail,
  handler: async (p) => end(browserStore, p),
  mcpHandler: async (p, ctx) => end(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.send_bugs ────────────────────────────────────── */

const SendParams = z.object({
  id: SessionId,
  noteIds: z
    .array(z.string().min(1))
    .max(TOOL_LIST_MAX.sessionNotes)
    .optional()
    .describe("Only these bug notes; default every bug note not sent yet."),
});

/** The session and the bug notes send_bugs logs, or why not; its confirm card reads it too. */
async function planSend(store: SessionStore, p: z.infer<typeof SendParams>) {
  const session = (await store.sessions()).find((s) => s.id === p.id);
  if (!session) return { refused: { sent: 0, reason: "not_found" } };
  if (isExampleId(session.id)) return { refused: { sent: 0, reason: "example" } };
  const bugIds = new Set((await store.bugs()).map((b) => b.id));
  const todo = unsentBugNotes(session, (id) => bugIds.has(id)).filter(
    (n) => !p.noteIds || p.noteIds.includes(n.id)
  );
  if (todo.length === 0) return { refused: { sent: 0, reason: "none" } };
  return { session, todo };
}

async function sendBugs(store: SessionStore, p: z.infer<typeof SendParams>): Promise<Out> {
  const plan = await planSend(store, p);
  if (plan.refused) return plan.refused;
  const { session, todo } = plan;
  // Safe to retry: the ids are minted first and the session keeps every
  // note's link before any bug is written. A bug whose write fails leaves
  // its note linked to a bug that isn't there, which unsentBugNotes counts
  // as unsent, so the next send logs only the missing ones, never twice.
  const at = nowIso();
  const made = todo.map((n) => ({
    noteId: n.id,
    bug: buildBugReport(noteToBug(n, session), newBugId(), at),
  }));
  const bugOf = new Map(made.map((m) => [m.noteId, m.bug.id]));
  const notes = session.notes.map((x) => {
    const targetId = bugOf.get(x.id);
    if (!targetId) return x;
    const link: HandoffLink = { route: "bug", targetId, at };
    return { ...x, sentTo: withLink(x.sentTo, link) };
  });
  await store.put(stamped({ ...session, notes }));
  for (const m of made) await store.addBug(m.bug);
  return {
    sent: made.length,
    bugs: made.map((m) => ({ noteId: m.noteId, bugId: m.bug.id, href: bugHref(m.bug.id) })),
  };
}

/**
 * send_bugs' confirm card line: the session by its charter, the bugs it
 * logs by their titles (each note's first line, as the bug will be
 * titled), and that they go to Bug Triage. Null, for the arguments read
 * one by one, when the send would be refused (no such session, an
 * example's, no bug note left to send).
 */
async function sendDetail(p: z.infer<typeof SendParams>): Promise<string | null> {
  const plan = await planSend(browserStore, p);
  if ("refused" in plan) return null;
  const { session, todo } = plan;
  return detailLine([
    sessionField(session),
    [todo.length === 1 ? "Bug" : "Bugs", quotedList(todo.map((n) => noteToBug(n, session).title))],
    ["To", "Bug Triage"],
  ]);
}

registry.register({
  id: "tool.test_sessions.send_bugs",
  toolId: "tool.test_sessions",
  name: "send_bugs",
  category: "write",
  requiresConfirmation: false,
  description:
    "Log a test session's bug notes in Bug Triage, as the page's 'Log all bugs' does: each becomes a new bug to triage, titled by the note's first line, with the whole note as what happened, the tester as who found it and the session's area; the bug links back to the session, and the note records the bug. Notes already there are skipped, so after a failed send a retry logs only the bugs that are missing. Example sessions never send. Params: id, noteIds?. Returns {sent, bugs: {noteId, bugId, href}[]} or {sent: 0, reason: 'not_found' | 'example' | 'none'}.",
  paramsSchema: SendParams,
  confirmDetail: sendDetail,
  handler: async (p) => sendBugs(browserStore, p),
  mcpHandler: async (p, ctx) => sendBugs(serverStore(ctx.userId), p),
});

/* ── tool.test_sessions.suggest_charters ─────────────────────────────── */

const SuggestParams = z.object({
  target: z
    .string()
    .max(TOOL_TEXT_MAX.short)
    .refine(Blank, { message: "can't be blank" })
    .describe("What to explore: a story's title or a part of the product."),
  details: z
    .string()
    .max(2000)
    .optional()
    .describe("The story's notes, criteria or Given/When/Then."),
  count: z.number().int().min(1).max(6).optional().describe("How many; default 3."),
});

async function suggestCharters(
  store: SessionStore,
  p: z.infer<typeof SuggestParams>
): Promise<Out> {
  const past = (await store.sessions())
    .filter((s) => !isExampleId(s.id))
    .slice(0, 20)
    .map((s) => charterSentence(s.charter));
  return {
    charters: chartersByLenses({
      target: p.target,
      details: p.details ?? "",
      past,
      count: p.count ?? 3,
    }),
  };
}

registry.register({
  id: "tool.test_sessions.suggest_charters",
  toolId: "tool.test_sessions",
  name: "suggest_charters",
  category: "read",
  description:
    "Suggest charters for exploratory test sessions, as Suggest charters without AI does: one per Given/When/Then row in the details, then ten lenses (limits, odd input, interruptions, roles, lots of data, devices, keyboard and screen reader, slow network, dates and time zones, repeats) ranked by the words in the target and details, skipping lenses past sessions used. Only suggests: confirm with the user, then use plan_session. Params: target, details?, count? (1–6). Returns {charters: {target, using, toLearn, minutes, why}[]}.",
  paramsSchema: SuggestParams,
  handler: async (p) => suggestCharters(browserStore, p),
  mcpHandler: async (p, ctx) => suggestCharters(serverStore(ctx.userId), p),
});
