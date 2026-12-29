"use client";

/**
 * Team Structure Game: try out team structures with your own team. Build
 * two to four ways to set up the teams (each person placed in one team),
 * test each against challenges (drawn, typed or from Amr), rate how well
 * each copes (by hand, or on everyone's phones), compare, choose one, then
 * plan the move in Reteaming and put its teams on the team map.
 *
 * Games live in the workspace (meddlersGames), so Amr and the next steps
 * read the same records. `?game=<id>` opens one, then is dropped.
 *
 * The live rating round is one page-level panel, never in a structure's
 * tab: its subject (the game, the challenge and the structures) is
 * snapshotted when the room opens, the challenge picker is off while it's
 * live, and switching game, New game, Load example, Clear example, deleting
 * the game, and removing the round's structure or challenge ask first,
 * then end the room with the signed end so phones hear "The host ended the
 * room".
 *
 * Store writes stamp nothing: each change stamps `updatedAt` here. Example
 * games carry example ids: Clear example removes them (with Undo), they're
 * never planned or put on the map, and changes to them aren't logged.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Group, Pencil, Plus, Radio, Trash2, X } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useClientToday } from "@/hooks/use-client-today";
import { MEDDLERS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_STRUCTURE_GAME } from "@/lib/mascot/pictures/structure-game";
import { cardKey } from "@/lib/meddlers/deck";
import {
  MEDDLERS_TOO_BIG,
  blankGame,
  fitsRow,
  newGameId,
  normalizeGame,
  readMeddlersGames,
  withRating,
  withRatingsUndone,
  type GameValues,
} from "@/lib/meddlers/model";
import { challengeFromRoundId, ratingQuestionnaire, scoresFromResult } from "@/lib/meddlers/rating";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import { MEDDLERS_ROOM_NOTE } from "@/lib/site/org-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { MeddlersGame } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import { DetailsForm } from "./details-form";
import { SELECT_CLASS } from "./fields";
import type { GameHandle, GameWrite } from "./game-handle";
import { GameOutcome } from "./game-outcome";
import { GameSetup } from "./game-setup";
import { MEDDLERS_CREDIT, gameToMarkdown } from "./markdown";
import { NewGameForm } from "./new-game-form";
import { GamePicture } from "./structure-picture";
import { cantLoad } from "@/lib/utils/cant-load";
import { ListBeside } from "@/components/shared/list-beside";

const TOOL_ID = "meddlers";
const NONE: readonly never[] = [];
/** Why the round's pickers are off while it's live (the kit's own words for it). */
const LIVE_REASON = "End the live round to change this.";
/** The same, once the round has ended: its ended panel still saves under the challenge it held. */
const ENDED_REASON = "Close the ended round to change this.";
/**
 * Once on the page, beside the practice's credit (Decision D5's "not
 * endorsed" line, worded for a game rather than a kit).
 */
const GAME_INDEPENDENT =
  "This game is independent and not endorsed by Management 3.0. Its cards and words are our own.";
/** Said when the challenge a round asked about went while it ran. */
const CHALLENGE_GONE = "That challenge was removed, so the result wasn't saved.";
/** Its words are locked here while the round is on, but not in another tab. */
const CHALLENGE_REWORDED = "That challenge was changed in another tab, so the result wasn't saved.";

/** The rating panel, and the vote kit with it, load on "Rate on phones". */
const RateLive = dynamic(
  part(() => import("./rate-live").then((m) => m.RateLive)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Preparing the round…</p>,
  }
);

const ws = () => useWorkspaceStore.getState();
const fresh = (id: string) => normalizeGame((ws().meddlersGames ?? []).find((g) => g.id === id));
const nowIso = () => new Date().toISOString();
const short = (s: string, max = 40) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

function slugOf(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "game";
}

/** The live round's subject, kept from the moment the room opens. */
interface LiveRound {
  gameId: string;
  challengeId: string;
  challengeText: string;
  structureIds: string[];
  questionnaire: Questionnaire;
  unsaved: boolean;
}

/** What would end the room, waiting on the host's answer. */
type RoomEnder =
  | "switch"
  | "delete"
  | "new"
  | "example"
  | "clear"
  | "close"
  | "structure"
  | "challenge";
const ENDER_TEXT: Record<RoomEnder, string> = {
  switch: "Showing another game",
  delete: "Deleting the game",
  new: "Starting a new game",
  example: "Loading the example",
  clear: "Clearing the example",
  close: "Closing the rating",
  structure: "Removing a structure it rates",
  challenge: "Removing its challenge",
};
const ENDER_CONFIRM: Record<RoomEnder, string> = {
  switch: "End it and switch",
  delete: "End it and delete",
  new: "End it and start",
  example: "End it and load",
  clear: "End it and clear",
  close: "End it and close",
  structure: "End it and remove",
  challenge: "End it and remove",
};
/** The same, once the room has ended and only its ended panel is left. */
const ENDED_CONFIRM: Record<RoomEnder, string> = {
  switch: "Switch anyway",
  delete: "Delete anyway",
  new: "Start anyway",
  example: "Load anyway",
  clear: "Clear anyway",
  close: "Close anyway",
  structure: "Remove anyway",
  challenge: "Remove anyway",
};

export function MeddlersClient() {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.meddlersGames) ?? NONE;
  const games = useMemo(() => readMeddlersGames(stored), [stored]);
  const roster = useTeamRoster();
  const today = useClientToday();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const headingRef = useRef<HTMLSpanElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const rateRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<"shown" | "start" | "new" | "rate" | "edit" | null>(null);
  /** The game whose title and context are being edited, and why the last save was refused. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editProblem, setEditProblem] = useState<string | null>(null);
  const closeDetails = () => {
    setEditingId(null);
    focus.current = "edit";
  };

  /* ── The rating round on phones ────────────────────────────────── */
  /** The game and challenge the rating panel is open on; null when it's closed. */
  const [panel, setPanel] = useState<{ gameId: string; challengeId: string } | null>(null);
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const [picked, setPicked] = useState<string>("");
  const [live, setLive] = useState<LiveRound | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  /** That room has ended (End room, idle, its limit); its ended panel shows until Close. */
  const [roomEnded, setRoomEnded] = useState(false);
  const endRoomRef = useRef<(() => Promise<void>) | null>(null);
  const [rateNote, setRateNote] = useState("");
  const [pending, setPending] = useState<{ go: () => void; ends: RoomEnder } | null>(null);
  /** Run `go`, or, when it would take the live room away, ask first. */
  const guard = useCallback((endsRoom: boolean, ends: RoomEnder, go: () => void) => {
    if (endsRoom && liveRef.current) setPending({ go, ends });
    else go();
  }, []);

  const selected = games.find((g) => g.id === selectedId) ?? games[0] ?? null;
  // Pin what shows: with nothing picked the newest game shows, and it stays
  // shown whatever another tab or Amr changes.
  if (hydrated && selected && selected.id !== selectedId) setSelectedId(selected.id);
  // The form goes with its game: an Undo that brings the game back doesn't open it again.
  if (editingId !== null && editingId !== selected?.id) setEditingId(null);
  const example = hasExampleItems(games);
  /** Whether showing `id` would take the live room's game away. */
  const leaves = useCallback(
    (id: string | null) => Boolean(liveRef.current && liveRef.current.gameId !== id),
    []
  );

  useEffect(() => {
    const want = focus.current;
    if (!want) return;
    focus.current = null;
    const target =
      want === "start"
        ? startRef.current?.querySelector<HTMLElement>("input, button")
        : want === "new" || want === "edit"
          ? (want === "new" ? newRef : editRef).current
          : want === "rate"
            ? // The button that opens the rating, or, once it's open, the challenge to rate.
              (rateRef.current?.querySelector<HTMLElement>("[data-rate-open]") ??
              rateRef.current?.querySelector<HTMLElement>("select"))
            : (headingRef.current ?? startRef.current?.querySelector<HTMLElement>("input, button"));
    target?.focus();
  });

  const show = useCallback(
    (id: string) =>
      guard(leaves(id), "switch", () => {
        setSelectedId(id);
        setCreating(false);
        if (panelRef.current?.gameId !== id) setPanel(null);
        focus.current = "shown";
      }),
    [guard, leaves]
  );

  const openFromUrl = useCallback(
    (params: URLSearchParams) => {
      const id = params.get("game");
      if (!id) return;
      dropSearchParam("game");
      show(id);
    },
    [show]
  );

  const logFor = useCallback(
    (id: string) => (action: string, payload?: Record<string, unknown>) => {
      if (!isExampleId(id)) log(action, payload);
    },
    [log]
  );

  const handleFor = useCallback(
    (g: MeddlersGame): GameHandle => ({
      game: g,
      example: isExampleId(g.id),
      read: () => fresh(g.id),
      write: (fn): GameWrite => {
        const cur = fresh(g.id);
        if (!cur) return { ok: false, message: "This game isn't here any more." };
        const changed = fn(cur);
        if (!changed || changed === cur) return { ok: false, message: null };
        const next = { ...changed, updatedAt: nowIso() };
        if (!fitsRow(next)) return { ok: false, message: MEDDLERS_TOO_BIG };
        ws().upsertMeddlersGame(next);
        return { ok: true, game: next };
      },
      log: logFor(g.id),
    }),
    [logFor]
  );

  const create = (values: GameValues) => {
    const g = blankGame({ id: newGameId(), values, now: nowIso() });
    ws().upsertMeddlersGame(g);
    log(MEDDLERS_ACTIONS.GAME_CREATED, {
      source: values.source,
      people: values.people.length,
    });
    setCreating(false);
    setPanel(null);
    setSelectedId(g.id);
    focus.current = "shown";
    announce(`Started “${short(g.title)}”.`);
  };

  const remove = (g: MeddlersGame) => {
    const at = games.findIndex((x) => x.id === g.id);
    const neighbour = games[at + 1] ?? games[at - 1];
    const saved = (ws().meddlersGames ?? []).find((x) => x.id === g.id) ?? g;
    undoable({
      label: `Deleted “${short(g.title)}”`,
      id: `meddlers-delete-${g.id}`,
      apply: () => {
        ws().removeMeddlersGame(g.id);
        if (!isExampleId(g.id)) {
          log(MEDDLERS_ACTIONS.GAME_REMOVED, { structures: g.structures.length });
        }
      },
      revert: () => {
        if (!(ws().meddlersGames ?? []).some((x) => x.id === g.id)) ws().upsertMeddlersGame(saved);
        setSelectedId(g.id);
      },
    });
    if (panelRef.current?.gameId === g.id) setPanel(null);
    if (neighbour) {
      setSelectedId(neighbour.id);
      focus.current = "shown";
    } else {
      setSelectedId(null);
      focus.current = "start";
    }
  };

  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    guard(Boolean(liveRef.current), "example", () => {
      void import("./example").then(({ buildExample }) => {
        for (const g of buildExample(today || new Date().toISOString().slice(0, 10))) {
          ws().upsertMeddlersGame(g);
        }
        setSelectedId(null);
        setPanel(null);
      }, cantLoad("the example"));
    });
  const clearExample = () =>
    guard(isExampleId(liveRef.current?.gameId), "clear", () => {
      let removed: MeddlersGame[] = [];
      undoable({
        label: "Cleared the example",
        id: "meddlers-clear-example",
        apply: () => {
          removed = (ws().meddlersGames ?? []).filter((g) => isExampleId(g.id));
          for (const g of removed) ws().removeMeddlersGame(g.id);
        },
        revert: () => {
          const kept = ws().meddlersGames ?? [];
          for (const g of removed) {
            if (!kept.some((x) => x.id === g.id)) ws().upsertMeddlersGame(g);
          }
        },
      });
      if (isExampleId(panelRef.current?.gameId)) setPanel(null);
      focusAfterClearingExample();
    });

  /* ── The round ─────────────────────────────────────────────────── */
  const panelGame = panel ? (games.find((g) => g.id === panel.gameId) ?? null) : null;
  const panelQuestionnaire = useMemo(
    () => (panelGame && panel ? ratingQuestionnaire(panelGame, panel.challengeId) : null),
    [panelGame, panel]
  );
  const questionnaireRef = useRef(panelQuestionnaire);
  questionnaireRef.current = panelQuestionnaire;

  const onLiveChange = useCallback((room: LiveVoteRoom | null) => {
    setLive((was) => {
      if (!room) return null;
      if (was) return { ...was, unsaved: room.unsaved };
      // The room opens: its subject is snapshotted now, whatever shows later.
      const p = panelRef.current;
      const q = questionnaireRef.current;
      const g = p ? fresh(p.gameId) : null;
      const c = g?.challenges.find((x) => x.id === p?.challengeId);
      if (!p || !q || !c) return was;
      return {
        gameId: p.gameId,
        challengeId: c.id,
        challengeText: c.text,
        structureIds: q.questions.map((x) => x.id),
        questionnaire: q,
        unsaved: room.unsaved,
      };
    });
  }, []);

  /** Save round: each structure's mean, under the round's own game and challenge; or nothing, and why. */
  const saveRatings = (result: VoteRoundResult): false | (() => void) => {
    const snap = liveRef.current;
    const gameId = snap?.gameId ?? panelRef.current?.gameId ?? null;
    const challengeId = challengeFromRoundId(result.questionnaireId);
    const game = gameId ? fresh(gameId) : null;
    const challenge = game?.challenges.find(
      (c) => c.id === challengeId && (!snap || cardKey(c.text) === cardKey(snap.challengeText))
    );
    if (!game || !challenge) {
      const reworded = game?.challenges.some((c) => c.id === challengeId);
      setRateNote(reworded ? CHALLENGE_REWORDED : CHALLENGE_GONE);
      return false;
    }
    const asked = snap?.structureIds ?? result.questions.map((q) => q.id);
    const scores = scoresFromResult(
      result,
      asked.filter((id) => game.structures.some((s) => s.id === id))
    );
    if (scores.length === 0) {
      setRateNote(
        `Fewer than ${result.minN} people answered, so the totals stay hidden and nothing was saved.`
      );
      return false;
    }
    let next = game;
    for (const s of scores) {
      next = withRating(next, {
        structureId: s.structureId,
        challengeId: challenge.id,
        score: s.score,
        source: "room",
        answers: s.answers,
      });
    }
    next = { ...next, updatedAt: nowIso() };
    if (!fitsRow(next)) {
      setRateNote(MEDDLERS_TOO_BIG);
      return false;
    }
    const saved = next.ratings.filter(
      (r) => r.challengeId === challenge.id && scores.some((s) => s.structureId === r.structureId)
    );
    ws().upsertMeddlersGame(next);
    setRateNote("");
    if (!isExampleId(game.id)) {
      log(MEDDLERS_ACTIONS.RATINGS_COLLECTED, { answers: result.ballots });
    }
    // Only this round's scores go back, in the game as it is by then (game-handle.ts).
    return () => {
      const now = fresh(game.id);
      const back = now && withRatingsUndone(now, saved, game);
      if (back) ws().upsertMeddlersGame({ ...back, updatedAt: nowIso() });
    };
  };

  const rateChallenges = selected?.challenges ?? [];
  const challengeId = rateChallenges.some((c) => c.id === picked)
    ? picked
    : (rateChallenges[0]?.id ?? "");
  const canRate = Boolean(selected && selected.structures.length > 0 && rateChallenges.length > 0);
  const roundOpen = Boolean(panel || live);
  const roundGame = live ? (games.find((g) => g.id === live.gameId) ?? null) : panelGame;
  const roundChallenge = live
    ? live.challengeText
    : (panelGame?.challenges.find((c) => c.id === panel?.challengeId)?.text ?? "");

  const markdown = gameToMarkdown(selected);
  const liveTitle = live ? (games.find((g) => g.id === live.gameId)?.title ?? "") : "";
  // The question before the rating room goes: an ended room only loses results not saved.
  const ender = pending?.ends ?? "switch";
  const roundOn = `The rating round on “${short(liveTitle || "this game")}”`;
  const ask = !roomEnded
    ? {
        title: "End the live round?",
        description: `${roundOn} is still open. ${ENDER_TEXT[ender]} ends it for everyone in it${
          live?.unsaved ? ", and its results aren't saved, so they'd be lost." : "."
        }`,
        confirm: ENDER_CONFIRM[ender],
        cancel: "Keep the round",
      }
    : live?.unsaved
      ? {
          title: "Lose the round's results?",
          description: `${roundOn} has ended, and its results aren't saved. ${ENDER_TEXT[ender]} loses them.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the results",
        }
      : {
          title: "The round has ended",
          description: `${roundOn} has ended, with nothing left to save. ${ENDER_TEXT[ender]} closes it.`,
          confirm: ENDED_CONFIRM[ender],
          cancel: "Keep the round",
        };

  const startCard = (
    <SectionCard title="Start a game" icon={Plus}>
      <div ref={startRef}>
        <NewGameForm
          roster={roster}
          onStart={create}
          onCancel={
            games.length > 0
              ? () => {
                  setCreating(false);
                  focus.current = "new";
                }
              : undefined
          }
        />
      </div>
    </SectionCard>
  );

  return (
    <ToolPageWrapper
      toolId="meddlers"
      title="Team Structure Game"
      description="Team structures played out against real challenges, then the move planned."
      nextStep={{ preview: example }}
    >
      <OnSearchParams onChange={openFromUrl} />
      {!hydrated ? (
        <WorkspaceLoading>Loading games…</WorkspaceLoading>
      ) : (
        <div className="space-y-5">
          {example && <ExampleNotice onClear={clearExample} />}
          {games.length === 0 ? (
            <>
              <EmptyState
                picture={AMR_STRUCTURE_GAME}
                icon={Group}
                action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
              >
                No game yet. Start one below with your team, or load an example.
              </EmptyState>
              {startCard}
            </>
          ) : (
            <ListBeside>
              <nav aria-label="Games" className="min-w-0 space-y-2">
                <ul className="space-y-1.5">
                  {games.map((g) => {
                    const current = selected?.id === g.id;
                    return (
                      <li key={g.id}>
                        <button
                          type="button"
                          aria-current={current ? "true" : undefined}
                          onClick={() => show(g.id)}
                          className={cn(
                            "flex w-full min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                            current
                              ? "border-2 border-accent bg-accent/10"
                              : "border-border bg-card hover:border-accent/40"
                          )}
                        >
                          <GamePicture game={g} />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-medium text-text">
                              {g.title}
                            </span>
                            <span className="block text-xs text-sub">
                              {g.structures.length} of 4 structures · {g.challenges.length}{" "}
                              {g.challenges.length === 1 ? "challenge" : "challenges"}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!creating && (
                  <Button
                    ref={newRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-touch-coarse w-full gap-1.5"
                    onClick={() =>
                      guard(Boolean(liveRef.current), "new", () => {
                        setCreating(true);
                        focus.current = "start";
                      })
                    }
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    New game
                  </Button>
                )}
              </nav>
              <div className="min-w-0 space-y-4">
                {creating && startCard}
                {selected && (
                  <section aria-labelledby={`${selected.id}-heading`} className="min-w-0 space-y-3">
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <h2
                        id={`${selected.id}-heading`}
                        className="flex min-w-0 items-start gap-2 text-lg font-semibold text-text"
                      >
                        <Group className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                        <span
                          ref={headingRef}
                          tabIndex={-1}
                          className="min-w-0 break-words rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {selected.title}
                        </span>
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {editingId !== selected.id && (
                          <Button
                            ref={editRef}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-touch-coarse gap-1"
                            onClick={() => {
                              setEditProblem(null);
                              setEditingId(selected.id);
                            }}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            Edit details
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-touch-coarse gap-1 text-danger"
                          onClick={() =>
                            guard(liveRef.current?.gameId === selected.id, "delete", () =>
                              remove(selected)
                            )
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Delete game
                        </Button>
                      </div>
                    </div>
                    {editingId === selected.id && (
                      <DetailsForm
                        key={`${selected.id}-details`}
                        game={selected}
                        problem={editProblem}
                        onSave={(edit) => {
                          const w = handleFor(selected).write(edit);
                          if (w.ok || !w.message) closeDetails();
                          else setEditProblem(w.message);
                        }}
                        onCancel={closeDetails}
                      />
                    )}
                    {selected.context && editingId !== selected.id && (
                      <p className="whitespace-pre-wrap break-words text-sm text-sub">
                        {selected.context}
                      </p>
                    )}
                    <GameSetup
                      key={selected.id}
                      handle={handleFor(selected)}
                      roster={roster}
                      liveChallengeId={live?.gameId === selected.id ? live.challengeId : null}
                      liveStructureIds={live?.gameId === selected.id ? live.structureIds : []}
                      guardLive={(endsRoom, ends, go) => guard(endsRoom, ends, go)}
                    />
                  </section>
                )}
              </div>
            </ListBeside>
          )}

          {(canRate || roundOpen) && (
            <SectionCard
              title={
                roundOpen && roundGame
                  ? `Rate on phones: “${short(roundChallenge || roundGame.title)}”`
                  : "Rate on phones"
              }
              icon={Radio}
              actions={
                roundOpen ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-touch-coarse gap-1"
                    onClick={() =>
                      guard(Boolean(liveRef.current), "close", () => {
                        setPanel(null);
                        setRateNote("");
                        focus.current = "rate";
                      })
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Close the rating
                  </Button>
                ) : null
              }
            >
              <div ref={rateRef} className="space-y-3">
                <p className="text-sm text-sub">
                  Everyone rates how well each structure copes with one challenge, on their own
                  phone or counted by hand.
                </p>
                <p className="text-xs text-sub">{MEDDLERS_ROOM_NOTE}</p>
                {selected && rateChallenges.length > 0 && (
                  <div className="space-y-1">
                    <Field label="Challenge to rate" className="max-w-xl">
                      {(props) => (
                        <select
                          {...props}
                          className={SELECT_CLASS}
                          value={live ? live.challengeId : (panel?.challengeId ?? challengeId)}
                          disabled={Boolean(live)}
                          aria-describedby={live ? "meddlers-live-reason" : undefined}
                          onChange={(e) => {
                            setPicked(e.target.value);
                            if (panel)
                              setPanel({ gameId: selected.id, challengeId: e.target.value });
                          }}
                        >
                          {rateChallenges.map((c, i) => (
                            <option key={c.id} value={c.id}>
                              {i + 1}. {short(c.text, 80)}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    {live && (
                      <p id="meddlers-live-reason" className="text-xs text-sub">
                        {roomEnded ? ENDED_REASON : LIVE_REASON}
                      </p>
                    )}
                  </div>
                )}
                {roundOpen ? (
                  <RateLive
                    questionnaire={live ? live.questionnaire : panelQuestionnaire}
                    onSave={saveRatings}
                    onLiveChange={onLiveChange}
                    onRoomEndedChange={setRoomEnded}
                    endRoomRef={endRoomRef}
                    blockedReason={!live && !panelQuestionnaire ? CHALLENGE_GONE : null}
                  />
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="min-touch-coarse gap-1"
                    data-rate-open=""
                    disabled={!canRate || !selected}
                    onClick={() => {
                      if (!selected || !challengeId) return;
                      setRateNote("");
                      setPanel({ gameId: selected.id, challengeId });
                      focus.current = "rate";
                    }}
                  >
                    <Radio className="h-4 w-4" aria-hidden="true" />
                    Rate on phones
                  </Button>
                )}
                <p role="status" className={cn("text-sm", rateNote ? "text-warning" : "sr-only")}>
                  {rateNote}
                </p>
              </div>
            </SectionCard>
          )}

          {selected && (
            <GameOutcome key={selected.id} handle={handleFor(selected)} roster={roster} />
          )}

          <p className="text-xs text-sub">
            {MEDDLERS_CREDIT.text.replace(/ management30\.com\.$/, "")}{" "}
            <a
              href={MEDDLERS_CREDIT.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              management30.com
            </a>
            . {GAME_INDEPENDENT}
          </p>
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <ExportButton
              filename={`team-structure-game-${slugOf(selected?.title ?? "")}`}
              markdown={markdown}
              clipboardText={markdown}
            />
          </div>
          <ConfirmDialog
            open={pending !== null}
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
            title={ask.title}
            description={ask.description}
            picture={live?.unsaved ? undefined : null}
            confirmLabel={ask.confirm}
            cancelLabel={ask.cancel}
            onConfirm={() => {
              const go = pending?.go;
              setPending(null);
              if (!go) return;
              const end = endRoomRef.current;
              const finish = () => {
                setLive(null);
                setPanel(null);
                go();
              };
              if (!end) {
                finish();
                return;
              }
              // End the room first, so every phone hears "The host ended the
              // room" now; then go on (after 3 s whatever happens).
              let done = false;
              const once = () => {
                if (done) return;
                done = true;
                finish();
              };
              void end().then(once, once);
              window.setTimeout(once, 3000);
            }}
          />
        </div>
      )}
    </ToolPageWrapper>
  );
}
