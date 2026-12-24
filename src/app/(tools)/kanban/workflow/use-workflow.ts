"use client";

/**
 * The Definition of Workflow on screen: the team's stored one, or an
 * example held in memory while it is open (nothing of it is saved). Every
 * write reads the stored definition at the moment it writes, never a
 * render's copy.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { WORKFLOW_DEFINITION_ID, type WorkflowDefinition } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { keptNote, undoNote } from "@/lib/utils/undo-note";
import type { takeSaveBack } from "@/lib/kanban/workflow-undo";

const storedDefinition = () =>
  (useWorkspaceStore.getState().workflowDefinitions ?? []).find(
    (d) => d.id === WORKFLOW_DEFINITION_ID
  ) ?? null;

export interface WorkflowController {
  /** The definition on screen: the example while it is open, else the team's (null for none). */
  def: WorkflowDefinition | null;
  /** The example is open: writes stay in memory, nothing is logged. */
  example: boolean;
  /** The definition as it is right now (fresh, not a render's copy). */
  current: () => WorkflowDefinition | null;
  /** Save `build(current)` with Undo (`label` names it). Returns what was saved, or null for no change. */
  save: (
    build: (current: WorkflowDefinition | null) => WorkflowDefinition | null,
    label: string
  ) => WorkflowDefinition | null;
  /** Save without a toast (a STATIK note): it destroys nothing. */
  saveQuietly: (
    build: (current: WorkflowDefinition | null) => WorkflowDefinition | null
  ) => WorkflowDefinition | null;
  openExample: (def: WorkflowDefinition) => void;
  closeExample: () => void;
}

/**
 * The controller as the board holds it: whoever saves brings what its Undo
 * runs, so the board doesn't load it (workflow-section does).
 */
export interface WorkflowStore extends Omit<WorkflowController, "save"> {
  save: (
    build: (current: WorkflowDefinition | null) => WorkflowDefinition | null,
    label: string,
    takeBack: typeof takeSaveBack
  ) => WorkflowDefinition | null;
}

export function useWorkflow(): WorkflowStore {
  const stored =
    useWorkspaceStore((s) =>
      (s.workflowDefinitions ?? []).find((d) => d.id === WORKFLOW_DEFINITION_ID)
    ) ?? null;
  const [example, setExample] = useState<WorkflowDefinition | null>(null);
  // Writes read the example as it is now, not as a render saw it.
  const exampleRef = useRef<WorkflowDefinition | null>(null);
  exampleRef.current = example;

  const current = useCallback(() => exampleRef.current ?? storedDefinition(), []);

  const write = useCallback(
    (
      build: (cur: WorkflowDefinition | null) => WorkflowDefinition | null,
      undo: { label: string; takeBack: typeof takeSaveBack } | null
    ): WorkflowDefinition | null => {
      if (exampleRef.current) {
        const next = build(exampleRef.current);
        if (!next || next === exampleRef.current) return null;
        exampleRef.current = next;
        setExample(next);
        return next;
      }
      const before = storedDefinition();
      const next = build(before);
      if (!next || next === before) return null;
      const upsert = useWorkspaceStore.getState().upsertWorkflowDefinition;
      if (!undo) {
        upsert(next);
        return next;
      }
      let saved: WorkflowDefinition | null = null;
      undoable({
        label: undo.label,
        apply: () => {
          upsert(next);
          saved = storedDefinition();
        },
        // Only what this save wrote goes back: a later save (another toast) stays.
        revert: () => {
          const ws = useWorkspaceStore.getState();
          const now = storedDefinition();
          if (!now) return;
          if (before) {
            const { back, kept } = undo.takeBack(now, before, saved ?? next);
            if (back !== now) ws.upsertWorkflowDefinition(back);
            if (kept && back === now) undoNote("Not undone: the definition changed again since.");
            else if (kept) keptNote("the definition")();
          } else if (stillSaved(now, saved ?? next, "the definition")) {
            ws.removeWorkflowDefinition(WORKFLOW_DEFINITION_ID);
          }
        },
      });
      return next;
    },
    []
  );

  return useMemo(
    () => ({
      def: example ?? stored,
      example: example !== null,
      current,
      save: (build, label, takeBack) => write(build, { label, takeBack }),
      saveQuietly: (build) => write(build, null),
      openExample: (def) => {
        exampleRef.current = def;
        setExample(def);
      },
      closeExample: () => {
        exampleRef.current = null;
        setExample(null);
      },
    }),
    [example, stored, current, write]
  );
}
