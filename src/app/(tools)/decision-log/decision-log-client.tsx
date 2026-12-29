"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { FileText, Plus, Timer } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { AmrBeside } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { ResortChip } from "@/components/shared/resort-chip";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { StatCard } from "@/components/shared/stat-card";
import { useAnnounce } from "@/components/a11y/live-announcer";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { useStableOrder } from "@/hooks/use-stable-order";
import { useToday } from "@/hooks/use-today";
import { generateDaciPrompts } from "@/lib/ai-prompts/daci";
import { generateDecisionLogPrompts } from "@/lib/ai-prompts/decision-log";
import { generateRapidPrompts } from "@/lib/ai-prompts/rapid-decision";
import {
  decisionLabel,
  decisionVerdict,
  isDecided,
  templateOf,
  timeToDecide,
  withChangeUndone,
} from "@/lib/decisions/model";
import {
  createDecision,
  newDecisionId,
  removeDecisionRecord,
  restoreDecisionRecord,
  saveDecision,
  saveDecisions,
  type DecisionRecordSnapshot,
} from "@/lib/decisions/store";
import { DECISION_STATUS_LABEL, TEMPLATES } from "@/lib/decisions/templates";
import type { DecisionLogConflict } from "@/lib/decisions/legacy-log";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_GAVEL } from "@/lib/mascot/pictures/gavel";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Decision, DecisionStatus, DecisionTemplate } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { focusSoon } from "@/lib/utils/focus-soon";
import { keptNote, undoNote } from "@/lib/utils/undo-note";
import { undoable } from "@/lib/utils/undoable";
import { ConflictNotice, withOldText } from "./conflict-notice";
import { DecisionCard, type ChangeHow } from "./decision-card";
import { readExercise, type Exercise } from "@/lib/decisions/exercises";
import { ExerciseDraft } from "./exercise-draft";
import { DecisionForm, type NewDecision } from "./decision-form";
import { buildExample } from "./example";
import { decisionsToMarkdown } from "./markdown";
import { DaysToDecide, statusArt } from "./record-art";
import { TemplateSwitch } from "./template-switch";
import { useLegacyDecisions } from "./use-legacy-decisions";
import {
  HISTORY,
  PAGE,
  byNumberDesc,
  countByTemplate,
  daysToDecide,
  decisionsCsv,
  matchesTemplate,
  type TemplateFilter,
} from "./view";

/** `?id=<record>` opens one record (the hand-offs' and next steps' "Open"). */
export const RECORD_PARAM = "id";

/** `?id=` from a query string, or null. */
export function readRecordParam(search: string): string | null {
  const v = new URLSearchParams(search).get(RECORD_PARAM);
  return v && v.length <= 128 ? v : null;
}

const STATUSES: DecisionStatus[] = ["proposed", "accepted", "rejected", "deprecated", "superseded"];
const FILTERS: readonly TemplateFilter[] = ["all", "adr", "daci", "rapid"];
const NOTHING_OPEN: ReadonlySet<string> = new Set();

/**
 * The decision log: one list of records for the Decision Log (ADR), DACI
 * and RAPID, each route opening with its own form as the default for New.
 * Records are numbered in one sequence (ADR-0003, DACI-0004), edited in
 * place, decided with the outcome and the decider, superseded both ways,
 * and deleted with Undo. The old DACI and RAPID rows and the old Decision
 * Log's own storage move in once (useLegacyDecisions).
 */
export function DecisionLogClient({ template = "adr" }: { template?: DecisionTemplate }) {
  const page = PAGE[template];
  const spec = TEMPLATES[template];
  const hydrated = useWorkspaceHydrated();
  const { records, pending, conflicts, settleConflict } = useLegacyDecisions();
  const roster = useTeamRoster();
  const { log } = useHistoryLogger(page.toolId);
  const history = HISTORY[template];
  const announce = useAnnounce();
  const today = useToday();
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const [open, setOpen] = useState<ReadonlySet<string>>(NOTHING_OPEN);
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  // The record to scroll to once it is on screen (from ?id= or a "Supersedes" link).
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  const filterId = useId();
  // The New button at the top, where focus goes back when the form is cancelled.
  const newRef = useRef<HTMLButtonElement>(null);

  // ?id= on load, and again when a link on this page (a next step) sets it.
  // It's dropped once the record is open, so the same link works again.
  // Every form is shown, as a "Supersedes" jump to another form does: a chip
  // pressed before the link would hide a record of another form, and the jump would wait.
  const openFromUrl = useCallback((search: URLSearchParams) => {
    const id = readRecordParam(`?${search}`);
    setExercise(id ? null : readExercise(search));
    if (!id) return;
    setFilter("all");
    setOpen((s) => new Set(s).add(id));
    setJumpTo(id);
    dropSearchParam(RECORD_PARAM);
  }, []);

  const shown = useMemo(() => records.filter((d) => matchesTemplate(d, filter)), [records, filter]);
  const { ordered, isStale, resort } = useStableOrder(shown, (d) => d.id, byNumberDesc);

  useEffect(() => {
    if (!jumpTo) return;
    const el = document.getElementById(`decision-${jumpTo}`);
    if (!el) return;
    el.scrollIntoView?.({ block: "start", behavior: "smooth" });
    el.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
    setJumpTo(null);
  }, [jumpTo, ordered]);

  const counts = useMemo(() => countByTemplate(records), [records]);
  const byStatus = useMemo(() => {
    const c: Record<DecisionStatus, number> = {
      proposed: 0,
      accepted: 0,
      rejected: 0,
      deprecated: 0,
      superseded: 0,
    };
    // A status outside the lifecycle (a hand-edited row) isn't counted, never NaN.
    for (const d of records) if (d.status in c) c[d.status] += 1;
    return c;
  }, [records]);
  const verdict = decisionVerdict(records, today);
  const real = useMemo(() => records.filter((d) => !isExampleId(d.id)), [records]);
  const speed = timeToDecide(real);
  const days = useMemo(() => daysToDecide(real), [real]);
  const decidedWithDays = real.filter((d) => isDecided(d.status) && d.decidedAt && d.date).length;

  const markdown = decisionsToMarkdown(ordered, {
    all: records,
    verdict,
    title: filter === "all" ? "Decision Log" : `Decision Log: ${TEMPLATES[filter].label} records`,
  });

  const promptConfig = useMemo(() => {
    // The records themselves (numbers, lifecycle, the template's roles), as the cards show them:
    // DACI and RAPID list their own records with their roles, the log lists every record, and
    // all three state the verdict and time to decide over the whole log, as the page does.
    const own = records.filter((d) => templateOf(d) === template);
    return {
      toolName: page.title,
      prompts:
        template === "daci"
          ? generateDaciPrompts({ decisions: own, all: records, today })
          : template === "rapid"
            ? generateRapidPrompts({ decisions: own, all: records, today })
            : generateDecisionLogPrompts({ decisions: records, today }),
    };
  }, [records, template, page.title, today]);

  /* ── Changes ──────────────────────────────────────────────────────── */

  // Example records aren't the team's history.
  const record = (d: { id: string }, action: string, payload: Record<string, unknown>) => {
    if (!isExampleId(d.id)) log(action, payload);
  };

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const jump = (id: string) => {
    // A filter that shows the record stays: a "Supersedes" link between ADRs keeps ADRs on.
    const target = records.find((d) => d.id === id);
    if (!target || !matchesTemplate(target, filter)) setFilter("all");
    setOpen((s) => new Set(s).add(id));
    setJumpTo(id);
  };

  const create = (id: string, values: NewDecision) => {
    let created: Decision | null = null;
    undoable({
      label: `Added “${values.title}”`,
      apply: () => {
        created = createDecision({ ...values, id });
        record(created, history.added, {
          decisionId: id,
          title: values.title,
          template: values.template,
        });
      },
      revert: () => {
        removeDecisionRecord(id);
      },
    });
    setFormOpen(false);
    setFilter("all");
    setOpen((s) => new Set(s).add(id));
    setJumpTo(id);
    const saved = created as Decision | null;
    if (saved && values.template === "adr") {
      document.dispatchEvent(
        new CustomEvent("ae:outcome", { detail: { action: "completed", content: "decision-log" } })
      );
    }
    announce(`Added ${saved ? decisionLabel(saved) : "the record"}: ${values.title}`);
  };

  /** Undo for one change to a record: what was done to it since stays. */
  const takeBack = (prev: Decision, next: Decision) => {
    const now = useWorkspaceStore.getState().decisions.find((d) => d.id === prev.id);
    const back = now && withChangeUndone(now, prev, next, keptNote(decisionLabel(now)));
    if (back) saveDecision(back);
    else undoNote(`${decisionLabel(now ?? prev)} has moved on since, so it stays as it is`);
  };

  const change = (prev: Decision, next: Decision, how: ChangeHow) => {
    if (how.undo) {
      undoable({
        label: how.label,
        apply: () => saveDecision(next),
        revert: () => takeBack(prev, next),
      });
    } else {
      saveDecision(next);
    }
    record(prev, how.decided ? history.decided : history.updated, {
      decisionId: prev.id,
      title: next.title,
      ...(prev.status !== next.status ? { from: prev.status, to: next.status } : {}),
    });
    announce(how.label);
  };

  const remove = (d: Decision) => {
    const label = decisionLabel(d);
    let snapshot: DecisionRecordSnapshot | null = null;
    // Focus moves to the next record on screen (or the one before) as this one goes.
    const at = ordered.findIndex((x) => x.id === d.id);
    const neighbour = ordered[at + 1] ?? ordered[at - 1];
    undoable({
      label: `Deleted ${label}`,
      description: `“${d.title || "Untitled"}”`,
      apply: () => {
        snapshot = removeDecisionRecord(d.id);
        record(d, history.removed, { decisionId: d.id, title: d.title });
      },
      revert: () => {
        if (snapshot) restoreDecisionRecord(snapshot);
        setJumpTo(d.id);
      },
    });
    if (neighbour) setJumpTo(neighbour.id);
    else focusSoon(() => newRef.current);
    announce(`Deleted ${label}`);
  };

  const takeOldText = (c: DecisionLogConflict) => {
    const d = records.find((x) => x.id === c.id);
    settleConflict(c);
    if (!d) return;
    const next = withOldText(d, c);
    undoable({
      label: `Used the old page's text on ${decisionLabel(d)}`,
      apply: () => saveDecision(next),
      revert: () => takeBack(d, next),
    });
    announce(`Used the old page's text on ${decisionLabel(d)}`);
  };

  const loadExample = () => {
    saveDecisions(buildExample(today));
    setFilter("all");
  };
  const clearExample = () => {
    useWorkspaceStore.setState((s) => ({
      decisions: (s.decisions ?? []).filter((d) => !isExampleId(d.id)),
    }));
    setOpen(NOTHING_OPEN);
  };

  const newButton = (ref?: Ref<HTMLButtonElement>) => (
    <Button
      ref={ref}
      type="button"
      size="sm"
      className="gap-1"
      aria-expanded={formOpen}
      onClick={() => {
        setFormOpen((o) => !o);
        // The empty log's own New button goes as the form opens: the one at the top stays.
        if (!ref) focusSoon(() => newRef.current);
      }}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      New {spec.label}
    </Button>
  );

  return (
    <ToolPageWrapper
      toolId={page.toolId}
      title={page.title}
      description={page.description}
      nextStep={{ preview: hasExampleItems(records) }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading decisions…</WorkspaceLoading>
      ) : (
        <div className="space-y-4">
          {template === "adr" && exercise && (
            <ExerciseDraft
              key={exercise.href + exercise.example}
              exercise={exercise}
              today={today}
              disabled={formOpen}
              onSave={(values) => create(newDecisionId(), values)}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TemplateSwitch template={template} />
            <div className="flex flex-wrap items-center gap-2">
              {records.length > 0 && (
                <>
                  <AiPromptGenerator config={promptConfig} />
                  <ExportButton
                    filename="decision-log"
                    markdown={markdown}
                    clipboardText={markdown}
                    csvData={decisionsCsv(ordered, records)}
                    jsonData={ordered}
                  />
                </>
              )}
              {newButton(newRef)}
            </div>
          </div>

          {hasExampleItems(records) && (
            <div>
              <ExampleNotice onClear={clearExample} />
              <p className="-mt-2 text-xs text-sub">
                Example: a platform team&apos;s log, with a record in each form, and an ADR replaced
                by a later one. Its numbers aren&apos;t part of your log&apos;s sequence.
              </p>
            </div>
          )}

          <ConflictNotice
            conflicts={conflicts}
            records={records}
            onKeep={settleConflict}
            onUseOld={takeOldText}
          />

          {pending && (
            <p role="status" className="text-xs text-sub">
              Some records from the old Decision Log are still moving in; they&apos;re listed as
              they&apos;ll read once moved.
            </p>
          )}

          {formOpen && (
            <SectionCard title={`New ${spec.label} record`} icon={Plus}>
              <DecisionForm
                template={template}
                today={today}
                roster={roster}
                newId={newDecisionId}
                onSave={create}
                onCancel={() => {
                  setFormOpen(false);
                  newRef.current?.focus();
                }}
              />
            </SectionCard>
          )}

          {records.length === 0 ? (
            !formOpen && (
              <EmptyState
                picture={AMR_GAVEL}
                icon={FileText}
                action={
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {newButton()}
                    <LoadExampleButton onLoad={loadExample} />
                  </div>
                }
              >
                No decisions recorded yet. Raise one in the {spec.label} form, or load an example to
                see a log with all three forms. Decisions sent from Six Hats, RFC Tracker, the
                Weighted Decision Matrix, Notes to Actions, Kickoff, Product Canvas, a Canvas board,
                Quick Vote, the Community of Practice Kit and Reteaming land here too.
              </EmptyState>
            )
          ) : (
            <>
              <p className="text-sm font-medium text-text">{verdict}</p>
              <KpiGrid
                cols={[2, 2, 3, 5]}
                className="[&>:last-child]:col-span-2 @xl:[&>:last-child]:col-span-1"
              >
                {STATUSES.map((s) => (
                  <StatCard
                    key={s}
                    variant="compact"
                    label={DECISION_STATUS_LABEL[s]}
                    value={byStatus[s]}
                    art={statusArt(s, byStatus[s])}
                  />
                ))}
              </KpiGrid>

              <div>
                <p id={filterId} className="mb-1 text-xs font-medium text-sub">
                  Show
                </p>
                <div role="group" aria-labelledby={filterId} className="flex flex-wrap gap-1">
                  {FILTERS.map((f) => (
                    <Button
                      key={f}
                      type="button"
                      size="sm"
                      variant={filter === f ? "default" : "outline"}
                      aria-pressed={filter === f}
                      onClick={() => setFilter(f)}
                    >
                      {f === "all" ? "All" : TEMPLATES[f].label}
                      <span className="ml-1 font-mono text-xs opacity-80">{counts[f]}</span>
                    </Button>
                  ))}
                </div>
              </div>

              <ResortChip isStale={isStale} onResort={resort} what="Numbers" />
              {ordered.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-sm text-sub">
                  <AmrBeside picture={AMR_NO_MATCH_FILTER} className="mx-auto w-fit">
                    <p>No {filter === "all" ? "" : `${TEMPLATES[filter].label} `}records yet.</p>
                  </AmrBeside>
                </div>
              ) : (
                <ul className="space-y-3" aria-label="Decision records">
                  {ordered.map((d) => (
                    <DecisionCard
                      key={d.id}
                      decision={d}
                      all={records}
                      today={today}
                      roster={roster}
                      expanded={open.has(d.id)}
                      onToggle={() => toggle(d.id)}
                      onJump={jump}
                      onChange={change}
                      onDelete={remove}
                    />
                  ))}
                </ul>
              )}

              <AdvancedAnalysis summary="How long decisions take">
                {speed ? (
                  <>
                    <p className="flex items-start gap-2 text-sm text-text">
                      <Timer className="mt-0.5 h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
                      <span>
                        Median time from raised to decided:{" "}
                        <span className="font-mono font-semibold">
                          {speed.medianDays === 1 ? "1 day" : `${speed.medianDays} days`}
                        </span>
                        , over {speed.n} decided records.
                      </span>
                    </p>
                    <DaysToDecide days={days} median={speed.medianDays} />
                  </>
                ) : (
                  <NotEnoughData
                    have={decidedWithDays}
                    need="average"
                    unit={["decided record", "decided records"]}
                    action="Decide"
                    what="how long decisions take"
                  />
                )}
                <p className="text-xs text-sub">
                  Counted from the day a record was raised to the day it was decided.
                </p>
              </AdvancedAnalysis>
            </>
          )}
        </div>
      )}
    </ToolPageWrapper>
  );
}
