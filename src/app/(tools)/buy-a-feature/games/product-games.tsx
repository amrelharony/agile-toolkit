"use client";

/**
 * The product games beside Buy-a-Feature, under the page's Game switcher:
 * each game's list (newest first, Open and Delete), "New …", the example,
 * and the game open below it with Finish or Reopen, its export and its
 * own view (the feature tree, design the box or the future look-back,
 * each loaded when first shown).
 *
 * Games live in the workspace (`productGames`, read through
 * readProductGame), so Amr, the next steps and the deep links read the same
 * records. Example games carry example ids: Clear example removes them,
 * and they are never sent, counted or logged.
 *
 * One live room on the page at a time. The collect room of the game shown
 * reports its session to the page (`onRoomChange`), and anything the host
 * does that would take its game away (another game, New, Load or Clear
 * example, Delete, Finish) goes through the page's `ask`, which asks first,
 * ends the room for every phone, and lets go of the room's game. Until
 * then the room holds its game: it sits in its own slot above the game's
 * view, keyed by its game, so a sync or one of Amr's verbs that finishes
 * or deletes the game (or shows another) never unmounts it, and its Save
 * round says why it can't save. While Buy a feature's own vote room is
 * open, the collect room doesn't start.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  CheckCircle2,
  Package,
  Plus,
  RotateCcw,
  Telescope,
  Trash2,
  TreeDeciduous,
} from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { InkTick } from "@/components/ink/ink-tick";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { focusAfterClearingExample } from "@/components/tool-frame/after-clear-example";
import {
  useNextStepPreview,
  type NextStepPreviewProps,
} from "@/components/tool-frame/next-step-preview";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  PRODUCT_GAMES_CREDIT,
  PRODUCT_GAME_NAMES,
  PRODUCT_GAME_ONE,
  PRODUCT_GAME_TOO_BIG,
  gameSummary,
  gameTells,
  gameToMarkdown,
  itemCount,
  newProductGame,
  readProductGame,
  readProductGames,
  withStatus,
} from "@/lib/buy-a-feature/product-games";
import { cheer } from "@/lib/celebrate/cheer";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_CRYSTAL_BALL } from "@/lib/mascot/pictures/crystal-ball";
import { AMR_DRAWING_BOARD } from "@/lib/mascot/pictures/drawing-board";
import { AMR_SMALL_TREE } from "@/lib/mascot/pictures/small-tree";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  type ProductGame,
  type ProductGameKind,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { undoable } from "@/lib/utils/undoable";
import { CollectRoom, type ProductGameRoom } from "./collect-room";
import { buildProductGameExample, exampleGameId } from "./example";
import { short, undoToastId, type GameHandle } from "./handle";
import { NewGameForm, type NewGameValues } from "./new-game-form";

const loading = () => <p className="text-sm text-sub">Loading the game…</p>;
const FeatureTree = dynamic(
  part(() => import("./feature-tree").then((m) => m.FeatureTree)),
  { loading }
);
const DesignBox = dynamic(
  part(() => import("./design-box").then((m) => m.DesignBox)),
  { loading }
);
const LookBack = dynamic(
  part(() => import("./look-back").then((m) => m.LookBack)),
  { loading }
);

/** What would take the room's game away, as the page's question names it. */
export type RoomChange = "switch" | "new" | "delete" | "finish" | "example" | "clear";

/** The collect room open on a game, as the page holds it. */
export interface GamesRoom extends ProductGameRoom {
  gameId: string;
  title: string;
}

const LIST_TITLE: Readonly<Record<ProductGameKind, string>> = {
  tree: "Feature trees",
  box: "Box games",
  future: "Future look-backs",
};

const ICON = { tree: TreeDeciduous, box: Package, future: Telescope } as const;

const PICTURE = {
  tree: AMR_SMALL_TREE,
  box: AMR_DRAWING_BOARD,
  future: AMR_CRYSTAL_BALL,
} as const;

const EMPTY_TEXT: Readonly<Record<ProductGameKind, string>> = {
  tree: "No feature trees yet. Start one for your product, then place ideas on its rings from Roots to Someday, or load an example to see one grown.",
  box: "No box games yet. Start one, and each team designs the box their product would sell in, then pitches it.",
  future:
    "No look-backs yet. Start one, and people say what the product did for them, looking back from a day in the future.",
};

const NONE: readonly unknown[] = [];
const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();
const fresh = (id: string) => readProductGame((ws().productGames ?? []).find((g) => g.id === id));

export interface ProductGamesProps extends NextStepPreviewProps {
  kind: ProductGameKind;
  /** The game open on this kind's tab, or null. */
  shownId: string | null;
  onShow: (kind: ProductGameKind, id: string | null) => void;
  /** The collect room open on the page, or null. */
  room: GamesRoom | null;
  onRoomChange: (room: GamesRoom | null) => void;
  /** Ask before a change that would end the room, then end it and run `go`. */
  ask: (what: RoomChange, go: () => void) => void;
  /** Buy a feature's own vote room is open: the collect room waits. */
  voteLive: boolean;
  /** Tests inject a fake (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
}

export function ProductGames({
  kind,
  shownId,
  onShow,
  room,
  onRoomChange,
  ask,
  voteLive,
  crypto,
  onPreviewChange,
}: ProductGamesProps) {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.productGames) ?? NONE;
  const all = useMemo(() => readProductGames(stored), [stored]);
  const games = useMemo(() => all.filter((g) => g.kind === kind), [all, kind]);
  // Two games about the same product: what tells their rows' controls apart.
  const tells = useMemo(() => gameTells(games), [games]);
  const shown = games.find((g) => g.id === shownId) ?? null;
  const { log } = useHistoryLogger("buy-a-feature");
  const announce = useAnnounce();
  const [creating, setCreating] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const openButtons = useRef(new Map<string, HTMLButtonElement | null>());
  /** Focus a game's Open button, or New when there is none. */
  const focusList = (id: string | null) =>
    window.setTimeout(
      () => ((id ? openButtons.current.get(id) : null) ?? newRef.current)?.focus(),
      0
    );
  const focusShown = useRef(false);

  // With nothing open, the newest game of the kind shows.
  useEffect(() => {
    if (hydrated && !shown && games.length > 0) onShow(kind, games[0].id);
  }, [hydrated, shown, games, kind, onShow]);

  useEffect(() => {
    if (!focusShown.current || !shown) return;
    focusShown.current = false;
    headingRef.current?.focus();
  });

  const roomGame = room?.gameId ?? null;
  /** Show `id` (or nothing): asks first when that takes the room's game away. */
  const showing = useCallback(
    (id: string | null, what: RoomChange, go: () => void) => {
      if (roomGame && id !== roomGame) ask(what, go);
      else go();
    },
    [ask, roomGame]
  );
  /** A change to `id` itself (delete, finish): asks first when it is the room's game. */
  const touching = (id: string, what: RoomChange, go: () => void) => {
    if (roomGame === id) ask(what, go);
    else go();
  };

  const open = (id: string) => {
    focusShown.current = true;
    onShow(kind, id);
  };

  /* ── Writes ─────────────────────────────────────────────────────── */

  const logFor = useCallback(
    (id: string) => (action: string, payload?: Record<string, unknown>) => {
      if (!isExampleId(id)) log(action, payload);
    },
    [log]
  );

  const handleFor = useCallback(
    (g: ProductGame): GameHandle => ({
      game: g,
      example: isExampleId(g.id),
      readOnly: g.status === "finished",
      read: () => fresh(g.id),
      write: (change) => {
        const cur = fresh(g.id);
        if (!cur) return "This game isn't here any more.";
        const next = change(cur);
        if (typeof next === "string") return next;
        if (next === cur) return null;
        const stamped: ProductGame = { ...next, updatedAt: nowIso() };
        if (jsonBytes(stamped) > ENTITY_ROW_MAX_BYTES) return PRODUCT_GAME_TOO_BIG;
        ws().upsertProductGame(stamped);
        return null;
      },
      log: logFor(g.id),
    }),
    [logFor]
  );

  const start = (v: NewGameValues) => {
    const g = newProductGame(kind, { ...v, now: nowIso() });
    ws().upsertProductGame(g);
    log(BUY_FEATURE_ACTIONS.PRODUCT_GAME_STARTED, { kind });
    setCreating(false);
    announce(`Started the ${PRODUCT_GAME_ONE[kind]} for ${short(g.title)}.`);
    // With a live room on another game, the new one waits in the list until the host says.
    showing(g.id, "new", () => open(g.id));
  };

  const remove = (g: ProductGame) => {
    const at = games.findIndex((x) => x.id === g.id);
    const neighbour = games[at + 1] ?? games[at - 1] ?? null;
    const saved = (ws().productGames ?? []).find((x) => x.id === g.id) ?? g;
    undoable({
      label: `Deleted the ${PRODUCT_GAME_ONE[kind]} “${short(g.title)}”`,
      id: undoToastId("game-removed"),
      apply: () => {
        ws().removeProductGame(g.id);
        if (!isExampleId(g.id)) log(BUY_FEATURE_ACTIONS.PRODUCT_GAME_REMOVED, { kind });
      },
      revert: () => {
        if (!(ws().productGames ?? []).some((x) => x.id === g.id)) ws().upsertProductGame(saved);
      },
    });
    if (shownId === g.id) {
      if (neighbour) open(neighbour.id);
      else {
        onShow(kind, null);
        focusList(null);
      }
    } else {
      focusList(neighbour?.id ?? null);
    }
  };

  const finish = (g: ProductGame, done: boolean) => {
    const cur = fresh(g.id);
    if (!cur) return;
    const next = withStatus(cur, done, nowIso());
    ws().upsertProductGame({ ...next, updatedAt: nowIso() });
    if (done) {
      if (!isExampleId(g.id)) {
        log(BUY_FEATURE_ACTIONS.PRODUCT_GAME_FINISHED, { kind, items: itemCount(cur) });
        cheer("buy-a-feature", "done");
      }
      announce(`Finished the ${PRODUCT_GAME_ONE[kind]}. Reopen it to change it.`);
    } else {
      announce(`Reopened the ${PRODUCT_GAME_ONE[kind]}.`);
    }
  };

  const loadExample = () => {
    const id = exampleGameId(kind);
    if (!(ws().productGames ?? []).some((g) => g.id === id)) {
      ws().upsertProductGame(buildProductGameExample(kind, nowIso()));
    }
    showing(id, "example", () => open(id));
  };

  const clearExample = () => {
    let removed: ProductGame[] = [];
    undoable({
      label: "Cleared the example",
      id: undoToastId("example-cleared"),
      apply: () => {
        removed = (ws().productGames ?? []).filter(
          (g) => isExampleId(g.id) && readProductGame(g)?.kind === kind
        );
        for (const g of removed) ws().removeProductGame(g.id);
      },
      revert: () => {
        const kept = ws().productGames ?? [];
        for (const g of removed) if (!kept.some((x) => x.id === g.id)) ws().upsertProductGame(g);
      },
    });
    if (shownId && isExampleId(shownId)) onShow(kind, null);
    focusAfterClearingExample();
  };

  const example = games.some((g) => isExampleId(g.id));
  useNextStepPreview(example, onPreviewChange);
  const shownHandle = shown ? handleFor(shown) : null;
  const Icon = ICON[kind];

  /* ── The collect room ───────────────────────────────────────────── */

  // The room's game as last seen, so the room stays up after a sync or Amr deletes it.
  const roomRow = roomGame ? (all.find((g) => g.id === roomGame) ?? null) : null;
  const lastRoomGame = useRef<ProductGame | null>(null);
  if (roomRow) lastRoomGame.current = roomRow;
  const roomSubject =
    roomRow ?? (lastRoomGame.current?.id === roomGame ? lastRoomGame.current : null);

  const collectFor = (g: ProductGame) => (
    <CollectRoom
      key={g.id}
      handle={handleFor(g)}
      crypto={crypto}
      onSessionChange={(s) => onRoomChange(s ? { ...s, gameId: g.id, title: g.title } : null)}
    />
  );

  /**
   * The collect room: while one is open, on its own game whatever shows or
   * whatever became of the game; else for the tree or look-back shown, or
   * why it isn't offered.
   */
  const roomSlot = (() => {
    if (roomGame) return roomSubject ? collectFor(roomSubject) : null;
    if (!shown || kind === "box" || shown.status === "finished") return null;
    if (isExampleId(shown.id)) {
      return <p className="text-sm text-sub">Clear the example to collect from your own room.</p>;
    }
    if (voteLive) {
      return (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-sub">
          One live room at a time: close the live round under Buy a feature&apos;s Play a round
          first.
        </p>
      );
    }
    return collectFor(shown);
  })();

  /** Said above a room whose game isn't the one shown (Amr or a sync deleted it, or showed another). */
  const roomNote =
    roomGame && roomSubject && roomGame !== shown?.id ? (
      <p role="status" className="text-sm text-sub">
        {roomRow
          ? `This room collects for “${roomSubject.title}”.`
          : `“${roomSubject.title}” was deleted while this room was open, so its round can't be saved. End the room when you're done.`}
      </p>
    ) : null;

  if (!hydrated) {
    return <p className="text-sm text-sub">Loading the games…</p>;
  }

  return (
    <div className="space-y-4">
      {example && (
        // A room never runs on an example game, so clearing one never ends a room.
        <ExampleNotice onClear={clearExample} />
      )}

      <SectionCard
        title={LIST_TITLE[kind]}
        icon={Icon}
        actions={
          !creating && (
            <Button
              ref={newRef}
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setCreating(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New {PRODUCT_GAME_ONE[kind]}
            </Button>
          )
        }
        contentClassName="space-y-3"
      >
        {creating && (
          <NewGameForm kind={kind} onStart={start} onCancel={() => setCreating(false)} />
        )}
        {games.length === 0 ? (
          !creating && (
            <EmptyState
              picture={PICTURE[kind]}
              icon={Icon}
              action={<LoadExampleButton onLoad={loadExample} />}
            >
              {EMPTY_TEXT[kind]}
            </EmptyState>
          )
        ) : (
          <ul className="space-y-1.5">
            {games.map((g) => {
              const current = shown?.id === g.id;
              const tell = tells.get(g.id) ?? "";
              return (
                <li key={g.id} className="flex min-w-0 items-stretch gap-1">
                  <button
                    ref={(el) => {
                      openButtons.current.set(g.id, el);
                    }}
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => showing(g.id, "switch", () => open(g.id))}
                    className={cn(
                      "flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      current
                        ? "border-2 border-accent bg-accent/10"
                        : "border-border bg-card hover:border-accent/40"
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-medium text-text">
                        {current && <span className="sr-only">Open: </span>}
                        {g.title}
                      </span>
                      <span className="block text-xs text-sub">
                        {g.status === "finished" ? "Finished" : "Open"} · {gameSummary(g)}
                        {isExampleId(g.id) ? " · Example" : ""}
                        {/* The example says so already; another game about the same product names its day. */}
                        {tell && tell !== "example"
                          ? ` · ${tell[0].toUpperCase()}${tell.slice(1)}`
                          : ""}
                      </span>
                    </span>
                    {g.status === "finished" && <InkTick still className="mt-0.5" />}
                  </button>
                  <IconButton
                    label={`Delete the ${PRODUCT_GAME_ONE[kind]} ${g.title}${tell ? `, ${tell}` : ""}`}
                    icon={<Trash2 aria-hidden="true" />}
                    className="self-center"
                    onClick={() => touching(g.id, "delete", () => remove(g))}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {/* The room keeps its place here while a game shows or not, so it never remounts. */}
      {(shown || roomSlot) && (
        <section
          aria-labelledby={shown ? `${shown.id}-heading` : undefined}
          aria-label={shown ? undefined : `The room for “${roomSubject?.title ?? ""}”`}
          className="min-w-0 space-y-3"
        >
          {shown && (
            <div className="flex min-w-0 flex-wrap items-start gap-2">
              <h2
                id={`${shown.id}-heading`}
                ref={headingRef}
                tabIndex={-1}
                className="min-w-0 flex-1 basis-56 break-words text-lg font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {PRODUCT_GAME_NAMES[kind]}: {shown.title}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {shown.status === "open" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="toolkit"
                    className="gap-1.5"
                    onClick={() => touching(shown.id, "finish", () => finish(shown, true))}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Finish
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => finish(shown, false)}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reopen
                  </Button>
                )}
                <ExportButton
                  filename={`${kind === "tree" ? "feature-tree" : kind === "box" ? "design-the-box" : "future-look-back"}`}
                  markdown={gameToMarkdown(shown)}
                  clipboardText={gameToMarkdown(shown)}
                />
              </div>
            </div>
          )}
          {shown?.status === "finished" && (
            <p className="text-sm text-sub">
              Finished. Reopen it to change it; you can still send it on and export it.
            </p>
          )}
          {roomNote}
          {roomSlot}
          {shown && <GameView kind={kind} handle={shownHandle as GameHandle} />}
          {shown && <p className="text-xs text-sub">{PRODUCT_GAMES_CREDIT}</p>}
        </section>
      )}
    </div>
  );
}

function GameView({ kind, handle }: { kind: ProductGameKind; handle: GameHandle }) {
  if (kind === "tree") return <FeatureTree key={handle.game.id} handle={handle} />;
  if (kind === "box") return <DesignBox key={handle.game.id} handle={handle} />;
  return <LookBack key={handle.game.id} handle={handle} />;
}
