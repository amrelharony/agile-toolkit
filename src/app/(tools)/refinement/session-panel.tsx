"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleMinus,
  Dices,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { StoryDetailsPanel } from "@/components/stories/story-details";
import { SimilarStories, type SimilarSource } from "@/components/stories/similar-stories";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { Story, StoryGwt } from "@/lib/stores/workspace-types";
import type { GwtWrite, StoryDetails } from "@/lib/stories/fields";
import type { StoryRemoval } from "@/lib/stories/removal";
import { cn } from "@/lib/utils";
import { focusSoon } from "@/lib/utils/focus-soon";
import { followList, itself } from "@/lib/utils/follow-list";
import {
  isUnsized,
  metCriteria,
  readinessState,
  validateReady,
  type ReadinessState,
  type ReadyDraft,
  type ReadyField,
} from "./session";
import type { Criterion } from "./store";
import { StoryCheck } from "./story-check";

/* -------------------------------------------------------------------------- */
/*  Badges                                                                    */
/* -------------------------------------------------------------------------- */

const STATE: Record<ReadinessState, { label: string; className: string }> = {
  ready: {
    label: "Ready",
    className: "border-accent-green/20 bg-accent-green/10 text-accent-green",
  },
  "needs-points": {
    label: "Ready once sized",
    className: "border-info/20 bg-info/10 text-info",
  },
  partial: { label: "Partial", className: "border-warning/20 bg-warning/10 text-warning" },
  "not-ready": { label: "Not ready", className: "border-danger/20 bg-danger/10 text-danger" },
  unchecked: { label: "Not checked", className: "border-border bg-card text-sub" },
};

export function ReadinessBadge({ state }: { state: ReadinessState }) {
  const s = STATE[state];
  return <Badge className={cn("border text-xs", s.className)}>{s.label}</Badge>;
}

/** "5 pts", or a flag when the story has no points. */
export function PointsBadge({ story }: { story: Story }) {
  if (isUnsized(story)) {
    return (
      <Badge className="border border-warning/30 bg-warning/10 text-xs text-warning">Unsized</Badge>
    );
  }
  return (
    <Badge variant="outline" className="font-mono text-xs">
      {story.points} {story.points === 1 ? "pt" : "pts"}
    </Badge>
  );
}

/** A story's likely team in a session with several teams, read only. */
function TeamChip({ team }: { team: string | undefined }) {
  if (!team) return null;
  return (
    <Badge variant="outline" className="max-w-full text-xs [overflow-wrap:anywhere]">
      <span className="sr-only">Likely team: </span>
      {team}
    </Badge>
  );
}

/** "3/8" criteria met, or nothing when the story was never checked. */
function metLabel(story: Story, criteria: readonly Criterion[]): string | null {
  if (!story.readiness || criteria.length === 0) return null;
  return `${metCriteria(story.readiness.checked, criteria).length}/${criteria.length}`;
}

/* -------------------------------------------------------------------------- */
/*  The story being refined                                                   */
/* -------------------------------------------------------------------------- */

export interface StoryCheckPanelProps {
  story: Story;
  criteria: readonly Criterion[];
  /** Where it is in the list being walked; null when re-checking a ready story. */
  position: { index: number; count: number } | null;
  sprintName?: string;
  /** Waiting in the Planning Poker queue. */
  queued: boolean;
  /** An example story: its checks stay in the example, nothing is queued. */
  example: boolean;
  /** Move focus to the heading on mount (the walk moved on to this story). */
  autoFocus: boolean;
  /** Called once focus has moved, so a later remount doesn't take it again. */
  onAutoFocused?: () => void;
  onSaveChecks: (checked: string[]) => void;
  onMarkReady: (checked: string[]) => void;
  onQueue: () => void;
  onPrevious: () => void;
  onNext: () => void;
  /** Save the story's acceptance criteria, notes, ticket key and link. Absent: not shown. */
  onSaveDetails?: (details: StoryDetails) => void;
  /** Save the story's Given/When/Then scenarios. Absent: they show read only. */
  onSaveGwt?: (gwt: StoryGwt[], write?: GwtWrite) => void;
  /** What the remove control may do (lib/stories/removal.ts). Absent: there is none. */
  removal?: StoryRemoval;
  /** Why there is no bin, for a story a started sprint still counts ("Was in Sprint 5…"). */
  keptNote?: string;
  /** Delete the story, with Undo (its bin shows when `removal` is "delete"). */
  onDelete?: () => void;
  /** Move the story out of its running sprint, back to the backlog, with Undo. */
  onRemoveFromSprint?: () => void;
  /** The story check: the INVEST questions answered yes, and whether it is open. Absent: not shown. */
  storyCheck?: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    yes: readonly string[];
    onChange: (yes: string[]) => void;
  };
  /**
   * "Like this one" for a story with no points: finished stories to size it
   * against. Refinement isn't a blind vote, so it shows at once. Absent: not
   * shown.
   */
  similar?: SimilarSource;
  /**
   * The story's Team row while a session with several teams is open: its
   * likely team, what else it needs and a question (multi-team-row.tsx,
   * loaded on first use). Absent: no session, nothing shown.
   */
  teamRow?: ReactNode;
}

/**
 * One story at a time: read its acceptance criteria beside the Definition
 * of Ready, tick the criteria it meets, see whether it has points, queue it
 * for Planning Poker if not, then mark it ready. "Save checks" records the
 * ticks without the call, so a story that isn't ready shows where it stands
 * next time. The story's details are edited here too, a story that
 * shouldn't be on the backlog is deleted from here, and "Check the story"
 * holds the six INVEST questions for one that feels wrong.
 */
export function StoryCheckPanel({
  story,
  criteria,
  position,
  sprintName,
  queued,
  example,
  autoFocus,
  onAutoFocused,
  onSaveChecks,
  onMarkReady,
  onQueue,
  onPrevious,
  onNext,
  onSaveDetails,
  onSaveGwt,
  removal,
  keptNote,
  onDelete,
  onRemoveFromSprint,
  storyCheck,
  similar,
  teamRow,
}: StoryCheckPanelProps) {
  const headingId = useId();
  const errorId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pointsErrorRef = useRef<HTMLParagraphElement>(null);
  const form = useItemForm<ReadyDraft, ReadyDraft, ReadyField>({
    initial: () => ({ checked: metCriteria(story.readiness?.checked, criteria) }),
    validate: (d) => validateReady(d, criteria, story),
    onSave: (v) => onMarkReady(v.checked),
    resetOnSave: false,
    // Tick by tick: a save here must not take out what another device ticked.
    follow: (d, was, now) => ({
      checked: followList(d.checked, was.checked, now.checked, itself),
    }),
  });

  useEffect(() => {
    if (!autoFocus) return;
    headingRef.current?.focus();
    onAutoFocused?.();
    // Only on mount: the panel is keyed by story, so a new story remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // With every box ticked and only the points missing, nothing is
  // aria-invalid for the form to focus: the message takes focus instead.
  const [pointsRefused, setPointsRefused] = useState(0);
  useEffect(() => {
    if (pointsRefused > 0) pointsErrorRef.current?.focus();
  }, [pointsRefused]);
  const submit = (e?: FormEvent) => {
    const saved = form.submit(e);
    const result = validateReady(form.draft, criteria, story);
    if (!saved && !result.ok && !result.errors.criteria) setPointsRefused((n) => n + 1);
    return saved;
  };

  const ticked = new Set(form.draft.checked);
  const met = criteria.filter((c) => ticked.has(c.id)).length;
  const pct = criteria.length > 0 ? Math.round((met / criteria.length) * 100) : 0;
  const firstOpen = criteria.find((c) => !ticked.has(c.id))?.id;
  const unsized = isUnsized(story);
  // Saving a ready story with a box unticked takes it out of Ready: the
  // button says so before it's pressed.
  const unreadies = story.readiness?.ready === true && met < criteria.length;
  const criteriaErrorId = form.errors.criteria ? `${errorId}-criteria` : undefined;
  const pointsErrorId = form.errors.points ? `${errorId}-points` : undefined;
  const toggle = (id: string, on: boolean) =>
    form.update({
      checked: on
        ? metCriteria([...form.draft.checked, id], criteria)
        : form.draft.checked.filter((x) => x !== id),
    });

  const canDelete = removal === "delete" && onDelete !== undefined;
  const canLeaveSprint = removal === "remove-from-sprint" && onRemoveFromSprint !== undefined;
  const walking = position !== null && position.count > 1;

  return (
    // A query container: the details sit beside the ticks once the panel
    // itself is wide enough, whatever the sidebar leaves of the window.
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-accent/30 bg-accent/5 p-4 @container"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-sub">
            {position
              ? `Story ${position.index + 1} of ${position.count} to refine`
              : "Re-checking a ready story"}
          </p>
          <h3
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="mt-0.5 break-words text-base font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {story.title}
          </h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <PointsBadge story={story} />
            <ReadinessBadge state={readinessState(story, criteria)} />
            {sprintName && (
              <Badge variant="outline" className="max-w-full text-xs [overflow-wrap:anywhere]">
                In {sprintName}
              </Badge>
            )}
          </div>
          {unsized && similar && (
            <SimilarStories
              target={{ id: story.id, title: story.title, notes: story.notes }}
              source={similar}
            />
          )}
          {/* No bin, and nothing else here would say why. */}
          {keptNote && removal === "locked" && (
            <p className="mt-2 text-xs text-sub" data-field="kept-note">
              {keptNote}.
            </p>
          )}
        </div>
        {(walking || canDelete || canLeaveSprint) && (
          <span className="flex shrink-0 items-center">
            {walking && (
              <>
                <IconButton
                  label="Previous story"
                  icon={<ChevronLeft className="h-4 w-4" />}
                  disabled={position.index === 0}
                  onClick={onPrevious}
                />
                <IconButton
                  label="Next story"
                  icon={<ChevronRight className="h-4 w-4" />}
                  disabled={position.index >= position.count - 1}
                  onClick={onNext}
                />
              </>
            )}
            {canDelete && (
              <IconButton
                label={`Delete ${story.title}`}
                icon={<Trash2 className="h-4 w-4" />}
                variant="danger-ghost"
                // A little apart from "Next story", which is pressed again and again.
                className={walking ? "ml-2" : undefined}
                onClick={onDelete}
              />
            )}
            {/* In a running sprint a story can only leave it: deleting it
                would erase it from the days it was in scope. Once out it has
                no bin either, for the same reason (`keptNote` says so). */}
            {canLeaveSprint && (
              <IconButton
                label={`Remove ${story.title} from the sprint`}
                icon={<CircleMinus className="h-4 w-4" />}
                className={walking ? "ml-2" : undefined}
                onClick={() => {
                  onRemoveFromSprint?.();
                  // The button goes with the move: focus goes to the story's name.
                  headingRef.current?.focus();
                }}
              />
            )}
          </span>
        )}
      </div>

      {/* Outside the readiness form: a team picked here is saved at once,
          and Enter in its question never marks the story ready. */}
      {teamRow}

      {/* The story first when read top to bottom (a phone, a screen reader);
          beside the ticks once the panel is wide enough for two columns.
          Every cell is min-w-0: below that width the grid has one column as
          wide as its widest cell, and a long unbroken word in the notes (a
          pasted link) would widen it past a phone's screen. */}
      <div className="grid gap-4 @2xl:grid-cols-2 @2xl:gap-x-6">
        {onSaveDetails && (
          <StoryDetailsPanel
            story={story}
            onSave={onSaveDetails}
            onSaveGwt={onSaveGwt}
            className="min-w-0 self-start rounded-lg border border-border bg-card p-3 @2xl:col-start-2 @2xl:row-start-1"
          />
        )}
        <ItemForm
          form={{ ...form, submit }}
          submitLabel="Mark ready"
          submitIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          className="min-w-0 @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1"
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                disabled={criteria.length === 0}
                onClick={() => onSaveChecks(metCriteria(form.draft.checked, criteria))}
              >
                {unreadies ? "Save as not ready" : "Save checks"}
              </Button>
              {unsized && (
                <QueueButton
                  queued={queued}
                  example={example}
                  describedBy={pointsErrorId}
                  onQueue={onQueue}
                />
              )}
            </>
          }
        >
          {criteria.length === 0 ? (
            <p className="text-sm text-sub">
              No criteria yet. Add your Definition of Ready to check stories against it.
            </p>
          ) : (
            <fieldset className="space-y-2" aria-describedby={criteriaErrorId}>
              <legend className="mb-2 text-sm font-medium text-text">Definition of Ready</legend>
              <ul className="space-y-2">
                {criteria.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 hover:bg-card-hover">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                        checked={ticked.has(c.id)}
                        onChange={(e) => toggle(c.id, e.target.checked)}
                        // The first unticked box takes focus after a refused "Mark ready".
                        aria-invalid={form.errors.criteria && c.id === firstOpen ? true : undefined}
                        aria-describedby={c.id === firstOpen ? criteriaErrorId : undefined}
                      />
                      <span className="min-w-0">
                        <span className="block break-words text-sm text-text">{c.label}</span>
                        {c.description && (
                          <span className="mt-0.5 block whitespace-pre-wrap break-words text-xs text-sub">
                            {c.description}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          {criteria.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-sub">
                <span>
                  {met} of {criteria.length} criteria met
                </span>
                <span className="font-data font-semibold text-text">{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-card" aria-hidden="true">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    pct === 100 ? "bg-accent-green" : pct > 0 ? "bg-warning" : "bg-danger"
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {(form.errors.criteria || form.errors.points) && (
            <div className="space-y-1" role="alert">
              {form.errors.criteria && (
                <p id={criteriaErrorId} className="text-xs text-danger">
                  {form.errors.criteria}
                </p>
              )}
              {form.errors.points && (
                <p
                  id={pointsErrorId}
                  ref={pointsErrorRef}
                  tabIndex={-1}
                  className="text-xs text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {form.errors.points}
                </p>
              )}
            </div>
          )}
        </ItemForm>
        {storyCheck && (
          <StoryCheck
            title={story.title}
            open={storyCheck.open}
            onOpenChange={storyCheck.onOpenChange}
            yes={storyCheck.yes}
            onChange={storyCheck.onChange}
            className="min-w-0 self-start @2xl:col-start-2 @2xl:row-start-2"
          />
        )}
      </div>
    </section>
  );
}

function QueueButton({
  queued,
  example,
  describedBy,
  onQueue,
}: {
  queued: boolean;
  example: boolean;
  /** The refused "Mark ready" message about points, while it shows. */
  describedBy?: string;
  onQueue: () => void;
}) {
  const queuedRef = useRef<HTMLSpanElement>(null);
  if (example) {
    return (
      <span className="text-xs text-sub">
        Example stories aren&rsquo;t sent to Planning Poker; your own unsized stories are.
      </span>
    );
  }
  if (queued) {
    return (
      <span ref={queuedRef} className="inline-flex flex-wrap items-center gap-2 text-sm text-sub">
        <Check className="h-4 w-4 text-success" aria-hidden="true" />
        Queued for Poker
        <Link href="/planning-poker" className="text-accent underline-offset-2 hover:underline">
          Open Planning Poker
        </Link>
      </span>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="gap-1.5"
      aria-describedby={describedBy}
      onClick={() => {
        onQueue();
        // The link takes this button's place, and its focus.
        focusSoon(() => queuedRef.current?.querySelector("a"));
      }}
    >
      <Dices className="h-4 w-4" aria-hidden="true" />
      Queue for Poker
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/*  The lists                                                                 */
/* -------------------------------------------------------------------------- */

/** The stories still to refine; picking one puts it in the panel. */
export function StoryQueue({
  stories,
  criteria,
  focusId,
  queued,
  sprintNames,
  teams,
  onSelect,
}: {
  stories: readonly Story[];
  criteria: readonly Criterion[];
  focusId: string | null;
  queued: ReadonlySet<string>;
  sprintNames: ReadonlyMap<string, string>;
  /** Each story's likely team while a session with several teams is open. */
  teams?: ReadonlyMap<string, string>;
  onSelect: (id: string) => void;
}) {
  return (
    <ol aria-label="Stories to refine" className="space-y-1.5">
      {stories.map((s) => {
        const current = s.id === focusId;
        const metText = metLabel(s, criteria);
        const sprint = s.sprintId ? sprintNames.get(s.sprintId) : undefined;
        return (
          <li key={s.id}>
            <button
              type="button"
              aria-current={current ? "true" : undefined}
              onClick={() => onSelect(s.id)}
              className={cn(
                "flex w-full min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                current
                  ? "border-accent/40 bg-accent/10"
                  : "border-border bg-card hover:bg-card-hover"
              )}
            >
              <span className="min-w-0 flex-1 basis-40 break-words text-sm text-text">
                {s.title}
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <PointsBadge story={s} />
                {metText && (
                  <span className="font-mono text-xs text-sub">
                    <span className="sr-only">Criteria met: </span>
                    {metText}
                  </span>
                )}
                {queued.has(s.id) && (
                  <Badge variant="outline" className="text-xs">
                    Queued
                  </Badge>
                )}
                <TeamChip team={teams?.get(s.id)} />
                {sprint && <span className="min-w-0 text-xs text-sub">{sprint}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Ready stories; "Re-check" puts one back in the panel. */
export function ReadyList({
  stories,
  criteria,
  teams,
  onRecheck,
}: {
  stories: readonly Story[];
  criteria: readonly Criterion[];
  /** Each story's likely team while a session with several teams is open. */
  teams?: ReadonlyMap<string, string>;
  onRecheck: (id: string) => void;
}) {
  return (
    <ul aria-label="Ready stories" className="divide-y divide-border">
      {stories.map((s) => {
        const metText = metLabel(s, criteria);
        const at = s.readiness ? new Date(s.readiness.updatedAt) : null;
        const when =
          at && !Number.isNaN(at.getTime())
            ? at.toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
              })
            : null;
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 flex-1 basis-40 break-words text-sm text-text">{s.title}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-sub">
              <PointsBadge story={s} />
              {metText && <span className="font-mono">{metText}</span>}
              <TeamChip team={teams?.get(s.id)} />
              {when && <span>Checked {when}</span>}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1"
              aria-label={`Re-check ${s.title}`}
              onClick={() => onRecheck(s.id)}
            >
              <RotateCcw aria-hidden="true" />
              Re-check
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
