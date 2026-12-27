"use client";

/**
 * One of the person's quizzes in My quizzes: its questions with their
 * status chips, "Check" and "Mark as checked", edit, "Move up" and "Move
 * down", delete with Undo, "Add a question", "Copy from a built-in set" and
 * "Draft questions" (the last two load on first use).
 *
 * The closeness check loads the Guide's text the first time the quiz holds
 * a question that is unchecked or wasn't copied from a built-in set, and
 * then checks every question, copies included: a copy's words can be
 * edited, by the person or by Amr. Only a quiz of checked copies skips the
 * load (their words are the bank's own, checked once by the bank test).
 *
 * Editing a question that has a `checked` flag (a draft, or a copy) and
 * changing its words or answer makes it a draft again ("Check this"), as
 * the workspace CRUD does; a question typed here stays ready.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Copy, PenLine, Plus } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { newQuizItemId, questionRoomLeft } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { closeToGuide, loadGuideShingles } from "@/lib/quiz-tool/closeness";
import { plural } from "@/lib/quiz-tool/format";
import {
  draftOf,
  questionChanged,
  questionValues,
  type QuestionValues,
} from "@/lib/quiz-tool/form";
import { readyLine, toCheckCount } from "@/lib/quiz-tool/pick";
import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";
import { editedOver } from "@/lib/utils/edited-over";
import { sameStored } from "@/lib/utils/put-back";
import { undoable } from "@/lib/utils/undoable";
import { QuestionForm } from "./question-form";
import { QuestionRow, questionStatus, type GuideCheck } from "./question-row";
import { writeQuiz } from "./store";

const Loading = () => (
  <p role="status" className="text-sm text-sub">
    Loading…
  </p>
);
const CopyPanel = dynamic(
  part(() => import("./copy-panel").then((m) => m.CopyPanel)),
  {
    ssr: false,
    loading: Loading,
  }
);
const DraftPanel = dynamic(
  part(() => import("./draft-panel").then((m) => m.DraftPanel)),
  {
    ssr: false,
    loading: Loading,
  }
);

const shortText = (s: string, max = 40) =>
  s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;

/**
 * A question with its new words and answer, its `checked` flag as an edit
 * leaves it. Only what the form changed since it opened (`opened`) is
 * written, so what another tab saved meanwhile stays. Its kind, options and
 * answer go together: an answer counts places in the options.
 */
export function editedQuestion(
  was: QuizItem,
  values: QuestionValues,
  opened: QuizItem = was
): QuizItem {
  const before = questionValues(draftOf(opened));
  const { kind, options, answer, prompt, explain, tags } = values;
  const answerOf = (q: Pick<QuizItem, "kind" | "options" | "answer">) => [
    q.kind,
    q.options,
    q.answer,
  ];
  const next = editedOver<QuizItem>(
    was,
    { ...was, prompt: before.prompt, explain: before.explain, tags: before.tags },
    { ...was, prompt, explain, tags }
  );
  if (
    !sameStored(answerOf(before), answerOf(values)) ||
    sameStored(answerOf(was), answerOf(opened))
  )
    Object.assign(next, { kind, options, answer });
  if (was.checked !== undefined && questionChanged(next, was)) next.checked = false;
  return next;
}

/** The questions with one moved up (-1) or down (1); the same array when it can't move. */
export function movedQuestions(qs: readonly QuizItem[], id: string, dir: -1 | 1): QuizItem[] {
  const i = qs.findIndex((q) => q.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= qs.length) return qs as QuizItem[];
  const out = qs.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

type Panel = "add" | "copy" | "draft" | null;

export function QuizView({
  bank,
  log,
}: {
  bank: QuizBank;
  /** Logs a change (the page skips the example). */
  log: (action: string, payload: Record<string, unknown>) => void;
}) {
  const announce = useAnnounce();
  const [panel, setPanel] = useState<Panel>(null);
  /** The question in the edit form, as it was when the form opened. */
  const [editing, setEditing] = useState<QuizItem | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [shingles, setShingles] = useState<ReadonlySet<string> | null>(null);
  const [guideFailed, setGuideFailed] = useState(false);
  const [guideTry, setGuideTry] = useState(0);
  const prompts = useRef(new Map<string, HTMLParagraphElement | null>());
  const addRef = useRef<HTMLButtonElement>(null);
  const editRef = useRef<HTMLLIElement>(null);
  const focusNext = useRef<string | "add" | "edit" | null>(null);

  const needsGuide = bank.questions.some((q) => q.checked === false || !q.ref);
  useEffect(() => {
    if (!needsGuide || shingles) return;
    let live = true;
    setGuideFailed(false);
    loadGuideShingles().then(
      (s) => {
        if (live) setShingles(s);
      },
      () => {
        if (live) setGuideFailed(true);
      }
    );
    return () => {
      live = false;
    };
  }, [needsGuide, shingles, guideTry]);

  const guide: GuideCheck = useMemo(
    () =>
      shingles
        ? { state: "ready", close: (q: QuizItem) => closeToGuide(q, shingles) }
        : guideFailed
          ? { state: "failed", retry: () => setGuideTry((n) => n + 1) }
          : needsGuide
            ? { state: "loading" }
            : { state: "ready", close: () => false },
    [shingles, guideFailed, needsGuide]
  );

  // Focus after a change: a question's words, its edit form, or "Add a question"
  // when the list empties.
  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    focusNext.current = null;
    if (want === "add") addRef.current?.focus();
    else if (want === "edit") editRef.current?.querySelector("textarea")?.focus();
    else prompts.current.get(want)?.focus();
  });

  const room = questionRoomLeft(bank);
  const full = room <= 0;
  const toCheck = toCheckCount(bank);
  const ready = readyLine(bank);

  const write = useCallback(
    (fn: (cur: QuizBank, at: string) => QuizBank | null): boolean => {
      const w = writeQuiz(bank.id, fn);
      if (!w.ok && w.message) setNote(w.message);
      else if (w.ok) setNote(null);
      return w.ok;
    },
    [bank.id]
  );

  const addQuestion = (values: QuestionValues) => {
    const item: QuizItem = { id: newQuizItemId(), ...values, source: "typed" };
    const ok = write((cur, at) =>
      questionRoomLeft(cur) <= 0
        ? null
        : { ...cur, questions: [...cur.questions, item], updatedAt: at }
    );
    if (!ok) {
      if (full) setNote(`This quiz is full: it holds ${QUIZ_CAPS.bankItems} questions.`);
      return;
    }
    log(QUIZ_ACTIONS.QUESTION_ADDED, { quizId: bank.id, source: "typed" });
    announce(`Added question ${bank.questions.length + 1}.`);
  };

  const saveEdit = (was: QuizItem, values: QuestionValues) => {
    const ok = write((cur, at) => ({
      ...cur,
      questions: cur.questions.map((q) => (q.id === was.id ? editedQuestion(q, values, was) : q)),
      updatedAt: at,
    }));
    if (!ok) return;
    setEditing(null);
    focusNext.current = was.id;
    log(QUIZ_ACTIONS.QUIZ_UPDATED, { quizId: bank.id });
  };

  const markChecked = (q: QuizItem) => {
    undoable({
      label: "Marked as checked",
      kind: "success",
      id: `quiz-checked-${q.id}`,
      apply: () => {
        const ok = write((cur, at) => ({
          ...cur,
          questions: cur.questions.map((x) => (x.id === q.id ? { ...x, checked: true } : x)),
          updatedAt: at,
        }));
        if (ok) log(QUIZ_ACTIONS.QUESTION_CHECKED, { quizId: bank.id, count: 1 });
      },
      revert: () => {
        write((cur, at) => ({
          ...cur,
          questions: cur.questions.map((x) => (x.id === q.id ? { ...x, checked: false } : x)),
          updatedAt: at,
        }));
      },
    });
    setChecking(null);
    focusNext.current = q.id;
  };

  const move = (q: QuizItem, dir: -1 | 1) => {
    const ok = write((cur, at) => {
      const questions = movedQuestions(cur.questions, q.id, dir);
      return questions === cur.questions ? null : { ...cur, questions, updatedAt: at };
    });
    if (!ok) return;
    focusNext.current = q.id;
    const at = bank.questions.findIndex((x) => x.id === q.id) + dir + 1;
    announce(`Moved to ${at} of ${bank.questions.length}.`);
    log(QUIZ_ACTIONS.QUIZ_UPDATED, { quizId: bank.id });
  };

  const remove = (q: QuizItem) => {
    const index = bank.questions.findIndex((x) => x.id === q.id);
    const after = bank.questions[index + 1] ?? bank.questions[index - 1];
    undoable({
      label: `Deleted “${shortText(q.prompt)}”`,
      id: `quiz-question-removed-${q.id}`,
      apply: () => {
        const ok = write((cur, at) => ({
          ...cur,
          questions: cur.questions.filter((x) => x.id !== q.id),
          updatedAt: at,
        }));
        if (ok) log(QUIZ_ACTIONS.QUESTION_REMOVED, { quizId: bank.id });
      },
      revert: () => {
        write((cur, at) => {
          if (cur.questions.some((x) => x.id === q.id)) return null;
          const questions = cur.questions.slice();
          questions.splice(Math.min(index, questions.length), 0, q);
          return { ...cur, questions, updatedAt: at };
        });
      },
    });
    if (checking === q.id) setChecking(null);
    if (editing?.id === q.id) setEditing(null);
    focusNext.current = after ? after.id : "add";
  };

  const togglePanel = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm text-sub">
        {plural(bank.questions.length, "question")}
        {toCheck > 0 ? ` · ${toCheck} to check` : ""}
        {ready ? ` · ${ready}` : ""}
        {full ? ` · Full (${QUIZ_CAPS.bankItems} at most)` : ""}
      </p>

      {bank.questions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-sub">
          No questions yet. Add one, copy from a built-in set, or draft some.
        </p>
      ) : (
        <ol className="min-w-0 space-y-2" aria-label={`Questions in ${bank.title}`}>
          {bank.questions.map((q, i) =>
            editing?.id === q.id ? (
              <li
                key={q.id}
                ref={editRef}
                className="min-w-0 rounded-lg border border-accent/40 bg-card p-3"
              >
                <QuestionForm
                  initial={draftOf(editing)}
                  submitLabel="Save question"
                  onSave={(values) => saveEdit(editing, values)}
                  onCancel={() => {
                    setEditing(null);
                    focusNext.current = q.id;
                  }}
                />
              </li>
            ) : (
              <QuestionRow
                key={q.id}
                ref={(el) => {
                  prompts.current.set(q.id, el);
                }}
                q={q}
                n={i + 1}
                of={bank.questions.length}
                status={questionStatus(q, guide)}
                guide={guide}
                checking={checking === q.id}
                onCheckOpen={() => {
                  setChecking(q.id);
                  focusNext.current = q.id;
                }}
                onCheckClose={() => {
                  setChecking(null);
                  focusNext.current = q.id;
                }}
                onMarkChecked={() => markChecked(q)}
                onEdit={() => {
                  setChecking(null);
                  setEditing(q);
                  focusNext.current = "edit";
                }}
                onMove={(dir) => move(q, dir)}
                onDelete={() => remove(q)}
              />
            )
          )}
        </ol>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          ref={addRef}
          type="button"
          variant={panel === "add" ? "toolkit" : "outline"}
          size="sm"
          className="gap-1.5"
          aria-expanded={panel === "add"}
          onClick={() => togglePanel("add")}
        >
          <Plus aria-hidden="true" />
          Add a question
        </Button>
        <Button
          type="button"
          variant={panel === "copy" ? "toolkit" : "outline"}
          size="sm"
          className="gap-1.5"
          aria-expanded={panel === "copy"}
          onClick={() => togglePanel("copy")}
        >
          <Copy aria-hidden="true" />
          Copy from a built-in set
        </Button>
        <Button
          type="button"
          variant={panel === "draft" ? "toolkit" : "outline"}
          size="sm"
          className="gap-1.5"
          aria-expanded={panel === "draft"}
          onClick={() => togglePanel("draft")}
        >
          <PenLine aria-hidden="true" />
          Draft questions
        </Button>
      </div>

      {panel === "add" && (
        <section
          aria-label="Add a question"
          className="min-w-0 rounded-lg border border-border bg-card p-3"
        >
          {full ? (
            <p className="text-sm text-sub">
              This quiz is full: it holds {QUIZ_CAPS.bankItems} questions. Delete one to add
              another.
            </p>
          ) : (
            <QuestionForm
              submitLabel="Add question"
              onSave={addQuestion}
              onCancel={() => {
                setPanel(null);
                focusNext.current = "add";
              }}
            />
          )}
        </section>
      )}
      {panel === "copy" && (
        <section
          aria-label="Copy from a built-in set"
          className="min-w-0 rounded-lg border border-border bg-card p-3"
        >
          <CopyPanel bank={bank} log={log} />
        </section>
      )}
      {panel === "draft" && (
        <section
          aria-label="Draft questions"
          className="min-w-0 rounded-lg border border-border bg-card p-3"
        >
          <DraftPanel bank={bank} log={log} />
        </section>
      )}

      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}
