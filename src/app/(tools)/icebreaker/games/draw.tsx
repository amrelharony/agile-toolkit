"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Check, Eye, EyeOff, SkipForward, Timer, UserX } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Medal } from "@/components/ink/medal";
import { PersonBadge } from "@/components/ink/person-badge";
import { TallyStrokes } from "@/components/ink/tally-strokes";
import { PeoplePicker } from "@/components/team/person-picker";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { getToolById } from "@/lib/constants/tools";
import {
  DRAW_LEVELS,
  DRAW_LEVEL_NAMES,
  DRAW_WORDS,
  type DrawLevel,
} from "@/lib/icebreaker/draw-words";
import type { IcebreakerGamesState } from "@/lib/icebreaker/games-state";
import {
  DRAW_TURN_SECONDS,
  GAME_SESSION_CAPS,
  type DrawTurnSeconds,
} from "@/lib/icebreaker/session";
import { lineKey } from "@/lib/quiz/bank";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { createRng, shuffle } from "@/lib/utils/random";
import { Easel, FoldedSlip } from "../components/easel";
import { clockText } from "../markdown";
import { useGameLists } from "./game-lists";
import { PlayButtons, TabOnlyLine } from "./parts";
import type { GameApi } from "./types";
import { DrawWordList, OWN_DRAW_LIST } from "./word-lists";

/** Beside Show the word and Copy the word. */
export const DRAW_PRIVATE_LINE =
  "Sharing your screen? Use Copy the word and send it to the artist in private.";

/** A turn's length unless the host picks another. */
const DEFAULT_SECONDS: DrawTurnSeconds = 90;

const BUILT_IN = new Map(DRAW_WORDS.map((w) => [w.id, w]));

/** The word a bag key names ("draw:<id>", built-in or the team's own), or null when it's gone. */
function resolveWord(key: string, lists: IcebreakerGamesState): string | null {
  const [kind, id] = key.split(":");
  if (kind !== "draw" || !id) return null;
  return BUILT_IN.get(id)?.text ?? lists.drawWords.find((x) => x.id === id)?.text ?? null;
}

/**
 * Guess the Drawing, on this screen only: players take turns to draw a word
 * (Show the word or Copy the word for the artist), the others guess on a
 * turn countdown that's the page's own (the activity's time-box stays on
 * the docked timer), and the catalog's rule scores it: the first correct
 * guess earns a point. Words come from the built-in levels and the team's
 * own list; AI words go into that list first.
 */
export function DrawGame(api: GameApi) {
  const lists = useGameLists();
  const playing = api.session.mode === "one-screen";
  return (
    <div className="space-y-6">
      {playing ? <DrawPlay api={api} lists={lists} /> : <DrawSetup api={api} lists={lists} />}
      {!playing && <DrawWordList />}
    </div>
  );
}

function DrawSetup({ api, lists }: { api: GameApi; lists: IcebreakerGamesState }) {
  const players = api.session.players;
  const [levels, setLevels] = useState<ReadonlySet<DrawLevel>>(new Set(DRAW_LEVELS));
  const [own, setOwn] = useState(true);
  const seconds = api.session.turnSeconds ?? DEFAULT_SECONDS;
  const ownCount = lists.drawWords.length;

  // Each word once, built-in first: the team's copy of a built-in word plays once.
  const keys = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (id: string, text: string) => {
      if (seen.has(lineKey(text))) return;
      seen.add(lineKey(text));
      out.push(`draw:${id}`);
    };
    for (const w of DRAW_WORDS) if (levels.has(w.level)) add(w.id, w.text);
    if (own) for (const w of lists.drawWords) add(w.id, w.text);
    return out;
  }, [levels, own, lists.drawWords]);

  const setPlayers = (names: string[]) =>
    api.update((s) => ({ ...s, players: names, scores: names.map(() => 0) }));

  const disabledReason =
    players.length < 2
      ? "Add at least two players: one draws and the others guess."
      : keys.length === 0
        ? "Pick words to draw from."
        : null;

  return (
    <section aria-labelledby="ib-draw-setup" className="space-y-4">
      <h3 id="ib-draw-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <TabOnlyLine />
      <PeoplePicker
        label="Players"
        values={players}
        onChange={setPlayers}
        hint={`They take turns to draw, in a shuffled order. Up to ${GAME_SESSION_CAPS.players}.`}
        placeholder="e.g. Ana"
        maxNameLength={GAME_SESSION_CAPS.player}
        offerEveryone
        offerAddToRoster={false}
        hideExamples
      />
      <fieldset className="min-w-0 space-y-1">
        <legend className="text-sm text-text">Words from</legend>
        {DRAW_LEVELS.map((lvl) => (
          <label
            key={lvl}
            className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent"
              checked={levels.has(lvl)}
              onChange={(e) =>
                setLevels((s) => {
                  const next = new Set(s);
                  if (e.target.checked) next.add(lvl);
                  else next.delete(lvl);
                  return next;
                })
              }
            />
            {DRAW_LEVEL_NAMES[lvl]} ({DRAW_WORDS.filter((w) => w.level === lvl).length})
          </label>
        ))}
        <label className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent"
            checked={own && ownCount > 0}
            disabled={ownCount === 0}
            onChange={(e) => setOwn(e.target.checked)}
          />
          {OWN_DRAW_LIST} ({ownCount})
        </label>
      </fieldset>
      <div className="space-y-1">
        <p className="text-sm text-text" aria-hidden="true">
          Time to draw
        </p>
        <ToggleGroup
          label="Time to draw"
          size="sm"
          value={seconds}
          onValueChange={(v) => api.update((s) => ({ ...s, turnSeconds: v }))}
          options={DRAW_TURN_SECONDS.map((s) => ({ value: s, label: `${s} s` }))}
        />
      </div>
      <PlayButtons
        disabledReason={disabledReason}
        onHere={() => {
          const order = shuffle(players, createRng());
          api.playHere({
            players: order,
            scores: order.map(() => 0),
            bag: shuffle(keys, createRng()).slice(0, GAME_SESSION_CAPS.bag),
            turn: 0,
            turnSeconds: seconds,
          });
        }}
      />
    </section>
  );
}

function DrawPlay({ api, lists }: { api: GameApi; lists: IcebreakerGamesState }) {
  const { session } = api;
  const announce = useAnnounce();
  // The first word still there at or after the turn (a team word removed mid-game is skipped).
  const at = useMemo(() => {
    for (let i = session.turn; i < session.bag.length; i++) {
      const word = resolveWord(session.bag[i], lists);
      if (word) return { index: i, word };
    }
    return null;
  }, [session.turn, session.bag, lists]);
  const players = session.players;
  // Turns played so far pick the artist; a skipped word keeps the same one.
  const played = session.log.at(-1)?.n ?? 0;
  const artistIndex = players.length > 0 ? played % players.length : 0;
  const artist = players[artistIndex] ?? "";
  const seconds = session.turnSeconds ?? DEFAULT_SECONDS;

  const [show, setShow] = useState(false);
  const [guessing, setGuessing] = useState(false);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const warned = useRef({ ten: false, up: false });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const guessRef = useRef<HTMLFieldSetElement>(null);
  const gotItRef = useRef<HTMLButtonElement>(null);
  const backed = useRef(false);
  const moved = useRef(false);
  const takeFocus = useRef(api.takeFocus);
  takeFocus.current = api.takeFocus;

  // Ticks only while the turn runs: at time's up the clock rests at zero.
  useVisibilityTick(endsAt !== null && now < endsAt, 250, () => setNow(Date.now()));
  const left = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  // The countdown is said once at 10 seconds and once at time's up.
  useEffect(() => {
    if (left === null) return;
    if (left <= 10 && left > 0 && !warned.current.ten) {
      warned.current.ten = true;
      announce("10 seconds left.");
    }
    if (left === 0 && !warned.current.up) {
      warned.current.up = true;
      announce("Time's up.");
    }
  }, [left, announce]);

  // A new word: the word hidden again, no clock, focus on the turn.
  useEffect(() => {
    setShow(false);
    setGuessing(false);
    setEndsAt(null);
    warned.current = { ten: false, up: false };
    if (moved.current || takeFocus.current()) headingRef.current?.focus();
    moved.current = true;
  }, [at?.index]);

  // Got it moves focus to who guessed; Back (which goes with the list) to Got it.
  useEffect(() => {
    if (guessing) guessRef.current?.querySelector<HTMLElement>("button")?.focus();
    else if (backed.current) gotItRef.current?.focus();
    backed.current = false;
  }, [guessing]);

  const canvas = getToolById("canvas");

  const best = Math.max(0, ...session.scores);
  const scores = (over: boolean) => (
    <section aria-labelledby="ib-draw-scores" className="space-y-1">
      <h4 id="ib-draw-scores" className="text-sm font-semibold text-text">
        Scores
      </h4>
      <ol className="flex flex-wrap gap-2">
        {players.map((p, i) => {
          const points = session.scores[i] ?? 0;
          return (
            <li
              key={lineKey(p)}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-1 pr-3 text-sm text-text"
            >
              {over && points > 0 && points === best ? (
                <Medal place={1} />
              ) : (
                <PersonBadge name={p} className="h-8 w-8" />
              )}
              <span className="min-w-0 break-words">{p}</span> <TallyStrokes count={points} />
              <span className="font-data text-sub">{points}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );

  if (!at || players.length === 0) {
    return (
      <section aria-labelledby="ib-draw-done" className="space-y-3">
        <h3
          id="ib-draw-done"
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold text-text focus-visible:outline-none"
        >
          That was the last word
        </h3>
        {scores(true)}
        <Button type="button" variant="outline" onClick={api.backToSetup}>
          Back to the setup
        </Button>
      </section>
    );
  }

  const nextWord = () => api.update((s) => ({ ...s, turn: at.index + 1 }));
  const finishTurn = (guesser: number | null) => {
    if (guesser !== null) {
      api.update((s) => ({
        ...s,
        scores: s.scores.map((v, i) =>
          i === guesser ? Math.min(GAME_SESSION_CAPS.score, v + 1) : v
        ),
      }));
    }
    api.saveRound({
      prompt: at.word,
      note:
        guesser === null
          ? `${artist} drew it; nobody guessed it.`
          : `${artist} drew it; ${players[guesser]} guessed it.`,
    });
    nextWord();
  };

  return (
    <section aria-labelledby="ib-draw-turn" className="space-y-4">
      <p className="text-xs text-sub">
        Word {at.index + 1} of {session.bag.length}
      </p>
      <h3
        id="ib-draw-turn"
        ref={headingRef}
        tabIndex={-1}
        className="break-words font-display text-2xl font-bold text-text focus-visible:outline-none"
      >
        {artist} draws
      </h3>

      <div className="@container">
        <div className="flex flex-col gap-4 @md:flex-row @md:items-center @md:gap-8">
          <Easel left={left} total={seconds} className="@md:order-last @md:h-40 @md:w-36" />
          <div className="min-w-0 space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  aria-pressed={show}
                  onClick={() => setShow((v) => !v)}
                >
                  {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  Show the word
                </Button>
                <CopyButton text={at.word} label="Copy the word" announcement="Word copied" />
              </div>
              {/* The slip keeps its place, so nothing below it moves as it opens. */}
              <div className="flex min-h-12 items-center">
                {show ? (
                  <p className="ink-note min-w-0 max-w-full break-words px-4 py-1.5 font-display text-xl font-bold text-text">
                    {at.word}
                  </p>
                ) : (
                  <FoldedSlip />
                )}
              </div>
              <p className="text-xs text-sub">{DRAW_PRIVATE_LINE}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="gap-1"
                onClick={() => {
                  const t = Date.now();
                  warned.current = { ten: false, up: false };
                  setNow(t);
                  setEndsAt(t + seconds * 1000);
                }}
              >
                <Timer aria-hidden="true" />
                {endsAt === null ? `Start the ${seconds}-second turn` : "Start the turn again"}
              </Button>
              {left !== null && (
                <p className="font-data text-2xl text-text">
                  {left === 0 ? "Time's up" : clockText(left)}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      {canvas && (
        <p className="text-sm text-sub">
          Draw on paper, or open{" "}
          <Link
            href={canvas.path}
            className="rounded text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent pointer-coarse:inline-block pointer-coarse:py-3"
          >
            Canvas
          </Link>
          .
        </p>
      )}

      {guessing ? (
        <fieldset ref={guessRef} className="min-w-0 space-y-2">
          <legend className="text-sm text-text">Who guessed it first?</legend>
          <div className="flex flex-wrap gap-2">
            {players.map((p, i) =>
              i === artistIndex ? null : (
                <Button
                  key={lineKey(p)}
                  type="button"
                  size="sm"
                  className="h-auto max-w-full whitespace-normal py-1.5 text-left [overflow-wrap:anywhere] md-fine:h-auto"
                  onClick={() => finishTurn(i)}
                >
                  {p}
                </Button>
              )
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                backed.current = true;
                setGuessing(false);
              }}
            >
              Back
            </Button>
          </div>
        </fieldset>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button ref={gotItRef} type="button" className="gap-1" onClick={() => setGuessing(true)}>
            <Check aria-hidden="true" />
            Got it
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            onClick={() => finishTurn(null)}
          >
            <UserX aria-hidden="true" />
            Nobody
          </Button>
          <Button type="button" variant="outline" className="gap-1" onClick={nextWord}>
            <SkipForward aria-hidden="true" />
            Skip word
          </Button>
        </div>
      )}

      {scores(false)}
      <TabOnlyLine />
      <Button type="button" variant="ghost" onClick={api.backToSetup}>
        Back to the setup
      </Button>
    </section>
  );
}
