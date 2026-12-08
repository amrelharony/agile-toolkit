/**
 * The quiz's caps and kinds (Quiz, Ice Breaker and Know Each Other's game).
 *
 * A leaf with no imports. `workspace-types.ts` imports only its types; the
 * quiz library (`bank.ts`), the `workspace.quiz_bank` CRUD and the quiz
 * room's protocol import its values. So `/join` and the realtime code never
 * import `workspace-types.ts`, and `TOOL_LIST_MAX` holds no quiz keys.
 */

/** A question's kinds. `poll` has no right answer (Would You Rather). */
export const QUIZ_ITEM_KINDS = ["single", "multi", "truefalse", "order", "poll"] as const;
export type QuizItemKind = (typeof QUIZ_ITEM_KINDS)[number];

/** When a live quiz shows its leaderboard: after each question, at the end, or never. */
export const QUIZ_BOARD_MODES = ["each", "end", "never"] as const;
export type QuizBoardMode = (typeof QUIZ_BOARD_MODES)[number];

/** A live quiz shows its leaderboard at the end unless the host picks otherwise. */
export const QUIZ_DEFAULT_BOARD: QuizBoardMode = "end";

/** Where a live quiz is: waiting to start, a question open, closed, its answer shown, the leaderboard, or over. */
export type QuizPhase = "lobby" | "question" | "closed" | "reveal" | "board" | "done";

/** A question's time limits in seconds; 0 is no time limit. */
export const QUIZ_SECONDS_CHOICES = [0, 10, 20, 30, 60, 90, 120] as const;
export type QuizSeconds = (typeof QUIZ_SECONDS_CHOICES)[number];

/** A question's time limit when neither it nor its quiz sets one. */
export const QUIZ_DEFAULT_SECONDS: QuizSeconds = 30;

/** Text lengths, option counts and list sizes for quizzes and games. */
export const QUIZ_CAPS = {
  title: 120,
  about: 1000,
  prompt: 240,
  option: 120,
  minOptions: 2,
  maxOptions: 6,
  explain: 400,
  tags: 5,
  tag: 30,
  bankItems: 80,
  gameItems: 50,
} as const;

/** A poll's picks show only from this many answers (MIN_SAMPLE.anonymous; a test pins it). */
export const QUIZ_POLL_MIN_ANSWERS = 3;
