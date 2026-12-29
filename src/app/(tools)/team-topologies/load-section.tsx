"use client";

/**
 * Check a team's load: one page-level section, never inside a card. "Which
 * team?" picks the team (disabled while a round is live or a phone round
 * holds answers); the engine's run panel, loaded on first use, runs the
 * check on everyone's phone, as counts ("Enter counts") or on one phone
 * passed round, and hands each round back with the team it started with
 * (`subjectKey`), whatever the picker shows by then. Below: the picked
 * team's latest round (or the one asked for) through the engine's results,
 * the round before beside it, the trend from two rounds, tips under the two
 * heaviest dimensions, the summary (saved rounds only, so nothing reaches a
 * room) and the team's checks, each with Delete and Undo.
 */

import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Trash2 } from "lucide-react";
import { AssessmentResults } from "@/components/assessments/results";
import { AssessmentTrend } from "@/components/assessments/assessment-trend";
import { LIVE_PICKER_REASON } from "@/components/assessments/use-loaded-instruments";
import { RoundCompare } from "@/components/assessments/round-compare";
import type { SummaryRemoved } from "@/components/assessments/summary-panel";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { teamTopologiesLoadTask } from "@/lib/ai/tasks/team-topologies.lite";
import type { AssessmentRoundDraft, AssessmentSaveMeta } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { getToolById } from "@/lib/constants/tools";
import { TEAM_TOPOLOGIES_ACTIONS } from "@/lib/history/event-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  AssessmentRound,
  AssessmentSummary,
  HandoffLink,
  OrgTeam,
} from "@/lib/stores/workspace-types";
import { LOAD_TIPS } from "@/lib/team-topologies/labels";
import {
  dayText,
  fitsRow,
  loadReading,
  loadRoundName,
  peopleText,
  scoreText,
} from "@/lib/team-topologies/model";
import { isExampleId } from "@/lib/utils/example-id";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "./fields";
import { LoadDial, LoadMark } from "./load-mark";

/** The run panel (and the vote kit behind it) loads when a team is first picked. */
const AssessmentRunPanel = dynamic(
  part(() => import("@/components/assessments/run-panel").then((m) => m.AssessmentRunPanel)),
  { loading: () => <p className="text-sm text-sub">Preparing the check…</p> }
);

/** The summary panel (and the AI kit with it) loads when a saved round first shows one. */
const AssessmentSummaryPanel = dynamic(
  part(() =>
    import("@/components/assessments/summary-panel").then((m) => m.AssessmentSummaryPanel)
  ),
  { loading: () => <p className="text-sm text-sub">Loading the summary…</p> }
);

export const TOO_BIG =
  "This load check is too big to save. Shorten or remove some lines. Nothing was saved.";
/** In place of the run panel on an example team. */
export const EXAMPLE_TEAM_GATE =
  "Example teams can't run a load check. Add your own team to check its load.";
/** Under the results: where the bands come from. */
export const BANDS_NOTE =
  "Manageable is below 2.5, Stretched from 2.5 and Too much from 3.5: our own guide, not a standard. A higher score means more load.";

/** The Undo toasts' ids. */
export const LOAD_TOAST_IDS = { removed: "team-topologies-load-removed" } as const;

/** The shown check's heading, and each check's row: where focus goes after Show. */
const SHOWN_HEADING_ID = "tt-load-shown";
const roundRowId = (id: string) => `tt-round-${id}`;

const ws = () => useWorkspaceStore.getState();
const storedRound = (id: string): AssessmentRound | undefined =>
  (ws().assessmentRounds ?? []).find((r) => r.id === id);

/** Writes `fn` of the stored row, stamped, when it still fits; the row as it was, or null. */
function patchRound(
  id: string,
  fn: (r: AssessmentRound) => AssessmentRound
): AssessmentRound | null {
  const before = storedRound(id);
  if (!before) return null;
  const next = { ...fn(before), updatedAt: new Date().toISOString() };
  if (!fitsRow(next)) {
    toast.error(TOO_BIG);
    return null;
  }
  ws().upsertAssessmentRound(next);
  return before;
}

type Log = (action: string, payload: Record<string, unknown>) => void;

export interface LoadSectionProps {
  teams: readonly OrgTeam[];
  /** Every load check, read (`loadRounds`), oldest first. */
  rounds: readonly AssessmentRound[];
  inst: AssessmentInstrument | null;
  instStatus: "loading" | "ready" | "failed";
  onRetry?: () => void;
  pickedId: string | null;
  onPick: (id: string) => void;
  /** The round asked for (a link, a Show); else the team's latest. */
  shownRoundId: string | null;
  onShowRound: (id: string) => void;
  /** A round is live or a phone round is under way: the picker waits. */
  busy: boolean;
  /** Bumped to drop the run panel (and any phone round in it) after the host agreed. */
  panelKey: number;
  endRoomRef: EndLiveRoomRef;
  onLiveChange: (live: { minN: number; unsaved: boolean } | null) => void;
  onDeviceChange: (device: { unsaved: boolean } | null) => void;
  onSave: (draft: AssessmentRoundDraft, meta: AssessmentSaveMeta) => (() => void) | false;
  log: Log;
  pickerRef: Ref<HTMLSelectElement>;
}

export function LoadSection({
  teams,
  rounds,
  inst,
  instStatus,
  onRetry,
  pickedId,
  onPick,
  shownRoundId,
  onShowRound,
  busy,
  panelKey,
  endRoomRef,
  onLiveChange,
  onDeviceChange,
  onSave,
  log,
  pickerRef,
}: LoadSectionProps) {
  // While a round runs, its team stays on screen even if it goes from the
  // map (another tab, a sync, Amr): the room stays up, and its save says why
  // it can't be kept.
  const found = teams.find((t) => t.id === pickedId) ?? null;
  const held = useRef<OrgTeam | null>(null);
  if (found) held.current = found;
  const team = found ?? (busy && held.current?.id === pickedId ? held.current : null);
  const own = useMemo(
    () => (team ? rounds.filter((r) => r.subject === team.id) : []),
    [rounds, team]
  );
  const shown = own.find((r) => r.id === shownRoundId) ?? own[own.length - 1] ?? null;
  const before = shown ? (own[own.indexOf(shown) - 1] ?? null) : null;
  const read = inst && shown ? loadReading(inst, shown) : null;
  const previous = inst && before ? scoreRound(inst, before) : null;
  const listRef = useRef<HTMLUListElement>(null);

  // Show takes its own button away (the shown check has none): focus the
  // results' heading once it shows that check, else the check's row.
  const [focusShown, setFocusShown] = useState<string | null>(null);
  useEffect(() => {
    if (!focusShown) return;
    setFocusShown(null);
    (
      document.getElementById(SHOWN_HEADING_ID) ?? document.getElementById(roundRowId(focusShown))
    )?.focus();
  }, [focusShown]);
  const showRound = (id: string) => {
    onShowRound(id);
    setFocusShown(id);
  };

  /* ── Summary writes (the round's own row) ─────────────────────────── */

  const setSummary = (next: AssessmentSummary | null): (() => void) | false => {
    if (!shown) return false;
    const was = patchRound(shown.id, (r) => {
      const { summary, ...rest } = r;
      void summary;
      return next ? { ...rest, summary: next } : rest;
    });
    if (!was) return false;
    return () => {
      const current = storedRound(shown.id);
      if (!current) return;
      const { summary, ...rest } = current;
      void summary;
      ws().upsertAssessmentRound(was.summary ? { ...rest, summary: was.summary } : rest);
    };
  };

  const onAccept = (next: AssessmentSummary) => {
    const undo = setSummary(next);
    if (undo === false) return false;
    log(TEAM_TOPOLOGIES_ACTIONS.SUMMARY_ACCEPTED, {
      source: next.source,
      focus: next.focus.length,
    });
    return undo;
  };

  const onRemove = (next: AssessmentSummary | null, removed: SummaryRemoved) => {
    void removed;
    return setSummary(next);
  };

  const onFocusLinks = (
    dimensionId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    if (!shown) return;
    patchRound(shown.id, (r) =>
      r.summary
        ? {
            ...r,
            summary: {
              ...r.summary,
              focus: r.summary.focus.map((f) =>
                f.dimensionId === dimensionId ? { ...f, sentTo: update(f.sentTo) } : f
              ),
            },
          }
        : r
    );
  };

  const removeRound = (round: AssessmentRound, i: number) => {
    const stored = storedRound(round.id);
    if (!stored) return;
    undoable({
      label: `Deleted ${round.name} (${dayText(round.date)})`,
      id: LOAD_TOAST_IDS.removed,
      apply: () => ws().removeAssessmentRound(stored.id),
      revert: () => {
        if (!storedRound(stored.id)) ws().upsertAssessmentRound(stored);
      },
    });
    log(TEAM_TOPOLOGIES_ACTIONS.LOAD_REMOVED, { source: round.source });
    // Focus the check that took its place in the list, or the picker once it empties.
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-round-row]") ?? [];
      const next = rows[Math.min(i, rows.length - 1)];
      if (next) next.focus();
      else document.getElementById("tt-load-picker")?.focus();
    });
  };

  const tipsFor = read ? read.heaviest.slice(0, 2) : [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 space-y-1">
        <label htmlFor="tt-load-picker" className="text-sm text-text">
          Which team?
        </label>
        <select
          id="tt-load-picker"
          ref={pickerRef}
          className={SELECT_CLASS}
          value={pickedId ?? ""}
          disabled={busy}
          aria-describedby={busy ? "tt-load-picker-reason" : undefined}
          onChange={(e) => e.target.value && onPick(e.target.value)}
        >
          <option value="">Pick a team</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {busy && (
          <p id="tt-load-picker-reason" className="text-xs text-sub">
            {LIVE_PICKER_REASON}
          </p>
        )}
      </div>

      {instStatus === "failed" ? (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <p className="text-sm text-danger">Couldn&apos;t load the load check.</p>
          {onRetry && (
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      ) : !inst ? (
        <p role="status" className="text-sm text-sub">
          Loading the load check…
        </p>
      ) : !team ? (
        <p className="text-sm text-sub">
          Pick a team to check its load, or press Check load on its card.
        </p>
      ) : (
        <>
          <p className="text-sm text-sub">{inst.about} Eight statements, about five minutes.</p>
          {isExampleId(team.id) ? (
            <p className="text-sm text-sub">{EXAMPLE_TEAM_GATE}</p>
          ) : (
            <AssessmentRunPanel
              key={panelKey}
              tool="team-topologies"
              toolName="Team Types"
              instrument={inst}
              audience="team"
              title={loadRoundName(team.name)}
              subjectKey={team.id}
              ways={["room", "device"]}
              onSave={onSave}
              onLiveChange={onLiveChange}
              onDeviceChange={onDeviceChange}
              endRoomRef={endRoomRef}
            />
          )}

          {shown && read ? (
            <div className="min-w-0 space-y-4" data-testid="tt-load-results">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                {read.score.shown && <LoadDial inst={inst} reading={read} />}
                <p
                  id={SHOWN_HEADING_ID}
                  tabIndex={-1}
                  className="min-w-0 text-sm font-semibold text-text outline-none"
                >
                  {shown.name} · {dayText(shown.date)}
                </p>
              </div>
              <AssessmentResults
                instrument={inst}
                score={read.score}
                label={dayText(shown.date)}
                compare={
                  previous && before ? { score: previous, label: dayText(before.date) } : null
                }
              />
              <p className="text-xs text-sub">{BANDS_NOTE}</p>
              {previous && before && (
                <RoundCompare
                  from={{ score: previous, label: dayText(before.date) }}
                  to={{ score: read.score, label: dayText(shown.date) }}
                />
              )}
              {tipsFor.length > 0 && read.score.shown && (
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-text">Where to start</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-text">
                    {tipsFor.map((d) => {
                      const tip = LOAD_TIPS[d.id];
                      if (!tip) return null;
                      const tool = tip.toolId ? getToolById(tip.toolId) : undefined;
                      return (
                        <li key={d.id} className="break-words">
                          <span className="font-medium">{d.label}</span> ({scoreText(d.score)}):{" "}
                          {tip.text}
                          {tool && (
                            <>
                              {" "}
                              <Link
                                href={tool.path}
                                className="text-accent underline underline-offset-2"
                              >
                                Open {tool.name}
                              </Link>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {read.score.shown && (
                <AssessmentSummaryPanel
                  toolId="team-topologies"
                  task={teamTopologiesLoadTask}
                  instrument={inst}
                  round={shown}
                  score={read.score}
                  previous={previous}
                  onAccept={onAccept}
                  onRemove={onRemove}
                  onFocusLinksChange={onFocusLinks}
                />
              )}
              {own.length >= 2 && (
                <AssessmentTrend instrument={inst} rounds={own} label="Load over time" />
              )}
            </div>
          ) : (
            <p className="text-sm text-sub">No load check for {team.name} yet.</p>
          )}

          {own.length > 0 && (
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold text-text">{team.name}&apos;s load checks</p>
              <ul ref={listRef} className="min-w-0 space-y-2">
                {[...own].reverse().map((r, i, list) => {
                  const band = inst ? loadReading(inst, r).band?.label : undefined;
                  // Two checks of one team on one day get their own names: "(2 of 2 that day)".
                  const sameDay = list.filter((x) => x.date === r.date && x.name === r.name);
                  const nth = sameDay.length > 1 ? sameDay.length - sameDay.indexOf(r) : 0;
                  const label = `${r.name}, ${dayText(r.date)}${nth ? ` (${nth} of ${sameDay.length} that day)` : ""}`;
                  return (
                    <li
                      key={r.id}
                      id={roundRowId(r.id)}
                      data-round-row
                      tabIndex={-1}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <LoadMark band={band} inst={inst} />
                      <span className="min-w-0 flex-1 basis-48 break-words text-text">
                        {dayText(r.date)} · {peopleText(r.responses)}
                        {band ? ` · ${band}` : ""}
                        {r.id === shown?.id ? " · shown" : ""}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        {r.id !== shown?.id && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-touch-coarse"
                            aria-label={`Show ${label}`}
                            onClick={() => showRound(r.id)}
                          >
                            Show
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-touch-coarse gap-1 text-sub"
                          aria-label={`Delete ${label}`}
                          onClick={() => removeRound(r, i)}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {inst.credit && (
            <p className="text-xs text-sub">
              {inst.credit.text}
              {inst.credit.url && (
                <>
                  {" "}
                  <a
                    href={inst.credit.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline underline-offset-2"
                  >
                    teamtopologies.com
                  </a>
                </>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
