"use client";

/**
 * The participant's side of a live quiz, at `/join/<tool>/<code>`: the
 * question with its options lettered as on the big screen, "Lock in", then
 * the answer with how they did, the leaderboard when the host shows it,
 * and the end. Mounted by the join page after consent, for a link that
 * carries the host's key (`#k=`); it checks the fragment again itself.
 *
 * What it keeps: the picks this tab locked in, for its session only (a
 * refresh still shows them as locked), until the room is over or they
 * leave; then they go, so the end says nothing they answered was kept.
 * The first answer to a question is final. Focus goes to the first option
 * on each new question, to the "Locked in" note after an answer, to the
 * question when the host closes it before they answered, and to how they
 * did once the answer shows; each of those is said once. A question's
 * countdown says "10 seconds left." once and time's up once (so a question
 * whose time ran out isn't said to be closed as well). If
 * someone answered under this tab's name first, it says so and how to join
 * again. It renders its own end states, focused and announced.
 */

import { useEffect, useRef, useState, type JSX } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { VisitorRoomChip } from "@/components/collab/visitor-room-chip";
import { RoomClosedPanel, signedRoomClosedCopy } from "@/components/collab/room-closed-panel";
import { RoomReactions } from "@/components/collab/room-reactions";
import { RoomWaitingLine } from "@/components/collab/room-waiting-line";
import { AmrBeside } from "@/components/shared/amr-still";
import { useTimerNow } from "@/components/collab/room-countdown";
import { QuizAnswerForm } from "@/components/quiz/quiz-answer-form";
import { QuizPrompt } from "@/components/quiz/quiz-question-view";
import { optionLetter } from "@/lib/quiz/game";
import { listAnd } from "@/lib/charts/chart-text";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { useRoomExtras } from "@/lib/realtime/use-room-extras";
import { isRoomTimerUp } from "@/lib/realtime/room-timer";
import { visitorRoomsEnabled, type VisitorIdentity } from "@/lib/realtime/visitor-rooms";
import { readVoteLinkFragment, type VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { isSignedRoomClosed } from "@/lib/realtime/use-signed-room";
import type {
  QuizQuestionWire,
  QuizRefusal,
  QuizRoomTool,
} from "@/lib/realtime/quiz-room/protocol";
import {
  useQuizRoom,
  type MyQuizResult,
  type QuizScreen,
  type QuizSendResult,
} from "@/lib/realtime/quiz-room/use-quiz-room";
import { AMR_ANSWER_LOCKED } from "@/lib/mascot/pictures/answer-locked";
import { AMR_QUIZ_LOBBY } from "@/lib/mascot/pictures/quiz-lobby";
import { AMR_RESULTS_ARE_IN } from "@/lib/mascot/pictures/results-are-in";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { QuizBoard, QuizPlace, pointsText } from "./quiz-board";
import { QuizRevealBars, revealAnswerSentence } from "./quiz-reveal";
import { QuizTimer } from "./quiz-timer";

export interface QuizJoinRoomProps {
  tool: QuizRoomTool;
  /** Shown in the heading, e.g. "Quiz". */
  toolName: string;
  code: string;
  identity: VisitorIdentity;
  onLeave: () => void;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

/** Why answering is off once a question's time ran out or the host closed it. */
export const QUIZ_TIME_UP = "Time's up";

/** Said once when the host closes a question this tab hadn't answered, unless its countdown said time's up. */
export const QUIZ_ANSWERS_CLOSED = "Answers are closed.";

/**
 * What the others in the room see of this person, under the heading. The
 * counts after each question can give a pick away in a small room, as the
 * consent says, so it never promises the picks stay hidden.
 */
export const QUIZ_SEEN_LINE =
  "Others see your name and whether you've answered. After each question everyone sees how many picked each answer, which in a small room can show who picked what.";

/** The end panel's line on what this browser kept (`useQuizRoom` clears the picks). */
export const QUIZ_NOTHING_KEPT = "Nothing you answered was kept in this browser.";

/** What the id-grab victim reads. */
export const QUIZ_IMPERSONATED_TEXT =
  "Someone answered under your name in this room. Open the link in a new tab to join again.";

/** What a refusal from the host means for the person. */
export function quizRefusalText(why: QuizRefusal): string {
  switch (why) {
    case "closed":
    case "late":
      return `${QUIZ_TIME_UP}: your answer arrived after the question closed, so it doesn't count.`;
    case "already":
      return "The host already has your answer to this question.";
    case "bad-answer":
      return "That answer couldn't be used. Pick again and lock it in.";
    case "not-yours":
      return QUIZ_IMPERSONATED_TEXT;
    case "full":
      return "The leaderboard is full, so your answers can't be scored in this game.";
    case "not-admitted":
      return "The host's browser doesn't take answers from this tab as you. Leave, then join again from the link.";
    default:
      return "The host's browser didn't take that answer.";
  }
}

/** A send's result in the answer form's words (`QuizAnswerForm` takes the vote kit's). */
export function quizSubmitResult(r: QuizSendResult): VoteSubmitResult {
  switch (r) {
    case "sent":
      return "sent";
    case "already":
      return "already-answered";
    case "closed":
    case "late":
      return "closed";
    case "bad-answer":
      return "incomplete";
    default:
      return "failed";
  }
}

/** What the person hears and reads once the answer shows. */
export function myRevealLine(
  screen: QuizScreen,
  result: MyQuizResult | null,
  answered: boolean
): string {
  const q = screen.question;
  const r = screen.reveal;
  if (!q || !r) return "";
  if (q.kind === "poll") return answered ? "Thanks: the picks are in." : "The picks are in.";
  const answer = revealAnswerSentence(q, r.correct);
  if (!answered || !result) return `You didn't answer this one. ${answer}`;
  const board = screen.game?.board ?? "end";
  const points =
    board !== "never" && result.points !== null && result.points > 0
      ? ` Plus ${pointsText(result.points)}.`
      : "";
  if (result.right) return `Right.${points}`;
  if (result.fraction > 0) return `Partly right.${points} ${answer}`;
  return `Not this time. ${answer}`;
}

export function QuizJoinRoom(props: QuizJoinRoomProps): JSX.Element {
  const [fingerprint, setFingerprint] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setFingerprint(readVoteLinkFragment(window.location.hash));
  }, []);

  if (!visitorRoomsEnabled()) {
    return (
      <main className="mx-auto min-h-screen-dvh w-full max-w-3xl px-4 py-6">
        <RoomClosedPanel
          title="Live rooms are off"
          body="This site isn't running live rooms right now."
          onLeave={props.onLeave}
          headingLevel={1}
        />
      </main>
    );
  }
  if (fingerprint === undefined) {
    return (
      <main className="mx-auto min-h-screen-dvh w-full max-w-3xl px-4 py-6">
        <p role="status" className="text-sm text-sub">
          Opening the room…
        </p>
      </main>
    );
  }
  if (fingerprint === null) {
    return (
      <main className="mx-auto min-h-screen-dvh w-full max-w-3xl px-4 py-6">
        <RoomClosedPanel
          {...signedRoomClosedCopy("bad-link", null)}
          onLeave={props.onLeave}
          headingLevel={1}
        />
      </main>
    );
  }
  return <ParticipantQuizRoom {...props} hostFingerprint={fingerprint} />;
}

function ParticipantQuizRoom({
  tool,
  toolName,
  code,
  identity,
  onLeave,
  crypto,
  hostFingerprint,
}: QuizJoinRoomProps & { hostFingerprint: string }) {
  const room = useQuizRoom({
    role: "participant",
    tool,
    code,
    identity,
    hostFingerprint,
    crypto,
  });
  // Reactions only: the question's countdown travels in the quiz's state.
  const extras = useRoomExtras(room.extras, { timer: false });
  const announce = useAnnounce();
  const { status, hostName, screen, mine } = room;
  const closed = isSignedRoomClosed(status);
  const question = screen?.question ?? null;
  const phase = screen?.phase ?? "lobby";
  const now = useTimerNow(phase === "question" ? (screen?.timer ?? null) : null);
  const timeUp =
    phase === "closed" ||
    (phase === "question" && screen?.timer ? isRoomTimerUp(screen.timer, now) : false);

  const answerRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);

  // Joined: said once.
  const lastStatus = useRef(status);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = status;
    if (prev === status || status !== "live") return;
    announce(
      hostName ? `You joined the live quiz hosted by ${hostName}.` : "You joined the live quiz."
    );
  }, [status, hostName, announce]);

  // Whether the question's countdown ran out on this device (it then said
  // time's up itself), as of the last render while the question was open.
  const ranOutRef = useRef<{ q: string | null; up: boolean }>({ q: null, up: false });
  if (phase === "question") {
    ranOutRef.current = {
      q: question?.id ?? null,
      up: screen?.timer ? isRoomTimerUp(screen.timer, now) : false,
    };
  }

  // A new question, the answer, the board, the end: focus and say each once.
  const stepKey = screen ? `${screen.game?.id ?? ""}:${phase}:${question?.id ?? ""}` : "";
  const lastStep = useRef("");
  const revealLine =
    screen && phase === "reveal" ? myRevealLine(screen, room.myResult, mine !== null) : "";
  useEffect(() => {
    if (!stepKey || stepKey === lastStep.current) return;
    lastStep.current = stepKey;
    if (phase === "question" && question) {
      announce(`Question ${question.n} of ${question.of}.`);
      window.setTimeout(() => {
        answerRef.current
          ?.querySelector<HTMLElement>("input:not([disabled]), button[data-unplaced]")
          ?.focus();
      }, 0);
    } else if (phase === "closed" && question && !mine) {
      // Close now, Amr's close, or no time limit: nothing else says so, and
      // Lock in turning off would leave focus nowhere.
      const ranOut = ranOutRef.current.q === question.id && ranOutRef.current.up;
      if (!ranOut) announce(QUIZ_ANSWERS_CLOSED);
      window.setTimeout(() => promptRef.current?.focus(), 0);
    } else if (phase === "reveal") {
      announce(revealLine);
      window.setTimeout(() => resultRef.current?.focus(), 0);
    } else if (phase === "board") {
      announce("The host is showing the leaderboard.");
      window.setTimeout(() => boardRef.current?.focus(), 0);
    } else if (phase === "done") {
      // Focus alone: the heading it lands on says "The quiz is over", so an
      // announcement too would be read twice.
      window.setTimeout(() => endRef.current?.focus(), 0);
    }
    // Once per step: the line is read as it stands then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  const handleLeave = () => {
    room.leave();
    onLeave();
  };

  const board = screen?.board ?? null;
  const myRow = board?.find((r) => r.id === room.selfId) ?? null;

  const revealHeading = (
    <h2
      ref={resultRef}
      tabIndex={-1}
      className="break-words text-lg font-semibold text-text outline-none"
    >
      {revealLine}
    </h2>
  );

  return (
    <main className="mx-auto min-h-screen-dvh w-full max-w-3xl space-y-5 px-4 py-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-xl font-bold text-text">
            {screen?.game?.title ?? `Live ${toolName}`}
          </h1>
          <p className="text-sm text-sub">
            {hostName
              ? `Hosted by ${hostName}. You are ${identity.name}.`
              : `You are ${identity.name}.`}{" "}
            {QUIZ_SEEN_LINE}
          </p>
        </div>
        {!closed && (
          <VisitorRoomChip
            tool={tool}
            code={code}
            memberCount={room.members.length}
            isHost={false}
            onLeave={handleLeave}
            linkFragment={`#k=${hostFingerprint}`}
          />
        )}
      </header>

      {closed ? (
        <RoomClosedPanel
          {...signedRoomClosedCopy(status, room.endReason, QUIZ_NOTHING_KEPT)}
          onLeave={onLeave}
        />
      ) : status !== "live" || !screen ? (
        <div className="space-y-3">
          <RoomWaitingLine waiting={status === "waiting" || status === "live"}>
            {status === "waiting" || status === "live"
              ? "Waiting for the host…"
              : "Connecting to the room…"}
          </RoomWaitingLine>
          <Button type="button" variant="outline" onClick={handleLeave}>
            Leave
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {room.impersonated && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <span>{QUIZ_IMPERSONATED_TEXT}</span>
            </p>
          )}

          {!screen.game && (
            // Not a live region: the count changes with every join, and
            // joining was already said ("You joined the live quiz…").
            <AmrBeside picture={AMR_QUIZ_LOBBY} size="md">
              <p className="text-sm text-sub">
                Waiting for the host to start the quiz. {screen.here}{" "}
                {screen.here === 1 ? "player" : "players"} here.
              </p>
            </AmrBeside>
          )}

          {(phase === "question" || phase === "closed") && question && (
            <section className="min-w-0 space-y-4" aria-label={`Question ${question.n}`}>
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-60">
                  <QuizPrompt question={question} headingRef={promptRef} trail />
                </div>
                {phase === "question" && <QuizTimer key={question.id} timer={screen.timer} />}
              </div>
              {mine ? (
                <LockedNote
                  key={question.id}
                  locked={mine.status === "locked"}
                  question={question}
                  pick={mine.pick}
                />
              ) : (
                <div ref={answerRef} className="min-w-0">
                  <QuizAnswerForm
                    key={question.id}
                    question={question}
                    disabledReason={
                      room.impersonated
                        ? "This tab can't answer under your name."
                        : timeUp
                          ? QUIZ_TIME_UP
                          : null
                    }
                    onSubmit={async (pick) => quizSubmitResult(await room.send(pick))}
                  />
                </div>
              )}
              <p className="text-xs text-sub">
                {screen.answered} of {Math.max(screen.answered, screen.here)} answered.
              </p>
            </section>
          )}

          {room.lastRefusal && room.lastRefusal !== "not-yours" && (
            <p role="alert" className="text-sm text-danger">
              {quizRefusalText(room.lastRefusal)}
            </p>
          )}
          {room.unconfirmed && !mine && (
            <p role="alert" className="text-sm text-danger">
              The host&apos;s browser didn&apos;t confirm your answer, so it may not count. Pick it
              again and lock it in.
            </p>
          )}

          {phase === "reveal" && question && screen.reveal && (
            <section className="min-w-0 space-y-3" aria-label={`Answer to question ${question.n}`}>
              {/* A poll's picks only: right or wrong, a graded answer gets no picture. */}
              {question.kind === "poll" && screen.reveal.counts ? (
                <AmrBeside picture={AMR_RESULTS_ARE_IN}>{revealHeading}</AmrBeside>
              ) : (
                revealHeading
              )}
              <QuizRevealBars
                question={question}
                reveal={screen.reveal}
                picked={mine?.pick ?? null}
                headingLevel={3}
              />
            </section>
          )}

          {phase === "board" && board && (
            <div ref={boardRef} tabIndex={-1} className="outline-none">
              <QuizBoard rows={board} top={10} selfId={room.selfId} amr />
              {myRow && myRow.rank > 10 && (
                <div className="mt-3 flex min-w-0 items-center gap-3">
                  <QuizPlace rank={myRow.rank} size="lg" />
                  <p className="min-w-0 text-sm text-text">
                    You&apos;re number {myRow.rank}, with {pointsText(myRow.points)}.
                  </p>
                </div>
              )}
            </div>
          )}

          {phase === "done" && (
            <section className="min-w-0 space-y-3">
              <AmrBeside picture={AMR_WELL_PLAYED}>
                <h2
                  ref={endRef}
                  tabIndex={-1}
                  className="text-lg font-semibold text-text outline-none"
                >
                  The quiz is over
                </h2>
              </AmrBeside>
              {board ? (
                <>
                  <QuizBoard
                    rows={board}
                    top={3}
                    title="Top 3"
                    selfId={room.selfId}
                    headingLevel={3}
                    showGain={false}
                  />
                  {myRow && (
                    <div className="flex min-w-0 items-center gap-3">
                      <QuizPlace rank={myRow.rank} size="xl" />
                      <p className="min-w-0 text-lg font-medium text-text">
                        You came {ordinal(myRow.rank)}, with {pointsText(myRow.points)}.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-sub">
                  Thanks for playing. The host keeps no leaderboard for this quiz.
                </p>
              )}
            </section>
          )}

          <RoomReactions extras={extras} />
        </div>
      )}
    </main>
  );
}

/** "Your answer: B. Sprint Goal" / "Your answers: A and C." / "Your order: C, A, B, D." */
export function lockedPickText(q: QuizQuestionWire, pick: readonly number[]): string {
  if (q.kind === "order") return `Your order: ${pick.map(optionLetter).join(", ")}.`;
  if (pick.length === 1)
    return `Your answer: ${optionLetter(pick[0])}. ${q.options[pick[0]] ?? ""}`;
  return `Your answers: ${listAnd(pick.map(optionLetter))}.`;
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th, 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * "Locked in": it replaces the form (and the focused button), so it takes
 * focus on its heading, and says it once.
 */
function LockedNote({
  locked,
  question,
  pick,
}: {
  locked: boolean;
  question: QuizQuestionWire;
  pick: readonly number[];
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const announce = useAnnounce();
  useEffect(() => {
    headingRef.current?.focus();
    announce("Locked in.");
    // Once, when the answer replaces the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <section className="min-w-0 rounded-lg border border-border bg-card p-3">
      <AmrBeside picture={AMR_ANSWER_LOCKED} size="md">
        <div className="space-y-3">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-base font-semibold text-text outline-none"
          >
            Locked in
          </h2>
          <p className="break-words text-sm text-text">{lockedPickText(question, pick)}</p>
          <p className="text-xs text-sub">
            {locked
              ? "The host has your answer. It shows once the host reveals the answer."
              : "Sending your answer to the host's browser…"}
          </p>
        </div>
      </AmrBeside>
    </section>
  );
}
