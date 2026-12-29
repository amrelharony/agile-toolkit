"use client";

/**
 * The Game tab: Guess the teammate, from the facts people gave for it.
 *
 * - Game facts: up to 3 a person, hidden on screen ("3 facts, hidden until
 *   you play") until "Show facts for Maya" (a toggle, not saved), and
 *   hidden while a game runs. A fact with a "[…]" left in it is refused.
 * - "Set up the game" freezes a deck (lib/know-each-other/game): real
 *   people's facts, or else the example's, never a mix; one fact each or
 *   every fact. Nothing that changes later changes it, but while no game
 *   runs it goes once what it would show changes (a person it names
 *   removed or renamed, one of its facts deleted or reworded): "Set up the
 *   game again." An open room's Start is blocked instead.
 * - "Play on this screen": the quiz kit's runner; the group agrees on a
 *   guess and taps it. "Stop the game" asks first: the score is lost.
 * - "Play on everyone's phones": the base's quiz room, with no `onSave`
 *   (the options are teammates' names, so nothing is saved from the room).
 *   While it is open the page keeps everyone the deck names from Remove.
 *   Once it has ended (End room, idle, its time limit), even before the
 *   host closes its ended panel, it lets them go and the game is over.
 * - At the end of either way, "Game over": keep the facts for another game,
 *   or delete the facts that were played (with Undo). The facts a game
 *   reached are marked as played. An example game sets, deletes and logs
 *   nothing, and never plays on phones.
 *
 * The page loads this with next/dynamic when the tab first opens, and
 * keeps it mounted from then on, so switching tabs never ends a game. No
 * file of the room imports AI; the fact prompts' Ask Amr (the prompts
 * panel) sends only the prompt list, never a fact, a name or the room.
 */

import dynamic from "next/dynamic";
import { forwardRef, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Dices, Eye, Lock, Play, RotateCcw, Square } from "lucide-react";
import type { EndLiveRoomRef } from "@/components/collab/vote-room/host-vote-room";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { AnswerWheel, questionMarks, type MarkedQuestion } from "@/components/quiz/answer-marks";
import { SectionItemsCard } from "@/components/sectioned/section-items-card";
import { AmrBeside } from "@/components/shared/amr-still";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { cheer } from "@/lib/celebrate/cheer";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { FACTS_ALL, FACTS_ONE } from "@/lib/ink/drawings/options/know-each-other";
import type { InkDrawing } from "@/lib/ink/types";
import { KNOW_GAME_NAME, KNOW_PART_HEADINGS } from "@/lib/know-each-other/credit";
import {
  KNOW_DECK_CHANGED,
  KNOW_DECK_CHANGED_LIVE,
  cardsReached,
  cardsUpTo,
  deckFor,
  deckHolds,
  deckLine,
  deckPeople,
  deckProblem,
  factCounts,
  factsByPerson,
  hiddenFactsLine,
  withFacts,
  withFactsBack,
  withFactsPlayed,
  withoutFacts,
  type DeckCard,
  type DeckWay,
  type KnowDeck,
} from "@/lib/know-each-other/game";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { plural } from "@/lib/know-each-other/words";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { liveQuiz } from "@/lib/quiz/live";
import type { PracticeState, PracticeSummary } from "@/lib/quiz/practice";
import { KNOW_GAME_LIVE_NOTE, KNOW_GAME_SCREEN_NOTE } from "@/lib/site/know-disclosure";
import { GUESS_FACT_LINE } from "@/lib/site/quiz-disclosure";
import { KNOW_MAX, type KnowFact, type KnowProfile } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { SELECT_CLASS } from "./fields";
import type { KnowPageHandle, KnowStopRef } from "./know-handle";
import { FactCard, FactCards } from "./pictures";
import { PromptsPanel } from "./prompts-panel";

const TOOL_ID = "know-each-other";

const loading = (what: string) =>
  function Loading() {
    return (
      <p role="status" className="text-sm text-sub">
        Loading {what}…
      </p>
    );
  };

// The runner pulls in the vote kit's answer forms, and the room host the
// consent and realtime checks: both load on first use.
const PracticeRunner = dynamic(
  part(() => import("@/components/quiz/practice-runner").then((m) => m.PracticeRunner)),
  { ssr: false, loading: loading("the game") }
);
const QuizRoomHost = dynamic(
  part(() => import("@/components/collab/quiz-room/quiz-room-host").then((m) => m.QuizRoomHost)),
  { ssr: false, loading: loading("the room") }
);

/** Why a control is off while a game runs on phones (amendments §All 16). */
export const KNOW_LIVE_PICKER_REASON = "End the live round to change this.";

/** Why the example's game never opens on phones. */
export const KNOW_EXAMPLE_LIVE_REASON =
  "The example's game plays on this screen only. Add facts for at least 3 people to play on phones.";

/** Why the facts stay hidden while a game runs. */
const HIDDEN_WHILE_PLAYING = "Facts stay hidden while a game runs.";

/**
 * Tool-level history (a game, the fact prompts) through the page's handle,
 * whose `log` leaves out only example rows, by the id it is given: the
 * tool's id is never one. Payloads hold counts and kinds only.
 */
function logTool(handle: KnowPageHandle, action: string, payload: Record<string, unknown>) {
  handle.log(TOOL_ID, action, payload);
}

const WAYS: readonly { value: DeckWay; label: string; drawing: InkDrawing }[] = [
  { value: "one", label: "One fact each", drawing: FACTS_ONE },
  { value: "every", label: "Every fact", drawing: FACTS_ALL },
];

type Stage =
  | { kind: "setup" }
  | { kind: "ready"; deck: KnowDeck }
  | { kind: "play"; deck: KnowDeck }
  | {
      kind: "over";
      deck: KnowDeck;
      cards: DeckCard[];
      /** The one-screen score; null after a room. */
      score: { right: number; of: number } | null;
      /** How each question went on this screen, for the score's wheel; none after a room. */
      marks: MarkedQuestion[];
    };

const nowIso = () => new Date().toISOString();

export interface GameTabProps {
  /** Everyone here, read clean. */
  profiles: readonly KnowProfile[];
  settings: KnowSettings;
  handle: KnowPageHandle;
  /**
   * The game on everyone's phones: the people its deck names while the room
   * is open (each fact's owner and everyone offered as an option), null
   * when it closes. While it is open, the page keeps them from
   * Remove, and everyone from Remove everyone ("End the game first."), and
   * asks before Load example or Clear example, ending the room through
   * `endRoomRef` on yes.
   */
  onLiveChange: (live: { profileIds: readonly string[] } | null) => void;
  /** Set while the room is open to a function that ends it for every phone (signed). */
  endRoomRef: EndLiveRoomRef;
  /**
   * A game on this screen whose score would be lost, or not, reported each
   * time it starts and ends, on unmount too. While it runs, the page asks
   * "Stop the game?" before Load example or Clear example.
   */
  onPlayingChange: (playing: boolean) => void;
  /**
   * Set it while a game on this screen runs to a function that stops it,
   * dropping the score (then report `onPlayingChange(false)`); the page
   * calls it when the person confirms "Stop the game", before it goes on.
   */
  stopPlayRef: KnowStopRef;
}

export function GameTab({
  profiles,
  settings,
  handle,
  onLiveChange,
  endRoomRef,
  onPlayingChange,
  stopPlayRef,
}: GameTabProps) {
  const wayId = useId();
  const setupWhyId = useId();
  const [way, setWay] = useState<DeckWay>("one");
  const [stage, setStage] = useState<Stage>({ kind: "setup" });
  const [roomOpen, setRoomOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [askStop, setAskStop] = useState(false);
  const setupRef = useRef<HTMLButtonElement>(null);
  const setupWhyRef = useRef<HTMLParagraphElement>(null);
  const readyRef = useRef<HTMLParagraphElement>(null);
  const overRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<"setup" | "ready" | "over" | null>(null);

  const running = stage.kind === "play" || roomOpen;
  const deck = stage.kind === "ready" || stage.kind === "play" ? stage.deck : null;
  /** The set-up deck no longer matches the people here (see `deckHolds`). */
  const stale = stage.kind === "ready" && !deckHolds(stage.deck, profiles);

  // Focus waits for its target: a store write can render before the stage does.
  useEffect(() => {
    const want = focusNext.current;
    if (!want) return;
    const target =
      want === "setup"
        ? // Set up is off without facts from 3 people: focus the line that says why.
          setupRef.current?.disabled
          ? setupWhyRef.current
          : setupRef.current
        : want === "ready"
          ? readyRef.current
          : overRef.current;
    if (!target) return;
    focusNext.current = null;
    target.focus();
  });

  /* ── Telling the page ─────────────────────────────────────────────── */

  const playingReported = useRef(false);
  const reportPlaying = useCallback(
    (playing: boolean) => {
      if (playingReported.current === playing) return;
      playingReported.current = playing;
      onPlayingChange(playing);
    },
    [onPlayingChange]
  );
  useEffect(() => {
    reportPlaying(stage.kind === "play");
  }, [stage.kind, reportPlaying]);
  useEffect(
    () => () => {
      if (playingReported.current) onPlayingChange(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // The page's way to stop a game on this screen on a confirmed ask.
  useEffect(() => {
    if (stage.kind !== "play") return;
    const playing = stage.deck;
    const stop = () => {
      setStage({ kind: "ready", deck: playing });
      reportPlaying(false);
    };
    stopPlayRef.current = stop;
    return () => {
      if (stopPlayRef.current === stop) stopPlayRef.current = null;
    };
  }, [stage, stopPlayRef, reportPlaying]);

  /** History for a game: never for the example's. */
  const logGame = (d: KnowDeck, action: string, payload: Record<string, unknown>) => {
    if (!d.example) logTool(handle, action, payload);
  };

  /** Mark the facts a game reached as played, then show Game over. */
  const gameOver = (
    d: KnowDeck,
    cards: DeckCard[],
    score: { right: number; of: number } | null,
    marks: MarkedQuestion[] = []
  ) => {
    if (!d.example) {
      const at = nowIso();
      factsByPerson(cards).forEach((ids, profileId) => {
        handle.write(profileId, (cur) => withFactsPlayed(cur, ids, at));
      });
    }
    setStage({ kind: "over", deck: d, cards, score, marks });
    focusNext.current = "over";
  };

  /* ── The room ─────────────────────────────────────────────────────── */

  const wasLive = useRef(false);
  const liveDeck = useRef<KnowDeck | null>(null);
  /** What the room reached, read from its status (counts only) while it is open. */
  const track = useRef({ reached: 0, players: 0 });

  /** The room has ended (its ended panel may still show): no later report opens it again. */
  const roomEnded = useRef(false);

  const onRoom = (room: { unsaved: boolean } | null) => {
    if (room) {
      if (wasLive.current || roomEnded.current || !deck) return;
      // The room opened: hold this deck for its life.
      wasLive.current = true;
      liveDeck.current = deck;
      track.current = { reached: 0, players: 0 };
      setNote(null);
      setRoomOpen(true);
      // Everyone the questions name is held, not only the facts' owners.
      onLiveChange({ profileIds: deck.optionIds });
      return;
    }
    roomDone("closed");
  };

  /**
   * The room ended on its own or by End room, before its ended panel was
   * closed: nothing can reach a phone any more, so the deck's people are
   * let go and the game is over now, not at Close.
   */
  const onRoomEnded = (ended: boolean) => {
    roomEnded.current = ended;
    if (ended) roomDone("ended");
  };

  /** The room is over (ended or closed): let its people go, and show what it reached. */
  const roomDone = (how: "ended" | "closed") => {
    if (!wasLive.current) return;
    wasLive.current = false;
    setRoomOpen(false);
    onLiveChange(null);
    const d = liveDeck.current;
    liveDeck.current = null;
    if (!d) return;
    const cards = cardsUpTo(d, track.current.reached);
    logGame(d, KNOW_EACH_OTHER_ACTIONS.GAME_ROOM_CLOSED, {
      facts: cards.length,
      players: track.current.players,
    });
    if (cards.length === 0) {
      setNote(`The room ${how} before any fact was played.`);
      focusNext.current = "ready";
      return;
    }
    gameOver(d, cards, null);
  };

  // While the room is open, read how far its game got and how many joined
  // (the status holds counts only), for Game over and history.
  useEffect(() => {
    if (!roomOpen) return;
    const read = () => {
      const control = liveQuiz();
      if (!control || control.kind !== TOOL_ID) return;
      const s = control.status();
      const reached = s.phase === "lobby" ? 0 : s.question;
      track.current = {
        reached: Math.max(track.current.reached, reached),
        players: Math.max(track.current.players, s.people - 1),
      };
    };
    read();
    const timer = window.setInterval(read, 1000);
    return () => window.clearInterval(timer);
  }, [roomOpen]);

  // While no game runs, a set-up deck goes as soon as what it would show
  // changes (a person removed or renamed, everyone removed, the example
  // cleared, a fact deleted or reworded, here, by a sync or by Amr), so a removed
  // person's facts and name never reach a screen or a phone. An open room
  // keeps the deck, and its Start says why it can't run (`blockedReason`).
  useEffect(() => {
    if (!stale || roomOpen || wasLive.current) return;
    setStage({ kind: "setup" });
    setNote(KNOW_DECK_CHANGED);
  }, [stale, roomOpen]);

  /* ── Set up and play ──────────────────────────────────────────────── */

  const setUp = () => {
    const r = deckFor(profiles, { way });
    if (!r.ok) {
      setNote(r.reason);
      return;
    }
    setNote(null);
    setStage({ kind: "ready", deck: r.deck });
    focusNext.current = "ready";
  };

  const finishHere = (d: KnowDeck, summary: PracticeSummary, state: PracticeState) => {
    const cards = cardsReached(
      d,
      state.answers.map((a) => a.id)
    );
    // Finished before the first answer: nothing was played, nothing to say.
    if (cards.length === 0) {
      setStage({ kind: "ready", deck: d });
      setNote("The game ended before any fact was played.");
      focusNext.current = "ready";
      return;
    }
    logGame(d, KNOW_EACH_OTHER_ACTIONS.GAME_PLAYED, {
      facts: cards.length,
      players: d.profileIds.length,
      right: summary.right,
    });
    cheer(TOOL_ID, "done", { sound: true });
    gameOver(d, cards, { right: summary.right, of: summary.of }, questionMarks(state));
  };

  const keep = () => {
    setStage({ kind: "setup" });
    focusNext.current = "setup";
  };

  const deletePlayed = (d: KnowDeck, cards: readonly DeckCard[]) => {
    const byPerson = factsByPerson(cards);
    let n = 0;
    byPerson.forEach((ids, profileId) => {
      const p = handle.read(profileId);
      n += (p?.facts ?? []).filter((f) => ids.includes(f.id)).length;
    });
    setStage({ kind: "setup" });
    focusNext.current = "setup";
    if (n === 0) {
      setNote("Those facts were already gone.");
      return;
    }
    const removed = new Map<string, KnowFact[]>();
    undoable({
      id: `know-facts-played-${Date.now()}`,
      label: `Deleted ${plural(n, "fact")} you played`,
      apply: () => {
        byPerson.forEach((ids, profileId) => {
          handle.write(profileId, (cur, now) => {
            const out = withoutFacts(cur, ids, now);
            if (!out) return null;
            removed.set(profileId, out.removed);
            return out.profile;
          });
        });
      },
      revert: () => {
        removed.forEach((facts, profileId) => {
          handle.write(profileId, (cur, now) => withFactsBack(cur, facts, now));
        });
      },
    });
    logGame(d, KNOW_EACH_OTHER_ACTIONS.FACTS_DELETED, { facts: n });
  };

  /* ── What the set-up says before a deck ───────────────────────────── */

  const preview = useMemo(() => {
    const chosen = deckPeople(profiles);
    if (!chosen) return { problem: deckProblem(profiles), line: null };
    if (chosen.example) {
      // Only the example's people here: nobody of the team's own to count.
      const ownPeople = profiles.some((p) => !isExampleId(p.id));
      return {
        problem: null,
        line: ownPeople
          ? "Fewer than 3 people here have facts, so this game uses the example's. Try it with the example."
          : "This game uses the example's people and facts. Try it with the example.",
      };
    }
    const { fresh, played } = factCounts(chosen.people);
    const people = chosen.people.filter((p) => {
      const n = factCounts([p]);
      return n.fresh + n.played > 0;
    }).length;
    // Facts not in a game yet win only where the deck picks: one fact a
    // person, or more facts than one game holds. Every fact otherwise plays.
    const picks = played > 0 && (way === "one" || fresh + played > QUIZ_CAPS.gameItems);
    return {
      problem: null,
      line: `${people} people have facts: ${fresh} not in a game yet${played > 0 ? `, ${played} played before` : ""}.${picks ? " Facts not in a game yet are picked first." : ""}`,
    };
  }, [profiles, way]);

  return (
    <div className="space-y-5">
      <SectionCard title={KNOW_GAME_NAME} icon={Dices} contentClassName="space-y-4">
        {stage.kind === "over" ? (
          <GameOver
            ref={overRef}
            stage={stage}
            onKeep={keep}
            onDelete={() => deletePlayed(stage.deck, stage.cards)}
          />
        ) : stage.kind === "play" ? (
          <div className="min-w-0 space-y-3">
            <PracticeRunner
              game={stage.deck.game}
              headingLevel={3}
              frame={(prompt, left) => <FactCard left={left}>{prompt}</FactCard>}
              onFinish={(summary, state) => finishHere(stage.deck, summary, state)}
            />
            <Button
              type="button"
              variant="ghost"
              className="min-touch-coarse gap-1.5"
              onClick={() => setAskStop(true)}
            >
              <Square aria-hidden="true" />
              Stop the game
            </Button>
          </div>
        ) : (
          <>
            <fieldset className="min-w-0 space-y-2" disabled={roomOpen}>
              <legend className="text-sm text-text">Facts to play</legend>
              <div className="flex min-w-0 flex-wrap gap-2">
                {WAYS.map((w) => (
                  <label
                    key={w.value}
                    className={cn(
                      "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-text",
                      way === w.value && "border-accent font-semibold"
                    )}
                  >
                    <input
                      type="radio"
                      name={wayId}
                      className="h-4 w-4 shrink-0"
                      checked={way === w.value}
                      onChange={() => setWay(w.value)}
                    />
                    <ChoicePicture
                      drawing={w.drawing}
                      chosen={way === w.value}
                      className="mr-1.5 h-11 w-11"
                    />
                    {w.label}
                  </label>
                ))}
              </div>
              {preview.line && <p className="text-xs text-sub">{preview.line}</p>}
            </fieldset>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                ref={setupRef}
                type="button"
                variant={deck ? "outline" : "toolkit"}
                className="gap-1.5"
                disabled={roomOpen || Boolean(preview.problem)}
                aria-describedby={roomOpen || preview.problem ? setupWhyId : undefined}
                onClick={setUp}
              >
                {deck ? <RotateCcw aria-hidden="true" /> : <Dices aria-hidden="true" />}
                {deck ? "Set up again" : "Set up the game"}
              </Button>
              {(roomOpen || preview.problem) && (
                <p
                  ref={setupWhyRef}
                  id={setupWhyId}
                  tabIndex={-1}
                  className="min-w-0 text-sm text-sub outline-none"
                >
                  {roomOpen ? KNOW_LIVE_PICKER_REASON : preview.problem}
                </p>
              )}
            </div>
            {note && (
              <p role="status" className="text-sm text-sub">
                {note}
              </p>
            )}
            {deck && (
              <div className="min-w-0 space-y-3">
                <p
                  ref={readyRef}
                  tabIndex={-1}
                  className="text-sm font-medium text-text outline-none"
                >
                  Set up: {deckLine(deck)}.
                  {deck.leftOut > 0 &&
                    ` ${plural(deck.leftOut, "fact")} left out: ${deck.leftOut === 1 ? "it has" : "they have"} [brackets] to fill in.`}
                </p>
                <div className="grid min-w-0 gap-4 md:grid-cols-2">
                  <div className="min-w-0 space-y-2" hidden={roomOpen}>
                    <p className="text-sm text-sub">{KNOW_GAME_SCREEN_NOTE}</p>
                    <Button
                      type="button"
                      variant="toolkit"
                      className="gap-1.5"
                      onClick={() => {
                        if (!deckHolds(deck, profiles)) {
                          setStage({ kind: "setup" });
                          setNote(KNOW_DECK_CHANGED);
                          return;
                        }
                        setNote(null);
                        setStage({ kind: "play", deck });
                      }}
                    >
                      <Play aria-hidden="true" />
                      Play on this screen
                    </Button>
                  </div>
                  <div className={cn("min-w-0", roomOpen && "md:col-span-2")}>
                    <QuizRoomHost
                      tool={TOOL_ID}
                      toolName="Know Each Other"
                      game={deck.game}
                      blockedReason={
                        deck.example
                          ? KNOW_EXAMPLE_LIVE_REASON
                          : stale
                            ? KNOW_DECK_CHANGED_LIVE
                            : null
                      }
                      onLiveChange={onRoom}
                      onRoomEndedChange={onRoomEnded}
                      endRoomRef={endRoomRef}
                      startLabel="Play on everyone's phones"
                      description={`${KNOW_GAME_LIVE_NOTE} ${GUESS_FACT_LINE}`}
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </SectionCard>

      <GameFacts profiles={profiles} handle={handle} settings={settings} running={running} />

      <PromptsPanel
        part="facts"
        list={settings.factPrompts}
        onLog={(action, payload) => logTool(handle, action, payload)}
      />

      <ConfirmDialog
        open={askStop}
        onOpenChange={setAskStop}
        title="Stop the game?"
        description="The score so far is lost."
        confirmLabel="Stop the game"
        cancelLabel="Keep playing"
        onConfirm={() => {
          setAskStop(false);
          if (stage.kind !== "play") return;
          setStage({ kind: "ready", deck: stage.deck });
          focusNext.current = "ready";
        }}
      />
    </div>
  );
}

/* ── Game over ────────────────────────────────────────────────────── */

const GameOver = forwardRef<
  HTMLHeadingElement,
  {
    stage: Extract<Stage, { kind: "over" }>;
    onKeep: () => void;
    onDelete: () => void;
  }
>(function GameOver({ stage, onKeep, onDelete }, ref) {
  const headingId = useId();
  const { deck, cards, score, marks } = stage;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-2">
      <AmrBeside picture={AMR_WELL_PLAYED}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
          <div className="space-y-2">
            <h3
              ref={ref}
              id={headingId}
              tabIndex={-1}
              className="text-lg font-semibold text-text outline-none"
            >
              Game over
            </h3>
            <p className="text-sm text-text">
              {score
                ? score.of > 0
                  ? `The room got ${score.right} of ${score.of} right.`
                  : "Nothing was scored this time."
                : `${plural(cards.length, "fact")} played.`}
            </p>
          </div>
          <AnswerWheel marks={marks} />
        </div>
      </AmrBeside>
      {deck.example ? (
        <>
          <p className="text-sm text-sub">
            That was the example&apos;s game, so nothing was saved.
          </p>
          <Button type="button" variant="toolkit" onClick={onKeep}>
            Set up another game
          </Button>
        </>
      ) : (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button type="button" variant="toolkit" onClick={onKeep}>
            Keep the facts for another game
          </Button>
          {cards.length > 0 && (
            <Button type="button" variant="outline" onClick={onDelete}>
              Delete the facts we played
            </Button>
          )}
        </div>
      )}
    </section>
  );
});

/* ── Game facts ───────────────────────────────────────────────────── */

function GameFacts({
  profiles,
  handle,
  settings,
  running,
}: {
  profiles: readonly KnowProfile[];
  handle: KnowPageHandle;
  settings: KnowSettings;
  /** A game runs here or on phones: every fact stays hidden. */
  running: boolean;
}) {
  const whoId = useId();
  const whyId = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  const person = profiles.find((p) => p.id === chosen) ?? profiles[0] ?? null;

  // A game starting hides any facts on show.
  useEffect(() => {
    if (running) setShownFor(null);
  }, [running]);

  if (!person) {
    return (
      <SectionCard title={KNOW_PART_HEADINGS.facts} icon={Lock}>
        <p className="text-sm text-sub">Add a person above, then add their facts here.</p>
      </SectionCard>
    );
  }

  const count = (person.facts ?? []).length;
  const shown = !running && (shownFor === person.id || count === 0);
  const ideas = settings.factPrompts.slice(0, 5).map((q) => q.label);

  return (
    <SectionCard title={KNOW_PART_HEADINGS.facts} icon={Lock} contentClassName="space-y-3">
      <div className="flex min-w-0 flex-col gap-1.5 sm:max-w-sm">
        <label htmlFor={whoId} className="text-sm text-text">
          Whose facts
        </label>
        <select
          id={whoId}
          value={person.id}
          onChange={(e) => setChosen(e.target.value)}
          className={SELECT_CLASS}
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id} dir="auto">
              {p.name}
              {isExampleId(p.id) ? " (example)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
        <FactCards count={count} shown={shown} />
        <p className="min-w-0 text-sm text-text">{hiddenFactsLine(person)}</p>
        {count > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(
              // A name runs to 80 characters: the label wraps rather than push the page sideways.
              "min-touch-coarse h-auto max-w-full gap-1.5 whitespace-normal text-left [overflow-wrap:anywhere] md-fine:h-auto",
              shown && "border-accent font-semibold"
            )}
            aria-pressed={shown}
            disabled={running}
            aria-describedby={running ? whyId : undefined}
            onClick={() => setShownFor(shown ? null : person.id)}
          >
            <Eye aria-hidden="true" />
            Show facts for {person.name}
            {isExampleId(person.id) ? " (example)" : ""}
          </Button>
        )}
        {running && (
          <p id={whyId} className="min-w-0 text-xs text-sub">
            {HIDDEN_WHILE_PLAYING}
          </p>
        )}
      </div>
      {shown && (
        <SectionItemsCard<KnowFact>
          key={`${person.id}:facts`}
          def={{
            id: "facts",
            label: `${person.name}'s facts`,
            prompt: `Up to ${KNOW_MAX.facts} things about ${person.name} that nobody here would guess.`,
            hint: GUESS_FACT_LINE,
            kind: "list",
            max: KNOW_MAX.facts,
            required: false,
          }}
          items={person.facts ?? []}
          itemMax={KNOW_MAX.fact}
          onChange={(next) => {
            const refused = handle.write(person.id, (cur, now) => withFacts(cur, next, now));
            if (refused) return refused;
            setShownFor(person.id);
            handle.saved(person.id, "facts");
          }}
          update={(fn) =>
            handle.write(person.id, (cur, now) => withFacts(cur, fn(cur.facts ?? []), now)) ??
            undefined
          }
        >
          {ideas.length > 0 && <p className="text-xs text-sub">Ideas: {ideas.join(" · ")}</p>}
        </SectionItemsCard>
      )}
    </SectionCard>
  );
}
