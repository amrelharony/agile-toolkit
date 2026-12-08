/**
 * The quiz-room kit's UI. Tools mount `QuizRoomHost` (Quiz, Know Each
 * Other's Guess the teammate, Ice Breaker's games); the `/join` page mounts
 * `QuizJoinRoom` (lazily, after consent). `QuizBoard`, `QuizRevealBars`,
 * `QuizTimer` and `QuizBigScreenView` are the pieces both compose.
 *
 * Only `QuizRoomHost` is exported from here, with the others' types: a tool
 * page that imports this file would otherwise download the participant's
 * room (its room hook, the realtime code and the QR code) and the views up
 * front, though the host's own room loads only once it opens. Import those
 * from their own files (`/join` loads `QuizJoinRoom` from ./quiz-join-room
 * dynamically).
 */

export { QuizRoomHost, type QuizRoomHostProps, type SaveQuizResult } from "./quiz-room-host";
export type { QuizJoinRoomProps } from "./quiz-join-room";
export type { QuizBoardProps } from "./quiz-board";
export type { QuizRevealBarsProps } from "./quiz-reveal";
export type { QuizTimerProps } from "./quiz-timer";
export type { QuizBigScreenViewProps } from "./quiz-big-screen-view";
