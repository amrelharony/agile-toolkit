"use client";

import { useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { useShallow } from "zustand/react/shallow";
import { BookPlus, CornerDownRight, Pencil, Plus, Trash2, User } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { cn } from "@/lib/utils";
import { editedOver } from "@/lib/utils/edited-over";
import { undoable } from "@/lib/utils/undoable";
import { sendHandoff } from "@/lib/handoffs/send";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { JTBD_ACTIONS } from "@/lib/history/event-actions";
import { generateJtbdPrompts } from "@/lib/ai-prompts/jtbd-mapper";
import { STORY_CARD } from "@/lib/ink/drawings/options/jtbd-mapper";
import { AMR_JOB_STORIES } from "@/lib/mascot/pictures/job-stories";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { JobStory, Story, Workspace } from "@/lib/stores/workspace-types";
import { JobAddForm, JobRowEditor, sameJob, useJobAddForm, withJobValues } from "./job-form";
import type { JobValues } from "./job-form";
import { JobStrip } from "./job-strip";
import {
  JOB_TOOL,
  descendantIds,
  isCompleteJob,
  jobLinks,
  jobSentence,
  jobTree,
  jobsInTreeOrder,
  storiesByJob,
  storyTitleFor,
} from "./jobs";
import { buildExample } from "./example";
import { toMarkdown } from "./markdown";
import {
  opportunityGroups,
  resolveOpportunity,
  treeNodes,
  withoutOpportunity,
} from "./opportunities";
import type { OpportunityGroup, OpportunityLink } from "./opportunities";
import { LinkOpportunityMenu, OpportunityChip } from "./opportunity-link";
import { useFocusAfter } from "./use-focus-after";
import { jtbdSummary } from "./verdict";

/** How a job's backlog story stands, as the row's link names it. */
const STORY_STATE: Record<Story["status"], string> = {
  backlog: "on the backlog",
  todo: "to do",
  in_progress: "in progress",
  review: "in review",
  done: "done",
};

/**
 * The note saying why example jobs can't become stories or link to
 * opportunities; their disabled buttons point to it.
 */
const EXAMPLE_NOTE_ID = "jtbd-example-story-note";

/** Deep enough for any real job map; stops a hand-edited chain from blowing the stack. */
const MAX_DEPTH = 30;
/** Levels that indent on a phone; deeper ones line up under their parent, so it keeps its width. */
const INDENT_LEVELS = 3;

const EMPTY_JOBS: JobStory[] = [];

export function JtbdMapperClient() {
  const jobs = useWorkspaceStore((s) => s.jobStories ?? EMPTY_JOBS);
  const stories = useWorkspaceStore((s) => s.stories);
  // The Opportunity Tree's nodes, read live: a node renamed or deleted
  // there shows here at once (the job stores only the node's id).
  const trees = useWorkspaceStore((s) => s.opportunityTrees);
  const nodes = useMemo(() => treeNodes(trees), [trees]);
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const groups = useMemo(() => opportunityGroups(nodes), [nodes]);
  // A whole-array replace over the synced collection, reading the store at
  // the moment it writes so two quick edits can't overwrite each other.
  const setJobs = (update: (prev: JobStory[]) => JobStory[]) => {
    const cur = useWorkspaceStore.getState().jobStories ?? [];
    useWorkspaceStore.setState({ jobStories: update(cur) });
  };
  const { log } = useHistoryLogger("jtbd-mapper");
  const exportRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const focusAfter = useFocusAfter(exportRef);

  function add(v: JobValues) {
    const job: JobStory = { id: crypto.randomUUID(), ...v };
    setJobs((s) => [...s, job]);
    log(JTBD_ACTIONS.JOB_STORY_ADDED, {
      jobId: job.id,
      situation: job.situation,
      motivation: job.motivation,
      outcome: job.outcome,
      parentJobId: job.parentJobId,
      description: job.description,
      opportunityId: job.opportunityId,
    });
  }
  const form = useJobAddForm(add, jobs, groups);

  /** Close the editor, back on the row's Edit button. */
  function closeEditor(id: string) {
    setEditingId(null);
    focusAfter(`edit:${id}`);
  }

  function save(job: JobStory, v: JobValues) {
    closeEditor(job.id);
    if (sameJob(job, v)) return;
    const next = withJobValues(job, v);
    // Only what the form changed. It follows `job`, so `job` is what it is compared with.
    setJobs((s) => s.map((j) => (j.id === job.id ? editedOver(j, job, next) : j)));
    log(JTBD_ACTIONS.JOB_STORY_UPDATED, { jobId: job.id, patch: v });
  }

  /**
   * "Link to opportunity". Example jobs never link to real nodes, so the
   * example stays something to look at and clear, never mixed into the
   * team's discovery work; nor is a user's job offered an example node
   * (see opportunityGroups). Focus moves to the new chip, as the menu's
   * button is gone.
   */
  function linkOpportunity(job: JobStory, opportunityId: string) {
    if (isExampleId(job.id) || !nodeById.has(opportunityId)) return;
    setJobs((s) => s.map((j) => (j.id === job.id ? { ...j, opportunityId } : j)));
    log(JTBD_ACTIONS.JOB_STORY_UPDATED, { jobId: job.id, patch: { opportunityId } });
    focusAfter(`opportunity:${job.id}`);
  }

  /** Unlink, with Undo; focus goes back to the row's "Link to opportunity". */
  function unlinkOpportunity(job: JobStory) {
    const previous = job.opportunityId;
    if (!previous) return;
    focusAfter(`link-opportunity:${job.id}`, `edit:${job.id}`);
    undoable({
      label: "Unlinked the opportunity",
      description: jobSentence(job),
      apply: () => {
        setJobs((s) => s.map((j) => (j.id === job.id ? withoutOpportunity(j) : j)));
        log(JTBD_ACTIONS.JOB_STORY_UPDATED, { jobId: job.id, patch: { opportunityId: null } });
      },
      // Only a job still without a link gets it back: one linked anew since wins.
      revert: () =>
        setJobs((s) =>
          s.map((j) =>
            j.id === job.id && !j.opportunityId ? { ...j, opportunityId: previous } : j
          )
        ),
    });
  }

  /** "Add a job under this": the add form takes the parent and gets focus. */
  function addUnder(job: JobStory) {
    form.update({ parentJobId: job.id });
    const first = form.formRef.current?.querySelector<HTMLElement>("input");
    first?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    first?.focus();
  }

  // A job with sub-jobs asks what happens to them: removed with it, or
  // kept and moved up a level. Either way Undo puts everything back.
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const pendingJob = pendingRemoveId ? jobs.find((j) => j.id === pendingRemoveId) : undefined;
  const pendingNested = pendingRemoveId ? descendantIds(jobs, pendingRemoveId).size : 0;

  const requestRemove = (id: string) => {
    if (descendantIds(jobs, id).size > 0) setPendingRemoveId(id);
    else removeJob(id, "all");
  };

  function removeJob(id: string, nested: "all" | "keep") {
    const current = useWorkspaceStore.getState().jobStories ?? [];
    const job = current.find((j) => j.id === id);
    if (!job) return;
    // Focus moves to the next row still standing (else the one before, else
    // the add form) instead of dropping to the top of the page.
    const gone = nested === "keep" ? new Set([id]) : descendantIds(current, id).add(id);
    const order = jobsInTreeOrder(current).map((row) => row.job.id);
    const at = order.indexOf(id);
    const neighbour =
      order.slice(at + 1).find((j) => !gone.has(j)) ??
      order
        .slice(0, Math.max(0, at))
        .reverse()
        .find((j) => !gone.has(j));
    focusAfter(...(neighbour ? [`edit:${neighbour}`] : []), "add");
    const logRemoved = () =>
      log(JTBD_ACTIONS.JOB_STORY_REMOVED, {
        jobId: id,
        situation: job.situation,
        motivation: job.motivation,
        outcome: job.outcome,
      });

    if (nested === "keep") {
      const index = current.indexOf(job);
      const children = current.filter((j) => j.parentJobId === id).map((j) => j.id);
      // The children move to the removed job's own parent (or the top level).
      const newParent =
        job.parentJobId && current.some((j) => j.id === job.parentJobId)
          ? job.parentJobId
          : undefined;
      const moved = new Set(children);
      undoable({
        label: `Removed a job story; ${children.length} nested ${children.length === 1 ? "story" : "stories"} moved up a level`,
        description: jobSentence(job),
        apply: () => {
          setJobs((s) =>
            s
              .filter((j) => j.id !== id)
              .map((j) => {
                if (!moved.has(j.id)) return j;
                const next = { ...j };
                if (newParent) next.parentJobId = newParent;
                else delete next.parentJobId;
                return next;
              })
          );
          logRemoved();
        },
        revert: () =>
          setJobs((s) => {
            const out = s.map((j) =>
              // Only the children still where the removal put them go back.
              moved.has(j.id) && (j.parentJobId ?? undefined) === newParent
                ? { ...j, parentJobId: id }
                : j
            );
            if (!out.some((j) => j.id === id)) out.splice(Math.min(index, out.length), 0, job);
            return out;
          }),
      });
      return;
    }

    const toDelete = descendantIds(current, id);
    toDelete.add(id);
    // Remember each removed story's position for Undo.
    const removed = current.flatMap((j, index) => (toDelete.has(j.id) ? [{ job: j, index }] : []));
    const count = removed.length - 1;
    undoable({
      label:
        count > 0
          ? `Removed a job story and ${count} nested ${count === 1 ? "story" : "stories"}`
          : "Removed a job story",
      description: jobSentence(job),
      apply: () => {
        setJobs((s) => s.filter((j) => !toDelete.has(j.id)));
        logRemoved();
      },
      revert: () =>
        setJobs((s) => {
          const out = [...s];
          const present = new Set(s.map((j) => j.id));
          for (const r of removed) {
            if (present.has(r.job.id)) continue;
            out.splice(Math.min(r.index, out.length), 0, r.job);
          }
          return out;
        }),
    });
  }

  /**
   * "Create story": a backlog story titled from the job, which links back to
   * it. Only a complete job; focus then moves to the new "Story …" link.
   */
  function createStory(job: JobStory) {
    if (!isCompleteJob(job)) return;
    const sent = sendHandoff(
      "backlog-story",
      { title: storyTitleFor(job), sourceRef: { tool: JOB_TOOL, id: job.id } },
      {
        // The story's sourceRef is the link (see storiesByJob), so there is
        // nothing to record on the job.
        getLinks: () => jobLinks(job.id, useWorkspaceStore.getState().stories),
        setLinks: () => {},
      }
    );
    if (sent) focusAfter(`story:${job.id}`);
  }

  const loadExample = () => {
    const example = buildExample();
    const ids = new Set(example.map((j) => j.id));
    setJobs((s) => [...s.filter((j) => !ids.has(j.id)), ...example]);
    // An earlier empty "Add" shouldn't leave errors under the example.
    form.reset();
  };
  // Only the example's jobs go; a job of the user's filed under one of them
  // moves to the top level instead of dangling.
  const clearExample = () =>
    setJobs((s) =>
      s
        .filter((j) => !isExampleId(j.id))
        .map((j) => {
          if (!isExampleId(j.parentJobId)) return j;
          const next = { ...j };
          delete next.parentJobId;
          return next;
        })
    );

  const tree = useMemo(() => jobTree(jobs), [jobs]);
  const byJob = useMemo(() => storiesByJob(stories), [stories]);
  const summary = jtbdSummary(jobs, stories);

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Job Story Mapper",
      prompts: generateJtbdPrompts({ jobs }, workspace),
    }),
    [jobs, workspace]
  );

  const csvData = useMemo(
    () => ({
      headers: [
        "Situation",
        "Motivation",
        "Outcome",
        "Parent",
        "Description",
        "Backlog story",
        "Opportunity",
      ],
      rows: jobs.map((j) => {
        const parent = j.parentJobId ? jobs.find((p) => p.id === j.parentJobId) : undefined;
        const story = byJob.get(j.id);
        const link = resolveOpportunity(j, nodeById);
        return [
          j.situation,
          j.motivation,
          j.outcome,
          parent ? jobSentence(parent) : "",
          j.description ?? "",
          story ? (STORY_STATE[story.status] ?? story.status) : "",
          link.state === "linked" ? link.title : link.state === "missing" ? "(removed)" : "",
        ];
      }),
    }),
    [jobs, byJob, nodeById]
  );

  const renderRow = (job: JobStory, depth: number, seen: ReadonlySet<string>): React.ReactNode => {
    // jobTree already breaks cycles; this guards the recursion regardless.
    if (seen.has(job.id) || depth > MAX_DEPTH) return null;
    const nextSeen = new Set(seen).add(job.id);
    const children = tree.children.get(job.id) ?? [];
    return (
      <li
        key={job.id}
        // A job and all that hangs under it may be longer than a sheet of paper: its strips stay whole.
        className={cn("space-y-2", children.length > 0 && "print:!break-inside-auto")}
      >
        {editingId === job.id ? (
          <div className="rounded-lg border border-border bg-bg p-3">
            <JobRowEditor
              job={job}
              jobs={jobs}
              onSave={(v) => save(job, v)}
              onCancel={() => closeEditor(job.id)}
            />
          </div>
        ) : (
          <JobRow
            job={job}
            story={byJob.get(job.id)}
            opportunity={resolveOpportunity(job, nodeById)}
            trunk={
              children.length === 0
                ? undefined
                : depth < INDENT_LEVELS
                  ? "before:left-2"
                  : "before:left-0 sm:before:left-2"
            }
            groups={groups}
            onLinkOpportunity={(id) => linkOpportunity(job, id)}
            onUnlinkOpportunity={() => unlinkOpportunity(job)}
            onCreateStory={() => createStory(job)}
            onAddUnder={() => addUnder(job)}
            onEdit={() => setEditingId(job.id)}
            onRemove={() => requestRemove(job.id)}
          />
        )}
        {children.length > 0 && (
          <ul
            // The twigs are as long as the list's indent.
            className={cn(
              "ink-tree space-y-2 sm:[--twig:1.5rem]",
              depth < INDENT_LEVELS
                ? "ml-2 pl-3 [--twig:0.75rem] sm:pl-6"
                : "pl-1 [--twig:0.25rem] sm:ml-2 sm:pl-6"
            )}
            aria-label={`Under: when ${job.situation || "(situation)"}`}
          >
            {children.map((c) => renderRow(c, depth + 1, nextSeen))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ToolPageWrapper
      toolId="jtbd-mapper"
      title="Job Story Mapper"
      description='"When ___, I want to ___, so I can ___" job stories: map the jobs, then turn them into backlog stories.'
      category="Sprint Planning & Estimation"
      nextStep={{ preview: hasExampleItems(jobs) }}
    >
      <div ref={exportRef} className="space-y-4">
        {hasExampleItems(jobs) && <ExampleNotice onClear={clearExample} />}

        <SectionCard title="Add a job story" icon={Plus}>
          <div data-focus-key="add">
            <JobAddForm form={form} jobs={jobs} opportunities={groups} />
          </div>
        </SectionCard>

        {jobs.length === 0 ? (
          <EmptyState
            picture={AMR_JOB_STORIES}
            icon={User}
            action={<LoadExampleButton onLoad={loadExample} />}
          >
            No job stories yet. Write the first one above: when it happens, what they want to do,
            and what that lets them do. Or load an example to see a job map.
          </EmptyState>
        ) : (
          <SectionCard
            title={`Job stories (${jobs.length})`}
            icon={User}
            actions={
              <>
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="jtbd-mapper"
                  csvData={csvData}
                  jsonData={jobs}
                  markdown={toMarkdown(jobs, stories, new Date(), nodes)}
                  targetRef={exportRef}
                />
              </>
            }
          >
            <p className="mb-3 text-sm font-medium text-text">{summary}</p>
            {hasExampleItems(jobs) && (
              <p id={EXAMPLE_NOTE_ID} className="mb-3 text-xs text-sub">
                Example jobs can’t become backlog stories or link to opportunities. Clear the
                example to do that with your own jobs.
              </p>
            )}
            <ul className="space-y-2 @container" aria-label="Job stories">
              {tree.roots.map((j) => renderRow(j, 0, new Set()))}
            </ul>
          </SectionCard>
        )}
      </div>

      <RemoveJobDialog
        job={pendingJob}
        nested={pendingNested}
        onClose={() => setPendingRemoveId(null)}
        onRemove={(nested) => {
          if (pendingRemoveId) removeJob(pendingRemoveId, nested);
          setPendingRemoveId(null);
        }}
      />
    </ToolPageWrapper>
  );
}

/**
 * One job: the sentence, its notes and opportunity, its backlog story, and
 * the actions. A job with a blank clause (the old form saved those) offers
 * to be completed instead of making a story titled "…I want to (motivation)…".
 */
function JobRow({
  job,
  story,
  opportunity,
  trunk,
  groups,
  onLinkOpportunity,
  onUnlinkOpportunity,
  onCreateStory,
  onAddUnder,
  onEdit,
  onRemove,
}: {
  job: JobStory;
  story: Story | undefined;
  opportunity: OpportunityLink;
  /** Jobs hang under it: where their list's trunk stands, which starts at its strip and runs past the rest of the row. */
  trunk?: string;
  groups: readonly OpportunityGroup[];
  onLinkOpportunity: (opportunityId: string) => void;
  onUnlinkOpportunity: () => void;
  onCreateStory: () => void;
  onAddUnder: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const when = `when ${job.situation || "(situation)"}`;
  const example = isExampleId(job.id);
  const complete = isCompleteJob(job);
  const route = getHandoffRoute("backlog-story");
  return (
    <div>
      <JobStrip job={job} />
      <div
        className={cn(
          "relative flex flex-wrap items-start justify-end gap-x-2 gap-y-1 pt-1.5",
          trunk && "pl-6 before:absolute before:inset-y-0 before:border-l-2 before:border-sub",
          trunk
        )}
      >
        {(job.description || opportunity.state !== "none") && (
          <div className="min-w-0 flex-1 basis-48 space-y-1">
            {job.description && (
              <p className="whitespace-pre-wrap break-words text-xs text-sub">{job.description}</p>
            )}
            {opportunity.state !== "none" && (
              <OpportunityChip
                link={opportunity}
                when={when}
                focusKey={`opportunity:${job.id}`}
                onUnlink={onUnlinkOpportunity}
              />
            )}
          </div>
        )}
        {/* Free to shrink, so on a phone a nested row's actions wrap instead of
          pushing the page sideways. */}
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {story ? (
            <Link
              href={route.targetHref(story.id)}
              data-focus-key={`story:${job.id}`}
              className="min-touch-coarse inline-flex h-7 items-center gap-1 rounded px-2 text-xs text-success underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <InkArt drawing={STORY_CARD} still className="h-6 w-6" />
              Story {STORY_STATE[story.status] ?? story.status}
              <span className="sr-only"> (open in Sprint Planning)</span>
            </Link>
          ) : !complete && !example ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onEdit}
              aria-label={`Complete the job to make a story: ${when}`}
              className="min-touch-coarse h-7 gap-1.5 px-2 text-xs text-warning hover:text-accent"
            >
              <Pencil aria-hidden="true" />
              Complete the job
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCreateStory}
              disabled={example}
              aria-describedby={example ? EXAMPLE_NOTE_ID : undefined}
              aria-label={`Create story: ${when}`}
              className="min-touch-coarse h-7 gap-1.5 px-2 text-xs text-sub hover:text-accent"
            >
              <BookPlus aria-hidden="true" />
              Create story
            </Button>
          )}
          {opportunity.state === "none" && (
            <LinkOpportunityMenu
              groups={groups}
              when={when}
              focusKey={`link-opportunity:${job.id}`}
              disabled={example}
              describedBy={example ? EXAMPLE_NOTE_ID : undefined}
              onLink={onLinkOpportunity}
            />
          )}
          {/* The three stay together, at the right also where they go under the words. */}
          <div className="ml-auto flex items-center gap-1">
            <IconButton
              label={`Add a job under: ${when}`}
              icon={<CornerDownRight className="h-4 w-4" />}
              className="text-sub hover:text-accent"
              onClick={onAddUnder}
            />
            <IconButton
              label={`Edit job story: ${when}`}
              data-focus-key={`edit:${job.id}`}
              icon={<Pencil className="h-4 w-4" />}
              className="text-sub hover:text-text"
              onClick={onEdit}
            />
            <IconButton
              label={`Remove job story: ${when}`}
              icon={<Trash2 className="h-4 w-4" />}
              className="text-sub hover:text-danger"
              onClick={onRemove}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Removing a job that has sub-jobs: take them with it, or keep them and
 * move them up a level. Cancel has focus, so Enter never removes anything.
 */
function RemoveJobDialog({
  job,
  nested,
  onClose,
  onRemove,
}: {
  job: JobStory | undefined;
  nested: number;
  onClose: () => void;
  onRemove: (nested: "all" | "keep") => void;
}) {
  const stories = nested === 1 ? "story" : "stories";
  return (
    <Dialog open={Boolean(job)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Remove a job with {nested} nested job {stories}?
          </DialogTitle>
          <DialogDescription>
            {job ? `“${jobSentence(job)}” ` : ""}has {nested} job {stories} under it. Remove{" "}
            {nested === 1 ? "it" : "them"} too, or keep {nested === 1 ? "it" : "them"} and move up a
            level.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onClose} autoFocus>
            Cancel
          </Button>
          <Button type="button" variant="outline" onClick={() => onRemove("keep")}>
            Keep nested, remove this one
          </Button>
          <Button type="button" variant="destructive" onClick={() => onRemove("all")}>
            Remove {nested + 1} job stories
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
