"use client";

/**
 * The Practise tab: rehearse a hard conversation before you have it. Set
 * it up (a scene or your own talk, who they are by their role, what it's
 * about and what you want, how they may react and how hard they push),
 * press Save and practise, then talk: Amr's AI plays them, or the guide's
 * scripted replies do. Ask for a debrief and keep what helps.
 *
 * Plans live in the workspace (practicePlans), read through
 * lib/coaching/rows; a plan never holds the talk, which stays in this tab
 * (lib/coaching/talk-store). Deletes have Undo, and end the plan's talk.
 * Example plans are never logged and use the guide's replies only.
 * `?practice=<id>` opens one (the page reads the address and passes it in).
 *
 * The page loads it with next/dynamic.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Drama, Plus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import {
  COACHING_TOO_BIG,
  dayLabel,
  fitsRow,
  localStampDay,
  newPlanId,
} from "@/lib/coaching/model";
import { blankPlan, type PracticeValues } from "@/lib/coaching/practice";
import { readPracticePlans } from "@/lib/coaching/rows";
import { PRACTICE_STANCE_INFO, sceneName } from "@/lib/coaching/scenes";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { sceneArt } from "@/lib/ink/drawings/options/coaching-studio-practice";
import { AMR_TWO_CUPS } from "@/lib/mascot/pictures/two-cups";
import { COACHING_SUPPORT_LINE } from "@/lib/site/coaching-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PracticePlan } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { focusSoon } from "@/lib/utils/focus-soon";
import { undoable } from "@/lib/utils/undoable";
import type { CoachingLog, RecordHandle } from "./coaching-handle";
import { PracticeSetup } from "./practice-setup";
import { PracticeView } from "./practice-view";
import { ListBeside } from "@/components/shared/list-beside";

export interface PractiseTabProps {
  /** A plan to open (`?practice=<id>`), or null. */
  openId: string | null;
  /** Called once the tab has opened `openId`. */
  onOpened: () => void;
  /** The page's history log (the tab leaves examples out). */
  log: CoachingLog;
}

const NONE: readonly unknown[] = [];
const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** A plan as stored now, read; null once it is gone. */
const findPlan = (id: string): PracticePlan | null =>
  readPracticePlans(
    (ws().practicePlans ?? []).filter((x) => (x as { id?: unknown }).id === id)
  )[0] ?? null;

export function PractiseTab({ openId, onOpened, log }: PractiseTabProps) {
  const rawPlans = useWorkspaceStore((s) => s.practicePlans) ?? NONE;
  const plans = useMemo(
    () => readPracticePlans(rawPlans).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [rawPlans]
  );
  const announce = useAnnounce();
  const [planId, setPlanId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const heading = useRef<HTMLSpanElement>(null);
  const newRef = useRef<HTMLDivElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const focus = useRef<"plan" | "new" | null>(null);

  useEffect(() => {
    if (!openId) return;
    setPlanId(openId);
    setCreating(false);
    focus.current = "plan";
    onOpened();
  }, [openId, onOpened]);

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const first = newRef.current?.querySelector<HTMLElement>("select, input, textarea, button");
    (want === "plan" ? (heading.current ?? first) : first)?.focus();
  });

  const plan = plans.find((p) => p.id === planId) ?? plans[0] ?? null;
  // Pin what shows: a change elsewhere (another tab, a sync) re-sorts the list.
  if (plan && plan.id !== planId) setPlanId(plan.id);

  const handleFor = (p: PracticePlan): RecordHandle<PracticePlan> => ({
    record: p,
    example: isExampleId(p.id),
    read: () => findPlan(p.id),
    write: (fn) => {
      const cur = findPlan(p.id);
      if (!cur) return { ok: false, message: "This record isn't here any more." };
      const next = fn(cur, nowIso());
      if (!next || next === cur) return { ok: false, message: null };
      if (!fitsRow(next)) return { ok: false, message: COACHING_TOO_BIG };
      ws().upsertPracticePlan(next);
      return { ok: true, record: next };
    },
    log: (action, payload) => {
      if (!isExampleId(p.id)) log(action, payload);
    },
  });

  const save = (values: PracticeValues) => {
    const p = blankPlan({ id: newPlanId(), values, now: nowIso() });
    ws().upsertPracticePlan(p);
    log(COACHING_STUDIO_ACTIONS.PRACTICE_SAVED, {
      planId: p.id,
      scene: p.scene,
      stance: p.stance,
      push: p.push,
    });
    setCreating(false);
    setPlanId(p.id);
    focus.current = "plan";
    announce("Saved the practice.");
  };

  const remove = (p: PracticePlan) => {
    const at = plans.findIndex((x) => x.id === p.id);
    const neighbour = plans[at + 1] ?? plans[at - 1];
    const saved = (ws().practicePlans ?? []).find((x) => x.id === p.id) ?? p;
    undoable({
      id: `coaching-practice-removed-${p.id}`,
      label: `Deleted the practice “${sceneName(p.scene)}”`,
      apply: () => {
        ws().removePracticePlan(p.id);
        if (!isExampleId(p.id)) log(COACHING_STUDIO_ACTIONS.PRACTICE_REMOVED, { planId: p.id });
      },
      revert: () => {
        if (!(ws().practicePlans ?? []).some((x) => x.id === p.id)) ws().upsertPracticePlan(saved);
        setPlanId(p.id);
      },
    });
    setPlanId(neighbour?.id ?? null);
    focus.current = neighbour ? "plan" : "new";
  };

  const setupCard = (
    <SectionCard title="New practice" icon={Plus}>
      <div ref={newRef} className="space-y-4">
        <PracticeSetup
          onSave={save}
          onCancel={
            plans.length > 0
              ? () => {
                  setCreating(false);
                  focusSoon(() => newButton.current);
                }
              : undefined
          }
        />
        <div className="space-y-1 border-t border-border pt-3 text-xs text-sub">
          <p>Practise everyday work conversations here.</p>
          <p>{COACHING_SUPPORT_LINE}</p>
        </div>
      </div>
    </SectionCard>
  );

  if (plans.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState picture={AMR_TWO_CUPS} icon={Drama}>
          No practice yet. Practise a hard conversation here before you have it: set one up below.
        </EmptyState>
        {setupCard}
      </div>
    );
  }

  return (
    <ListBeside>
      <nav aria-label="Practice plans" className="space-y-2">
        <ul className="space-y-1.5">
          {plans.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-current={plan?.id === p.id ? "true" : undefined}
                onClick={() => {
                  setCreating(false);
                  setPlanId(p.id);
                  focus.current = "plan";
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  plan?.id === p.id
                    ? "border-accent bg-accent/10"
                    : "border-border bg-card hover:border-accent/40"
                )}
              >
                <InkArt drawing={sceneArt(p.scene)} still className="mt-0.5 h-8 w-8 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-text">
                    {sceneName(p.scene)}
                  </span>
                  <span className="block break-words text-xs text-sub">
                    {[
                      p.who,
                      PRACTICE_STANCE_INFO[p.stance].label,
                      dayLabel(localStampDay(p.createdAt)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!creating && (
          <Button
            ref={newButton}
            type="button"
            variant="outline"
            size="sm"
            className="w-full gap-1.5"
            onClick={() => {
              setCreating(true);
              focus.current = "new";
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New practice
          </Button>
        )}
      </nav>
      <div className="min-w-0 space-y-4">
        {creating && setupCard}
        {plan && (
          <section aria-labelledby={`${plan.id}-heading`} className="min-w-0 space-y-3">
            <h2
              id={`${plan.id}-heading`}
              className="flex items-start gap-2 text-lg font-semibold text-text"
            >
              <Drama className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              <span
                ref={heading}
                tabIndex={-1}
                className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {sceneName(plan.scene)}
              </span>
            </h2>
            <PracticeView key={plan.id} handle={handleFor(plan)} onRemove={() => remove(plan)} />
          </section>
        )}
      </div>
    </ListBeside>
  );
}
