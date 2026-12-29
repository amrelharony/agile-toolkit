"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { DRAFT, LATE, PUBLISHED, REVIEW } from "@/lib/ink/drawings/options/post-mortem";
import { unpainted } from "@/lib/ink/unpainted";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRequiredBoxes } from "@/hooks/use-required-boxes";
import { useClientToday } from "@/hooks/use-client-today";
import { useDraftDay, useToday } from "@/hooks/use-today";
import { Plus, ScrollText, AlertTriangle, BookOpenCheck, Activity } from "lucide-react";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { POST_MORTEM_ACTIONS } from "@/lib/history/event-actions";
import { generatePostMortemPrompts } from "@/lib/ai-prompts/post-mortem";
import { durationsFromTimeRanges, kaplanMeier, medianSurvivalTime } from "@/lib/analytics/survival";
import type { ActionItem, PMStatus, PostMortem, TimelineEntry } from "./types";
import {
  incidentDayError,
  insertByEventTime,
  isOverdue,
  isThisQuarter,
  shortText,
  todayIso,
} from "./helpers";
import { usePostMortemLog } from "./use-post-mortem-log";
import { PostMortemEditor, type LinkedAnalysis } from "./components/post-mortem-editor";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RootCauseAnalysis } from "@/lib/stores/workspace-types";
import { analysisFrom, openRootCause, rootCauseHref } from "@/lib/handoffs/targets/root-cause";
import { AMR_POST_MORTEM } from "@/lib/mascot/pictures/post-mortem";
import {
  STAGE_LABEL,
  analysisStage,
  liveOnBoards,
  postMortemFactorRef,
  readAnalyses,
  type LinkIsLive,
} from "@/lib/root-cause/model";
import { unreadableInputs, unreadableMessage } from "@/lib/utils/form";
import { savedDay } from "@/lib/utils/formatters";
import { putBackList } from "@/lib/utils/put-back-list";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { focusAfterRemoval } from "../sprint-goal/focus";

// Recharts loads with the survival chart, not the page.
const TimeToPublishChart = dynamic(
  part(() => import("./charts").then((m) => m.TimeToPublishChart)),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

interface NewPMDraft {
  title: string;
  incidentDate: string;
  description: string;
}

function emptyDraft(): NewPMDraft {
  return { title: "", incidentDate: todayIso(), description: "" };
}

const NO_ANALYSES: RootCauseAnalysis[] = [];

/**
 * An analysis as a post-mortem links to it. `isLive` tells whether its sent
 * countermeasure's action is still in Retro Actions, as Root Cause reads it.
 */
function linkedAnalysis(a: RootCauseAnalysis, isLive: LinkIsLive): LinkedAnalysis {
  return {
    id: a.id,
    title: a.title,
    stage: STAGE_LABEL[analysisStage(a, isLive)],
    href: rootCauseHref(a.id),
  };
}

/**
 * Open a contributing factor in Root Cause: the analysis made from it before,
 * or a new one (with Undo) whose problem quotes the factor and names the
 * post-mortem, which it links back to.
 */
function analyzeFactor(pm: PostMortem, factor: string) {
  openRootCause({
    title: factor.replace(/\s+/g, " ").trim().slice(0, 200),
    description: `${factor.trim()}\n\nA contributing factor in the post-mortem “${pm.title}” (${pm.incidentDate}).`,
    sourceRef: postMortemFactorRef(pm.id, factor),
  });
}

/** What the tiles count, without its paint: there is none of it. */
const NONE = {
  drafts: unpainted(DRAFT),
  inReview: unpainted(REVIEW),
  published: unpainted(PUBLISHED),
  overdue: unpainted(LATE),
};

export function PostMortemClient() {
  const [state, setState] = usePostMortemLog();
  // Root Cause's analyses: a factor links to the one made from it, a
  // post-mortem lists the ones linked to it.
  // A synced row can hold anything: read each one as Root Cause does.
  const storedAnalyses = useWorkspaceStore((s) => s.rootCauseAnalyses) ?? NO_ANALYSES;
  const analyses = useMemo(() => readAnalyses(storedAnalyses), [storedAnalyses]);
  const retroBoards = useWorkspaceStore((s) => s.retroBoards);
  const isLive = useMemo(() => liveOnBoards(retroBoards), [retroBoards]);
  const { log } = useHistoryLogger("post-mortem");
  const [draft, setDraft] = useState<NewPMDraft>(emptyDraft);
  const today = useToday();
  // "" in the first HTML, built on another day: see useClientToday.
  const latestDay = useClientToday();
  useDraftDay(
    { draft, update: (patch) => setDraft((d) => ({ ...d, ...patch })) },
    "incidentDate",
    today
  );

  const formRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const needs = useRequiredBoxes(
    formRef,
    { title: draft.title },
    { title: "Name the incident first." }
  );
  const [dateError, setDateError] = useState<string | null>(null);

  const addPostMortem = () => {
    if (!needs.filled()) return;
    // A half-typed day reads as blank, and the incident would be saved on today.
    const [unread] = unreadableInputs(formRef.current);
    setDateError(unread ? unreadableMessage(unread) : null);
    if (unread) {
      unread.focus();
      return;
    }
    const badDay = draft.incidentDate ? incidentDayError(draft.incidentDate, today) : null;
    if (badDay) {
      setDateError(badDay);
      dateRef.current?.focus();
      return;
    }
    const title = draft.title.trim();
    const pm: PostMortem = {
      id: crypto.randomUUID(),
      title,
      incidentDate: draft.incidentDate || todayIso(),
      status: "draft",
      contributingFactors: [],
      timeline: [],
      actions: [],
      description: draft.description.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({ postmortems: [pm, ...s.postmortems] }));
    log(POST_MORTEM_ACTIONS.POSTMORTEM_ADDED, {
      postmortemId: pm.id,
      title: pm.title,
      incidentDate: pm.incidentDate,
      description: pm.description,
    });
    setDraft(emptyDraft());
  };

  const removePostMortem = (id: string) => {
    const at = state.postmortems.findIndex((p) => p.id === id);
    const pm = state.postmortems[at];
    removeWithUndo<PostMortem>({
      label: `Deleted “${pm?.title ?? "the post-mortem"}”`,
      update: (fn) => setState((s) => ({ postmortems: fn(s.postmortems) })),
      match: (p) => p.id === id,
    });
    focusAfterRemoval(listRef, "[data-remove-pm]", at, () => titleRef.current);
    log(POST_MORTEM_ACTIONS.POSTMORTEM_REMOVED, {
      postmortemId: id,
      title: pm?.title,
    });
  };

  const updatePostMortem = (id: string, patch: Partial<PostMortem>) => {
    setState((s) => ({
      postmortems: s.postmortems.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
      postmortemId: id,
      fields: Object.keys(patch),
    });
  };

  const setStatus = (id: string, status: PMStatus) => {
    setState((s) => ({
      postmortems: s.postmortems.map((p) => {
        if (p.id !== id) return p;
        const patch: Partial<PostMortem> = { status };
        // Stamp `publishedAt` only on the first transition into published —
        // re-entering published from review→published→review→published would
        // otherwise reset the time-to-publish duration.
        if (status === "published" && !p.publishedAt) {
          patch.publishedAt = new Date().toISOString();
        }
        return { ...p, ...patch };
      }),
    }));
    if (status === "published") {
      log(POST_MORTEM_ACTIONS.POSTMORTEM_PUBLISHED, { postmortemId: id });
    } else {
      log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
        postmortemId: id,
        fields: ["status"],
        status,
      });
    }
  };

  const addContributingFactor = (id: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setState((s) => ({
      postmortems: s.postmortems.map((p) =>
        p.id === id ? { ...p, contributingFactors: [...p.contributingFactors, trimmed] } : p
      ),
    }));
    log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
      postmortemId: id,
      fields: ["contributingFactors"],
    });
  };

  /** Change one list of a post-mortem, as it is at that moment. */
  const changeList = <K extends "contributingFactors" | "timeline" | "actions">(
    id: string,
    key: K,
    fn: (list: PostMortem[K]) => PostMortem[K]
  ) =>
    setState((s) => ({
      postmortems: s.postmortems.map((p) => (p.id === id ? { ...p, [key]: fn(p[key]) } : p)),
    }));

  const removeContributingFactor = (id: string, idx: number) => {
    // A factor is only its text, and two can read the same: this one goes by its place.
    const was = state.postmortems.find((p) => p.id === id)?.contributingFactors ?? [];
    const left = was.filter((_, i) => i !== idx);
    undoable({
      label: `Removed “${shortText(was[idx] ?? "the factor")}”`,
      apply: () => changeList(id, "contributingFactors", () => left),
      revert: () =>
        changeList(id, "contributingFactors", (now) => putBackList(now, was, left, (f) => f)),
    });
    log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
      postmortemId: id,
      fields: ["contributingFactors"],
    });
  };

  /**
   * `eventTime` is a `datetime-local` value (local time) for when the event
   * happened; blank means now. Entries used to be stamped with the time they
   * were typed in, so a timeline rebuilt after the incident had every event
   * at "now".
   */
  const addTimelineEntry = (id: string, author: string, text: string, eventTime?: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const at = eventTime ? new Date(eventTime) : new Date();
    const entry: TimelineEntry = {
      id: crypto.randomUUID(),
      ts: (Number.isFinite(at.getTime()) ? at : new Date()).toISOString(),
      author: author.trim() || "anonymous",
      text: trimmed,
    };
    setState((s) => ({
      postmortems: s.postmortems.map((p) =>
        p.id === id ? { ...p, timeline: insertByEventTime(p.timeline, entry) } : p
      ),
    }));
    log(POST_MORTEM_ACTIONS.TIMELINE_ADDED, {
      postmortemId: id,
      entryId: entry.id,
      author: entry.author,
    });
  };

  const removeTimelineEntry = (id: string, entryId: string) => {
    const entry = state.postmortems
      .find((p) => p.id === id)
      ?.timeline.find((e) => e.id === entryId);
    removeWithUndo<TimelineEntry>({
      label: `Removed “${shortText(entry?.text ?? "the entry")}”`,
      update: (fn) => changeList(id, "timeline", fn),
      match: (e) => e.id === entryId,
    });
    log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
      postmortemId: id,
      fields: ["timeline"],
    });
  };

  const addAction = (id: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const action: ActionItem = {
      id: crypto.randomUUID(),
      text: trimmed,
      status: "open",
    };
    setState((s) => ({
      postmortems: s.postmortems.map((p) =>
        p.id === id ? { ...p, actions: [...p.actions, action] } : p
      ),
    }));
    log(POST_MORTEM_ACTIONS.ACTION_ADDED, {
      postmortemId: id,
      actionId: action.id,
      text: action.text,
    });
  };

  const updateAction = (id: string, actionId: string, patch: Partial<ActionItem>) => {
    setState((s) => ({
      postmortems: s.postmortems.map((p) =>
        p.id === id
          ? {
              ...p,
              actions: p.actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a)),
            }
          : p
      ),
    }));
    log(POST_MORTEM_ACTIONS.POSTMORTEM_UPDATED, {
      postmortemId: id,
      actionId,
      fields: Object.keys(patch),
    });
  };

  const removeAction = (id: string, actionId: string) => {
    const action = state.postmortems
      .find((p) => p.id === id)
      ?.actions.find((a) => a.id === actionId);
    removeWithUndo<ActionItem>({
      label: `Removed “${shortText(action?.text ?? "the action")}”`,
      update: (fn) => changeList(id, "actions", fn),
      match: (a) => a.id === actionId,
    });
    log(POST_MORTEM_ACTIONS.ACTION_REMOVED, {
      postmortemId: id,
      actionId,
    });
  };

  const drafts = useMemo(
    () => state.postmortems.filter((p) => p.status === "draft").length,
    [state.postmortems]
  );
  const inReview = useMemo(
    () => state.postmortems.filter((p) => p.status === "review").length,
    [state.postmortems]
  );
  const publishedThisQuarter = useMemo(
    () =>
      // By the day it was published; an old one without that day, by its incident's.
      state.postmortems.filter(
        (p) =>
          p.status === "published" &&
          isThisQuarter(p.publishedAt ? savedDay(p.publishedAt) : p.incidentDate)
      ).length,
    [state.postmortems]
  );
  const overdueActions = useMemo(
    () => state.postmortems.reduce((sum, p) => sum + p.actions.filter(isOverdue).length, 0),
    [state.postmortems]
  );

  // ── Tier-2: KM survival on time-to-publish (raised → published) ──
  // Pre-existing post-mortems lack `createdAt`; we fall back to
  // `incidentDate` so they still contribute to the curve. Pre-existing
  // published post-mortems also lack `publishedAt`; we drop those from the
  // event set rather than guess (would bias the median downward).
  const publishedDurations = useMemo(() => {
    return state.postmortems
      .filter((p) => p.status === "published" && p.publishedAt)
      .map((p) => {
        const startStr = p.createdAt ?? p.incidentDate;
        const start = new Date(startStr).getTime();
        const end = new Date(p.publishedAt!).getTime();
        return Math.max(0, Math.round((end - start) / 86_400_000));
      })
      .filter((d) => Number.isFinite(d));
  }, [state.postmortems]);

  const survivalCurve = useMemo(() => {
    if (publishedDurations.length < 4) return [];
    const obs = durationsFromTimeRanges(
      state.postmortems
        // Drop published items missing `publishedAt` entirely — including them
        // would have `durationsFromTimeRanges` censor them as "still alive
        // through today", biasing the curve toward longer survival.
        .filter(
          (p) => (p.createdAt || p.incidentDate) && (p.status !== "published" || p.publishedAt)
        )
        .map((p) => ({
          raisedAt: p.createdAt ?? p.incidentDate,
          resolvedAt: p.status === "published" ? p.publishedAt : undefined,
        }))
    );
    return kaplanMeier(obs);
  }, [state.postmortems, publishedDurations.length]);

  const medianTimeToPublish = useMemo(() => medianSurvivalTime(survivalCurve), [survivalCurve]);

  const survivalChartData = useMemo(
    () => survivalCurve.map((p) => ({ t: p.t, survival: Math.round(p.survival * 1000) / 1000 })),
    [survivalCurve]
  );

  // CSV — flatten all action items across post-mortems.
  const csvRows: (string | number)[][] = useMemo(() => {
    const rows: (string | number)[][] = [];
    for (const p of state.postmortems) {
      if (p.actions.length === 0) {
        rows.push([
          p.title,
          p.status,
          p.incidentDate,
          p.summary ?? "",
          "",
          "",
          "",
          "",
          p.description ?? "",
        ]);
        continue;
      }
      for (const a of p.actions) {
        rows.push([
          p.title,
          p.status,
          p.incidentDate,
          p.summary ?? "",
          a.text,
          a.owner ?? "",
          a.dueDate ?? "",
          a.status,
          p.description ?? "",
        ]);
      }
    }
    return rows;
  }, [state.postmortems]);

  const promptConfig = useMemo(
    () => ({
      toolName: "Blameless Post-Mortem",
      prompts: generatePostMortemPrompts({
        postmortems: state.postmortems.map((p) => ({
          title: p.title,
          status: p.status,
          incidentDate: p.incidentDate,
          summary: p.summary,
          contributingFactors: p.contributingFactors,
          actionCount: p.actions.length,
          openActionCount: p.actions.filter((a) => a.status !== "done").length,
          description: p.description,
        })),
        drafts,
        inReview,
        publishedThisQuarter,
        overdueActions,
      }),
    }),
    [state.postmortems, drafts, inReview, publishedThisQuarter, overdueActions]
  );

  return (
    <ToolPageWrapper
      toolId="post-mortem"
      title="Blameless Post-Mortem"
      description="Author structured post-mortems with contributing factors, timeline, and tracked action items."
      category="Incidents & Reliability"
    >
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="post-mortem"
          csvData={{
            headers: [
              "Post-mortem",
              "Status",
              "Incident date",
              "Summary",
              "Action",
              "Owner",
              "Due",
              "Action status",
              "Description",
            ],
            rows: csvRows,
          }}
          jsonData={state}
        />
      </ActionRow>

      <KpiGrid cols={4} gap="lg">
        <StatCard
          variant="compact"
          icon={ScrollText}
          label="Drafts"
          value={drafts}
          art={drafts > 0 ? DRAFT : NONE.drafts}
          hint="not yet in review"
        />
        <StatCard
          variant="compact"
          icon={BookOpenCheck}
          label="In review"
          value={inReview}
          art={inReview > 0 ? REVIEW : NONE.inReview}
          tone={inReview > 0 ? "warning" : "default"}
        />
        <StatCard
          variant="compact"
          icon={BookOpenCheck}
          label="Published (qtr)"
          value={publishedThisQuarter}
          art={publishedThisQuarter > 0 ? PUBLISHED : NONE.published}
          hint="this quarter"
          tone={publishedThisQuarter > 0 ? "success" : "default"}
        />
        <StatCard
          variant="compact"
          icon={AlertTriangle}
          label="Overdue actions"
          value={overdueActions}
          art={overdueActions > 0 ? LATE : NONE.overdue}
          tone={overdueActions > 0 ? "danger" : "default"}
        />
      </KpiGrid>

      {survivalChartData.length > 1 && (
        <SectionCard
          title="Time-to-publish survival curve"
          icon={Activity}
          titleSuffix={medianTimeToPublish !== null ? `Median ${medianTimeToPublish}d` : undefined}
          className="mb-6"
        >
          <div className="h-40 -mx-2">
            <TimeToPublishChart data={survivalChartData} />
          </div>
          <p className="text-xs text-sub mt-2">
            Kaplan-Meier estimate over {publishedDurations.length} published post-mortem
            {publishedDurations.length === 1 ? "" : "s"} (drafts and in-review are right-censored).
            Y-axis: probability the post-mortem is still unpublished after N days.
          </p>
        </SectionCard>
      )}

      <SectionCard title="Create a post-mortem" icon={Plus} titleSize="lg" className="mb-6">
        {/* Disabled until hydration: text typed earlier would be lost. */}
        <ReadyFieldset>
          <div ref={formRef} className="space-y-3">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3">
              <div className="min-w-0">
                <Label htmlFor="pm-title" className="text-xs text-sub">
                  Title
                </Label>
                <Input
                  id="pm-title"
                  ref={titleRef}
                  value={draft.title}
                  aria-invalid={needs.missing.title ? true : undefined}
                  aria-describedby={needs.missing.title ? "pm-title-error" : undefined}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addPostMortem();
                  }}
                  placeholder="e.g. Checkout 500 spike"
                  className="bg-surface border-border"
                />
                {needs.missing.title && (
                  <p id="pm-title-error" className="mt-1 text-xs text-danger">
                    {needs.missing.title}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="pm-date" className="text-xs text-sub">
                  Incident date
                </Label>
                <Input
                  id="pm-date"
                  ref={dateRef}
                  type="date"
                  max={latestDay || undefined}
                  value={draft.incidentDate}
                  aria-invalid={dateError ? true : undefined}
                  aria-describedby={dateError ? "pm-date-error" : undefined}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, incidentDate: e.target.value }));
                    setDateError(null);
                  }}
                  // Emptying a half-typed day changes nothing the page can read, so it's checked on leaving.
                  onBlur={(e) => {
                    const { validity, value } = e.currentTarget;
                    if (!validity?.badInput && !value) setDateError(null);
                  }}
                  className="bg-surface border-border font-data"
                />
                {dateError && (
                  <p id="pm-date-error" role="alert" className="mt-1 text-xs text-danger">
                    {dateError}
                  </p>
                )}
              </div>
            </div>
            <div>
              <Label htmlFor="pm-desc" className="text-xs text-sub">
                Description (optional)
              </Label>
              <Textarea
                id="pm-desc"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="One-line context: severity, blast radius, customer impact"
                rows={2}
                className="bg-surface border-border resize-none text-xs"
              />
            </div>
            <Button
              onClick={addPostMortem}
              className="gap-2 bg-accent text-bg hover:bg-accent/90 w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Create post-mortem
            </Button>
          </div>
        </ReadyFieldset>
      </SectionCard>

      {state.postmortems.length === 0 ? (
        <EmptyState picture={AMR_POST_MORTEM} icon={ScrollText}>
          No post-mortems yet. Create one above to capture the incident summary, contributing
          factors, and follow-up actions.
        </EmptyState>
      ) : (
        <div ref={listRef} className="space-y-4">
          {state.postmortems.map((pm) => (
            <PostMortemEditor
              key={pm.id}
              pm={pm}
              today={today}
              onUpdate={(patch) => updatePostMortem(pm.id, patch)}
              onSetStatus={(status) => setStatus(pm.id, status)}
              onRemove={() => removePostMortem(pm.id)}
              onAddFactor={(t) => addContributingFactor(pm.id, t)}
              onRemoveFactor={(i) => removeContributingFactor(pm.id, i)}
              onAddTimelineEntry={(author, text, eventTime) =>
                addTimelineEntry(pm.id, author, text, eventTime)
              }
              onRemoveTimelineEntry={(eId) => removeTimelineEntry(pm.id, eId)}
              onAddAction={(t) => addAction(pm.id, t)}
              onUpdateAction={(aId, patch) => updateAction(pm.id, aId, patch)}
              onRemoveAction={(aId) => removeAction(pm.id, aId)}
              analysisOf={(factor) => {
                const a = analysisFrom(postMortemFactorRef(pm.id, factor), analyses);
                return a ? linkedAnalysis(a, isLive) : undefined;
              }}
              onAnalyze={(factor) => analyzeFactor(pm, factor)}
              analyses={analyses
                .filter((a) => a.postMortemId === pm.id)
                .map((a) => linkedAnalysis(a, isLive))}
            />
          ))}
        </div>
      )}
    </ToolPageWrapper>
  );
}
