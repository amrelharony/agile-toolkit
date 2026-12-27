/**
 * A live quiz on the big screen, drawn large inside `RoomBigScreen` (which
 * adds the join code, the QR code, who's in, the countdown and the
 * reactions): the question with its options lettered A to F, "12 of 18
 * answered", the answer with its bars, the top 10 on the leaderboard, and
 * the top 3 at the end. Only what the room's state carries: the board as
 * the host's board mode allows, never who picked what.
 *
 * Nothing in it is a control. Pure view: no hooks, no AI, no realtime.
 */

import { QuizQuestionView } from "@/components/quiz/quiz-question-view";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_QUIZ_LOBBY } from "@/lib/mascot/pictures/quiz-lobby";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import type { QuizScreen } from "@/lib/realtime/quiz-room/use-quiz-room";
import { QuizBoard } from "./quiz-board";
import { QuizRevealBars } from "./quiz-reveal";

export interface QuizBigScreenViewProps {
  screen: QuizScreen | null;
}

/** "12 of 18 answered". */
export function answeredLine(answered: number, here: number): string {
  return `${answered} of ${Math.max(answered, here)} answered`;
}

export function QuizBigScreenView({ screen }: QuizBigScreenViewProps) {
  if (!screen || !screen.game) {
    return (
      <AmrBeside picture={AMR_QUIZ_LOBBY} size="md">
        <div className="space-y-2">
          <p className="text-2xl font-semibold">The quiz starts in a moment.</p>
          <p className="text-lg text-sub">
            {screen?.here ?? 0} {screen?.here === 1 ? "player" : "players"} here.
          </p>
        </div>
      </AmrBeside>
    );
  }
  const { phase, question, reveal, board, game } = screen;
  if (phase === "done") {
    return (
      <div className="space-y-4">
        <AmrBeside picture={AMR_WELL_PLAYED} size="md">
          <h2 className="break-words text-3xl font-semibold">{game.title}: that&apos;s the end</h2>
        </AmrBeside>
        {board ? (
          <QuizBoard
            rows={board}
            top={3}
            title="Top 3"
            size="lg"
            headingLevel={3}
            showGain={false}
          />
        ) : (
          <p className="text-lg text-sub">Thanks for playing.</p>
        )}
      </div>
    );
  }
  if (phase === "board" && board) {
    return <QuizBoard rows={board} top={10} size="lg" />;
  }
  if (phase === "reveal" && question && reveal) {
    return <QuizRevealBars question={question} reveal={reveal} size="lg" />;
  }
  if (question) {
    return (
      <div className="space-y-4">
        <QuizQuestionView question={question} size="lg" />
        <p className="font-data text-xl text-sub">
          {answeredLine(screen.answered, screen.here)}
          {phase === "closed" ? ". Answers are closed." : ""}
        </p>
      </div>
    );
  }
  return <p className="text-2xl font-semibold">{game.title}</p>;
}
