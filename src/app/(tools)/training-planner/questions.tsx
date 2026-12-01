"use client";

/**
 * Open questions: the ones a session left, added during or after it, each
 * sent on to a community of practice as a topic ("Send to…", the
 * community-topic route, with Undo). The route says itself why it can't
 * take one yet (no community, or several and the plan names none: "Pick
 * which community this is for"); an example plan's questions are never
 * sent. Deletes have Undo.
 */

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { SendToMenu } from "@/components/handoff/send-to-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TRAINING_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import {
  TOOL_LIST_MAX,
  type HandoffLink,
  type HandoffRouteId,
  type TrainingQuestion,
} from "@/lib/stores/workspace-types";
import { TRAINING_QUESTION_MAX, newTrainingItemId } from "@/lib/training/model";
import { undoable } from "@/lib/utils/undoable";
import type { PlanHandle } from "./plan-handle";

/** The tool a question's sourceRef names (the hand-off scan reads it). */
const TRAINING_TOOL = "training-planner";
const ROUTES: readonly HandoffRouteId[] = ["community-topic"];
/** Why an example plan's questions can't be sent, said once. */
export const EXAMPLE_QUESTION_NOT_SENT = "Example plans' questions can't be sent.";

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export function Questions({ handle }: { handle: PlanHandle }) {
  const { plan } = handle;
  const questions = plan.questions ?? [];
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const full = questions.length >= TOOL_LIST_MAX.trainingQuestions;

  const add = () => {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, TRAINING_QUESTION_MAX);
    if (!clean) {
      setNote("Type the question first.");
      inputRef.current?.focus();
      return;
    }
    if (questions.some((q) => key(q.text) === key(clean))) {
      setNote("The plan already has this question.");
      return;
    }
    const question: TrainingQuestion = { id: newTrainingItemId(), text: clean };
    const w = handle.write((p, now) =>
      (p.questions ?? []).length >= TOOL_LIST_MAX.trainingQuestions
        ? null
        : { ...p, questions: [...(p.questions ?? []), question], updatedAt: now }
    );
    if (!w.ok) {
      setNote(
        w.message ?? `A plan keeps ${TOOL_LIST_MAX.trainingQuestions} open questions at most.`
      );
      return;
    }
    handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    setText("");
    setNote(null);
    inputRef.current?.focus();
  };

  const remove = (q: TrainingQuestion, at: number) => {
    undoable({
      id: `training-question-${q.id}`,
      label: "Deleted the question",
      description: q.text,
      apply: () => {
        handle.write((p, now) => ({
          ...p,
          questions: (p.questions ?? []).filter((x) => x.id !== q.id),
          updatedAt: now,
        }));
        handle.log(TRAINING_PLANNER_ACTIONS.PLAN_UPDATED, { planId: plan.id });
      },
      revert: () => {
        handle.write((p, now) => {
          const list = p.questions ?? [];
          if (list.some((x) => x.id === q.id)) return null;
          const next = [...list];
          next.splice(Math.min(at, next.length), 0, q);
          return { ...p, questions: next, updatedAt: now };
        });
      },
    });
    setTimeout(() => {
      const rows = document.querySelectorAll<HTMLButtonElement>(
        `[data-question-delete="${plan.id}"]`
      );
      (rows[Math.min(at, rows.length - 1)] ?? inputRef.current)?.focus();
    }, 0);
  };

  /** Where a question went: links only, never a change to its words (no stamp). */
  const setLinks =
    (q: TrainingQuestion) =>
    (change: (links: readonly HandoffLink[] | undefined) => HandoffLink[]) => {
      let before: readonly HandoffLink[] = [];
      let after: readonly HandoffLink[] = [];
      const w = handle.write((p) => ({
        ...p,
        questions: (p.questions ?? []).map((x) => {
          if (x.id !== q.id) return x;
          before = x.sentTo ?? [];
          const sentTo = change(x.sentTo);
          after = sentTo;
          const { sentTo: _old, ...rest } = x;
          void _old;
          return sentTo.length > 0 ? { ...rest, sentTo } : rest;
        }),
      }));
      if (!w.ok) return;
      for (const link of after) {
        const was = before.find((l) => l.route === link.route);
        if (!was || was.targetId !== link.targetId) {
          handle.log(TRAINING_PLANNER_ACTIONS.QUESTION_SENT, { route: link.route });
        }
      }
    };
  const linksOf = (id: string) => handle.read()?.questions?.find((x) => x.id === id)?.sentTo;

  return (
    <div className="space-y-3">
      {questions.length === 0 ? (
        <p className="text-sm text-sub">No open questions. Add the ones nobody had time for.</p>
      ) : (
        <ul className="space-y-2">
          {questions.map((q, i) => (
            <li
              key={q.id}
              className="flex min-w-0 flex-wrap items-start gap-2 rounded-md border border-border bg-bg p-2"
            >
              <p className="min-w-0 flex-1 basis-48 break-words py-1 text-sm text-text">{q.text}</p>
              <div className="flex flex-wrap items-center gap-1">
                <SendToMenu
                  routes={ROUTES}
                  item={{
                    title: q.text,
                    ...(plan.communityId ? { community: plan.communityId } : {}),
                    sourceRef: { tool: TRAINING_TOOL, id: q.id, doc: plan.id },
                  }}
                  sentTo={q.sentTo}
                  getLinks={() => linksOf(q.id)}
                  onLinksChange={setLinks(q)}
                  itemLabels={{ "community-topic": "Community of practice topic" }}
                  disabled={handle.example}
                  disabledReason={handle.example && i === 0 ? EXAMPLE_QUESTION_NOT_SENT : null}
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  data-question-delete={plan.id}
                  aria-label={`Delete the question “${q.text.slice(0, 40)}”`}
                  onClick={() => remove(q, i)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex min-w-0 flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="block min-w-0 flex-1 basis-56 space-y-1 text-sm text-text">
          <span className="font-medium">New question</span>
          <Input
            ref={inputRef}
            value={text}
            maxLength={TRAINING_QUESTION_MAX}
            disabled={full}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. how do we size spikes?"
          />
        </label>
        <Button type="submit" size="sm" className="gap-1" disabled={full}>
          <Plus aria-hidden="true" />
          Add question
        </Button>
      </form>
      {full && (
        <p className="text-xs text-sub">
          A plan keeps {TOOL_LIST_MAX.trainingQuestions} open questions at most.
        </p>
      )}
      {note && (
        <p role="alert" className="text-sm text-danger">
          {note}
        </p>
      )}
    </div>
  );
}
