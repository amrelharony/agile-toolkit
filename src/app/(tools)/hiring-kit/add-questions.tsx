"use client";

import dynamic from "next/dynamic";
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Library, PenLine } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton, AiSuggestions } from "@/components/ai";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  draftQuestionsInput,
  hiringDraftQuestionsTask,
  keptDrafts,
  type DraftedQuestion,
} from "@/lib/ai/tasks/hiring-kit.lite";
import { bankChoices, type HiringBankQuestion } from "@/lib/hiring/bank";
import { newQuestionId } from "@/lib/hiring/ids";
import {
  HIRING_KIND_LABEL,
  HIRING_MAX,
  plural,
  questionRoomProblem,
  withQuestions,
  withoutQuestionIds,
  type NewQuestion,
  type QuestionValues,
} from "@/lib/hiring/model";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { HIRING_QUESTIONS_AI_LINE } from "@/lib/site/hiring-disclosure";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { SELECT_CLASS } from "./fields";
import type { HiringHandle } from "./hiring-handle";
import { QuestionForm } from "./question-form";

const BankDialog = dynamic(
  part(() => import("./bank-dialog").then((m) => m.BankDialog)),
  {
    ssr: false,
  }
);

/** What the page can ask of the panel: show a competency and move focus to it. */
export interface AddQuestionsHandle {
  show: (competencyId: string) => void;
}

type Source = "bank" | "ai" | "typed";

/**
 * Add questions to one competency: Write a question, Add from the bank, or
 * Ask Amr for questions (Questions from the bank without AI). Drafted
 * questions that ask about something that isn't the work are dropped, with
 * a line that says how many; the rest are added one at a time or all at
 * once, each with Undo. Not on a locked plan.
 */
export const AddQuestions = forwardRef<
  AddQuestionsHandle,
  { plan: HiringPlan; handle: HiringHandle }
>(function AddQuestions({ plan, handle }, ref) {
  const announce = useAnnounce();
  const ai = useToolAi(hiringDraftQuestionsTask);
  const [competencyId, setCompetencyId] = useState(plan.competencies[0]?.id ?? "");
  const [writing, setWriting] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [drafts, setDrafts] = useState<{
    competencyId: string;
    items: DraftedQuestion[];
    source: AiSource;
    dropped: number;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const bankRef = useRef<HTMLButtonElement>(null);
  const writeRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLDivElement>(null);

  const competency =
    plan.competencies.find((c) => c.id === competencyId) ?? plan.competencies[0] ?? null;
  const room = questionRoomProblem(plan);
  const left = HIRING_MAX.questions - plan.questions.length;
  const choices = useMemo(
    () => (competency ? bankChoices(plan, competency) : []),
    [plan, competency]
  );

  useImperativeHandle(ref, () => ({
    show: (id: string) => {
      setCompetencyId(id);
      setTimeout(() => {
        selectRef.current?.scrollIntoView({ block: "center" });
        selectRef.current?.focus();
      }, 0);
    },
  }));

  /** Add questions under one Undo; null when added, else why not. */
  const add = (items: readonly NewQuestion[], source: Source, compId: string): string | null => {
    // How many will go in, for the Undo toast's words (the write below makes the real ids).
    const preview = withQuestions(plan, compId, items, () => "preview");
    if (typeof preview === "string") return preview;
    let added: string[] = [];
    const out = handle.undoable({
      planId: plan.id,
      id: `hiring-questions-${compId}-${Date.now()}`,
      label: `Added ${plural(preview.added.length, "question")}`,
      change: (p) => {
        const r = withQuestions(p, compId, items, newQuestionId);
        if (typeof r === "string") return r;
        added = r.added;
        return r.plan;
      },
      revert: (p) => withoutQuestionIds(p, added),
    });
    if (out) return out;
    handle.log(plan.id, HIRING_KIT_ACTIONS.QUESTIONS_ADDED, { source, count: added.length });
    return null;
  };

  if (plan.competencies.length === 0 || !competency) {
    return <p className="text-sm text-sub">Add a competency first, then questions about it.</p>;
  }

  const shown = drafts && drafts.competencyId === competency.id ? drafts : null;
  const fromDraft = (q: DraftedQuestion): NewQuestion => ({
    text: q.text,
    kind: q.kind,
    lookFor: q.lookFor,
    ...(q.followUps ? { followUps: q.followUps } : {}),
  });
  const draftSource = (s: AiSource): Source => (s === "ai" ? "ai" : "bank");

  return (
    <section aria-labelledby="hiring-add-questions" className="space-y-3">
      <h3 id="hiring-add-questions" className="font-display text-base text-text">
        Add questions
      </h3>
      <Field label="Competency" className="min-w-0 sm:max-w-sm">
        {(props) => (
          <select
            {...props}
            ref={selectRef}
            className={SELECT_CLASS}
            value={competency.id}
            onChange={(e) => {
              setCompetencyId(e.target.value);
              setWriting(false);
              setProblem(null);
            }}
          >
            {plan.competencies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {room ? (
        <p role="status" className="text-sm text-sub">
          {room}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <Button
              ref={writeRef}
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={writing}
              onClick={() => setWriting((v) => !v)}
            >
              <PenLine aria-hidden="true" />
              Write a question
            </Button>
            <Button
              ref={bankRef}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBankOpen(true)}
            >
              <Library aria-hidden="true" />
              Add from the bank
            </Button>
            <div ref={askRef} className="min-w-0">
              <AiButton
                task={hiringDraftQuestionsTask}
                input={() => draftQuestionsInput(plan, competency)}
                label="Ask Amr for questions"
                fallbackLabel="Questions from the bank"
                onResult={(data, meta) => {
                  const kept = keptDrafts(
                    data,
                    plan.questions.map((q) => q.text)
                  );
                  setDrafts({
                    competencyId: competency.id,
                    items: kept.questions,
                    dropped: kept.dropped,
                    source: meta.source,
                  });
                  setProblem(null);
                }}
              />
            </div>
          </div>
          {/* Said only while the button sends to the AI service (or may, while
              that is still being worked out): without AI nothing leaves. */}
          {(ai.available || ai.reason === "loading") && (
            <p className="text-xs text-sub">{HIRING_QUESTIONS_AI_LINE}</p>
          )}
          {writing && (
            <QuestionForm
              locked={false}
              submitLabel="Add question"
              onSave={(values: QuestionValues) => {
                const out = handle.write(plan.id, (p) => {
                  const r = withQuestions(p, competency.id, [values], newQuestionId);
                  return typeof r === "string" ? r : r.plan;
                });
                setProblem(out);
                // Refused (already in the plan, or the plan changed meanwhile):
                // the form keeps what was typed.
                if (out) return false;
                handle.log(plan.id, HIRING_KIT_ACTIONS.QUESTIONS_ADDED, {
                  source: "typed",
                  count: 1,
                });
                announce(`Added a question for ${competency.name}.`);
                return true;
              }}
              onCancel={() => {
                setWriting(false);
                writeRef.current?.focus();
              }}
            />
          )}
        </>
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
      {shown && shown.dropped > 0 && (
        <p role="status" className="text-sm text-sub">
          {shown.dropped === 1
            ? "1 suggestion asked about something that isn't the work, so it was left out."
            : `${shown.dropped} suggestions asked about something that isn't the work, so they were left out.`}
        </p>
      )}
      {shown && shown.items.length === 0 && (
        <p role="status" className="text-sm text-sub">
          No new questions to suggest for {competency.name}. Write your own instead.
        </p>
      )}
      {shown && shown.items.length > 0 && (
        <AiSuggestions
          items={shown.items}
          source={shown.source}
          title={`Questions for ${competency.name}`}
          // Everything Add saves shows here: the words, the kind, what to
          // listen for and the follow-ups.
          render={(q) => ({
            title: q.text,
            detail: `${HIRING_KIND_LABEL[q.kind]} · Listen for: ${q.lookFor.join("; ")}${
              q.followUps && q.followUps.length > 0
                ? ` · Follow-ups: ${q.followUps.join("; ")}`
                : ""
            }`,
          })}
          onAccept={(q) => {
            const out = add([fromDraft(q)], draftSource(shown.source), shown.competencyId);
            setProblem(out);
            return out === null;
          }}
          onAcceptAll={(items) => {
            const out = add(items.map(fromDraft), draftSource(shown.source), shown.competencyId);
            setProblem(out);
            return out === null ? undefined : items.map((_, i) => i);
          }}
          onDismiss={() => setDrafts(null)}
          returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
        />
      )}
      {bankOpen && (
        <BankDialog
          open={bankOpen}
          onOpenChange={setBankOpen}
          competencyName={competency.name}
          choices={choices}
          room={left}
          returnFocus={() => bankRef.current}
          onAdd={(picked: HiringBankQuestion[]) => {
            const out = add(
              picked.map((q) => ({
                text: q.text,
                kind: q.kind,
                lookFor: q.lookFor,
                followUps: q.followUps,
                bankId: q.id,
              })),
              "bank",
              competency.id
            );
            setProblem(out);
            if (!out) announce(`Added ${plural(picked.length, "question")} from the bank.`);
          }}
        />
      )}
    </section>
  );
});
