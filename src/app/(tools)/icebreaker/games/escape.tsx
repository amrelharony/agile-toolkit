"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { nanoid } from "nanoid";
import { Eye, EyeOff, Lightbulb, Send } from "lucide-react";
import type { SaveQuizResult } from "@/components/collab/quiz-room";
import { part } from "@/components/shared/page-part";
import { AmrBeside } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { cheer } from "@/lib/celebrate/cheer";
import { plural } from "@/lib/charts/chart-text";
import type { IceBreaker } from "@/lib/constants/icebreakers";
import { ICEBREAKER_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger, type HistoryLogger } from "@/lib/history/use-history-logger";
import {
  ESCAPE_LOCK_IDS,
  ESCAPE_MINUTES,
  ESCAPE_PLAYERS,
  clueCardsMarkdown,
  escapeChain,
  type EscapeChainId,
  type EscapeMinutes,
} from "@/lib/icebreaker/escape-clues";
import {
  ESCAPE_DEBRIEF,
  ESCAPE_HINTS_PER_LOCK,
  ESCAPE_HINT_SECONDS,
  escapeGame,
  escapeHints,
  escapeResultFrom,
  type EscapeCounts,
} from "@/lib/icebreaker/escape-locks";
import {
  ICEBREAKER_GAME_LIMITS,
  escapeLocksOpened,
  newGameLineId,
  withEscapeResult,
  withoutEscapeResult,
  type EscapeMode,
  type IcebreakerEscapeResult,
} from "@/lib/icebreaker/games-state";
import {
  hydrateIcebreakerGames,
  updateIcebreakerGames,
  useIcebreakerGames,
} from "@/lib/icebreaker/games-store";
import { cluesLink } from "@/lib/icebreaker/play-pack";
import type { EscapeRun } from "@/lib/icebreaker/session";
import { AMR_WELL_PLAYED } from "@/lib/mascot/pictures/well-played";
import type { PracticeState } from "@/lib/quiz/practice";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { undoable } from "@/lib/utils/undoable";
import { EscapeDoor } from "../components/escape-door";
import { Padlock, type LockState } from "../components/padlock";
import { updateGameSession, useIcebreakerGameTab } from "../game-store";
import { clockText } from "../markdown";
import { useIcebreakerSession } from "../store";
import { ICEBREAKER_HREF, startIcebreakerTimer, stopIcebreakerTimer } from "../timer";
import { PlayButtons } from "./parts";
import { ShareLink } from "./share-link";
import type { GameApi } from "./types";

/** The quiz engine's one-screen runner, loaded once the game starts here. */
const PracticeRunner = dynamic(
  part(() => import("@/components/quiz/practice-runner").then((m) => m.PracticeRunner)),
  { ssr: false, loading: () => <p className="text-sm text-sub">Getting the locks ready…</p> }
);

/** The one built-in chain. */
const CHAIN: EscapeChainId = "stuck-release";

/** The locks before anyone has tried one. */
const SHUT: readonly LockState[] = ESCAPE_LOCK_IDS.map(() => null);

/**
 * The locks as a run on this screen leaves them so far: opened, tried and still
 * shut, the one the team is on, and the ones after it.
 */
export function lockStates(tried: Readonly<Record<string, boolean>>): LockState[] {
  const now = ESCAPE_LOCK_IDS.find((id) => tried[id] === undefined);
  return ESCAPE_LOCK_IDS.map((id) =>
    tried[id] === undefined ? (id === now ? "now" : "waiting") : tried[id] ? "open" : "stuck"
  );
}

/** The locks as a saved result has them: a lock nobody got to is still shut. */
export function resultLocks(row: Pick<IcebreakerEscapeResult, "right" | "answered">): LockState[] {
  return row.right.map((n, i) => (n > 0 ? "open" : row.answered[i] > 0 ? "stuck" : "waiting"));
}

/** Hints shown for each lock, in the locks' order. */
const hintsByLock = (run: Pick<EscapeRun, "hints">) =>
  ESCAPE_LOCK_IDS.map((id) => run.hints[id] ?? 0);

/** Under a finished run's summary once Undo took its saved result back. */
export const ESCAPE_NOT_SAVED = "This result isn't saved.";

/** Under a room's finished run: what another game in the same room is saved as. */
export const ESCAPE_ANOTHER_GAME =
  "Another game in this room is timed from the end of this one, with no hints.";

type Log = HistoryLogger["log"];

/** Seconds from `from` to `to` (ISO), kept to a stored result's range. */
function secondsBetween(from: string, to: string): number {
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms)
    ? Math.max(0, Math.min(ICEBREAKER_GAME_LIMITS.escapeSeconds, Math.round(ms / 1000)))
    : 0;
}

/** Every hint shown so far. */
const hintsShown = (run: Pick<EscapeRun, "hints">) =>
  Object.values(run.hints).reduce((sum, n) => sum + n, 0);

/** Run `fn` once the saved lists are read back, so a write never replaces them. */
function afterHydrate(fn: () => void): void {
  if (useIcebreakerGames.persist?.hasHydrated?.() !== false) fn();
  else void hydrateIcebreakerGames().then(fn);
}

/**
 * Keep a finished run: its counts in the games store, its end in the tab's
 * session, and the log line (no names: seconds, hints, locks opened and how
 * many played). Returns the result and the way to take it back.
 */
function keepResult(
  mode: EscapeMode,
  counts: EscapeCounts,
  finishedAt: string,
  log: Log
): { row: IcebreakerEscapeResult; undo: () => void } | null {
  const run = useIcebreakerGameTab.getState().session?.escape;
  if (!run) return null;
  const opened = escapeLocksOpened(counts);
  const row: IcebreakerEscapeResult = {
    id: newGameLineId("escape"),
    chainId: run.chainId,
    mode,
    players: run.players,
    seconds: secondsBetween(run.startedAt, finishedAt),
    hints: hintsShown(run),
    right: counts.right,
    answered: counts.answered,
    at: finishedAt,
  };
  afterHydrate(() => updateIcebreakerGames((s) => withEscapeResult(s, row)));
  updateGameSession((s) =>
    s.escape ? { ...s, escape: { ...s.escape, finishedAt, opened, resultId: row.id } } : s
  );
  log(ICEBREAKER_ACTIONS.ESCAPE_FINISHED, {
    seconds: row.seconds,
    hints: row.hints,
    opened,
    players: row.players,
  });
  // The run's own clock stops with it.
  if (useIcebreakerSession.getState().runningId === "g-11") {
    stopIcebreakerTimer();
    useIcebreakerSession.setState({ runningId: null });
  }
  // Undo takes back the stored result only: the run stays finished, so its
  // summary stays (saying it isn't saved) and the locks never start again.
  const undo = () => {
    afterHydrate(() => updateIcebreakerGames((s) => withoutEscapeResult(s, row.id)));
    updateGameSession((s) => {
      if (!s.escape || s.escape.resultId !== row.id) return s;
      const rest: EscapeRun = { ...s.escape };
      delete rest.resultId;
      return { ...s, escape: rest };
    });
  };
  return { row, undo };
}

/**
 * Start the run's clock: the activity's own docked timer, for the minutes
 * the host picked, so the page and the pill show Escape the Release. When
 * another page holds the dock, the run goes on without it (ClockLine says
 * so); the run's own start is stamped either way.
 */
function startClock(ib: IceBreaker, minutes: number, log: Log): void {
  updateGameSession((s) =>
    s.escape ? { ...s, escape: { ...s.escape, startedAt: new Date().toISOString() } } : s
  );
  const claim = startIcebreakerTimer(ib, Date.now(), { minutes });
  if (!claim.ok) return;
  useIcebreakerSession.setState({ runningId: ib.id });
  log(ICEBREAKER_ACTIONS.TIMER_STARTED, { promptId: ib.id, minutes });
}

/**
 * Escape the Release: four linked locks, each person holding different
 * clues (a clue link, printed clue cards, or every clue on this screen).
 * Played on this screen with the quiz's runner, or on everyone's phones in
 * the quiz room (the host closes each lock when the team agrees). The
 * hints show on this screen only; the clock is the activity's own docked
 * timer. A finished run keeps counts only.
 */
export function EscapeGame(api: GameApi) {
  const { log } = useHistoryLogger("icebreaker");
  useEffect(() => {
    void hydrateIcebreakerGames();
  }, []);
  const run = api.session.escape;
  if (api.session.mode === "one-screen" && run) return <EscapeHere api={api} run={run} log={log} />;
  if (api.session.mode === "live" && run && api.liveGame) {
    return <EscapeLive api={api} run={run} log={log} />;
  }
  return <EscapeSetup api={api} log={log} />;
}

function EscapeSetup({ api, log }: { api: GameApi; log: Log }) {
  const chain = escapeChain(CHAIN);
  const [players, setPlayers] = useState(() =>
    Math.min(ESCAPE_PLAYERS.max, Math.max(ESCAPE_PLAYERS.min, api.people ?? 4))
  );
  const [minutes, setMinutes] = useState<EscapeMinutes>(15);
  const counts = Array.from(
    { length: ESCAPE_PLAYERS.max - ESCAPE_PLAYERS.min + 1 },
    (_, i) => ESCAPE_PLAYERS.min + i
  );

  const run = (): EscapeRun => ({
    chainId: CHAIN,
    players,
    minutes,
    startedAt: new Date().toISOString(),
    hints: {},
  });

  const saveLive: SaveQuizResult = (result) => {
    // The room's Start another game plays the locks again. A game that ended
    // at another time than the run on the page is a run of its own: timed
    // from the end of the game before (the room says nothing of its start),
    // with no hints, since they close with a finished run. A save after Undo
    // of the same game keeps its run.
    updateGameSession((s) => {
      const was = s.escape;
      if (!was?.finishedAt || was.finishedAt === result.closedAt) return s;
      const next: EscapeRun = {
        chainId: was.chainId,
        players: was.players,
        minutes: was.minutes,
        startedAt: was.finishedAt,
        hints: {},
      };
      return { ...s, escape: next };
    });
    const kept = keepResult(
      "live",
      escapeResultFrom(CHAIN, { room: result }),
      result.closedAt,
      log
    );
    return kept ? kept.undo : false;
  };

  return (
    <section aria-labelledby="ib-escape-setup" className="space-y-4">
      <h3 id="ib-escape-setup" className="text-base font-semibold text-text">
        Set up the game
      </h3>
      <div className="@container">
        <div className="flex flex-col gap-4 @lg:flex-row @lg:items-center">
          <EscapeDoor locks={SHUT} className="max-w-72 shrink-0 @lg:w-64" />
          <p className="min-w-0 text-sm text-text">{chain.story}</p>
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-sm text-text" aria-hidden="true">
          How many players
        </p>
        <ToggleGroup
          label="How many players"
          size="sm"
          value={players}
          onValueChange={setPlayers}
          options={counts.map((n) => ({ value: n, label: String(n) }))}
        />
      </div>
      <div className="space-y-1">
        <p className="text-sm text-text" aria-hidden="true">
          Time on the clock
        </p>
        <ToggleGroup
          label="Time on the clock"
          size="sm"
          value={minutes}
          onValueChange={setMinutes}
          options={ESCAPE_MINUTES.map((m) => ({ value: m, label: `${m} min` }))}
        />
      </div>
      <ClueOut players={players} log={log} />
      <PlayButtons
        note="The clock starts on the docked timer when you press play, so give out the clues first."
        onHere={() =>
          api.playHere({ escape: run(), turn: 0, bag: [] }, () =>
            startClock(api.activity, minutes, log)
          )
        }
        onLive={() =>
          api.playLive(
            escapeGame(CHAIN, { id: `ib-escape-${nanoid(6)}`, title: api.activity.name }),
            { escape: run(), turn: 0, bag: [] },
            saveLive,
            () => startClock(api.activity, minutes, log)
          )
        }
      />
    </section>
  );
}

/** How the clues go out: the clue link, printed clue cards, or every clue on this screen. */
function ClueOut({ players, log }: { players: number; log: Log }) {
  const chain = escapeChain(CHAIN);
  const [shared, setShared] = useState(false);
  const [all, setAll] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const link = origin ? cluesLink(origin, CHAIN, players) : null;

  return (
    <section aria-labelledby="ib-escape-clues" className="space-y-3">
      <h4 id="ib-escape-clues" className="text-sm font-semibold text-text">
        Give out the clues
      </h4>
      <p className="text-sm text-sub">
        Each of the {players} players holds different clues: send the link, print the cards, or show
        every clue on this screen.
      </p>
      {!shared ? (
        <Button
          type="button"
          variant="outline"
          className="gap-1"
          onClick={() => {
            setShared(true);
            log(ICEBREAKER_ACTIONS.PLAY_LINK_SHARED, { game: "escape" });
          }}
        >
          <Send aria-hidden="true" />
          Send clue links
        </Button>
      ) : (
        link && (
          <ShareLink
            link={link}
            qrLabel="QR code for the clue link"
            shareTitle={chain.title}
            focusOnMount
          >
            Each player opens the link and picks their own number, from 1 to {players}. The link
            deals the clues for {players} players: send it again if that changes.
          </ShareLink>
        )
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton
          text={clueCardsMarkdown(chain, players)}
          label="Copy the clue cards"
          announcement="Clue cards copied"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1"
          aria-pressed={all}
          onClick={() => setAll((v) => !v)}
        >
          {all ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          Show every clue here
        </Button>
      </div>
      <p className="text-xs text-sub">The clue cards are one card a player, to paste and print.</p>
      {all && <EveryClue />}
    </section>
  );
}

/** Every clue, lock by lock, for a team playing round one screen. */
function EveryClue() {
  const chain = escapeChain(CHAIN);
  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-3">
      {chain.locks.map((lock) => {
        const clues = chain.fragments.filter((f) => f.lock === lock.id);
        return (
          <div key={lock.id} className="flex min-w-0 items-start gap-3">
            <Padlock number={chain.locks.indexOf(lock) + 1} className="h-9" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-text">
                {lock.label}, {lock.title.toLowerCase()}
              </p>
              <p className="text-sm text-text">{lock.question}</p>
              {clues.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-sub">
                  {clues.map((c) => (
                    <li key={c.text} className="break-words">
                      {c.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-sub">This lock uses what the other three opened.</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Where the run's clock is: on the docked timer, held by another timer, or
 * nowhere (stopped from the pill, or never started). Once the run is
 * finished its clock has stopped with it, so an empty dock says nothing.
 */
function ClockLine({ activity, run }: { activity: IceBreaker; run: EscapeRun }) {
  const dock = useDockTimer((s) => s.timer);
  const ours = dock?.href === ICEBREAKER_HREF && dock.label === activity.name;
  const text = ours
    ? "The clock is on the docked timer."
    : dock
      ? "The docked timer isn't timing this game: another timer holds it."
      : run.finishedAt
        ? null
        : "The docked timer isn't timing this game.";
  return text ? <p className="text-sm text-sub">{text}</p> : null;
}

/** The hints, two a lock, on this screen only. */
function Hints({ run, locks }: { run: EscapeRun; locks?: readonly LockState[] }) {
  const chain = escapeChain(CHAIN);
  const rootRef = useRef<HTMLElement>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    rootRef.current?.querySelector<HTMLElement>(`[data-hint="${focusKey}"]`)?.focus();
  }, [focusKey]);

  const showHint = (lockId: string) => {
    const n = Math.min(ESCAPE_HINTS_PER_LOCK, (run.hints[lockId] ?? 0) + 1);
    updateGameSession((s) =>
      s.escape ? { ...s, escape: { ...s.escape, hints: { ...s.escape.hints, [lockId]: n } } } : s
    );
    setFocusKey(`${lockId}-${n}`);
  };

  return (
    <section aria-labelledby="ib-escape-hints" className="space-y-2" ref={rootRef}>
      <h4 id="ib-escape-hints" className="text-sm font-semibold text-text">
        Hints
      </h4>
      <p className="text-xs text-sub">
        On this screen only. Each hint adds a minute to the time with hints.
      </p>
      <ul className="space-y-2">
        {chain.locks.map((lock, i) => {
          const shown = Math.min(ESCAPE_HINTS_PER_LOCK, run.hints[lock.id] ?? 0);
          const hints = escapeHints(CHAIN, lock.id).slice(0, shown);
          return (
            <li key={lock.id} className="min-w-0 space-y-1 rounded-md border border-border p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Padlock state={locks?.[i]} number={i + 1} className="h-8" />
                <p className="min-w-0 flex-1 text-sm text-text">
                  {lock.label}, {lock.title.toLowerCase()}
                </p>
                {shown < ESCAPE_HINTS_PER_LOCK && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1"
                    aria-label={`Show a hint for ${lock.label}`}
                    onClick={() => showHint(lock.id)}
                  >
                    <Lightbulb aria-hidden="true" />
                    Show a hint
                  </Button>
                )}
              </div>
              {hints.map((h, i) => (
                <p
                  key={h}
                  data-hint={`${lock.id}-${i + 1}`}
                  tabIndex={-1}
                  className="text-sm text-sub focus-visible:outline-none"
                >
                  {h}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * A finished run: locks opened, the time and the time with hints, then the
 * talk, and a line once Undo took the saved result back. On this screen it
 * takes focus from the runner it replaces; after a room's Save, focus stays
 * with the room.
 */
function EscapeSummary({ run, takeFocus = true }: { run: EscapeRun; takeFocus?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusOnMount = useRef(takeFocus);
  useEffect(() => {
    if (focusOnMount.current) headingRef.current?.focus();
  }, []);
  const seconds = run.finishedAt ? secondsBetween(run.startedAt, run.finishedAt) : 0;
  const hints = hintsShown(run);
  const opened = run.opened ?? 0;
  const locks = ESCAPE_LOCK_IDS.length;
  // Which locks opened is in the saved result; without one only their count is known.
  const saved = useIcebreakerGames((s) => s.escapeResults.find((x) => x.id === run.resultId));
  return (
    <section aria-labelledby="ib-escape-done" className="space-y-3">
      <AmrBeside picture={AMR_WELL_PLAYED}>
        <div className="space-y-3">
          <h4
            id="ib-escape-done"
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-xl font-bold text-text focus-visible:outline-none"
          >
            {opened === locks ? "The release is out" : "Time to talk it over"}
          </h4>
          <p className="text-sm text-text">
            Opened {opened} of {locks} locks in {clockText(seconds)}
            {hints > 0
              ? `, with ${plural(hints, "hint")}: ${clockText(seconds + hints * ESCAPE_HINT_SECONDS)} with hints.`
              : "."}
          </p>
        </div>
      </AmrBeside>
      {!run.resultId && <p className="text-sm text-sub">{ESCAPE_NOT_SAVED}</p>}
      <div className="@container">
        <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center">
          <EscapeDoor
            locks={
              saved
                ? resultLocks(saved)
                : ESCAPE_LOCK_IDS.map((_, i) => (i < opened ? "open" : "waiting"))
            }
            hints={saved ? hintsByLock(run) : undefined}
            numbered={Boolean(saved)}
            className="max-w-sm shrink-0 @xl:w-80"
          />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-text">Talk it over</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-text">
              {ESCAPE_DEBRIEF.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The runner keeps its answers to itself: this sits in its answered slot and passes one on. */
function LockTried({
  id,
  right,
  onTried,
}: {
  id: string;
  right: boolean;
  onTried: (id: string, right: boolean) => void;
}) {
  useEffect(() => onTried(id, right), [id, right, onTried]);
  return null;
}

function EscapeHere({ api, run, log }: { api: GameApi; run: EscapeRun; log: Log }) {
  const chain = escapeChain(CHAIN);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const takeFocus = useRef(api.takeFocus);
  takeFocus.current = api.takeFocus;
  // One game for this run: a reload deals it afresh, from the first lock.
  const [game] = useState(() =>
    escapeGame(CHAIN, { id: `ib-escape-${Date.now()}`, title: api.activity.name })
  );
  const [all, setAll] = useState(false);
  const [tried, setTried] = useState<Record<string, boolean>>({});
  const onTried = useCallback(
    (id: string, right: boolean) => setTried((t) => (t[id] === right ? t : { ...t, [id]: right })),
    []
  );
  const locks = lockStates(tried);
  // The summary takes focus when the run ends here, never on a reload.
  const finishedHere = useRef(false);

  useEffect(() => {
    if (takeFocus.current()) headingRef.current?.focus();
  }, []);

  const onFinish = (_: unknown, state: PracticeState) => {
    finishedHere.current = true;
    const kept = keepResult(
      "one-screen",
      escapeResultFrom(CHAIN, { screen: state }),
      new Date().toISOString(),
      log
    );
    if (!kept) return;
    // Amr celebrates in the same tick as the log.
    cheer("icebreaker", "milestone");
    undoable({
      label: "Saved the escape result",
      id: `ib-escape-save-${kept.row.id}`,
      apply: () => {},
      revert: kept.undo,
    });
  };

  return (
    <section aria-labelledby="ib-escape-run" className="space-y-5">
      <div className="space-y-1">
        <h3
          id="ib-escape-run"
          ref={headingRef}
          tabIndex={-1}
          className="break-words font-display text-2xl font-bold text-text focus-visible:outline-none"
        >
          {chain.title}
        </h3>
        <ClockLine activity={api.activity} run={run} />
      </div>
      {run.finishedAt ? (
        <EscapeSummary run={run} takeFocus={finishedHere.current} />
      ) : (
        <>
          <div className="@container">
            <div className="grid items-center gap-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] @5xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
              <Hints run={run} locks={locks} />
              <EscapeDoor
                locks={locks}
                hints={hintsByLock(run)}
                className="order-first max-w-sm justify-self-center @3xl:order-none @3xl:max-w-none"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1"
              aria-pressed={all}
              onClick={() => setAll((v) => !v)}
            >
              {all ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              Show every clue here
            </Button>
            {all && <EveryClue />}
          </div>
          <PracticeRunner
            game={game}
            onFinish={onFinish}
            headingLevel={3}
            afterAnswer={(q, { right }) => <LockTried id={q.id} right={right} onTried={onTried} />}
          />
        </>
      )}
      <Button
        type="button"
        variant={run.finishedAt ? "default" : "ghost"}
        onClick={api.backToSetup}
      >
        Back to the setup
      </Button>
    </section>
  );
}

function EscapeLive({ api, run, log }: { api: GameApi; run: EscapeRun; log: Log }) {
  const chain = escapeChain(CHAIN);
  return (
    <section aria-labelledby="ib-escape-live" className="space-y-5">
      <div className="space-y-1">
        <h3 id="ib-escape-live" className="break-words font-display text-2xl font-bold text-text">
          {chain.title}
        </h3>
        <ClockLine activity={api.activity} run={run} />
        <p className="text-sm text-sub">
          The locks are in the room below: open the room, start, and close each lock when the team
          agrees. Save the results at the end to keep the counts.
        </p>
      </div>
      {run.finishedAt ? (
        <>
          <EscapeSummary run={run} takeFocus={false} />
          <p className="text-sm text-sub">{ESCAPE_ANOTHER_GAME}</p>
        </>
      ) : (
        <Hints run={run} />
      )}
      <ClueOut players={run.players} log={log} />
      <Button type="button" variant="ghost" onClick={api.backToSetup}>
        Back to the setup
      </Button>
    </section>
  );
}
