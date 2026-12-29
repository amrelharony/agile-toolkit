"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, Radio, ScanHeart } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrBeside } from "@/components/shared/amr-still";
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
  type AssessmentSaveMeta,
} from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { cheer } from "@/lib/celebrate/cheer";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  CONFLICT_CHECK_NOTE,
  TEAM_ASSESSMENT_HONESTY_LINE,
  teamAssessmentRoomNote,
} from "@/lib/site/assessment-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ENTITY_ROW_MAX_BYTES, type AssessmentRound } from "@/lib/stores/workspace-types";
import {
  CONFLICT_CHECK,
  STAKEHOLDER_CHECK,
  TEAM_ASSESSMENTS_TOOL,
  TEAM_ASSESSMENT_CHECKS,
  ZOMBIE_CHECK,
  checkAudience,
  isPickerCheck,
  isTeamCheck,
  type TeamCheckId,
} from "@/lib/team-assessments/checks";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/history/event-actions";
import { CHECK_PICTURES } from "@/lib/ink/drawings/options/team-assessments";
import { AMR_KEPT_PRIVATE } from "@/lib/mascot/pictures/kept-private";
import { AMR_TRAFFIC_LIGHT } from "@/lib/mascot/pictures/traffic-light";
import {
  defaultPartner,
  isConflictView,
  linkTargetsOf,
  liveRoutes,
  pairCandidates,
  pairIdFor,
  pairOf,
  pairProblem,
  previousRound,
  readTeamRounds,
  teamRoundProblem,
} from "@/lib/team-assessments/rounds";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cutText } from "@/lib/utils/cut-text";
import { hasExampleItems, isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import {
  ROUND_NAME_MAX,
  RoundDetailsForm,
  validateRoundDetails,
  type RoundDetails,
} from "./details-form";
import { JustYou } from "./just-you";
import { markdownFilename, teamAssessmentMarkdown } from "./markdown";
import { PairSection, pairScores } from "./pair-section";
import { PsychSafetyRow, psychSafetyNote, usePsychSafetyNear } from "./psych-safety-row";
import { ResultsSection, TOO_BIG, storedRound } from "./results-section";
import { NO_PAIR, WhoAnswersField, pairFromKey, pairKey, type WhoAnswers } from "./who-answers";
import { cantLoad } from "@/lib/utils/cant-load";

const TITLE = "Team Assessments";
const DESCRIPTION =
  "Short team checks answered on phones or paper, totals only: teamwork, stage, culture, Zombie Scrum, fluency, AI and the Manifesto.";

/** Said beside Load an example while a round is open. */
export const LIVE_EXAMPLE_REASON = "End the live round first.";
/** Said while a link's check waits for the room to end. */
export const OPENS_AFTER_LIVE = "Opens after the live round.";
/** In place of a team check's run panel while the example is loaded (never Levels of conflict's form). */
export const EXAMPLE_GATE = "Clear the example to run a round with your team.";
/** In place of a coach's own view (its form, or an open view) while presenting. */
export const HIDDEN_WHILE_PRESENTING = "Hidden while you present.";
/** Levels of conflict's line on its card, in place of the ways a team check runs. */
export const JUST_YOU_LINE = "Just you: answer it alone, then Save my answers.";

/** The Undo toast's id when a view is deleted. */
const VIEW_DELETED_TOAST_ID = "team-assessments-view-deleted";

const ws = () => useWorkspaceStore.getState();

/**
 * How a check runs, on its card: the ways, named as the run panel's buttons
 * are, and when results show; Levels of conflict is "Just you".
 */
function waysLine(inst: AssessmentInstrument): string {
  if (inst.id === CONFLICT_CHECK) return JUST_YOU_LINE;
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
 * P3.1b adds the Zombie Scrum check's stakeholders (Who answers, a pair
 * read side by side), Psych Safety's score beside Team dynamics, and
 * Levels of conflict: a coach's own views, answered alone, kept apart under
 * "Just you", never sent, summed up or shown while presenting.
 *
 * The room's check stays put: the picker, Who answers, Load an example and
 * a link's check all wait while a round is live, and the run panel holds
 * the check (and the pair) it opened with, so nothing here ends a room
 * under the host.
 */
export function TeamAssessmentsClient() {
  const hydrated = useWorkspaceHydrated();
  const raw = useWorkspaceStore((s) => s.assessmentRounds);
  const boards = useWorkspaceStore((s) => s.retroBoards);
  const impediments = useWorkspaceStore((s) => s.impediments);
  const allSprints = useWorkspaceStore((s) => s.sprints);
  const all = useMemo(() => readTeamRounds(raw), [raw]);
  // The team's and stakeholders' rounds; a coach's own conflict views apart.
  const rounds = useMemo(() => all.filter((r) => !isConflictView(r)), [all]);
  const views = useMemo(() => all.filter(isConflictView), [all]);
  const example = hasExampleItems(all);
  const sprints = useMemo(() => (allSprints ?? []).filter((s) => !isExampleId(s.id)), [allSprints]);
  const targets = useMemo(() => linkTargetsOf({ boards, impediments }), [boards, impediments]);
  const today = useClientToday();
  const presenting = usePresentation((s) => s.presenting);
  const { log: record } = useHistoryLogger(TEAM_ASSESSMENTS_TOOL);
  const log = useCallback(
    (action: string, payload: Record<string, unknown>) => record(action, payload),
    [record]
  );

  const loaded = useLoadedInstruments(TEAM_ASSESSMENT_CHECKS);
  const byId = useMemo(
    () => new Map(loaded.instruments.map((i) => [i.id, i])),
    [loaded.instruments]
  );
  const pickerChecks = useMemo(
    () => loaded.instruments.filter((i) => isPickerCheck(i.id)),
    [loaded.instruments]
  );

  /* ── The check, the room and the details ───────────────────────────── */

  const [checkId, setCheckId] = useState<TeamCheckId | null>(null);
  const [who, setWho] = useState<WhoAnswers>("team");
  // The set the run panel runs: the stakeholders' on Zombie Scrum's "Stakeholders".
  const runId = checkId === ZOMBIE_CHECK && who === "stakeholders" ? STAKEHOLDER_CHECK : checkId;
  const check = runId ? (byId.get(runId) ?? null) : null;
  const conflict = checkId === CONFLICT_CHECK;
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
  // A coach's own view: the situation's name and day, apart from a team round's details.
  const [situation, setSituation] = useState<RoundDetails>({ name: "", date: "" });
  const situationRef = useRef(situation);
  situationRef.current = situation;

  // The team round a new stakeholders' round pairs with: picked, or by default the newest unpaired one.
  const [pairPick, setPairPick] = useState<string | null>(null);
  const pairOptions = useMemo(() => pairCandidates(STAKEHOLDER_CHECK, rounds), [rounds]);
  const pairDefault = useMemo(() => defaultPartner(rounds, today)?.id ?? NO_PAIR, [rounds, today]);
  const pairNow =
    pairPick !== null && (pairPick === NO_PAIR || pairOptions.some((r) => r.id === pairPick))
      ? pairPick
      : pairDefault;
  // While a round is open its pair holds still, as the run panel holds its subject: once
  // the round is saved (and Undo unpairs it again), or once that team round is paired
  // elsewhere or deleted, the pair it opened with is still the one it saves with, never
  // the next default, so the round never turns unsaveable. Released when it closes.
  const [heldPair, setHeldPair] = useState<string | null>(null);
  const pairNowRef = useRef(pairNow);
  pairNowRef.current = pairNow;
  const wasBusy = useRef(false);
  useEffect(() => {
    if (busy) {
      if (!wasBusy.current) setHeldPair(pairNowRef.current);
      wasBusy.current = true;
      return;
    }
    if (!wasBusy.current) return;
    wasBusy.current = false;
    // The round is over: the next one pairs by default again.
    setHeldPair(null);
    setPairPick(null);
  }, [busy]);
  const pairValue = busy && heldPair !== null ? heldPair : pairNow;
  // The held team round stays in the list (disabled while busy) after it is paired.
  const pairChoices = useMemo(() => {
    if (!busy || !heldPair || pairOptions.some((r) => r.id === heldPair)) return pairOptions;
    const held = rounds.find((r) => r.id === heldPair);
    return held ? [held, ...pairOptions] : pairOptions;
  }, [busy, heldPair, pairOptions, rounds]);

  const [shownId, setShownId] = useState<string | null>(null);
  const shown = rounds.find((r) => r.id === shownId) ?? rounds[rounds.length - 1] ?? null;
  const shownCheck = shown ? (byId.get(shown.instrumentId) ?? null) : null;
  const [viewId, setViewId] = useState<string | null>(null);

  /* ── Focus ─────────────────────────────────────────────────────────── */

  const runHeadingRef = useRef<HTMLSpanElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const justYouRef = useRef<HTMLSpanElement | null>(null);
  const { refFor, returnTo } = useReturnFocus();
  const justYouHeading = useCallback(
    (el: HTMLSpanElement | null) => {
      justYouRef.current = el;
      refFor("just-you")(el);
    },
    [refFor]
  );
  const [focusTo, setFocusTo] = useState<"run" | "picker" | "empty" | "just-you" | null>(null);
  useEffect(() => {
    if (!focusTo) return;
    const el =
      focusTo === "run"
        ? runHeadingRef.current
        : focusTo === "picker"
          ? pickerRef.current
          : focusTo === "just-you"
            ? justYouRef.current
            : emptyRef.current;
    el?.focus();
    setFocusTo(null);
  }, [focusTo]);

  const pick = (id: string) => {
    if (!isPickerCheck(id) || busy) return;
    setCheckId(id);
    setWho("team");
    setFocusTo("run");
  };

  /** Results' Ask the stakeholders: the stakeholders' set, paired with that team round. */
  const askStakeholders = (teamRoundId: string) => {
    if (busy) return;
    setCheckId(ZOMBIE_CHECK);
    setWho("stakeholders");
    setPairPick(teamRoundId);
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
    // The stakeholders' set has no card: it opens as Zombie Scrum's "Stakeholders".
    const stakeholders = pendingCheck === STAKEHOLDER_CHECK;
    setCheckId(stakeholders ? ZOMBIE_CHECK : pendingCheck);
    setWho(stakeholders ? "stakeholders" : "team");
    setPendingCheck(null);
  }, [pendingCheck, busy]);
  useEffect(() => {
    if (!pendingRound || !hydrated) return;
    if (rounds.some((r) => r.id === pendingRound)) setShownId(pendingRound);
    else if (views.some((v) => v.id === pendingRound) && !presenting) {
      // A coach's own view opens only under "Just you", and never while presenting.
      setViewId(pendingRound);
      setFocusTo("just-you");
    }
    setPendingRound(null);
  }, [pendingRound, hydrated, rounds, views, presenting]);

  /* ── Writes ────────────────────────────────────────────────────────── */

  const saveRound = (
    draft: AssessmentRoundDraft,
    meta: AssessmentSaveMeta
  ): (() => void) | false => {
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
    // A stakeholders' round pairs with the team round it started with (never what shows now).
    const pairWith = row.audience === "stakeholders" ? pairFromKey(meta.subjectKey) : null;
    let partnerBefore: AssessmentRound | undefined;
    let pairRefused: string | null = null;
    if (pairWith) {
      const fresh = readTeamRounds(ws().assessmentRounds).filter((r) => !isConflictView(r));
      const partner = fresh.find((r) => r.id === pairWith);
      pairRefused = pairProblem(row, partner, fresh);
      if (!pairRefused && partner) {
        row.pairId = pairIdFor(row, partner);
        partnerBefore = storedRound(partner.id);
      }
    }
    if (jsonBytes(row) > ENTITY_ROW_MAX_BYTES) {
      toast.error(TOO_BIG);
      return false;
    }
    ws().upsertAssessmentRound(row);
    if (partnerBefore && partnerBefore.pairId !== row.pairId) {
      ws().upsertAssessmentRound({ ...partnerBefore, pairId: row.pairId, updatedAt: now });
    }
    // Ids, counts and kinds only: never anyone's answers.
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_SAVED, {
      roundId: row.id,
      instrument: row.instrumentId,
      audience: row.audience,
      source: row.source,
      responses: row.responses,
    });
    if (partnerBefore) {
      log(TEAM_ASSESSMENTS_ACTIONS.ROUND_PAIRED, { roundId: row.id, partnerId: partnerBefore.id });
    }
    if (pairRefused) toast.error(`${pairRefused} The round was saved without a pair.`);
    cheer(TEAM_ASSESSMENTS_TOOL, "result");
    setShownId(row.id);
    // The next round is likely another sprint's: its name and sprint start blank again.
    // The pair stays held until the round closes, so Undo then Save pairs the same round.
    setDetails((x) => ({ name: "", date: x.date }));
    return () => {
      ws().removeAssessmentRound(row.id);
      // The partner gets its pair back as it was before, keeping anything written since.
      if (partnerBefore) {
        const current = storedRound(partnerBefore.id);
        if (!current) return;
        const { pairId, ...rest } = current;
        void pairId;
        ws().upsertAssessmentRound(
          partnerBefore.pairId ? { ...rest, pairId: partnerBefore.pairId } : rest
        );
      }
    };
  };

  /** Levels of conflict: one person's view, saved under "Just you" (never a milestone). */
  const saveView = (draft: AssessmentRoundDraft): (() => void) | false => {
    const day = todayLocalISO();
    const s = situationRef.current;
    const now = new Date().toISOString();
    const row: AssessmentRound = {
      ...draft,
      id: newAssessmentRoundId(),
      toolId: TEAM_ASSESSMENTS_TOOL,
      name: cutText(s.name.trim(), ROUND_NAME_MAX),
      date: s.date || day,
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
    log(TEAM_ASSESSMENTS_ACTIONS.CONFLICT_VIEW_SAVED, { roundId: row.id });
    setViewId(row.id);
    setSituation((x) => ({ name: "", date: x.date }));
    // Save greys out until a situation is named again: the keyboard goes on to the view it opened.
    returnTo("just-you", { keepPlace: true });
    return () => ws().removeAssessmentRound(row.id);
  };

  const deleteView = (view: AssessmentRound) => {
    const before = storedRound(view.id);
    if (!before) return;
    const left = views.length - 1;
    undoable({
      label: `Deleted your view of ${view.name}`,
      id: VIEW_DELETED_TOAST_ID,
      apply: () => ws().removeAssessmentRound(before.id),
      revert: () => {
        if (!storedRound(before.id)) ws().upsertAssessmentRound(before);
      },
    });
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_REMOVED, {
      roundId: before.id,
      instrument: before.instrumentId,
    });
    setViewId(null);
    setFocusTo(left > 0 ? "just-you" : "run");
  };

  const loadExample = async () => {
    const code = await import("./example").catch(cantLoad("the example"));
    if (!code) return;
    for (const r of code.buildExample(new Date())) ws().upsertAssessmentRound(r);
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
    const left = readTeamRounds(ws().assessmentRounds).filter((r) => !isConflictView(r)).length;
    setFocusTo(left > 0 ? "picker" : "empty");
  };

  /* ── What the shown round exports and prompts ──────────────────────── */

  const shownScore = useMemo(
    () => (shown && shownCheck ? scoreRound(shownCheck, shown) : null),
    [shown, shownCheck]
  );
  const partner = useMemo(() => (shown ? pairOf(shown, rounds) : null), [shown, rounds]);
  const psychSafety = usePsychSafetyNear(shown);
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
      paired: partner ? pairScores(shown, partner, byId) : null,
      psychSafety: psychSafetyNote(psychSafety),
    });
  }, [shown, shownCheck, shownScore, rounds, targets, partner, byId, psychSafety]);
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
        <WorkspaceLoading>Loading the checks…</WorkspaceLoading>
      </ToolPageWrapper>
    );
  }

  const roomMinN = check ? minNFor(check, TEAM_ASSESSMENTS_TOOL) : 0;
  const conflictCheck = byId.get(CONFLICT_CHECK) ?? null;
  const situationProblem = situation.name.trim() ? null : "Name the situation first.";
  // Levels of conflict's own form shows its note; otherwise "Just you" says it.
  const conflictFormShown = conflict && check !== null && !presenting;
  // The example holds back a round with the team (so it never unmounts an open
  // room); Levels of conflict is answered alone, with no room, so its form stays.
  const exampleGate = example && !busy && !conflict;

  return (
    <ToolPageWrapper
      toolId="team-assessments"
      title={TITLE}
      description={DESCRIPTION}
      nextStep={{ preview: example }}
    >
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
              picture={AMR_TRAFFIC_LIGHT}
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
              instruments={pickerChecks}
              value={checkId}
              onPick={pick}
              disabledReason={busy ? LIVE_PICKER_REASON : null}
              art={(inst) => CHECK_PICTURES[inst.id]}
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
          {exampleGate ? (
            <p className="text-sm text-sub">{EXAMPLE_GATE}</p>
          ) : !check ? (
            <p className="text-sm text-sub">Choose a check above to run a round of it.</p>
          ) : conflict ? (
            presenting ? (
              <p className="text-sm text-sub">{HIDDEN_WHILE_PRESENTING}</p>
            ) : (
              <>
                <p className="text-sm font-medium text-text">{check.name}</p>
                <p className="text-sm text-sub">{CONFLICT_CHECK_NOTE}</p>
                <RoundDetailsForm
                  value={situation}
                  onChange={setSituation}
                  today={today}
                  defaultName=""
                  sprints={[]}
                  situation
                />
                <AssessmentRunPanel
                  toolName={TITLE}
                  instrument={check}
                  audience="self"
                  ways={["self"]}
                  onSave={saveView}
                  selfProblem={situationProblem}
                />
              </>
            )
          ) : (
            <>
              <p className="text-sm font-medium text-text">{check.name}</p>
              {checkId === ZOMBIE_CHECK && (
                <WhoAnswersField
                  value={who}
                  onChange={setWho}
                  busy={busy}
                  candidates={pairChoices}
                  pair={pairValue}
                  onPair={setPairPick}
                />
              )}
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
                subjectKey={check.id === STAKEHOLDER_CHECK ? pairKey(pairValue) : undefined}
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
              >
                <PairSection
                  shown={shown}
                  rounds={rounds}
                  instruments={byId}
                  busy={busy}
                  log={log}
                  onAskStakeholders={askStakeholders}
                />
                <PsychSafetyRow state={psychSafety} />
              </ResultsSection>
            ) : (
              <p role="status" className="text-sm text-sub">
                Loading the check…
              </p>
            )}
          </SectionCard>
        )}

        {views.length > 0 &&
          (presenting ? (
            viewId !== null && (
              <AmrBeside picture={AMR_KEPT_PRIVATE}>
                <p role="status" className="text-sm text-sub">
                  {HIDDEN_WHILE_PRESENTING}
                </p>
              </AmrBeside>
            )
          ) : (
            <JustYou
              views={views}
              instrument={conflictCheck}
              openId={viewId}
              onOpen={setViewId}
              onDelete={deleteView}
              showNote={!conflictFormShown}
              headingRef={justYouHeading}
            />
          ))}
      </div>
    </ToolPageWrapper>
  );
}
