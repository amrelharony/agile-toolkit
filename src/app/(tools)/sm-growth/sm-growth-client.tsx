"use client";

/**
 * Scrum Master Growth: the Scrum Master's own growth, in three tabs.
 *   - My check: rate yourself on 32 statements in eight areas (the
 *     assessment engine's sm-competency check, answered alone), read the
 *     radar against the check before, keep a summary (Ask Amr for a
 *     summary, or Suggest without AI) whose focus lines join the plan.
 *   - Scrum audit: a checklist of how the team's Scrum runs, Yes, Partly,
 *     No or Not sure, with the lines that need work sent on to the retro.
 *   - Growth plan: steps by status, ideas by area, evidence of what you
 *     tried.
 *
 * Links: `?tab=check|audit|plan`, `?round=<id>` (a check, else an audit,
 * example ids included) and `?step=<id>`, each dropped once read. It has
 * no room of any kind: nothing here reaches other people.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCheck, ListTodo, Radar } from "lucide-react";
import { useLoadedInstruments } from "@/components/assessments/use-loaded-instruments";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { ExampleNotice } from "@/components/tool-frame/example-data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClientToday } from "@/hooks/use-client-today";
import { useKeptTabs } from "@/hooks/use-kept-tabs";
import { generateSmGrowthPrompts } from "@/lib/ai-prompts/sm-growth";
import { roundsFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  SM_COMPETENCY_ID,
  SM_GROWTH_TOOL,
  auditContentOf,
  readAudits,
  readSteps,
  type SmAuditContent,
} from "@/lib/sm-growth/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound, SmAudit, SmGrowthStep } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { AuditTab } from "./audit-tab";
import { CheckTab } from "./check-tab";
import { SM_GROWTH_FILENAME, smGrowthToMarkdown } from "./markdown";
import { PlanTab } from "./plan-tab";
import { SM_TOAST_IDS, ws } from "./writes";
import { cantLoad } from "@/lib/utils/cant-load";

const TITLE = "Scrum Master Growth";
const DESCRIPTION =
  "Grow as a Scrum Master: rate yourself in eight areas, check how your Scrum runs and plan steps with evidence";

export const SM_GROWTH_TABS = ["check", "audit", "plan"] as const;
export type SmGrowthTab = (typeof SM_GROWTH_TABS)[number];
const isTab = (v: string | null): v is SmGrowthTab =>
  v !== null && (SM_GROWTH_TABS as readonly string[]).includes(v);

const CHECK_IDS = [SM_COMPETENCY_ID] as const;

/** A selected tab stays distinguishable in high contrast (globals.css) and keeps a 44 px target. */
const TAB_CLASS =
  "min-w-0 gap-1.5 px-2 text-sub data-[state=active]:bg-card data-[state=active]:text-text data-[state=active]:ring-1 data-[state=active]:ring-accent/60 sm:px-3";

export function SmGrowthClient() {
  const hydrated = useWorkspaceHydrated();
  const rawRounds = useWorkspaceStore((s) => s.assessmentRounds);
  const rawAudits = useWorkspaceStore((s) => s.smAudits);
  const rawSteps = useWorkspaceStore((s) => s.smGrowthSteps);
  const today = useClientToday();
  const { log: record } = useHistoryLogger(SM_GROWTH_TOOL);
  const log = useCallback(
    (action: string, payload: Record<string, unknown>) => record(action, payload),
    [record]
  );

  const loaded = useLoadedInstruments(CHECK_IDS);
  const instrument = loaded.instruments[0] ?? null;

  const [tab, setTab] = useState<SmGrowthTab>("check");
  // The answers given and the step being written outlive a look at another tab.
  const kept = useKeptTabs(tab);
  const [checkId, setCheckId] = useState<string | null>(null);
  const [auditId, setAuditId] = useState<string | null>(null);
  const [stepFocus, setStepFocus] = useState<string | null>(null);
  const clearStepFocus = useCallback(() => setStepFocus(null), []);

  /* ── The audit's lines, loaded on first need ──────────────────────── */

  const [content, setContent] = useState<SmAuditContent | null>(null);
  const [contentStatus, setContentStatus] = useState<"idle" | "loading" | "ready" | "failed">(
    "idle"
  );
  const loadContent = useCallback(() => {
    setContentStatus((s) => (s === "ready" || s === "loading" ? s : "loading"));
  }, []);
  useEffect(() => {
    if (contentStatus !== "loading") return;
    let live = true;
    import("@/lib/sm-growth/audit").then(
      (m) => {
        if (!live) return;
        setContent(auditContentOf(m));
        setContentStatus("ready");
      },
      () => {
        if (live) setContentStatus("failed");
      }
    );
    return () => {
      live = false;
    };
  }, [contentStatus]);
  const hasAudits = (rawAudits ?? []).length > 0;
  // The Audit tab's first open, or an audit to export or show.
  useEffect(() => {
    if (tab === "audit" || (hydrated && hasAudits)) loadContent();
  }, [tab, hydrated, hasAudits, loadContent]);

  /* ── What the tabs read ───────────────────────────────────────────── */

  const checks = useMemo(
    () => roundsFor(rawRounds, SM_GROWTH_TOOL, SM_COMPETENCY_ID, "self"),
    [rawRounds]
  );
  const audits = useMemo(() => readAudits(rawAudits, content), [rawAudits, content]);
  const steps = useMemo(() => readSteps(rawSteps), [rawSteps]);
  const example =
    checks.some((r) => isExampleId(r.id)) ||
    audits.some((a) => isExampleId(a.id)) ||
    steps.some((s) => isExampleId(s.id));

  /* ── Focus ────────────────────────────────────────────────────────── */

  const checkResultsRef = useRef<HTMLSpanElement>(null);
  const checkPickerRef = useRef<HTMLSelectElement>(null);
  const checkEmptyRef = useRef<HTMLDivElement>(null);
  // Each tab's trigger: where focus goes when what held it leaves on Audit or Plan.
  const tabRefs = useRef<Partial<Record<SmGrowthTab, HTMLButtonElement | null>>>({});
  const [focusTo, setFocusTo] = useState<
    "check-results" | "check-picker" | "check-empty" | "tab" | null
  >(null);
  useEffect(() => {
    if (!focusTo) return;
    const el =
      focusTo === "check-results"
        ? checkResultsRef.current
        : focusTo === "check-picker"
          ? (checkPickerRef.current ?? checkResultsRef.current)
          : focusTo === "check-empty"
            ? checkEmptyRef.current
            : tabRefs.current[tab];
    el?.focus();
    setFocusTo(null);
  }, [focusTo, checks, tab]);

  /* ── Links ────────────────────────────────────────────────────────── */

  const [pending, setPending] = useState<{ round?: string; step?: string } | null>(null);
  const onQuery = useCallback(
    (q: URLSearchParams) => {
      const t = q.get("tab");
      if (t !== null) {
        dropSearchParam("tab");
        if (isTab(t)) setTab(t);
      }
      const round = q.get("round");
      const step = q.get("step");
      if (round !== null) dropSearchParam("round");
      if (step !== null) dropSearchParam("step");
      if (round || step) {
        setPending({ ...(round ? { round } : {}), ...(step ? { step } : {}) });
        // An audit's id needs the audit's lines to show.
        if (round) loadContent();
      }
    },
    [loadContent]
  );
  useEffect(() => {
    if (!pending || !hydrated) return;
    if (pending.round) {
      if (checks.some((r) => r.id === pending.round)) {
        setCheckId(pending.round);
        setTab("check");
      } else if (readAudits(ws().smAudits).some((a) => a.id === pending.round)) {
        setAuditId(pending.round);
        setTab("audit");
      }
    }
    if (pending.step && steps.some((s) => s.id === pending.step)) {
      setStepFocus(pending.step);
      setTab("plan");
    }
    setPending(null);
  }, [pending, hydrated, checks, steps]);

  /* ── The example ──────────────────────────────────────────────────── */

  const loadExample = async () => {
    const code = await import("./example").catch(cantLoad("the example"));
    if (!code) return;
    const ex = code.buildExample(new Date());
    for (const r of ex.checks) ws().upsertAssessmentRound(r);
    for (const a of ex.audits) ws().upsertSmAudit(a);
    for (const s of ex.steps) ws().upsertSmGrowthStep(s);
    setCheckId(null);
    setAuditId(null);
    // The Load an example button went with the empty state: focus the example's check.
    setFocusTo("check-results");
  };

  const clearExample = () => {
    let removed: { rounds: AssessmentRound[]; audits: SmAudit[]; steps: SmGrowthStep[] } = {
      rounds: [],
      audits: [],
      steps: [],
    };
    undoable({
      label: "Cleared the example",
      id: SM_TOAST_IDS.exampleCleared,
      apply: () => {
        // The engine's collection is shared: only this tool's example rounds go.
        removed = {
          rounds: (ws().assessmentRounds ?? []).filter(
            (r) => isExampleId(r.id) && r.toolId === SM_GROWTH_TOOL
          ),
          audits: (ws().smAudits ?? []).filter((a) => isExampleId(a.id)),
          steps: (ws().smGrowthSteps ?? []).filter((s) => isExampleId(s.id)),
        };
        for (const r of removed.rounds) ws().removeAssessmentRound(r.id);
        for (const a of removed.audits) ws().removeSmAudit(a.id);
        for (const s of removed.steps) ws().removeSmGrowthStep(s.id);
      },
      revert: () => {
        const s = ws();
        for (const r of removed.rounds)
          if (!(s.assessmentRounds ?? []).some((x) => x.id === r.id)) s.upsertAssessmentRound(r);
        for (const a of removed.audits)
          if (!(s.smAudits ?? []).some((x) => x.id === a.id)) s.upsertSmAudit(a);
        for (const st of removed.steps)
          if (!(s.smGrowthSteps ?? []).some((x) => x.id === st.id)) s.upsertSmGrowthStep(st);
      },
    });
    setCheckId(null);
    setAuditId(null);
    // The notice that held focus is gone: focus what's left on this tab, or its trigger.
    const left = roundsFor(ws().assessmentRounds, SM_GROWTH_TOOL, SM_COMPETENCY_ID, "self");
    if (tab === "check") setFocusTo(left.length > 0 ? "check-picker" : "check-empty");
    else setFocusTo("tab");
  };

  /* ── Export and prompts ───────────────────────────────────────────── */

  const latest = checks[checks.length - 1];
  const before = checks[checks.length - 2];
  const prompts = useMemo(() => {
    if (!instrument || !latest) return [];
    return generateSmGrowthPrompts({
      score: scoreRound(instrument, latest),
      previous: before ? scoreRound(instrument, before) : null,
    });
  }, [instrument, latest, before]);
  // Ready once the check and (when there are audits) the audit's lines have loaded.
  // Nothing to export until something is saved.
  const markdown = useMemo(() => {
    if (!instrument || (hasAudits && !content)) return "";
    if (checks.length + audits.length + steps.length === 0) return "";
    return smGrowthToMarkdown({ instrument, checks, content, audits, steps }, { today });
  }, [instrument, hasAudits, content, checks, audits, steps, today]);

  if (!hydrated) {
    return (
      <ToolPageWrapper toolId="sm-growth" title={TITLE} description={DESCRIPTION}>
        <WorkspaceLoading>Loading your growth…</WorkspaceLoading>
      </ToolPageWrapper>
    );
  }

  const contentState =
    contentStatus === "failed" ? "failed" : contentStatus === "ready" ? "ready" : "loading";

  return (
    <ToolPageWrapper
      toolId="sm-growth"
      title={TITLE}
      description={DESCRIPTION}
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={onQuery} />

      {(prompts.length > 0 || markdown) && (
        <ActionRow>
          {prompts.length > 0 && <AiPromptGenerator config={{ toolName: TITLE, prompts }} />}
          {markdown && <ExportButton filename={SM_GROWTH_FILENAME} markdown={markdown} />}
        </ActionRow>
      )}

      {example && <ExampleNotice onClear={clearExample} />}

      <Tabs value={tab} onValueChange={(v) => isTab(v) && setTab(v)} className="min-w-0">
        <TabsList className="mb-4 h-auto border border-border bg-surface-deep">
          <TabsTrigger
            value="check"
            ref={(el) => {
              tabRefs.current.check = el;
            }}
            className={TAB_CLASS}
          >
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
            My check
          </TabsTrigger>
          <TabsTrigger
            value="audit"
            ref={(el) => {
              tabRefs.current.audit = el;
            }}
            className={TAB_CLASS}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Scrum audit
          </TabsTrigger>
          <TabsTrigger
            value="plan"
            ref={(el) => {
              tabRefs.current.plan = el;
            }}
            className={TAB_CLASS}
          >
            <ListTodo className="h-3.5 w-3.5" aria-hidden="true" />
            Growth plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="check" {...kept("check")} className="min-w-0">
          <CheckTab
            instrument={instrument}
            status={loaded.status}
            retry={loaded.status === "failed" ? loaded.retry : undefined}
            checks={checks}
            shownId={checkId}
            onShow={setCheckId}
            today={today}
            log={log}
            onLoadExample={() => void loadExample()}
            resultsRef={checkResultsRef}
            pickerRef={checkPickerRef}
            emptyRef={checkEmptyRef}
            onSaved={() => setFocusTo("check-results")}
            onDeleted={(left) => setFocusTo(left > 0 ? "check-picker" : "check-empty")}
          />
        </TabsContent>

        <TabsContent value="audit" {...kept("audit")} className="min-w-0">
          <AuditTab
            content={content}
            status={contentState}
            retry={() => setContentStatus("loading")}
            audits={audits}
            shownId={auditId}
            onShow={setAuditId}
            today={today}
            log={log}
          />
        </TabsContent>

        <TabsContent value="plan" {...kept("plan")} className="min-w-0">
          <PlanTab
            instrument={instrument}
            status={loaded.status}
            retry={loaded.status === "failed" ? loaded.retry : undefined}
            steps={steps}
            today={today}
            log={log}
            focusStepId={stepFocus}
            onFocused={clearStepFocus}
          />
        </TabsContent>
      </Tabs>
    </ToolPageWrapper>
  );
}
