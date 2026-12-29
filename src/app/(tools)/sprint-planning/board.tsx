"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import { nanoid } from "nanoid";
import { ArrowRight, ClipboardPaste, FileUp, Plus, Rocket, Wand2 } from "lucide-react";
import { StepMark } from "@/components/ink/ink-circle";
import { Ruler } from "@/components/ink/ruler";
import { Tally } from "@/components/ink/tally";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AmrBeside, AmrStill } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { ExportButton } from "@/components/shared/export-button";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SprintPicker } from "@/components/sprints/sprint-picker";
import type {
  BacklogItem,
  CapacityPlan,
  HandoffLink,
  Impediment,
  InterruptItem,
  KanbanBoard,
  RetroBoard,
  Sprint,
  Story,
  StoryGwt,
  SprintInterruptBuffer,
} from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { SPRINT_PLANNING_ACTIONS } from "@/lib/history/event-actions";
import {
  INTO_THE_BOX,
  MEASURED,
  SPRINT_FLAG,
  STAMPED,
} from "@/lib/ink/drawings/options/sprint-planning";
import { AMR_LEFTOVERS } from "@/lib/mascot/pictures/leftovers";
import { AMR_NO_ESTIMATES } from "@/lib/mascot/pictures/no-estimates";
import { AMR_NO_GOAL } from "@/lib/mascot/pictures/no-goal";
import { AMR_OVER_CAPACITY } from "@/lib/mascot/pictures/over-capacity";
import { AMR_READ_ONLY } from "@/lib/mascot/pictures/read-only";
import type { AmrPicture } from "@/lib/mascot/pictures/picture";
import { nib } from "@/lib/ink/draft";
import type { CeremonyCadence } from "@/lib/sprints/cadence";
import { forecastContext } from "@/lib/sprints/capacity";
import { averageVelocity, completedSprints } from "@/lib/sprints/hub-view";
import { loggedPerSprint, pointsText, storyRoom } from "@/lib/sprints/interrupts";
import { noVelocityReason, velocity as sharedVelocity } from "@/lib/sprints/metrics";
import { nextSprint } from "@/lib/sprints/next-sprint";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { sprintHref } from "@/lib/sprints/use-selected-sprint";
import { findLink, withLink, withoutLink } from "@/lib/handoffs/registry";
import { buildBacklogStory } from "@/lib/handoffs/targets/backlog-story";
import { STORY_ROUTE, actionSourceRef, impedimentSourceRef } from "@/lib/retro/improvement";
import {
  backlogOrderText,
  hasBacklogOrder,
  isFromBacklog,
  storyPoints,
  totalStoryPoints,
} from "@/lib/sprints/plan";
import {
  currentPokerLog,
  pokerQueueRoute,
  storyQueueSource,
} from "@/lib/handoffs/targets/poker-queue";
import {
  withStoryDetails,
  withStoryGwt,
  type GwtWrite,
  type StoryDetails,
} from "@/lib/stories/fields";
import { keptForSprintNote, sprintKeepingStory, storyRemoval } from "@/lib/stories/removal";
import { leftOutMessage, splitPastedLines } from "@/lib/utils/paste-lines";
import { undoable } from "@/lib/utils/undoable";
import { createRefinedMarks, withRefinedPutBack } from "@/lib/sprints/story-status";
import { toast } from "@/lib/utils/toast";
import { undoNote } from "@/lib/utils/undo-note";
import { putBack } from "@/lib/utils/put-back";
import {
  EMPTY_STORY_DRAFT,
  PASTE_STORIES_CAP,
  backlogPlaces,
  backlogStories,
  carryOverLabel,
  fmt,
  forecastText,
  hasImprovements,
  importCandidates,
  importWonts,
  placedWonts,
  improvementsFor,
  isClosed,
  leftoverGroups,
  leftoverReason,
  leftoverTitle,
  notRefinedText,
  planFill,
  planLine,
  planWarnings,
  pointsCount,
  readCapacity,
  skippedText,
  sprintStories,
  storiesCount,
  storyFromBacklogItem,
  suggestedPoints,
  velocityRange,
  velocityRangeText,
  targetError,
  usesReadiness,
  validateStory,
  addMode,
  type LeftoverGroup,
  type PlanWarning,
  type PasteValues,
  type PlannedAction,
  type PlannedImpediment,
  type StoryDraft,
  type StoryField,
  type StoryValues,
} from "./view";
import { planCsv, planToMarkdown } from "./markdown";
import { ImprovementsPanel } from "./improvements";
import { PasteStories } from "./paste-stories";
import { JiraImport } from "./jira-import";
import { LeftoverBox } from "./leftover-box";
import { LoadBar } from "./load-bar";
import { jiraImportToast, jiraStories, type JiraImportPreview } from "./jira";
import { StoryList, focusAfterMove, type FocusTarget } from "./story-list";
import { placeStory, undoOfMove, type PlanningWriter } from "./writer";
import { PlanningBuffer } from "./buffer-field";
import { ProductGoalLine, useActiveProductGoal } from "@/components/product-goal/product-goal-line";
import { useToday } from "@/hooks/use-today";
import { useTypedDraft } from "@/hooks/use-typed-draft";

/** What Amr shows beside the plan's notices: the first of them that has a picture. */
const PLAN_PICTURE: Partial<Record<PlanWarning["id"], AmrPicture>> = {
  "no-goal": AMR_NO_GOAL,
  "over-capacity": AMR_OVER_CAPACITY,
  unestimated: AMR_NO_ESTIMATES,
};

/**
 * A tick on the corner of a step's picture, once that part of the plan is there. It is
 * placed from the card, whose header holds the picture at its left.
 */
function StepDone({ done, step }: { done: boolean; step: number }) {
  if (!done) return null;
  return (
    <span className="absolute left-[3.35rem] top-[3rem] print:hidden" data-step-done={step}>
      <StepMark state="done" seed={step} className="h-5 w-5" decorative />
    </span>
  );
}

export interface PlanningData {
  /** Every sprint, newest first. */
  sprints: Sprint[];
  /** The sprint being planned. */
  sprint: Sprint;
  stories: Story[];
  backlogItems: BacklogItem[];
  capacityPlans: CapacityPlan[];
  /** The team's cadence, for "a normal sprint" in the capacity forecast. */
  cadence: CeremonyCadence;
  /** The retros, for the last one's open actions. Absent: none to plan in. */
  retroBoards?: readonly RetroBoard[];
  /** Every logged interrupt: what past sprints took beside their stories. Absent: none. */
  interruptItems?: readonly InterruptItem[];
  /** The impediments log, for the open ones. Absent: none to plan in. */
  impediments?: readonly Impediment[];
  /** Read for retro actions sent to the Flow board (one in Done is done). */
  kanbanBoards?: readonly KanbanBoard[];
}

const NO_BOARDS: readonly RetroBoard[] = [];
const NO_IMPEDIMENTS: readonly Impediment[] = [];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "sprint";

const round1 = (n: number) => Math.round(n * 10) / 10;

const shortTitle = (t: string, max = 40) => {
  const s = t.trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

/** A pen's exclamation mark, for a thing to check. */
const EXCLAMATION = nib("M5.4 2L4.8 12.4M5 16.8L5.2 17.2", 3, 3);

const DECIDE_ORDER_HREF = "/prioritizer?open=decide-order";

/** "“A”, “B” and 3 more" */
function wontNames(wonts: readonly BacklogItem[]): string {
  const names = wonts.slice(0, 2).map((b) => `“${shortTitle(b.name)}”`);
  const more = wonts.length - names.length;
  return `${names.join(more > 0 ? ", " : " and ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/** " 1 Won't have (this time) left out: “Confetti”." */
function wontsText(wonts: readonly BacklogItem[]): string {
  if (wonts.length === 0) return "";
  return ` ${wonts.length} Won't have (this time) left out: ${wontNames(wonts)}.`;
}

/** "“Search filters” is a Won't in MoSCoW, but has a place in the saved order, so it comes in too." */
function placedWontsText(placed: readonly BacklogItem[]): string {
  if (placed.length === 0) return "";
  const one = placed.length === 1;
  return `${wontNames(placed)} ${one ? "is a Won't" : "are Won'ts"} in MoSCoW, but ${one ? "has" : "have"} a place in the saved order, so ${one ? "it comes" : "they come"} in too.`;
}

/**
 * The plan itself, top to bottom: the sprint, the team's capacity and
 * recent velocity with the points they suggest, the goal, the stories (in
 * the sprint, left over from a closed sprint, what the last retro and the
 * impediments log leave to plan in, the backlog), then the commitment. It
 * reads `data` and writes through `writer`, so the same board plans the
 * shared sprint and the in-memory example.
 */
export function PlanningBoard({
  data,
  writer,
  example = false,
  onSelect,
  onNewSprint,
  onCommitted,
  log,
}: {
  data: PlanningData;
  writer: PlanningWriter;
  /** The example: nothing is queued for Poker, and the sprint can't be started. */
  example?: boolean;
  onSelect: (id: string) => void;
  onNewSprint: () => void;
  /** After the sprint is started (the page opens the cockpit). */
  onCommitted?: () => void;
  log: (action: string, payload: Record<string, unknown>) => void;
}) {
  const { sprints, sprint, stories, backlogItems, capacityPlans, cadence } = data;
  const retroBoards = data.retroBoards ?? NO_BOARDS;
  const impediments = data.impediments ?? NO_IMPEDIMENTS;
  const kanbanBoards = data.kanbanBoards;
  const today = useToday();
  const [target, setTarget] = useState("");
  // The number field's own verdict on the last keystroke ("3e" reads as blank).
  const [targetBad, setTargetBad] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const sprintHeadingId = useId();
  const backlogHeadingId = useId();
  // Where focus goes after the next move (see focusAfterMove), and what the
  // live region says about it.
  const refocus = useRef<FocusTarget | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // The refinedAt a scenario delete left, so its Undo puts the earlier one back.
  const [gwtMarks] = useState(createRefinedMarks);

  const velocity = useMemo(
    () => averageVelocity(completedSprints(sprints), sprint.id),
    [sprints, sprint.id]
  );
  const capacity = useMemo(
    () =>
      readCapacity(
        capacityPlans,
        sprint.id,
        velocity.average,
        forecastContext({
          plans: capacityPlans,
          sprints,
          sprintId: sprint.id,
          cadence,
          velocitySprintIds: velocity.sprintIds,
        })
      ),
    [capacityPlans, sprints, sprint.id, velocity, cadence]
  );
  // What a sprint of this length is likely to finish, with its range.
  const [teamCadence] = useCeremonyCadence();
  const recent = useMemo(
    () => sharedVelocity(sprints.filter((s) => s.id !== sprint.id)),
    [sprints, sprint.id]
  );
  const expected = useMemo(
    () =>
      nextSprint(
        sprints.filter((s) => s.id !== sprint.id),
        { next: sprint, cadence: teamCadence }
      ),
    [sprints, sprint, teamCadence]
  );
  const suggestion = suggestedPoints(capacity, expected?.points ?? null);
  const inSprint = useMemo(() => sprintStories(stories, sprint.id), [stories, sprint.id]);
  // In the backlog's decided order as it is now (a story reads its item's live rank).
  const backlog = useMemo(() => backlogStories(stories, backlogItems), [stories, backlogItems]);
  const places = useMemo(() => backlogPlaces(backlog, backlogItems), [backlog, backlogItems]);
  const leftovers = useMemo(
    () => leftoverGroups(sprints, stories, sprint.id),
    [sprints, stories, sprint.id]
  );
  const methodRows = useWorkspaceStore((s) => s.prioritizations);
  const candidates = useMemo(
    () => importCandidates(backlogItems, stories, methodRows),
    [backlogItems, stories, methodRows]
  );
  const wonts = useMemo(
    () => importWonts(backlogItems, stories, methodRows),
    [backlogItems, stories, methodRows]
  );
  const placed = useMemo(() => placedWonts(candidates, methodRows), [candidates, methodRows]);
  // The last retro's open actions and the open impediments, each with the
  // story it became and where that story is now.
  const improvements = useMemo(
    () =>
      improvementsFor({ sprint, sprints, retroBoards, impediments, stories, kanbanBoards, today }),
    [sprint, sprints, retroBoards, impediments, stories, kanbanBoards, today]
  );
  const typedTarget = target.trim() === "" ? null : Number(target);
  const targetProblem = targetError(target, targetBad);
  const targetPoints =
    targetProblem !== undefined ? null : typedTarget !== null ? typedTarget : suggestion;
  // Fill, the buffer's line and the check share one answer to what fits
  // beside the interrupt buffer. A typed target is taken as it is; one read
  // from the velocity has the interrupts past sprints logged out already.
  const logged = useMemo(
    () => (typedTarget === null ? loggedPerSprint(data.interruptItems ?? [], recent.sprintIds) : 0),
    [typedTarget, data.interruptItems, recent.sprintIds]
  );
  const room = storyRoom(targetPoints, sprint, logged);
  const otherActive = useMemo(
    () => sprints.filter((s) => s.status === "active" && s.id !== sprint.id),
    [sprints, sprint.id]
  );
  const checkReadiness = useMemo(() => usesReadiness(stories), [stories]);
  const warnings = useMemo(
    () =>
      planWarnings({
        sprint,
        stories: inSprint,
        targetPoints,
        room: storyRoom(targetPoints, sprint, logged),
        otherActive,
        checkReadiness,
      }),
    [sprint, inSprint, targetPoints, logged, otherActive, checkReadiness]
  );
  const unsized = useMemo(() => inSprint.filter((s) => storyPoints(s) <= 0), [inSprint]);
  const planned = totalStoryPoints(inSprint);
  const load = useMemo(
    () => inSprint.map((s) => ({ id: s.id, points: storyPoints(s) })),
    [inSprint]
  );
  const closed = isClosed(sprint);
  // Stories left over come first: Amr stands beside those until they are settled.
  const planPicture =
    closed || leftovers.length > 0
      ? undefined
      : warnings.map((w) => PLAN_PICTURE[w.id]).find(Boolean);

  const markdown = useMemo(
    () =>
      planToMarkdown({
        sprint,
        stories: inSprint,
        capacityHours: capacity.hours,
        targetPoints,
        averageVelocity: velocity.average,
        capacityRatio: capacity.ratio,
        capacityNormal: capacity.normal,
        capacityDays: capacity.personDays,
        capacityHint: capacity.hint,
        suggestedPoints: suggestion,
        leftovers,
        improvements,
      }),
    [
      sprint,
      inSprint,
      capacity,
      targetPoints,
      velocity.average,
      suggestion,
      leftovers,
      improvements,
    ]
  );

  /* ── Stories ──────────────────────────────────────────────────────────── */

  /** The story as stored now, for an Undo snapshot. */
  const fresh = (story: Story) => writer.stories().find((s) => s.id === story.id) ?? story;

  // A carried-over story keeps its status (work in progress stays in
  // progress); one from the backlog becomes "to do". Nothing goes into a
  // closed sprint: its boxes are locked, this is the guard.
  const moveIn = (story: Story) => {
    if (closed) return;
    placeStory(writer, story.id, sprint.id, story.status === "backlog" ? "todo" : story.status);
  };

  /** Moves the story out; true when an undoable toast says so. */
  const moveOut = (story: Story): boolean => {
    // Done stays done, in its sprint: the box is locked, this is the guard.
    if (story.status === "done") return false;
    const before = fresh(story);
    const apply = () => placeStory(writer, story.id, undefined, "backlog");
    let undoMove = () => {};
    if (story.status === "in_progress" || story.status === "review") {
      // Work had started: going back to the backlog clears its start time.
      undoable({
        label: `Moved “${shortTitle(story.title)}” back to the backlog`,
        description: "Work on it had started; Undo puts it back as it was.",
        apply: () => {
          apply();
          undoMove = undoOfMove(writer, [before]);
        },
        revert: () => undoMove(),
      });
      return true;
    }
    apply();
    return false;
  };

  // After a move, focus goes to the story now in the moved one's place (or
  // the section's heading), and the live region says where the story went.
  useEffect(() => {
    const next = refocus.current;
    if (!next) return;
    refocus.current = null;
    focusAfterMove(rootRef.current, next);
  });

  /** A tick in `listKey` (the backlog, or a closed sprint's left-overs): into the sprint. */
  const tickIn = (listKey: string) => (story: Story, index: number) => {
    if (closed) return;
    refocus.current = { listKey, index, fallbackId: sprintHeadingId };
    moveIn(story);
    setAnnouncement(`Added “${shortTitle(story.title)}” to ${sprint.name}.`);
  };

  const tickOut = (story: Story, index: number) => {
    refocus.current = { listKey: "sprint", index, fallbackId: sprintHeadingId };
    const toasted = moveOut(story);
    // The undoable toast announces itself; say it once.
    setAnnouncement(toasted ? "" : `Moved “${shortTitle(story.title)}” back to the backlog.`);
  };

  const setPoints = (story: Story, points: number | undefined) => {
    const next: Story = { ...fresh(story) };
    if (points === undefined) delete next.points;
    else next.points = points;
    writer.upsertStory(next);
  };

  const rename = (story: Story, title: string) =>
    writer.upsertStory({ ...fresh(story), title: title.slice(0, 200) });

  /** The story's acceptance criteria, notes, ticket key and link, as its Details form saved them. */
  const saveDetails = (story: Story, details: StoryDetails) =>
    writer.upsertStory(withStoryDetails(fresh(story), details));

  /**
   * The story's Given/When/Then scenarios, beside its free-text criteria. A
   * delete's Undo keeps the refinedAt the story had before the delete.
   */
  const saveGwt = (story: Story, gwt: StoryGwt[], write?: GwtWrite) => {
    const current = fresh(story);
    const next = withStoryGwt(current, gwt);
    writer.upsertStory(write?.kind === "restore" ? gwtMarks.putBack(write.key, next) : next);
    if (write?.kind === "remove")
      gwtMarks.note(write.key, current.refinedAt, fresh(story).refinedAt);
  };

  /** What a row's remove control may do: delete, leave a running sprint, or nothing. */
  const removalOf = (story: Story) => storyRemoval(story, sprints);

  /**
   * Why a story that has left a running or closed sprint has no bin: that
   * sprint's charts still count it. Undefined for every other story.
   */
  const keptNoteOf = (story: Story) => {
    const kept = sprintKeepingStory(story, sprints);
    return kept ? keptForSprintNote(kept.name) : undefined;
  };

  /**
   * The bin on a row of `listKey`: the story is deleted, with Undo back to
   * its place. Only where `storyRemoval` allows it (the backlog, or a sprint
   * that hasn't started, for a story no started sprint still counts): the
   * row shows no bin otherwise, this is the guard.
   */
  const deleteStory = (listKey: string, fallbackId: string) => (story: Story, index: number) => {
    if (removalOf(fresh(story)) !== "delete") return;
    refocus.current = { listKey, index, fallbackId };
    let restore: (() => void) | null = null;
    undoable({
      label: `Deleted “${shortTitle(story.title)}”`,
      apply: () => {
        restore = writer.deleteStory(story.id);
      },
      revert: () => restore?.(),
    });
    // The undoable toast announces itself; say it once.
    setAnnouncement("");
    log(SPRINT_PLANNING_ACTIONS.STORY_DELETED, { storyId: story.id, title: story.title });
  };

  /* ── Paste stories ────────────────────────────────────────────────────── */

  // The list being pasted (null: the panel is closed), and whether it came
  // from the sprint's own add field, which ticks "into the sprint" for it.
  // `more` is a list pasted into that field while the panel was open: the
  // panel reads `text` only as it opens, so a later list is handed over to
  // be added to what it holds.
  const [pasting, setPasting] = useState<{
    text: string;
    intoSprint: boolean;
    more?: { text: string; n: number };
  } | null>(null);
  const pasteButton = useRef<HTMLButtonElement>(null);
  const closePaste = () => {
    setPasting(null);
    pasteButton.current?.focus();
  };

  /** Every pasted title becomes a story, in the pasted order, with one Undo for the lot. */
  const addPasted = ({ titles, dropped, cut, intoSprint }: PasteValues) => {
    const inSprintNow = intoSprint && !closed;
    const created = titles.map(
      (title): Story => ({
        id: `story_${nanoid(8)}`,
        title,
        ...(inSprintNow
          ? { status: "todo" as const, sprintId: sprint.id }
          : { status: "backlog" as const }),
      })
    );
    const notes = [
      dropped > 0 ? leftOutMessage(dropped) : "",
      cut > 0 ? `${cut} ${cut === 1 ? "title was" : "titles were"} cut to 200 characters.` : "",
    ].filter(Boolean);
    undoable({
      label: `Added ${storiesCount(created.length)} to ${inSprintNow ? sprint.name : "the backlog"}`,
      description: notes.length > 0 ? notes.join(" ") : undefined,
      // One write each way, however long the list.
      apply: () => writer.upsertStories(created),
      revert: () => writer.removeStories(created.map((s) => s.id)),
    });
    log(SPRINT_PLANNING_ACTIONS.STORIES_PASTED, {
      sprintId: sprint.id,
      count: created.length,
      intoSprint: inSprintNow,
    });
  };

  /* ── Import from Jira (CSV) ───────────────────────────────────────────── */

  const [jiraOpen, setJiraOpen] = useState(false);
  const jiraButton = useRef<HTMLButtonElement>(null);
  const closeJira = () => {
    setJiraOpen(false);
    jiraButton.current?.focus();
  };

  /**
   * The export's new issues become backlog stories, and the stories already
   * here (matched by ticket key) take its points, in one write with one
   * Undo for the lot. Undo removes the new stories and puts each changed
   * story's points back as they were (with the refinedAt from before them,
   * unless it was refined since), leaving anything else done to it since:
   * points set again since stay.
   */
  const importJira = (preview: JiraImportPreview) => {
    const created = jiraStories(preview.add, () => `story_${nanoid(8)}`);
    // Read now: a story the preview matched may have changed or gone since.
    const stored = new Map(writer.stories().map((s) => [s.id, s]));
    const changes = preview.update.filter((c) => stored.has(c.storyId));
    const changed = changes.flatMap((c) => {
      const story = stored.get(c.storyId);
      return story ? [{ ...story, points: c.to }] : [];
    });
    if (created.length + changed.length === 0) return;
    const { label, description } = jiraImportToast(created.length, changed.length);
    // The refinedAt each changed story's points write left.
    const stamps = new Map<string, string | undefined>();
    undoable({
      label,
      description,
      // One write each way, however long the export.
      apply: () => {
        writer.upsertStories([...created, ...changed]);
        const saved = new Map(writer.stories().map((s) => [s.id, s]));
        for (const c of changes) stamps.set(c.storyId, saved.get(c.storyId)?.refinedAt);
      },
      revert: () => {
        if (created.length > 0) writer.removeStories(created.map((s) => s.id));
        const now = new Map(writer.stories().map((s) => [s.id, s]));
        const back = changes.flatMap((c) => {
          const story = now.get(c.storyId);
          // Points set again since stay.
          if (!story || story.points !== c.to) return [];
          const next: Story = { ...story };
          if (c.from === undefined) delete next.points;
          else next.points = c.from;
          return [
            withRefinedPutBack(next, stamps.get(c.storyId), stored.get(c.storyId)?.refinedAt),
          ];
        });
        if (back.length > 0) writer.upsertStories(back);
      },
    });
    log(SPRINT_PLANNING_ACTIONS.JIRA_IMPORTED, {
      sprintId: sprint.id,
      added: created.length,
      updated: changed.length,
    });
    closeJira();
  };

  const form = useItemForm<StoryDraft, StoryValues, StoryField>({
    initial: EMPTY_STORY_DRAFT,
    validate: validateStory,
    onSave: ({ title, points }) => {
      const story: Story = {
        id: `story_${nanoid(8)}`,
        title,
        status: "todo",
        sprintId: sprint.id,
        ...(points !== undefined ? { points } : {}),
      };
      writer.upsertStory(story);
      log(SPRINT_PLANNING_ACTIONS.STORY_ADDED, { sprintId: sprint.id, storyId: story.id, title });
    },
  });

  // The group's section goes once it is settled: focus moves to where its
  // stories went.
  const carryGroup = (group: LeftoverGroup) => {
    if (closed) return;
    const before = group.stories.map(fresh);
    let undoMove = () => {};
    refocus.current = { fallbackId: sprintHeadingId };
    undoable({
      label: `Carried ${storiesCount(before.length)} over to ${sprint.name}`,
      description: group.sprint
        ? `${pointsCount(group.points)} left over from ${group.sprint.name}`
        : `${pointsCount(group.points)} that were in no sprint`,
      apply: () => {
        for (const s of before) moveIn(s);
        undoMove = undoOfMove(writer, before);
      },
      revert: () => undoMove(),
    });
    log(SPRINT_PLANNING_ACTIONS.STORIES_CARRIED_OVER, {
      sprintId: sprint.id,
      fromSprintId: group.sprint?.id,
      count: before.length,
    });
  };

  const sendGroupBack = (group: LeftoverGroup) => {
    const before = group.stories.map(fresh);
    let undoMove = () => {};
    refocus.current = { fallbackId: backlogHeadingId };
    undoable({
      label: `Moved ${storiesCount(before.length)}${group.sprint ? ` from ${group.sprint.name}` : ""} back to the backlog`,
      description: `${pointsCount(group.points)}, ready to plan again`,
      apply: () => {
        for (const s of before) placeStory(writer, s.id, undefined, "backlog");
        undoMove = undoOfMove(writer, before);
      },
      revert: () => undoMove(),
    });
    log(SPRINT_PLANNING_ACTIONS.STORIES_RETURNED, {
      fromSprintId: group.sprint?.id,
      count: before.length,
    });
  };

  /* ── From the last retro ──────────────────────────────────────────────── */

  /** A row's story that waits in the backlog goes into the sprint; Undo puts it back. */
  const planWaiting = (story: Story, description: string) => {
    const before = fresh(story);
    let undoMove = () => {};
    undoable({
      label: `Added “${shortTitle(story.title)}” to ${sprint.name}`,
      description,
      apply: () => {
        moveIn(before);
        undoMove = undoOfMove(writer, [before]);
      },
      revert: () => undoMove(),
    });
  };

  const logImprovement = (storyId: string, from: "retro" | "impediments", sourceId: string) =>
    log(SPRINT_PLANNING_ACTIONS.IMPROVEMENT_ADDED, {
      sprintId: sprint.id,
      storyId,
      from,
      sourceId,
    });

  /**
   * "Add to this sprint" on a retro action: a story in the sprint, made the
   * way the backlog-story hand-off makes one, with the link on the retro
   * card that closes the action once the story is done. Undo removes the
   * story and the link (and puts back an older link to a story since
   * deleted). The row shows no button once it is planned; this is the guard.
   */
  const addAction = ({ action, place }: PlannedAction) => {
    const mode = closed ? null : addMode(place);
    if (mode === null) return;
    // The undoable toast announces itself; say it once.
    setAnnouncement("");
    const closes = "The retro action closes when this story is done.";
    if (mode === "move" && place.where !== "none") {
      planWaiting(place.story, closes);
      logImprovement(place.story.id, "retro", action.id);
      return;
    }
    const story: Story = {
      ...buildBacklogStory({
        // A long action is cut to a story title: the hand-off puts all of it in the notes.
        title: action.text,
        owner: action.assignee || undefined,
        sourceRef: actionSourceRef(action),
      }),
      status: "todo",
      sprintId: sprint.id,
    };
    const link: HandoffLink = {
      route: STORY_ROUTE,
      targetId: story.id,
      at: new Date().toISOString(),
    };
    const previous = findLink(action.sentTo, STORY_ROUTE);
    undoable({
      label: `Added “${shortTitle(action.text)}” to ${sprint.name}`,
      description: closes,
      apply: () => {
        writer.upsertStory(story);
        writer.setActionLinks(action.boardId, action.id, (links) => withLink(links, link));
      },
      revert: () => {
        writer.removeStories([story.id]);
        writer.setActionLinks(action.boardId, action.id, (links) => {
          const rest = withoutLink(links, link);
          return previous && !findLink(rest, STORY_ROUTE) ? [...rest, previous] : rest;
        });
      },
    });
    logImprovement(story.id, "retro", action.id);
  };

  /**
   * "Add to this sprint" on an open impediment: a story in the sprint that
   * names the impediment as where it came from. The impediment itself is
   * left as it is: resolving it stays a decision for the Impediments page.
   */
  const addImpediment = ({ impediment, place }: PlannedImpediment) => {
    const mode = closed ? null : addMode(place);
    if (mode === null) return;
    setAnnouncement("");
    const stays = "The impediment stays open until you resolve it in Impediments.";
    if (mode === "move" && place.where !== "none") {
      planWaiting(place.story, stays);
      logImprovement(place.story.id, "impediments", impediment.id);
      return;
    }
    const story: Story = {
      ...buildBacklogStory({
        title: impediment.title,
        description: impediment.description,
        owner: impediment.owner,
        sourceRef: impedimentSourceRef(impediment),
      }),
      status: "todo",
      sprintId: sprint.id,
    };
    undoable({
      label: `Added “${shortTitle(impediment.title)}” to ${sprint.name}`,
      description: stays,
      apply: () => writer.upsertStory(story),
      revert: () => writer.removeStories([story.id]),
    });
    logImprovement(story.id, "impediments", impediment.id);
  };

  const fillToCapacity = () => {
    if (closed) return;
    if (targetPoints === null || targetPoints <= 0) {
      toast.error("Set a capacity target first.");
      return;
    }
    const left = round1((room?.room ?? targetPoints) - planned);
    const kept =
      room && room.kept > 0 ? `${pointsText(room.kept)} kept for interrupts.` : undefined;
    if (left <= 0) {
      toast.info(
        "The sprint is already at capacity.",
        kept && planned < targetPoints ? { description: kept } : undefined
      );
      return;
    }
    const fill = planFill(backlog, left);
    const skipped = [kept, skippedText(fill)].filter(Boolean).join(" ") || undefined;
    if (fill.selected.length === 0) {
      toast.info("No sized backlog story fits in the points left.", { description: skipped });
      return;
    }
    const before = fill.selected.map(fresh);
    let undoMove = () => {};
    undoable({
      label: `${storiesCount(before.length)} added to ${sprint.name}`,
      description: [
        `${fmt(fill.totalPoints)} points, ${backlogOrderText(fill.selected)}.`,
        notRefinedText(fill.selected, checkReadiness),
        skipped,
      ]
        .filter(Boolean)
        .join(" "),
      apply: () => {
        for (const s of before) moveIn(s);
        undoMove = undoOfMove(writer, before);
      },
      revert: () => undoMove(),
    });
    log(SPRINT_PLANNING_ACTIONS.FILLED_TO_CAPACITY, {
      sprintId: sprint.id,
      count: before.length,
      points: fill.totalPoints,
      skipped: fill.tooBig.length + fill.unestimated.length,
    });
  };

  const importFromBacklog = () => {
    if (candidates.length === 0) return;
    // With the method rows, so an item whose WSJF only a row linked before
    // Phase 7 holds imports with that score, as the hub shows it.
    const rows = useWorkspaceStore.getState().prioritizations ?? [];
    const created = candidates.map((item) =>
      storyFromBacklogItem(item, `story_${nanoid(8)}`, rows)
    );
    undoable({
      label: `${storiesCount(created.length)} imported from the backlog`,
      // The backlog lists them in the shared order (compareBacklogOrder): say which.
      description: `Listed ${backlogOrderText(created)}.${wontsText(wonts)}`,
      apply: () => writer.upsertStories(created),
      revert: () => writer.removeStories(created.map((s) => s.id)),
    });
    log(SPRINT_PLANNING_ACTIONS.STORIES_IMPORTED, { sprintId: sprint.id, count: created.length });
  };

  const queueUnsized = () => {
    const queued = new Set(
      (currentPokerLog()?.queue ?? [])
        .filter((q) => q.sourceRef.tool === "story")
        .map((q) => q.sourceRef.id)
    );
    const toQueue = unsized.filter((s) => !queued.has(s.id));
    for (const s of toQueue) {
      // With its notes and acceptance criteria, as the description Poker shows.
      pokerQueueRoute.send(storyQueueSource(s));
    }
    toast.success(
      toQueue.length === 0
        ? "Those stories are already in the Planning Poker queue."
        : `${storiesCount(toQueue.length)} queued for Planning Poker`
    );
  };

  // The team's Product Goal, read only, beside the sprint goal being written.
  const productGoal = useActiveProductGoal();

  /** The sprint's interrupt buffer (Interrupt Buffer reads it and logs what lands in it). */
  const saveBuffer = (buffer: SprintInterruptBuffer | undefined) => {
    if (closed) return;
    writer.updateSprint(sprint.id, { interruptBuffer: buffer });
    log(SPRINT_PLANNING_ACTIONS.BUFFER_SET, {
      sprintId: sprint.id,
      pct: buffer?.pct ?? null,
      points: buffer?.points ?? null,
    });
    setAnnouncement(buffer ? "Interrupt buffer saved." : "Interrupt buffer cleared.");
  };

  const saveGoal = (value: string) => {
    const goal = value.trim();
    if (goal !== (sprint.goal ?? "").trim()) {
      writer.updateSprint(sprint.id, { goal: goal || undefined });
    }
  };

  const commit = () => {
    // Starting a closed sprint again would take it out of velocity (only
    // completed sprints count); the button isn't offered, this is the guard.
    if (closed) return;
    const starting = sprint.status !== "active";
    const patch = {
      pointsPlanned: planned,
      ...(starting ? { status: "active" as const } : {}),
    };
    undoable({
      label: starting ? `${sprint.name} started` : `${sprint.name} updated`,
      description: `${fmt(planned)} points committed`,
      apply: () => writer.updateSprint(sprint.id, patch),
      // Committed, closed or reopened again since: that stays.
      revert: () => {
        const now = writer.sprint(sprint.id);
        if (!now) return;
        // A closed sprint's commitment is part of its result (velocity, say/do).
        if (isClosed(now)) {
          undoNote(`Not undone: ${now.name} was closed since.`);
          return;
        }
        const saved = { ...sprint, ...patch };
        const { pointsPlanned, status } = putBack(now, sprint, saved, ["pointsPlanned", "status"]);
        writer.updateSprint(sprint.id, { pointsPlanned, status });
        if (now.pointsPlanned !== saved.pointsPlanned || now.status !== saved.status) {
          undoNote(`Kept what was changed on ${now.name} since.`);
        }
      },
      // The page moves on to the cockpit, and the Undo goes with it.
      keepOnNavigate: Boolean(onCommitted),
    });
    log(SPRINT_PLANNING_ACTIONS.SPRINT_COMMITTED, {
      sprintId: sprint.id,
      name: sprint.name,
      pointsPlanned: planned,
      stories: inSprint.length,
    });
    onCommitted?.();
  };

  // On a closed sprint it would read as a second forecast of the next one.
  const spread = closed ? null : velocityRangeText(expected, recent.points);
  const range = closed ? null : velocityRange(expected, recent.points);
  const target0 = targetPoints !== null && targetPoints > 0 ? targetPoints : null;
  // Nought to a little past the furthest mark, so none stands at the very edge.
  const rulerEnd = Math.max(velocity.average ?? 0, range?.[1] ?? 0, target0 ?? 0) * 1.1;
  const capacityNote = !capacity.plan
    ? "No capacity plan yet"
    : capacity.people === 0
      ? "Nobody in the capacity plan yet"
      : `${capacity.people} ${capacity.people === 1 ? "person" : "people"}, from ${
          capacity.perSprint ? `${sprint.name}'s plan` : "your general plan"
        }${capacity.example ? " (example members)" : ""}`;

  const closedNote = closed
    ? `${sprint.name} is ${sprint.status === "cancelled" ? "cancelled" : "completed"}, so nothing more can be planned into it. Pick a sprint that is still open, or start a new one.`
    : undefined;
  const cantAdd = closed ? `${sprint.name} is closed` : undefined;

  return (
    <div ref={rootRef} className="space-y-6">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <SprintPicker
            sprints={[...sprints]}
            selectedId={sprint.id}
            onSelect={onSelect}
            allowCreate={false}
          />
          <Button type="button" variant="outline" size="sm" onClick={onNewSprint}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            {example ? "Start your own" : "New sprint"}
          </Button>
        </div>
        <ExportButton
          filename={`sprint-plan-${slug(sprint.name)}`}
          markdown={markdown}
          clipboardText={markdown}
          csvData={planCsv(inSprint)}
          jsonData={{ sprint, stories: inSprint }}
        />
      </div>

      {/* 1. Capacity */}
      <SectionCard
        title="1. Capacity and commitment"
        art={MEASURED}
        className="relative @container/capacity"
      >
        <StepDone step={1} done={target0 !== null} />
        <div className="mt-1.5 grid grid-cols-1 gap-4 @[40rem]/capacity:grid-cols-3">
          <div className="taped rounded-lg border border-border bg-card p-3">
            <p className="text-xs font-medium text-sub">Team capacity</p>
            <p
              className="mt-1 font-data text-2xl font-semibold text-text"
              data-field="capacity-hours"
            >
              {capacity.hours !== null ? `${fmt(capacity.hours)} h` : "—"}
            </p>
            {capacity.people > 0 && (
              <Tally count={capacity.people} shape="head" className="mb-1.5 mt-1 flex" />
            )}
            <p className="text-xs text-sub">
              {capacityNote}
              {" · "}
              <Link
                href={sprintHref("/capacity-planner", sprint.id)}
                className="text-accent hover:underline"
              >
                {capacity.perSprint || !capacity.plan
                  ? "Capacity Planner"
                  : `Plan ${sprint.name}'s capacity`}
              </Link>
            </p>
          </div>
          <div className="taped rounded-lg border border-border bg-card p-3">
            <p className="text-xs font-medium text-sub">Recent velocity</p>
            <p className="mt-1 font-data text-2xl font-semibold text-text" data-field="velocity">
              {velocity.average === null ? "—" : `${fmt(velocity.average)} pts`}
            </p>
            {velocity.average !== null && velocity.average > 0 && (
              <Ruler
                max={rulerEnd}
                ticks={4}
                marks={[
                  ...(range ? [{ kind: "range", from: range[0], to: range[1] } as const] : []),
                  { kind: "now", at: velocity.average },
                  ...(target0 !== null ? [{ kind: "flag", at: target0 } as const] : []),
                ]}
                className="-mx-1 mb-1.5"
              />
            )}
            <p className="text-xs text-sub">
              {velocity.average === null
                ? noVelocityReason(velocity)
                : `Average of the last ${velocity.count} ${velocity.count === 1 ? "sprint" : "sprints"}`}
              {" · "}
              <Link href="/velocity" className="text-accent hover:underline">
                Velocity
              </Link>
            </p>
            {spread && (
              <p className="mt-1 text-xs text-sub" data-field="velocity-range">
                {spread}
              </p>
            )}
          </div>
          <Field
            label="Capacity target"
            hint={
              suggestion === null
                ? "Points this sprint can take, for the checks below"
                : `Blank uses the suggestion, ${fmt(suggestion)}`
            }
            error={targetProblem}
          >
            {(control) => (
              <div className="flex items-center gap-2">
                <Input
                  {...control}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={target}
                  placeholder={suggestion === null ? "" : fmt(suggestion)}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    setTargetBad(e.currentTarget.validity?.badInput === true);
                  }}
                  // A word in the empty box changes no value, so onChange never hears of it.
                  onInput={(e) => setTargetBad(e.currentTarget.validity?.badInput === true)}
                />
                <span className="text-sm text-sub">points</span>
              </div>
            )}
          </Field>
        </div>
        <p className="mt-4 text-sm text-text" data-field="forecast">
          {forecastText(capacity, velocity.average, expected)}
        </p>
        {capacity.hint && (
          <p className="mt-2 text-xs text-sub" data-field="forecast-hint">
            {capacity.hint}
          </p>
        )}
        <PlanningBuffer
          sprint={sprint}
          plannedPoints={planned}
          targetPoints={targetPoints}
          logged={logged}
          disabled={closed}
          example={example}
          onSave={saveBuffer}
        />
      </SectionCard>

      {/* 2. Goal */}
      <SectionCard title="2. Sprint goal" art={SPRINT_FLAG} className="relative">
        <StepDone step={2} done={Boolean(sprint.goal?.trim())} />
        {!example && <ProductGoalLine goal={productGoal} className="mb-3" />}
        <GoalEditor key={sprint.id} goal={sprint.goal ?? ""} onSave={saveGoal} />
        <p className="mt-2 text-xs text-sub">
          Want help wording it? The{" "}
          <Link href="/sprint-goal" className="text-accent hover:underline">
            Sprint Goal Builder
          </Link>{" "}
          walks from the business objective to a testable goal and writes it here.
        </p>
      </SectionCard>

      {/* 3. Stories */}
      <SectionCard title="3. Stories" art={INTO_THE_BOX} className="relative">
        <StepDone step={3} done={inSprint.length > 0} />
        <div className="space-y-5">
          {closedNote && (
            <AmrBeside picture={AMR_READ_ONLY}>
              <p className="text-sm text-text [overflow-wrap:anywhere]" data-field="closed">
                {closedNote}
              </p>
            </AmrBeside>
          )}
          {/* In the body, not the card's header: three buttons in a row don't fit a phone. */}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={closed}
              onClick={fillToCapacity}
            >
              <Wand2 className="mr-1 h-4 w-4" aria-hidden="true" />
              Fill to capacity
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={candidates.length === 0}
              onClick={importFromBacklog}
            >
              Import from the backlog{candidates.length > 0 ? ` (${candidates.length})` : ""}
            </Button>
            {!example && unsized.length > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={queueUnsized}>
                Estimate {unsized.length} in Planning Poker
              </Button>
            )}
            <Button
              ref={pasteButton}
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={pasting !== null}
              onClick={() => (pasting ? closePaste() : setPasting({ text: "", intoSprint: false }))}
            >
              <ClipboardPaste className="mr-1 h-4 w-4" aria-hidden="true" />
              Paste stories
            </Button>
            <Button
              ref={jiraButton}
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={jiraOpen}
              onClick={() => (jiraOpen ? closeJira() : setJiraOpen(true))}
            >
              <FileUp className="mr-1 h-4 w-4" aria-hidden="true" />
              Import from Jira (CSV)
            </Button>
          </div>
          {placed.length > 0 && (
            <p className="text-sm text-sub">
              {placedWontsText(placed)}{" "}
              <Link href={DECIDE_ORDER_HREF} className="text-accent hover:underline">
                Take {placed.length === 1 ? "it" : "them"} out of the order
              </Link>{" "}
              to leave {placed.length === 1 ? "it" : "them"} behind.
            </p>
          )}
          {pasting && (
            <PasteStories
              initialText={pasting.text}
              intoSprintFirst={pasting.intoSprint}
              more={pasting.more}
              sprintName={closed ? undefined : sprint.name}
              onAdd={addPasted}
              onClose={closePaste}
            />
          )}
          {jiraOpen && (
            <JiraImport
              stories={stories}
              storageUsed={writer.storageUsed}
              onImport={importJira}
              onClose={closeJira}
            />
          )}
          <div>
            <h3
              id={sprintHeadingId}
              tabIndex={-1}
              className="mb-2 text-sm font-semibold text-text outline-none"
            >
              In {sprint.name} <span className="font-normal text-sub">· {planLine(inSprint)}</span>
            </h3>
            {inSprint.length > 0 && (
              <LoadBar
                stories={load}
                target={targetPoints}
                room={room?.room}
                small
                className="mb-3"
              />
            )}
            {inSprint.length === 0 ? (
              <p className="text-sm text-sub">
                {closed
                  ? "Nothing was planned into it."
                  : "Nothing yet. Tick backlog stories below, fill to capacity, or add a story."}
              </p>
            ) : (
              <StoryList
                label={`Stories in ${sprint.name}`}
                listKey="sprint"
                stories={inSprint}
                checked
                onToggle={tickOut}
                onPoints={setPoints}
                onRename={rename}
                onDetails={saveDetails}
                onGwt={saveGwt}
                onDelete={deleteStory("sprint", sprintHeadingId)}
                removalOf={removalOf}
                keptNoteOf={keptNoteOf}
                showStatus
              />
            )}
            {!closed && (
              <ItemForm
                form={form}
                submitLabel="Add"
                submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                className="mt-3 flex flex-wrap items-start gap-2 space-y-0"
              >
                <Field
                  label="New story"
                  hideLabel
                  className="min-w-[min(100%,16.5rem)] flex-1"
                  error={form.errors.title}
                >
                  {(control) => (
                    <Input
                      {...control}
                      value={form.draft.title}
                      placeholder="Add a story and press Enter"
                      maxLength={200}
                      onChange={(e) => form.update({ title: e.target.value })}
                      // A list pasted here would run together into one title:
                      // it opens in "Paste stories" instead, one story a line.
                      // With the panel open already, it joins the panel's list.
                      onPaste={(e) => {
                        const text = e.clipboardData.getData("text");
                        if (!splitPastedLines(text, PASTE_STORIES_CAP)) return;
                        e.preventDefault();
                        setPasting((open) =>
                          open
                            ? { ...open, more: { text, n: (open.more?.n ?? 0) + 1 } }
                            : { text, intoSprint: true }
                        );
                      }}
                    />
                  )}
                </Field>
                <Field label="Points" hideLabel className="w-24" error={form.errors.points}>
                  {(control) => (
                    <Input
                      {...control}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={form.draft.points}
                      placeholder="Points"
                      onChange={(e) => form.update({ points: e.target.value })}
                      // Not onChange: clearing "5-" leaves the value blank, so that never fires.
                      onInput={(e) =>
                        form.update({ pointsBad: e.currentTarget.validity?.badInput === true })
                      }
                    />
                  )}
                </Field>
              </ItemForm>
            )}
          </div>

          {leftovers.map((group, i) => (
            <LeftoverSection
              key={group.sprint?.id ?? "none"}
              group={group}
              amr={i === 0 && !closed}
              canCarry={!closed}
              planning={sprint}
              onCarry={() => carryGroup(group)}
              onSendBack={() => sendGroupBack(group)}
            >
              <StoryList
                label={leftoverTitle(group)}
                listKey={`leftover-${group.sprint?.id ?? "none"}`}
                stories={group.stories}
                checked={false}
                onToggle={tickIn(`leftover-${group.sprint?.id ?? "none"}`)}
                onPoints={setPoints}
                onRename={rename}
                onDetails={saveDetails}
                onGwt={saveGwt}
                // A closed sprint's stories are locked: no bin, here or once
                // they are carried over or sent back (the sprint still counts them).
                removalOf={removalOf}
                showStatus
                cantAdd={cantAdd}
              />
            </LeftoverSection>
          ))}

          {hasImprovements(improvements) && (
            <ImprovementsPanel
              improvements={improvements}
              today={today}
              cantAdd={cantAdd}
              onAddAction={addAction}
              onAddImpediment={addImpediment}
            />
          )}

          <div>
            <h3
              id={backlogHeadingId}
              tabIndex={-1}
              className="mb-2 text-sm font-semibold text-text outline-none"
            >
              Backlog{" "}
              <span className="font-normal text-sub">
                · {storiesCount(backlog.length)}, {backlogOrderText(backlog)}
              </span>
            </h3>
            {/* Decide order places backlog items: it can't order stories typed here. */}
            {backlog.length > 1 && !hasBacklogOrder(backlog) && backlog.some(isFromBacklog) && (
              <p className="mb-2 text-sm text-sub">
                Nothing says yet which matters most, and Fill to capacity takes them in this order.{" "}
                <Link href={DECIDE_ORDER_HREF} className="text-accent hover:underline">
                  Decide the order
                </Link>
                .
              </p>
            )}
            {backlog.length === 0 ? (
              <p className="text-sm text-sub">
                The backlog is empty.{" "}
                {candidates.length > 0
                  ? "Import the Prioritizer's backlog above, or add stories."
                  : wonts.length > 0
                    ? `Nothing is left to import:${wontsText(wonts)} Give one a place in the order to bring it back, or add stories above.`
                    : "Add stories above, or score ideas in the Backlog Prioritizer first."}
              </p>
            ) : (
              <StoryList
                label="Backlog"
                listKey="backlog"
                stories={backlog}
                checked={false}
                onToggle={tickIn("backlog")}
                onPoints={setPoints}
                onRename={rename}
                onDetails={saveDetails}
                onGwt={saveGwt}
                onDelete={deleteStory("backlog", backlogHeadingId)}
                removalOf={removalOf}
                keptNoteOf={keptNoteOf}
                showPriority
                places={places}
                cantAdd={cantAdd}
              />
            )}
          </div>
        </div>
      </SectionCard>

      {/* 4. Commit */}
      <SectionCard title="4. Commit" art={STAMPED} className="relative">
        <StepDone step={4} done={sprint.status === "active" || sprint.status === "completed"} />
        <LoadBar stories={load} target={targetPoints} room={room?.room} className="mb-3" />
        <p className="text-sm text-text" data-field="commitment">
          <span className="font-semibold">{planLine(inSprint)}</span>
          {targetPoints !== null && targetPoints > 0 && (
            <span className="text-sub">
              {" "}
              against {fmt(targetPoints)} points of capacity
              {planned > 0 ? ` (${Math.round((planned / targetPoints) * 100)}%)` : ""}
            </span>
          )}
        </p>
        {warnings.length > 0 && (
          <div className="mt-3 flex items-center gap-3">
            {planPicture && <AmrStill picture={planPicture} size="sm" decorative />}
            <ul className="min-w-0 flex-1 space-y-2" aria-label="Things to check">
              {warnings.map((w) => (
                <li
                  key={w.id}
                  className="ink-note flex items-start gap-2 px-2.5 py-1.5 text-sm text-text"
                >
                  <svg
                    viewBox="0 0 10 20"
                    className="mt-px h-[1.125rem] w-2.5 shrink-0"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path className="ink-fill-ink" d={EXCLAMATION} />
                  </svg>
                  <span className="min-w-0">
                    {w.text}
                    {w.id === "not-ready" && (
                      <>
                        {" "}
                        <Link href="/refinement" className="text-accent hover:underline">
                          Refinement
                        </Link>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {example ? (
            <p className="text-sm text-sub">
              In your own sprint, this is where you start it and open the Sprint Cockpit.
            </p>
          ) : closed ? (
            <p className="min-w-0 text-sm text-sub" data-field="closed-commit">
              {`${sprint.name} is closed, so it can't be started again: its commitment stays at ${pointsCount(sprint.pointsPlanned)}.`}
            </p>
          ) : (
            <Button type="button" onClick={commit} disabled={inSprint.length === 0}>
              <Rocket className="mr-1 h-4 w-4" aria-hidden="true" />
              {/* What is saved as the commitment: the points of the stories in
                  the sprint, never the capacity target above. */}
              {sprint.status === "active"
                ? `Commit ${pointsCount(planned)}`
                : `Commit ${pointsCount(planned)} and start`}
            </Button>
          )}
          <Link
            href="/sprint"
            className="inline-flex items-center gap-1 text-sm font-medium text-sub hover:text-accent"
          >
            Sprint Cockpit
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </SectionCard>
    </div>
  );
}

/** One closed sprint's unfinished stories (or those in no sprint), with the two ways to settle them. */
function LeftoverSection({
  group,
  planning,
  canCarry,
  amr,
  onCarry,
  onSendBack,
  children,
}: {
  group: LeftoverGroup;
  planning: Sprint;
  /** False when the sprint being planned is itself closed. */
  canCarry: boolean;
  /** Amr beside the group: the first one only. */
  amr: boolean;
  onCarry: () => void;
  onSendBack: () => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={leftoverTitle(group)}
      className="rounded-lg border border-warning/40 bg-warning/5 p-3"
    >
      <div className="flex items-center gap-3">
        {amr ? (
          <AmrStill picture={AMR_LEFTOVERS} size="sm" decorative />
        ) : (
          <LeftoverBox count={group.stories.length} />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text">
            <span className="min-w-0">
              {leftoverTitle(group)}{" "}
              <span className="font-normal text-sub">
                · {storiesCount(group.stories.length)}, {pointsCount(group.points)}
              </span>
            </span>
          </h3>
          <p className="mt-1 text-xs text-sub">
            {leftoverReason(group)} in neither {planning.name} nor the backlog until you move{" "}
            {group.stories.length === 1 ? "it" : "them"}.
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {canCarry && (
          <Button type="button" size="sm" onClick={onCarry}>
            {carryOverLabel(group)}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={onSendBack}>
          Back to the backlog
        </Button>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** The goal, edited in a draft and saved when the field loses focus. */
function GoalEditor({ goal, onSave }: { goal: string; onSave: (value: string) => void }) {
  const [draft, setDraft] = useTypedDraft(goal);
  return (
    <Field label="Sprint goal" hint="One sentence the team can say yes or no to at the review.">
      {(control) => (
        <Textarea
          {...control}
          value={draft}
          maxLength={200}
          rows={2}
          placeholder="e.g. Customers can pay with a saved card"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onSave(draft)}
        />
      )}
    </Field>
  );
}
