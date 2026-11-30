/**
 * The quiz-room kit's UI. Tools mount `QuizRoomHost` (Quiz, Know Each
 * Other's Guess the teammate, Ice Breaker's games); the `/join` page mounts
 * `QuizJoinRoom` (lazily, after consent). `QuizBoard`, `QuizRevealBars`,
 * `QuizTimer` and `QuizBigScreenView` are the pieces both compose.
 */

export { QuizRoomHost, type QuizRoomHostProps, type SaveQuizResult } from "./quiz-room-host";
export {
  QuizJoinRoom,
  QUIZ_IMPERSONATED_TEXT,
  QUIZ_TIME_UP,
  quizRefusalText,
  quizSubmitResult,
  type QuizJoinRoomProps,
} from "./quiz-join-room";
export { QuizBoard, pointsText, type QuizBoardProps } from "./quiz-board";
export {
  QuizRevealBars,
  QUIZ_POLL_WITHHELD,
  revealAnswerSentence,
  revealCountLine,
  type QuizRevealBarsProps,
} from "./quiz-reveal";
export { QuizTimer, QUIZ_WARN_AT_SECONDS, type QuizTimerProps } from "./quiz-timer";
export {
  QuizBigScreenView,
  answeredLine,
  type QuizBigScreenViewProps,
} from "./quiz-big-screen-view";
