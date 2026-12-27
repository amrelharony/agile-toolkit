"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dices, Plus } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import type { AiSource } from "@/lib/ai/task-types";
import { cheer } from "@/lib/celebrate/cheer";
import { validateBallRound } from "@/lib/flow-games/ball-point";
import {
  FLOW_GAME_NAMES,
  isFlowGameBuilt,
  isFlowGameId,
  type FlowGameId,
} from "@/lib/flow-games/games";
import {
  DEBRIEF_FULL,
  NO_RUN,
  TOO_BIG,
  newDebriefId,
  newRunId,
  newSeed,
  pennyRoundsCleared,
  planAddDebrief,
  planAddExamples,
  planBallLive,
  planClearExamples,
  planDebriefLinks,
  planDebtSprint,
  planDebtSprints,
  planDebtUndo,
  planFbChange,
  planFbDay,
  planFbRound,
  planFbUndoDay,
  planFinishRun,
  planOpenRun,
  planPennySettings,
  planPennySimulated,
  planRecordRound,
  planRemoveDebrief,
  planRemoveRun,
  planRestoreDebrief,
  planRestorePennyPlay,
  planRestoreRun,
  planStartRun,
  roundCount,
  type Plan,
} from "@/lib/flow-games/model";
import { roundComplete } from "@/lib/flow-games/featureban";
import { validatePennyReal } from "@/lib/flow-games/penny";
import {
  normalizeFlowGamesState,
  type DebriefLine,
  type DebtSprint,
  type FlowGameRun,
  type FlowGamesState,
  type PennyPlay,
} from "@/lib/flow-games/state";
import {
  flowGamesReady,
  flowGamesState,
  hydrateFlowGames,
  updateFlowGames,
  useFlowGames,
} from "@/lib/flow-games/store";
import { FLOW_GAMES_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_FLOW_GAMES } from "@/lib/mascot/pictures/flow-games";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import type { FbDayResult } from "./featureban-view";
import { toMarkdown } from "./markdown";
import { RunView, type RunActions } from "./run-view";
import { SavedGames } from "./saved-games";
import { GameCards, StartForm, type StartValues } from "./start-form";
import { startFlowRound, startFlowStep, stopFlowTimer } from "./timer";
import { cantLoad } from "@/lib/utils/cant-load";

export const TOOL_ID = "flow-games";

const nowIso = () => new Date().toISOString();
const short = (t: string, max = 50) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);
const lines = (n: number) => `${n} debrief ${n === 1 ? "line" : "lines"}`;

type Applied<T extends object> =
  | ({ ok: true; state: FlowGamesState } & T)
  | { ok: false; reason: string };

/**
 * Run a planner on the stored games and save what it returns: its answer,
 * or why nothing was saved (still loading, or too big for a synced row).
 */
function apply<T extends object>(plan: (s: FlowGamesState) => Plan<T>): Applied<T> {
  let answer: Plan<T> | null = null;
  const r = updateFlowGames((s) => {
    const p = plan(s);
    answer = p;
    return p.ok ? p.state : null;
  });
  const a = answer as Plan<T> | null;
  if (!a) return { ok: false, reason: "The games are still loading. Try again in a moment." };
  if (!a.ok) return a;
  if (!r.ok) return { ok: false, reason: r.reason === "too_big" ? TOO_BIG : "Nothing changed." };
  return a;
}

const focusSoon = (find: () => HTMLElement | null | undefined) =>
  requestAnimationFrame(() => find()?.focus());

/**
 * Flow Games: short team games that show how work flows. Pick a game (the
 * penny game, the dot game, coin-flip kanban, debt dice or ball pass), name
 * the players and Start game; play its rounds with the docked timer, flip
 * the coins or roll the dice, or let the page work the penny game out;
 * compare the rounds on a chart; Finish game, then keep debrief
 * questions (Ask Amr or Suggest without AI) and send a takeaway to Retro
 * Actions or the Working Agreement. The games live in the tool's own store,
 * which Amr's verbs read and write too (on the server through the user's
 * synced row). No live room: Present mode and screen share cover remote play.
 */
export function FlowGamesClient() {
  const [ready, setReady] = useState(flowGamesReady);
  useEffect(() => {
    let live = true;
    void hydrateFlowGames().finally(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const rawRuns = useFlowGames((s) => s.runs);
  const rawActive = useFlowGames((s) => s.activeRunId);
  const state = useMemo(
    () => normalizeFlowGamesState({ runs: rawRuns, activeRunId: rawActive }),
    [rawRuns, rawActive]
  );
  const { log } = useHistoryLogger(TOOL_ID);
  const [chosen, setChosen] = useState<FlowGameId | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pendingQuery, setPendingQuery] = useState<URLSearchParams | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const run = state.runs.find((r) => r.id === state.activeRunId) ?? null;
  const hasExample = state.runs.some((r) => isExampleId(r.id));
  const markdown = useMemo(() => (run ? toMarkdown(run) : ""), [run]);

  const freshRun = (id: string) => flowGamesState().runs.find((r) => r.id === id) ?? null;

  /* ── Opening, starting, deleting ──────────────────────────────────── */

  const open = useCallback((id: string | null) => {
    const a = apply((s) => planOpenRun(s, id));
    if (!a.ok) {
      setStatus(a.reason);
      return;
    }
    setStatus(null);
    if (id) focusSoon(() => document.querySelector<HTMLElement>("[data-run-heading]"));
  }, []);

  /** Close the game shown (Close game, New game): focus lands on the first game card. */
  const closeRun = () => {
    open(null);
    focusSoon(() => pickerRef.current?.querySelector<HTMLElement>("[data-game-card]"));
  };

  /** `?run=<id>` opens a game and `?game=<id>` chooses one for the start form, once the games are in. */
  const onQuery = useCallback((q: URLSearchParams) => setPendingQuery(q), []);
  useEffect(() => {
    if (!ready || !pendingQuery) return;
    const runId = pendingQuery.get("run");
    const game = pendingQuery.get("game");
    setPendingQuery(null);
    if (runId) {
      dropSearchParam("run");
      open(runId);
    }
    if (game) {
      dropSearchParam("game");
      if (isFlowGameId(game) && isFlowGameBuilt(game)) {
        if (!runId) open(null);
        setChosen(game);
      }
    }
  }, [ready, pendingQuery, open]);

  const start = (game: FlowGameId, values: StartValues, from?: FlowGameRun): string | null => {
    const a = apply((s) =>
      planStartRun(
        s,
        { game, title: values.title, players: values.players, count: values.count, from },
        { id: newRunId(), now: nowIso(), seed: newSeed() }
      )
    );
    if (!a.ok) {
      setStatus(a.reason);
      return a.reason;
    }
    log(FLOW_GAMES_ACTIONS.RUN_CREATED, { game, players: a.run.players.length });
    setChosen(null);
    setStatus(`Started “${short(a.run.title)}”.`);
    focusSoon(() => document.querySelector<HTMLElement>("[data-run-heading]"));
    return null;
  };

  const removeRun = (target: FlowGameRun) => {
    const before = flowGamesState().runs;
    const index = before.findIndex((r) => r.id === target.id);
    const nextId =
      before.slice(index + 1).find((r) => r.id !== target.id)?.id ?? before[index - 1]?.id;
    let removed: FlowGameRun | null = null;
    undoable({
      id: `fg-remove-${target.id}`,
      label: `Deleted “${short(target.title)}”`,
      apply: () => {
        const a = apply((s) => planRemoveRun(s, target.id));
        if (!a.ok) {
          setStatus(a.reason);
          return;
        }
        removed = a.run;
        log(FLOW_GAMES_ACTIONS.RUN_REMOVED, { game: target.game });
      },
      revert: () => {
        const back = removed;
        if (!back) return;
        const a = apply((s) => planRestoreRun(s, back, index));
        if (!a.ok) setStatus(a.reason);
      },
    });
    // Focus the next row's Open, else the game picker when the list empties.
    focusSoon(
      () =>
        (nextId
          ? document.querySelector<HTMLElement>(`[data-run-row="${nextId}"] [data-open-run]`)
          : null) ?? pickerRef.current?.querySelector<HTMLElement>("[data-game-card]")
    );
  };

  /* ── Examples ─────────────────────────────────────────────────────── */

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void import("./example").then(({ buildExample }) => {
      const a = apply((s) => planAddExamples(s, buildExample()));
      if (!a.ok) setStatus(a.reason);
      else setStatus(null);
    }, cantLoad("the example"));
  const clearExample = () => {
    let removed: FlowGameRun[] = [];
    undoable({
      id: "fg-clear-example",
      label: "Cleared the example",
      apply: () => {
        const a = apply((s) => planClearExamples(s));
        if (a.ok) removed = a.removed;
      },
      revert: () => {
        if (removed.length > 0) apply((s) => planAddExamples(s, removed));
      },
    });
    // The game picker when no game is left open, else the open game's heading.
    focusSoon(
      () =>
        pickerRef.current?.querySelector<HTMLElement>("[data-game-card]") ??
        document.querySelector<HTMLElement>("[data-run-heading]")
    );
  };

  /* ── One game's actions ───────────────────────────────────────────── */

  const actionsFor = (r: FlowGameRun): RunActions => {
    const record = (input: Parameters<typeof planRecordRound>[2]) =>
      apply((s) => planRecordRound(s, r.id, input, nowIso()));
    return {
      finish: () => {
        const a = apply((s) => planFinishRun(s, r.id, nowIso()));
        if (!a.ok) {
          setStatus(a.reason);
          return;
        }
        stopFlowTimer();
        // The milestone and Amr's dance in the same tick.
        log(FLOW_GAMES_ACTIONS.RUN_FINISHED, { game: r.game, rounds: roundCount(a.run) });
        cheer(TOOL_ID, "milestone");
        setStatus("Game finished. Keep a few debrief questions below.");
        focusSoon(() => document.querySelector<HTMLElement>("[data-run-heading]"));
      },
      playAgain: () => start(r.game, { title: "", players: r.players, count: r.players.length }, r),
      close: closeRun,
      penny: {
        saveSettings: (settings) => {
          const fresh = freshRun(r.id);
          if (!fresh || fresh.game !== "penny") return NO_RUN;
          const cleared = pennyRoundsCleared(fresh.play, settings);
          if (cleared.length === 0) {
            const a = apply((s) => planPennySettings(s, r.id, settings, nowIso()));
            return a.ok ? null : a.reason;
          }
          // The save clears rounds timed with real coins: Undo brings the old play back.
          const dry = planPennySettings(flowGamesState(), r.id, settings, nowIso());
          if (!dry.ok) return dry.reason;
          const previous = fresh.play;
          // Whether the simulation was shown is no reason to keep the newer play.
          const playKey = (play: PennyPlay) => ({ ...play, simulated: false });
          let put = playKey(previous);
          let why: string | null = null;
          let saved = false;
          undoable({
            id: `fg-settings-${r.id}`,
            label: `Saved the settings and cleared ${cleared.length} timed ${
              cleared.length === 1 ? "round" : "rounds"
            }`,
            apply: () => {
              const a = apply((s) => planPennySettings(s, r.id, settings, nowIso()));
              saved = a.ok;
              why = a.ok ? null : a.reason;
              const now = freshRun(r.id);
              if (now?.game === "penny") put = playKey(now.play);
            },
            revert: () => {
              if (!saved) return;
              // Set or timed again since: the newer play stays.
              const now = freshRun(r.id);
              if (now?.game === "penny" && !stillSaved(playKey(now.play), put, "the game")) return;
              const b = apply((s) => planRestorePennyPlay(s, r.id, previous, nowIso()));
              if (!b.ok) setStatus(b.reason);
            },
          });
          return why;
        },
        simulate: () => {
          const a = apply((s) => planPennySimulated(s, r.id, nowIso()));
          if (!a.ok) {
            setStatus(a.reason);
            return false;
          }
          const play = a.run.game === "penny" ? a.run.play : null;
          log(FLOW_GAMES_ACTIONS.SIMULATION_RUN, {
            game: "penny",
            count: play?.batches.length ?? 0,
          });
          return true;
        },
        startReal: (batch) => {
          const fresh = freshRun(r.id);
          const index = fresh?.game === "penny" ? fresh.play.batches.indexOf(batch) : -1;
          log(FLOW_GAMES_ACTIONS.ROUND_STARTED, { game: "penny", round: index + 1 });
        },
        recordReal: (real, how) => {
          const fresh = freshRun(r.id);
          if (!fresh || fresh.game !== "penny") return NO_RUN;
          const v = validatePennyReal(real, fresh.play);
          if (!v.ok) return v.reason;
          const save = () => {
            const a = record({ game: "penny", real: v.real });
            if (a.ok) log(FLOW_GAMES_ACTIONS.ROUND_RECORDED, { game: "penny", round: a.round });
            return a;
          };
          // Timed again with the stopwatch: the earlier times (station times
          // too) are replaced, with Undo. Typed station times just save.
          const before =
            how === "stopwatch" ? fresh.play.real.find((x) => x.batch === v.real.batch) : undefined;
          if (!before) {
            const a = save();
            return a.ok ? null : a.reason;
          }
          // Checked first, so a refusal shows its reason and no Undo.
          const dry = planRecordRound(
            flowGamesState(),
            r.id,
            { game: "penny", real: v.real },
            nowIso()
          );
          if (!dry.ok) return dry.reason;
          let why: string | null = null;
          let saved = false;
          undoable({
            id: `fg-real-${r.id}-${v.real.batch}`,
            label: `Replaced the times for batches of ${v.real.batch}`,
            apply: () => {
              const a = save();
              saved = a.ok;
              why = a.ok ? null : a.reason;
            },
            revert: () => {
              if (!saved) return;
              const now = freshRun(r.id);
              const times =
                now?.game === "penny" && now.play.real.find((x) => x.batch === v.real.batch);
              if (!stillSaved(times, v.real, `the times for batches of ${v.real.batch}`)) return;
              const b = apply((s) =>
                planRecordRound(s, r.id, { game: "penny", real: before }, nowIso())
              );
              if (!b.ok) setStatus(b.reason);
            },
          });
          return why;
        },
      },
      featureban: {
        startRound: (settings) => {
          const a = apply((s) => planFbRound(s, r.id, settings, nowIso()));
          if (!a.ok) return a.reason;
          log(FLOW_GAMES_ACTIONS.ROUND_STARTED, { game: "featureban", round: a.round });
          return null;
        },
        playDay: (flips) => {
          // Checked first, so a refusal shows its reason and no Undo.
          const dry = planFbDay(flowGamesState(), r.id, flips, nowIso());
          if (!dry.ok) return dry;
          const before = dry.before;
          let result: FbDayResult = { ok: false, reason: NO_RUN };
          undoable({
            // Each day its own toast, so Undo takes back that day only.
            id: `fg-undo-day-${r.id}-${before.n}-${before.day + 1}`,
            label: `Played day ${before.day + 1} of round ${before.n}`,
            apply: () => {
              const a = apply((s) => planFbDay(s, r.id, flips, nowIso()));
              if (!a.ok) {
                result = a;
                return;
              }
              result = { ok: true, lines: a.lines };
              // A round is recorded once its last day is played.
              if (roundComplete(a.after))
                log(FLOW_GAMES_ACTIONS.ROUND_RECORDED, { game: "featureban", round: a.after.n });
            },
            revert: () => {
              if (!result.ok) return;
              const b = apply((s) => planFbUndoDay(s, r.id, before, nowIso()));
              if (!b.ok) setStatus(b.reason);
            },
          });
          return result;
        },
        change: (cardId, change) => {
          const a = apply((s) => planFbChange(s, r.id, cardId, change, nowIso()));
          return a.ok ? null : a.reason;
        },
      },
      debt: {
        setSprints: (sprints) => {
          const a = apply((s) => planDebtSprints(s, r.id, sprints, nowIso()));
          return a.ok ? null : a.reason;
        },
        playSprint: (team, choice, roll) => {
          // Checked first, so a refusal shows its reason and no Undo.
          const dry = planDebtSprint(flowGamesState(), r.id, team, choice, roll, nowIso());
          if (!dry.ok) return dry.reason;
          const n = dry.sprint.n;
          let played: DebtSprint | string = NO_RUN;
          undoable({
            id: `fg-undo-sprint-${r.id}-${team}-${n}`,
            label: `Played sprint ${n} for ${short(r.players[team] ?? `Team ${team + 1}`, 30)}`,
            apply: () => {
              const a = apply((s) => planDebtSprint(s, r.id, team, choice, roll, nowIso()));
              if (!a.ok) {
                played = a.reason;
                return;
              }
              played = a.sprint;
              log(FLOW_GAMES_ACTIONS.ROUND_RECORDED, { game: "dice-of-debt", round: n });
            },
            revert: () => {
              if (typeof played === "string") return;
              const b = apply((s) => planDebtUndo(s, r.id, team, n, nowIso()));
              if (!b.ok) setStatus(b.reason);
            },
          });
          return played;
        },
      },
      dots: {
        startRound: (n, minutes) => {
          const claim = startFlowRound(`Dot game round ${n}`, minutes * 60);
          if (claim.ok) log(FLOW_GAMES_ACTIONS.ROUND_STARTED, { game: "dots", round: n });
          return claim;
        },
        record: (values) => {
          const a = record({ game: "dots", round: values });
          if (!a.ok) return a.reason;
          stopFlowTimer();
          log(FLOW_GAMES_ACTIONS.ROUND_RECORDED, { game: "dots", round: a.round });
          setStatus(`Round ${a.round} saved.`);
          return null;
        },
      },
      ball: {
        claimStep: (steps) => startFlowStep(steps),
        started: (n) => log(FLOW_GAMES_ACTIONS.ROUND_STARTED, { game: "ball-point", round: n }),
        record: (n, values, played) => {
          const v = validateBallRound(values);
          if (!v.ok) return v.reason;
          const a = record({ game: "ball-point", round: v.round, n });
          if (!a.ok) return a.reason;
          if (played)
            log(FLOW_GAMES_ACTIONS.ROUND_RECORDED, { game: "ball-point", round: a.round });
          return null;
        },
        mark: (live) => {
          const a = apply((s) => planBallLive(s, r.id, live, nowIso()));
          return a.ok ? null : a.reason;
        },
        stopClock: stopFlowTimer,
      },
      debrief: {
        accept: (texts: string[], via: AiSource) => {
          // Checked first, so a refusal shows its reason and no Undo.
          const dry = planAddDebrief(flowGamesState(), r.id, texts, newDebriefId, nowIso());
          if (!dry.ok) {
            setStatus(dry.reason);
            return false;
          }
          let added: DebriefLine[] = [];
          let full: number[] = [];
          undoable({
            id: `fg-debrief-${r.id}`,
            label: `Kept ${lines(dry.added.length)}`,
            apply: () => {
              const a = apply((s) => planAddDebrief(s, r.id, texts, newDebriefId, nowIso()));
              if (!a.ok) {
                setStatus(a.reason);
                return;
              }
              added = a.added;
              full = a.full;
              log(FLOW_GAMES_ACTIONS.DEBRIEF_ADDED, { count: a.added.length, via });
              // Lines past the 8 stay on offer; say why they weren't kept.
              setStatus(a.full.length > 0 ? DEBRIEF_FULL : null);
            },
            revert: () => {
              if (added.length > 0)
                apply((s) =>
                  planRemoveDebrief(
                    s,
                    r.id,
                    added.map((l) => l.id),
                    nowIso()
                  )
                );
            },
          });
          return added.length > 0 ? full : false;
        },
        remove: (line) => {
          let removed: { line: DebriefLine; index: number }[] = [];
          undoable({
            id: `fg-line-${line.id}`,
            label: `Removed “${short(line.text)}”`,
            apply: () => {
              const a = apply((s) => planRemoveDebrief(s, r.id, [line.id], nowIso()));
              if (a.ok) removed = a.removed;
              else setStatus(a.reason);
            },
            revert: () => {
              if (removed.length > 0) apply((s) => planRestoreDebrief(s, r.id, removed, nowIso()));
            },
          });
        },
        links: (lineId, update) => {
          const a = apply((s) => planDebriefLinks(s, r.id, lineId, update, nowIso()));
          if (!a.ok) {
            setStatus(a.reason);
            return false; // the send takes its retro action back
          }
          // A new link (not its Undo) is a takeaway sent.
          const fresh = (a.after ?? []).find(
            (l) => !(a.before ?? []).some((b) => b.route === l.route && b.targetId === l.targetId)
          );
          if (fresh) log(FLOW_GAMES_ACTIONS.TAKEAWAY_SENT, { route: fresh.route });
        },
        getLinks: (lineId) => freshRun(r.id)?.debrief?.find((l) => l.id === lineId)?.sentTo,
        canLink: (lineId) => {
          const probe: HandoffLink = {
            route: "retro-action",
            targetId: "x".repeat(40),
            at: nowIso(),
          };
          return planDebriefLinks(
            flowGamesState(),
            r.id,
            lineId,
            (l) => [...(l ?? []), probe],
            nowIso()
          ).ok;
        },
      },
    };
  };

  /* ── Rendering ────────────────────────────────────────────────────── */

  const wrapper = (children: ReactNode) => (
    <ToolPageWrapper
      toolId="flow-games"
      title="Flow Games"
      description="Quick team games about how work flows, with round timers and charts of what changed."
      category="Flow & Delivery"
      nextStep={{ preview: hasExample }}
    >
      {children}
    </ToolPageWrapper>
  );

  if (!ready) return wrapper(<WorkspaceLoading>Loading the games…</WorkspaceLoading>);

  const picker = (
    <div ref={pickerRef}>
      <SectionCard title="Pick a game" icon={Dices} contentClassName="space-y-4">
        <GameCards chosen={chosen} onChoose={setChosen} />
        {chosen ? (
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="font-display text-base text-text">Start a {FLOW_GAME_NAMES[chosen]}</h3>
            <StartForm
              key={chosen}
              game={chosen}
              onStart={(values) => start(chosen, values)}
              onCancel={() => setChosen(null)}
            />
          </div>
        ) : (
          <p className="text-sm text-sub">Click a game to start one.</p>
        )}
      </SectionCard>
    </div>
  );

  return wrapper(
    <div className="space-y-4">
      <OnSearchParams onChange={onQuery} />
      {hasExample && <ExampleNotice onClear={clearExample} />}
      {status && (
        <p
          role="status"
          className="rounded-md border border-border bg-card px-3 py-2 text-sm text-text"
        >
          {status}
        </p>
      )}

      {state.runs.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {run && (
            <Button type="button" variant="outline" size="sm" onClick={closeRun}>
              <Plus aria-hidden="true" />
              New game
            </Button>
          )}
          {run && (
            <ExportButton
              filename="flow-game"
              markdown={markdown}
              clipboardText={markdown}
              jsonData={run}
            />
          )}
        </div>
      )}

      {run ? <RunView key={run.id} run={run} actions={actionsFor(run)} /> : picker}

      {state.runs.length === 0 ? (
        <EmptyState
          picture={AMR_FLOW_GAMES}
          icon={Dices}
          action={<LoadExampleButton onLoad={loadExample} />}
        >
          No games yet. Click a game above, add the players and press Start game, or load an example
          to see three finished games.
        </EmptyState>
      ) : (
        <SavedGames
          runs={state.runs}
          openId={run?.id ?? null}
          onOpen={(r) => open(r.id)}
          onDelete={removeRun}
        />
      )}
    </div>
  );
}
