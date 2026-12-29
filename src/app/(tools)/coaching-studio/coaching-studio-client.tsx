"use client";

/**
 * Coaching Studio: hold coaching talks and get better at them, in four
 * tabs.
 * - Sessions: walk a GROW, OSKAR or Clean Language talk step by step, with
 *   someone you coach or about your own situation (where Talk it through
 *   joins).
 * - Practise: rehearse a hard conversation (loaded on first use).
 * - Agreements: agree how you'll work with one person you coach.
 * - Stances: where your time goes across the Scrum Master stances (loaded
 *   on first use).
 * A tab stays mounted, hidden, once it has been shown: a half-filled form
 * survives a look at another tab, and a tab switch never ends a team round.
 *
 * Records live in the workspace (coachingSessions, coachingAgreements,
 * stanceReadings, practicePlans), read through lib/coaching's readers.
 * Store writes stamp nothing: changes to the words stamp `updatedAt` here.
 * Deletes have Undo. Example records carry example ids: Clear example
 * removes them, they are never sent, and changes to them aren't logged.
 * `?session=<id>`, `?agreement=<id>`, `?practice=<id>` and `?tab=` open
 * one, then leave the address.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChartPie, Drama, Handshake, MessagesSquare, Plus, Sprout } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { InkTick } from "@/components/ink/ink-tick";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParams } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import {
  ExampleNotice,
  LoadExampleButton,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { useKeptTabs } from "@/hooks/use-kept-tabs";
import { modelName } from "@/lib/coaching/models";
import {
  COACHING_TOO_BIG,
  EMPTY_AGREEMENT,
  EMPTY_SESSION,
  blankAgreement,
  blankSession,
  dayLabel,
  fitsRow,
  newAgreementId,
  newSessionId,
  partiesFrom,
  readAgreements,
  readSessions,
  sessionWho,
  shortText,
  type AgreementDraft,
  type AgreementValues,
  type SessionDraft,
  type SessionValues,
} from "@/lib/coaching/model";
import { readPracticePlans, readStanceReadings } from "@/lib/coaching/rows";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AGREEMENT_ART, MODEL_ART } from "@/lib/ink/drawings/options/coaching-studio";
import type { InkDrawing } from "@/lib/ink/types";
import { AMR_CHARTER } from "@/lib/mascot/pictures/charter";
import { AMR_LOW_MOOD } from "@/lib/mascot/pictures/low-mood";
import { COACHING_RECORDS_NOTICE } from "@/lib/site/coaching-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  CoachingAgreement,
  CoachingSession,
  PracticePlan,
  StanceReading,
} from "@/lib/stores/workspace-types";
import { findRosterMember, useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { AgreementForm } from "./agreement-form";
import { AgreementView } from "./agreement-view";
import type { AgreementHandle, CoachingLog, RecordHandle, SessionHandle } from "./coaching-handle";
import { agreementToMarkdown, coachingStudioToMarkdown, sessionToMarkdown } from "./markdown";
import { SessionForm } from "./session-form";
import { SessionView } from "./session-view";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "coaching-studio";
const NONE: readonly unknown[] = [];

/** The tabs, in order. */
export const COACHING_TABS = ["sessions", "practise", "agreements", "stances"] as const;
export type CoachingTab = (typeof COACHING_TABS)[number];
const isTab = (v: string | null): v is CoachingTab =>
  v !== null && (COACHING_TABS as readonly string[]).includes(v);

const loadingTab = () => (
  <p role="status" className="text-sm text-sub">
    Loading…
  </p>
);
/** Practise and Stances load the first time they show. */
const PractiseTabLazy = dynamic(
  part(() => import("./practise-tab").then((m) => m.PractiseTab)),
  {
    ssr: false,
    loading: loadingTab,
  }
);
const StancesTabLazy = dynamic(
  part(() => import("./stances-tab").then((m) => m.StancesTab)),
  {
    ssr: false,
    loading: loadingTab,
  }
);

/**
 * One of the four tabs: 44 px on touch, the selected one outlined in the
 * accent and bold, which a high-contrast theme still shows. Two by two on
 * a phone, so "Agreements" never clips.
 */
const COACHING_TAB =
  "min-w-0 gap-1 border border-transparent px-1.5 text-sub pointer-coarse:min-h-11 @lg:gap-1.5 @lg:px-3 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Whether anything is typed or picked in a new form: opening a saved record leaves that form open. */
const begun = <D extends object>(typed: { current: D | null }, empty: D) =>
  typed.current !== null && JSON.stringify(typed.current) !== JSON.stringify(empty);

/** Newest day first, then newest made. */
const byNewest =
  <T extends { createdAt: string }>(day: (x: T) => string) =>
  (a: T, b: T) =>
    day(b).localeCompare(day(a)) || b.createdAt.localeCompare(a.createdAt);

/** A list button for a record, outlined while it is the one shown. */
function RecordButton({
  current,
  title,
  detail,
  art,
  done = false,
  onClick,
}: {
  current: boolean;
  title: string;
  detail: string;
  /** What kind it is; its words say the same. */
  art: InkDrawing;
  done?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={current ? "true" : undefined}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        current ? "border-accent bg-accent/10" : "border-border bg-card hover:border-accent/40"
      )}
    >
      <span className="ink-slot relative mt-0.5 h-8 w-8 shrink-0" aria-hidden="true">
        <InkArt drawing={art} still className="h-full w-full" />
        {done && <InkTick still className="absolute -bottom-1.5 -right-1.5 h-5 w-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium text-text">{title}</span>
        <span className="block text-xs text-sub">{detail}</span>
      </span>
    </button>
  );
}

export function CoachingStudioClient() {
  const hydrated = useWorkspaceHydrated();
  const rawSessions = useWorkspaceStore((s) => s.coachingSessions) ?? NONE;
  const rawAgreements = useWorkspaceStore((s) => s.coachingAgreements) ?? NONE;
  const rawReadings = useWorkspaceStore((s) => s.stanceReadings) ?? NONE;
  const rawPlans = useWorkspaceStore((s) => s.practicePlans) ?? NONE;
  const sessions = useMemo(
    () => readSessions(rawSessions).sort(byNewest((s) => s.date)),
    [rawSessions]
  );
  const agreements = useMemo(
    () => readAgreements(rawAgreements).sort(byNewest((a) => a.createdAt)),
    [rawAgreements]
  );
  const readings = useMemo(() => readStanceReadings(rawReadings), [rawReadings]);
  const plans = useMemo(() => readPracticePlans(rawPlans), [rawPlans]);
  const roster = useTeamRoster();
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [tab, setTab] = useState<CoachingTab>("sessions");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [agreementId, setAgreementId] = useState<string | null>(null);
  const [practiceId, setPracticeId] = useState<string | null>(null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [creatingAgreement, setCreatingAgreement] = useState(false);
  const sessionTyped = useRef<SessionDraft | null>(null);
  const agreementTyped = useRef<AgreementDraft | null>(null);
  const kept = useKeptTabs(tab);

  const sessionHeading = useRef<HTMLSpanElement>(null);
  const agreementHeading = useRef<HTMLSpanElement>(null);
  const newSessionRef = useRef<HTMLDivElement>(null);
  const newAgreementRef = useRef<HTMLDivElement>(null);
  // Cancel takes the form away: back to the button that opened it.
  const newSessionButton = useRef<HTMLButtonElement>(null);
  const newAgreementButton = useRef<HTMLButtonElement>(null);
  const focus = useRef<"session" | "agreement" | "new-session" | "new-agreement" | null>(null);

  const session = sessions.find((s) => s.id === sessionId) ?? sessions[0] ?? null;
  const agreement = agreements.find((a) => a.id === agreementId) ?? agreements[0] ?? null;
  // Pin what shows: a change elsewhere (Amr's verb, another tab) re-sorts the lists.
  if (hydrated && session && session.id !== sessionId) setSessionId(session.id);
  if (hydrated && agreement && agreement.id !== agreementId) setAgreementId(agreement.id);
  const hasExample =
    sessions.some((s) => isExampleId(s.id)) ||
    agreements.some((a) => isExampleId(a.id)) ||
    readings.some((r) => isExampleId(r.id)) ||
    plans.some((p) => isExampleId(p.id));

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const first = (el: HTMLElement | null) =>
      el?.querySelector<HTMLElement>("button, input, textarea, select") ?? null;
    const target =
      want === "session"
        ? (sessionHeading.current ?? first(newSessionRef.current))
        : want === "agreement"
          ? (agreementHeading.current ?? first(newAgreementRef.current))
          : want === "new-session"
            ? first(newSessionRef.current)
            : first(newAgreementRef.current);
    target?.focus();
  });

  const openFromUrl = useCallback((params: URLSearchParams) => {
    const names = ["session", "agreement", "practice", "tab"].filter((n) => params.has(n));
    if (names.length === 0) return;
    const sid = params.get("session");
    const aid = params.get("agreement");
    const pid = params.get("practice");
    const t = params.get("tab");
    dropSearchParams(names);
    if (sid) {
      setTab("sessions");
      setSessionId(sid);
      setCreatingSession((open) => open && begun(sessionTyped, EMPTY_SESSION));
      focus.current = "session";
    } else if (aid) {
      setTab("agreements");
      setAgreementId(aid);
      setCreatingAgreement((open) => open && begun(agreementTyped, EMPTY_AGREEMENT));
      focus.current = "agreement";
    } else if (pid) {
      setTab("practise");
      setPracticeId(pid);
    } else if (isTab(t)) {
      setTab(t);
    }
  }, []);

  /** Log a change unless it's to an example. */
  const logFor = useCallback(
    (id: string): CoachingLog =>
      (action, payload) => {
        if (!isExampleId(id)) log(action, payload);
      },
    [log]
  );
  const pageLog = useCallback<CoachingLog>((action, payload) => log(action, payload), [log]);

  function handleFor<T extends { id: string }>(
    record: T,
    find: () => T | null,
    put: (row: T) => void
  ): RecordHandle<T> {
    return {
      record,
      example: isExampleId(record.id),
      read: find,
      write: (fn) => {
        const cur = find();
        if (!cur) return { ok: false, message: "This record isn't here any more." };
        const next = fn(cur, nowIso());
        if (!next || next === cur) return { ok: false, message: null };
        if (!fitsRow(next)) return { ok: false, message: COACHING_TOO_BIG };
        put(next);
        return { ok: true, record: next };
      },
      log: logFor(record.id),
    };
  }

  const sessionHandle = (s: CoachingSession): SessionHandle =>
    handleFor(
      s,
      () => readSessions((ws().coachingSessions ?? []).filter((x) => x.id === s.id))[0] ?? null,
      (row) => ws().upsertCoachingSession(row)
    );
  const agreementHandle = (a: CoachingAgreement): AgreementHandle =>
    handleFor(
      a,
      () => readAgreements((ws().coachingAgreements ?? []).filter((x) => x.id === a.id))[0] ?? null,
      (row) => ws().upsertCoachingAgreement(row)
    );

  /** A real team member by name (examples aren't the team). */
  const memberIdOf = (name: string) => {
    const m = findRosterMember(roster, name);
    return m && !isExampleId(m.id) ? m.id : undefined;
  };

  const startSession = (values: SessionValues) => {
    const s = blankSession({
      id: newSessionId(),
      ...values,
      ...(values.who ? { whoMemberId: memberIdOf(values.who) } : {}),
      date: values.date ?? todayLocalISO(),
      now: nowIso(),
    });
    ws().upsertCoachingSession(s);
    log(COACHING_STUDIO_ACTIONS.SESSION_STARTED, { sessionId: s.id, model: s.model, self: s.self });
    setCreatingSession(false);
    setSessionId(s.id);
    focus.current = "session";
    announce(`Started a ${modelName(s.model)} session.`);
  };

  const startAgreement = (values: AgreementValues) => {
    const a = blankAgreement({
      id: newAgreementId(),
      title: values.title,
      parties: partiesFrom(values, memberIdOf),
      now: nowIso(),
    });
    ws().upsertCoachingAgreement(a);
    log(COACHING_STUDIO_ACTIONS.AGREEMENT_CREATED, {
      agreementId: a.id,
      threeWay: a.parties.some((p) => p.role === "sponsor"),
    });
    setCreatingAgreement(false);
    setAgreementId(a.id);
    focus.current = "agreement";
    announce("Started the agreement.");
  };

  const removeSession = (s: CoachingSession) => {
    const at = sessions.findIndex((x) => x.id === s.id);
    const neighbour = sessions[at + 1] ?? sessions[at - 1];
    const saved = (ws().coachingSessions ?? []).find((x) => x.id === s.id) ?? s;
    undoable({
      id: `coaching-session-removed-${s.id}`,
      label: `Deleted “${shortText(s.title, 40) || "the session"}”`,
      apply: () => {
        ws().removeCoachingSession(s.id);
        if (!isExampleId(s.id)) log(COACHING_STUDIO_ACTIONS.SESSION_REMOVED, { sessionId: s.id });
      },
      revert: () => {
        if (!(ws().coachingSessions ?? []).some((x) => x.id === s.id))
          ws().upsertCoachingSession(saved);
        setSessionId(s.id);
      },
    });
    setSessionId(neighbour?.id ?? null);
    if (!neighbour) setCreatingSession(false);
    focus.current = neighbour ? "session" : "new-session";
  };

  const removeAgreement = (a: CoachingAgreement) => {
    const at = agreements.findIndex((x) => x.id === a.id);
    const neighbour = agreements[at + 1] ?? agreements[at - 1];
    const saved = (ws().coachingAgreements ?? []).find((x) => x.id === a.id) ?? a;
    undoable({
      id: `coaching-agreement-removed-${a.id}`,
      label: `Deleted “${shortText(a.title, 40) || "the agreement"}”`,
      apply: () => {
        ws().removeCoachingAgreement(a.id);
        if (!isExampleId(a.id))
          log(COACHING_STUDIO_ACTIONS.AGREEMENT_REMOVED, { agreementId: a.id });
      },
      revert: () => {
        if (!(ws().coachingAgreements ?? []).some((x) => x.id === a.id)) {
          ws().upsertCoachingAgreement(saved);
        }
        setAgreementId(a.id);
      },
    });
    setAgreementId(neighbour?.id ?? null);
    focus.current = neighbour ? "agreement" : "new-agreement";
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void import("./example").then(({ buildExample }) => {
      const ex = buildExample();
      const w = ws();
      for (const s of ex.sessions) w.upsertCoachingSession(s);
      for (const a of ex.agreements) w.upsertCoachingAgreement(a);
      for (const r of ex.readings) w.upsertStanceReading(r);
      for (const p of ex.plans) w.upsertPracticePlan(p);
      // What is typed in a new form moves up beside the example.
      setCreatingSession(begun(sessionTyped, EMPTY_SESSION));
      setCreatingAgreement(begun(agreementTyped, EMPTY_AGREEMENT));
      setSessionId(ex.sessions[0]?.id ?? null);
      setAgreementId(ex.agreements[0]?.id ?? null);
      announce("Loaded the example.");
    }, cantLoad("the example"));

  const clearExample = () => {
    let removed = {
      sessions: [] as CoachingSession[],
      agreements: [] as CoachingAgreement[],
      readings: [] as StanceReading[],
      plans: [] as PracticePlan[],
    };
    undoable({
      id: "coaching-example-cleared",
      label: "Cleared the example",
      apply: () => {
        const w = ws();
        removed = {
          sessions: (w.coachingSessions ?? []).filter((x) => isExampleId(x.id)),
          agreements: (w.coachingAgreements ?? []).filter((x) => isExampleId(x.id)),
          readings: (w.stanceReadings ?? []).filter((x) => isExampleId(x.id)),
          plans: (w.practicePlans ?? []).filter((x) => isExampleId(x.id)),
        };
        for (const x of removed.sessions) w.removeCoachingSession(x.id);
        for (const x of removed.agreements) w.removeCoachingAgreement(x.id);
        for (const x of removed.readings) w.removeStanceReading(x.id);
        for (const x of removed.plans) w.removePracticePlan(x.id);
      },
      revert: () => {
        const w = ws();
        const has = (list: readonly { id: string }[] | undefined, id: string) =>
          (list ?? []).some((x) => x.id === id);
        for (const x of removed.sessions)
          if (!has(w.coachingSessions, x.id)) w.upsertCoachingSession(x);
        for (const x of removed.agreements) {
          if (!has(w.coachingAgreements, x.id)) w.upsertCoachingAgreement(x);
        }
        for (const x of removed.readings)
          if (!has(w.stanceReadings, x.id)) w.upsertStanceReading(x);
        for (const x of removed.plans) if (!has(w.practicePlans, x.id)) w.upsertPracticePlan(x);
      },
    });
    focusAfterClearingExample();
  };

  const showAgreement = (id: string) => {
    setTab("agreements");
    setAgreementId(id);
    setCreatingAgreement((open) => open && begun(agreementTyped, EMPTY_AGREEMENT));
    focus.current = "agreement";
  };

  const markdown =
    tab === "sessions" && session
      ? sessionToMarkdown(session)
      : tab === "agreements" && agreement
        ? agreementToMarkdown(agreement)
        : coachingStudioToMarkdown({ sessions, agreements, readings, plans });

  const realAgreements = agreements.filter((a) => !isExampleId(a.id));

  const newSessionCard = (
    <SectionCard title="New session" icon={Plus}>
      <div ref={newSessionRef}>
        <SessionForm
          typed={sessionTyped}
          agreements={realAgreements}
          onStart={startSession}
          onCancel={
            sessions.length > 0
              ? () => {
                  sessionTyped.current = null;
                  setCreatingSession(false);
                  focusSoon(() => newSessionButton.current);
                }
              : undefined
          }
        />
      </div>
    </SectionCard>
  );
  const newAgreementCard = (
    <SectionCard title="New agreement" icon={Plus}>
      <div ref={newAgreementRef}>
        <AgreementForm
          typed={agreementTyped}
          onStart={startAgreement}
          onCancel={
            agreements.length > 0
              ? () => {
                  agreementTyped.current = null;
                  setCreatingAgreement(false);
                  focusSoon(() => newAgreementButton.current);
                }
              : undefined
          }
        />
      </div>
    </SectionCard>
  );

  const sessionAgreement =
    session && !session.self && session.agreementId
      ? agreements.find((a) => a.id === session.agreementId)
      : undefined;

  return (
    <ToolPageWrapper
      toolId="coaching-studio"
      title="Coaching Studio"
      description="Hold coaching talks and get better at them."
      nextStep={{ preview: hasExample }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading your coaching…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {hasExample && <ExampleNotice onClear={clearExample} />}
          <Tabs value={tab} onValueChange={(v) => isTab(v) && setTab(v)}>
            <div className="@container">
              <TabsList className="grid h-auto w-full grid-cols-2 gap-1 border border-border bg-surface-deep @lg:grid-cols-4">
                <TabsTrigger value="sessions" className={COACHING_TAB}>
                  <MessagesSquare className="h-4 w-4" aria-hidden="true" />
                  Sessions
                </TabsTrigger>
                <TabsTrigger value="practise" className={COACHING_TAB}>
                  <Drama className="h-4 w-4" aria-hidden="true" />
                  Practise
                </TabsTrigger>
                <TabsTrigger value="agreements" className={COACHING_TAB}>
                  <Handshake className="h-4 w-4" aria-hidden="true" />
                  Agreements
                </TabsTrigger>
                <TabsTrigger value="stances" className={COACHING_TAB}>
                  <ChartPie className="h-4 w-4" aria-hidden="true" />
                  Stances
                </TabsTrigger>
              </TabsList>
            </div>
            <p className="mt-3 text-xs text-sub">{COACHING_RECORDS_NOTICE}</p>

            <TabsContent value="sessions" className="mt-4 space-y-4" {...kept("sessions")}>
              {sessions.length === 0 ? (
                <>
                  <EmptyState
                    picture={AMR_LOW_MOOD}
                    icon={Sprout}
                    action={
                      hasExample ? undefined : (
                        <LoadExampleButton onLoad={loadExample} className="mt-4" />
                      )
                    }
                  >
                    No coaching session yet. Start one below, or load an example.
                  </EmptyState>
                  {newSessionCard}
                </>
              ) : (
                <ListBeside>
                  <nav aria-label="Coaching sessions" className="space-y-2">
                    <ul className="space-y-1.5">
                      {sessions.map((s) => (
                        <li key={s.id}>
                          <RecordButton
                            current={session?.id === s.id}
                            title={s.title || `${modelName(s.model)} session`}
                            detail={[
                              modelName(s.model),
                              dayLabel(s.date),
                              s.status === "done" ? "Done" : "Open",
                              sessionWho(s),
                            ].join(" · ")}
                            art={MODEL_ART[s.model]}
                            done={s.status === "done"}
                            onClick={() => {
                              setCreatingSession(
                                (open) => open && begun(sessionTyped, EMPTY_SESSION)
                              );
                              setSessionId(s.id);
                              focus.current = "session";
                            }}
                          />
                        </li>
                      ))}
                    </ul>
                    {!creatingSession && (
                      <Button
                        ref={newSessionButton}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full gap-1.5"
                        onClick={() => {
                          setCreatingSession(true);
                          focus.current = "new-session";
                        }}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New session
                      </Button>
                    )}
                  </nav>
                  <div className="min-w-0 space-y-4">
                    {creatingSession && newSessionCard}
                    {session && (
                      <section
                        aria-labelledby={`${session.id}-heading`}
                        className="min-w-0 space-y-3"
                      >
                        <h2
                          id={`${session.id}-heading`}
                          className="flex items-start gap-2 text-lg font-semibold text-text"
                        >
                          <Sprout
                            className="mt-1 h-5 w-5 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                          <span
                            ref={sessionHeading}
                            tabIndex={-1}
                            className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {session.title || `${modelName(session.model)} session`}
                          </span>
                        </h2>
                        <SessionView
                          key={session.id}
                          handle={sessionHandle(session)}
                          today={today}
                          agreementTitle={sessionAgreement?.title}
                          onOpenAgreement={
                            sessionAgreement ? () => showAgreement(sessionAgreement.id) : undefined
                          }
                          onRemove={() => removeSession(session)}
                        />
                      </section>
                    )}
                  </div>
                </ListBeside>
              )}
            </TabsContent>

            <TabsContent value="practise" className="mt-4" {...kept("practise")}>
              <PractiseTabLazy
                openId={practiceId}
                onOpened={() => setPracticeId(null)}
                log={pageLog}
              />
            </TabsContent>

            <TabsContent value="agreements" className="mt-4 space-y-4" {...kept("agreements")}>
              {agreements.length === 0 ? (
                <>
                  <EmptyState
                    picture={AMR_CHARTER}
                    icon={Handshake}
                    action={
                      hasExample ? undefined : (
                        <LoadExampleButton onLoad={loadExample} className="mt-4" />
                      )
                    }
                  >
                    No coaching agreement yet. Start one below, or load an example.
                  </EmptyState>
                  {newAgreementCard}
                </>
              ) : (
                <ListBeside>
                  <nav aria-label="Coaching agreements" className="space-y-2">
                    <ul className="space-y-1.5">
                      {agreements.map((a) => (
                        <li key={a.id}>
                          <RecordButton
                            current={agreement?.id === a.id}
                            title={a.title || "Coaching agreement"}
                            detail={
                              a.status === "agreed"
                                ? "Agreed"
                                : a.status === "ended"
                                  ? "Ended"
                                  : "Draft"
                            }
                            art={AGREEMENT_ART[a.status]}
                            onClick={() => {
                              setCreatingAgreement(
                                (open) => open && begun(agreementTyped, EMPTY_AGREEMENT)
                              );
                              setAgreementId(a.id);
                              focus.current = "agreement";
                            }}
                          />
                        </li>
                      ))}
                    </ul>
                    {!creatingAgreement && (
                      <Button
                        ref={newAgreementButton}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full gap-1.5"
                        onClick={() => {
                          setCreatingAgreement(true);
                          focus.current = "new-agreement";
                        }}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New agreement
                      </Button>
                    )}
                  </nav>
                  <div className="min-w-0 space-y-4">
                    {creatingAgreement && newAgreementCard}
                    {agreement && (
                      <section
                        aria-labelledby={`${agreement.id}-heading`}
                        className="min-w-0 space-y-3"
                      >
                        <h2
                          id={`${agreement.id}-heading`}
                          className="flex items-start gap-2 text-lg font-semibold text-text"
                        >
                          <Handshake
                            className="mt-1 h-5 w-5 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                          <span
                            ref={agreementHeading}
                            tabIndex={-1}
                            className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {agreement.title || "Coaching agreement"}
                          </span>
                        </h2>
                        <AgreementView
                          key={agreement.id}
                          handle={agreementHandle(agreement)}
                          today={today}
                          onRemove={() => removeAgreement(agreement)}
                        />
                      </section>
                    )}
                  </div>
                </ListBeside>
              )}
            </TabsContent>

            <TabsContent value="stances" className="mt-4" {...kept("stances")}>
              <StancesTabLazy log={pageLog} />
            </TabsContent>
          </Tabs>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <ExportButton filename="coaching-studio" markdown={markdown} clipboardText={markdown} />
          </div>
        </div>
      )}
    </ToolPageWrapper>
  );
}
