"use client";

/**
 * Hiring Kit: fair, structured interviews for a role. A plan (the base's
 * workspace.hiringPlans entity) holds the role, its competencies with
 * weights and score anchors, questions about real work and the interview
 * stages; never a candidate. Tabs: Plan and Practice (the Candidates tab,
 * chain C2's, takes its slot between them, with the same plan handle).
 *
 * Every plan is read through the kit's reader (`readHiringPlans`), `?plan=`
 * included. Every write goes through the page's handle: read clean,
 * change, check the lock (lib/hiring/lock, the same rule the CRUD and
 * Amr's verbs use), stamp updatedAt, store. Example plans carry example
 * ids: Clear example removes them with Undo, and their changes aren't
 * logged. History holds ids, kinds and counts, never typed text.
 *
 * `?plan=<id>` opens a plan (a deleted one says so) and `?practice` opens
 * Practice. Practice loads with next/dynamic on first opening.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, UserSearch } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { generateHiringKitPrompts } from "@/lib/ai-prompts/hiring-kit";
import { newCompetencyId, newHiringPlanId } from "@/lib/hiring/ids";
import { hiringPlanLockProblem, isLocked } from "@/lib/hiring/lock";
import {
  copyHiringPlan,
  findHiringPlan,
  newHiringPlan,
  readHiringPlans,
  roleSlug,
  type PlanValues,
} from "@/lib/hiring/model";
import { templateCompetencies } from "@/lib/hiring/templates";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { EXAMPLE_PLAN_ID, buildExample } from "./example";
import { HIRING_TAB, PLAN_GONE, PLAN_LINK_GONE, SELECT_CLASS } from "./fields";
import type { HiringHandle } from "./hiring-handle";
import { interviewGuideMarkdown } from "./markdown";
import { PlanTab } from "./plan-tab";
import { StartForm } from "./start-form";

const TOOL_ID = "hiring-kit";
const NONE: readonly unknown[] = [];

export const HIRING_TABS = ["plan", "practice"] as const;
export type HiringTab = (typeof HIRING_TABS)[number];

const PracticeTab = dynamic(() => import("./practice-tab").then((m) => m.PracticeTab), {
  ssr: false,
  loading: () => (
    <p role="status" className="text-sm text-sub">
      Loading Practice…
    </p>
  ),
});

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

export function HiringKitClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.hiringPlans) ?? NONE;
  const plans = useMemo(() => readHiringPlans(stored), [stored]);
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [planId, setPlanId] = useState<string | null>(null);
  const [tab, setTab] = useState<HiringTab>("plan");
  const [starting, setStarting] = useState(false);
  const [linked, setLinked] = useState<{ plan: string | null; practice: boolean } | null>(null);
  const [gone, setGone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const roleRef = useRef<HTMLInputElement>(null);

  const shown = plans.find((p) => p.id === planId) ?? plans[0] ?? null;
  const locked = shown ? isLocked(shown) : false;
  const example = hasExampleItems(plans);

  const handle: HiringHandle = useMemo(() => {
    /** The plan after `change`, checked against the lock; or why not. */
    const next = (planId: string, change: (p: HiringPlan) => HiringPlan | string | null) => {
      const current = findHiringPlan(ws().hiringPlans, planId);
      if (!current) return { problem: PLAN_GONE };
      const out = change(current);
      // Nothing to do, or a change that kept the plan as it was: no write,
      // so updatedAt (and the next steps' order) stays.
      if (out === null || out === current) return { plan: null };
      if (typeof out === "string") return { problem: out };
      const [lock] = hiringPlanLockProblem(out, current);
      if (lock) return { problem: lock };
      return { plan: { ...out, updatedAt: nowIso() } };
    };
    return {
      write: (planId, change) => {
        const r = next(planId, change);
        if ("problem" in r) return r.problem ?? null;
        if (r.plan) ws().upsertHiringPlan(r.plan);
        return null;
      },
      undoable: ({ planId, id, label, description, change, revert }) => {
        const r = next(planId, change);
        if ("problem" in r) return r.problem ?? null;
        const written = r.plan;
        if (!written) return null;
        undoable({
          id,
          label,
          description,
          apply: () => ws().upsertHiringPlan(written),
          revert: () => {
            const back = next(planId, revert);
            if (!("problem" in back) && back.plan) ws().upsertHiringPlan(back.plan);
          },
        });
        return null;
      },
      log: (planId, action, payload) => {
        if (!isExampleId(planId)) log(action, payload);
      },
    };
  }, [log]);

  const choose = useCallback((id: string) => {
    setPlanId(id);
    setGone(false);
  }, []);

  // A link only records what it asks for; the effect below applies it.
  const fromUrl = useCallback((params: URLSearchParams) => {
    const plan = params.get("plan");
    const practice = params.has("practice");
    if (plan !== null) dropSearchParam("plan");
    if (practice) dropSearchParam("practice");
    if (plan === null && !practice) return;
    setLinked({ plan, practice });
  }, []);

  useEffect(() => {
    if (!hydrated || !linked) return;
    setLinked(null);
    if (linked.plan !== null) {
      if (plans.some((p) => p.id === linked.plan)) choose(linked.plan);
      else setGone(true);
    }
    if (linked.practice) setTab("practice");
  }, [hydrated, linked, plans, choose]);

  const start = (values: PlanValues) => {
    const plan = newHiringPlan(
      values,
      newHiringPlanId(),
      nowIso(),
      templateCompetencies(values.template),
      newCompetencyId
    );
    ws().upsertHiringPlan(plan);
    log(HIRING_KIT_ACTIONS.PLAN_CREATED, { planId: plan.id, template: plan.template });
    choose(plan.id);
    setStarting(false);
    setTab("plan");
    announce(`Started a plan for ${plan.role}.`);
    setTimeout(() => headingRef.current?.focus(), 0);
  };

  const copy = () => {
    if (!shown) return;
    const plan = copyHiringPlan(shown, newHiringPlanId(), nowIso());
    ws().upsertHiringPlan(plan);
    if (!isExampleId(shown.id)) {
      log(HIRING_KIT_ACTIONS.PLAN_COPIED, { planId: plan.id, from: shown.id });
    }
    choose(plan.id);
    announce(`Saved a copy: ${plan.role}. It isn't locked.`);
    setTimeout(() => headingRef.current?.focus(), 0);
  };

  const remove = () => {
    if (!shown) return;
    const removed = shown;
    const saved = (ws().hiringPlans ?? []).find((p) => p?.id === removed.id) ?? removed;
    const at = plans.findIndex((p) => p.id === removed.id);
    const after = plans[at + 1] ?? plans[at - 1] ?? null;
    undoable({
      id: `hiring-plan-${removed.id}-${Date.now()}`,
      label: `Removed the plan for ${removed.role}`,
      apply: () => {
        ws().removeHiringPlan(removed.id);
        if (!isExampleId(removed.id)) {
          log(HIRING_KIT_ACTIONS.PLAN_REMOVED, { planId: removed.id });
        }
      },
      revert: () => {
        if (!(ws().hiringPlans ?? []).some((p) => p?.id === removed.id)) {
          ws().upsertHiringPlan(saved);
        }
      },
    });
    setPlanId(after?.id ?? null);
    setTimeout(() => (after ? headingRef.current : newRef.current)?.focus(), 0);
  };

  const loadExample = () => {
    for (const p of buildExample()) ws().upsertHiringPlan(p);
    choose(EXAMPLE_PLAN_ID);
    setStarting(false);
    setTab("plan");
  };

  const clearExample = () => {
    let removed: HiringPlan[] = [];
    undoable({
      id: `hiring-clear-example-${Date.now()}`,
      label: "Cleared the example",
      apply: () => {
        removed = (ws().hiringPlans ?? []).filter((p) => p && isExampleId(p.id));
        for (const p of removed) ws().removeHiringPlan(p.id);
      },
      revert: () => {
        const kept = ws().hiringPlans ?? [];
        for (const p of removed) if (!kept.some((x) => x?.id === p.id)) ws().upsertHiringPlan(p);
      },
    });
    focusAfterClearingExample();
  };

  const promptConfig = useMemo(
    () => (shown ? { toolName: "Hiring Kit", prompts: generateHiringKitPrompts(shown) } : null),
    [shown]
  );

  return (
    <ToolPageWrapper
      toolId="hiring-kit"
      title="Hiring Kit"
      description="Structured interviews: competencies, questions, scorecards and a debrief."
    >
      <OnSearchParams onChange={fromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading the hiring plans…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {gone && (
            <p role="status" className="text-sm text-sub">
              {PLAN_LINK_GONE}
            </p>
          )}

          {shown && promptConfig && (
            <ActionRow>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename={`interview-guide-${roleSlug(shown.role)}`}
                markdown={interviewGuideMarkdown(shown)}
              />
            </ActionRow>
          )}

          <div className="flex flex-wrap items-end gap-2">
            {plans.length > 0 && (
              <Field label="Plan" className="min-w-0 flex-1 basis-56 sm:max-w-sm">
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={shown?.id ?? ""}
                    onChange={(e) => {
                      choose(e.target.value);
                      setStarting(false);
                    }}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.role}
                        {isExampleId(p.id) ? " (example)" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Button
              ref={newRef}
              type="button"
              variant="toolkit"
              size="sm"
              aria-expanded={starting}
              onClick={() => {
                setStarting((v) => !v);
                setTab("plan");
                setTimeout(() => roleRef.current?.focus(), 0);
              }}
            >
              <Plus aria-hidden="true" />
              New plan
            </Button>
          </div>

          {starting && (
            <StartForm
              ref={roleRef}
              onSave={start}
              onCancel={() => {
                setStarting(false);
                setTimeout(() => newRef.current?.focus(), 0);
              }}
            />
          )}

          <Tabs value={tab} onValueChange={(v) => setTab(v as HiringTab)}>
            {/* The tabs wrap on a 375 px phone; the selected one is outlined in
                the accent and bold, which a high-contrast theme still shows. */}
            <TabsList className="flex h-auto w-full flex-wrap gap-1 border border-border bg-surface-deep">
              <TabsTrigger value="plan" className={HIRING_TAB}>
                Plan
              </TabsTrigger>
              {/* The Candidates tab's trigger goes here (chain C2). */}
              <TabsTrigger value="practice" className={HIRING_TAB}>
                Practice
              </TabsTrigger>
            </TabsList>

            <TabsContent value="plan" className="mt-4">
              {shown ? (
                <PlanTab
                  // One plan's open forms, drafts and review never carry over to
                  // another (a copy keeps the same competency ids).
                  key={shown.id}
                  ref={headingRef}
                  plan={shown}
                  locked={locked}
                  handle={handle}
                  onCopy={copy}
                  onRemove={remove}
                />
              ) : (
                !starting && (
                  <EmptyState
                    icon={UserSearch}
                    action={
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <LoadExampleButton onLoad={loadExample} />
                      </div>
                    }
                  >
                    No hiring plan yet. Start one for a role, or load an example.
                  </EmptyState>
                )
              )}
            </TabsContent>
            {/* The Candidates tab's content goes here (chain C2), with `handle`. */}
            <TabsContent value="practice" className="mt-4">
              {tab === "practice" && <PracticeTab plan={shown} />}
            </TabsContent>
          </Tabs>
        </div>
      )}
    </ToolPageWrapper>
  );
}
