"use client";

/**
 * Live quiz: pick one of your quizzes or a built-in set, then run it on
 * everyone's phones through the base's quiz room, or play it together on
 * one screen.
 *
 * On phones (`QuizRoomHost`, loaded on first use): a quiz needs at least 3
 * questions ready to play ("A live quiz needs at least 3 checked
 * questions."), and the first 50 go. The room owns every setting and
 * control and cheers at the end. When the room opens, the page holds what
 * it plays (a snapshot of the quiz and its game), so an edit, the example
 * or Amr's writes never reach it, and the picker is off until the room has
 * gone. Save results keeps a `QuizRun` with how many played and, per
 * question, how many answered and got it right: no names, no options, no
 * picks, with Undo. A game on an example quiz, or of polls only, saves
 * nothing (no Save results). After a save, "Practise the missed ones"
 * plays the questions most of the team missed, while that run is stored.
 *
 * On one screen (`ScreenRun`, loaded on first use): the group answers
 * together, and with "Keep team scores" the host marks the teams that got
 * each question right (2 to 8 teams, 1,000 points each, the runner's own
 * scale). Team names stay in this tab's memory and are never saved: the
 * run keeps the team count and the counts. One screen waits until a room
 * is closed (one at a time).
 *
 * The page keeps this tab mounted once a room has opened or a game on one
 * screen has started, so changing tabs never ends either. No file here
 * imports the AI kit, and nothing from the room reaches one.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Play, Plus, Target, X } from "lucide-react";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { InkArt } from "@/components/ink/ink-art";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { QUIZ_ACTIONS } from "@/lib/history/event-actions";
import { WAY_PHONES, WAY_SCREEN } from "@/lib/ink/drawings/options/quiz";
import { playableQuestions } from "@/lib/quiz/bank";
import {
  BUILT_IN_SETS,
  builtInSetInfo,
  isBuiltInSetId,
  loadBuiltInSet,
  type BuiltInQuestion,
} from "@/lib/quiz/banks";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { plural } from "@/lib/quiz-tool/format";
import { practicePool, readyLine, topicOf, type PracticeQuestion } from "@/lib/quiz-tool/pick";
import { builtInQuestionsFor } from "@/lib/quiz-tool/refs";
import { newQuizRunId, type RunQuestionMeta } from "@/lib/quiz-tool/runs";
import {
  LIVE_MIN_QUESTIONS,
  LIVE_TOO_FEW,
  ONLY_POLLS_PLAYED,
  SCREEN_TEAMS,
  TEAM_NAME_MAX,
  defaultTeamName,
  freeTeamName,
  leftOutLine,
  missedPrompts,
  runFromRoom,
  runFromScreen,
  teamNames,
} from "@/lib/quiz-tool/team-runs";
import { QUIZ_SCREEN_TEAMS_LINE } from "@/lib/site/learning-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { QuizBank, QuizRun } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import type { PracticeMeta } from "./practice-run";
import { EXAMPLE_NOT_SAVED, NOTHING_SAVED, SAVED_TO_RESULTS } from "./practise-tab";
import type { ScreenEnd } from "./screen-run";
import { PickedPicture, sourcePicture } from "./pictures";
import { SELECT_CLASS } from "./select-class";

const loadingLine = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading {what}…
      </p>
    );
  };

// The room host brings the consent and the realtime checks, and the game on
// one screen the engine's runner: both load on first use.
const QuizRoomHost = dynamic(
  part(() => import("@/components/collab/quiz-room/quiz-room-host").then((m) => m.QuizRoomHost)),
  { ssr: false, loading: loadingLine("the live quiz") }
);
const ScreenRun = dynamic(
  part(() => import("./screen-run").then((m) => m.ScreenRun)),
  {
    ssr: false,
    loading: loadingLine("the questions"),
  }
);

/** The two ways' names, as `RUN_MODES` (components/collab/run-modes) has them everywhere. */
export const LIVE_WAY_NAMES = {
  ownDevice: "Everyone on their own device",
  oneScreen: "One screen",
} as const;

/** Why the picker is off while a room is open (amendments §All 16). */
export const LIVE_PICKER_REASON = "End the live round to change this.";

/**
 * Why it is still off once the room has ended, while its ended panel shows:
 * that panel's Save results saves the game it held, so only its Close is left.
 */
export const LIVE_PICKER_CLOSE_REASON = "Close the live quiz above to change this.";

/**
 * Why one screen waits: one room at a time. It holds while the room is
 * open, and once it has ended or was refused, when only the room's Close
 * is left.
 */
export const SCREEN_WHILE_LIVE = "Play on one screen once the live quiz above is closed.";

/** Why one screen can't start: nothing graded is ready (polls play only live). */
export const SCREEN_NOTHING = "Nothing here can be played on one screen yet.";

/** A built-in set that didn't load ("Load the set again" sits under the picker). */
export const SET_LOAD_FAILED = "The questions didn't load.";

/** While a built-in set loads. */
const SET_LOADING = "Loading the questions…";

/** What the page hears while a live quiz room is open (until the host closes it). */
export interface LiveQuizInfo {
  /** The quiz or built-in set it plays. */
  sourceId: string;
  title: string;
  /** Its results aren't saved yet. */
  unsaved: boolean;
}

/** What a game is played from: one of the person's quizzes, or a built-in set, loaded. */
interface Subject {
  sourceId: string;
  title: string;
  builtIn: boolean;
  example: boolean;
  questions: readonly PracticeQuestion[];
  /** By question id: its topic, and the built-in question behind it. */
  meta: ReadonlyMap<string, PracticeMeta>;
}

/** A live room's subject, held from the moment the room opens. */
interface Held {
  subject: Subject;
  game: QuizGame;
}

interface Screen {
  game: QuizGame;
  subject: Subject;
  teams: string[];
  attempt: number;
}

type SetLoad = { questions: BuiltInQuestion[] } | "failed";

const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const ws = () => useWorkspaceStore.getState();

/** What a run keeps of a question: its topic and its Scrum Guide part. */
function runMeta(m: PracticeMeta | undefined): RunQuestionMeta | undefined {
  if (!m) return undefined;
  return { topic: m.topic, guideRef: m.built?.guideRef };
}

/** A run's source, from what a game was played from. */
const sourceOf = (s: Subject) => (s.builtIn ? { builtInId: s.sourceId } : { quizId: s.sourceId });

export function LiveTab({
  quizzes,
  runs,
  endRoomRef,
  onLiveChange,
  onKeep,
  log,
  onPractiseMissed,
}: {
  quizzes: readonly QuizBank[];
  /** The stored results (`readQuizRuns`): a saved game's line shows only while its run is here. */
  runs: readonly QuizRun[];
  /** Set while a room is open to a function that ends it for every phone (signed). */
  endRoomRef: EndLiveRoomRef;
  /** The room's subject and whether its results are unsaved while it's open; null once it's gone. */
  onLiveChange: (live: LiveQuizInfo | null) => void;
  /** The page keeps this tab mounted from now on (a room opened, or a game on one screen started). */
  onKeep: () => void;
  log: (action: string, payload: Record<string, unknown>) => void;
  /** Practise these questions of a quiz or set (the ones most of the team missed). */
  onPractiseMissed: (sourceId: string, prompts: string[]) => void;
}) {
  const id = useId();
  const [sourceId, setSourceId] = useState<string>(BUILT_IN_SETS[0].id);
  const [sets, setSets] = useState<Record<string, SetLoad>>({});
  const [seed] = useState(newSeed);
  const [held, setHeld] = useState<Held | null>(null);
  const heldRef = useRef<Held | null>(null);
  /** The held room has ended (End room, idle, its limit); its ended panel waits for Close. */
  const [ended, setEnded] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ runId: string; sourceId: string; prompts: string[] } | null>(
    null
  );
  const [teamsOn, setTeamsOn] = useState(false);
  const [teamInputs, setTeamInputs] = useState<string[]>(() => [
    defaultTeamName(1),
    defaultTeamName(2),
  ]);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [screenLine, setScreenLine] = useState<string | null>(null);
  const screenButton = useRef<HTMLButtonElement>(null);
  const teamsRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const focusNext = useRef<"screen" | "picker" | { team: number } | null>(null);

  const quiz = quizzes.find((b) => b.id === sourceId) ?? null;
  const builtIn = builtInSetInfo(sourceId);

  // A quiz that has gone (deleted, or the example cleared) falls back to the first set,
  // unless a room holds it.
  useEffect(() => {
    if (!quiz && !builtIn && !held) setSourceId(BUILT_IN_SETS[0].id);
  }, [quiz, builtIn, held]);

  // A built-in set loads once, the first time it's picked.
  const setId = builtIn?.id ?? null;
  const setLoad = setId ? sets[setId] : undefined;
  useEffect(() => {
    if (!setId || setLoad) return;
    let alive = true;
    loadBuiltInSet(setId)
      .then((set) => {
        if (alive)
          setSets((prev) => ({ ...prev, [setId]: set ? { questions: set.questions } : "failed" }));
      })
      .catch(() => {
        if (alive) setSets((prev) => ({ ...prev, [setId]: "failed" }));
      });
    return () => {
      alive = false;
    };
  }, [setId, setLoad]);

  // A quiz's copies of built-in questions (each with its `ref`) link to where to read
  // more and keep their Scrum Guide part in a run, as in Practise: the sets they
  // name load once the quiz is picked.
  const refsKey = quiz
    ? quiz.questions
        .map((q) => q.ref ?? "")
        .filter(Boolean)
        .join("\n")
    : "";
  const [copies, setCopies] = useState<{
    key: string;
    built: ReadonlyMap<string, BuiltInQuestion>;
  } | null>(null);
  useEffect(() => {
    if (!refsKey) return;
    let alive = true;
    builtInQuestionsFor(refsKey.split("\n"))
      .then((built) => {
        if (alive) setCopies({ key: refsKey, built });
      })
      .catch(() => {
        /* no links for the copies, as for a question of one's own */
      });
    return () => {
      alive = false;
    };
  }, [refsKey]);
  const copiedFrom = copies && copies.key === refsKey ? copies.built : null;

  const subject = useMemo<Subject | null>(() => {
    if (quiz) {
      return {
        sourceId: quiz.id,
        title: quiz.title,
        builtIn: false,
        example: isExampleId(quiz.id),
        questions: quiz.questions,
        meta: new Map<string, PracticeMeta>(
          quiz.questions.map((q) => {
            const built = q.ref ? copiedFrom?.get(q.ref) : undefined;
            return [q.id, { topic: topicOf(q), ...(built ? { built } : {}) }];
          })
        ),
      };
    }
    if (builtIn && setLoad && setLoad !== "failed") {
      return {
        sourceId: builtIn.id,
        title: builtIn.title,
        builtIn: true,
        example: false,
        questions: setLoad.questions,
        meta: new Map(setLoad.questions.map((q) => [q.id, { topic: q.topic, built: q }])),
      };
    }
    return null;
  }, [quiz, builtIn, setLoad, copiedFrom]);

  const playable = useMemo(
    () => (subject ? playableQuestions({ questions: [...subject.questions] }) : []),
    [subject]
  );
  // The quiz's own order (the person arranged it), options shuffled; the first 50 play.
  const game = useMemo(
    () =>
      subject
        ? gameFromQuestions(subject.questions, {
            id: `live-${subject.sourceId}-${seed}`,
            title: subject.title,
            seed,
            shuffleOptions: true,
          })
        : null,
    [subject, seed]
  );
  const current = useRef<Held | null>(null);
  current.current = subject && game ? { subject, game } : null;

  const loadProblem =
    builtIn && !setLoad ? SET_LOADING : setLoad === "failed" ? SET_LOAD_FAILED : null;
  const blocked = held
    ? null
    : (loadProblem ?? (playable.length < LIVE_MIN_QUESTIONS ? LIVE_TOO_FEW : null));
  const shown = held?.subject ?? subject;
  // A game of polls only has no scores to save, so it offers no Save results and is
  // never unsaved (the room's contract without `onSave`). Fixed while the room holds it.
  const graded = (held?.game ?? game)?.questions.some((q) => q.kind !== "poll") ?? false;
  const screenPool = useMemo(() => (subject ? practicePool(subject.questions) : []), [subject]);
  const screenBlocked = held
    ? SCREEN_WHILE_LIVE
    : (loadProblem ?? (screenPool.length === 0 ? SCREEN_NOTHING : null));

  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    if (want === "screen" || want === "picker") {
      const el = want === "screen" ? screenButton.current : pickerRef.current;
      if (!el) return;
      focusNext.current = null;
      el.focus();
      return;
    }
    focusNext.current = null;
    teamsRef.current?.querySelectorAll<HTMLInputElement>("input")[want.team]?.focus();
  });

  /* ── The room ─────────────────────────────────────────────────────── */

  const onLiveRef = useRef(onLiveChange);
  onLiveRef.current = onLiveChange;
  const onRoom = useCallback(
    (room: { unsaved: boolean } | null) => {
      if (room) {
        let h = heldRef.current;
        if (!h) {
          // The room opened: hold what it plays for as long as it's here.
          h = current.current;
          if (!h) return;
          heldRef.current = h;
          setHeld(h);
          setNote(null);
          setSaved(null);
          onKeep();
          if (!h.subject.example) {
            log(QUIZ_ACTIONS.LIVE_STARTED, {
              ...sourceOf(h.subject),
              questions: h.game.questions.length,
            });
          }
        }
        onLiveRef.current({
          sourceId: h.subject.sourceId,
          title: h.subject.title,
          unsaved: room.unsaved,
        });
        return;
      }
      if (!heldRef.current) return;
      heldRef.current = null;
      setHeld(null);
      onLiveRef.current(null);
    },
    [log, onKeep]
  );

  /**
   * Save results: counts only, with Undo. Only a game with a graded question
   * offers it (below), and its run then always holds one, a graded question
   * the game never reached counting as skipped; the false (with a line) is
   * only a guard.
   */
  const saveResult = useCallback(
    (result: QuizRoundResult) => {
      const h = heldRef.current;
      if (!h) return false;
      const at = new Date();
      const closed = new Date(result.closedAt);
      const ended = Number.isNaN(closed.getTime()) ? at : closed;
      const run = runFromRoom(result, {
        id: newQuizRunId(),
        source: sourceOf(h.subject),
        title: h.subject.title,
        finishedAt: ended.toISOString(),
        day: todayLocalISO(ended),
        at: at.toISOString(),
        played: h.game.questions.map((q) => ({
          prompt: q.prompt,
          kind: q.kind,
          meta: runMeta(h.subject.meta.get(q.id)),
        })),
      });
      if (!run) {
        setNote(ONLY_POLLS_PLAYED);
        return false;
      }
      ws().upsertQuizRun(run);
      setNote(null);
      setSaved({ runId: run.id, sourceId: h.subject.sourceId, prompts: missedPrompts(run) });
      log(QUIZ_ACTIONS.RESULTS_SAVED, {
        runId: run.id,
        players: run.players ?? 0,
        questions: run.questions.filter((q) => !q.skipped).length,
      });
      return () => {
        ws().removeQuizRun(run.id);
        setSaved((prev) => (prev?.runId === run.id ? null : prev));
      };
    },
    [log]
  );

  /* ── One screen ───────────────────────────────────────────────────── */

  const playScreen = (s: Subject, teams: string[], attempt: number) => {
    const seedNow = newSeed();
    const g = gameFromQuestions(practicePool(s.questions), {
      id: `screen-${s.sourceId}-${seedNow}-${attempt}`,
      title: s.title,
      seed: seedNow,
      shuffleOptions: true,
    });
    if (!g) {
      setTeamError(SCREEN_NOTHING);
      return;
    }
    setScreenLine(null);
    setScreen({ game: g, subject: s, teams, attempt });
    onKeep();
  };

  const startScreen = () => {
    if (!subject || screenBlocked) return;
    let teams: string[] = [];
    if (teamsOn) {
      const r = teamNames(teamInputs);
      if (!r.ok) {
        setTeamError(r.reason);
        return;
      }
      teams = r.names;
    }
    setTeamError(null);
    playScreen(subject, teams, 0);
  };

  const finishScreen = (end: ScreenEnd) => {
    const s = screen;
    if (!s) return;
    if (s.subject.example) {
      setScreenLine(EXAMPLE_NOT_SAVED);
      return;
    }
    const at = new Date();
    const finishedAt = at.toISOString();
    const run = runFromScreen(end.state, {
      id: newQuizRunId(),
      source: sourceOf(s.subject),
      title: s.subject.title,
      finishedAt,
      day: todayLocalISO(at),
      teams: s.teams.length,
      rightTeams: (qid) => end.marks.get(qid)?.size ?? 0,
      meta: (qid) => runMeta(s.subject.meta.get(qid)),
    });
    if (!run) {
      setScreenLine(NOTHING_SAVED);
      log(QUIZ_ACTIONS.SCREEN_FINISHED, { runId: null, teams: s.teams.length, questions: 0 });
      return;
    }
    ws().upsertQuizRun(run);
    setScreenLine(SAVED_TO_RESULTS);
    log(QUIZ_ACTIONS.SCREEN_FINISHED, {
      runId: run.id,
      teams: s.teams.length,
      questions: end.summary.of,
    });
  };

  if (screen) {
    return (
      <section aria-labelledby={`${id}-playing`} className="min-w-0 space-y-3">
        <h2 id={`${id}-playing`} className="break-words text-base font-semibold text-text">
          {LIVE_WAY_NAMES.oneScreen}: {screen.subject.title}
        </h2>
        <ScreenRun
          key={screen.game.id}
          game={screen.game}
          teams={screen.teams}
          meta={(qid) => screen.subject.meta.get(qid)}
          saveLine={screenLine}
          onFinish={finishScreen}
          onAgain={() => playScreen(screen.subject, screen.teams, screen.attempt + 1)}
          onDone={() => {
            setScreen(null);
            focusNext.current = "screen";
          }}
        />
      </section>
    );
  }

  const ready = quiz && !held ? readyLine(quiz) : "";
  const left = held ? "" : leftOutLine(playable.length);
  const hint = [ready ? `${ready}.` : "", left].filter(Boolean).join(" ");
  // Only while the saved run is still stored (Results, Amr or a sync can remove it)
  // and its quiz or set is still there to practise.
  const missedSource =
    saved &&
    saved.prompts.length > 0 &&
    runs.some((r) => r.id === saved.runId) &&
    (isBuiltInSetId(saved.sourceId) || quizzes.some((b) => b.id === saved.sourceId))
      ? saved
      : null;

  return (
    <div className="min-w-0 space-y-5">
      <div className="min-w-0 space-y-1.5 sm:max-w-md">
        <PickedPicture drawing={sourcePicture(held ? held.subject.sourceId : sourceId)}>
          <Field label="Questions from" className="min-w-0" hint={hint || undefined}>
            {(control) => (
              <select
                {...control}
                ref={pickerRef}
                aria-describedby={
                  [control["aria-describedby"], held ? `${id}-held` : null]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                className={SELECT_CLASS}
                value={held ? held.subject.sourceId : sourceId}
                disabled={Boolean(held)}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setNote(null);
                  setTeamError(null);
                }}
              >
                <optgroup label="Built-in sets">
                  {BUILT_IN_SETS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.count})
                    </option>
                  ))}
                </optgroup>
                {(quizzes.length > 0 || (held && !held.subject.builtIn)) && (
                  <optgroup label="My quizzes">
                    {quizzes.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                    {held &&
                      !held.subject.builtIn &&
                      !quizzes.some((b) => b.id === held.subject.sourceId) && (
                        <option value={held.subject.sourceId}>{held.subject.title}</option>
                      )}
                  </optgroup>
                )}
              </select>
            )}
          </Field>
        </PickedPicture>
        {held && (
          <p id={`${id}-held`} className="text-sm text-sub">
            {ended ? LIVE_PICKER_CLOSE_REASON : LIVE_PICKER_REASON}
          </p>
        )}
        {shown?.example && <p className="text-sm text-sub">{EXAMPLE_NOT_SAVED}</p>}
        {!held && setId && setLoad === "failed" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              // This button goes with the failure: focus stays near, on the picker.
              focusNext.current = "picker";
              setSets((prev) => {
                const next = { ...prev };
                delete next[setId];
                return next;
              });
            }}
          >
            Load the set again
          </Button>
        )}
      </div>

      <section aria-labelledby={`${id}-own`} className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <InkArt drawing={WAY_PHONES} still rich className="h-[4.5rem] w-[4.5rem] shrink-0" />
          <h2 id={`${id}-own`} className="min-w-0 text-base font-semibold text-text">
            {LIVE_WAY_NAMES.ownDevice}
          </h2>
        </div>
        <QuizRoomHost
          tool="quiz"
          toolName="Quiz"
          game={held?.game ?? game}
          blockedReason={blocked}
          onSave={shown?.example || !graded ? undefined : saveResult}
          onLiveChange={onRoom}
          onRoomEndedChange={setEnded}
          endRoomRef={endRoomRef}
          description="People join by link or QR code with a name they choose, and answer on their own phone."
        />
        {note && (
          <p role="status" className="text-sm text-sub">
            {note}
          </p>
        )}
        {missedSource && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-48 text-sm text-text">
              Most of the team missed {plural(missedSource.prompts.length, "question")} in the saved
              game.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => onPractiseMissed(missedSource.sourceId, missedSource.prompts)}
            >
              <Target aria-hidden="true" />
              Practise the missed ones
            </Button>
          </div>
        )}
      </section>

      <section
        aria-labelledby={`${id}-screen`}
        className="min-w-0 space-y-3 border-t border-border pt-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <InkArt drawing={WAY_SCREEN} still rich className="h-[4.5rem] w-[4.5rem] shrink-0" />
          <div className="min-w-0 space-y-1">
            <h2 id={`${id}-screen`} className="text-base font-semibold text-text">
              {LIVE_WAY_NAMES.oneScreen}
            </h2>
            <p className="text-sm text-sub">
              The group answers together on this screen. Present, at the top of the page, fills it.
            </p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3">
          <Switch
            id={`${id}-teams`}
            checked={teamsOn}
            onCheckedChange={(on) => {
              setTeamsOn(on);
              setTeamError(null);
            }}
          />
          <Label htmlFor={`${id}-teams`} className="min-w-0 text-sm text-text">
            Keep team scores
          </Label>
        </div>
        {teamsOn && (
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium text-text">Teams</legend>
            <div ref={teamsRef} className="min-w-0 space-y-2">
              {teamInputs.map((value, i) => (
                <div key={i} className="flex min-w-0 items-center gap-2">
                  <Input
                    aria-label={`Name of team ${i + 1}`}
                    value={value}
                    maxLength={TEAM_NAME_MAX}
                    className="min-w-0 flex-1 basis-40 sm:max-w-xs"
                    onChange={(e) => {
                      const next = teamInputs.slice();
                      next[i] = e.target.value;
                      setTeamInputs(next);
                      setTeamError(null);
                    }}
                  />
                  {teamInputs.length > SCREEN_TEAMS.min && (
                    <Button
                      type="button"
                      variant="danger-ghost"
                      size="icon"
                      aria-label={`Remove team ${i + 1}`}
                      onClick={() => {
                        setTeamInputs(teamInputs.filter((_, j) => j !== i));
                        setTeamError(null);
                        focusNext.current = { team: Math.max(0, i - 1) };
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
              {teamInputs.length < SCREEN_TEAMS.max && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setTeamInputs([...teamInputs, freeTeamName(teamInputs, teamInputs.length + 1)]);
                    focusNext.current = { team: teamInputs.length };
                  }}
                >
                  <Plus aria-hidden="true" />
                  Add a team
                </Button>
              )}
            </div>
            <p className="text-xs text-sub">{QUIZ_SCREEN_TEAMS_LINE}</p>
          </fieldset>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            ref={screenButton}
            type="button"
            variant="toolkit"
            className="gap-1.5"
            disabled={Boolean(screenBlocked)}
            aria-describedby={
              screenBlocked ? `${id}-screen-why` : teamError ? `${id}-team-error` : undefined
            }
            onClick={startScreen}
          >
            <Play aria-hidden="true" />
            Play on one screen
          </Button>
        </div>
        {screenBlocked && (
          <p id={`${id}-screen-why`} className="text-sm text-sub">
            {screenBlocked}
          </p>
        )}
        {teamError && !screenBlocked && (
          <p id={`${id}-team-error`} role="alert" className="text-sm text-danger">
            {teamError}
          </p>
        )}
      </section>
    </div>
  );
}
