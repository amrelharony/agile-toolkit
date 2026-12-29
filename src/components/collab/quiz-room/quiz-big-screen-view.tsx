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

import { Meter } from "@/components/ink/meter";
import { Tally } from "@/components/ink/tally";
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

/** The most answers drawn as slips; a fuller room is a tube filling up. */
const SLIPS_MAX = 24;

/**
 * An answer in for each slip, out of the people here. They are all alike and
 * fill from the left, so they say how many and never who.
 */
function AnswersIn({ answered, here }: { answered: number; here: number }) {
  const of = Math.max(answered, here);
  if (of < 1) return null;
  if (of > SLIPS_MAX) return <Meter value={answered} max={of} places={4} className="max-w-xl" />;
  return (
    <Tally
      shape="slip"
      count={answered}
      of={of}
      limit={SLIPS_MAX}
      className="flex gap-1"
      itemClassName="h-8 w-8"
    />
  );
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
        <QuizQuestionView question={question} size="lg" trail />
        <div className="space-y-2">
          <AnswersIn answered={screen.answered} here={screen.here} />
          <p className="font-data text-xl text-sub">
            {answeredLine(screen.answered, screen.here)}
            {phase === "closed" ? ". Answers are closed." : ""}
          </p>
        </div>
      </div>
    );
  }
  return <p className="text-2xl font-semibold">{game.title}</p>;
}
