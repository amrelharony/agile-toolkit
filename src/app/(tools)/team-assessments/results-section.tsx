"use client";

/**
 * A saved round of a team check: the round picker, the verdict, the
 * engine's results (radar or bars, bands in words, each statement), the
 * comparison with an earlier round, "Talk about it at the retro" for the
 * whole round, the summary (Ask Amr for a summary, or Suggest without AI),
 * the round's details and note with Delete, and the check over time.
 *
 * Every write patches the stored row (so a field another chain adds later
 * survives), checks the row still fits, and offers Undo under its own toast
 * id. Nothing here touches a live room: the run panel holds its own check.
 * While presenting, the summary stays closed behind "Show the summary", and
 * the round's details form and Delete round are not shown.
 */

import { useEffect, useId, useMemo, useState, type ReactNode, type Ref } from "react";
import dynamic from "next/dynamic";
import { Trash2 } from "lucide-react";
import { AssessmentResults } from "@/components/assessments/results";
import { AssessmentTrend } from "@/components/assessments/assessment-trend";
import { RoundCompare } from "@/components/assessments/round-compare";
import type { SummaryRemoved } from "@/components/assessments/summary-panel";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useFollowedDraft } from "@/hooks/use-followed-draft";
import { teamAssessmentsSummaryTask } from "@/lib/ai/tasks/team-assessments.lite";
import { instrumentMeta } from "@/lib/assessments/catalog";
import { roundDateProblem } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/history/event-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  type AssessmentRound,
  type AssessmentSummary,
  type HandoffLink,
} from "@/lib/stores/workspace-types";
import { EXAMPLE_ROUND_NOT_SENT, TEAM_ASSESSMENTS_TOOL } from "@/lib/team-assessments/checks";
import {
  addedLinks,
  earlierRounds,
  roundsLike,
  summaryInputFor,
} from "@/lib/team-assessments/rounds";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { putBack } from "@/lib/utils/put-back";
import { toast } from "@/lib/utils/toast";
import { keptNote } from "@/lib/utils/undo-note";
import { undoable } from "@/lib/utils/undoable";
import { DayField } from "../health-check/day-field";
import { ROUND_NAME_MAX, SELECT_CLASS } from "./details-form";

/** The summary panel (and the AI kit with it) loads when a round first shows one. */
const AssessmentSummaryPanel = dynamic(
  part(() =>
    import("@/components/assessments/summary-panel").then((m) => m.AssessmentSummaryPanel)
  ),
  { loading: () => <p className="text-sm text-sub">Loading the summary…</p> }
);

/** A round's note, at most (the engine's ASSESSMENT_ROUND_MAX.note). */
const NOTE_MAX = 1000;

/** The Undo toasts' ids, so no two actions' toasts merge. */
export const ROUND_TOAST_IDS = {
  summary: "team-assessments-summary",
  edited: "team-assessments-round-edited",
  deleted: "team-assessments-round-deleted",
} as const;

export const TOO_BIG =
  "This round is too big to save. Shorten or remove some lines. Nothing was saved.";

/** "3 Nov 2026": British, read in UTC so a day never shifts. */
export function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * A round in the Results picker: its check, name and day, so two checks'
 * "Round 1" on the same day read apart (the check's name from the catalog's
 * light meta).
 */
export function roundOptionText(
  r: Pick<AssessmentRound, "instrumentId" | "name" | "date">
): string {
  const check = instrumentMeta(r.instrumentId)?.name;
  return `${check ? `${check} · ` : ""}${r.name} · ${dayText(r.date)}`;
}

const ws = () => useWorkspaceStore.getState();

/** The stored row of `id`, as stored (other fields kept). */
export const storedRound = (id: string): AssessmentRound | undefined =>
  (ws().assessmentRounds ?? []).find((r) => r.id === id);

/**
 * Writes `fn` of the stored row, stamped, when it still fits a row; the row
 * as it was (to undo with), or null when nothing was written (gone, or too
 * big, which says so).
 */
export function patchRound(
  id: string,
  fn: (r: AssessmentRound) => AssessmentRound
): AssessmentRound | null {
  const before = storedRound(id);
  if (!before) return null;
  const next = { ...fn(before), updatedAt: new Date().toISOString() };
  if (jsonBytes(next) > ENTITY_ROW_MAX_BYTES) {
    toast.error(TOO_BIG);
    return null;
  }
  ws().upsertAssessmentRound(next);
  return before;
}

type Log = (action: string, payload: Record<string, unknown>) => void;

export interface ResultsSectionProps {
  /** The tool's rounds, oldest first (`readTeamRounds`). */
  rounds: readonly AssessmentRound[];
  /** The round shown. */
  shown: AssessmentRound;
  /** Its check, loaded. */
  instrument: AssessmentInstrument;
  onShow: (id: string) => void;
  /** Local YYYY-MM-DD ("" while prerendering). */
  today: string;
  presenting: boolean;
  log: Log;
  /** After a delete: the page moves focus (the round picker, or the empty state). */
  onDeleted: (left: number) => void;
  pickerRef?: Ref<HTMLSelectElement>;
  /** Shown after the comparison (P3.1b: the team and stakeholders' pair, the Psych Safety row). */
  children?: ReactNode;
}

export function ResultsSection({
  rounds,
  shown,
  instrument,
  onShow,
  today,
  presenting,
  log,
  onDeleted,
  pickerRef,
  children,
}: ResultsSectionProps) {
  const pickId = useId();
  const compareId = useId();
  const example = isExampleId(shown.id);
  const newestFirst = useMemo(() => [...rounds].reverse(), [rounds]);

  const { score, previous } = useMemo(
    () => summaryInputFor(instrument, shown, rounds),
    [instrument, shown, rounds]
  );
  const verdict = verdictLine(instrument, score);
  const scored = score.shown && score.dimensions.some((d) => d.score !== null);

  // "Compare with": the round just before, or any earlier one of the same check.
  const earlier = useMemo(() => earlierRounds(shown, rounds), [shown, rounds]);
  const [comparePick, setComparePick] = useState<{ round: string; id: string } | null>(null);
  const compareRound =
    (comparePick?.round === shown.id ? earlier.find((r) => r.id === comparePick.id) : undefined) ??
    earlier[0] ??
    null;
  const compareScore = useMemo(
    () => (compareRound ? scoreRound(instrument, compareRound) : null),
    [instrument, compareRound]
  );

  // While presenting, the summary waits behind "Show the summary"; it closes again after.
  const [summaryOpen, setSummaryOpen] = useState(false);
  useEffect(() => {
    if (!presenting) setSummaryOpen(false);
  }, [presenting]);
  const summaryShown = scored && (!presenting || summaryOpen);

  /* ── Writes ───────────────────────────────────────────────────────── */

  const recordSends = (before: HandoffLink[] | undefined, after: HandoffLink[]) => {
    for (const link of addedLinks(before, after)) {
      log(TEAM_ASSESSMENTS_ACTIONS.ROUND_SENT, { roundId: shown.id, route: link.route });
    }
  };

  const onRoundLinks = (update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
    let before: HandoffLink[] | undefined;
    let after: HandoffLink[] = [];
    const written = patchRound(shown.id, (r) => {
      before = r.sentTo;
      after = update(r.sentTo);
      return { ...r, sentTo: after };
    });
    if (written) recordSends(before, after);
  };

  const onFocusLinks = (
    dimensionId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    let before: HandoffLink[] | undefined;
    let after: HandoffLink[] = [];
    const written = patchRound(shown.id, (r) => {
      if (!r.summary) return r;
      return {
        ...r,
        summary: {
          ...r.summary,
          focus: r.summary.focus.map((f) => {
            if (f.dimensionId !== dimensionId) return f;
            before = f.sentTo;
            after = update(f.sentTo);
            return { ...f, sentTo: after };
          }),
        },
      };
    });
    if (written) recordSends(before, after);
  };

  const setSummary = (next: AssessmentSummary | null): (() => void) | false => {
    const before = patchRound(shown.id, (r) => {
      const { summary, ...rest } = r;
      void summary;
      return next ? { ...rest, summary: next } : rest;
    });
    if (!before) return false;
    return () => {
      const current = storedRound(shown.id);
      if (!current) return;
      const { summary, ...rest } = current;
      void summary;
      ws().upsertAssessmentRound(
        before.summary ? { ...rest, summary: before.summary } : { ...rest }
      );
    };
  };

  const onAccept = (next: AssessmentSummary) => {
    const undo = setSummary(next);
    if (undo === false) return false;
    log(TEAM_ASSESSMENTS_ACTIONS.SUMMARY_SET, {
      roundId: shown.id,
      source: next.source,
      // How many focus lines the kept summary holds now.
      focus: next.focus.length,
    });
    return undo;
  };

  const onRemove = (next: AssessmentSummary | null, removed: SummaryRemoved) => {
    const undo = setSummary(next);
    if (undo === false) return false;
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_UPDATED, {
      roundId: shown.id,
      fields: [removed.kind === "summary" ? "summary" : "focus"],
    });
    return undo;
  };

  const remove = () => {
    const before = storedRound(shown.id);
    if (!before) return;
    const left = rounds.length - 1;
    undoable({
      label: `Deleted ${shown.name} (${instrument.name})`,
      id: ROUND_TOAST_IDS.deleted,
      apply: () => ws().removeAssessmentRound(before.id),
      revert: () => {
        if (!storedRound(before.id)) ws().upsertAssessmentRound(before);
      },
    });
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_REMOVED, {
      roundId: before.id,
      instrument: before.instrumentId,
    });
    onDeleted(left);
  };

  /* ── The round's own send ─────────────────────────────────────────── */

  const dimension = verdict.dimensionId
    ? instrument.dimensions.find((d) => d.id === verdict.dimensionId)
    : undefined;
  const topicTitle = dimension
    ? `Talk about: ${dimension.label} (${instrument.name})`
    : `Talk about: ${instrument.name} results`;

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={pickId} className="text-xs font-medium text-sub">
          Round
        </label>
        <select
          id={pickId}
          ref={pickerRef}
          value={shown.id}
          onChange={(e) => onShow(e.target.value)}
          className={SELECT_CLASS}
        >
          {newestFirst.map((r) => (
            <option key={r.id} value={r.id}>
              {roundOptionText(r)}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0 space-y-1">
        <p className="text-sm text-sub">
          {instrument.name}, {dayText(shown.date)}
          {example ? " (example)" : ""}
        </p>
        <p className="break-words text-base font-medium text-text" data-testid="team-verdict">
          {verdict.text}
        </p>
        {verdict.note && <p className="text-xs text-sub">{verdict.note}</p>}
      </div>

      <AssessmentResults
        instrument={instrument}
        score={score}
        label={shown.name}
        compare={
          compareRound && compareScore ? { score: compareScore, label: compareRound.name } : null
        }
      />

      {compareRound && compareScore && (
        <section aria-labelledby={`${compareId}-h`} className="min-w-0 space-y-2">
          <h3 id={`${compareId}-h`} className="text-sm font-semibold text-text">
            Compare
          </h3>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={compareId} className="text-xs font-medium text-sub">
              Compare with
            </label>
            <select
              id={compareId}
              value={compareRound.id}
              onChange={(e) => setComparePick({ round: shown.id, id: e.target.value })}
              className={SELECT_CLASS}
            >
              {earlier.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {dayText(r.date)}
                </option>
              ))}
            </select>
          </div>
          <RoundCompare
            from={{ score: compareScore, label: compareRound.name }}
            to={{ score, label: shown.name }}
          />
        </section>
      )}

      {children}

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 text-sm text-text">Take the whole round to the team:</p>
        <SendToMenu
          routes={["retro-topic"]}
          itemLabels={{ "retro-topic": "Talk about it at the retro" }}
          item={{
            title: topicTitle,
            description: `${shown.name}, ${dayText(shown.date)}: ${verdict.text}`,
            sourceRef: { tool: TEAM_ASSESSMENTS_TOOL, id: shown.id, doc: shown.id },
          }}
          sentTo={shown.sentTo}
          getLinks={() => storedRound(shown.id)?.sentTo}
          disabled={example}
          // An example round says why it can't be sent once on the page: here,
          // beside the first send, and the summary's focus lines stay quiet.
          disabledReason={example ? EXAMPLE_ROUND_NOT_SENT : null}
          onLinksChange={onRoundLinks}
        />
      </div>

      {scored && (
        <section aria-label="Summary" className="min-w-0 space-y-2">
          <h3 className="text-sm font-semibold text-text">Summary</h3>
          {!summaryShown ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={false}
              onClick={() => setSummaryOpen(true)}
            >
              Show the summary
            </Button>
          ) : (
            <AssessmentSummaryPanel
              toolId={TEAM_ASSESSMENTS_TOOL}
              task={teamAssessmentsSummaryTask}
              instrument={instrument}
              round={shown}
              score={score}
              previous={previous}
              onAccept={onAccept}
              onRemove={onRemove}
              onFocusLinksChange={onFocusLinks}
              exampleReasonShown
            />
          )}
        </section>
      )}

      {/* Editing and Delete round stay off the shared screen; hidden, not
          unmounted, so an edit not yet saved is still there afterwards. */}
      <RoundEditor
        key={shown.id}
        round={shown}
        today={today}
        log={log}
        onDelete={remove}
        hidden={presenting}
      />

      <section aria-label="Over time" className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold text-text">Over time</h3>
        <AssessmentTrend
          instrument={instrument}
          rounds={roundsLike(shown, rounds)}
          label={`${instrument.name} over time`}
        />
      </section>
    </div>
  );
}

/** The round's name, day and note, saved together with Undo, and Delete. */
function RoundEditor({
  round,
  today,
  log,
  onDelete,
  hidden,
}: {
  round: AssessmentRound;
  today: string;
  log: Log;
  onDelete: () => void;
  /** Off the shared screen while presenting, keeping what was typed. */
  hidden?: boolean;
}) {
  const stored = { name: round.name, date: round.date, note: round.note ?? "" };
  // Another write (Undo, Amr, the phone) shows in the boxes nobody typed in.
  const [draft, setDraft] = useFollowedDraft(stored);
  const { name, date, note } = draft;
  const set = (patch: Partial<typeof stored>) => setDraft((d) => ({ ...d, ...patch }));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [round.name, round.date, round.note]);

  const fields = [
    name.trim() !== stored.name ? "name" : null,
    date !== stored.date ? "date" : null,
    note.trim() !== stored.note ? "note" : null,
  ].filter((f): f is string => f !== null);

  const save = () => {
    const clean = name.trim();
    if (!clean) return setError("Name the round.");
    if (clean.length > ROUND_NAME_MAX) return setError(`Keep it to ${ROUND_NAME_MAX} characters.`);
    const day = roundDateProblem(date, today || date);
    if (day) return setError(day);
    setError(null);
    if (fields.length === 0) return;
    const before = patchRound(round.id, (r) => {
      const next: AssessmentRound = { ...r, name: clean, date };
      const text = note.trim();
      if (text) next.note = text;
      else delete next.note;
      return next;
    });
    const after = storedRound(round.id);
    if (!before || !after) return;
    // As saved, so an Undo is followed too.
    set({ name: clean, note: note.trim() });
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_UPDATED, { roundId: round.id, fields });
    undoable({
      label: `Updated ${clean}`,
      id: ROUND_TOAST_IDS.edited,
      apply: () => {},
      // Only the fields this edit changed go back, onto the row as it is now:
      // a send, a summary or another device's edit since then stays.
      revert: () => {
        const current = storedRound(before.id);
        if (!current) return;
        const kept = keptNote(`“${clean}”`);
        const undone = putBack(current, before, after, ["name", "date", "note"], kept);
        if (undone === current) return;
        const back: AssessmentRound = { ...undone, updatedAt: new Date().toISOString() };
        if (jsonBytes(back) > ENTITY_ROW_MAX_BYTES) {
          toast.error(TOO_BIG);
          return;
        }
        ws().upsertAssessmentRound(back);
      },
    });
  };

  return (
    <section aria-label="This round" hidden={hidden} className="min-w-0 space-y-3">
      <h3 className="text-sm font-semibold text-text">This round</h3>
      <div className="flex min-w-0 flex-wrap items-end gap-4">
        <Field
          label="This round's name"
          error={error ?? undefined}
          className="min-w-0 max-w-xs flex-1 basis-48"
        >
          {(props) => (
            <Input
              {...props}
              value={name}
              maxLength={ROUND_NAME_MAX}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        {today && (
          <DayField
            label="This round's day"
            value={date}
            max={today}
            problem={(day) => roundDateProblem(day, today)}
            onChange={(day) => set({ date: day })}
          />
        )}
      </div>
      <Field label="Note" hint={`Optional, up to ${NOTE_MAX} characters.`} className="min-w-0">
        {(props) => (
          <Textarea
            {...props}
            value={note}
            maxLength={NOTE_MAX}
            rows={2}
            placeholder="e.g. Taken the week after the release"
            onChange={(e) => set({ note: e.target.value })}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={save} disabled={fields.length === 0}>
          Save changes
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5 text-sub"
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete round
        </Button>
      </div>
    </section>
  );
}
