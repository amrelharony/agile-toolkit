"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, Radio, ScanHeart } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import {
  InstrumentPicker,
  LIVE_PICKER_REASON,
  useLoadedInstruments,
} from "@/components/assessments/instrument-picker";
import { AssessmentRunPanel } from "@/components/assessments/run-panel";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { usePresentation } from "@/components/presentation/presentation-mode";
import { useClientToday } from "@/hooks/use-client-today";
import { generateTeamAssessmentPrompts } from "@/lib/ai-prompts/team-assessments";
import {
  defaultRoundName,
  minNFor,
  newAssessmentRoundId,
  type AssessmentRoundDraft,
} from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { cheer } from "@/lib/celebrate/cheer";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  TEAM_ASSESSMENT_HONESTY_LINE,
  teamAssessmentRoomNote,
} from "@/lib/site/assessment-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ENTITY_ROW_MAX_BYTES, type AssessmentRound } from "@/lib/stores/workspace-types";
import {
  TEAM_ASSESSMENTS_TOOL,
  TEAM_CHECK_ORDER,
  checkAudience,
  isTeamCheck,
  type TeamCheckId,
} from "@/lib/team-assessments/checks";
import {
  linkTargetsOf,
  liveRoutes,
  previousRound,
  readTeamRounds,
  teamRoundProblem,
} from "@/lib/team-assessments/rounds";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { hasExampleItems, isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { RoundDetailsForm, validateRoundDetails, type RoundDetails } from "./details-form";
import { markdownFilename, teamAssessmentMarkdown } from "./markdown";
import { ResultsSection, TOO_BIG } from "./results-section";

const TITLE = "Team Assessments";
const DESCRIPTION =
  "Short team checks answered on phones or paper, totals only: teamwork, stage, culture, Zombie Scrum, fluency, AI and the Manifesto.";

/** Said beside Load an example while a round is open. */
export const LIVE_EXAMPLE_REASON = "End the live round first.";
/** Said while a link's check waits for the room to end. */
export const OPENS_AFTER_LIVE = "Opens after the live round.";
/** In place of the run panel while the example is loaded. */
export const EXAMPLE_GATE = "Clear the example to run a round with your team.";

const ws = () => useWorkspaceStore.getState();

/**
 * How a check runs, on its card: the ways, named as the run panel's buttons
 * are, and when results show.
 */
function waysLine(inst: AssessmentInstrument): string {
  const minN = minNFor(inst, TEAM_ASSESSMENTS_TOOL);
  const counts = inst.sensitive ? "Enter counts from paper" : "Enter counts";
  return `Run a live round, ${counts}, or Pass one phone round. Results wait for ${minN} answers.`;
}

/**
 * Team Assessments: short checks on how a team works, each built on a known
 * model and written in our own words, answered in a live round on phones,
 * as counts from paper, or on one phone passed round, and kept only as
 * totals per statement. Each round reads its own way (a verdict), compares
 * with an earlier one, and can be summed up with Ask Amr or without AI;
 * focus lines and the whole round go on to the retro.
 *
 * The room's check stays put: the picker, Load an example and a link's
 * check all wait while a round is live, and the run panel holds the check
 * it opened with, so nothing here ends a room under the host.
 */
export function TeamAssessmentsClient() {
  const hydrated = useWorkspaceHydrated();
  const raw = useWorkspaceStore((s) => s.assessmentRounds);
  const boards = useWorkspaceStore((s) => s.retroBoards);
  const impediments = useWorkspaceStore((s) => s.impediments);
  const allSprints = useWorkspaceStore((s) => s.sprints);
  const rounds = useMemo(() => readTeamRounds(raw), [raw]);
  const example = hasExampleItems(rounds);
  const sprints = useMemo(() => (allSprints ?? []).filter((s) => !isExampleId(s.id)), [allSprints]);
  const targets = useMemo(() => linkTargetsOf({ boards, impediments }), [boards, impediments]);
  const today = useClientToday();
  const presenting = usePresentation((s) => s.presenting);
  const { log: record } = useHistoryLogger(TEAM_ASSESSMENTS_TOOL);
  const log = useCallback(
    (action: string, payload: Record<string, unknown>) => record(action, payload),
    [record]
  );

  const loaded = useLoadedInstruments(TEAM_CHECK_ORDER);
  const byId = useMemo(
    () => new Map(loaded.instruments.map((i) => [i.id, i])),
    [loaded.instruments]
  );

  /* ── The check, the room and the details ───────────────────────────── */

  const [checkId, setCheckId] = useState<TeamCheckId | null>(null);
  const check = checkId ? (byId.get(checkId) ?? null) : null;
  const checkRef = useRef(check);
  checkRef.current = check;
  const [live, setLive] = useState<{ minN: number; unsaved: boolean } | null>(null);
  const [device, setDevice] = useState<{ unsaved: boolean } | null>(null);
  const busy = live !== null || device !== null;
  const endRoomRef: EndLiveRoomRef = useRef(null);
  // One room brings several onLiveChange calls: only the first after none is its start.
  const wasOpen = useRef(false);
  const onLiveChange = useCallback(
    (room: { minN: number; unsaved: boolean } | null) => {
      const opened = room !== null && !wasOpen.current;
      wasOpen.current = room !== null;
      setLive(room);
      const inst = checkRef.current;
      if (opened && inst) {
        log(TEAM_ASSESSMENTS_ACTIONS.ROUND_STARTED, {
          instrument: inst.id,
          audience: checkAudience(inst.id),
          items: inst.items.length,
        });
      }
    },
    [log]
  );

  const [details, setDetails] = useState<RoundDetails>({ name: "", date: "" });
  const detailsRef = useRef(details);
  detailsRef.current = details;

  const [shownId, setShownId] = useState<string | null>(null);
  const shown = rounds.find((r) => r.id === shownId) ?? rounds[rounds.length - 1] ?? null;
  const shownCheck = shown ? (byId.get(shown.instrumentId) ?? null) : null;

  /* ── Focus ─────────────────────────────────────────────────────────── */

  const runHeadingRef = useRef<HTMLSpanElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const [focusTo, setFocusTo] = useState<"run" | "picker" | "empty" | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    const el =
      focusTo === "run"
        ? runHeadingRef.current
        : focusTo === "picker"
          ? pickerRef.current
          : emptyRef.current;
    el?.focus();
    setFocusTo(null);
  }, [focusTo]);

  const pick = (id: string) => {
    if (!isTeamCheck(id) || busy) return;
    setCheckId(id);
    setFocusTo("run");
  };

  /* ── Links: ?instrument= opens a check (after any live round), ?round= a round ── */

  const [pendingCheck, setPendingCheck] = useState<TeamCheckId | null>(null);
  const [pendingRound, setPendingRound] = useState<string | null>(null);
  const onQuery = useCallback((q: URLSearchParams) => {
    const inst = q.get("instrument");
    if (inst !== null) {
      dropSearchParam("instrument");
      if (isTeamCheck(inst)) setPendingCheck(inst);
    }
    const round = q.get("round");
    if (round !== null) {
      dropSearchParam("round");
      setPendingRound(round);
    }
  }, []);
  useEffect(() => {
    if (!pendingCheck || busy) return;
    setCheckId(pendingCheck);
    setPendingCheck(null);
  }, [pendingCheck, busy]);
  useEffect(() => {
    if (!pendingRound || !hydrated) return;
    if (rounds.some((r) => r.id === pendingRound)) setShownId(pendingRound);
    setPendingRound(null);
  }, [pendingRound, hydrated, rounds]);

  /* ── Writes ────────────────────────────────────────────────────────── */

  const saveRound = (draft: AssessmentRoundDraft): (() => void) | false => {
    const day = todayLocalISO();
    const d = detailsRef.current;
    const checked = validateRoundDetails(
      { ...d, date: d.date || day },
      {
        today: day,
        defaultName: defaultRoundName(
          ws().assessmentRounds,
          TEAM_ASSESSMENTS_TOOL,
          draft.instrumentId
        ),
      }
    );
    if (!checked.ok) {
      const why = checked.errors.date ?? checked.errors.name ?? "Check the round's details.";
      toast.error(`${why} Nothing was saved.`);
      return false;
    }
    const now = new Date().toISOString();
    const row: AssessmentRound = {
      ...draft,
      id: newAssessmentRoundId(),
      toolId: TEAM_ASSESSMENTS_TOOL,
      name: checked.values.name,
      date: checked.values.date,
      ...(checked.values.sprintId ? { sprintId: checked.values.sprintId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    const problem = teamRoundProblem(row, day);
    if (problem) {
      toast.error(`${problem} Nothing was saved.`);
      return false;
    }
    if (jsonBytes(row) > ENTITY_ROW_MAX_BYTES) {
      toast.error(TOO_BIG);
      return false;
    }
    ws().upsertAssessmentRound(row);
    // Ids, counts and kinds only: never anyone's answers.
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_SAVED, {
      roundId: row.id,
      instrument: row.instrumentId,
      audience: row.audience,
      source: row.source,
      responses: row.responses,
    });
    cheer(TEAM_ASSESSMENTS_TOOL, "result");
    setShownId(row.id);
    // The next round is likely another sprint's: its name and sprint start blank again.
    setDetails((x) => ({ name: "", date: x.date }));
    return () => ws().removeAssessmentRound(row.id);
  };

  const loadExample = async () => {
    const { buildExample } = await import("./example");
    for (const r of buildExample(new Date())) ws().upsertAssessmentRound(r);
    setShownId(null);
  };

  const clearExample = () => {
    let removed: AssessmentRound[] = [];
    undoable({
      label: "Cleared the example",
      id: "team-assessments-example-cleared",
      apply: () => {
        // The engine's collection is shared: only this tool's example rounds go.
        removed = (ws().assessmentRounds ?? []).filter(
          (r) => isExampleId(r.id) && r.toolId === TEAM_ASSESSMENTS_TOOL
        );
        for (const r of removed) ws().removeAssessmentRound(r.id);
      },
      revert: () => {
        const kept = ws().assessmentRounds ?? [];
        for (const r of removed)
          if (!kept.some((x) => x.id === r.id)) ws().upsertAssessmentRound(r);
      },
    });
    const left = readTeamRounds(ws().assessmentRounds).length;
    setFocusTo(left > 0 ? "picker" : "empty");
  };

  /* ── What the shown round exports and prompts ──────────────────────── */

  const shownScore = useMemo(
    () => (shown && shownCheck ? scoreRound(shownCheck, shown) : null),
    [shown, shownCheck]
  );
  const markdown = useMemo(() => {
    if (!shown || !shownCheck || !shownScore) return "";
    const before = previousRound(shown, rounds);
    return teamAssessmentMarkdown(shown, {
      inst: shownCheck,
      score: shownScore,
      verdict: verdictLine(shownCheck, shownScore),
      compare: before ? scoreRound(shownCheck, before) : null,
      sent: liveRoutes(shown.sentTo, targets),
      focusSent: Object.fromEntries(
        (shown.summary?.focus ?? []).map((f) => [f.dimensionId, liveRoutes(f.sentTo, targets)])
      ),
    });
  }, [shown, shownCheck, shownScore, rounds, targets]);
  const prompts = useMemo(
    () =>
      shownCheck && shownScore
        ? generateTeamAssessmentPrompts({ instrument: shownCheck, score: shownScore })
        : [],
    [shownCheck, shownScore]
  );

  if (!hydrated) {
    return (
      <ToolPageWrapper toolId="team-assessments" title={TITLE} description={DESCRIPTION}>
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
        >
          Loading the checks…
        </p>
      </ToolPageWrapper>
    );
  }

  const roomMinN = check ? minNFor(check, TEAM_ASSESSMENTS_TOOL) : 0;

  return (
    <ToolPageWrapper toolId="team-assessments" title={TITLE} description={DESCRIPTION}>
      <OnSearchParams onChange={onQuery} />
      <p className="mb-4 text-sm text-sub">{TEAM_ASSESSMENT_HONESTY_LINE}</p>

      {(prompts.length > 0 || markdown) && (
        <ActionRow>
          {prompts.length > 0 && <AiPromptGenerator config={{ toolName: TITLE, prompts }} />}
          {shown && markdown && (
            <ExportButton filename={markdownFilename(shown)} markdown={markdown} />
          )}
        </ActionRow>
      )}

      {example && <ExampleNotice onClear={clearExample} />}

      <div className="min-w-0 space-y-6">
        {rounds.length === 0 && (
          <div ref={emptyRef} tabIndex={-1} className="outline-none">
            <EmptyState
              icon={ScanHeart}
              action={
                busy ? (
                  <div className="flex flex-col items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      aria-describedby="team-assessments-load-reason"
                    >
                      Load an example
                    </Button>
                    <p id="team-assessments-load-reason" className="text-xs text-sub">
                      {LIVE_EXAMPLE_REASON}
                    </p>
                  </div>
                ) : (
                  <LoadExampleButton onLoad={() => void loadExample()} />
                )
              }
            >
              No rounds yet. Choose a check below, or load an example.
            </EmptyState>
          </div>
        )}

        <SectionCard title="Choose a check" icon={ListChecks} contentClassName="space-y-3">
          {loaded.status === "failed" ? (
            <div className="flex flex-wrap items-center gap-2" role="alert">
              <p className="text-sm text-danger">Couldn&apos;t load the checks.</p>
              <Button type="button" size="sm" variant="outline" onClick={loaded.retry}>
                Try again
              </Button>
            </div>
          ) : loaded.status === "loading" ? (
            <p role="status" className="text-sm text-sub">
              Loading the checks…
            </p>
          ) : (
            <InstrumentPicker
              instruments={loaded.instruments}
              value={checkId}
              onPick={pick}
              disabledReason={busy ? LIVE_PICKER_REASON : null}
              details={(inst) => <p className="text-xs text-sub">{waysLine(inst)}</p>}
            />
          )}
          {pendingCheck && busy && (
            <p role="status" className="text-sm text-sub">
              {OPENS_AFTER_LIVE}
            </p>
          )}
        </SectionCard>

        <SectionCard
          title={
            <span ref={runHeadingRef} tabIndex={-1} className="outline-none">
              Run it
            </span>
          }
          icon={Radio}
          contentClassName="space-y-4"
        >
          {example && !busy ? (
            <p className="text-sm text-sub">{EXAMPLE_GATE}</p>
          ) : !check ? (
            <p className="text-sm text-sub">Choose a check above to run a round of it.</p>
          ) : (
            <>
              <p className="text-sm font-medium text-text">{check.name}</p>
              <RoundDetailsForm
                value={details}
                onChange={setDetails}
                today={today}
                defaultName={defaultRoundName(raw, TEAM_ASSESSMENTS_TOOL, check.id)}
                sprints={sprints}
              />
              <p className="text-sm text-sub">{teamAssessmentRoomNote(roomMinN)}</p>
              <AssessmentRunPanel
                tool="team-assessments"
                toolName={TITLE}
                instrument={check}
                audience={checkAudience(check.id)}
                ways={["room", "device"]}
                onSave={saveRound}
                onLiveChange={onLiveChange}
                onDeviceChange={setDevice}
                endRoomRef={endRoomRef}
              />
            </>
          )}
        </SectionCard>

        {shown && (
          <SectionCard title="Results" icon={ScanHeart} titleSize="lg" contentClassName="space-y-4">
            {shownCheck ? (
              <ResultsSection
                rounds={rounds}
                shown={shown}
                instrument={shownCheck}
                onShow={setShownId}
                today={today}
                presenting={presenting}
                log={log}
                pickerRef={pickerRef}
                onDeleted={(left) => setFocusTo(left > 0 ? "picker" : "empty")}
              />
            ) : (
              <p role="status" className="text-sm text-sub">
                Loading the check…
              </p>
            )}
          </SectionCard>
        )}
      </div>
    </ToolPageWrapper>
  );
}
