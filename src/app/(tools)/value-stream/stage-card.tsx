"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { IconButton } from "@/components/ui/icon-button";
import { BlurInput, BlurTextarea } from "@/components/shared/blur-fields";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { fmt } from "@/lib/charts/chart-text";
import { BOTTLENECK } from "@/lib/ink/drawings/options/value-stream";
import type { ValueStreamStage } from "@/lib/stores/workspace-types";
import { accuracyOf, waitOf, type Bottleneck } from "@/lib/value-stream/summary";
import { STAGE_DESCRIPTION_MAX, STAGE_NAME_MAX, editError } from "./form";
import { AccuracySheets } from "./stream-art";

type NumberField = "processTime" | "leadTime" | "completeAccurate";

/**
 * A number edited in place. It commits on blur or Enter; a blank or
 * impossible value isn't saved (clearing a field used to write 0) and its
 * message shows under the field until it's fixed. Escape puts back the
 * saved value.
 */
function NumberCell({
  label,
  subject,
  value,
  other,
  check,
  onCommit,
  max,
}: {
  label: string;
  /** The stage's name, so the field is named "Lead time (days) of Code review", not one of many alike. */
  subject: string;
  value: number;
  /** The card's other time, which `check` reads. */
  other?: number;
  /** Why the typed text can't be saved, or null. */
  check: (raw: string) => string | null;
  onCommit: (n: number) => void;
  max?: number;
}) {
  const id = useId();
  const [draft, setDraft] = useTypedDraft(String(value));
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ draft, error, check, onCommit });
  latest.current = { draft, error, check, onCommit };
  const seen = useRef(value);
  useEffect(() => {
    // A change from elsewhere (an agent, another device, Undo).
    if (seen.current !== value) {
      seen.current = value;
      setError(null);
      return;
    }
    // Refused for the card's other time (a process time over the lead time),
    // which has changed since: the message follows it, and once the typed
    // value fits it is saved, not left on screen under a reason that is gone.
    const now = latest.current;
    if (!now.error) return;
    const err = now.check(now.draft);
    setError(err);
    if (!err) now.onCommit(Number(now.draft));
  }, [value, other]);
  const commit = () => {
    if (draft.trim() === String(value)) {
      setError(null);
      return;
    }
    const err = check(draft);
    setError(err);
    if (!err) onCommit(Number(draft));
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="min-w-0 text-xs text-sub">
          {label}
          <span className="sr-only"> of {subject}</span>
        </label>
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          max={max}
          value={draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(String(value));
              setError(null);
            }
          }}
          className="h-8 w-[4.5rem] shrink-0 bg-bg border-border font-data"
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export interface StageCardProps {
  stage: ValueStreamStage;
  /** 0-based position in its map. */
  index: number;
  count: number;
  bottleneck: Bottleneck | null;
  onRename: (name: string) => void;
  onDescription: (description: string | undefined) => void;
  onNumber: (field: NumberField, value: number) => void;
  /** Move one place earlier (-1) or later (+1). */
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}

/**
 * One stage of the map, edited in place: its name, description and times,
 * Move earlier / later, and Delete (with Undo, from the page). The
 * bottleneck wears a badge saying how long work waits there.
 */
export function StageCard({
  stage,
  index,
  count,
  bottleneck,
  onRename,
  onDescription,
  onNumber,
  onMove,
  onDelete,
}: StageCardProps) {
  const name = stage.name.trim() || "Unnamed stage";
  // Remounts the name field when an emptied name is put back, so it shows the saved one.
  const [nameKey, setNameKey] = useState(0);
  const isBottleneck = bottleneck?.stage.id === stage.id;
  const wait = waitOf(stage);
  return (
    // The stage as such a map draws it: a process box, and its data box under it.
    <div className="ink-box flex flex-1 flex-col overflow-hidden">
      <div className="relative isolate border-b-[1.75px] border-text">
        <span
          className="ink-tint absolute inset-0 -z-10"
          style={{ background: isBottleneck ? "var(--pigment-warning)" : TOOL_PAINT }}
          aria-hidden="true"
        />
        <div className="space-y-2 p-3">
          <div className="flex items-center gap-1">
            <InkCircle
              decorative
              seed={index}
              paint={isBottleneck ? "warning" : "tool"}
              className="h-8 w-8 font-data text-sm"
            >
              {index + 1}
            </InkCircle>
            <span className="text-xs font-mono text-sub">
              <span className="sr-only">{index + 1}</span>/{count}
            </span>
            <div className="ml-auto flex items-center">
              {/* The data attributes let the page put focus back after a move or a delete. */}
              <IconButton
                label={`Move ${name} earlier`}
                icon={<ArrowLeft aria-hidden="true" />}
                disabled={index === 0}
                onClick={() => onMove(-1)}
                className="text-sub"
                data-stage-move={`${stage.id}:earlier`}
              />
              <IconButton
                label={`Move ${name} later`}
                icon={<ArrowRight aria-hidden="true" />}
                disabled={index === count - 1}
                onClick={() => onMove(1)}
                className="text-sub"
                data-stage-move={`${stage.id}:later`}
              />
              <IconButton
                label={`Delete stage ${name}`}
                icon={<Trash2 aria-hidden="true" />}
                onClick={onDelete}
                className="text-sub hover:text-danger"
                data-stage-delete={stage.id}
              />
            </div>
          </div>
          {isBottleneck && bottleneck && (
            <div className="flex items-center gap-2">
              <InkArt drawing={BOTTLENECK} still rich className="h-12 w-12 shrink-0" />
              <Badge
                variant="outline"
                className="min-w-0 text-balance border-warning/50 bg-warning/10 px-2 text-warning"
              >
                Bottleneck: waits {fmt(bottleneck.waitDays)}&nbsp;d, {fmt(bottleneck.sharePct, 0)}%
                of the lead time
              </Badge>
            </div>
          )}
          <BlurInput
            key={nameKey}
            value={stage.name}
            // An emptied name puts the old one back rather than leaving a blank stage.
            onCommit={(v) =>
              v.trim() ? onRename(v.trim().slice(0, STAGE_NAME_MAX)) : setNameKey((k) => k + 1)
            }
            aria-label={`Name of stage ${index + 1}`}
            maxLength={STAGE_NAME_MAX}
            className="h-8 bg-bg border-border text-sm"
          />
          <BlurTextarea
            value={stage.description ?? ""}
            onCommit={(v) =>
              onDescription(v.trim() ? v.trim().slice(0, STAGE_DESCRIPTION_MAX) : undefined)
            }
            placeholder="Description (optional)"
            rows={2}
            className="bg-bg border-border resize-none text-xs leading-normal"
            aria-label={`Description of ${name}`}
          />
        </div>
      </div>
      <div className="flex-1 space-y-2 p-3">
        <NumberCell
          label="Process time (days)"
          subject={name}
          value={stage.processTime}
          other={stage.leadTime}
          check={(raw) => editError(stage, "processTime", raw)}
          onCommit={(n) => onNumber("processTime", n)}
        />
        <NumberCell
          label="Lead time (days)"
          subject={name}
          value={stage.leadTime}
          other={stage.processTime}
          check={(raw) => editError(stage, "leadTime", raw)}
          onCommit={(n) => onNumber("leadTime", n)}
        />
        <NumberCell
          label="%C/A"
          subject={name}
          value={stage.completeAccurate}
          max={100}
          check={(raw) => editError(stage, "completeAccurate", raw)}
          onCommit={(n) => onNumber("completeAccurate", n)}
        />
        <AccuracySheets percent={accuracyOf(stage)} />
        <p className="pt-1 text-xs text-sub">Waits {fmt(wait)} d</p>
      </div>
    </div>
  );
}

const TOOL_PAINT = "var(--tool-pigment, var(--pigment-accent))";
