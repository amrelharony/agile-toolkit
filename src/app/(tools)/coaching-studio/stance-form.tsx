"use client";

/**
 * Your own reading: spread 20 points over the twelve stances with − and +
 * (the eight, then the four under "Easy to slip into"), add a note if you
 * like, and press Log reading, which is on only once all 20 are spread
 * (`validateReading`). Each press says the stance's points and how many
 * are left, once, through the page's announcer.
 */

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import {
  STANCES,
  validateReading,
  type StanceInfo,
  type StancePoints,
} from "@/lib/coaching/stances";
import { PURSE, STANCE_ART } from "@/lib/ink/drawings/options/coaching-studio-stances";
import { COACHING_MAX, type StanceId } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { unitAfter } from "@/lib/utils/unit-after";

export interface StanceFormValues {
  points: StancePoints;
  note?: string;
}

const MAX = COACHING_MAX.readingPoints;

const pointsText = (n: number) => `${n} ${unitAfter(n, "points")}`;

/** A stepper that can't step: greyed, but still focusable. */
const STEP_OFF = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

function StanceRow({
  stance,
  value,
  left,
  onStep,
}: {
  stance: StanceInfo;
  value: number;
  left: number;
  onStep: (by: 1 | -1) => void;
}) {
  const nameId = useId();
  const noLess = value <= 0;
  const noMore = left <= 0 || value >= MAX;
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-md border border-border bg-surface p-2 @xl:flex-row @xl:items-center @xl:gap-3">
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <InkArt drawing={STANCE_ART[stance.id]} still className="h-9 w-9 shrink-0" />
        <div className="min-w-0 flex-1">
          <p id={nameId} className="text-sm font-medium text-text">
            {stance.name}
          </p>
          <p className="text-xs text-sub">{stance.meaning}</p>
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-1 @xl:gap-2">
        {/* Ten coins to a line: a second line is still no taller than the buttons. */}
        <Tally
          shape="coin"
          count={value}
          tone="warning"
          className="w-28 shrink-0 gap-0 pl-2 @xl:w-[9.25rem] @xl:justify-end @xl:pl-1"
          itemClassName="-ml-2 h-[18px] w-[18px] @xl:-ml-1"
        />
        {/* Off steppers stay focusable (aria-disabled), so the last press never drops focus. */}
        <div role="group" aria-labelledby={nameId} className="flex shrink-0 items-center gap-1">
          <IconButton
            label={`Take a point from ${stance.name}`}
            tooltip={false}
            variant="outline"
            icon={<Minus className="h-4 w-4" aria-hidden="true" />}
            aria-disabled={noLess || undefined}
            onClick={() => !noLess && onStep(-1)}
            className={STEP_OFF}
          />
          <span
            className={cn(
              "w-7 text-center font-data text-sm",
              value > 0 ? "font-semibold text-text" : "text-sub"
            )}
          >
            {value}
          </span>
          <IconButton
            label={`Add a point to ${stance.name}`}
            tooltip={false}
            variant="outline"
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            aria-disabled={noMore || undefined}
            onClick={() => !noMore && onStep(1)}
            className={STEP_OFF}
          />
        </div>
      </div>
    </li>
  );
}

export function StanceForm({ onLog }: { onLog: (values: StanceFormValues) => void }) {
  const [points, setPoints] = useState<Partial<Record<StanceId, number>>>({});
  const [note, setNote] = useState("");
  const announce = useAnnounce();
  const ids = useId();
  const check = validateReading(points);
  const left = check.ok ? 0 : check.left;
  const leftId = `${ids}-left`;

  const step = (stance: StanceInfo, by: 1 | -1) => {
    const now = points[stance.id] ?? 0;
    const next = Math.min(MAX, Math.max(0, now + by));
    const nextLeft = left - (next - now);
    if (next === now || nextLeft < 0) return;
    setPoints((p) => ({ ...p, [stance.id]: next }));
    announce(`${stance.name}: ${pointsText(next)}. ${pointsText(nextLeft)} left.`);
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!check.ok) return;
    const text = note.trim();
    onLog({ points: check.points, ...(text ? { note: text } : {}) });
    setPoints({});
    setNote("");
  };

  const eight = STANCES.filter((s) => !s.misread);
  const misread = STANCES.filter((s) => s.misread);
  const rows = (list: readonly StanceInfo[]) => (
    <ul className="space-y-1.5 @container">
      {list.map((s) => (
        <StanceRow
          key={s.id}
          stance={s}
          value={points[s.id] ?? 0}
          left={left}
          onStep={(by) => step(s, by)}
        />
      ))}
    </ul>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Your reading">
      <div className="flex items-center gap-3" aria-hidden="true" data-purse="">
        <InkArt drawing={PURSE} still rich className="h-14 w-14 shrink-0" />
        <Tally
          shape="coin"
          count={left}
          of={MAX}
          tone="warning"
          className="max-w-[11.25rem] sm:max-w-none"
          itemClassName="h-4 w-4 sm:h-5 sm:w-5"
        />
      </div>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold text-text">The eight stances</legend>
        {rows(eight)}
      </fieldset>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold text-text">Easy to slip into</legend>
        {rows(misread)}
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={`${ids}-note`} className="text-sm font-medium text-text">
          Note (optional)
        </label>
        <Textarea
          id={`${ids}-note`}
          value={note}
          maxLength={COACHING_MAX.note}
          rows={2}
          placeholder="e.g. A sprint of chasing updates"
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!check.ok} aria-describedby={leftId}>
          Log reading
        </Button>
        <p id={leftId} className="min-w-0 text-sm text-sub">
          {left > 0 ? `${pointsText(left)} left to spread.` : `All ${MAX} points are spread.`}
        </p>
      </div>
    </form>
  );
}
