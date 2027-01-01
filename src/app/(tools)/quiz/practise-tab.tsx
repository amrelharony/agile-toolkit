"use client";

/**
 * Practise: pick a built-in set or one of your quizzes ("3 of 8 questions
 * are ready" for a quiz with drafts), a topic, how many and a timer, then
 * play on this screen. Only playable questions play, and never a poll
 * (polls play only live). A built-in set loads when practice starts.
 *
 * The game is shuffled with a stored seed, so "Try again" repeats its
 * order; "Practise the missed ones" plays only those. A request that names
 * questions (what most of the team missed in a live or one-screen game)
 * starts at once with just those, found by their prompts. A finished practice
 * is saved to Results as counts ("Saved to Results."), unless it was on an
 * example quiz ("Example quizzes aren't saved to Results.").
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { lineKey } from "@/lib/quiz/bank";
import {
  BUILT_IN_SETS,
  builtInSetInfo,
  isBuiltInSetId,
  loadBuiltInSet,
  type BuiltInQuestion,
} from "@/lib/quiz/banks";
import type { QuizGame } from "@/lib/quiz/game";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { builtInQuestionsFor } from "@/lib/quiz-tool/refs";
import {
  PRACTICE_COUNTS,
  PRACTICE_TIMERS,
  practiceGame,
  practicePool,
  readyLine,
  topicOf,
  topicsOf,
  type PracticeCount,
  type PracticeQuestion,
  type PracticeTimer,
} from "@/lib/quiz-tool/pick";
import { newQuizRunId, runFromPractice } from "@/lib/quiz-tool/runs";
import { todayLocalISO } from "@/lib/utils/formatters";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import type { PracticeEnd, PracticeMeta } from "./practice-run";
import { SELECT_CLASS } from "./select-class";

const PracticeRun = dynamic(
  part(() => import("./practice-run").then((m) => m.PracticeRun)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the questions…
      </p>
    ),
  }
);

/** The saving lines at the end of a practice. */
export const SAVED_TO_RESULTS = "Saved to Results.";
export const EXAMPLE_NOT_SAVED = "Example quizzes aren't saved to Results.";
export const NOTHING_SAVED = "Nothing was scored, so nothing was saved.";

const COUNT_LABEL: Record<PracticeCount, string> = { 5: "5", 10: "10", 20: "20", 0: "All" };
const TIMER_LABEL: Record<PracticeTimer, string> = {
  0: "Off",
  30: "30 seconds a question",
  60: "60 seconds a question",
};

/** A request from a link or Results: practise this set or quiz, on this topic. */
export interface PracticeAsk {
  source: string | null;
  topic: string | null;
  /** Practise only these questions of the source, by prompt, starting at once. */
  prompts?: readonly string[];
  n: number;
}

/** When none of the questions a request names can be played any more. */
export const MISSED_GONE = "Those questions can't be played here any more.";

interface Playing {
  game: QuizGame;
  seed: number;
  pool: PracticeQuestion[];
  meta: Map<string, PracticeMeta>;
  sourceId: string;
  example: boolean;
  timer: PracticeTimer;
  /** How many the game plays (0: all), for "Try again". */
  count: PracticeCount;
  attempt: number;
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function PractiseTab({
  quizzes,
  ask,
  onAskApplied,
  log,
  onStarted,
}: {
  quizzes: readonly QuizBank[];
  /** A link's request not yet applied, or null. */
  ask: PracticeAsk | null;
  /** Called with the request's `n` once applied, so a remount doesn't apply it again. */
  onAskApplied: (n: number) => void;
  log: (action: string, payload: Record<string, unknown>) => void;
  /** The page keeps this tab mounted once a practice has started. */
  onStarted: () => void;
}) {
  const id = useId();
  const [sourceId, setSourceId] = useState<string>(BUILT_IN_SETS[0].id);
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState<PracticeCount>(10);
  const [timer, setTimer] = useState<PracticeTimer>(0);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [saveLine, setSaveLine] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const focusStart = useRef(false);

  const quiz = quizzes.find((b) => b.id === sourceId) ?? null;
  const builtIn = builtInSetInfo(sourceId);
  // A quiz that has gone (deleted, or the example cleared) falls back to the first set.
  useEffect(() => {
    if (!quiz && !builtIn) setSourceId(BUILT_IN_SETS[0].id);
  }, [quiz, builtIn]);

  const topics = useMemo(
    () => (builtIn ? [...builtIn.topics] : quiz ? topicsOf(quiz.questions) : []),
    [builtIn, quiz]
  );

  // A link or Results asks for a set or quiz and a topic; the Live quiz tab
  // or Results, for the questions most of the team missed.
  useEffect(() => {
    if (!ask) return;
    const known =
      ask.source !== null &&
      (isBuiltInSetId(ask.source) || quizzes.some((b) => b.id === ask.source));
    if (known && ask.source) {
      setSourceId(ask.source);
      setPlaying(null);
    }
    setTopic(ask.topic ?? "");
    onAskApplied(ask.n);
    if (ask.prompts?.length) {
      if (known && ask.source)
        void begin(ask.source, { topic: null, prompts: ask.prompts, count: 0 });
      else {
        setNote(MISSED_GONE);
        focusStart.current = true;
      }
      return;
    }
    focusStart.current = true;
    // Only a new ask applies; the quizzes changing doesn't re-apply it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.n]);

  // A topic the source doesn't hold reads as "All topics"; a match takes the source's own spelling.
  const topicValue = topics.find((t) => lineKey(t) === lineKey(topic)) ?? "";
  const readyForTopic = useMemo(
    () => (quiz ? practicePool(quiz.questions, topicValue).length : (builtIn?.count ?? 0)),
    [quiz, topicValue, builtIn]
  );
  const capped = readyForTopic > QUIZ_CAPS.gameItems;

  useEffect(() => {
    if (!focusStart.current || playing) return;
    focusStart.current = false;
    startRef.current?.focus();
  });

  const readyText = quiz ? readyLine(quiz) : "";

  const play = useCallback(
    (
      from: Omit<Playing, "game" | "seed" | "attempt">,
      seed: number,
      attempt: number,
      max: PracticeCount
    ) => {
      const title =
        builtInSetInfo(from.sourceId)?.title ??
        quizzes.find((b) => b.id === from.sourceId)?.title ??
        "Practice";
      const game = practiceGame(from.pool, {
        id: `practice-${from.sourceId}-${seed}-${attempt}`,
        title,
        seed,
        count: max,
        timer: from.timer,
      });
      if (!game) {
        setNote("Nothing here can be played yet.");
        return;
      }
      setNote(null);
      setSaveLine(null);
      setPlaying({ ...from, game, seed, attempt });
      onStarted();
    },
    [quizzes, onStarted]
  );

  /**
   * Practise from a set or quiz (by id, so a request can start one the
   * picker hasn't shown yet): its playable questions on the topic, or only
   * the ones whose prompts a request names.
   */
  const begin = async (
    from: string,
    opts: { topic: string | null; prompts?: readonly string[]; count: PracticeCount }
  ) => {
    setNote(null);
    setLoading(true);
    try {
      const fromSet = builtInSetInfo(from);
      const fromQuiz = fromSet ? null : (quizzes.find((b) => b.id === from) ?? null);
      let questions: PracticeQuestion[];
      const meta = new Map<string, PracticeMeta>();
      if (fromSet) {
        const set = await loadBuiltInSet(fromSet.id);
        if (!set) throw new Error("no set");
        questions = set.questions;
        for (const q of set.questions) meta.set(q.id, { topic: q.topic, built: q });
      } else if (fromQuiz) {
        questions = fromQuiz.questions;
        const built = await builtInQuestionsFor(fromQuiz.questions.map((q) => q.ref));
        for (const q of fromQuiz.questions) {
          const b: BuiltInQuestion | undefined = q.ref ? built.get(q.ref) : undefined;
          meta.set(q.id, { topic: topicOf(q, opts.topic), ...(b ? { built: b } : {}) });
        }
      } else {
        return;
      }
      let pool = practicePool(questions, opts.topic);
      if (opts.prompts) {
        const keys = new Set(opts.prompts.map(lineKey));
        pool = pool.filter((q) => keys.has(lineKey(q.prompt)));
      }
      if (pool.length === 0) {
        focusStart.current = true;
        setNote(
          opts.prompts
            ? MISSED_GONE
            : opts.topic
              ? `No question on “${opts.topic}” can be played yet.`
              : "Nothing here can be played yet: check the drafts in My quizzes first."
        );
        return;
      }
      play(
        {
          sourceId: from,
          pool,
          meta,
          example: Boolean(fromQuiz && isExampleId(fromQuiz.id)),
          timer,
          count: opts.count,
        },
        newSeed(),
        0,
        opts.count
      );
    } catch {
      setNote("The questions didn't load. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const start = () => begin(sourceId, { topic: topicValue || null, count });

  const finish = ({ summary, state }: PracticeEnd) => {
    if (!playing) return;
    if (playing.example) {
      setSaveLine(EXAMPLE_NOT_SAVED);
      return;
    }
    const at = new Date();
    const finishedAt = at.toISOString();
    const run = runFromPractice(state, {
      id: newQuizRunId(),
      source: isBuiltInSetId(playing.sourceId)
        ? { builtInId: playing.sourceId }
        : { quizId: playing.sourceId },
      title: playing.game.title,
      finishedAt,
      day: todayLocalISO(at),
      meta: (qid) => {
        const m = playing.meta.get(qid);
        return { topic: m?.topic, guideRef: m?.built?.guideRef };
      },
    });
    if (!run) {
      setSaveLine(NOTHING_SAVED);
      log(QUIZ_ACTIONS.PRACTICE_FINISHED, { runId: null, questions: 0, right: 0 });
      return;
    }
    useWorkspaceStore.getState().upsertQuizRun(run);
    setSaveLine(SAVED_TO_RESULTS);
    log(QUIZ_ACTIONS.PRACTICE_FINISHED, {
      runId: run.id,
      questions: summary.of,
      right: summary.right,
    });
  };

  if (playing) {
    return (
      <div className="min-w-0 space-y-3">
        <p className="text-sm text-sub">
          Practising <span className="font-medium text-text">{playing.game.title}</span>
          {playing.timer > 0 ? `, ${TIMER_LABEL[playing.timer]}` : ""}.
        </p>
        <PracticeRun
          key={playing.game.id}
          game={playing.game}
          timed={playing.timer > 0}
          meta={(qid) => playing.meta.get(qid)}
          saveLine={saveLine}
          onFinish={finish}
          onMissed={(ids) =>
            play(
              { ...playing, pool: playing.pool.filter((q) => ids.includes(q.id)), count: 0 },
              newSeed(),
              playing.attempt + 1,
              0
            )
          }
          onAgain={() => play(playing, playing.seed, playing.attempt + 1, playing.count)}
          onDone={() => {
            setPlaying(null);
            focusStart.current = true;
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="Questions from" className="min-w-0" hint={readyText || undefined}>
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={sourceId}
              onChange={(e) => {
                setSourceId(e.target.value);
                setTopic("");
                setNote(null);
              }}
            >
              <optgroup label="Built-in sets">
                {BUILT_IN_SETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.count})
                  </option>
                ))}
              </optgroup>
              {quizzes.length > 0 && (
                <optgroup label="My quizzes">
                  {quizzes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
        </Field>
        <Field label="Topic" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={topicValue}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="How many" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={count}
              onChange={(e) => setCount(Number(e.target.value) as PracticeCount)}
            >
              {PRACTICE_COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n === 0 && capped
                    ? `Random ${QUIZ_CAPS.gameItems} of ${readyForTopic}`
                    : COUNT_LABEL[n]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Timer" className="min-w-0">
          {(control) => (
            <select
              {...control}
              className={SELECT_CLASS}
              value={timer}
              onChange={(e) => setTimer(Number(e.target.value) as PracticeTimer)}
            >
              {PRACTICE_TIMERS.map((t) => (
                <option key={t} value={t}>
                  {TIMER_LABEL[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {count === 0 && capped && (
        <p id={`${id}-limit`} role="status" className="text-sm text-sub">
          Practice picks {QUIZ_CAPS.gameItems} of {readyForTopic} ready questions at random. This
          round leaves out {readyForTopic - QUIZ_CAPS.gameItems}.
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          ref={startRef}
          type="button"
          variant="toolkit"
          className="gap-1.5"
          aria-busy={loading || undefined}
          aria-describedby={note ? `${id}-note` : count === 0 && capped ? `${id}-limit` : undefined}
          onClick={() => {
            if (!loading) void start();
          }}
        >
          <Play aria-hidden="true" />
          Start practice
        </Button>
      </div>
      {note && (
        <p id={`${id}-note`} role="status" className="text-sm text-sub">
          {note}
        </p>
      )}
    </div>
  );
}
