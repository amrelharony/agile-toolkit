"use client";

import { forwardRef, useRef, useState } from "react";
import { LockOpen, UserPlus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { AmrBeside } from "@/components/shared/amr-still";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  CANDIDATE_MAX,
  CANDIDATE_OUTCOME_LABEL,
  CANDIDATE_STATUS_LABEL,
  candidatesOf,
  candidatesOfRemovedRoles,
  countText,
  hasSubmittedScores,
  newCandidate,
  newCandidateId,
  validateCandidate,
  withCandidate,
  type CandidateDraft,
  type HiringCandidate,
} from "@/lib/hiring/candidates/model";
import { putBackCandidates, takeCandidates, writeCandidates } from "@/lib/hiring/candidates/store";
import { isLocked, unlockedPlan } from "@/lib/hiring/lock";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { HIRING_CANDIDATES_NOTICE } from "@/lib/site/hiring-disclosure";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { folderOf } from "../hiring-art";
import type { HiringHandle } from "../hiring-handle";
import { CandidateView } from "./candidate-view";
import { CompareTable } from "./compare-table";
import { RemovedRoles } from "./removed-roles";
import { undoRefused } from "./undo-refused";
import { useCandidates, useCandidatesReady } from "./use-candidates";

const nowIso = () => new Date().toISOString();
const focusSoon = (find: () => HTMLElement | null | undefined) =>
  setTimeout(() => find()?.focus(), 0);
const openButton = (id: string) =>
  document.querySelector<HTMLElement>(`[data-candidate-open="${id}"]`);

/** The line a locked plan with no submitted scorecard left shows beside Unlock. */
export const UNLOCK_LINE =
  "No candidate of this plan has a submitted scorecard now, so you can unlock it to change its competencies and questions.";

/** Why the example plan takes no candidates of your own. */
export const EXAMPLE_NO_CANDIDATES =
  "The example plan can't take candidates of your own. Start a plan for a real role to add them.";

/**
 * The Candidates tab: the notice on top (HIRING_CANDIDATES_NOTICE), then
 * the shown plan's candidates (Add a candidate by initials or a code,
 * never from the team list; each one opens to its scorecards and debrief),
 * Unlock while the plan is locked with no submitted scorecard left,
 * Compare, and "Candidates of a removed role". Loaded with next/dynamic
 * when the tab opens; the store and its expiry watcher load with the page.
 */
export function CandidatesTab({
  plan,
  plans,
  handle,
  expired,
  onScoringChange,
}: {
  plan: HiringPlan | null;
  plans: readonly HiringPlan[];
  handle: HiringHandle;
  /** How many candidates the 90 days removed since the page opened. */
  expired: number;
  /** Whether an open scorecard holds unsaved work, so the page asks before leaving it. */
  onScoringChange?: (unsaved: boolean) => void;
}) {
  const ready = useCandidatesReady();
  const all = useCandidates();
  const announce = useAnnounce();
  const [openId, setOpenId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const viewRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLHeadingElement>(null);
  const startRef = useRef<HTMLParagraphElement>(null);

  const mine = plan ? candidatesOf(all, plan.id) : [];
  const orphans = candidatesOfRemovedRoles(all, plans);
  const open = openId ? (mine.find((c) => c.id === openId) ?? null) : null;
  const locked = plan ? isLocked(plan) : false;
  const canUnlock =
    plan !== null && locked && unlockedPlan(plan, hasSubmittedScores(all, plan)) !== null;

  const removeOne = (c: HiringCandidate, focus: () => HTMLElement | null | undefined) => {
    const { problem: out, removed } = takeCandidates((x) => x.id === c.id);
    setProblem(out);
    if (out || removed.items.length === 0) return;
    // Removed above; the toast offers to put the candidate back.
    undoable({
      id: `hiring-candidate-${c.id}-${Date.now()}`,
      label: `Removed ${c.label}`,
      apply: () => {},
      revert: () => {
        const back = putBackCandidates(removed);
        // A submitted scorecard came back: the plan may have been unlocked meanwhile.
        if (back) undoRefused(c.label, back);
        else handle.relock([c.planId]);
      },
    });
    handle.log(c.planId, HIRING_KIT_ACTIONS.CANDIDATES_REMOVED, { count: 1, reason: "manual" });
    focusSoon(focus);
  };

  const unlock = () => {
    if (!plan) return;
    const lockedAt = plan.lockedAt;
    const out = handle.unlock(plan.id, hasSubmittedScores(all, plan));
    setProblem(out);
    if (out) return;
    undoable({
      id: `hiring-unlock-${plan.id}-${Date.now()}`,
      label: `Unlocked the plan for ${plan.role}`,
      apply: () => {},
      revert: () => {
        if (lockedAt) handle.write(plan.id, (p) => (isLocked(p) ? null : { ...p, lockedAt }));
      },
    });
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    announce(
      `Unlocked the plan for ${plan.role}. Its competencies and questions can change again.`
    );
    focusSoon(() => topRef.current);
  };

  return (
    <div className="min-w-0 space-y-5">
      <p className="rounded-lg border border-info/30 bg-info/10 px-4 py-3 text-sm text-text">
        {HIRING_CANDIDATES_NOTICE}
      </p>
      {expired > 0 && (
        <p className="text-sm text-sub">
          Removed {countText(expired, "candidate")} whose last change was more than 90 days ago.
        </p>
      )}
      {!ready ? (
        <p role="status" className="text-sm text-sub">
          Loading the candidates…
        </p>
      ) : plan && open ? (
        <CandidateView
          key={open.id}
          ref={viewRef}
          plan={plan}
          candidate={open}
          handle={handle}
          onScoringChange={onScoringChange}
          onBack={() => {
            setOpenId(null);
            focusSoon(() => openButton(open.id));
          }}
          onRemove={() => {
            const at = mine.findIndex((c) => c.id === open.id);
            const next = mine[at + 1] ?? mine[at - 1];
            setOpenId(null);
            // The last one: the code input, or on the example plan (which
            // has none) the list's heading.
            removeOne(open, () =>
              next ? openButton(next.id) : (inputRef.current ?? topRef.current)
            );
          }}
        />
      ) : (
        <>
          {plan ? (
            <section aria-labelledby="hiring-candidates-heading" className="min-w-0 space-y-4">
              <h3
                id="hiring-candidates-heading"
                ref={topRef}
                tabIndex={-1}
                className="font-display text-lg text-text outline-none"
              >
                Candidates for {plan.role}
              </h3>
              {canUnlock && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-text">
                  <p className="min-w-0 flex-1 basis-56">{UNLOCK_LINE}</p>
                  <Button type="button" size="sm" variant="outline" onClick={unlock}>
                    <LockOpen aria-hidden="true" />
                    Unlock the plan
                  </Button>
                </div>
              )}
              {isExampleId(plan.id) ? (
                <p className="text-sm text-sub">{EXAMPLE_NO_CANDIDATES}</p>
              ) : (
                <AddCandidate
                  ref={inputRef}
                  plan={plan}
                  others={mine}
                  onAdded={(c) => {
                    handle.log(plan.id, HIRING_KIT_ACTIONS.CANDIDATE_ADDED, { planId: plan.id });
                    announce(`Added ${c.label}.`);
                  }}
                />
              )}
              {plan.stages.length === 0 && (
                <p className="text-sm text-sub">
                  This plan has no interview stage yet. Add one on the Plan tab: each scorecard is
                  for a stage.
                </p>
              )}
              {mine.length === 0 ? (
                <AmrBeside picture={AMR_NOTHING_YET}>
                  <p className="text-sm text-sub">No candidate for this role yet.</p>
                </AmrBeside>
              ) : (
                <ul className="space-y-2" aria-label={`Candidates for ${plan.role}`}>
                  {mine.map((c) => (
                    <CandidateRow
                      key={c.id}
                      candidate={c}
                      onOpen={() => {
                        setProblem(null);
                        setOpenId(c.id);
                        focusSoon(() => viewRef.current);
                      }}
                    />
                  ))}
                </ul>
              )}
              <CompareTable plan={plan} candidates={mine} />
            </section>
          ) : (
            <p ref={startRef} tabIndex={-1} className="text-sm text-sub outline-none">
              Start a plan first: candidates are scored against a plan&apos;s stages and questions.
            </p>
          )}
          <RemovedRoles
            candidates={orphans}
            onRemove={(c) => {
              const at = orphans.findIndex((x) => x.id === c.id);
              const next = orphans[at + 1] ?? orphans[at - 1];
              removeOne(c, () =>
                next
                  ? document.querySelector<HTMLElement>(`[data-removed-role="${next.id}"]`)
                  : // The list empties: the plan's heading, or with no plan
                    // left the line that says to start one.
                    (topRef.current ?? startRef.current)
              );
            }}
          />
        </>
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </div>
  );
}

function CandidateRow({
  candidate: c,
  onOpen,
}: {
  candidate: HiringCandidate;
  onOpen: () => void;
}) {
  const submitted = c.scorecards.filter((s) => s.submittedAt).length;
  const where = c.decision
    ? ` · Decision: ${CANDIDATE_OUTCOME_LABEL[c.decision.outcome]}`
    : c.debriefOpenedAt
      ? " · Debrief open"
      : "";
  return (
    <li className="ink-box flex min-w-0 flex-wrap items-center gap-3 p-3">
      <InkArt drawing={folderOf(c)} still rich className="h-12 w-12 shrink-0" />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-medium text-text">{c.label}</p>
        <p className="text-xs text-sub">
          {CANDIDATE_STATUS_LABEL[c.status]} · {countText(c.scorecards.length, "scorecard")},{" "}
          {submitted} submitted{where}
        </p>
        <Tally
          shape="sheet"
          count={submitted}
          of={c.scorecards.length}
          limit={12}
          className="mt-1 flex"
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-candidate-open={c.id}
        aria-label={`Open ${c.label}`}
        onClick={onOpen}
      >
        Open
      </Button>
    </li>
  );
}

const AddCandidate = forwardRef<
  HTMLInputElement,
  {
    plan: HiringPlan;
    others: readonly HiringCandidate[];
    onAdded: (c: HiringCandidate) => void;
  }
>(function AddCandidate({ plan, others, onAdded }, ref) {
  const [problem, setProblem] = useState<string | null>(null);
  const form = useItemForm<CandidateDraft, { label: string }, "label">({
    initial: { label: "" },
    validate: (d) => validateCandidate(d, others),
    onSave: (values) => {
      const c = newCandidate(values.label, plan.id, newCandidateId(), nowIso());
      const out = writeCandidates((list) => withCandidate(list, c));
      setProblem(out);
      if (out) return;
      form.reset();
      onAdded(c);
    },
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  return (
    <ItemForm
      form={form}
      submitLabel="Add candidate"
      submitIcon={<UserPlus aria-hidden="true" />}
      className="rounded-lg border border-border bg-surface p-3"
    >
      <Field
        label="Candidate's code"
        hint="Use initials or a code, not a full name."
        error={errors.label}
        required
        className="min-w-0 sm:max-w-sm"
      >
        {(props) => (
          <Input
            {...props}
            ref={ref}
            value={draft.label}
            maxLength={CANDIDATE_MAX.label}
            autoComplete="off"
            placeholder="e.g. C-03"
            onChange={(e) => {
              setProblem(null);
              update({ label: e.target.value });
            }}
          />
        )}
      </Field>
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </ItemForm>
  );
});
