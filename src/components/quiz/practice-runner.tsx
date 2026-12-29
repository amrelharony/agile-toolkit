"use client";

/**
 * Practice: a game played on this screen, one question at a time, with
 * feedback after each answer. The "One screen" way for Quiz, Ice Breaker
 * and Know Each Other.
 *
 *  - The question shows with its count and an answer form ("Lock in").
 *  - With `timed`, a question with a time limit counts down; "10 seconds
 *    left." is said once, and at zero the question closes as time's up.
 *  - After an answer, the feedback ("Right. Plus 1,000 points.", "Not quite.
 *    The answer was B, …") takes focus, then the explanation, the page's own
 *    `afterAnswer` slot, and the question with the right answer marked.
 *  - "Next question" moves on, and focus goes to the first option; the last
 *    one says "See your score". "Finish now" ends early.
 *  - At the end, `onFinish` gets the summary once, and the runner shows the
 *    score.
 *
 * Nothing is stored here: the page keeps what it wants from `onFinish`.
 * A new game (another id) or turning the timer on or off starts over.
 * No AI, no realtime code.
 */

import { useEffect, useId, useReducer, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { MiniDial } from "@/components/ink/mini-dial";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import {
  displayAnswer,
  isValidPick,
  shownPick,
  shownQuestion,
  type QuizGame,
  type QuizPlayQuestion,
} from "@/lib/quiz/game";
import {
  practiceAnswerOf,
  practiceFeedback,
  practiceInit,
  practiceLimit,
  practiceQuestion,
  practiceReducer,
  practiceSummary,
  type PracticeState,
  type PracticeSummary,
} from "@/lib/quiz/practice";
import { cn } from "@/lib/utils";
import { AnswerTrail, AnswerWheel, FeedbackMark, questionMarks } from "./answer-marks";
import { QuizAnswerForm } from "./quiz-answer-form";
import { QuizPrompt, QuizQuestionView } from "./quiz-question-view";

export interface PracticeRunnerProps {
  game: QuizGame;
  /** Count down each question that has a time limit (off by default). */
  timed?: boolean;
  /** Called once, when the game ends (the last question, or "Finish now"). */
  onFinish?: (summary: PracticeSummary, state: PracticeState) => void;
  /** Shown under the feedback once a question is answered (a link to read more, team scores). */
  afterAnswer?: (q: QuizPlayQuestion, outcome: { right: boolean; fraction: number }) => ReactNode;
  /** The level of the runner's own headings (the prompt, the feedback, the score); 2 by default. */
  headingLevel?: 2 | 3;
  /** What each question's count and prompt stand in, with how many questions are still to come. */
  frame?: (prompt: ReactNode, left: number) => ReactNode;
}

/** The point at which "10 seconds left." is said, once a question. */
const WARN_AT_SECONDS = 10;

/** "You got 7 of 10 right." and the rest of the end screen's lines. */
export function practiceScoreLines(s: PracticeSummary): string[] {
  const lines: string[] = [];
  if (s.of > 0) lines.push(`You got ${s.right} of ${s.of} right.`);
  else lines.push("Nothing was scored this time.");
  if (s.points > 0)
    lines.push(`${s.points.toLocaleString("en-GB")} ${s.points === 1 ? "point" : "points"}.`);
  if (s.left > 0) {
    lines.push(`You finished with ${s.left} ${s.left === 1 ? "question" : "questions"} to go.`);
  }
  return lines;
}

function secondsWord(n: number): string {
  return `${n} ${n === 1 ? "second" : "seconds"}`;
}

function Countdown({
  openedAt,
  limit,
  onTimeUp,
}: {
  openedAt: number;
  limit: number;
  onTimeUp: (now: number) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const warned = useRef(false);
  const done = useRef(false);
  const announce = useAnnounce();
  const endsAt = openedAt + limit * 1000;
  useVisibilityTick(true, 250, () => setNow(Date.now()));
  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, endsAt - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [endsAt]);

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => {
    if (done.current) return;
    if (left === 0) {
      done.current = true;
      onTimeUp(Date.now());
      return;
    }
    if (!warned.current && limit > WARN_AT_SECONDS && left <= WARN_AT_SECONDS) {
      warned.current = true;
      announce(`${secondsWord(WARN_AT_SECONDS)} left.`);
    }
  }, [left, limit, announce, onTimeUp]);

  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 font-data text-lg",
        limit > WARN_AT_SECONDS && left <= WARN_AT_SECONDS ? "text-warning" : "text-text"
      )}
    >
      <MiniDial left={(endsAt - now) / (limit * 1000)} className="h-10 w-10" />
      {left} s left
    </p>
  );
}

function Run({ game, timed, onFinish, afterAnswer, headingLevel = 2, frame }: PracticeRunnerProps) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const [state, dispatch] = useReducer(practiceReducer, game, (g) => practiceInit(g, { timed }));
  const promptRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLHeadingElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const started = useRef(false);
  const promptId = useId();
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  // Start once mounted (the clock is read in the browser only).
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    dispatch({ type: "start", now: Date.now() });
  }, []);

  // Focus: the prompt for the first question, the first option for the next
  // ones, the feedback after an answer, the score at the end.
  useEffect(() => {
    if (state.phase === "question") {
      if (state.index === 0) {
        promptRef.current?.focus();
        return;
      }
      answerRef.current
        ?.querySelector<HTMLElement>("input:not([disabled]), button[data-unplaced]")
        ?.focus();
    } else if (state.phase === "answered") {
      feedbackRef.current?.focus();
    } else if (state.phase === "done") {
      endRef.current?.focus();
    }
  }, [state.phase, state.index]);

  useEffect(() => {
    if (state.phase !== "done" || finished.current) return;
    finished.current = true;
    onFinishRef.current?.(practiceSummary(state), state);
  }, [state]);

  const q = practiceQuestion(state);
  const of = game.questions.length;

  if (state.phase === "ready") return null;

  const marks = questionMarks(state);

  if (state.phase === "done" || !q) {
    const summary = practiceSummary(state);
    return (
      <section className="min-w-0" aria-labelledby={`${promptId}-end`}>
        <div className="flex min-w-0 items-center gap-4">
          <div className="min-w-0 space-y-2">
            <Heading
              ref={endRef}
              id={`${promptId}-end`}
              tabIndex={-1}
              className="text-lg font-semibold text-text outline-none"
            >
              Practice finished
            </Heading>
            {practiceScoreLines(summary).map((line) => (
              <p key={line} className="text-sm text-text">
                {line}
              </p>
            ))}
          </div>
          <AnswerWheel marks={marks} />
        </div>
      </section>
    );
  }

  const shown = shownQuestion(q, state.index + 1, of);
  const limit = practiceLimit(state);
  const answer = practiceAnswerOf(state);
  const last = state.index + 1 >= of;
  const framed = frame && ((prompt: ReactNode) => frame(prompt, of - state.index - 1));

  const finishNow = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="gap-1.5"
      onClick={() => dispatch({ type: "finish" })}
    >
      <Flag aria-hidden="true" />
      Finish now
    </Button>
  );

  if (state.phase === "answered" && answer) {
    return (
      <section className="min-w-0 space-y-4" aria-labelledby={`${promptId}-feedback`}>
        <AnswerTrail marks={marks} />
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <FeedbackMark answer={answer} poll={q.kind === "poll"} />
            <Heading
              ref={feedbackRef}
              id={`${promptId}-feedback`}
              tabIndex={-1}
              className="min-w-0 break-words text-lg font-semibold text-text outline-none"
            >
              {practiceFeedback(q, answer)}
            </Heading>
          </div>
          {q.explain && <p className="break-words text-sm text-sub">{q.explain}</p>}
          {afterAnswer && (
            <div className="min-w-0">
              {afterAnswer(q, { right: answer.right, fraction: answer.fraction })}
            </div>
          )}
        </div>
        <QuizQuestionView
          question={shown}
          headingLevel={3}
          frame={framed}
          correct={displayAnswer(q)}
          picked={answer.timedOut ? null : shownPick(q, answer.pick)}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="toolkit"
            className="gap-1.5"
            onClick={() => dispatch({ type: "next", now: Date.now() })}
          >
            {last ? "See your score" : "Next question"}
            <ArrowRight aria-hidden="true" />
          </Button>
          {!last && finishNow}
        </div>
      </section>
    );
  }

  return (
    <section className="min-w-0 space-y-4" aria-labelledby={promptId}>
      <AnswerTrail marks={marks} />
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <QuizPrompt
            question={shown}
            headingId={promptId}
            headingRef={promptRef}
            headingLevel={headingLevel}
            frame={framed}
          />
        </div>
        {limit > 0 && state.openedAt !== null && (
          <Countdown
            key={q.id}
            openedAt={state.openedAt}
            limit={limit}
            onTimeUp={(now) => dispatch({ type: "timeout", now })}
          />
        )}
      </div>
      <div ref={answerRef} className="min-w-0">
        <QuizAnswerForm
          key={q.id}
          question={shown}
          onSubmit={async (pick) => {
            if (!isValidPick(q, pick)) return "incomplete";
            dispatch({ type: "answer", pick, now: Date.now() });
            return "sent";
          }}
        />
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">{finishNow}</div>
    </section>
  );
}

export function PracticeRunner(props: PracticeRunnerProps) {
  return <Run key={`${props.game.id}|${props.timed ? "timed" : "untimed"}`} {...props} />;
}
