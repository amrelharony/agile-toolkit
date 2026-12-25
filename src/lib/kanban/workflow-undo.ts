/**
 * What an Undo in Kanban's "How we work" gives back. Kept out of
 * use-workflow, which the board loads first: this reads the definition's
 * engine (./workflow), and only the card that saves needs it.
 */

import type { WorkflowDefinition } from "@/lib/stores/workspace-types";
import { changedAgain, sameStored } from "@/lib/utils/put-back";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { putBackList } from "@/lib/utils/put-back-list";
import { normalizeWorkflowDefinition, sameWorkflowContent } from "./workflow";

/** The definition without what `takeSaveBack` puts back in its own way. */
function ownFields(d: WorkflowDefinition): WorkflowDefinition {
  const { policies, classPolicies, workTypes, cadences, versions, sle, ...own } = d;
  void [policies, classPolicies, workTypes, cadences, versions, sle];
  return own;
}

/**
 * The definition `now` with one save taken back (`was` before it, `saved`
 * after): the policy, the meeting or the text it wrote reads as before, and
 * what was saved since stays. Its lists name their entries by stage, type,
 * class or version, not by an id. The service level goes back whole, and so
 * does the target mix, or a half of each would make a promise nobody set.
 * `kept`: a part this save wrote was saved again since, and stays. `now`
 * itself comes back when nothing went back.
 */
export function takeSaveBack(
  now: WorkflowDefinition,
  was: WorkflowDefinition,
  saved: WorkflowDefinition
): { back: WorkflowDefinition; kept: boolean } {
  if (sameStored(now, saved)) return { back: was, kept: false };
  let kept = false;
  const onKept = () => {
    kept = true;
  };
  const list = <T>(
    of: (d: WorkflowDefinition) => readonly T[] | undefined,
    keyOf: (item: T) => string
  ) => putBackList(of(now) ?? [], of(was) ?? [], of(saved) ?? [], keyOf, onKept);
  const mix = (d: WorkflowDefinition) => (d.workTypes ?? []).map((t) => [t.type, t.targetPct]);
  if (
    changedAgain("workTypes", mix(now), mix(was), mix(saved)) ||
    changedAgain("sle", now.sle, was.sle, saved.sle)
  ) {
    onKept();
  }
  const back = normalizeWorkflowDefinition({
    ...putBackDoc(ownFields(now), ownFields(was), ownFields(saved), onKept),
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
  return { back: sameWorkflowContent(back, now) ? now : back, kept };
}
