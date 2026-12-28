"use client";

/**
 * A live quiz once its room is open, on the host's screen. `QuizRoomHost`
 * mounts it after the consent dialog, loading this module only then
 * (next/dynamic): no key or channel exists before, and a page that never
 * opens a quiz room doesn't download any of it.
 *
 * Before the game: when the leaderboard shows (at the end by default,
 * after each question, or never), the time to answer (each question's own,
 * a limit for all, or none) and "Faster answers score more" (it needs a
 * time limit), then Start. During it: the question with its options, its
 * countdown, how many answered and who (ticked on this screen only), and
 * Close now, Reveal, +10 s, Skip and End game; after a reveal, the bars,
 * Leaderboard (after-each mode) and Next question or Finish. At the end:
 * the top 3 (as the board mode allows), one cheer from Amr, and Save
 * results when the tool saves them: how many got each question right, no
 * names, once, with Undo. Throughout: the people list with Remove, the
 * reactions, the big screen, End room and the idle prompt.
 *
 * While the room is open, Amr's room verbs reach it through `liveQuiz()`
 * (counts only). Nothing here imports the AI kit.
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  Flag,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  SkipForward,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { VisitorRoomChip } from "@/components/collab/visitor-room-chip";
import { IdlePromptDialog, RoomMemberList } from "@/components/collab/room-controls";
import { RoomBigScreen, useBigScreen } from "@/components/collab/room-big-screen";
import { RoomReactions } from "@/components/collab/room-reactions";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { QuizQuestionView } from "@/components/quiz/quiz-question-view";
import { cheer } from "@/lib/celebrate/cheer";
import { focusPastDisabled } from "@/lib/utils/focus-soon";
import type { QuizGame } from "@/lib/quiz/game";
import {
  QUIZ_DEFAULT_BOARD,
  QUIZ_DEFAULT_SECONDS,
  QUIZ_SECONDS_CHOICES,
  type QuizBoardMode,
  type QuizSeconds,
} from "@/lib/quiz/limits";
import { liveQuizStatus, registerLiveQuiz } from "@/lib/quiz/live";
import { roomTimerLeft, spokenDuration } from "@/lib/realtime/room-timer";
import { useRoomExtras } from "@/lib/realtime/use-room-extras";
import { isSignedRoomClosed } from "@/lib/realtime/use-signed-room";
import type { VisitorIdentity } from "@/lib/realtime/visitor-rooms";
import { readVoteLinkFragment, type VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import type { QuizRoomTool } from "@/lib/realtime/quiz-room/protocol";
import { useQuizRoom, type QuizRoom } from "@/lib/realtime/quiz-room/use-quiz-room";
import { cn } from "@/lib/utils";
import { QuizBigScreenView, answeredLine } from "./quiz-big-screen-view";
import { QuizBoard } from "./quiz-board";
import { QuizRevealBars } from "./quiz-reveal";
import { QuizTimer } from "./quiz-timer";
import type { SaveQuizResult } from "./quiz-room-host";
import { useSaveQuizResult } from "./save-quiz-result";

export interface QuizSession {
  code: string;
  identity: VisitorIdentity;
  startedAt: number;
}

export interface HostQuizRoomProps {
  tool: QuizRoomTool;
  toolName: string;
  game: QuizGame | null;
  blockedReason?: string | null;
  onSave?: SaveQuizResult;
  endRoomRef?: EndLiveRoomRef;
  session: QuizSession;
  /** The results are worth asking about before the room goes (not saved yet). */
  onUnsavedChange: (unsaved: boolean) => void;
  /** Whether the room has ended (its closed panel shows), now and whenever that changes. */
  onEndedChange?: (ended: boolean) => void;
  /** The host dismissed the closed room. */
  onClosed: () => void;
  crypto?: VoteCrypto | null;
}

/** "+10 s": the time one press adds. */
export const QUIZ_ADD_SECONDS = 10;

/** Under the room's chip: what everyone in the room sees (the counts can give a small room's picks away). */
export const QUIZ_HOST_SEEN_LINE =
  "Everyone sees names and whether each person answered; after each question, how many picked each answer.";

/**
 * The idle prompt's line, for a tool that saves results: an ended room
 * keeps them on this screen until the host saves or closes them.
 */
export const QUIZ_IDLE_NOTE =
  "Results not yet saved stay here after it ends, until you save or close them.";

/** The speed switch's words, and why it's off without a time limit. */
export const QUIZ_SPEED_LABEL = "Faster answers score more";
export const QUIZ_SPEED_NEEDS_LIMIT = "Needs a time limit";
/** The speed rule with "+10 s": the bonus is scored against the question's own limit. */
export const QUIZ_SPEED_RULE =
  "Speed points count down over each question's own time limit: seconds added during it give more time to answer, not more speed points.";

const BOARD_CHOICES: { value: QuizBoardMode; label: string; hint: string }[] = [
  {
    value: "end",
    label: "At the end",
    hint: "Names and points show once, when the quiz is over.",
  },
  {
    value: "each",
    label: "After each question",
    hint: "You show it with Leaderboard after each answer.",
  },
  {
    value: "never",
    label: "Never",
    hint: "Nobody sees names or points. Each person still sees how they did.",
  },
];

type SecondsChoice = "own" | QuizSeconds;

/** "No time limit", "30 seconds", "1 minute 30 seconds". */
export function secondsLabel(s: number): string {
  return s === 0 ? "No time limit" : spokenDuration(s);
}

function initialSeconds(game: QuizGame | null): SecondsChoice {
  if (!game) return QUIZ_DEFAULT_SECONDS;
  const all = new Set(game.questions.map((q) => q.seconds));
  if (all.size === 1) {
    const [only] = Array.from(all);
    if ((QUIZ_SECONDS_CHOICES as readonly number[]).includes(only)) return only as QuizSeconds;
  }
  return "own";
}

/** The game with the host's choices applied: the board, the time limits, and speed only with a limit. */
export function gameWithSettings(
  game: QuizGame,
  s: { board: QuizBoardMode; speed: boolean; seconds: SecondsChoice }
): QuizGame {
  const seconds = s.seconds;
  const questions =
    seconds === "own" ? game.questions : game.questions.map((q) => ({ ...q, seconds }));
  const timed = questions.some((q) => q.seconds > 0);
  return { ...game, board: s.board, speed: s.speed && timed, questions };
}

const LIVE_STATUSES = new Set(["preparing", "connecting", "waiting", "live"]);

export function HostQuizRoom({
  tool,
  toolName,
  game,
  blockedReason = null,
  onSave,
  endRoomRef,
  session,
  onUnsavedChange,
  onEndedChange,
  onClosed,
  crypto,
}: HostQuizRoomProps) {
  const room = useQuizRoom({
    role: "host",
    tool,
    code: session.code,
    identity: session.identity,
    startedAt: session.startedAt,
    crypto,
  });
  const roomRef = useRef<QuizRoom>(room);
  roomRef.current = room;
  // Reactions only: the question's countdown travels in the quiz's state.
  const extras = useRoomExtras(room.extras, { timer: false });
  const big = useBigScreen();
  const announce = useAnnounce();
  const { save, isSaved } = useSaveQuizResult(onSave);

  const [board, setBoard] = useState<QuizBoardMode>(game?.board ?? QUIZ_DEFAULT_BOARD);
  const [speed, setSpeed] = useState(game?.speed ?? false);
  const [seconds, setSeconds] = useState<SecondsChoice>(() => initialSeconds(game));
  const [setup, setSetup] = useState(true);
  const [startError, setStartError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmAnother, setConfirmAnother] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const boardName = useId();
  const secondsName = useId();
  const speedId = useId();
  const speedHintId = useId();
  const speedRuleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const stepRef = useRef<HTMLHeadingElement>(null);
  const closedRef = useRef<HTMLHeadingElement>(null);

  const { status, screen } = room;
  const closed = isSignedRoomClosed(status);
  const live = LIVE_STATUSES.has(status);
  const result = room.result();
  const runId = room.runId;
  const saved = isSaved(runId);
  const unsaved = Boolean(onSave) && result !== null && !saved;
  const phase = screen?.phase ?? "lobby";
  const question = screen?.question ?? null;
  const players = room.members.filter((m) => m.id !== room.selfId && !room.removedIds.has(m.id));

  const speedOff =
    seconds === 0 || (seconds === "own" && (game?.questions.every((q) => q.seconds === 0) ?? true));

  // The page hears whether the results are unsaved.
  const onUnsavedRef = useRef(onUnsavedChange);
  onUnsavedRef.current = onUnsavedChange;
  useEffect(() => {
    onUnsavedRef.current(unsaved);
  }, [unsaved]);
  // And whether the room has ended, so it stops saying the room is live.
  const onEndedRef = useRef(onEndedChange);
  onEndedRef.current = onEndedChange;
  useEffect(() => {
    onEndedRef.current?.(closed);
  }, [closed]);

  // The tool's own way to end the room before it takes it away (endRoomRef).
  const liveNow = useRef(live);
  liveNow.current = live;
  const waitingForEnd = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!live) waitingForEnd.current.splice(0).forEach((done) => done());
  }, [live]);
  useEffect(() => {
    if (!endRoomRef) return;
    const waiting = waitingForEnd.current;
    const endIt = () =>
      new Promise<void>((resolve) => {
        if (!liveNow.current) return resolve();
        waiting.push(resolve);
        roomRef.current.end();
      });
    endRoomRef.current = endIt;
    return () => {
      if (endRoomRef.current === endIt) endRoomRef.current = null;
      waiting.splice(0).forEach((done) => done());
    };
  }, [endRoomRef]);

  // Status changes: said once; focus to the closed notice.
  const lastStatus = useRef(status);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = status;
    if (prev === status) return;
    if (status === "live")
      announce("Live quiz room open. Share it with Copy link or Show QR code.");
    if (closed) closedRef.current?.focus();
  }, [status, closed, announce]);

  // Each step of the game: focus its heading when focus went with the old
  // controls (or stayed in this panel), and cheer once at the end.
  const stepKey = screen?.game ? `${screen.game.id}:${phase}:${question?.id ?? ""}` : "";
  const lastStep = useRef("");
  const cheered = useRef<string | null>(null);
  useEffect(() => {
    if (!stepKey || stepKey === lastStep.current) return;
    lastStep.current = stepKey;
    const active = document.activeElement;
    const lost = !active || active === document.body || panelRef.current?.contains(active);
    if (lost) window.setTimeout(() => stepRef.current?.focus(), 0);
    if (phase === "done" && screen?.game && cheered.current !== screen.game.id) {
      cheered.current = screen.game.id;
      cheer(tool, "done");
    }
    // Once per step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  // "Everyone has answered.", once a question.
  const everyoneKey =
    phase === "question" &&
    question &&
    players.length > 0 &&
    (screen?.answered ?? 0) >= players.length
      ? question.id
      : null;
  const lastEveryone = useRef<string | null>(null);
  useEffect(() => {
    if (!everyoneKey || everyoneKey === lastEveryone.current) return;
    lastEveryone.current = everyoneKey;
    announce("Everyone has answered.");
  }, [everyoneKey, announce]);

  // ── Amr's room verbs (lib/quiz/live): counts only ─────────────────
  const unsavedRef = useRef(unsaved);
  unsavedRef.current = unsaved;
  const settingsRef = useRef({ board, speed, seconds });
  settingsRef.current = { board, speed, seconds };
  const gameRef = useRef(game);
  gameRef.current = game;
  const blockedRef = useRef(blockedReason);
  blockedRef.current = blockedReason;
  const lastN = useRef(0);
  if (question) lastN.current = question.n;

  const startGame = useCallback((): string | null => {
    const r = roomRef.current;
    const g = gameRef.current;
    if (r.status !== "live") return "The room is still connecting.";
    if (blockedRef.current) return blockedRef.current;
    if (!g) return "There's no question ready to play yet.";
    if (!r.start(gameWithSettings(g, settingsRef.current))) {
      return "The quiz couldn't start: none of its questions can be shared live.";
    }
    setSetup(false);
    setStartError(null);
    return null;
  }, []);

  useEffect(() => {
    if (status !== "live") return;
    return registerLiveQuiz({
      kind: tool,
      status: () => {
        const s = roomRef.current.screen;
        return liveQuizStatus({
          title: s?.game?.title ?? gameRef.current?.title ?? "",
          phase: s?.phase ?? "lobby",
          question: s?.question?.n ?? (s?.game ? lastN.current : 0),
          of: s?.game?.of ?? gameRef.current?.questions.length ?? 0,
          answered: s?.answered ?? 0,
          people: roomRef.current.members.length,
          secondsLeft: s?.timer ? roomTimerLeft(s.timer, Date.now()) : null,
          board: s?.game?.board ?? settingsRef.current.board,
          unsaved: unsavedRef.current,
        });
      },
      next: () => {
        const r = roomRef.current;
        const p = r.screen?.phase ?? "lobby";
        if (!r.screen?.game || p === "done") {
          if (p === "done" && unsavedRef.current) {
            return "This game's results aren't saved yet. Save them on the page, or start another game there.";
          }
          return startGame();
        }
        if (p === "question" || p === "closed")
          return "Reveal this question's answer first, or skip it.";
        if (r.hasNext) return r.next() ? null : "The next question couldn't open.";
        return r.finish() ? null : "The quiz couldn't finish.";
      },
      reveal: () => {
        const r = roomRef.current;
        const p = r.screen?.phase;
        if (p === "question" || p === "closed")
          return r.reveal() ? null : "The answer couldn't show.";
        if (p === "reveal") return "This question's answer is already showing.";
        return "No question is open.";
      },
      openBoard: () => {
        const r = roomRef.current;
        const g = r.screen?.game;
        const mode = g?.board ?? settingsRef.current.board;
        if (mode === "never") return "This quiz never shows a leaderboard.";
        if (mode === "end") return "This quiz shows its leaderboard only at the end.";
        if (r.screen?.phase === "board") return null;
        if (r.screen?.phase !== "reveal") return "The leaderboard shows after a question's answer.";
        return r.openBoard() ? null : "The leaderboard couldn't show.";
      },
      closeQuestion: () => {
        const r = roomRef.current;
        if (r.screen?.phase !== "question") return "No question is taking answers.";
        return r.close() ? null : "The question couldn't close.";
      },
      addSeconds: (s: number) => {
        const r = roomRef.current;
        if (r.screen?.phase !== "question") return "No question is taking answers.";
        if (!r.screen.timer) return "This question has no time limit.";
        return r.addSeconds(s) ? null : "No time could be added.";
      },
    });
  }, [status, tool, startGame]);

  // ── The closed room ───────────────────────────────────────────────

  const saveNow = (e: MouseEvent<HTMLButtonElement>) => {
    save(runId, result);
    // The button greys out, or goes, once saved: focus moves to the one beside it.
    focusPastDisabled(e.currentTarget);
  };

  if (closed) {
    return (
      <section className="space-y-3 rounded-lg border border-border bg-card p-3 sm:p-4">
        <h2
          ref={closedRef}
          tabIndex={-1}
          className="text-base font-semibold text-text outline-none"
        >
          {status === "expired"
            ? "The quiz room reached its 3-hour limit and closed"
            : status === "unavailable"
              ? "Live rooms aren't available right now"
              : room.endReason === "idle"
                ? "The quiz room ended after 30 minutes without activity"
                : "You ended the live quiz"}
        </h2>
        <p className="text-sm text-sub">
          {unsaved
            ? "Save the results if you want to keep how many got each question right. Nothing else from the room was kept."
            : saved
              ? "This game's results are saved, without names."
              : "Nothing from the room was kept."}
        </p>
        <div className="flex flex-wrap gap-2">
          {unsaved && (
            <Button type="button" variant="toolkit" className="gap-1.5" onClick={saveNow}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Save results
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => (unsaved ? setConfirmClose(true) : onClosed())}
          >
            Close
          </Button>
        </div>
        <ConfirmDialog
          open={confirmClose}
          onOpenChange={setConfirmClose}
          title="Close without saving?"
          description="These results aren't saved, and the room has ended, so they can't be recovered."
          confirmLabel="Close without saving"
          onConfirm={onClosed}
        />
      </section>
    );
  }

  // ── The open room ─────────────────────────────────────────────────

  const hash = room.joinPath ? room.joinPath.slice(room.joinPath.indexOf("#")) : "";
  const fingerprint = readVoteLinkFragment(hash);
  const g = screen?.game ?? null;
  const lastQuestion = !room.hasNext;
  const ready = status === "live" && Boolean(room.joinPath);

  const startNow = () => {
    const why = startGame();
    setStartError(why);
    if (!why) announce("The quiz has started.");
  };

  const settings = (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        startNow();
      }}
    >
      <h2
        ref={stepRef}
        tabIndex={-1}
        className="break-words text-base font-semibold text-text outline-none"
      >
        {game ? `Get ready: ${game.title}` : "Get ready"}
      </h2>
      <p className="text-sm text-sub">
        {game
          ? `${game.questions.length} ${game.questions.length === 1 ? "question" : "questions"}. `
          : ""}
        {players.length} {players.length === 1 ? "player" : "players"} here so far.
      </p>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium text-text">Show the leaderboard</legend>
        {BOARD_CHOICES.map((c) => (
          <label
            key={c.value}
            className={cn(
              "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface-deep px-3 py-2",
              board === c.value && "border-accent"
            )}
          >
            <input
              type="radio"
              name={boardName}
              className="mt-1 h-4 w-4 shrink-0"
              checked={board === c.value}
              onChange={() => setBoard(c.value)}
            />
            <span className="min-w-0">
              <span className="block text-sm text-text">{c.label}</span>
              <span className="block text-xs text-sub">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium text-text">Time to answer</legend>
        <div className="flex min-w-0 flex-wrap gap-2">
          {(["own", ...QUIZ_SECONDS_CHOICES] as SecondsChoice[]).map((s) => (
            <label
              key={String(s)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-deep px-3 py-2 text-sm text-text",
                seconds === s && "border-accent"
              )}
            >
              <input
                type="radio"
                name={secondsName}
                className="h-4 w-4 shrink-0"
                checked={seconds === s}
                onChange={() => setSeconds(s)}
              />
              {s === "own" ? "Each question's own" : secondsLabel(s)}
            </label>
          ))}
        </div>
        <p className="text-xs text-sub">
          A question with a time limit closes by itself and shows its answer. Pick No time limit if
          anyone needs longer: you close each question yourself.
        </p>
      </fieldset>
      <div className="flex min-h-11 items-center gap-3">
        <Switch
          id={speedId}
          checked={speed && !speedOff}
          disabled={speedOff}
          aria-describedby={speedOff ? speedHintId : speed ? speedRuleId : undefined}
          onCheckedChange={setSpeed}
        />
        <Label htmlFor={speedId} className="text-sm text-text">
          {QUIZ_SPEED_LABEL}
        </Label>
        {speedOff && (
          <span id={speedHintId} className="text-xs text-sub">
            {QUIZ_SPEED_NEEDS_LIMIT}
          </span>
        )}
      </div>
      {speed && !speedOff && (
        <p id={speedRuleId} className="text-xs text-sub">
          {QUIZ_SPEED_RULE}
        </p>
      )}
      {startError && (
        <p role="alert" className="text-sm text-danger">
          {startError}
        </p>
      )}
      {blockedReason && <p className="text-sm text-sub">{blockedReason}</p>}
      <Button
        type="submit"
        variant="toolkit"
        className="gap-1.5"
        disabled={!ready || !game || Boolean(blockedReason)}
      >
        <Play className="h-4 w-4" aria-hidden="true" />
        Start
      </Button>
    </form>
  );

  const answeredList = question &&
    (phase === "question" || phase === "closed") &&
    players.length > 0 && (
      <section aria-label="Who has answered" className="space-y-1">
        <ul className="flex flex-wrap gap-1.5">
          {players.map((m) => {
            const done = room.answeredIds.has(m.id);
            return (
              <li
                key={m.id}
                className={cn(
                  "flex min-w-0 items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-xs text-text",
                  done ? "border-success" : "border-border"
                )}
              >
                {done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-sub" aria-hidden="true" />
                )}
                <span className="min-w-0 truncate">{m.name}</span>
                <span className="sr-only">{done ? ", answered" : ", not yet"}</span>
              </li>
            );
          })}
        </ul>
      </section>
    );

  const endGameButton = (
    <Button
      type="button"
      variant="ghost"
      className="gap-1.5"
      onClick={() =>
        room.hasNext || phase === "question" || phase === "closed"
          ? setConfirmFinish(true)
          : room.finish()
      }
    >
      <Flag className="h-4 w-4" aria-hidden="true" />
      End game
    </Button>
  );

  const nextButton = (
    <Button
      type="button"
      variant="toolkit"
      className="gap-1.5"
      onClick={() => (lastQuestion ? room.finish() : room.next())}
    >
      {lastQuestion ? "Finish" : "Next question"}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Button>
  );

  let body: ReactNode;
  if (setup || !g) {
    body = settings;
  } else if ((phase === "question" || phase === "closed") && question && screen) {
    body = (
      <div className="space-y-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <p className="font-data text-sm text-text">
            {answeredLine(screen.answered, players.length)}
            {phase === "closed" ? ". Answers are closed." : "."}
          </p>
          {phase === "question" && <QuizTimer key={question.id} timer={screen.timer} />}
        </div>
        <QuizQuestionView question={question} headingRef={stepRef} />
        {answeredList}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="toolkit" className="gap-1.5" onClick={() => room.reveal()}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Reveal
          </Button>
          {phase === "question" && (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => room.close()}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Close now
            </Button>
          )}
          {phase === "question" && screen.timer && (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              aria-label={`${QUIZ_ADD_SECONDS} s more`}
              onClick={() => room.addSeconds(QUIZ_ADD_SECONDS)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {QUIZ_ADD_SECONDS} s
            </Button>
          )}
          <Button type="button" variant="outline" className="gap-1.5" onClick={() => room.skip()}>
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Skip
          </Button>
          {endGameButton}
        </div>
      </div>
    );
  } else if (phase === "reveal" && question && screen?.reveal) {
    body = (
      <div className="space-y-3">
        <h2 ref={stepRef} tabIndex={-1} className="text-base font-semibold text-text outline-none">
          Answer to question {question.n} of {question.of}
        </h2>
        <QuizRevealBars question={question} reveal={screen.reveal} headingLevel={3} />
        <div className="flex flex-wrap gap-2">
          {nextButton}
          {g.board === "each" && (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => room.openBoard()}
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              Leaderboard
            </Button>
          )}
          {!lastQuestion && endGameButton}
        </div>
      </div>
    );
  } else if (phase === "board" && screen?.board) {
    body = (
      <div className="space-y-3">
        <h2 ref={stepRef} tabIndex={-1} className="text-base font-semibold text-text outline-none">
          Leaderboard after question {lastN.current} of {g.of}
        </h2>
        <QuizBoard rows={screen.board} top={10} headingLevel={3} title="Top 10" />
        <div className="flex flex-wrap gap-2">
          {nextButton}
          {!lastQuestion && endGameButton}
        </div>
      </div>
    );
  } else {
    // Done.
    body = (
      <div className="space-y-3">
        <h2
          ref={stepRef}
          tabIndex={-1}
          className="break-words text-base font-semibold text-text outline-none"
        >
          {g.title}: the quiz is over
        </h2>
        {screen?.board ? (
          <QuizBoard rows={screen.board} top={3} title="Top 3" headingLevel={3} showGain={false} />
        ) : (
          <p className="text-sm text-sub">This quiz showed no leaderboard.</p>
        )}
        {result && (
          <p className="text-sm text-sub">
            {result.players} {result.players === 1 ? "player" : "players"},{" "}
            {result.questions.length} {result.questions.length === 1 ? "question" : "questions"}{" "}
            played.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {onSave && (
            <Button
              type="button"
              variant="toolkit"
              className="gap-1.5"
              disabled={!result || saved}
              onClick={saveNow}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {saved ? "Results saved" : "Save results"}
            </Button>
          )}
          {game && (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => (unsaved ? setConfirmAnother(true) : setSetup(true))}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Start another game
            </Button>
          )}
        </div>
        {onSave && (
          <p className="text-xs text-sub">
            Save results keeps how many got each question right, without names.
          </p>
        )}
      </div>
    );
  }

  return (
    <section
      ref={panelRef}
      aria-label={`${toolName}: live quiz room`}
      className="space-y-4 rounded-lg border border-accent/30 bg-card p-3 sm:p-4"
    >
      {!ready ? (
        // End room is here too: a room that never opens must not hold the host.
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 text-sm text-sub">
            {status === "preparing" ? "Preparing the quiz…" : "Connecting to the room…"}
          </p>
          <Button type="button" variant="outline" onClick={() => room.end()}>
            End room
          </Button>
        </div>
      ) : (
        <div className="space-y-1">
          <VisitorRoomChip
            tool={tool}
            code={session.code}
            memberCount={room.members.length}
            isHost
            onEnd={() => setConfirmEnd(true)}
            linkFragment={fingerprint ? `#k=${fingerprint}` : undefined}
            onBigScreen={big.show}
          />
          <p className="text-xs text-sub">
            Share it with Copy link or Show QR code: both carry the key that shows the questions
            come from you. {QUIZ_HOST_SEEN_LINE}
          </p>
        </div>
      )}
      <RoomBigScreen
        {...big.props}
        tool={tool}
        toolName={toolName}
        code={session.code}
        linkFragment={fingerprint ? `#k=${fingerprint}` : undefined}
        memberCount={room.members.length}
        timer={screen?.timer ?? null}
        reactions={extras.reactions}
      >
        <QuizBigScreenView screen={screen} />
      </RoomBigScreen>

      {room.impersonated && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            Someone sent an answer under another person&apos;s name, and it was refused. If it
            wasn&apos;t them, end the room and share a new link.
          </span>
        </p>
      )}

      {body}

      <RoomReactions extras={extras} />

      {room.members.some((m) => m.id !== room.selfId) && (
        <RoomMemberList
          members={room.members}
          selfId={room.selfId}
          hostId={room.selfId}
          removedIds={room.removedIds}
          onRemove={(id, name) => {
            room.kick(id);
            setNotice(
              `Removed ${name}, and their row on the leaderboard. If they come back, end the room and share a new link.`
            );
          }}
        />
      )}
      {notice && (
        <p role="status" className="text-xs text-sub">
          {notice}
        </p>
      )}

      <ConfirmDialog
        open={confirmFinish}
        onOpenChange={setConfirmFinish}
        title="End the game now?"
        description="The questions not played yet are left out, and a question still open counts as skipped."
        picture={null}
        confirmLabel="End game"
        onConfirm={() => room.finish()}
      />
      <ConfirmDialog
        open={confirmAnother}
        onOpenChange={setConfirmAnother}
        title="Start another game?"
        description="This game's results aren't saved. Another game clears them."
        confirmLabel="Start another game"
        onConfirm={() => setSetup(true)}
      />
      <ConfirmDialog
        open={confirmEnd}
        onOpenChange={setConfirmEnd}
        title="End the live quiz?"
        description={
          unsaved
            ? "Everyone in the room is disconnected. The results aren't saved yet: they stay here until you save or close them."
            : "Everyone in the room is disconnected, and this browser forgets who answered what."
        }
        picture={null}
        confirmLabel="End room"
        onConfirm={() => room.end()}
      />
      <IdlePromptDialog
        open={room.idlePrompt}
        onKeepOpen={room.keepOpen}
        onEnd={() => room.end()}
        note={onSave ? QUIZ_IDLE_NOTE : undefined}
      />
    </section>
  );
}
