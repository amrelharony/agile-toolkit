"use client";

/**
 * The sprint's interrupt buffer, set while planning: a share of the sprint's
 * planned points, or points, kept free for unplanned work. It is saved the
 * way the Interrupt Buffer page and Amr save it (`Sprint.interruptBuffer`,
 * `{pct}` or `{points}`), so a share comes to the same points everywhere
 * (lib/sprints/interrupts `bufferPoints`); the Interrupt Buffer tool logs
 * what lands in it. The line under the field reads the points in the
 * sprint now, before they are committed.
 */

import { useEffect, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useFollowedDraft } from "@/hooks/use-followed-draft";
import { SANDBAGS } from "@/lib/ink/drawings/options/sprint-planning";
import type { Sprint, SprintInterruptBuffer } from "@/lib/stores/workspace-types";
import {
  BUFFER_FORM_TEXT,
  BUFFER_PCT_MAX,
  bufferDraftFor,
  bufferLabel,
  bufferPoints,
  cleanBuffer,
  pointsText,
  sameBuffer,
  storyRoom,
  validateBufferDraft,
  type BufferDraft,
} from "@/lib/sprints/interrupts";
import { sprintHref } from "@/lib/sprints/use-selected-sprint";
import { sameStored } from "@/lib/utils/put-back";
import { LoadBar, type LoadStory } from "./load-bar";

const NONE: readonly LoadStory[] = [];

const SELECT =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-card px-3 text-base pointer-fine:md:text-sm text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/**
 * What the buffer keeps with the points in the sprint now, and how much of
 * the commitment that leaves for stories: "Keeps 6 points of the 30 for
 * interrupts: plan about 24 points of stories." A share is of the planned
 * points, so the stories that fit a target with it are target / (1 + share).
 * `logged` is what the velocity's sprints took beside their stories, when
 * the target is read from it: that much is out of the target already
 * (lib/sprints/interrupts `storyRoom`, which Fill and the check use too).
 * Null with no buffer.
 */
export function bufferPlanLine(
  sprint: Pick<Sprint, "interruptBuffer">,
  plannedPoints: number,
  targetPoints: number | null,
  logged = 0
): string | null {
  const buffer = cleanBuffer(sprint.interruptBuffer);
  if (!buffer) return null;
  const target = targetPoints !== null && targetPoints > 0 ? targetPoints : null;
  const fits = storyRoom(target, sprint, logged);
  const beside =
    fits && logged > 0
      ? `Recent sprints handled ${pointsText(logged)} of interrupts beside their stories, so the velocity already leaves ${
          fits.room === target ? "them" : "that much"
        } out: plan about ${pointsText(fits.room)} of stories.`
      : null;
  if (buffer.points !== undefined) {
    if (target === null || !fits) return `Keeps ${pointsText(buffer.points)} for interrupts.`;
    return beside
      ? `Keeps ${pointsText(buffer.points)} for interrupts. ${beside}`
      : `Keeps ${pointsText(buffer.points)} of the ${target} for interrupts: plan about ${pointsText(fits.room)} of stories.`;
  }
  const pct = buffer.pct ?? 0;
  const planned = Number.isFinite(plannedPoints) && plannedPoints > 0 ? plannedPoints : 0;
  const now =
    planned > 0 ? bufferPoints({ interruptBuffer: buffer, pointsPlanned: planned }) : null;
  const kept =
    now !== null
      ? `${pct}% of the ${planned} points planned keeps ${pointsText(now)} for interrupts.`
      : `${pct}% of the points planned is kept for interrupts, once stories are in.`;
  if (target === null || !fits) return kept;
  return beside
    ? `${kept} ${beside}`
    : `${kept} To fit ${target} with it, plan about ${pointsText(fits.room)} of stories.`;
}

/** Key it (or what it is in) by the sprint: a number typed for one is not another's. */
export function PlanningBuffer({
  sprint,
  plannedPoints,
  targetPoints,
  logged = 0,
  disabled,
  example,
  onSave,
}: {
  sprint: Sprint;
  /** The points of the stories in the sprint now (committed or not). */
  plannedPoints: number;
  /** The capacity target (typed or suggested), or null. */
  targetPoints: number | null;
  /** Points of interrupts the velocity's sprints took beside their stories, when the target is read from it. */
  logged?: number;
  /** A closed sprint can't be planned. */
  disabled: boolean;
  example: boolean;
  onSave: (buffer: SprintInterruptBuffer | undefined) => void;
}) {
  // A buffer set elsewhere shows while nothing was typed here. The number and
  // its unit are one answer: a typed 25% must not turn into 25 points.
  const [draft, setDraft] = useFollowedDraft<BufferDraft>(
    () => bufferDraftFor(sprint),
    (typed, was, now) => (sameStored(typed, was) ? now : typed)
  );
  const [error, setError] = useState<string | undefined>();
  const key = JSON.stringify(sprint.interruptBuffer ?? null);
  useEffect(() => setError(undefined), [key]);

  const valueInput = useRef<HTMLInputElement>(null);
  const save = () => {
    // A number field gives text it can't read ("5-") as blank, which would
    // clear the buffer without a word: it is checked as typed instead.
    const unreadable = valueInput.current?.validity?.badInput === true;
    const v = validateBufferDraft(unreadable ? { ...draft, value: "?" } : draft);
    if (!v.ok) {
      setError(v.errors.value);
      return;
    }
    setError(undefined);
    // The box shows what is kept: the number rounded.
    setDraft(bufferDraftFor({ interruptBuffer: v.values }));
    if (!sameBuffer(v.values, sprint.interruptBuffer)) onSave(v.values);
  };

  const line = bufferPlanLine(sprint, plannedPoints, targetPoints, logged);
  const fits = storyRoom(targetPoints, sprint, logged);
  return (
    <div className="mt-4 rounded-lg border border-border bg-surface/40 p-3" data-field="buffer">
      <p className="flex items-center gap-2.5 text-sm font-medium text-text">
        <InkArt drawing={SANDBAGS} still className="h-10 w-10 shrink-0" />
        <span className="min-w-0">
          Interrupt buffer <span className="font-normal text-sub">· {bufferLabel(sprint)}</span>
        </span>
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="mt-2 flex flex-wrap items-end gap-2"
      >
        <Field label={BUFFER_FORM_TEXT.mode} className="w-44">
          {(control) => (
            <select
              {...control}
              className={SELECT}
              value={draft.mode}
              disabled={disabled}
              onChange={(e) => setDraft({ ...draft, mode: e.target.value as BufferDraft["mode"] })}
            >
              <option value="pct">{BUFFER_FORM_TEXT.modes.pct}</option>
              <option value="points">{BUFFER_FORM_TEXT.modes.points}</option>
            </select>
          )}
        </Field>
        <Field label={BUFFER_FORM_TEXT.value[draft.mode]} hideLabel className="w-28" error={error}>
          {(control) => (
            <Input
              {...control}
              ref={valueInput}
              type="number"
              inputMode="decimal"
              min={0}
              max={draft.mode === "pct" ? BUFFER_PCT_MAX : undefined}
              step="any"
              disabled={disabled}
              placeholder={draft.mode === "pct" ? "%" : "points"}
              value={draft.value}
              onChange={(e) => setDraft({ ...draft, value: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" size="sm" variant="outline" disabled={disabled}>
          Save the buffer
        </Button>
      </form>
      {/* The target with the end of it that is kept. */}
      {fits && fits.room < (targetPoints ?? 0) && (
        <LoadBar stories={NONE} target={targetPoints} room={fits.room} small className="mt-1" />
      )}
      <p className="mt-2 text-xs text-sub">
        {line ??
          `${BUFFER_FORM_TEXT.empty} A team that supports a live product usually keeps 10–20%.`}{" "}
        {!example && (
          <Link
            href={sprintHref("/interrupt-buffer", sprint.id)}
            className="text-accent hover:underline"
          >
            Interrupt Buffer
          </Link>
        )}
      </p>
    </div>
  );
}
