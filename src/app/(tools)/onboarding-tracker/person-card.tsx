"use client";

import { useMemo } from "react";
import { Check, Pencil, Trash2, UserPlus } from "lucide-react";
import { InkCircle, StepMark } from "@/components/ink/ink-circle";
import { PersonBadge } from "@/components/ink/person-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { BlurInput } from "@/components/shared/blur-fields";
import { InlineItemEditor, useInlineEdit } from "@/components/shared/inline-item-editor";
import { PastDayInput } from "@/components/shared/past-day-input";
import { cn } from "@/lib/utils";
import { TargetField } from "./fields";
import type { JourneyStop } from "./journey";
import { JourneyLine } from "./journey-line";
import {
  MARK_LABELS,
  dayOf,
  daysToComplete,
  isIsoDay,
  markOf,
  milestoneStatus,
  type Milestone,
  type Onboardee,
} from "./model";
import { PersonForm, type PersonValues } from "./person-form";

/** "Day 12", "Starts in 3 days", or "No start date". */
export function dayLabel(day: number | null): string {
  if (day === null) return "No start date";
  if (day < 0) return `Starts in ${-day === 1 ? "1 day" : `${-day} days`}`;
  return `Day ${day}`;
}

function MilestoneRow({
  person,
  milestone: m,
  today,
  elapsed,
  next,
  linkDone,
  onToggle,
  onPatch,
}: {
  person: Onboardee;
  milestone: Milestone;
  today: string;
  elapsed: number;
  /** The first one still to reach. */
  next: boolean;
  /** The way on to the row under it is walked; undefined on the last one. */
  linkDone?: boolean;
  onToggle: () => void;
  onPatch: (patch: Partial<Milestone>) => void;
}) {
  const edit = useInlineEdit();
  const completed = Boolean(m.completedAt);
  const status = milestoneStatus(elapsed, m, person.milestones);
  const days = daysToComplete(person, m);
  const mark = markOf(m);
  return (
    <li className="flex gap-2">
      {/* The way from one milestone to the next, down the row's left. */}
      <div className="flex shrink-0 flex-col items-center pt-1.5 pointer-coarse:pt-0">
        <button
          type="button"
          onClick={onToggle}
          className="group flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 transition min-touch-coarse"
          role="checkbox"
          aria-checked={completed}
          aria-label={`${m.name} (${person.name})`}
        >
          {completed ? (
            <StepMark state="done" seed={m.targetDays} className="h-8 w-8" decorative />
          ) : (
            <InkCircle
              seed={m.targetDays}
              paint={status === "overdue" ? "danger" : next ? "tool" : undefined}
              tone={status === "overdue" || next ? "ink" : "sub"}
              className="h-8 w-8"
              decorative
            >
              {/* High contrast has no paint: there a late one is a solid dot. */}
              {status === "overdue" && (
                <span className="absolute hidden h-4 w-4 rounded-full bg-danger group-hover:opacity-0 [.hc_&]:block" />
              )}
              <Check className="h-4 w-4 text-transparent group-hover:text-text" />
            </InkCircle>
          )}
        </button>
        {linkDone !== undefined && (
          <span
            aria-hidden="true"
            className={cn(
              "-mb-3.5 mt-0.5 w-0 flex-1 border-l-[2.5px] pointer-coarse:-mb-2",
              linkDone ? "border-text" : "border-dotted border-sub"
            )}
          />
        )}
      </div>
      <div
        className={cn(
          "min-w-0 flex-1 rounded-md border p-2",
          completed
            ? "border-success/40 bg-success/5"
            : status === "overdue"
              ? "border-danger/40 bg-danger/5"
              : "border-border bg-bg"
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {edit.editing ? (
              <InlineItemEditor
                label="Edit milestone"
                title={m.name}
                titleLabel="Milestone name"
                titleMaxLength={80}
                className="min-w-0 flex-1 basis-40"
                onDone={(next, opts) => {
                  if (next) onPatch({ name: next.title });
                  edit.stop(opts);
                }}
              />
            ) : (
              <button
                ref={edit.triggerRef}
                type="button"
                onClick={edit.start}
                className="group inline-flex max-w-full items-center gap-1 rounded text-left text-sm font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={`Rename ${m.name} (${person.name})`}
              >
                <span className="min-w-0">{m.name}</span>
                <Pencil
                  className="h-3 w-3 text-sub opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                  aria-hidden="true"
                />
              </button>
            )}
            <span className="inline-flex items-center gap-1 text-xs text-sub font-data">
              target
              <TargetField
                value={m.targetDays}
                label={`Target days for ${m.name} (${person.name})`}
                onCommit={(targetDays) => onPatch({ targetDays })}
              />
            </span>
            {mark && <span className="text-xs text-sub">· {MARK_LABELS[mark]}</span>}
            {completed && days !== null && (
              <span className="text-xs text-success font-data">done in {days}d</span>
            )}
            {status === "overdue" && <span className="text-xs text-danger font-data">overdue</span>}
            {status === "due-soon" && <span className="text-xs text-sub font-data">due soon</span>}
          </div>
          {completed && (
            <label className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-xs text-sub">
              Reached on
              {/* Backdated to when it happened; never emptied, past today or before the start. */}
              <PastDayInput
                value={m.completedAt ?? ""}
                min={isIsoDay(person.startDate) ? person.startDate : undefined}
                max={today}
                label={`${m.name} (${person.name}) reached on`}
                onCommit={(completedAt) => onPatch({ completedAt })}
                className="h-8 w-auto min-w-0 max-w-full border-border bg-surface text-xs"
              />
            </label>
          )}
          <BlurInput
            value={m.notes ?? ""}
            onCommit={(v) => onPatch({ notes: v.trim() || undefined })}
            placeholder="Note (optional)"
            className="bg-surface border-border h-7 text-xs"
            aria-label={`Note for ${m.name} (${person.name})`}
          />
        </div>
      </div>
    </li>
  );
}

/**
 * One new joiner: who, since when, their milestones (tick to mark one
 * reached today, then backdate it; rename or retarget it in place), and
 * their details edited in place.
 */
export function PersonCard({
  person: p,
  today,
  onRoster,
  offerAddToRoster,
  onToggle,
  onPatchMilestone,
  onSaveDetails,
  onAddToRoster,
  onRemove,
}: {
  person: Onboardee;
  today: string;
  /** Whether their name is on the Team roster. */
  onRoster: boolean;
  offerAddToRoster: boolean;
  onToggle: (m: Milestone) => void;
  onPatchMilestone: (m: Milestone, patch: Partial<Milestone>) => void;
  onSaveDetails: (values: PersonValues) => void;
  onAddToRoster: () => void;
  /** Remove them; the pressed button says where focus goes next. */
  onRemove: (button: HTMLElement) => void;
}) {
  // The form replaces the Edit button; Save and Cancel give focus back to it.
  const edit = useInlineEdit();
  const day = dayOf(p, today);
  const completedCount = p.milestones.filter((m) => m.completedAt).length;
  const next = p.milestones.findIndex((m) => !m.completedAt);
  const stops = useMemo(
    () =>
      p.milestones.map((m, i): JourneyStop => {
        const status = milestoneStatus(day ?? 0, m, p.milestones);
        return {
          day: m.targetDays,
          state: status === "done" || status === "overdue" ? status : i === next ? "next" : "later",
        };
      }),
    [p.milestones, day, next]
  );
  return (
    <Card data-person={p.id} className="bg-surface border-border">
      <CardContent className="p-4 space-y-3">
        {edit.editing ? (
          <PersonForm
            initial={{
              name: p.name,
              role: p.role ?? "",
              buddy: p.buddy ?? "",
              startDate: p.startDate,
              description: p.description ?? "",
            }}
            submitLabel="Save"
            offerAddToRoster={offerAddToRoster}
            focusOnOpen
            onSave={(values) => {
              onSaveDetails(values);
              edit.stop({ refocus: true });
            }}
            onCancel={() => edit.stop({ refocus: true })}
          />
        ) : (
          <div className="flex flex-col xs:flex-row xs:items-start xs:justify-between gap-2">
            <div className="flex min-w-0 items-start gap-3">
              {/* The joiner, with their buddy at their side. */}
              <span className="flex shrink-0 items-end" aria-hidden="true">
                <PersonBadge name={p.name || "?"} className="h-11 w-11 text-sm" />
                {p.buddy && <PersonBadge name={p.buddy} className="-ml-2.5 h-7 w-7 text-xs" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-text break-words">
                  {p.name}
                  {p.role && <span className="text-sub font-normal ml-2">· {p.role}</span>}
                </div>
                <div className="text-xs text-sub mt-0.5">
                  {p.startDate
                    ? `${day !== null && day < 0 ? "Starts" : "Started"} ${p.startDate}`
                    : "No start date"}{" "}
                  · {dayLabel(day)} ·{" "}
                  {p.milestones.length === 0
                    ? "no milestones"
                    : `${completedCount}/${p.milestones.length} milestones`}
                  {p.buddy && ` · buddy ${p.buddy}`}
                </div>
                {p.description && (
                  <div className="text-xs text-sub mt-1 whitespace-pre-wrap">{p.description}</div>
                )}
              </div>
            </div>
            <div className="flex min-w-24 flex-wrap items-center gap-1 xs:justify-end">
              {!onRoster && offerAddToRoster && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="gap-1 text-xs text-sub hover:text-text"
                  onClick={onAddToRoster}
                  aria-label={`Add ${p.name} to the team`}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add to the team
                </Button>
              )}
              <IconButton
                ref={edit.triggerRef}
                label={`Edit ${p.name}`}
                icon={<Pencil className="w-3.5 h-3.5" />}
                className="h-8 w-8 text-sub hover:text-text"
                onClick={edit.start}
              />
              <IconButton
                label={`Remove ${p.name}`}
                icon={<Trash2 className="w-3.5 h-3.5" />}
                className="h-8 w-8 text-sub hover:text-danger"
                onClick={(e) => onRemove(e.currentTarget)}
              />
            </div>
          </div>
        )}

        <JourneyLine stops={stops} today={day} startDate={p.startDate} />

        {p.milestones.length > 0 && (
          <ul className="space-y-2" aria-label={`Milestones for ${p.name}`}>
            {p.milestones.map((m, i) => (
              <MilestoneRow
                key={m.id}
                person={p}
                milestone={m}
                today={today}
                elapsed={day ?? 0}
                next={i === next}
                linkDone={
                  i < p.milestones.length - 1
                    ? Boolean(m.completedAt && p.milestones[i + 1].completedAt)
                    : undefined
                }
                onToggle={() => onToggle(m)}
                onPatch={(patch) => onPatchMilestone(m, patch)}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
