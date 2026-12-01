"use client";

/**
 * "Copy from a built-in set": pick a set (it loads then), narrow it by
 * topic or by the part of the Scrum Guide a question covers, tick up to 20
 * questions and copy them into this quiz, cut to the room left. Copies the
 * person picks arrive ready to play (`checked: true`, `source: "bank"`,
 * with the built-in id as `ref`), with Undo. Loaded with next/dynamic on
 * first use, with the Guide's part names.
 */

import { useEffect, useId, useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { questionRoomLeft } from "@/lib/quiz/bank";
import {
  BUILT_IN_SETS,
  loadBuiltInSet,
  type BuiltInQuestion,
  type BuiltInSet,
} from "@/lib/quiz/banks";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { guideSection } from "@/lib/scrum-guide/ids";
import { plural } from "@/lib/quiz-tool/format";
import { QUIZ_KIND_LABEL } from "@/lib/quiz-tool/form";
import { COPY_AT_ONCE, copyIntoQuiz, holdsBuiltIn, removeQuestions } from "@/lib/quiz-tool/pick";
import type { QuizBank } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "./select-class";
import { QUIZ_TOO_BIG, quizFits, readQuizNow, writeQuiz } from "./store";

export function CopyPanel({
  bank,
  log,
}: {
  bank: QuizBank;
  /** Logs a change (the page skips the example). */
  log: (action: string, payload: Record<string, unknown>) => void;
}) {
  const id = useId();
  const [setId, setSetId] = useState<string>(BUILT_IN_SETS[0].id);
  const [set, setSet] = useState<BuiltInSet | null>(null);
  const [failed, setFailed] = useState(false);
  const [topic, setTopic] = useState("");
  const [part, setPart] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setSet(null);
    setFailed(false);
    loadBuiltInSet(setId).then(
      (s) => {
        if (live) setSet(s);
      },
      () => {
        if (live) setFailed(true);
      }
    );
    return () => {
      live = false;
    };
  }, [setId, attempt]);

  const room = questionRoomLeft(bank);
  const limit = Math.min(COPY_AT_ONCE, room);
  const parts = useMemo(() => {
    const ids: string[] = [];
    for (const q of set?.questions ?? []) {
      if (q.guideRef && !ids.includes(q.guideRef)) ids.push(q.guideRef);
    }
    return ids.map((p) => ({ id: p, title: guideSection(p)?.title ?? p }));
  }, [set]);
  const shown = (set?.questions ?? []).filter(
    (q) => (!topic || q.topic === topic) && (!part || q.guideRef === part)
  );
  const info = BUILT_IN_SETS.find((s) => s.id === setId);

  const toggle = (q: BuiltInQuestion, on: boolean) =>
    setPicked((ids) => (on ? [...ids, q.id] : ids.filter((x) => x !== q.id)));

  const copy = () => {
    if (!set || picked.length === 0) return;
    const cur = readQuizNow(bank.id);
    if (!cur) {
      setNote("This quiz isn't here any more.");
      return;
    }
    const chosen = set.questions.filter((q) => picked.includes(q.id));
    const result = copyIntoQuiz(cur, chosen, { checked: true });
    if (result.added.length === 0) {
      setNote(
        result.noRoom > 0
          ? `This quiz is full: it holds ${QUIZ_CAPS.bankItems} questions.`
          : "Those questions are already in this quiz."
      );
      return;
    }
    if (!quizFits(result.bank)) {
      setNote(QUIZ_TOO_BIG);
      return;
    }
    const ids = result.added.map((q) => q.id);
    undoable({
      label: `Copied ${plural(ids.length, "question")}`,
      kind: "success",
      id: `quiz-copied-${ids[0]}`,
      apply: () => {
        writeQuiz(bank.id, (_c, at) => ({ ...result.bank, updatedAt: at }));
        log(QUIZ_ACTIONS.QUESTIONS_COPIED, {
          quizId: bank.id,
          builtInId: set.id,
          count: ids.length,
        });
      },
      revert: () => {
        writeQuiz(bank.id, (c, at) => {
          const next = removeQuestions(c, ids);
          return next === c ? null : { ...next, updatedAt: at };
        });
      },
    });
    setPicked([]);
    setNote(
      result.noRoom > 0
        ? `${plural(result.noRoom, "question")} didn't fit: a quiz holds ${QUIZ_CAPS.bankItems}.`
        : null
    );
  };

  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Field label="Built-in set" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={setId}
              onChange={(e) => {
                setSetId(e.target.value);
                setTopic("");
                setPart("");
                setPicked([]);
                setNote(null);
              }}
            >
              {BUILT_IN_SETS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.count})
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Topic" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">All topics</option>
              {(info?.topics ?? []).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Field>
        {parts.length > 0 && (
          <Field label="Scrum Guide part" className="min-w-0">
            {(control) => (
              <select
                {...control}
                className={SELECT_CLASS}
                value={part}
                onChange={(e) => setPart(e.target.value)}
              >
                <option value="">All parts</option>
                {parts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>

      {failed && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-sub">
          This set didn&apos;t load.
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </Button>
        </p>
      )}
      {!set && !failed && (
        <p role="status" className="text-sm text-sub">
          Loading the set…
        </p>
      )}

      {set && (
        <fieldset className="min-w-0 space-y-2" aria-describedby={`${id}-room`}>
          <legend className="text-sm text-text">Questions to copy</legend>
          <p id={`${id}-room`} className="text-xs text-sub">
            {room === 0
              ? `This quiz is full: it holds ${QUIZ_CAPS.bankItems} questions.`
              : `Pick up to ${limit} at once. ${picked.length} picked.`}
          </p>
          <ul className="min-w-0 space-y-1">
            {shown.map((q) => {
              const held = holdsBuiltIn(bank, q);
              const on = picked.includes(q.id);
              const off = held || (!on && picked.length >= limit);
              return (
                <li key={q.id} className="min-w-0">
                  <label className="flex min-w-0 items-start gap-2 rounded px-1 py-1 text-sm text-text pointer-coarse:min-h-11">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-accent"
                      checked={on}
                      disabled={off}
                      onChange={(e) => toggle(q, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {q.prompt}
                      <span className="block text-xs text-sub">
                        {QUIZ_KIND_LABEL[q.kind]} · {q.topic}
                        {held ? " · Already in this quiz" : ""}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && (
            <p className="text-sm text-sub">No question in this set matches both filters.</p>
          )}
        </fieldset>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="toolkit"
          className="gap-1.5"
          aria-disabled={picked.length === 0 || room === 0 ? true : undefined}
          onClick={copy}
        >
          <Copy aria-hidden="true" />
          {picked.length > 0 ? `Copy ${plural(picked.length, "question")}` : "Copy questions"}
        </Button>
      </div>
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}
