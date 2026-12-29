"use client";

import { useRef, useState } from "react";
import { Pencil, Save, Star, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ScalePicker } from "@/components/shared/scale-picker";
import { cn } from "@/lib/utils";
import { QUESTION_ART, VERDICT_ART } from "@/lib/ink/drawings/options/meeting-audit";
import {
  MEETING_VERDICTS,
  type MeetingAudit,
  type MeetingVerdict,
} from "@/lib/stores/workspace-types";
import {
  AUDIT_QUESTIONS,
  AUDIT_QUESTION_IDS,
  CADENCE_LABEL,
  LOW_RATING,
  RATING_SCALE,
  VERDICT_LABEL,
  costWorking,
  draftOf,
  meetingScore,
  ratedCount,
  ratingOf,
  weeklyHours,
  weeklyText,
  type MeetingValues,
} from "@/lib/meeting-audit/model";
import { MeetingForm } from "./meeting-form";
import { CostPicture, RatingSteps } from "./pictures";

const VERDICT_TONE: Record<MeetingVerdict, string> = {
  keep: "text-success",
  change: "text-warning",
  drop: "text-danger",
};

const VERDICT_OPTIONS = MEETING_VERDICTS.map((v) => ({
  value: v,
  label: (
    <span className="inline-flex items-center gap-1 sm:gap-1.5">
      <InkArt drawing={VERDICT_ART[v]} still className="ink-slot h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
      {VERDICT_LABEL[v]}
    </span>
  ),
}));

/** A meeting's name, short enough for a button's name. */
export function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** "Rated 3.4 on average, 5 of 5 questions", or "Not rated yet". */
export function ratingText(a: Pick<MeetingAudit, "ratings">): string {
  const n = ratedCount(a);
  const score = meetingScore(a);
  if (n === 0 || score === null) return "Not rated yet";
  return `Rated ${Math.round(score * 10) / 10} on average, ${n} of ${AUDIT_QUESTION_IDS.length} questions`;
}

export interface MeetingCardProps {
  audit: MeetingAudit;
  /** Person-hours a week of the costliest meeting: what a full tube holds. */
  costliest: number;
  rating: boolean;
  editing: boolean;
  onRate: (a: MeetingAudit, questionId: string, value: number | null) => void;
  onToggleRating: (a: MeetingAudit | null) => void;
  onVerdict: (a: MeetingAudit, verdict: MeetingVerdict | null) => void;
  onEdit: (a: MeetingAudit | null) => void;
  /** `opened` is the meeting as it was when its form opened. */
  onSave: (opened: MeetingAudit, values: MeetingValues) => void;
  onDelete: (a: MeetingAudit) => void;
}

/** The meeting's form, in place of its card. */
function EditForm({
  audit,
  onSave,
  onCancel,
}: {
  audit: MeetingAudit;
  onSave: MeetingCardProps["onSave"];
  onCancel: () => void;
}) {
  const [opened] = useState(audit);
  return (
    <MeetingForm
      initial={draftOf(opened)}
      submitLabel="Save"
      submitIcon={<Save className="h-4 w-4" aria-hidden="true" />}
      withNotes
      autoFocus
      onSave={(values) => onSave(opened, values)}
      onCancel={onCancel}
    />
  );
}

/**
 * One recurring meeting: what it costs a week, its purpose, the team's
 * ratings (in a panel opened one meeting at a time, so each question's
 * group is named once on the page), its verdict and the notes on what to
 * change. Edited in place; deleted with Undo.
 */
export function MeetingCard({
  audit: a,
  costliest,
  rating,
  editing,
  onRate,
  onToggleRating,
  onVerdict,
  onEdit,
  onSave,
  onDelete,
}: MeetingCardProps) {
  const name = shortName(a.meeting);
  const verdictRef = useRef<HTMLDivElement>(null);
  const lows = AUDIT_QUESTIONS.filter((q) => {
    const v = ratingOf(a, q.id);
    return v !== null && v <= LOW_RATING;
  });
  if (editing) {
    return (
      <li id={`meeting-${a.id}`} className="rounded-lg border border-border bg-card p-3">
        <EditForm audit={a} onSave={onSave} onCancel={() => onEdit(null)} />
      </li>
    );
  }
  return (
    <li
      id={`meeting-${a.id}`}
      className="space-y-2 rounded-lg border border-border bg-card p-3 @container"
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <h3
          data-meeting-name={a.id}
          tabIndex={-1}
          className={cn(
            "min-w-0 break-words rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            a.verdict === "drop" && "line-through decoration-2"
          )}
        >
          {a.meeting}
        </h3>
        {a.verdict && (
          <span className={cn("ink-stamp -my-0.5", VERDICT_TONE[a.verdict])}>
            {VERDICT_LABEL[a.verdict]}
          </span>
        )}
      </div>
      <CostPicture audit={a} costliest={costliest} />
      <p className="text-xs text-sub">
        {CADENCE_LABEL[a.cadence]} · {costWorking(a)} ·{" "}
        <span className="font-medium text-text">{weeklyText(weeklyHours(a))}</span>
      </p>
      {a.purpose.trim() && <p className="break-words text-sm text-text">{a.purpose}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-1">
        <RatingSteps audit={a} />
        <p className="text-xs text-sub">
          {ratingText(a)}
          {lows.length > 0 && <> · low on {lows.map((q) => q.label.toLowerCase()).join(", ")}</>}
        </p>
      </div>

      <div ref={verdictRef} className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-sub" aria-hidden="true">
          Verdict
        </span>
        <ToggleGroup<MeetingVerdict>
          label={`Verdict for ${name}`}
          size="sm"
          value={a.verdict ?? null}
          onValueChange={(v) => onVerdict(a, v)}
          options={VERDICT_OPTIONS}
        />
        {a.verdict && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Clear the verdict for ${name}`}
            onClick={() => {
              onVerdict(a, null);
              // Clear goes once it works: focus the verdict's first choice instead.
              requestAnimationFrame(() =>
                verdictRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus()
              );
            }}
          >
            Clear
          </Button>
        )}
      </div>

      {a.notes?.trim() && (
        <div className="rounded-md border border-border bg-surface px-2 py-1.5">
          <p className="text-xs font-medium text-sub">What to change</p>
          <p className="whitespace-pre-line break-words text-sm text-text">{a.notes}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5"
          aria-expanded={rating}
          aria-controls={`meeting-rate-${a.id}`}
          aria-label={`${rating ? "Close the ratings" : "Rate"}: ${name}`}
          onClick={() => onToggleRating(rating ? null : a)}
        >
          <Star aria-hidden="true" />
          {rating ? "Close the ratings" : "Rate"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5"
          aria-label={`Edit: ${name}`}
          onClick={() => onEdit(a)}
        >
          <Pencil aria-hidden="true" />
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 text-sub hover:text-danger"
          aria-label={`Delete: ${name}`}
          onClick={() => onDelete(a)}
        >
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>

      {rating && (
        <div
          id={`meeting-rate-${a.id}`}
          className="space-y-3 rounded-md border border-border bg-surface p-3"
        >
          <p className="text-xs text-sub">
            Rate it with the team: 1 is not at all, 5 is always. Each rating saves as you pick it.
          </p>
          {AUDIT_QUESTIONS.map((q) => (
            <ScalePicker
              key={q.id}
              label={q.label}
              art={QUESTION_ART[q.id]}
              hint={q.question}
              size="sm"
              steps={RATING_SCALE}
              value={ratingOf(a, q.id)}
              onValueChange={(v) => onRate(a, q.id, v)}
              onClear={() => onRate(a, q.id, null)}
              optionsClassName="grid grid-cols-5 sm:inline-flex"
            />
          ))}
        </div>
      )}
    </li>
  );
}
