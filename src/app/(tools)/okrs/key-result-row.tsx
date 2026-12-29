"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ArrowDown, ArrowUp, ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import { TrafficLight } from "@/components/ink/traffic-light";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { KeyResult, KeyResultCheckIn } from "@/lib/stores/workspace-types";
import {
  CHECK_IN_STALE_DAYS,
  CONFIDENCE_BAND_LABEL,
  confidenceBand,
  daysSinceCheckIn,
  isConfidence,
  krBaseline,
  krDirection,
  krPercent,
  krProgressText,
  lastCheckIn,
  type ConfidenceBand,
} from "@/lib/okrs/progress";
import { fmt } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import { focusAfterRemoval } from "@/app/(tools)/sprint-goal/focus";
import { CheckInForm } from "./check-in-form";
import { dayLabel } from "./chart-text";
import { keyResultDraft, type KeyResultValues } from "./forms";
import { KeyResultForm } from "./key-result-form";
import { useReportsOpen } from "./use-reports-open";
import { BAND_LAMP, BAND_PAINT, MeasureRuler } from "./okr-art";

/** Theme tokens per band: the word is always shown too, so colour is never the only cue. */
export const BAND_TONE: Record<ConfidenceBand, string> = {
  "off-track": "border-danger/40 text-danger bg-danger/10",
  "at-risk": "border-warning/40 text-warning bg-warning/10",
  "on-track": "border-success/40 text-success bg-success/10",
};

/** The confidence badge: the score and its band, or "Not scored". */
export function ConfidenceBadge({ confidence }: { confidence: number | null | undefined }) {
  const band = confidenceBand(confidence);
  if (!band || !isConfidence(confidence)) {
    return (
      <span className="inline-flex max-w-full items-center gap-1.5">
        <TrafficLight lit={null} className="h-9" />
        <Badge variant="outline" className="text-sub">
          Confidence not scored
        </Badge>
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <TrafficLight lit={BAND_LAMP[band]} className="h-9" />
      <Badge variant="outline" className={BAND_TONE[band]}>
        Confidence {fmt(confidence)}/10 · {CONFIDENCE_BAND_LABEL[band]}
      </Badge>
    </span>
  );
}

/** A number with the key result's unit: "26%", "640 payments". */
export function withUnit(kr: Pick<KeyResult, "unit">, n: number): string {
  const unit = kr.unit?.trim() ?? "";
  return unit === "%" ? `${fmt(n, 4)}%` : unit ? `${fmt(n, 4)} ${unit}` : fmt(n, 4);
}

type Mode = "view" | "edit" | "check-in";

/** A key result's delete button, where its objective moves focus after a delete (the next one's). */
export const KR_DELETE_SELECTOR = "[data-kr-delete]";
const CHECK_IN_DELETE_SELECTOR = "[data-check-in-delete]";

/**
 * One key result: how far it is from its baseline to its target (lib/okrs),
 * its confidence, its last check-in (flagged after CHECK_IN_STALE_DAYS),
 * and its check-in history. "Check in" records the value on a day; Edit
 * turns the row into its form, in place. The current value only changes
 * through check-ins, so every change has a day.
 */
export function KeyResultRow({
  kr,
  today,
  onEdit,
  onDelete,
  onCheckIn,
  onRemoveCheckIn,
  onFormOpen,
}: {
  kr: KeyResult;
  today: string;
  /** `was` is the key result as its form last read it: what the values are held against. */
  onEdit: (was: KeyResult, values: KeyResultValues) => void;
  onDelete: () => void;
  onCheckIn: (values: Omit<KeyResultCheckIn, "id">) => void;
  onRemoveCheckIn: (checkIn: KeyResultCheckIn) => void;
  /** The row's form opened or closed. */
  onFormOpen: (open: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode>("view");
  useReportsOpen(mode !== "view", onFormOpen);
  const editRef = useRef<HTMLButtonElement>(null);
  const checkInRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLUListElement>(null);
  // The control that opened the form gets focus back when it closes.
  const returnTo = useRef<"edit" | "check-in" | null>(null);
  useEffect(() => {
    if (mode !== "view" || !returnTo.current) return;
    (returnTo.current === "edit" ? editRef : checkInRef).current?.focus();
    returnTo.current = null;
  }, [mode]);
  const close = (from: "edit" | "check-in") => {
    returnTo.current = from;
    setMode("view");
  };

  const title = kr.title.trim() || "Untitled key result";
  const pct = krPercent(kr);
  const direction = krDirection(kr);
  const base = krBaseline(kr);
  const last = lastCheckIn(kr);
  const days = daysSinceCheckIn(kr, today);
  const stale = days !== null && days >= CHECK_IN_STALE_DAYS;
  const history = [...(kr.checkIns ?? [])].reverse();

  /** Delete a check-in; focus moves to the next one's delete, or to "Check in" when none is left. */
  const removeCheckIn = (c: KeyResultCheckIn, index: number) => {
    onRemoveCheckIn(c);
    focusAfterRemoval(historyRef, CHECK_IN_DELETE_SELECTOR, index, () => checkInRef.current);
  };

  if (mode === "edit") {
    return (
      <li className="rounded-md border border-accent/40 bg-bg p-3">
        <KeyResultForm
          initial={keyResultDraft(kr)}
          requireBaseline={base !== null}
          autoFocus
          submitLabel="Save key result"
          onSave={(values) => {
            onEdit(kr, values);
            close("edit");
          }}
          onCancel={() => close("edit")}
        />
      </li>
    );
  }

  return (
    <li className="space-y-2 rounded-md border border-border bg-bg p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <p className="break-words text-sm font-medium text-text">{title}</p>
          {kr.description && (
            <p className="mt-0.5 break-words text-xs text-sub">{kr.description}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            ref={checkInRef}
            type="button"
            size="sm"
            variant="outline"
            className="gap-1"
            aria-expanded={mode === "check-in"}
            aria-label={`Check in on ${title}`}
            onClick={() => setMode(mode === "check-in" ? "view" : "check-in")}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Check in
          </Button>
          <IconButton
            ref={editRef}
            label={`Edit key result: ${title}`}
            icon={<Pencil className="h-3.5 w-3.5" />}
            onClick={() => setMode("edit")}
            className="text-sub hover:text-text"
          />
          <IconButton
            label={`Delete key result: ${kr.title.trim() || "untitled"}`}
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={onDelete}
            className="text-sub hover:text-danger"
            data-kr-delete=""
          />
        </div>
      </div>

      <div className="flex items-start gap-2">
        <div className="min-w-[120px] flex-1">
          <MeasureRuler kr={kr} pct={pct} label={`${title}: ${pct}% of the way`} />
        </div>
        <span className="mt-2.5 w-10 shrink-0 text-right font-data text-sm text-text">{pct}%</span>
      </div>
      <p className="text-xs text-sub">
        <span className="inline-flex max-w-full items-center gap-1">
          {direction === "decrease" ? (
            <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />
          )}
          <span className="sr-only">{direction === "decrease" ? "Going down:" : "Going up:"}</span>
          <span className="min-w-0 text-text">{krProgressText(kr)}</span>
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <ConfidenceBadge confidence={kr.confidence} />
        {last ? (
          <span className={cn(stale ? "text-warning" : "text-sub")}>
            {stale
              ? `No check-in for ${days} days`
              : `Checked in ${dayLabel(last.date)}${days === 0 ? " (today)" : ""}`}
          </span>
        ) : (
          <span className="text-sub">No check-in yet</span>
        )}
        {base === null && (
          <span className="text-sub">
            {direction === "decrease"
              ? "No baseline: it reads 0% until it reaches the target, then 100%. Edit it to set where it started."
              : "No baseline: progress counts from 0. Edit it to set where it started."}
          </span>
        )}
      </div>

      {mode === "check-in" && (
        <CheckInForm
          kr={kr}
          today={today}
          now={withUnit(kr, kr.current)}
          onSave={(values) => {
            onCheckIn(values);
            close("check-in");
          }}
          onCancel={() => close("check-in")}
        />
      )}

      {history.length > 0 && (
        <details className="group rounded-md border border-border bg-surface">
          <summary className="flex min-h-9 cursor-pointer select-none list-none items-center gap-2 px-3 py-1.5 text-xs text-sub [&::-webkit-details-marker]:hidden">
            {history.length === 1 ? "1 check-in" : `${history.length} check-ins`}
            <ChevronDown
              className="ml-auto h-4 w-4 shrink-0 text-sub transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <ul
            ref={historyRef}
            className="ink-thread border-t border-border px-3 py-1"
            aria-label={`Check-ins on ${title}`}
          >
            {history.map((c, i) => {
              const band = confidenceBand(c.confidence);
              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-7 text-xs [--knot:1.1rem]"
                  style={{ "--note": band ? BAND_PAINT[band] : "var(--card)" } as CSSProperties}
                >
                  <span className="font-data text-text">{dayLabel(c.date)}</span>
                  <span className="min-w-0 font-data text-text">{withUnit(kr, c.value)}</span>
                  <span className="text-sub">
                    {krPercent({ ...kr, current: c.value })}% of the way
                  </span>
                  <span className="text-sub">
                    {isConfidence(c.confidence)
                      ? `Confidence ${fmt(c.confidence)}/10`
                      : "Not scored"}
                  </span>
                  {c.note && (
                    <span className="min-w-0 flex-1 basis-40 break-words text-sub">“{c.note}”</span>
                  )}
                  <IconButton
                    // The value tells two check-ins of one day apart.
                    label={`Delete the check-in of ${dayLabel(c.date)} (${withUnit(kr, c.value)}) on ${title}`}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => removeCheckIn(c, i)}
                    className="ml-auto text-sub hover:text-danger"
                    data-check-in-delete=""
                  />
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </li>
  );
}
