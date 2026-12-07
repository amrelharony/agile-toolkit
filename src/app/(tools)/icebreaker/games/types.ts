import type { SaveQuizResult } from "@/components/collab/quiz-room";
import type { IceBreaker } from "@/lib/constants/icebreakers";
import type { GameSession } from "@/lib/icebreaker/session";
import type { QuizGame } from "@/lib/quiz/game";

/**
 * What the game panel hands each game's chunk. The chunk renders the game's
 * setup and its play on this screen; it never renders the live room: it
 * hands the panel a game for everyone's phones (`playLive`), and the panel's
 * one room plays it. So no change of chunk can unmount a room.
 */
export interface GameApi {
  session: GameSession;
  activity: IceBreaker;
  /** The page's headcount (People), or null for any size. */
  people: number | null;
  /** A live room is open on the page. */
  roomOpen: boolean;
  /**
   * The game the panel's room plays, once `playLive` handed it over; null
   * before that, after a start on this screen, Close the game or a reload.
   */
  liveGame: QuizGame | null;
  /**
   * The setup changed after `playLive`: the room's game becomes `game` (null
   * takes it back), but only while no room is open. An open room keeps the
   * game it has, so the setup locks what feeds it while `roomOpen`.
   */
  refreshLive: (game: QuizGame | null) => void;
  /** Change the session (this tab only). */
  update: (fn: (s: GameSession) => GameSession) => void;
  /**
   * Start on this screen: the session takes `patch`, the use is recorded
   * (once a day, with Undo) and the start logged, then `then` runs (a
   * game's own start, such as its clock). Asks first while a room is open,
   * since a new game ends it; nothing runs if the host keeps the room.
   */
  playHere: (patch?: Partial<GameSession>, then?: () => void) => void;
  /** Start on everyone's phones with `game`: as `playHere`, and the panel's room gets the game. */
  playLive: (
    game: QuizGame,
    patch?: Partial<GameSession>,
    onSave?: SaveQuizResult,
    then?: () => void
  ) => void;
  /** Keep a round in the session log (and log it, without its text). */
  saveRound: (round: { prompt: string; totals?: readonly number[]; note?: string }) => void;
  /** Back to the setup: the rounds kept so far stay. */
  backToSetup: () => void;
  /**
   * Whether the play view that just mounted should take focus (the host
   * pressed Play on this screen), once; never on a reload.
   */
  takeFocus: () => boolean;
}
