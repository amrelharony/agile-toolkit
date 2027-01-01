"use client";

/**
 * Test Sessions: exploratory testing in timed sessions. Plan one from a
 * charter (what to look at, using what, to learn what), start it to claim
 * the docked timer, note what you find in one line each (a note, a bug, a
 * question or an idea, stamped with its minutes in), end it, then debrief:
 * how much was covered, where the time went and what's next. Bug notes go to
 * Bug Triage, one at a time or all together with one Undo; a question or an
 * idea becomes the next session's charter. Amr, or the ten lenses without
 * AI, suggests charters.
 *
 * Everything lives in workspace.testSessions, which the agent verbs and the
 * next step read too. One session runs at a time, because the dock holds one
 * clock; the running session is found from its status, never the URL. The
 * example's sessions live in the workspace with example ids, never claim
 * the dock and never send.
 */

import { useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { CalendarClock, CheckCircle2, ScanEye, Timer } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrBeside } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { useToday } from "@/hooks/use-today";
import type { CharterSuggestion } from "@/lib/ai/tasks/test-sessions.lite";
import { generateTestSessionsPrompts } from "@/lib/ai-prompts/test-sessions";
import { cheer } from "@/lib/celebrate/cheer";
import { sendHandoffBatch, type HandoffLinkStore } from "@/lib/handoffs/send";
import { TEST_SESSIONS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_MAGNIFIER } from "@/lib/mascot/pictures/magnifier";
import { AMR_NO_MATCH_SEARCH } from "@/lib/mascot/pictures/no-match-search";
import { useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  BugReport,
  Story,
  TestNoteKind,
  TestSession,
  TestSessionNote,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import type { DockedTimer } from "@/lib/timer/dock-timer";
import { editedOver } from "@/lib/utils/edited-over";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { undoNote } from "@/lib/utils/undo-note";
import { sameJson } from "@/lib/sync/merge-changes";
import {
  NOTE_KIND_LABEL,
  bugLinkOf,
  canAddNote,
  charterSentence,
  followUpFrom,
  minutesInText,
  minutesRan,
  nearestLength,
  newNote,
  newSession,
  noteToBug,
  pastAreas,
  readSessions,
  runningSession,
  type CharterDraft,
  type CharterValues,
} from "@/lib/test-sessions/model";
import { buildExample } from "./example";
import { sessionsCsv, toMarkdown } from "./markdown";
import { PlanForm } from "./plan-form";
import { SessionCard, type DebriefValues, type SessionActions } from "./session-card";
import {
  currentSessions,
  findSession,
  patchNote,
  patchSession,
  removeSession,
  saveSession,
} from "./store";
import {
  claimSessionTimer,
  closeRunOutDock,
  dockBusyText,
  hasRunOut,
  secondsLeft,
  startSessionTimer,
  stopSessionTimer,
} from "./timer";

export const TOOL_ID = "test-sessions";

const NO_BUGS: BugReport[] = [];
/** The stories a session can test: in progress, in review or done in the sprint. */
const TESTABLE: ReadonlySet<Story["status"]> = new Set<Story["status"]>([
  "in_progress",
  "review",
  "done",
]);

const nowIso = () => new Date().toISOString();
const short = (t: string, max = 40) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/** Why Start (or Restart) can't claim the dock, and the run-out timer the card can close. */
const dockProblem = (id: string, holder: DockedTimer) => ({
  id,
  text: dockBusyText(holder),
  ...(hasRunOut(holder) ? { runOut: holder.label } : {}),
});

/** Only an untouched plan belongs to the original Undo. */
function undoPlans(plans: readonly TestSession[]) {
  let kept = 0;
  for (const plan of plans) {
    const current = findSession(plan.id);
    if (!current) continue;
    if (sameJson(plan, current)) removeSession(plan.id);
    else kept++;
  }
  if (kept) undoNote(`Kept ${kept} ${kept === 1 ? "session" : "sessions"} changed since planning.`);
}

export function TestSessionsClient() {
  const hydrated = useWorkspaceHydrated();
  const raw = useWorkspaceStore((s) => s.testSessions);
  const bugs = useWorkspaceStore((s) => s.bugReports) ?? NO_BUGS;
  const allStories = useWorkspaceStore((s) => s.stories);
  const { selected: sprint } = useSelectedSprint();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const today = useToday();
  // runOut: the label of another page's timer that has run out, which the card offers to close.
  const [problem, setProblem] = useState<{ id: string; text: string; runOut?: string } | null>(
    null
  );
  const [focusId, setFocusId] = useState<string | null>(null);
  const planRef = useRef<HTMLInputElement>(null);
  const headings = useRef(new Map<string, HTMLHeadingElement>());

  const sessions = useMemo(() => readSessions(raw), [raw]);
  const running = sessions.filter((s) => s.status === "running");
  const planned = sessions.filter((s) => s.status === "planned");
  const done = sessions.filter((s) => s.status === "done");
  const own = useMemo(() => sessions.filter((s) => !isExampleId(s.id)), [sessions]);
  const counted = own.length > 0 ? own : sessions;
  const hasExample = hasExampleItems(sessions);
  const exampleOnly = sessions.length > 0 && own.length === 0;
  /** A ?session= link (or a bug's "From test sessions") names a session that is gone. */
  const focusMissing = Boolean(focusId) && !sessions.some((s) => s.id === focusId);
  const stories = useMemo(
    () =>
      sprint ? allStories.filter((s) => s.sprintId === sprint.id && TESTABLE.has(s.status)) : [],
    [allStories, sprint]
  );
  const storyTitles = useMemo(() => new Map(allStories.map((s) => [s.id, s.title])), [allStories]);
  const areas = useMemo(() => pastAreas(sessions), [sessions]);
  const past = useMemo(() => own.slice(0, 20).map((s) => charterSentence(s.charter)), [own]);

  const markdown = useMemo(
    () => toMarkdown({ sessions: counted, stories: allStories, bugs, today }),
    [counted, allStories, bugs, today]
  );
  const csv = useMemo(() => sessionsCsv(counted), [counted]);
  const promptConfig = useMemo(
    () => ({ toolName: "Test Sessions", prompts: generateTestSessionsPrompts(counted) }),
    [counted]
  );

  /* ── Changes ──────────────────────────────────────────────────────── */

  // The example's sessions aren't the team's history.
  const record = (s: Pick<TestSession, "id">, action: string, payload: Record<string, unknown>) => {
    if (!isExampleId(s.id)) log(action, payload);
  };

  const focusSession = (id: string) => {
    setFocusId(id);
    requestAnimationFrame(() => headings.current.get(id)?.focus());
  };

  const plan = (values: CharterValues) => {
    const s = saveSession(newSession(values, `tsess_${nanoid(8)}`, nowIso()));
    record(s, TEST_SESSIONS_ACTIONS.SESSION_PLANNED, {
      sessionId: s.id,
      minutes: s.minutes,
      ...(s.storyId ? { storyId: s.storyId } : {}),
    });
    announce(`Planned “${short(s.charter.target)}”.`);
    planRef.current?.focus();
  };

  /**
   * Accepted charters (one, or every one left with Plan all): a planned
   * session each, with what the form holds, under one Undo for them all.
   */
  const acceptCharters = (cs: readonly CharterSuggestion[], draft: CharterDraft) => {
    if (cs.length === 0) return;
    const line = (v: string) => v.replace(/\s+/g, " ").trim();
    const sessions = cs.map((c) =>
      newSession(
        {
          charter: { target: line(c.target), using: line(c.using), toLearn: c.toLearn.trim() },
          minutes: nearestLength(c.minutes),
          ...(line(draft.tester) ? { tester: line(draft.tester) } : {}),
          ...(draft.storyId ? { storyId: draft.storyId } : {}),
          ...(line(draft.area) ? { area: line(draft.area) } : {}),
        },
        `tsess_${nanoid(8)}`,
        nowIso()
      )
    );
    undoable({
      label:
        sessions.length === 1
          ? `Planned “${short(sessions[0]!.charter.target)}”`
          : `Planned ${sessions.length} sessions`,
      kind: "success",
      apply: () => sessions.forEach((s) => saveSession(s)),
      revert: () => undoPlans(sessions),
    });
    for (const s of sessions)
      record(s, TEST_SESSIONS_ACTIONS.SESSION_PLANNED, {
        sessionId: s.id,
        minutes: s.minutes,
        source: "suggestion",
      });
  };

  const start = (session: TestSession) => {
    if (isExampleId(session.id)) return;
    const other = runningSession(readSessions(currentSessions()).filter((s) => !isExampleId(s.id)));
    if (other && other.id !== session.id) {
      setProblem({
        id: session.id,
        text: `End “${short(other.charter.target)}” first: one session runs at a time.`,
      });
      return;
    }
    const claimed = startSessionTimer(session);
    if (!claimed.ok) {
      setProblem(dockProblem(session.id, claimed.holder));
      return;
    }
    setProblem(null);
    patchSession(session.id, (s) => ({ ...s, status: "running", startedAt: nowIso() }));
    record(session, TEST_SESSIONS_ACTIONS.SESSION_STARTED, { sessionId: session.id });
    announce(
      `Started “${short(session.charter.target)}”: ${session.minutes} minutes on the timer.`
    );
    focusSession(session.id);
  };

  /** Put the session's timer back in the dock; false when another page holds it. */
  const restart = (session: TestSession): boolean => {
    const claimed = claimSessionTimer(session, secondsLeft(session));
    if (!claimed.ok) {
      setProblem(dockProblem(session.id, claimed.holder));
      return false;
    }
    setProblem(null);
    announce("The timer is back on.");
    return true;
  };

  const end: SessionActions["end"] = (session, typed) => {
    const endedAt = nowIso();
    // Typed but not added yet: people press End as time runs out. Stamped
    // with the end, so it still falls inside the session.
    const note = typed ? newNote(typed.kind, typed.text, `tnote_${nanoid(8)}`, endedAt) : null;
    let added = false;
    const ended = patchSession(session.id, (s) => {
      added = note !== null && canAddNote(s);
      const notes = note && added ? [...s.notes, note] : s.notes;
      return { ...s, notes, status: "done", endedAt };
    });
    if (!ended) return;
    if (!isExampleId(session.id)) stopSessionTimer();
    setProblem(null);
    if (note && added) {
      record(session, TEST_SESSIONS_ACTIONS.NOTE_ADDED, { sessionId: session.id, kind: note.kind });
    } else if (note) {
      toast.warning("The session was full, so what you were typing wasn't added", {
        description: note.text,
        // Long enough to copy: this is the only place the words still are.
        duration: 60_000,
      });
    }
    const s = findSession(session.id);
    record(session, TEST_SESSIONS_ACTIONS.SESSION_ENDED, {
      sessionId: session.id,
      minutes: s ? minutesRan(s) : null,
      notes: s?.notes.length ?? 0,
    });
    const typedToo =
      note && added
        ? ` The ${NOTE_KIND_LABEL[note.kind].toLowerCase()} you were typing is in.`
        : "";
    announce(`Ended “${short(session.charter.target)}”.${typedToo} Debrief it below.`);
    focusSession(session.id);
  };

  const addNote = (session: TestSession, kind: TestNoteKind, text: string) => {
    const note = newNote(kind, text, `tnote_${nanoid(8)}`, nowIso());
    if (!patchSession(session.id, (s) => ({ ...s, notes: [...s.notes, note] }))) return;
    record(session, TEST_SESSIONS_ACTIONS.NOTE_ADDED, { sessionId: session.id, kind });
    const when = minutesInText(note, session);
    announce(`${NOTE_KIND_LABEL[kind]} noted${when ? `, ${when}` : ""}.`);
  };

  const debrief = (session: TestSession, v: DebriefValues) => {
    const first = !findSession(session.id)?.coverage;
    const { split: _split, debrief: _debrief, ...rest } = session;
    void _split;
    void _debrief;
    const edited: TestSession = {
      ...rest,
      coverage: v.coverage,
      ...(v.split ? { split: v.split } : {}),
      ...(v.debrief ? { debrief: v.debrief } : {}),
    };
    // Only what the form changed: a debrief saved in another tab meanwhile keeps the rest.
    patchSession(session.id, (s) => editedOver(s, session, edited));
    if (first && !isExampleId(session.id)) {
      log(TEST_SESSIONS_ACTIONS.SESSION_DEBRIEFED, {
        sessionId: session.id,
        coverage: v.coverage,
        split: v.split,
      });
      cheer(TOOL_ID, "done");
    }
    announce("Debrief saved.");
    // The form, and its Save button with it, gives way to the debrief.
    headings.current.get(session.id)?.focus();
  };

  const remove = (session: TestSession) => {
    let snapshot: TestSession | null = null;
    const label = `Deleted “${short(session.charter.target)}”`;
    if (session.status === "running" && !isExampleId(session.id)) stopSessionTimer();
    undoable({
      label,
      apply: () => {
        snapshot = removeSession(session.id);
      },
      revert: () => {
        if (snapshot) saveSession(snapshot);
      },
    });
    record(session, TEST_SESSIONS_ACTIONS.SESSION_REMOVED, { sessionId: session.id });
    // A session deleted here isn't a link to one that's gone.
    setFocusId((id) => (id === session.id ? null : id));
    announce(label);
    planRef.current?.focus();
  };

  const followUp = (session: TestSession, note: TestSessionNote) => {
    // A follow-up of an example stays in the example.
    const prefix = isExampleId(session.id) ? "example-" : "";
    const s = newSession(
      {
        charter: followUpFrom(note, session),
        minutes: session.minutes,
        ...(session.tester ? { tester: session.tester } : {}),
        ...(session.storyId ? { storyId: session.storyId } : {}),
        ...(session.area ? { area: session.area } : {}),
      },
      `${prefix}tsess_${nanoid(8)}`,
      nowIso()
    );
    undoable({
      label: `Planned a follow-up: “${short(s.charter.target)}”`,
      kind: "success",
      apply: () => saveSession(s),
      revert: () => undoPlans([s]),
    });
    record(s, TEST_SESSIONS_ACTIONS.SESSION_PLANNED, {
      sessionId: s.id,
      minutes: s.minutes,
      source: "follow-up",
    });
  };

  const freshLinks = (session: TestSession, note: TestSessionNote) =>
    findSession(session.id)?.notes.find((n) => n.id === note.id)?.sentTo;

  const linkStore = (sessionId: string, noteId: string): HandoffLinkStore => ({
    getLinks: () => findSession(sessionId)?.notes.find((n) => n.id === noteId)?.sentTo,
    setLinks: (update) => {
      patchNote(sessionId, noteId, (n) => ({ ...n, sentTo: update(n.sentTo) }));
    },
  });

  /** "Send to…" on one bug note: the send logs bugs_sent once, its Undo nothing. */
  const noteLinks: SessionActions["noteLinks"] = (session, note, update) => {
    const before = bugLinkOf({ sentTo: freshLinks(session, note) });
    patchNote(session.id, note.id, (n) => ({ ...n, sentTo: update(n.sentTo) }));
    const after = bugLinkOf({ sentTo: freshLinks(session, note) });
    if (after && after.targetId !== before?.targetId) {
      record(session, TEST_SESSIONS_ACTIONS.BUGS_SENT, { sessionId: session.id, count: 1 });
    }
  };

  const sendAll = (session: TestSession, notes: TestSessionNote[]) => {
    if (isExampleId(session.id)) return;
    const sent = sendHandoffBatch(
      "bug",
      notes.map((n) => ({ src: noteToBug(n, session), links: linkStore(session.id, n.id) })),
      notes.length === 1
        ? "Logged the bug in Bug Triage"
        : `Logged ${notes.length} bugs in Bug Triage`
    );
    if (sent.length === 0) return;
    record(session, TEST_SESSIONS_ACTIONS.BUGS_SENT, { sessionId: session.id, count: sent.length });
    announce(
      sent.length === 1
        ? "Logged 1 bug in Bug Triage."
        : `Logged ${sent.length} bugs in Bug Triage.`
    );
    // With every bug sent, the button that sent them goes.
    headings.current.get(session.id)?.focus();
  };

  /**
   * Close another page's timer that has run out, then start (or restart) as
   * asked. Its button goes either way, so focus goes to the session, as
   * Start does.
   */
  const closeRunOut = (session: TestSession) => {
    closeRunOutDock();
    if (session.status !== "running") return start(session);
    if (restart(session)) focusSession(session.id);
  };

  const actions: SessionActions = {
    start,
    restart,
    closeRunOut,
    end,
    addNote,
    debrief,
    remove,
    followUp,
    sendAll,
    noteLinks,
    freshLinks,
  };

  // Loading is offered on an empty page only, and neither it nor its
  // clearing is logged: the example isn't the team's work.
  const loadExample = () => buildExample(new Date()).forEach(saveSession);
  const clearExample = () => {
    let removed: TestSession[] = [];
    undoable({
      label: "Cleared the example",
      apply: () => {
        removed = currentSessions()
          .filter((s) => isExampleId(s.id))
          .map((s) => removeSession(s.id))
          .filter((s): s is TestSession => s !== null);
      },
      revert: () => removed.forEach(saveSession),
    });
    setFocusId((id) => (id && isExampleId(id) ? null : id));
    planRef.current?.focus();
  };

  const card = (s: TestSession) => (
    <SessionCard
      key={s.id}
      session={s}
      storyTitle={s.storyId ? storyTitles.get(s.storyId) : undefined}
      bugs={bugs}
      actions={actions}
      startProblem={problem?.id === s.id ? problem.text : null}
      runOutTimer={problem?.id === s.id ? (problem.runOut ?? null) : null}
      highlighted={focusId === s.id}
      headingRef={(el) => {
        if (el) headings.current.set(s.id, el);
        else headings.current.delete(s.id);
      }}
    />
  );

  return (
    <ToolPageWrapper
      toolId="test-sessions"
      title="Test Sessions"
      description="Explore in timed sessions from a charter, note what you find, then debrief."
      nextStep={{ preview: hasExample }}
    >
      <OnSearchParams
        onChange={(q) => {
          const id = q.get("session");
          if (!id) return;
          focusSession(id);
          dropSearchParam("session");
        }}
      />
      {!hydrated ? (
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
        >
          Loading the sessions…
        </p>
      ) : (
        <div className="space-y-4">
          {focusMissing && (
            <AmrBeside
              picture={AMR_NO_MATCH_SEARCH}
              className="rounded-lg border border-border px-4 py-3"
            >
              <p role="status" className="text-sm text-sub">
                That session isn&apos;t here any more.{" "}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFocusId(null);
                    planRef.current?.focus();
                  }}
                >
                  Dismiss
                </Button>
              </p>
            </AmrBeside>
          )}

          {hasExample && (
            <div>
              <ExampleNotice onClear={clearExample} />
              <p className="-mt-2 text-xs text-sub">
                Example: three sessions on saved addresses at checkout. They never start the timer
                or send bugs{exampleOnly ? "" : ", and they aren't counted while you have your own"}
                .
              </p>
            </div>
          )}

          {sessions.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename={`test-sessions-${today}`}
                markdown={markdown}
                clipboardText={markdown}
                csvData={csv}
                jsonData={counted}
              />
            </div>
          )}

          {running.length > 0 && (
            <SectionCard title="Running now" icon={Timer}>
              <div className="space-y-3">{running.map(card)}</div>
            </SectionCard>
          )}

          <SectionCard title="Plan a session" icon={ScanEye}>
            <PlanForm
              ref={planRef}
              stories={stories}
              areas={areas}
              past={past}
              onSave={plan}
              onAccept={acceptCharters}
              offerAddToRoster={!exampleOnly}
            />
          </SectionCard>

          {sessions.length === 0 ? (
            <EmptyState
              picture={AMR_MAGNIFIER}
              icon={ScanEye}
              action={<LoadExampleButton onLoad={loadExample} />}
            >
              No sessions yet. Plan one above from a charter: what to look at, using what, and what
              you want to learn. Then start it and note what you find.
            </EmptyState>
          ) : (
            <>
              {planned.length > 0 && (
                <SectionCard title={`Planned (${planned.length})`} icon={CalendarClock}>
                  <div className="space-y-3">{planned.map(card)}</div>
                </SectionCard>
              )}
              {done.length > 0 && (
                <SectionCard title={`Done (${done.length})`} icon={CheckCircle2}>
                  <div className="space-y-3">{done.map(card)}</div>
                </SectionCard>
              )}
            </>
          )}
        </div>
      )}
    </ToolPageWrapper>
  );
}
