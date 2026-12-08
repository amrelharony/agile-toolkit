"use client";

/**
 * The plan's outline: Ask Amr for an outline (or Outline without AI) lists
 * module titles and minutes; nothing is added until the trainer accepts one
 * or all. An accepted module gets the default split and empty activities,
 * with Undo. Past 12 modules a suggestion is refused and stays in the list,
 * and a line says how many didn't fit.
 */

import { useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import {
  outlineInputFor,
  outlineObjectiveIdsFor,
  trainingOutlineTask,
  type OutlineOutput,
} from "@/lib/ai/tasks/training-planner.lite";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { TRAINING_OUTLINE_AI_LINE } from "@/lib/site/training-disclosure";
import { TOOL_LIST_MAX, type TrainingModule } from "@/lib/stores/workspace-types";
import { blankModule, countOf, newTrainingItemId, MODULES_FULL } from "@/lib/training/model";
import { undoable } from "@/lib/utils/undoable";
import type { PlanHandle } from "./plan-handle";

type Suggestion = OutlineOutput["modules"][number];

/**
 * The modules an outline's suggestions make. Each `serves` index points
 * into the objectives the ask sent (`sent`, their ids in that order), so an
 * objective deleted or moved since still links the right one, and one
 * that's gone from the plan is left out.
 */
function modulesFrom(
  handle: PlanHandle,
  items: readonly Suggestion[],
  sent: readonly string[]
): TrainingModule[] {
  const now = new Set((handle.read() ?? handle.plan).objectives.map((o) => o.id));
  return items.map((s) =>
    blankModule(
      newTrainingItemId(),
      s.title,
      s.minutes,
      Array.from(new Set(s.serves.map((i) => sent[i]))).filter(
        (id): id is string => id !== undefined && now.has(id)
      )
    )
  );
}

export function OutlinePanel({ handle }: { handle: PlanHandle }) {
  const ai = useToolAi(trainingOutlineTask);
  const askRef = useRef<HTMLDivElement>(null);
  const [ideas, setIdeas] = useState<{
    items: Suggestion[];
    source: AiSource;
    /** The ids of the objectives the ask sent, in order (what `serves` points into). */
    sent: readonly string[];
  } | null>(null);
  const [left, setLeft] = useState(0);
  /** The sent objectives' ids of the ask in flight, read when its answer arrives. */
  const sentRef = useRef<readonly string[]>([]);

  /** Add `items` that fit; the indexes that didn't. */
  const add = (items: readonly Suggestion[]): number[] => {
    const cur = handle.read();
    if (!cur) return items.map((_, i) => i);
    const room = TOOL_LIST_MAX.trainingModules - cur.modules.length;
    const fits = items.slice(0, Math.max(0, room));
    const refused = items.map((_, i) => i).slice(fits.length);
    setLeft(refused.length);
    if (fits.length === 0) return refused;
    const made = modulesFrom(handle, fits, ideas?.sent ?? []);
    const w = handle.write((p, now) => ({
      ...p,
      modules: [...p.modules, ...made],
      updatedAt: now,
    }));
    if (!w.ok) {
      if (w.message) handle.announce(w.message);
      return items.map((_, i) => i);
    }
    undoable({
      id: `training-outline-${made[0].id}`,
      label:
        made.length === 1 ? `Added “${made[0].title}”` : `Added ${countOf(made.length, "module")}`,
      // Written just above.
      apply: () => {},
      revert: () => {
        const ids = new Set(made.map((m) => m.id));
        handle.write((p, now) => ({
          ...p,
          modules: p.modules.filter((m) => !ids.has(m.id)),
          updatedAt: now,
        }));
      },
    });
    handle.log(TRAINING_PLANNER_ACTIONS.OUTLINE_DRAFTED, {
      source: ideas?.source === "ai" ? "ai" : "starter",
      count: made.length,
    });
    return refused;
  };

  return (
    <div className="space-y-2">
      <div ref={askRef} className="space-y-1">
        <AiButton
          task={trainingOutlineTask}
          label="Ask Amr for an outline"
          fallbackLabel="Outline without AI"
          variant="outline"
          input={() => {
            const plan = handle.read() ?? handle.plan;
            sentRef.current = outlineObjectiveIdsFor(plan);
            return outlineInputFor(plan);
          }}
          onResult={(data, meta) => {
            setLeft(0);
            setIdeas({ items: data.modules, source: meta.source, sent: sentRef.current });
          }}
        />
        {(ai.available || ai.reason === "loading") && (
          <p className="max-w-prose text-xs text-sub">{TRAINING_OUTLINE_AI_LINE}</p>
        )}
      </div>
      {ideas && ideas.items.length === 0 && (
        <p className="text-sm text-sub">
          {/* Without AI, an empty outline means every objective already has its module. */}
          {ideas.source === "fallback"
            ? "Nothing new to suggest: the plan already has a module for each of these."
            : "Amr had nothing to suggest this time. Try again, or add a module under Modules."}
        </p>
      )}
      {ideas && ideas.items.length > 0 && (
        <AiSuggestions
          items={ideas.items}
          source={ideas.source}
          title="Modules to add"
          acceptLabel="Add"
          render={(s) => ({ title: s.title, detail: `${s.minutes} min` })}
          onAccept={(s) => add([s]).length === 0}
          onAcceptAll={(items) => add(items)}
          onDismiss={() => {
            setIdeas(null);
            setLeft(0);
          }}
          returnFocus={() =>
            askRef.current?.querySelector<HTMLElement>('[data-testid="ai-button"]')
          }
        />
      )}
      {left > 0 && (
        <p role="status" className="text-sm text-warning">
          {countOf(left, "module")} didn&apos;t fit. {MODULES_FULL}
        </p>
      )}
    </div>
  );
}
