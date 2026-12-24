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
import { undoNote } from "@/lib/utils/undo-note";
import { sameStored } from "@/lib/utils/put-back";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { putBackList } from "@/lib/utils/put-back-list";
import { normalizeWorkflowDefinition, sameWorkflowContent } from "@/lib/kanban/workflow";

const storedDefinition = () =>
  (useWorkspaceStore.getState().workflowDefinitions ?? []).find(
    (d) => d.id === WORKFLOW_DEFINITION_ID
  ) ?? null;

/**
 * The definition `now` with one save taken back (`was` before it, `saved`
 * after): the policy, the meeting or the text it wrote reads as before, and
 * what was saved since stays. Its lists name their entries by stage, type,
 * class or version, not by an id. The service level goes back whole, and so
 * does the target mix, or a half of each would make a promise nobody set.
 */
function takeSaveBack(
  now: WorkflowDefinition,
  was: WorkflowDefinition,
  saved: WorkflowDefinition
): WorkflowDefinition {
  if (sameStored(now, saved)) return was;
  const list = <T>(
    of: (d: WorkflowDefinition) => readonly T[] | undefined,
    keyOf: (item: T) => string
  ) => putBackList(of(now) ?? [], of(was) ?? [], of(saved) ?? [], keyOf);
  const mix = (d: WorkflowDefinition) => (d.workTypes ?? []).map((t) => [t.type, t.targetPct]);
  return normalizeWorkflowDefinition({
    ...putBackDoc(now, was, saved),
    policies: list(
      (d) => d.policies,
      (p) => p.stage
    ),
    classPolicies: list(
      (d) => d.classPolicies,
      (p) => p.class
    ),
    workTypes: sameStored(mix(now), mix(saved))
      ? list(
          (d) => d.workTypes,
          (t) => t.type
        )
      : now.workTypes,
    cadences: list(
      (d) => d.cadences,
      (c) => c.id
    ),
    versions: list(
      (d) => d.versions,
      (v) => String(v.version)
    ),
    sle: sameStored(now.sle, saved.sle) ? was.sle : now.sle,
  });
}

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

export function useWorkflow(): WorkflowController {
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
      label: string | null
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
      if (label === null) {
        upsert(next);
        return next;
      }
      let saved: WorkflowDefinition | null = null;
      undoable({
        label,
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
            const back = takeSaveBack(now, before, saved ?? next);
            if (sameWorkflowContent(back, now)) {
              undoNote("Not undone: the definition changed again since.");
            } else ws.upsertWorkflowDefinition(back);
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
      save: (build, label) => write(build, label),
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
