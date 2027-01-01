"use client";

import { useId, useState, useRef, useMemo } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { updateSprint } from "@/lib/sprints/store";
import type { Okr, SprintGoal, Story } from "@/lib/stores/workspace-types";
import { motion, AnimatePresence } from "framer-motion";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { generateSprintGoalPrompts } from "@/lib/ai-prompts/sprint-goal";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { SPRINT_GOAL_ACTIONS } from "@/lib/history/event-actions";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { selectEvents } from "@/lib/history/selectors";
import { useHistoryStore } from "@/lib/history/history-store";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import {
  ChevronRight,
  ChevronLeft,
  Target,
  CheckCircle2,
  Lightbulb,
  BarChart3,
} from "lucide-react";
import { listAnd } from "@/lib/charts/chart-text";
import { AMR_NO_GOAL } from "@/lib/mascot/pictures/no-goal";
import { EXAMPLE_OKR_ID, buildExample, buildExampleOkr, withoutExample } from "./example";
import { toMarkdown } from "./markdown";
import { GOAL_LABELS, goalSmart, smartMissing, validateSmart } from "./smart";
import { GOAL_TIPS, SmartBadges } from "./smart-badges";
import {
  DRAFT_GOAL_ID,
  GOAL_MAX_CHARS,
  cleanGoal,
  draftForSprint,
  draftHome,
  goalConflict,
  goalDocId,
  hasContent,
  isExampleGoal,
  normalizeGoal,
  sprintGoalPatch,
  sprintHasOwnGoal,
  usableDraft,
  viewGoal,
} from "./doc";
import { focusSoon } from "./focus";
import {
  krProgressText,
  okrMeasuredPercent,
  okrProgressLabel,
  resolveLinkedOkrs,
  toggleOkrLink,
} from "./okr-links";
import { goalVerdict } from "./verdict";
import {
  GOAL_OUTCOME_LABEL,
  outcomeMoment,
  withOutcome,
  withoutOutcome,
  type OutcomeValues,
} from "./outcome";
import { CriteriaStep } from "./criteria-step";
import { OkrStep } from "./okr-step";
import { OutcomeCard } from "./outcome-card";
import { GoalConflictBanner, GoalNextStep, GoalScope } from "./goal-scope";
import { ProductGoalLine, useActiveProductGoal } from "@/components/product-goal/product-goal-line";
import { objectiveNamesGoal, objectiveServingGoal } from "@/lib/product-goal/model";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useTypedDraft } from "@/hooks/use-typed-draft";

// ─── Constants ──────────────────────────────────────────────────────────────

const STEPS = ["objective", "goal", "criteria", "results"] as const;
type Step = (typeof STEPS)[number];

const STEP_LABELS: Record<Step, string> = {
  objective: "Business Objective",
  goal: "Sprint Goal",
  criteria: "Acceptance Criteria",
  results: "Key Results",
};

/**
 * What a step tab shows, under its icon, where the bar is too narrow for the
 * four full labels: a phone, and the card beside the preview at 1024 px. Each is a word of the full label, which stays the
 * tab's name (`aria-label`), so what a voice user sees is what they can say.
 */
const SHORT_STEP_LABELS: Record<Step, string> = {
  objective: "Objective",
  goal: "Goal",
  criteria: "Criteria",
  results: "Results",
};

const STEP_ICONS: Record<Step, React.ReactNode> = {
  objective: <Target className="w-4 h-4" />,
  goal: <Lightbulb className="w-4 h-4" />,
  criteria: <CheckCircle2 className="w-4 h-4" />,
  results: <BarChart3 className="w-4 h-4" />,
};

const TIPS = [
  'Start with a verb: "Deliver...", "Enable...", "Validate..."',
  "Focus on the outcome, not the tasks",
  "Make it achievable within a single sprint",
  "Ensure the whole team can rally behind it",
  "Avoid listing multiple unrelated goals",
];

const NO_GOALS: SprintGoal[] = [];
const NO_OKRS: Okr[] = [];
const NO_STORIES: Story[] = [];

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * What discarding a goal throws away, for the confirm: "The draft's goal
 * statement, objective and 2 acceptance criteria are deleted."
 */
function discardSummary(doc: SprintGoal): string {
  const criteria = doc.criteria.filter((c) => c.text.trim()).length;
  const okrs = doc.okrIds?.length ?? 0;
  const notes = doc.keyResults.filter((kr) => kr.trim()).length;
  const count = (n: number, one: string, many: string) =>
    n > 0 ? `${n} ${n === 1 ? one : many}` : "";
  const parts = [
    doc.goal.trim() ? "goal statement" : "",
    doc.businessObjective.trim() ? "objective" : "",
    count(criteria, "acceptance criterion", "acceptance criteria"),
    count(okrs, "linked OKR", "linked OKRs"),
    count(notes, "key-result note", "key-result notes"),
  ].filter(Boolean);
  if (parts.length === 0) return "The draft is deleted.";
  const plural = parts.length > 1 || [criteria, okrs, notes].some((n) => n > 1);
  return `The draft's ${listAnd(parts)} ${plural ? "are" : "is"} deleted.`;
}

/**
 * The goal statement and its count. The text is saved on leaving the box, so
 * the count follows the typing itself, and it sits under the box, where a
 * long goal's last line can't run beneath it.
 */
function GoalStatementField({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (goal: string) => void;
}) {
  const [draft, setDraft] = useTypedDraft(value);
  return (
    <div>
      <Textarea
        aria-label="Sprint goal"
        placeholder="e.g., Deliver a self-service onboarding flow that allows new users to complete setup within 3 minutes..."
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onCommit(draft);
        }}
        maxLength={GOAL_MAX_CHARS}
        className="min-h-[120px] bg-card border-border text-text placeholder:text-sub focus:border-accent-cyan/50 focus:ring-accent-cyan/20"
      />
      <p
        className={`mt-1 text-right text-xs ${
          draft.length > GOAL_MAX_CHARS * 0.9 ? "text-danger" : "text-sub"
        }`}
      >
        {draft.length}/{GOAL_MAX_CHARS}
      </p>
    </div>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────

export function SprintGoalClient() {
  // `activeStep` and the draft toggle are transient UI; the goal itself is a
  // synced workspace document per sprint (./doc.ts), so agent writes and
  // other tabs round-trip into the wizard.
  const [activeStep, setActiveStep] = useState<Step>("objective");
  const [inDraft, setInDraft] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // Where focus goes after a banner action removes the button pressed: the
  // verdict, which says what the goal looks like now.
  const verdictRef = useRef<HTMLParagraphElement>(null);
  const focusVerdict = () => focusSoon(() => verdictRef.current);

  const docs = useWorkspaceStore((s) => s.sprintGoals) ?? NO_GOALS;
  const workspaceOkrs = useWorkspaceStore((s) => s.okrs) ?? NO_OKRS;
  const stories = useWorkspaceStore((s) => s.stories) ?? NO_STORIES;
  const upsertSprintGoal = useWorkspaceStore((s) => s.upsertSprintGoal);
  const removeSprintGoal = useWorkspaceStore((s) => s.removeSprintGoal);
  const { log } = useHistoryLogger("sprint-goal");

  // The shared sprint choice (Sprint Planning, the cockpit and the charts
  // open on the same one). The goal on screen is that sprint's, unless the
  // user opened the draft.
  const { sprints, selected, select } = useSelectedSprint();
  const sprint = inDraft ? undefined : selected;
  const view = useMemo(() => viewGoal(docs, sprint), [docs, sprint]);
  const cur = view.doc;
  const draft = useMemo(() => usableDraft(docs), [docs]);
  // Where "Use it for" moves the draft: the sprint whose goal already says
  // the draft's (the old tool copied it there), else the chosen one. When
  // that sprint has a goal of its own, on its document or only on the
  // sprint, the move asks first.
  const draftTarget = (draft ? draftHome(draft, sprints) : undefined) ?? selected;
  const targetHasGoal = Boolean(draftTarget && sprintHasOwnGoal(docs, draftTarget, draft));
  const conflict = goalConflict(view, sprint);

  const { businessObjective, criteria, keyResults } = cur;
  const sprintGoal = cur.goal;
  const showsExample = isExampleGoal(cur);
  const isEmpty = !hasContent(cur);

  // "Did we meet the sprint goal?" belongs to a sprint, never the draft,
  // and it isn't the example's: while the example is loaded the sprint's
  // answer stays stored but out of the verdict and the exports.
  const moment = sprint ? outcomeMoment(sprint) : null;
  const outcome = sprint && !showsExample ? cur.outcome : undefined;
  const reported = useMemo(() => (outcome ? cur : withoutOutcome(cur)), [cur, outcome]);

  // The example's OKR is shown, read-only, while any of the example is
  // loaded (unticking it mustn't make the row vanish); it is never written
  // into the workspace's OKRs.
  const okrs = useMemo(
    () =>
      showsExample || (cur.okrIds ?? []).includes(EXAMPLE_OKR_ID)
        ? [buildExampleOkr(), ...workspaceOkrs]
        : workspaceOkrs,
    [showsExample, cur.okrIds, workspaceOkrs]
  );
  const linkedOkrs = useMemo(() => resolveLinkedOkrs(cur.okrIds, okrs).linked, [cur.okrIds, okrs]);

  // ── Writes ──────────────────────────────────────────────────────────────

  /**
   * The goal as it stands in the store right now (or as it would start, for
   * a sprint without a document), so two quick edits never overwrite each
   * other with a stale render's copy.
   */
  function freshDoc(): SprintGoal {
    const ws = useWorkspaceStore.getState();
    const s = sprint ? (ws.sprints.find((x) => x.id === sprint.id) ?? sprint) : undefined;
    return viewGoal(ws.sprintGoals ?? [], s).doc;
  }

  function updateDoc(change: (doc: SprintGoal) => SprintGoal): SprintGoal {
    const next = change(freshDoc());
    upsertSprintGoal(next);
    return next;
  }

  /**
   * Write the goal statement onto the sprint, so Sprint Planning, the
   * cockpit and the charts show it. Never for the draft or the example.
   */
  function mirrorToSprint(doc: SprintGoal) {
    if (!sprint || isExampleGoal(doc)) return;
    const current = useWorkspaceStore.getState().sprints.find((s) => s.id === sprint.id);
    const patch = current && sprintGoalPatch(current, doc.goal);
    if (patch) updateSprint(sprint.id, patch);
  }

  const setBusinessObjective = (v: string) => updateDoc((d) => ({ ...d, businessObjective: v }));

  // The team's Product Goal, read only: the objective can name the part of it
  // this sprint serves, as text (no field of its own).
  const productGoal = useActiveProductGoal();
  const objectiveId = useId();
  const announce = useAnnounce();
  const serveProductGoal = () => {
    if (!productGoal) return;
    const before = freshDoc().businessObjective;
    const next = objectiveServingGoal(before, productGoal);
    if (next !== before) setBusinessObjective(next);
    // The button goes once the goal is named: the person carries on typing
    // in the objective, at the end of the line it added.
    announce("Added a line naming the Product Goal. Say how this sprint moves it.");
    requestAnimationFrame(() => {
      const field = document.getElementById(objectiveId);
      if (!(field instanceof HTMLTextAreaElement)) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    });
  };
  const setGoalStatement = (v: string) =>
    mirrorToSprint(updateDoc((d) => ({ ...d, goal: v.slice(0, GOAL_MAX_CHARS) })));

  // ── Sprint vs draft ─────────────────────────────────────────────────────

  const chooseSprint = (id: string) => {
    setInDraft(false);
    select(id);
  };

  /**
   * Move the draft onto its sprint. The sprint's goal is filled in when it
   * was empty or in step with this tool; one written elsewhere stays until
   * the user picks (the conflict banner shows both).
   */
  function moveDraftToSprint() {
    if (!draftTarget || !draft) return;
    const target = draftTarget;
    const ws = useWorkspaceStore.getState();
    const prevDoc = (ws.sprintGoals ?? []).find((d) => d.id === goalDocId(target.id));
    const prevSprintGoal = ws.sprints.find((s) => s.id === target.id)?.goal;
    // Undo restores the draft exactly as it was stored, not the tidied copy.
    const storedDraft = (ws.sprintGoals ?? []).find((d) => d.id === DRAFT_GOAL_ID) ?? draft;
    const inStep =
      !cleanGoal(prevSprintGoal) ||
      (prevDoc !== undefined && cleanGoal(prevDoc.goal) === cleanGoal(prevSprintGoal));
    // The sprint's answer to "Did we meet the sprint goal?" is about the
    // sprint, not the draft, so a draft replacing its goal keeps it.
    const prevOutcome = prevDoc ? normalizeGoal(prevDoc).outcome : undefined;
    const moved = withoutOutcome(draftForSprint(draft, target.id), prevOutcome);
    // Only the user's own goal statement reaches the sprint: a draft that
    // still holds the example keeps it on the document, behind its notice,
    // and a blank one never clears the sprint's.
    const ownGoal = withoutExample(moved).goal;
    const patch =
      inStep && cleanGoal(ownGoal) ? sprintGoalPatch({ goal: prevSprintGoal }, ownGoal) : null;
    const elsewhere = target.id !== selected?.id;
    let saved: SprintGoal | undefined = moved;
    undoable({
      label: `Moved the draft to ${target.name}`,
      apply: () => {
        upsertSprintGoal(moved);
        saved = (useWorkspaceStore.getState().sprintGoals ?? []).find((d) => d.id === moved.id);
        removeSprintGoal(DRAFT_GOAL_ID);
        if (patch) updateSprint(target.id, patch);
        setInDraft(false);
        // Show where it went when that isn't the sprint on screen.
        if (elsewhere) select(target.id);
      },
      revert: () => {
        // The goal worded again on the sprint since, or a new draft, stays.
        const docs = useWorkspaceStore.getState().sprintGoals ?? [];
        const now = docs.find((d) => d.id === moved.id);
        const draftNow = docs.find((d) => d.id === DRAFT_GOAL_ID);
        if (!stillSaved(now, saved, `the goal of ${target.name}`)) return;
        if (!stillSaved(draftNow, undefined, "the draft")) return;
        upsertSprintGoal(storedDraft);
        if (prevDoc) upsertSprintGoal(prevDoc);
        else removeSprintGoal(moved.id);
        const onSprint = useWorkspaceStore.getState().sprints.find((s) => s.id === target.id)?.goal;
        if (patch && stillSaved(onSprint, patch.goal, `${target.name}'s goal`)) {
          updateSprint(target.id, { goal: prevSprintGoal });
        }
      },
    });
    focusVerdict();
  }

  const adoptDraft = () => {
    // Replacing a sprint's own goal asks first; filling an empty one doesn't.
    if (targetHasGoal) setConfirmReplace(true);
    else moveDraftToSprint();
  };

  function discardDraft() {
    const stored = docs.find((d) => d.id === DRAFT_GOAL_ID);
    if (!stored) return;
    undoable({
      label: "Discarded the draft",
      apply: () => {
        removeSprintGoal(DRAFT_GOAL_ID);
        setInDraft(false);
      },
      revert: () => upsertSprintGoal(stored),
    });
    focusVerdict();
  }

  // ── Conflict with Sprint.goal ───────────────────────────────────────────

  function takeSprintGoal() {
    if (!sprint) return;
    const target = sprint;
    const before = freshDoc().goal;
    const full = cleanGoal(target.goal);
    const onSprint = full.slice(0, GOAL_MAX_CHARS).trimEnd();
    // A goal over the limit (agents can write any length) is cut on the
    // sprint too, or the two would still disagree afterwards.
    const cut = onSprint !== full;
    undoable({
      label: cut
        ? `Using ${target.name}'s goal, cut to ${GOAL_MAX_CHARS} characters`
        : `Using ${target.name}'s goal`,
      apply: () => {
        updateDoc((d) => ({ ...d, goal: onSprint }));
        if (cut) updateSprint(target.id, { goal: onSprint });
      },
      revert: () => {
        if (!stillSaved(freshDoc().goal, onSprint, "the goal")) return;
        updateDoc((d) => ({ ...d, goal: before }));
        if (cut) updateSprint(target.id, { goal: target.goal });
      },
    });
    focusVerdict();
  }

  function setGoalOnSprint() {
    if (!sprint) return;
    const target = sprint;
    const before = target.goal;
    const goal = cur.goal.trim();
    undoable({
      label: `Goal set on ${target.name}`,
      apply: () => updateSprint(target.id, { goal: goal || undefined }),
      revert: () => {
        const now = useWorkspaceStore.getState().sprints.find((s) => s.id === target.id);
        if (now && stillSaved(now.goal, goal || undefined, `${target.name}'s goal`, before)) {
          updateSprint(target.id, { goal: before });
        }
      },
    });
    focusVerdict();
  }

  // ── Goal met? ───────────────────────────────────────────────────────────

  // The answer is written onto the sprint's goal document like any other
  // edit (so a sprint without one gets it, goal statement included), and
  // never onto the draft or while the example is loaded.
  function saveOutcome(values: OutcomeValues) {
    if (!sprint || showsExample) return;
    const target = sprint;
    const before = freshDoc().outcome;
    const apply = () => updateDoc((d) => withOutcome(d, values));
    if (!before) {
      apply();
      return;
    }
    let saved: SprintGoal["outcome"];
    // Changing an answer throws the earlier one (and its note) away.
    undoable({
      label: `Changed ${target.name}'s answer to “${GOAL_OUTCOME_LABEL[values.met]}”`,
      apply: () => {
        apply();
        saved = freshDoc().outcome;
      },
      revert: () => {
        if (!stillSaved(freshDoc().outcome, saved, `${target.name}'s answer`, before)) return;
        updateDoc((d) => withoutOutcome(d, before));
      },
    });
  }

  function clearOutcome() {
    if (!sprint) return;
    const target = sprint;
    const before = freshDoc().outcome;
    if (!before) return;
    undoable({
      label: `Cleared ${target.name}'s answer to “Did we meet the sprint goal?”`,
      apply: () => updateDoc((d) => withoutOutcome(d)),
      revert: () => {
        // Answered again since: that answer stays.
        if (!stillSaved(freshDoc().outcome, undefined, `${target.name}'s answer`, before)) return;
        updateDoc((d) => withoutOutcome(d, before));
      },
    });
    focusVerdict();
  }

  // ── Example ─────────────────────────────────────────────────────────────

  // Written like any edit but never logged, and never mirrored onto the
  // sprint: loading an example isn't the user's own goal.
  const loadExample = () => updateDoc((d) => ({ ...d, ...buildExample() }));
  const clearExample = () => {
    updateDoc(withoutExample);
    focusAfterClearingExample();
  };

  // ── Navigation ──────────────────────────────────────────────────────────

  // Track whether we've already logged a GOAL_SAVED milestone for this
  // session of edits. Reset whenever the user mutates the goal/objective so
  // saving a *changed* goal logs a fresh milestone, but ping-ponging back
  // and forth across the final step doesn't.
  const goalSavedSnapshotRef = useRef<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const currentIndex = STEPS.indexOf(activeStep);

  const goNext = () => {
    if (currentIndex >= STEPS.length - 1) return;
    const next = STEPS[currentIndex + 1];
    setActiveStep(next);
    if (next !== STEPS[STEPS.length - 1]) return;
    // Compute a content hash so re-entering the final step without changes
    // doesn't refire the milestone.
    const contentKey = JSON.stringify({
      id: cur.id,
      businessObjective,
      sprintGoal,
      criteria: criteria.map((c) => c.text),
      keyResults,
      okrIds: cur.okrIds,
    });
    if (goalSavedSnapshotRef.current === contentKey || showsExample) return;
    goalSavedSnapshotRef.current = contentKey;
    log(SPRINT_GOAL_ACTIONS.GOAL_SAVED, {
      objective: businessObjective,
      goal: sprintGoal,
      criteriaCount: criteria.length,
      sprintId: sprint?.id,
    });
  };

  const goPrev = () => {
    if (currentIndex > 0) setActiveStep(STEPS[currentIndex - 1]);
  };

  // ── Criteria ────────────────────────────────────────────────────────────

  const addCriterion = (text: string) => {
    updateDoc((d) => ({
      ...d,
      criteria: [...d.criteria, { id: crypto.randomUUID(), text, relevantChecked: false }],
    }));
    log(SPRINT_GOAL_ACTIONS.CRITERION_ADDED, {});
  };

  const removeCriterion = (id: string) => {
    const index = criteria.findIndex((c) => c.id === id);
    if (index === -1) return;
    const criterion = criteria[index];
    undoable({
      label: criterion.text.trim()
        ? `Deleted “${shortName(criterion.text)}”`
        : `Deleted acceptance criterion ${index + 1}`,
      apply: () => {
        updateDoc((d) => ({ ...d, criteria: d.criteria.filter((c) => c.id !== id) }));
        log(SPRINT_GOAL_ACTIONS.CRITERION_REMOVED, { criterionId: id });
      },
      revert: () =>
        updateDoc((d) => {
          if (d.criteria.some((c) => c.id === id)) return d;
          const next = [...d.criteria];
          next.splice(Math.min(index, next.length), 0, criterion);
          return { ...d, criteria: next };
        }),
    });
  };

  const updateCriterionText = (id: string, text: string) =>
    updateDoc((d) => ({
      ...d,
      criteria: d.criteria.map((c) => (c.id === id ? { ...c, text } : c)),
    }));

  const toggleRelevant = (id: string) =>
    updateDoc((d) => ({
      ...d,
      criteria: d.criteria.map((c) =>
        c.id === id ? { ...c, relevantChecked: !c.relevantChecked } : c
      ),
    }));

  // ── Key results: linked OKRs and legacy notes ───────────────────────────

  const toggleOkr = (okrId: string) =>
    updateDoc((d) => ({ ...d, okrIds: toggleOkrLink(d.okrIds, okrId) }));

  const unlinkOkrs = (ids: string[]) =>
    updateDoc((d) => ({ ...d, okrIds: (d.okrIds ?? []).filter((id) => !ids.includes(id)) }));

  const updateNote = (index: number, value: string) =>
    updateDoc((d) => ({
      ...d,
      keyResults: d.keyResults.map((kr, i) => (i === index ? value : kr)),
    }));

  // Notes are plain strings with no id, so Undo puts the text back at the
  // index it was removed from.
  const removeNote = (index: number) => {
    if (index >= keyResults.length) return;
    const kr = keyResults[index];
    undoable({
      label: kr.trim() ? `Deleted “${shortName(kr)}”` : `Deleted key-result note ${index + 1}`,
      apply: () =>
        updateDoc((d) => ({ ...d, keyResults: d.keyResults.filter((_, i) => i !== index) })),
      revert: () =>
        updateDoc((d) => {
          const next = [...d.keyResults];
          next.splice(Math.min(index, next.length), 0, kr);
          return { ...d, keyResults: next };
        }),
    });
  };

  // ── Export data ─────────────────────────────────────────────────────────

  const notes = useMemo(() => keyResults.filter((kr) => kr.trim()), [keyResults]);
  // A criterion emptied in place stays in the list to be written again, but
  // no export numbers a blank line (the preview and the Markdown skip it too).
  const written = useMemo(() => criteria.filter((c) => c.text.trim()), [criteria]);
  // What the clipboard and the AI prompts list as key results: the linked
  // OKRs' key results as they stand, then any notes.
  const krLines = useMemo(
    () => [
      ...linkedOkrs.flatMap((o) => o.keyResults.map((kr) => `${kr.title} (${krProgressText(kr)})`)),
      ...notes,
    ],
    [linkedOkrs, notes]
  );

  const clipboardText = useMemo(
    () =>
      [
        ...(sprint ? [`SPRINT: ${sprint.name}`] : []),
        `BUSINESS OBJECTIVE: ${businessObjective}`,
        `SPRINT GOAL: ${sprintGoal}`,
        `ACCEPTANCE CRITERIA:`,
        ...written.map((c, i) => `${i + 1}. ${c.text}`),
        `KEY RESULTS:`,
        ...krLines.map((kr) => `- ${kr}`),
        ...(outcome
          ? [
              `GOAL MET: ${GOAL_OUTCOME_LABEL[outcome.met]}${outcome.note ? ` (${outcome.note})` : ""}`,
            ]
          : []),
      ].join("\n"),
    [sprint, businessObjective, sprintGoal, written, krLines, outcome]
  );

  const markdown = useMemo(
    () =>
      toMarkdown(reported, new Date(), {
        sprint,
        okrs,
        productGoal: showsExample ? undefined : productGoal?.statement,
      }),
    [reported, sprint, okrs, productGoal, showsExample]
  );

  const jsonData = useMemo(
    () => ({
      sprint: sprint ? { id: sprint.id, name: sprint.name } : null,
      businessObjective,
      sprintGoal,
      goalSmart: goalSmart(cur, sprint),
      acceptanceCriteria: written.map((c) => ({ text: c.text, smart: validateSmart(c) })),
      linkedOkrs: linkedOkrs.map((o) => ({
        id: o.id,
        objective: o.objective,
        quarter: o.quarter,
        // null while it has no key result: not measured yet, never 0%.
        progressPct: okrMeasuredPercent(o),
      })),
      keyResultNotes: notes,
      goalOutcome: outcome ?? null,
    }),
    [cur, sprint, businessObjective, sprintGoal, written, linkedOkrs, notes, outcome]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: "Sprint Goal Builder",
      prompts: generateSprintGoalPrompts({
        businessObjective,
        sprintGoal,
        criteria: written.map((c) => ({ text: c.text, smartRelevant: c.relevantChecked })),
        keyResults: krLines,
      }),
    }),
    [businessObjective, sprintGoal, written, krLines]
  );

  // ── Cross-tool signal: recent sprint additions in velocity tool ─────────
  // Surface a tiny callout when at least one sprint was added in the last
  // 14 days — prompts the user to revisit the latest sprint's goal.
  const events = useHistoryStore((s) => s.events);
  const recentSprintAdds = useMemo(
    () =>
      selectEvents({
        toolId: "velocity",
        action: "sprint_added",
        sinceDays: 14,
        limit: 5,
      }),
    // `events` is the trigger: selectEvents reads the history store itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events]
  );

  const goalCheck = goalSmart(cur, sprint);
  const goalMissing = smartMissing(goalCheck, GOAL_LABELS);
  const plannedStories = sprint ? stories.filter((s) => s.sprintId === sprint.id).length : 0;

  // ── Transition wrapper ──────────────────────────────────────────────────

  const tabMotion = {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -20 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    transition: { duration: 0.2, ease: "easeOut" } as any,
  };

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <ToolPageWrapper
      toolId="sprint-goal"
      title="Sprint Goal Builder"
      description="Craft focused, SMART sprint goals with acceptance criteria and measurable key results."
      category="Sprint Planning & Estimation"
      nextStep={{ preview: showsExample }}
    >
      {showsExample && <ExampleNotice onClear={clearExample} />}
      {recentSprintAdds.length >= 1 && (
        <CalloutAlert tone="info" className="mb-3">
          {recentSprintAdds.length} sprint{recentSprintAdds.length === 1 ? " was" : "s were"} logged
          in the last 14 days — review the latest sprint&apos;s goal performance.
        </CalloutAlert>
      )}
      <GoalScope
        sprints={sprints}
        selected={selected}
        inDraft={inDraft}
        draftTarget={draftTarget}
        targetHasGoal={targetHasGoal}
        draft={draft}
        onSelect={chooseSprint}
        onOpenDraft={() => {
          setInDraft(true);
          focusVerdict();
        }}
        onCloseDraft={() => {
          setInDraft(false);
          focusVerdict();
        }}
        onUseDraft={adoptDraft}
        onDiscardDraft={() => setConfirmDiscard(true)}
      />
      {sprint && conflict && (
        <GoalConflictBanner
          sprint={sprint}
          conflict={conflict}
          onUseSprintGoal={takeSprintGoal}
          onSetOnSprint={setGoalOnSprint}
        />
      )}
      {draftTarget && (
        <ConfirmDialog
          open={confirmReplace}
          onOpenChange={setConfirmReplace}
          title={`Replace ${draftTarget.name}'s goal with the draft?`}
          description="Its objective, criteria and linked OKRs are replaced by the draft's. You can undo this right after."
          confirmLabel="Replace goal"
          onConfirm={moveDraftToSprint}
        />
      )}
      {draft && (
        <ConfirmDialog
          open={confirmDiscard}
          onOpenChange={setConfirmDiscard}
          title="Discard the draft goal?"
          description={`${discardSummary(draft)} You can undo this right after.`}
          confirmLabel="Discard draft"
          onConfirm={discardDraft}
        />
      )}
      <p
        ref={verdictRef}
        tabIndex={-1}
        className="mb-4 text-sm font-medium text-text focus:outline-none"
      >
        {goalVerdict(reported, sprint)}
      </p>
      {sprint && !showsExample && (
        // Keyed by sprint, so a half-made answer or a Change in progress
        // never carries over to the next sprint picked.
        <OutcomeCard
          key={sprint.id}
          sprint={sprint}
          moment={moment}
          hasGoal={Boolean(cleanGoal(sprintGoal))}
          outcome={outcome}
          onSave={saveOutcome}
          onClear={clearOutcome}
        />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Wizard Panel ─────────────────────────────────────────── */}
        <div className="lg:col-span-2 min-w-0">
          <Card className="bg-card border-border p-4 sm:p-6">
            <Tabs value={activeStep} onValueChange={(v) => setActiveStep(v as Step)}>
              {/* The full labels need the bar to be 40rem wide, not the screen. */}
              <div className="mb-6 @container">
                <TabsList className="h-auto w-full bg-card border border-border">
                  {STEPS.map((step) => (
                    <TabsTrigger
                      key={step}
                      value={step}
                      aria-label={STEP_LABELS[step]}
                      className="flex-1 flex-col gap-0.5 px-1.5 @[40rem]:flex-row @[40rem]:gap-2 @[40rem]:px-3 data-[state=active]:bg-accent-cyan/15 data-[state=active]:text-accent data-[state=active]:shadow-none text-sub"
                    >
                      {STEP_ICONS[step]}
                      <span aria-hidden="true" className="@[40rem]:hidden text-xs">
                        {SHORT_STEP_LABELS[step]}
                      </span>
                      <span className="hidden @[40rem]:inline">{STEP_LABELS[step]}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {/* Step 1 - Business Objective */}
              <TabsContent value="objective">
                <AnimatePresence mode="wait">
                  <motion.div key="objective" {...tabMotion}>
                    <h2 className="text-lg font-semibold text-text mb-2">Business Objective</h2>
                    <p className="text-sm text-sub mb-4">
                      What high-level business objective does this sprint serve? This provides
                      context for why the sprint work matters.
                    </p>
                    <ProductGoalLine goal={productGoal} className="mb-4">
                      {productGoal && !objectiveNamesGoal(businessObjective, productGoal) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={serveProductGoal}
                        >
                          Say which part of it this sprint serves
                        </Button>
                      )}
                    </ProductGoalLine>
                    {/* Disabled until hydration: text typed earlier would be lost. */}
                    <ReadyFieldset>
                      {/* A box per goal: words being typed never go into another sprint's. */}
                      <BlurTextarea
                        key={cur.id}
                        id={objectiveId}
                        aria-label="Business objective"
                        placeholder="e.g., Increase user retention by streamlining the onboarding experience..."
                        value={businessObjective}
                        onCommit={setBusinessObjective}
                        className="min-h-[120px] bg-card border-border text-text placeholder:text-sub focus:border-accent-cyan/50 focus:ring-accent-cyan/20"
                      />
                    </ReadyFieldset>
                  </motion.div>
                </AnimatePresence>
              </TabsContent>

              {/* Step 2 - Sprint Goal */}
              <TabsContent value="goal">
                <AnimatePresence mode="wait">
                  <motion.div key="goal" {...tabMotion}>
                    <h2 className="text-lg font-semibold text-text mb-2">Sprint Goal</h2>
                    <p className="text-sm text-sub mb-4">
                      Define the specific goal for this sprint. A good sprint goal is concise,
                      outcome-focused, and achievable.
                      {sprint && ` Saved here, it is also ${sprint.name}'s goal.`}
                    </p>
                    <GoalStatementField
                      key={cur.id}
                      value={sprintGoal}
                      onCommit={setGoalStatement}
                    />
                    {sprintGoal.trim() && (
                      <div className="mt-3">
                        <SmartBadges result={goalCheck} tips={GOAL_TIPS} labels={GOAL_LABELS} />
                        <p className="mt-2 text-xs text-sub">
                          The checks read the wording and the links. Whether the goal is achievable
                          and serves the objective is the team&apos;s call.
                        </p>
                      </div>
                    )}

                    {/* Tips */}
                    <div className="mt-4 p-4 rounded-lg bg-accent-cyan/5 border border-accent-cyan/15">
                      <h3 className="text-sm font-medium text-accent mb-2 flex items-center gap-2">
                        <Lightbulb className="w-4 h-4" />
                        Tips for a Great Sprint Goal
                      </h3>
                      <ul className="space-y-1">
                        {TIPS.map((tip, i) => (
                          <li key={i} className="text-sm text-sub flex items-start gap-2">
                            <span className="text-accent mt-0.5">-</span>
                            {tip}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </TabsContent>

              {/* Step 3 - Acceptance Criteria */}
              <TabsContent value="criteria">
                <AnimatePresence mode="wait">
                  <motion.div key="criteria" {...tabMotion}>
                    <CriteriaStep
                      criteria={criteria}
                      onAdd={addCriterion}
                      onEdit={updateCriterionText}
                      onToggleRelevant={toggleRelevant}
                      onRemove={removeCriterion}
                    />
                  </motion.div>
                </AnimatePresence>
              </TabsContent>

              {/* Step 4 - Key Results */}
              <TabsContent value="results">
                <AnimatePresence mode="wait">
                  <motion.div key="results" {...tabMotion}>
                    <OkrStep
                      key={cur.id}
                      okrs={okrs}
                      okrIds={cur.okrIds}
                      notes={keyResults}
                      onToggle={toggleOkr}
                      onUnlink={unlinkOkrs}
                      onEditNote={updateNote}
                      onRemoveNote={removeNote}
                    />
                  </motion.div>
                </AnimatePresence>
              </TabsContent>
            </Tabs>

            {/* Navigation buttons */}
            <div className="flex justify-between mt-6 pt-4 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={goPrev}
                disabled={currentIndex === 0}
                className="gap-2 border-border bg-card text-sub hover:text-text disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goNext}
                disabled={currentIndex === STEPS.length - 1}
                className="gap-2 border-border bg-accent-cyan/10 text-accent hover:bg-accent-cyan/20 hover:border-accent-cyan/30 disabled:opacity-30"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        </div>

        {/* ── Preview Panel ────────────────────────────────────────── */}
        <div className="lg:col-span-1 min-w-0">
          <Card className="bg-card border-border p-4 sm:p-6 lg:sticky lg:top-[calc(1.5rem+var(--shell-stuck-h,0px))]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-text">Preview</h2>
              <div className="flex flex-wrap items-center gap-2">
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="sprint-goal"
                  clipboardText={clipboardText}
                  jsonData={jsonData}
                  markdown={markdown}
                  // The preview isn't rendered while the goal is empty, so
                  // there is no picture to export yet.
                  targetRef={isEmpty ? undefined : previewRef}
                />
              </div>
            </div>

            {isEmpty ? (
              <EmptyState
                picture={AMR_NO_GOAL}
                icon={Target}
                padding="md"
                action={<LoadExampleButton onLoad={loadExample} />}
              >
                {sprint ? `No goal for ${sprint.name} yet.` : "No goal yet."} Work through the four
                steps, or load an example to see a finished one.
              </EmptyState>
            ) : (
              <div
                ref={previewRef}
                className="p-4 rounded-lg bg-card border border-border space-y-4 text-sm break-words"
              >
                {sprint && (
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Sprint
                    </span>
                    <p className="text-text mt-1">{sprint.name}</p>
                  </div>
                )}

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                    Business Objective
                  </span>
                  <p className="text-text mt-1">
                    {businessObjective || <span className="text-sub italic">Not yet defined</span>}
                  </p>
                </div>

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                    Sprint Goal
                  </span>
                  <p className="text-text mt-1">
                    {sprintGoal || <span className="text-sub italic">Not yet defined</span>}
                  </p>
                  {sprintGoal.trim() && (
                    <p className="mt-1 text-xs text-sub">
                      Checks {5 - goalMissing.length}/5
                      {goalMissing.length > 0 && `, missing ${goalMissing.join(", ")}`}
                    </p>
                  )}
                </div>

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                    Acceptance Criteria
                  </span>
                  {written.length > 0 ? (
                    <ol className="list-decimal list-inside mt-1 space-y-1">
                      {written.map((c) => (
                        <li key={c.id} className="text-text">
                          {c.text}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sub italic mt-1">No criteria added</p>
                  )}
                </div>

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                    Key Results
                  </span>
                  {linkedOkrs.length === 0 && notes.length === 0 && (
                    <p className="text-sub italic mt-1">No OKRs linked</p>
                  )}
                  {linkedOkrs.length > 0 && (
                    <ul className="mt-1 space-y-1">
                      {linkedOkrs.map((o) => (
                        <li key={o.id} className="text-text">
                          <bdi>{o.objective}</bdi>{" "}
                          <span className="text-xs text-sub">({okrProgressLabel(o)})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {notes.length > 0 && (
                    <ul className="list-disc list-inside mt-1 space-y-1">
                      {notes.map((kr, i) => (
                        <li key={i} className="text-sub">
                          {kr}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Card>
          {sprint && cleanGoal(sprint.goal) && !conflict && !showsExample && (
            <GoalNextStep sprint={sprint} plannedStories={plannedStories} />
          )}
        </div>
      </div>
    </ToolPageWrapper>
  );
}
