"use client";

/**
 * One hypothesis: its four lines, where it came from (a riskiest
 * assumption, an experiment, a Cynefin item), what it still needs, its
 * target and measured result with the verdict that result suggests, and
 * its status and days. The status, the days, the result and what was
 * learned are edited right on the card; Edit opens every field in place.
 * Each change goes through lib/hypotheses' validateHypothesis, as the
 * agent's set_status, record_result and update_hypothesis do, so a
 * hand-off draft can't run without what we'll do and the success metric,
 * and no day lands in the future or before the day it was raised.
 */

import Link from "@/components/motion/transition-link";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { CheckCircle2, FlaskConical, Gauge, PackageCheck, Pencil, Trash2 } from "lucide-react";
import { SourceLink } from "@/components/handoff/source-link";
import { InkArt } from "@/components/ink/ink-art";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { DayInput } from "@/components/shared/day-input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import type {
  AbTest,
  Hypothesis,
  HypothesisMeasuredBy,
  HypothesisStatus,
  Okr,
  ProductMetric,
} from "@/lib/stores/workspace-types";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { listAnd } from "@/lib/charts/chart-text";
import { testsOfHypothesis } from "@/lib/experiments/tests";
import {
  abResultUpdate,
  isDue,
  measuredByText,
  readMeasure,
  readSuggestion,
  resultFor,
  shippedText,
  testToRead,
} from "@/lib/hypotheses/value";
import { MeasuredByEditor } from "./value-checks";
import {
  HYPOTHESIS_STATUSES,
  HYPOTHESIS_TEXT_MAX,
  formatMetric,
  hypothesisDraftFrom,
  isResolved,
  missingFields,
  suggestionText,
  validateHypothesis,
  type HypothesisDraft,
  type HypothesisValues,
} from "@/lib/hypotheses/model";
import { draftArrow, nib } from "@/lib/ink/draft";
import {
  DRAFTED,
  FELL,
  FINISH,
  HELD_UP,
  IN_THE_FLASK,
  LEVER,
  MAGNIFIER,
  UNSURE,
} from "@/lib/ink/drawings/options/hypothesis-tracker";
import type { InkDrawing } from "@/lib/ink/types";
import { isExampleId } from "@/lib/utils/example-id";
import { cn } from "@/lib/utils";
import { HypothesisEditor } from "./hypothesis-form";
import { SELECT_CLASS } from "./hypothesis-fields";
import { TargetRuler } from "./target-ruler";
import { STATUS_LABEL, missingText, statusLabel, targetText } from "./view";

const STATUS_TONE: Record<HypothesisStatus, string> = {
  drafted: "border-border text-sub",
  running: "border-info/40 bg-info/10 text-info",
  // The state a test ends in is stamped on its card.
  validated: "text-success",
  invalidated: "text-danger",
  inconclusive: "text-warning",
};

const STATUS_ART: Record<HypothesisStatus, InkDrawing> = {
  drafted: DRAFTED,
  running: IN_THE_FLASK,
  validated: HELD_UP,
  invalidated: FELL,
  inconclusive: UNSURE,
};

/** What a value check and the A/B line read (P2.5): the product metrics, OKRs and A/B tests. */
export interface CardContext {
  metrics: readonly ProductMetric[];
  okrs: readonly Okr[];
  tests: readonly AbTest[];
}

/** A value-check write the page makes, with Undo where it sets a result (P2.5). */
export type ValueAction =
  | { kind: "read-measure" }
  | { kind: "use-ab"; testId: string }
  | { kind: "measured-by"; measuredBy: HypothesisMeasuredBy | null };

const NO_CONTEXT: CardContext = { metrics: [], okrs: [], tests: [] };

export interface HypothesisCardProps {
  hypothesis: Hypothesis;
  today: string;
  /**
   * Save checked values over the row (an edit, a status, a day, a result).
   * `h` is the row they were read from: what was changed since stays.
   */
  onSave: (h: Hypothesis, values: HypothesisValues, what: CardChange) => void;
  onRemove: (h: Hypothesis) => void;
  context?: CardContext;
  onValueAction?: (h: Hypothesis, action: ValueAction) => void;
}

/** What a save changed, for the page's announcement and history. */
export type CardChange = "edit" | "status" | "raised" | "resolved" | "result" | "outcome";

const firstError = (errors: Partial<Record<string, string>>) =>
  Object.values(errors).find(Boolean) ?? null;

export function HypothesisCard({
  hypothesis: h,
  today,
  onSave,
  onRemove,
  context = NO_CONTEXT,
  onValueAction,
}: HypothesisCardProps) {
  const [editing, setEditing] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [statusError, setStatusError] = useState<{ message: string; detail: boolean } | null>(null);
  const [outcomeError, setOutcomeError] = useState<string | null>(null);
  const titleId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLSelectElement>(null);
  const refocusEdit = useRef(false);
  const measureRef = useRef<HTMLButtonElement>(null);
  const refocusMeasure = useRef(false);
  /** Words typed in "What we learned" that the row's check refused, held until it passes. */
  const heldOutcome = useRef<string | null>(null);

  const missing = missingFields(h);
  const resolved = isResolved(h.status);
  const title = h.believe?.trim() || "Untitled hypothesis";

  // Value checks and the A/B line (P2.5), read live from the workspace.
  const sources = { metrics: context.metrics, okrs: context.okrs };
  const due = isDue(h, today);
  const shippedLine = shippedText(h);
  const measuredLine = measuredByText(h.measuredBy, sources);
  const read = readMeasure(h, sources);
  const test = testToRead(h, context.tests);
  // Read the way the target wants the rate to move, as the line under it does.
  const abResult = test ? resultFor(h, test) : null;
  const abUse = test ? abResultUpdate(h, test) : null;
  // The measured result against the target (`shown`), and what B against A
  // says about it. That stands over a result that is the test's own number.
  const { own: shown, compared, earlier } = readSuggestion(h, context.tests);
  // A follow-up that is planned or still running: linked, with nothing to say yet.
  const alsoLinked = testsOfHypothesis(context.tests, h.id).filter(
    (t) => t.id !== test?.id && t.id !== earlier?.test.id
  );
  const percentTarget = h.target?.unit?.trim() === "%";

  useEffect(() => {
    if (editing || !refocusEdit.current) return;
    refocusEdit.current = false;
    editRef.current?.focus();
  }, [editing]);

  // The "Measured by" editor closed: focus goes back to the button that opened it.
  useEffect(() => {
    if (measuring || !refocusMeasure.current) return;
    refocusMeasure.current = false;
    measureRef.current?.focus();
  }, [measuring]);
  const closeMeasuring = () => {
    refocusMeasure.current = true;
    setMeasuring(false);
  };
  /** "Read the metric", "Use the A/B result": the button goes once used, so focus moves next to it. */
  const takeReading = (e: MouseEvent<HTMLButtonElement>, action: ValueAction) => {
    const pressed = e.currentTarget;
    onValueAction?.(h, action);
    requestAnimationFrame(() => {
      // The measure's button is away while its editor is open.
      if (!pressed.isConnected) (measureRef.current ?? editRef.current)?.focus();
    });
  };

  /**
   * The saved row with `patch` typed over it, checked as the editor checks
   * it. `latest` is the latest day allowed (today unless said otherwise).
   */
  const check = (patch: Partial<HypothesisDraft>, latest = today) =>
    validateHypothesis({ ...hypothesisDraftFrom(h), ...patch }, latest, { stored: h });

  /** A result's day: the one already stamped, else today (or the raised day when an agent's is later). */
  const resultDay = () => {
    const kept = (h.resolvedAt ?? "").slice(0, 10);
    if (kept) return kept;
    const raised = (h.raisedAt ?? "").slice(0, 10);
    return raised > today ? raised : today;
  };

  /** Apply `status`; true once saved, else the reason shows under the status. */
  const setStatus = (status: HypothesisStatus): boolean => {
    if (status === h.status) return false;
    const day = isResolved(status) ? resultDay() : "";
    // Over MCP an agent's raised day is the server's, which can be the
    // user's tomorrow: the result may then come on that day, as the agent's
    // set_status allows, rather than be refused as a future day.
    const r = check({ status, resolvedAt: day }, day > today ? day : today);
    if (!r.ok) {
      const detail = Boolean(r.errors.willDo || r.errors.successMetric);
      setStatusError({
        message: detail
          ? `Add ${missingText(missing)} before it moves on.`
          : (firstError(r.errors) ?? "This change can't be saved."),
        detail,
      });
      return false;
    }
    setStatusError(null);
    onSave(h, r.values, "status");
    return true;
  };

  /** "Mark validated": the button goes once applied, so focus moves to the status it set. */
  const markSuggested = (verdict: HypothesisStatus) => {
    // Left alone when the card leaves the filter: the page then focuses the next card.
    if (setStatus(verdict)) requestAnimationFrame(() => statusRef.current?.focus());
  };
  const markButton = (verdict: "validated" | "invalidated") =>
    h.status === verdict ? null : (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1"
        // The visible words first, so speech input can say them.
        aria-label={`Mark ${verdict}: “${title}”`}
        onClick={() => markSuggested(verdict)}
      >
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Mark {verdict}
      </Button>
    );

  /**
   * "What we learned", saved on leaving the field. The whole row is
   * checked, so an older row with a result but no result day refuses it
   * until that day is picked: the reason shows under the field, the words
   * stay in it, and they are saved once the row changes and passes.
   */
  function commitOutcome(v: string) {
    const r = check({ outcome: v });
    if (!r.ok) {
      heldOutcome.current = v;
      setOutcomeError(
        r.errors.outcome ??
          `Not saved yet. ${firstError(r.errors) ?? "This change can't be saved."}`
      );
      return;
    }
    heldOutcome.current = null;
    setOutcomeError(null);
    onSave(h, r.values, "outcome");
  }
  useEffect(() => {
    if (heldOutcome.current !== null) commitOutcome(heldOutcome.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per change of the stored row
  }, [h]);

  /** The editor holds every field, "What we learned" as stored: words held back are dropped. */
  const startEditing = () => {
    heldOutcome.current = null;
    setOutcomeError(null);
    setEditing(true);
  };

  const dayCheck = (key: "raisedAt" | "resolvedAt") => (day: string) => {
    const r = check({ [key]: day });
    return r.ok ? null : (r.errors[key] ?? firstError(r.errors));
  };

  if (editing) {
    return (
      <HypothesisEditor
        hypothesis={h}
        today={today}
        onSave={(values) => {
          onSave(h, values, "edit");
          refocusEdit.current = true;
          setEditing(false);
          setStatusError(null);
        }}
        onCancel={() => {
          refocusEdit.current = true;
          setEditing(false);
        }}
      />
    );
  }

  const known = (HYPOTHESIS_STATUSES as readonly string[]).includes(h.status);

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "space-y-3 rounded-lg border p-3 @container sm:p-4",
        resolved ? "border-border bg-surface" : "border-border bg-card",
        missing.length > 0 && "border-warning/40"
      )}
    >
      {/* The state's picture stands by the word that names it, and on a wider card by the title too. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-2 print:block print:space-y-2">
        {STATUS_ART[h.status] && (
          <InkArt
            drawing={STATUS_ART[h.status]}
            still
            rich
            className="col-start-1 row-start-2 h-11 w-11 sm:row-span-2 sm:row-start-1 sm:h-14 sm:w-14"
          />
        )}
        <div className="col-span-2 col-start-1 row-start-1 min-w-0 sm:col-span-1 sm:col-start-2">
          <p className="text-xs text-sub">We believe</p>
          <h3 id={titleId} className="break-words text-sm font-medium text-text">
            {title}
          </h3>
          {/* Sent from another tool: a riskiest assumption, an experiment, a Cynefin item. */}
          <SourceLink sourceRef={h.sourceRef} className="mt-1" />
          {shippedLine && (
            <p className="mt-1 flex items-start gap-1 break-words text-xs text-sub">
              <PackageCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{shippedLine}</span>
            </p>
          )}
        </div>
        <div className="col-start-3 row-start-1 flex shrink-0 items-start">
          <IconButton
            ref={editRef}
            label={`Edit ${title}`}
            icon={<Pencil className="h-4 w-4" />}
            className="text-sub hover:text-text"
            // Where focus goes when the card next to it is deleted or leaves the filter.
            data-hypothesis-edit={h.id}
            onClick={startEditing}
          />
          <IconButton
            label={`Delete ${title}`}
            icon={<Trash2 className="h-4 w-4" />}
            className="text-sub hover:text-danger"
            onClick={() => onRemove(h)}
          />
        </div>
        <div className="col-span-2 col-start-2 row-start-2 flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              resolved
                ? "ink-stamp"
                : "inline-flex items-center rounded-full border px-2 py-0.5 text-xs",
              STATUS_TONE[h.status] ?? "border-border text-sub"
            )}
          >
            {statusLabel(h.status)}
          </span>
          {missing.length > 0 && (
            <span className="inline-flex items-center rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-warning">
              Needs detail: {missingText(missing)}
            </span>
          )}
          {due && (
            <span className="inline-flex items-center rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-warning">
              Due
            </span>
          )}
          {isExampleId(h.id) && (
            <span className="inline-flex items-center rounded-full border border-info/30 px-2 py-0.5 text-xs text-info">
              Example
            </span>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-x-9 gap-y-5 text-sm @lg:grid-cols-3">
        <Line art={LEVER} term="We will" value={h.willDo} missing={missing.includes("willDo")} />
        <Line art={MAGNIFIER} follows term="To learn" value={h.toLearn} />
        <Line
          art={FINISH}
          follows
          term="Success looks like"
          value={h.successMetric}
          missing={missing.includes("successMetric")}
        />
      </dl>

      {(h.experiment || h.description) && (
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          {h.experiment && <Line term="Experiment" value={h.experiment} small />}
          {h.description && <Line term="Context" value={h.description} small />}
        </dl>
      )}

      {h.target && (
        <div className="space-y-2 rounded-md border border-border bg-surface-deep p-2.5">
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 @lg:grid-cols-2 @2xl:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-2">
              <p className="text-sm text-text">
                <span className="text-sub">Target: </span>
                {targetText(h.target)}
              </p>
              <ResultInput hypothesis={h} check={check} onSave={(v) => onSave(h, v, "result")} />
            </div>
            <TargetRuler target={h.target} actual={h.actual} met={shown?.met} />
          </div>
          {shown && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <p className={cn("min-w-0", shown.met ? "text-success" : "text-danger")}>
                {suggestionText(h)}
              </p>
              {markButton(shown.verdict)}
            </div>
          )}
        </div>
      )}

      {onValueAction && (
        <div className="space-y-1.5 text-xs">
          {measuring ? (
            <MeasuredByEditor
              current={h.measuredBy}
              metrics={context.metrics}
              okrs={context.okrs}
              onSave={(m) => {
                closeMeasuring();
                onValueAction(h, { kind: "measured-by", measuredBy: m });
              }}
              onCancel={closeMeasuring}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={cn(
                  "flex min-w-0 items-start gap-1",
                  measuredLine ? "text-text" : "text-sub"
                )}
              >
                <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sub" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  {measuredLine ? `Measured by ${measuredLine}` : "Measured by: not set"}
                </span>
              </span>
              <Button
                ref={measureRef}
                type="button"
                size="sm"
                variant="ghost"
                className="h-auto md-fine:h-auto px-1.5 py-0.5 text-xs"
                // The visible words first, so speech input can say them.
                aria-label={`${h.measuredBy ? "Change" : "Set it:"} how “${title}” is measured`}
                onClick={() => setMeasuring(true)}
              >
                {h.measuredBy ? "Change" : "Set it"}
              </Button>
            </div>
          )}

          {!resolved && read.state === "ready" && h.actual !== read.reading.value && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Read the metric: “${title}”`}
                onClick={(e) => takeReading(e, { kind: "read-measure" })}
              >
                Read the metric
              </Button>
              <span className="min-w-0 text-sub">
                {read.measure.name} read {formatMetric(read.reading.value, read.measure.unit)} on{" "}
                {read.reading.date}
              </span>
            </div>
          )}
          {!resolved && read.state === "no_reading" && (
            <p className="text-sub">
              No reading of {read.measure.name} on or after {read.checkOn} yet.
            </p>
          )}
          {!resolved && read.state === "no_target" && (
            <p className="text-sub">Set a target to read the metric.</p>
          )}

          {test ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex min-w-0 items-start gap-1 break-words text-text">
                  <FlaskConical
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sub"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    A/B test: {test.name} · {abResult ? abResult.verdict : "no counts yet"}
                  </span>
                </p>
                {abUse?.ok && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Use the A/B result: “${title}”`}
                    onClick={(e) => takeReading(e, { kind: "use-ab", testId: test.id })}
                  >
                    Use the A/B result
                  </Button>
                )}
              </div>
              {compared && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 break-words text-text">
                    {compared.reading}
                    {/* Said once: under the measured result when that gives the same verdict. */}
                    {compared.verdict && shown?.verdict !== compared.verdict
                      ? ` Suggested verdict: ${compared.verdict}.`
                      : ""}
                  </p>
                  {compared.verdict &&
                    shown?.verdict !== compared.verdict &&
                    markButton(compared.verdict)}
                </div>
              )}
              {earlier && <p className="break-words text-text">{earlier.text}</p>}
              {alsoLinked.length > 0 && (
                <p className="break-words text-sub">
                  Also linked: {listAnd(alsoLinked.map((t) => `“${t.name || "Untitled"}”`))}.
                </p>
              )}
            </>
          ) : (
            h.status === "running" &&
            percentTarget && (
              <p>
                <Link
                  href={`/ab-calculator?hypothesis=${encodeURIComponent(h.id)}`}
                  className="text-accent underline underline-offset-2"
                >
                  Plan an A/B test
                </Link>
              </p>
            )
          )}
        </div>
      )}

      <div className="flex flex-wrap items-start gap-3 border-t border-border pt-2">
        {/* Level with the date boxes, which have a word over them. */}
        <Field label={`Status of ${title}`} hideLabel className="w-full sm:w-40 sm:pt-5">
          {(props) => (
            <select
              {...props}
              ref={statusRef}
              className={SELECT_CLASS}
              value={h.status}
              onChange={(e) => setStatus(e.target.value as HypothesisStatus)}
            >
              {!known && <option value={h.status}>{h.status}</option>}
              {HYPOTHESIS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-sub" aria-hidden="true">
            Raised on
          </span>
          <DayInput
            label={`Raised on, ${title}`}
            value={(h.raisedAt ?? "").slice(0, 10)}
            max={today}
            validate={dayCheck("raisedAt")}
            onCommit={(day) => {
              const r = check({ raisedAt: day });
              if (r.ok) onSave(h, r.values, "raised");
            }}
            inputClassName="h-9 w-40"
          />
        </div>
        {resolved && (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-sub" aria-hidden="true">
              Result on
            </span>
            <DayInput
              label={`Result on, ${title}`}
              value={(h.resolvedAt ?? "").slice(0, 10)}
              min={(h.raisedAt ?? "").slice(0, 10) || undefined}
              max={today}
              validate={dayCheck("resolvedAt")}
              onCommit={(day) => {
                const r = check({ resolvedAt: day });
                if (r.ok) onSave(h, r.values, "resolved");
              }}
              inputClassName="h-9 w-40"
            />
          </div>
        )}
      </div>
      {statusError && (
        <div className="flex flex-wrap items-center gap-2 text-xs" role="alert">
          <p className="text-danger">{statusError.message}</p>
          {statusError.detail && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setStatusError(null);
                startEditing();
              }}
            >
              Add the detail
            </Button>
          )}
        </div>
      )}

      {(resolved || h.outcome) && (
        <Field label="What we learned" className="gap-1" error={outcomeError ?? undefined}>
          {(props) => (
            <BlurTextarea
              id={props.id}
              rows={2}
              value={h.outcome ?? ""}
              maxLength={Math.max(HYPOTHESIS_TEXT_MAX, (h.outcome ?? "").length)}
              placeholder="What did the test show?"
              className="resize-none text-sm"
              onCommit={commitOutcome}
            />
          )}
        </Field>
      )}
    </article>
  );
}

/** The way from one step of the test to the next. */
const { shaft, head } = draftArrow(2, 8, 26, 8, { seed: 5, head: 7 });
const NEXT = [nib(shaft, 2.2, 5), nib(head, 2.2, 5)];

function Line({
  art,
  follows = false,
  term,
  value,
  missing = false,
  small = false,
}: {
  /** A step of the test has a picture. */
  art?: InkDrawing;
  /** An arrow leads to it from the step before: beside it, or above it on a phone. */
  follows?: boolean;
  term: string;
  value: string | undefined;
  missing?: boolean;
  small?: boolean;
}) {
  const text = (value ?? "").trim();
  return (
    <div className={cn("min-w-0", art && "relative min-h-9 pl-12 print:pl-0")}>
      {follows && (
        <svg
          viewBox="0 0 28 16"
          className="absolute -top-4 left-2.5 h-3 w-5 rotate-90 @lg:-left-8 @lg:top-3 @lg:h-4 @lg:w-7 @lg:rotate-0"
          aria-hidden="true"
          focusable="false"
        >
          {NEXT.map((d) => (
            <path key={d} className="ink-fill-ink" d={d} />
          ))}
        </svg>
      )}
      {art && <InkArt drawing={art} still className="absolute left-0 top-0.5 h-9 w-9" />}
      <dt className="text-xs text-sub">{term}</dt>
      <dd
        className={cn(
          "whitespace-pre-line break-words",
          small ? "text-xs" : "text-sm",
          text ? "text-text" : missing ? "text-warning" : "text-sub"
        )}
      >
        {text || (missing ? "Needed before it runs" : "—")}
      </dd>
    </div>
  );
}

/**
 * The measured result, saved when the field is left or on Enter. Blank
 * clears it (never 0); something that isn't a number is refused, and the
 * stored result stays.
 */
function ResultInput({
  hypothesis: h,
  check,
  onSave,
}: {
  hypothesis: Hypothesis;
  check: (patch: Partial<HypothesisDraft>) => ReturnType<typeof validateHypothesis>;
  onSave: (values: HypothesisValues) => void;
}) {
  const stored = typeof h.actual === "number" && Number.isFinite(h.actual) ? String(h.actual) : "";
  const [draft, setDraft] = useTypedDraft(stored);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [stored]);
  const commit = () => {
    if (draft.trim() === stored) {
      setError(null);
      return;
    }
    const r = check({ actual: draft });
    if (!r.ok) {
      setError(r.errors.actual ?? firstError(r.errors));
      return;
    }
    setError(null);
    onSave(r.values);
  };
  const unit = h.target?.unit?.trim();
  return (
    <Field
      label={`Measured result${unit ? ` (${unit})` : ""}`}
      hint={stored ? undefined : "Blank until measured."}
      error={error ?? undefined}
      className="max-w-xs gap-1"
    >
      {(props) => (
        <Input
          {...props}
          inputMode="decimal"
          className="h-9"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setDraft(stored);
              setError(null);
            }
          }}
        />
      )}
    </Field>
  );
}
