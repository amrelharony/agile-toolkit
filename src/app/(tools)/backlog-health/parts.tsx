"use client";

/**
 * Backlog Health's pieces: a DEEP check's card, the settings, and one
 * story's row with its flags, points, details (criteria both ways), split
 * suggestions and Drop.
 */

import { useEffect, useId, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { ChevronDown, Scissors, Trash2 } from "lucide-react";
import { AiSuggestions } from "@/components/ai";
import { InkArt } from "@/components/ink/ink-art";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { StoryDetailsPanel } from "@/components/stories/story-details";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { useTypedDraft } from "@/hooks/use-typed-draft";
import { draftLine } from "@/lib/ink/draft";
import { CHECK_ART, FLAG_ART } from "@/lib/ink/drawings/options/backlog-health";
import type { Story, StoryGwt } from "@/lib/stores/workspace-types";
import { storyPoints } from "@/lib/sprints/plan";
import type { GwtWrite, StoryDetails } from "@/lib/stories/fields";
import {
  STORY_FLAG_LABEL,
  splitPatternsFor,
  splitTitles,
  type DeepCheck,
  type StoryHealth,
} from "@/lib/backlog/health";
import { cn } from "@/lib/utils";
import { checkTone, FAIR, GOOD, type CheckTone } from "./deep-letters";
import {
  settingsDraft,
  validatePoints,
  validateSettings,
  type HealthSettings,
  type SettingsDraft,
} from "./store";

const TUBE: Record<CheckTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

/** One of the four checks: its share as a bar and its reasons. */
export function CheckCard({ check }: { check: DeepCheck }) {
  const pct = check.score === null ? null : Math.round(check.score * 100);
  return (
    <li
      data-check={check.id}
      className="flex items-start gap-3 rounded-lg border border-border bg-card p-3"
    >
      <InkArt drawing={CHECK_ART[check.id]} still rich className="h-12 w-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h3 className="min-w-0 text-sm font-semibold text-text">{check.label}</h3>
          <span className="font-data text-sm text-text">{pct === null ? "—" : `${pct}%`}</span>
        </div>
        {pct !== null && (
          <div className="relative mt-2">
            <div
              role="progressbar"
              aria-label={check.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="meter"
            >
              <div
                className={cn("meter-fill", TUBE[checkTone(pct)])}
                style={{ width: `${pct}%` }}
              />
            </div>
            {/* Where the colour changes. The measure lies 3.5 px inside the tube. */}
            {[FAIR, GOOD].map((at) => (
              <span
                key={at}
                className="absolute top-full h-1.5 w-0.5 -translate-x-1/2 rounded-b-sm bg-sub"
                style={{ left: `calc(${at}% + ${3.5 - at * 0.07}px)` }}
                aria-hidden="true"
              />
            ))}
          </div>
        )}
        <ul className="mt-2.5 space-y-1 text-xs text-sub">
          {check.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>
    </li>
  );
}

/** What counts as the top, too big and stale. */
export function SettingsForm({
  settings,
  onSave,
}: {
  settings: HealthSettings;
  onSave: (s: HealthSettings) => void;
}) {
  const form = useItemForm<SettingsDraft, HealthSettings, keyof HealthSettings>({
    initial: () => settingsDraft(settings),
    validate: validateSettings,
    onSave,
    resetOnSave: false,
  });
  const fields: { key: keyof HealthSettings; label: string; unit: string }[] = [
    { key: "topN", label: "The top of the backlog", unit: "stories" },
    { key: "tooBigPoints", label: "Too big above", unit: "points" },
    { key: "staleWeeks", label: "Stale after", unit: "weeks" },
  ];
  return (
    <ItemForm form={form} submitLabel="Save the settings" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} hint={f.unit} error={form.errors[f.key]}>
            {(control) => (
              <Input
                {...control}
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={form.draft[f.key]}
                onChange={(e) => form.update({ [f.key]: e.target.value } as Partial<SettingsDraft>)}
              />
            )}
          </Field>
        ))}
      </div>
    </ItemForm>
  );
}

/** A story's points, saved on blur or Enter; a bad value says why and stays. */
function PointsField({
  story,
  onSave,
  className,
}: {
  story: Story;
  onSave: (points: number | undefined) => void;
  className?: string;
}) {
  const shown = storyPoints(story) > 0 ? String(story.points) : "";
  const [draft, setDraft] = useTypedDraft(shown);
  const [error, setError] = useState<string | undefined>();
  const errorId = useId();
  useEffect(() => setError(undefined), [shown]);
  const commit = () => {
    const v = validatePoints(draft);
    if (!v.ok) {
      setError(v.errors.points);
      return;
    }
    setError(undefined);
    // Enter keeps the cursor here: "2.54" reads as the 2.5 saved.
    setDraft(v.values ? String(v.values) : "");
    if (
      (v.values ?? 0) !== storyPoints(story) ||
      (v.values === undefined && story.points !== undefined)
    ) {
      onSave(v.values);
    }
  };
  return (
    <div className={cn("w-24 shrink-0", className)}>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        aria-label={`Points for ${story.title}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        placeholder="Points"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
      />
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export interface StoryRowProps {
  row: StoryHealth;
  /** The first story shown below the top: how many the top has, for the line above it. */
  topEnds?: number;
  /** The row's details or split opened: the page keeps it listed while it is worked on. */
  onOpen?: (storyId: string) => void;
  onPoints: (story: Story, points: number | undefined) => void;
  onDetails: (story: Story, details: StoryDetails) => void;
  onGwt: (story: Story, gwt: StoryGwt[], write?: GwtWrite) => void;
  onSplit: (story: Story, titles: string[]) => void;
  onDrop: (story: Story) => void;
}

const RULE = draftLine(0, 4, 100, 4, { seed: 5 });

function Rule({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
      className={cn("h-2 overflow-visible", className)}
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-ink"
        d={RULE}
        strokeWidth={3.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function StoryRow({
  row,
  topEnds,
  onOpen,
  onPoints,
  onDetails,
  onGwt,
  onSplit,
  onDrop,
}: StoryRowProps) {
  const { story, flags, place, top } = row;
  const [open, setOpen] = useState<"details" | "split" | null>(null);
  const panelId = useId();
  const detailsButton = useRef<HTMLButtonElement>(null);
  const tooBig = flags.some((f) => f.id === "too-big");
  const splits = open === "split" ? splitPatternsFor(story.title) : [];
  const toggle = (which: "details" | "split") => {
    if (open !== which) onOpen?.(story.id);
    setOpen((o) => (o === which ? null : which));
  };

  return (
    <li data-story={story.id}>
      {topEnds !== undefined && (
        <div
          className="flex items-center gap-2 pb-3 pt-1 text-xs font-semibold text-text"
          aria-hidden="true"
          data-top-ends=""
        >
          <Rule className="w-8 shrink-0" />
          {topEnds === 1 ? "Top story above" : `Top ${topEnds} above`}
          <Rule className="min-w-0 flex-1" />
        </div>
      )}
      <div className="ink-box relative p-3">
        <span
          className={cn(
            "absolute left-0 top-3 flex h-7 min-w-9 items-center justify-center rounded-r-md border-y-[1.5px] border-r-[1.5px] border-text px-1 font-data text-xs font-semibold text-text",
            top && "bg-accent-2/20"
          )}
        >
          <span className="sr-only">Place </span>
          {place}
        </span>
        {/* On a phone the points box goes under the flags, so the title and
            reasons get the row's width; from sm it sits beside them. The box and
            the buttons start under the place there, or the bin has no room. */}
        <div className="grid gap-2 pl-9 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-3">
          <div className="min-w-0 pt-1">
            <p className="break-words text-sm font-medium text-text">{story.title}</p>
            {flags.length > 0 ? (
              <ul className="mt-1.5 space-y-1" aria-label={`Flags on ${story.title}`}>
                {flags.map((f) => (
                  <li key={f.id} className="flex items-start gap-2 text-xs">
                    <InkArt drawing={FLAG_ART[f.id]} still className="h-6 w-6 shrink-0" />
                    <span className="min-w-0 pt-1">
                      <span className="font-semibold text-warning">{STORY_FLAG_LABEL[f.id]}</span>
                      <span className="text-sub">: {f.reason}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-sub">No flags.</p>
            )}
          </div>
          <PointsField
            story={story}
            onSave={(p) => onPoints(story, p)}
            className="-ml-9 sm:col-start-2 sm:row-start-1 sm:ml-0"
          />
          {/* The bin keeps its place on the first line when "Split it" goes under. */}
          <div className="-ml-9 flex items-start gap-2 sm:col-span-2 sm:ml-0">
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button
                ref={detailsButton}
                type="button"
                size="sm"
                variant="outline"
                aria-expanded={open === "details"}
                aria-controls={open === "details" ? panelId : undefined}
                onClick={() => toggle("details")}
              >
                <ChevronDown
                  className={cn(
                    "mr-1 h-4 w-4 transition-transform",
                    open === "details" && "rotate-180"
                  )}
                  aria-hidden="true"
                />
                Criteria and details
              </Button>
              {tooBig && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-expanded={open === "split"}
                  onClick={() => toggle("split")}
                >
                  <Scissors className="mr-1 h-4 w-4" aria-hidden="true" />
                  Split it
                </Button>
              )}
            </div>
            <IconButton
              className="shrink-0 max-sm:ml-auto"
              label={`Drop “${story.title.length > 40 ? `${story.title.slice(0, 39)}…` : story.title}”`}
              icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => onDrop(story)}
            />
          </div>
        </div>
        {open === "details" && (
          <StoryDetailsPanel
            id={panelId}
            story={story}
            onSave={(d) => onDetails(story, d)}
            onSaveGwt={(g, write) => onGwt(story, g, write)}
            className="mt-3 rounded-lg border border-border bg-surface/40 p-3 sm:ml-9"
          />
        )}
        {open === "split" && (
          <div className="mt-3 space-y-2 sm:ml-9">
            {splits.map((p) => (
              <AiSuggestions
                key={p.id}
                items={splitTitles(story.title, p.id)}
                source="fallback"
                title={`Split by ${p.name.toLowerCase()}: ${p.how}`}
                acceptLabel="Add"
                onAccept={(title) => onSplit(story, [title])}
                onAcceptAll={(titles) => onSplit(story, titles)}
                onDismiss={() => setOpen(null)}
              />
            ))}
            <p className="text-xs text-sub">
              Each title becomes a backlog story; edit it, then drop the big one when the team
              agrees. More ways to split are in{" "}
              <Link href="/refinement" className="text-accent hover:underline">
                Refinement
              </Link>
              .
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
