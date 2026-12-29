"use client";

/**
 * Hiring Kit: fair, structured interviews for a role. A plan (the base's
 * workspace.hiringPlans entity) holds the role, its competencies with
 * weights and score anchors, questions about real work and the interview
 * stages; never a candidate. Tabs: Plan, Candidates and Practice.
 *
 * Candidates, their scorecards and decisions live in the kit's own tool
 * store (lib/hiring/candidates), which only this page reads. The store and
 * its 90-day expiry watcher load with the page, not with the Candidates
 * tab, so a candidate past their 90 days is removed wherever the kit
 * opens; the page logs how many. Removing a plan with candidates asks
 * whether to remove them too (one Undo for both), closing a role offers to
 * remove its candidates, and Load example and Clear example take the
 * example candidates with the example plan.
 *
 * Every plan is read through the kit's reader (`readHiringPlans`), `?plan=`
 * included. Every write goes through the page's handle: read clean,
 * change, check the lock (lib/hiring/lock, the same rule the CRUD and
 * Amr's verbs use), stamp updatedAt, store. Example plans carry example
 * ids: Clear example removes them with Undo, and their changes aren't
 * logged. History holds ids, kinds and counts, never typed text.
 *
 * `?plan=<id>` opens a plan (a deleted one says so) and `?practice` opens
 * Practice. The Candidates and Practice tabs load with next/dynamic on
 * first opening. While a scorecard on the Candidates tab holds unsaved
 * work, another tab, another plan, New plan or a link asks first ("Leave
 * this scorecard?"), since each would close it.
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
import { part } from "@/components/shared/page-part";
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
import { currentCandidates, watchCandidateExpiry } from "@/lib/hiring/candidates/expiry";
import {
  candidatesOf,
  countText,
  hasSubmittedScores,
  type RemovedCandidates,
} from "@/lib/hiring/candidates/model";
import {
  putBackCandidates,
  takeCandidates,
  useHiringCandidates,
  writeCandidates,
} from "@/lib/hiring/candidates/store";
import { hiringPlanLockProblem, isLocked, unlockedPlan } from "@/lib/hiring/lock";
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
import { AMR_NO_TEAM } from "@/lib/mascot/pictures/no-team";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { undoRefused } from "./candidates/undo-refused";
import { useCandidates, useCandidatesReady } from "./candidates/use-candidates";
import { EXAMPLE_PLAN_ID } from "./example-ids";
import { HIRING_TAB, PLAN_GONE, PLAN_LINK_GONE, SELECT_CLASS } from "./fields";
import type { HiringHandle } from "./hiring-handle";
import { interviewGuideMarkdown } from "./markdown";
import { PlanTab } from "./plan-tab";
import { StartForm } from "./start-form";
import { cantLoad } from "@/lib/utils/cant-load";

const TOOL_ID = "hiring-kit";
const NONE: readonly unknown[] = [];

export const HIRING_TABS = ["plan", "candidates", "practice"] as const;
export type HiringTab = (typeof HIRING_TABS)[number];

const CandidatesTab = dynamic(
  part(() => import("./candidates/candidates-tab").then((m) => m.CandidatesTab)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading Candidates…
      </p>
    ),
  }
);

const RemovePlanDialog = dynamic(
  part(() => import("./candidates/remove-plan-dialog").then((m) => m.RemovePlanDialog)),
  { ssr: false }
);

const ConfirmDialog = dynamic(
  part(() => import("@/components/shared/confirm-dialog").then((m) => m.ConfirmDialog)),
  { ssr: false }
);

/** Why a plan with a submitted scorecard can't be unlocked. */
const STILL_SCORED =
  "A candidate of this plan has a submitted scorecard, so it stays locked. Save a copy to change it.";

const PracticeTab = dynamic(
  part(() => import("./practice-tab").then((m) => m.PracticeTab)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading Practice…
      </p>
    ),
  }
);

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

export function HiringKitClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.hiringPlans) ?? NONE;
  const plans = useMemo(() => readHiringPlans(stored), [stored]);
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const candidatesReady = useCandidatesReady();
  const candidates = useCandidates();
  const [expired, setExpired] = useState(0);
  const [removing, setRemoving] = useState<HiringPlan | null>(null);
  // An open scorecard with unsaved work (the Candidates tab reports it):
  // a tab switch, another plan, New plan or a link asks before losing it.
  const scoringRef = useRef(false);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const unlessScoring = useCallback((go: () => void) => {
    if (scoringRef.current) setLeaving({ go });
    else go();
  }, []);
  const onScoringChange = useCallback((unsaved: boolean) => {
    scoringRef.current = unsaved;
  }, []);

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
  const example = hasExampleItems(plans) || hasExampleItems(candidates);
  const shownCandidates = shown && candidatesReady ? candidatesOf(candidates, shown.id).length : 0;

  // The 90 days hold wherever the kit opens: the watcher starts with the
  // page and removes candidates past them (examples never), and the page
  // logs how many (the history logger is a hook, so the lib can't).
  const logRef = useRef(log);
  logRef.current = log;
  useEffect(
    () =>
      watchCandidateExpiry(useHiringCandidates, (count) => {
        logRef.current(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED, { count, reason: "expired" });
        setExpired((n) => n + count);
      }),
    []
  );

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
    const write: HiringHandle["write"] = (planId, change) => {
      const r = next(planId, change);
      if ("problem" in r) return r.problem ?? null;
      if (r.plan) ws().upsertHiringPlan(r.plan);
      return null;
    };
    const logFor: HiringHandle["log"] = (planId, action, payload) => {
      if (!isExampleId(planId)) log(action, payload);
    };
    return {
      write,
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
      log: logFor,
      unlock: (planId, scored) => {
        const current = findHiringPlan(ws().hiringPlans, planId);
        if (!current) return PLAN_GONE;
        if (!isLocked(current)) return null;
        const out = unlockedPlan(current, scored);
        if (!out) return STILL_SCORED;
        ws().upsertHiringPlan({ ...out, updatedAt: nowIso() });
        return null;
      },
      relock: (planIds) => {
        const list = currentCandidates(useHiringCandidates.getState().candidates);
        for (const id of Array.from(new Set(planIds))) {
          let locking = false;
          const out = write(id, (p) => {
            if (isLocked(p) || !hasSubmittedScores(list, p)) return null;
            locking = true;
            return { ...p, lockedAt: nowIso() };
          });
          if (!out && locking) logFor(id, HIRING_KIT_ACTIONS.PLAN_LOCKED, { planId: id });
        }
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
    const { plan, practice } = linked;
    unlessScoring(() => {
      if (plan !== null) {
        if (plans.some((p) => p.id === plan)) choose(plan);
        else setGone(true);
      }
      if (practice) setTab("practice");
    });
  }, [hydrated, linked, plans, choose, unlessScoring]);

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

  /** Remove plan: a plan with candidates asks first whether to remove them too. */
  const remove = () => {
    if (!shown) return;
    if (shownCandidates > 0) setRemoving(shown);
    else removePlan(shown, false);
  };

  /** Remove a plan (and, when asked, its candidates), with one Undo for both. */
  const removePlan = (removed: HiringPlan, withCandidates: boolean) => {
    const saved = (ws().hiringPlans ?? []).find((p) => p?.id === removed.id) ?? removed;
    const at = plans.findIndex((p) => p.id === removed.id);
    const after = plans[at + 1] ?? plans[at - 1] ?? null;
    const real = !isExampleId(removed.id);
    let taken: RemovedCandidates = { items: [] };
    undoable({
      id: `hiring-plan-${removed.id}-${Date.now()}`,
      label: withCandidates
        ? `Removed the plan for ${removed.role} and its candidates`
        : `Removed the plan for ${removed.role}`,
      apply: () => {
        ws().removeHiringPlan(removed.id);
        if (real) log(HIRING_KIT_ACTIONS.PLAN_REMOVED, { planId: removed.id });
        if (!withCandidates) return;
        taken = takeCandidates((c) => c.planId === removed.id).removed;
        if (real && taken.items.length > 0) {
          log(HIRING_KIT_ACTIONS.CANDIDATES_REMOVED, {
            count: taken.items.length,
            reason: "plan-removed",
          });
        }
      },
      revert: () => {
        if (!(ws().hiringPlans ?? []).some((p) => p?.id === removed.id)) {
          ws().upsertHiringPlan(saved);
        }
        const back = putBackCandidates(taken);
        if (back) {
          undoRefused(`${countText(taken.items.length, "candidate")} for ${removed.role}`, back);
        } else {
          handle.relock([removed.id]);
        }
      },
    });
    setPlanId(after?.id ?? null);
    setTimeout(() => (after ? headingRef.current : newRef.current)?.focus(), 0);
  };

  /** "Remove its <n> candidates now", offered when a role is closed: with Undo. */
  const removePlanCandidates = (plan: HiringPlan) => {
    const { problem, removed } = takeCandidates((c) => c.planId === plan.id);
    if (problem || removed.items.length === 0) return;
    const n = removed.items.length;
    undoable({
      id: `hiring-role-candidates-${plan.id}-${Date.now()}`,
      label: `Removed ${countText(n, "candidate")} for ${plan.role}`,
      apply: () => {},
      revert: () => {
        const back = putBackCandidates(removed);
        if (back) undoRefused(`${countText(n, "candidate")} for ${plan.role}`, back);
        else handle.relock([plan.id]);
      },
    });
    handle.log(plan.id, HIRING_KIT_ACTIONS.CANDIDATES_REMOVED, { count: n, reason: "manual" });
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void Promise.all([import("./example"), import("./candidates/example")]).then(
      ([{ buildExample }, { buildExampleCandidates }]) => {
        for (const p of buildExample()) ws().upsertHiringPlan(p);
        // The example's two candidates join it in the kit's own store (a store
        // still loading, or too full, just leaves them out).
        writeCandidates((list) => [
          ...list.filter((c) => !isExampleId(c.id)),
          ...buildExampleCandidates(),
        ]);
        choose(EXAMPLE_PLAN_ID);
        setStarting(false);
        setTab("plan");
      },
      cantLoad("the example")
    );

  const clearExample = () => {
    let removed: HiringPlan[] = [];
    let taken: RemovedCandidates = { items: [] };
    undoable({
      id: `hiring-clear-example-${Date.now()}`,
      label: "Cleared the example",
      apply: () => {
        removed = (ws().hiringPlans ?? []).filter((p) => p && isExampleId(p.id));
        for (const p of removed) ws().removeHiringPlan(p.id);
        taken = takeCandidates((c) => isExampleId(c.id)).removed;
      },
      revert: () => {
        const kept = ws().hiringPlans ?? [];
        for (const p of removed) if (!kept.some((x) => x?.id === p.id)) ws().upsertHiringPlan(p);
        const back = putBackCandidates(taken);
        if (back) undoRefused("the example's candidates", back);
        else handle.relock(taken.items.map((i) => i.candidate.planId));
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
      nextStep={{ preview: example }}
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
              <Field label="Plan" className="min-w-0 flex-1 basis-80 sm:max-w-sm">
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={shown?.id ?? ""}
                    onChange={(e) => {
                      const id = e.target.value;
                      unlessScoring(() => {
                        choose(id);
                        setStarting(false);
                      });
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
              onClick={() =>
                unlessScoring(() => {
                  setStarting((v) => !v);
                  setTab("plan");
                  setTimeout(() => roleRef.current?.focus(), 0);
                })
              }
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

          <Tabs value={tab} onValueChange={(v) => unlessScoring(() => setTab(v as HiringTab))}>
            {/* The tabs wrap on a 375 px phone; the selected one is outlined in
                the accent and bold, which a high-contrast theme still shows. */}
            <TabsList className="flex h-auto w-full flex-wrap gap-1 border border-border bg-surface-deep">
              <TabsTrigger value="plan" className={HIRING_TAB}>
                Plan
              </TabsTrigger>
              <TabsTrigger value="candidates" className={HIRING_TAB}>
                Candidates
              </TabsTrigger>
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
                  candidateCount={shownCandidates}
                  onRemoveCandidates={() => removePlanCandidates(shown)}
                />
              ) : (
                !starting && (
                  <EmptyState
                    picture={AMR_NO_TEAM}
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
            <TabsContent value="candidates" className="mt-4">
              {tab === "candidates" && (
                <CandidatesTab
                  key={shown?.id ?? "none"}
                  plan={shown}
                  plans={plans}
                  handle={handle}
                  expired={expired}
                  onScoringChange={onScoringChange}
                />
              )}
            </TabsContent>
            <TabsContent value="practice" className="mt-4">
              {tab === "practice" && <PracticeTab plan={shown} />}
            </TabsContent>
          </Tabs>
          {removing && (
            <RemovePlanDialog
              open
              role={removing.role}
              count={candidatesOf(candidates, removing.id).length}
              onOpenChange={(open) => {
                if (!open) setRemoving(null);
              }}
              onRemove={(withCandidates) => removePlan(removing, withCandidates)}
            />
          )}
          {leaving && (
            <ConfirmDialog
              open
              onOpenChange={(open) => {
                if (!open) setLeaving(null);
              }}
              title="Leave this scorecard?"
              description="Its changes aren't saved. Leaving now loses them."
              confirmLabel="Leave without saving"
              cancelLabel="Keep scoring"
              onConfirm={leaving.go}
            />
          )}
        </div>
      )}
    </ToolPageWrapper>
  );
}
