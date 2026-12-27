"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Square } from "lucide-react";
import { QuizRoomHost, type SaveQuizResult } from "@/components/collab/quiz-room";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { IceBreaker } from "@/lib/constants/icebreakers";
import { getToolById } from "@/lib/constants/tools";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { gameOfActivity, type IcebreakerGame } from "@/lib/icebreaker/games";
import { withRound, type GameMode, type GameSession } from "@/lib/icebreaker/session";
import type { QuizGame } from "@/lib/quiz/game";
import { undoable } from "@/lib/utils/undoable";
import { undoNote } from "@/lib/utils/undo-note";
import {
  openGameSession,
  setGameSession,
  updateGameSession,
  useIcebreakerGameTab,
} from "./game-store";
import type { GameApi } from "./games/types";

const loading = () => <p className="text-sm text-sub">Getting the game ready…</p>;

/** One chunk per game, loaded when that game opens. */
const GAMES: Partial<Record<IcebreakerGame, ComponentType<GameApi>>> = {
  "two-truths": dynamic(
    part(() => import("./games/two-truths").then((m) => m.TwoTruthsGame)),
    {
      ssr: false,
      loading,
    }
  ),
  rather: dynamic(
    part(() => import("./games/rather").then((m) => m.RatherGame)),
    {
      ssr: false,
      loading,
    }
  ),
  spectrum: dynamic(
    part(() => import("./games/spectrum").then((m) => m.SpectrumGame)),
    {
      ssr: false,
      loading,
    }
  ),
  draw: dynamic(
    part(() => import("./games/draw").then((m) => m.DrawGame)),
    { ssr: false, loading }
  ),
  bingo: dynamic(
    part(() => import("./games/bingo").then((m) => m.BingoGame)),
    { ssr: false, loading }
  ),
  escape: dynamic(
    part(() => import("./games/escape").then((m) => m.EscapeGame)),
    {
      ssr: false,
      loading,
    }
  ),
};

/** What would end a live room: another game, Close the game, or a new start. */
type RoomEnder = "switch" | "end" | "restart";
const ENDER_TEXT: Readonly<Record<RoomEnder, string>> = {
  switch: "Switching to another game",
  end: "Closing the game",
  restart: "Starting a new game",
};
const ENDER_CONFIRM: Readonly<Record<RoomEnder, string>> = {
  switch: "End it and switch",
  end: "Close the game",
  restart: "End it and start",
};
/** The same, once the room has ended on its own and only its result is left to lose. */
const ENDED_CONFIRM: Readonly<Record<RoomEnder, string>> = {
  switch: "Switch anyway",
  end: "Close the game",
  restart: "Start anyway",
};

/** Whether closing the session loses anything played or typed. */
const holdsWork = (s: GameSession) =>
  Boolean(s.startedAt || s.log.length > 0 || (s.truths?.length ?? 0) > 0 || s.players.length > 0);

/**
 * Each ended game's toast has an id of its own: a reused id would chain the
 * reverts, so Undo on the newer toast would end on the older game.
 */
let endedCount = 0;
const endedToastId = (s: GameSession) => `ib-game-end-${s.game}-${++endedCount}`;

/** Whether two games ask the same questions (a refresh that changes nothing keeps the old one). */
const sameQuestions = (a: QuizGame, b: QuizGame) =>
  JSON.stringify(a.questions) === JSON.stringify(b.questions);

export interface GamePanelProps {
  session: GameSession;
  activity: IceBreaker;
  /** The page's headcount (People). */
  people: number | null;
  /** Another activity asked to play here while this game is open (Play it here, a link). */
  switchTo: IceBreaker | null;
  onSwitchHandled: () => void;
  /** Bumped to move focus to the panel. */
  focusRequest: number;
  /** The game started: record its use (once a day, with Undo). */
  onPlayed: (ib: IceBreaker) => void;
  /** The game closed: the page says where focus goes. */
  onClosed: () => void;
}

/**
 * "Now playing": the game open on the page, below the activity on screen.
 * It holds the session's game chunk and, alone, the page's one live room
 * (`QuizRoomHost`) and the dialog that ends it, so Random Pick, Browse All,
 * Load example and a link to another activity never unmount a game or its
 * room. Until the room opens, the game handed over follows the setup (the
 * game's `refreshLive`); once it is open, the setup locks what feeds it, and
 * the room plays that game (the kit takes a snapshot at Start): switching
 * to another game, Close the game and a new start while a room is open ask
 * first, then end it for every phone with the signed end. Close the game is
 * not the room's own End game, which ends only the quiz in play. A room
 * that has ended on its own (End room, idle, its time limit) unlocks the
 * setup while its ended panel shows; leaving it asks only while its result
 * isn't saved, and never says it is live.
 */
export function GamePanel({
  session,
  activity,
  people,
  switchTo,
  onSwitchHandled,
  focusRequest,
  onPlayed,
  onClosed,
}: GamePanelProps) {
  const { log } = useHistoryLogger("icebreaker");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const roomHeadingRef = useRef<HTMLHeadingElement>(null);
  const endRoomRef: EndLiveRoomRef = useRef(null);
  const [live, setLive] = useState<{ game: QuizGame; onSave?: SaveQuizResult } | null>(null);
  const [room, setRoom] = useState<{ unsaved: boolean } | null>(null);
  /** The room has ended on its own; only its ended panel (and any unsaved result) is left. */
  const [ended, setEnded] = useState(false);
  const [roomKey, setRoomKey] = useState(0);
  const [pending, setPending] = useState<{ ends: RoomEnder; go: () => void } | null>(null);
  const [focusTick, setFocusTick] = useState(focusRequest);
  const playFocus = useRef(false);
  const liveFocus = useRef(false);
  const roomRef = useRef(room);
  roomRef.current = room;
  const endedRef = useRef(ended);
  endedRef.current = ended;

  // Focus "Now playing" when the page asks (Play it here) or a switch lands.
  useEffect(() => setFocusTick((n) => Math.max(n, focusRequest)), [focusRequest]);
  useEffect(() => {
    if (focusTick === 0) return;
    const el = headingRef.current;
    el?.scrollIntoView?.({ block: "start" });
    el?.focus({ preventScroll: true });
  }, [focusTick]);

  // After Play on everyone's phones, the room's own start button is next.
  useEffect(() => {
    if (!live || !liveFocus.current) return;
    liveFocus.current = false;
    roomHeadingRef.current?.focus();
  }, [live]);

  /**
   * Do `go` now, or ask first while a room is open, or has ended with a
   * result not saved. An ended room with nothing to lose goes at once, with
   * a fresh room panel in place of its ended one.
   */
  const guard = useCallback((ends: RoomEnder, go: () => void) => {
    const open = roomRef.current;
    if (open && (!endedRef.current || open.unsaved)) {
      setPending({ ends, go });
    } else if (open) {
      setRoomKey((k) => k + 1);
      go();
    } else go();
  }, []);

  /** Close this game, and open `next` when switching; Undo brings it back while it held anything. */
  const leave = useCallback(
    (next: IceBreaker | null) => {
      const was = useIcebreakerGameTab.getState().session;
      if (!was) return;
      if (was.startedAt) {
        log(ICEBREAKER_ACTIONS.GAME_ENDED, { game: was.game, rounds: was.log.length });
      }
      setLive(null);
      const nextGame = next ? gameOfActivity(next.id) : null;
      const apply = () =>
        next && nextGame ? openGameSession(nextGame, next.id) : setGameSession(null);
      if (holdsWork(was)) {
        undoable({
          label: `Ended ${activity.name}`,
          id: endedToastId(was),
          apply,
          // Another game played since stays on.
          revert: () => {
            const now = useIcebreakerGameTab.getState().session;
            if (now && holdsWork(now)) undoNote("Not undone: another game has started since.");
            else setGameSession(was);
          },
        });
      } else {
        apply();
      }
      if (next) setFocusTick((n) => n + 1);
      else onClosed();
    },
    [activity.name, log, onClosed]
  );

  // A switch the page asked for: the same game just takes focus.
  const onSwitchHandledRef = useRef(onSwitchHandled);
  onSwitchHandledRef.current = onSwitchHandled;
  useEffect(() => {
    if (!switchTo) return;
    onSwitchHandledRef.current();
    if (switchTo.id === useIcebreakerGameTab.getState().session?.activityId) {
      setFocusTick((n) => n + 1);
      return;
    }
    guard("switch", () => leave(switchTo));
  }, [switchTo, guard, leave]);

  const start = (
    mode: GameMode,
    patch: Partial<GameSession>,
    liveGame?: typeof live,
    then?: () => void
  ) => {
    const now = new Date().toISOString();
    updateGameSession((s) => ({ ...s, ...patch, startedAt: s.startedAt ?? now, mode }));
    log(ICEBREAKER_ACTIONS.GAME_STARTED, { game: session.game, mode });
    onPlayed(activity);
    playFocus.current = mode === "one-screen";
    liveFocus.current = Boolean(liveGame);
    setLive(liveGame ?? null);
    then?.();
  };

  const api: GameApi = {
    session,
    activity,
    people,
    roomOpen: room !== null && !ended,
    liveGame: live?.game ?? null,
    refreshLive: (game) => {
      // An open room keeps its game (the kit takes it at Start, and the
      // setup is locked while the room is open); an ended one is done with it.
      if (roomRef.current && !endedRef.current) return;
      setLive((l) => {
        if (!l) return l;
        if (!game) return null;
        return sameQuestions(l.game, game) ? l : { ...l, game };
      });
    },
    update: updateGameSession,
    playHere: (patch = {}, then) =>
      guard("restart", () => start("one-screen", patch, undefined, then)),
    playLive: (game, patch = {}, onSave, then) =>
      guard("restart", () => start("live", patch, { game, onSave }, then)),
    saveRound: (round) => {
      updateGameSession((s) => withRound(s, round));
      const n = useIcebreakerGameTab.getState().session?.log.at(-1)?.n ?? 0;
      log(ICEBREAKER_ACTIONS.ROUND_SAVED, { game: session.game, round: n });
    },
    backToSetup: () =>
      updateGameSession((s) => {
        const rest = { ...s, bag: [], turn: 0 };
        delete rest.mode;
        return rest;
      }),
    takeFocus: () => {
      const take = playFocus.current;
      playFocus.current = false;
      return take;
    },
  };

  const Game = GAMES[session.game];
  const showRoom = live !== null || room !== null;
  const know = getToolById("know-each-other");

  return (
    <Card className="bg-card border-accent-cyan/30">
      <CardContent className="space-y-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 break-words font-display text-lg font-bold text-text focus-visible:outline-none"
          >
            Now playing: {activity.name}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1"
            onClick={() => guard("end", () => leave(null))}
          >
            <Square aria-hidden="true" />
            Close the game
          </Button>
        </div>

        {Game ? (
          <Game {...api} />
        ) : (
          <p className="text-sm text-sub">This game can&apos;t be played here yet.</p>
        )}

        {showRoom && (
          <section
            aria-labelledby="ib-room-heading"
            className="space-y-3 border-t border-border pt-4"
          >
            <h3
              id="ib-room-heading"
              ref={roomHeadingRef}
              tabIndex={-1}
              className="text-base font-semibold text-text focus-visible:outline-none"
            >
              On everyone&apos;s phones
            </h3>
            <QuizRoomHost
              key={roomKey}
              tool="icebreaker"
              toolName="Ice Breaker"
              game={live?.game ?? null}
              onSave={live?.onSave}
              onLiveChange={setRoom}
              onRoomEndedChange={setEnded}
              endRoomRef={endRoomRef}
              startLabel="Open the room"
            />
          </section>
        )}

        {know && (
          <p className="text-sm text-sub">
            <Link
              href={`${know.path}?tab=game`}
              className="rounded text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:inline-block pointer-coarse:py-3"
            >
              Guess the teammate is in Know Each Other
            </Link>
          </p>
        )}

        <ConfirmDialog
          open={pending !== null}
          onOpenChange={(open) => {
            if (!open) setPending(null);
          }}
          title={
            ended
              ? room?.unsaved
                ? "Lose the room's result?"
                : "The room has ended"
              : "End the live room?"
          }
          description={
            ended
              ? room?.unsaved
                ? `The room on ${activity.name} has ended, and its result isn't saved yet. ${
                    ENDER_TEXT[pending?.ends ?? "end"]
                  } loses it.`
                : `The room on ${activity.name} has ended, with nothing left to save.`
              : `The room on ${activity.name} is still live. ${
                  ENDER_TEXT[pending?.ends ?? "end"]
                } ends it for every phone in it${
                  room?.unsaved ? ", and the result not saved yet is lost." : "."
                }`
          }
          picture={ended && !room?.unsaved ? null : undefined}
          confirmLabel={(ended ? ENDED_CONFIRM : ENDER_CONFIRM)[pending?.ends ?? "end"]}
          cancelLabel={ended && room?.unsaved ? "Keep the result" : "Keep the room"}
          onConfirm={() => {
            const go = pending?.go;
            setPending(null);
            if (!go) return;
            // End the room first, so every phone hears "The host ended the
            // room"; then a fresh room panel, and the switch, end or start
            // (after 3 s whatever happens).
            let done = false;
            const once = () => {
              if (done) return;
              done = true;
              setRoomKey((k) => k + 1);
              go();
            };
            const end = endRoomRef.current;
            if (!end) {
              once();
              return;
            }
            void end().then(once, once);
            window.setTimeout(once, 3000);
          }}
        />
      </CardContent>
    </Card>
  );
}
