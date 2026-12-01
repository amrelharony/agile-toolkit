"use client";

/**
 * "Draft questions": Ask Amr to draft questions on a topic for this quiz,
 * or draft without AI (matching built-in questions, then a template with
 * "[brackets]" to fill in). Loaded with next/dynamic on first use, so the
 * AI task and the two built-in sets the fallback reads never ride with the
 * page.
 *
 * What goes to the AI service: the topic, the level, the kinds, how many,
 * and the prompts already in this quiz (`QUIZ_DRAFT_AI_SENDS`, shown only
 * while the button will send). Nothing lands on its own: the drafts wait in
 * a list (add one, all or none), each arrives unchecked ("Check this"),
 * and every add has Undo. A drafted question that repeats the Guide's
 * wording can't be marked as checked until it is reworded.
 */

import { useId, useRef, useState } from "react";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  QUIZ_DRAFT_KINDS,
  QUIZ_DRAFT_LEVELS,
  QUIZ_DRAFT_LEVEL_LABEL,
  QUIZ_DRAFT_TOPIC_MAX,
  quizDraftInputFor,
  quizDraftTask,
  type QuizDraftKind,
  type QuizDraftLevel,
} from "@/lib/ai/tasks/quiz.lite";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { optionLetter } from "@/lib/quiz/game";
import { questionRoomLeft } from "@/lib/quiz/bank";
import { addDraftQuestions, draftQuestionsFor, removeDraftQuestions } from "@/lib/quiz/drafts";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { closeToGuide, loadGuideShingles } from "@/lib/quiz-tool/closeness";
import { plural } from "@/lib/quiz-tool/format";
import { QUIZ_KIND_LABEL } from "@/lib/quiz-tool/form";
import { QUIZ_DRAFT_AI_SENDS } from "@/lib/site/quiz-disclosure";
import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "./select-class";
import { QUIZ_TOO_BIG, quizFits, readQuizNow, writeQuiz } from "./store";

/** The line under the drafts: none of them plays until it is checked. */
export const DRAFTS_UNCHECKED_LINE = "Drafts can't be played until you mark them as checked.";
/** Why the draft button can't be used on a full quiz. */
export const QUIZ_FULL_REASON = "This quiz is full.";

const COUNTS = Array.from({ length: 10 }, (_, i) => i + 1);

/** "Answer: B · 4 options", "Answers: A and C · 4 options", or for an order just "4 options". */
export function draftDetail(q: QuizItem): string {
  const n = plural(q.options.length, "option");
  if (q.kind === "order" || q.kind === "poll") return n;
  const letters = q.answer.map(optionLetter);
  const answer =
    letters.length === 1
      ? `Answer: ${letters[0]}`
      : `Answers: ${letters.slice(0, -1).join(", ")} and ${letters[letters.length - 1]}`;
  return `${answer} · ${n}`;
}

export function DraftPanel({
  bank,
  log,
}: {
  bank: QuizBank;
  /** Logs a change (the page skips the example). */
  log: (action: string, payload: Record<string, unknown>) => void;
}) {
  const id = useId();
  const ai = useToolAi(quizDraftTask);
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(5);
  const [kinds, setKinds] = useState<QuizDraftKind[]>([...QUIZ_DRAFT_KINDS]);
  const [level, setLevel] = useState<QuizDraftLevel>("practised");
  const [offer, setOffer] = useState<{
    items: QuizItem[];
    dropped: number;
    noRoom: number;
    source: AiSource;
  } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** The Guide's runs, once loaded, to flag a draft that repeats its wording. */
  const [shingles, setShingles] = useState<ReadonlySet<string> | null>(null);
  const buttonWrap = useRef<HTMLDivElement>(null);
  const full = questionRoomLeft(bank) <= 0;
  const tooClose = (q: QuizItem) => shingles !== null && closeToGuide(q, shingles);

  /** Add these drafts, unchecked, with Undo: the ids that went in (none when nothing fitted). */
  const accept = (picked: QuizItem[]): Set<string> => {
    const none = new Set<string>();
    if (!offer || picked.length === 0) return none;
    const cur = readQuizNow(bank.id);
    if (!cur) {
      setNote("This quiz isn't here any more.");
      return none;
    }
    const { bank: grown, added } = addDraftQuestions(cur, picked);
    if (added.length === 0) {
      setNote(
        questionRoomLeft(cur) <= 0
          ? `${QUIZ_FULL_REASON} It holds ${QUIZ_CAPS.bankItems} questions.`
          : "That question is already in the quiz."
      );
      return none;
    }
    if (!quizFits(grown)) {
      setNote(QUIZ_TOO_BIG);
      return none;
    }
    const source = offer.source === "ai" ? "ai" : "fallback";
    const left = picked.length - added.length;
    undoable({
      label: `Added ${plural(added.length, "drafted question")}`,
      kind: "success",
      id: `quiz-drafts-added-${added[0].id}`,
      apply: () => {
        writeQuiz(bank.id, (_c, at) => ({ ...grown, updatedAt: at }));
        log(QUIZ_ACTIONS.QUESTIONS_DRAFTED, { quizId: bank.id, source, count: added.length });
      },
      revert: () => {
        writeQuiz(bank.id, (c, at) => {
          const next = removeDraftQuestions(c, added);
          return next === c ? null : { ...next, updatedAt: at };
        });
      },
    });
    setNote(
      left > 0
        ? `${plural(left, "draft")} didn't fit: a quiz holds ${QUIZ_CAPS.bankItems} questions.`
        : null
    );
    return new Set(added.map((q) => q.id));
  };

  const returnFocus = () => buttonWrap.current?.querySelector<HTMLButtonElement>("button") ?? null;
  const toggleKind = (k: QuizDraftKind, on: boolean) =>
    setKinds((ks) =>
      on ? QUIZ_DRAFT_KINDS.filter((x) => x === k || ks.includes(x)) : ks.filter((x) => x !== k)
    );

  return (
    <div className="min-w-0 space-y-3">
      <Field label="Topic" required>
        {(control) => (
          <Input
            {...control}
            value={topic}
            maxLength={QUIZ_DRAFT_TOPIC_MAX}
            placeholder="e.g. our Definition of Done"
            onChange={(e) => setTopic(e.target.value)}
          />
        )}
      </Field>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="How many" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Level" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={level}
              onChange={(e) => setLevel(e.target.value as QuizDraftLevel)}
            >
              {QUIZ_DRAFT_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {QUIZ_DRAFT_LEVEL_LABEL[l]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <fieldset className="min-w-0" aria-describedby={`${id}-kinds`}>
        <legend className="text-sm text-text">Kinds of question</legend>
        <p id={`${id}-kinds`} className="text-xs text-sub">
          None ticked drafts questions with one right answer.
        </p>
        <div className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-1">
          {QUIZ_DRAFT_KINDS.map((k) => (
            <label
              key={k}
              className="inline-flex items-center gap-1.5 text-sm text-text pointer-coarse:min-h-11"
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent"
                checked={kinds.includes(k)}
                onChange={(e) => toggleKind(k, e.target.checked)}
              />
              {QUIZ_KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>

      <div ref={buttonWrap} className="min-w-0 space-y-2">
        <AiButton
          task={quizDraftTask}
          label="Ask Amr to draft"
          fallbackLabel="Draft without AI"
          disabledReason={full ? QUIZ_FULL_REASON : !topic.trim() ? "Write a topic first." : null}
          input={() =>
            quizDraftInputFor(
              (readQuizNow(bank.id) ?? bank).questions.map((q) => q.prompt),
              { topic, level, kinds, count }
            )
          }
          onResult={(data, meta) => {
            const cur = readQuizNow(bank.id) ?? bank;
            const drafted = draftQuestionsFor(cur, data.questions, { source: "ai" });
            setNote(null);
            setOffer({
              items: drafted.questions,
              dropped: drafted.dropped - drafted.noRoom,
              noRoom: drafted.noRoom,
              source: meta.source,
            });
            if (!shingles && drafted.questions.length > 0) {
              loadGuideShingles().then(setShingles, () => {
                /* each question's row checks again before Mark as checked */
              });
            }
          }}
        />
        {(ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{QUIZ_DRAFT_AI_SENDS}</p>
        )}
      </div>

      {offer && offer.items.length === 0 && (
        <p role="status" className="text-sm text-sub">
          Nothing new to add: the quiz already holds these questions, or has no room.
        </p>
      )}
      {offer && offer.noRoom > 0 && (
        <p className="text-sm text-sub">
          {plural(offer.noRoom, "draft")} didn&apos;t fit: a quiz holds {QUIZ_CAPS.bankItems}{" "}
          questions.
        </p>
      )}
      {offer && offer.dropped > 0 && (
        <p className="text-sm text-sub">
          {plural(offer.dropped, "draft")} repeated a question or wasn&apos;t well formed, and{" "}
          {offer.dropped === 1 ? "was" : "were"} left out.
        </p>
      )}
      {offer && offer.items.length > 0 && (
        <>
          <p className="text-sm text-sub">{DRAFTS_UNCHECKED_LINE}</p>
          <AiSuggestions<QuizItem>
            items={offer.items}
            source={offer.source}
            title="Amr's draft questions"
            render={(q) => ({
              title: q.prompt,
              detail: `${QUIZ_KIND_LABEL[q.kind]} · ${draftDetail(q)}${
                tooClose(q) ? " · Too close to the Guide's wording" : ""
              }`,
            })}
            itemKey={(q) => q.id}
            onAccept={(q) => accept([q]).size > 0}
            onAcceptAll={(items) => {
              const added = accept(items);
              return items.flatMap((q, i) => (added.has(q.id) ? [] : [i]));
            }}
            onDismiss={() => setOffer(null)}
            returnFocus={returnFocus}
          />
        </>
      )}
      {note && (
        <p role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}
