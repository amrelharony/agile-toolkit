"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { nanoid } from "nanoid";
import { useShallow } from "zustand/react/shallow";
import { BarChart3, CircleDollarSign, PackageCheck, Plus, Radio, Settings2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { InkTick } from "@/components/ink/ink-tick";
import { notePaper } from "@/components/boards/board-art";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ResortChip } from "@/components/shared/resort-chip";
import { OnSearchParams, dropSearchParams } from "@/components/shared/on-search-params";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { VoteRoundPanel } from "@/components/collab/vote-room";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { useMounted } from "@/hooks/use-mounted";
import { useStableOrder } from "@/hooks/use-stable-order";
import { useDayPick } from "@/hooks/use-today";
import { useClientToday } from "@/hooks/use-client-today";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BUY_A_FEATURE_ID,
  PRODUCT_GAME_KINDS,
  type BuyAFeatureGame,
  type PrioritizationItem,
  type ProductGameKind,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { onProductGameStarted } from "@/lib/buy-a-feature/live";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import type { VoteCrypto } from "@/lib/realtime/vote-room/crypto";
import { allocationAmount, type AllocationRoundResult } from "@/lib/realtime/vote-room/allocation";
import { generateBuyAFeaturePrompts } from "@/lib/ai-prompts/buy-a-feature";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { dockOwnedBy, useDockTimer } from "@/lib/timer/dock-timer";
import { BUY_FEATURE_ACTIONS } from "@/lib/history/event-actions";
import { sendHandoffBatch } from "@/lib/handoffs/send";
import { liveLink } from "@/lib/handoffs/registry";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { todayIso } from "@/lib/sprints/series";
import { undoable } from "@/lib/utils/undoable";
import { toast } from "@/lib/utils/toast";
import { keptNote, undoNote } from "@/lib/utils/undo-note";
import { sameStored } from "@/lib/utils/put-back";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { allocationRoundFrom, roundDayProblem } from "@/lib/hundred-dollar/allocation";
import {
  applyAllocationRound,
  budgetCheck,
  buyAFeatureVerdict,
  featureLedger,
  featureRows,
  gameCheck,
  gameRounds,
  isFunded,
  isPlayers,
  newFeatureRow,
  nextRound,
  pool as poolOf,
  pricesOf,
  purchaseProblem,
  recordPurchase,
  refundUnfunded,
  remaining,
  roundNumberOf,
  roundOutcomeText,
  roundSaveProblem,
  unitOf,
  withPrice,
  withPriceBack,
  withRaised,
  type FeatureLedger,
} from "@/lib/buy-a-feature/game";
import {
  FUNDED_TICKET,
  GAME_ART,
  LEFT_JAR,
  POOL_PURSE,
  SPENT_RECEIPT,
} from "@/lib/ink/drawings/options/buy-a-feature";
import { AMR_PLAY_MONEY } from "@/lib/mascot/pictures/play-money";
import { DayField } from "../health-check/day-field";
import { buildExample, type BuyAFeatureExample } from "./example";
import { AddFeatureForm, type FeatureValues } from "./feature-form";
import { FeatureRow } from "./feature-row";
import { FundingChart, GameRounds } from "./funding";
import { GameSettings } from "./game-settings";
import { SavedRoundNote, sheetKeyOf, useHeldSheet } from "./held-sheet";
import { Till } from "./market-art";
import { toMarkdown } from "./markdown";
import { UndoableReset } from "./undoable-reset";
import type { GamesRoom, RoomChange } from "./games/product-games";

/**
 * The product games (feature tree, design the box, future look-back) load
 * the first time one of their tabs opens: Buy a feature, the default,
 * never downloads them.
 */
const ProductGames = dynamic(
  part(() => import("./games/product-games").then((m) => m.ProductGames)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Loading the games…</p>,
  }
);

/**
 * The box games' pitch timebox, beside the Game switcher while it runs
 * (whichever game is on screen); its module loads only then.
 */
const PitchClock = dynamic(
  part(() => import("./games/pitch-clock").then((m) => m.PitchClock)),
  {
    ssr: false,
    loading: () => null,
  }
);

const TICKET_PAPER = notePaper("warning");

/** The page that owns the pitch timer (games/pitch-clock's PITCH_HREF, pinned equal by a test). */
export const PITCH_DOCK_HREF = "/buy-a-feature";

/** The page's games: Buy a feature, then the three product games beside it. */
type GameTab = "buy" | ProductGameKind;

/** The switcher's names (lib/buy-a-feature/product-games has the same, pinned by a test). */
export const GAME_TABS: readonly { value: GameTab; label: string }[] = [
  { value: "buy", label: "Buy a feature" },
  { value: "tree", label: "Feature tree" },
  { value: "box", label: "Design the box" },
  { value: "future", label: "Future look-back" },
];

const isGameKind = (v: unknown): v is ProductGameKind =>
  typeof v === "string" && (PRODUCT_GAME_KINDS as readonly string[]).includes(v);

/** A stored game's kind, without loading the games' model. */
function storedKind(id: string): ProductGameKind | null {
  const raw = (useWorkspaceStore.getState().productGames ?? []).find((g) => g.id === id);
  return raw && isGameKind(raw.kind) ? raw.kind : null;
}

/** What each change that would end the collect room is, in the page's question. */
const CHANGE_TEXT: Readonly<Record<RoomChange, { doing: string; confirm: string }>> = {
  switch: { doing: "Showing another game", confirm: "End it and switch" },
  new: { doing: "Showing the new game", confirm: "End it and show the new game" },
  delete: { doing: "Deleting the game", confirm: "End it and delete" },
  finish: { doing: "Finishing the game", confirm: "End it and finish" },
  example: { doing: "Showing the example", confirm: "End it and show the example" },
  clear: { doing: "Clearing the example", confirm: "End it and clear" },
};

const keyOf = (x: FeatureLedger) => x.id;
/** Most raised first, as the market always sorted. */
const byRaised = (a: FeatureLedger, b: FeatureLedger) => b.raised - a.raised;

const ws = () => useWorkspaceStore.getState();
const freshRows = () => featureRows(ws().prioritizations);
const freshRow = (id: string) => freshRows().find((x) => x.id === id);
const freshGame = () =>
  (ws().buyAFeatureGames ?? []).find((g) => g.id === BUY_A_FEATURE_ID) ?? null;
const nowIso = () => new Date().toISOString();

/** Whether a funded feature's backlog story still exists. */
const inBacklog = (row: PrioritizationItem | undefined) =>
  Boolean(liveLink(row?.sentTo, "backlog-story"));

/**
 * Buy-a-Feature: players get a budget of play money for priced features,
 * and the pool (budget × players) can't buy everything, so they have to
 * choose. Purchases happen at the table (capped at what a feature still
 * needs, refused above what's left in the pool) or in anonymous rounds
 * through the vote room, where each player splits their share of what's
 * left and only the totals are kept. Short features keep their pledges
 * until "Refund unfunded features"; funded ones go to the backlog as
 * stories. The example is a read-only preview that never reaches the
 * workspace.
 */
export function BuyAFeatureClient({
  crypto: roomCrypto,
}: {
  /** Tests inject a fake for the games' collect room (undefined: WebCrypto). */
  crypto?: VoteCrypto | null;
} = {}) {
  const all = useWorkspaceStore((s) => s.prioritizations ?? []);
  const storedGame = useWorkspaceStore(
    useShallow((s) => (s.buyAFeatureGames ?? []).find((g) => g.id === BUY_A_FEATURE_ID) ?? null)
  );
  const storedRounds = useWorkspaceStore((s) => s.allocationRounds);
  // Re-render when a story comes or goes, so "In the backlog" stays true.
  useWorkspaceStore((s) => s.stories);
  const roster = useTeamRoster();
  const [example, setExample] = useState<BuyAFeatureExample | null>(null);
  const preview = example !== null;
  const liveRows = useMemo(() => featureRows(all), [all]);
  const rows = example?.rows ?? liveRows;
  const game = example?.game ?? storedGame;
  const rounds = useMemo(
    () => gameRounds(example?.rounds ?? storedRounds),
    [example, storedRounds]
  );
  const { log } = useHistoryLogger("buy-a-feature");
  const announce = useAnnounce();
  const exportRef = useRef<HTMLDivElement>(null);
  const [lastRound, setLastRound] = useState<string | null>(null);
  // What each saved round did, worked out when it was saved: the rows it
  // changed would make a fresh preview count its totals twice.
  const [savedOutcomes, setSavedOutcomes] = useState<Record<string, string>>({});
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const today = useClientToday();
  // The day a round is saved under: today unless picked (a paper round held earlier).
  const [roundDay, setRoundDay] = useDayPick(today);

  /* ── The game switcher and the one live room ────────────────────── */

  const hydrated = useWorkspaceHydrated();
  const [tab, setTab] = useState<GameTab>("buy");
  // The product games' panel stays mounted (hidden) once opened, on the last game tab shown.
  const [gamesKind, setGamesKind] = useState<ProductGameKind | null>(null);
  const [shownGames, setShownGames] = useState<Partial<Record<ProductGameKind, string | null>>>({});
  // Whether the open game tab shows its saved example, for the next-step card.
  const [gamesExample, setGamesExample] = useState(false);
  const shownRef = useRef(shownGames);
  shownRef.current = shownGames;
  // Buy a feature's own vote room, and the games' collect room: one at a time.
  const [voteLive, setVoteLive] = useState(false);
  const [room, setRoom] = useState<GamesRoom | null>(null);
  const roomRef = useRef(room);
  roomRef.current = room;
  /** A change that would end the collect room, waiting on the host's answer. */
  const [pending, setPending] = useState<{ what: RoomChange; go: () => void } | null>(null);
  const [gameNote, setGameNote] = useState<string | null>(null);
  /** A game a link (?game=) asks for, opened once the workspace has loaded. */
  const [wanted, setWanted] = useState<string | null>(null);

  // The pitch timebox, from the dock (kept per tab): read once mounted, so hydration matches.
  const mounted = useMounted();
  const dock = useDockTimer((s) => s.timer);
  const pitch = mounted ? dockOwnedBy(PITCH_DOCK_HREF, dock) : null;
  const switcherRef = useRef<HTMLDivElement>(null);
  /** The clock went (its own Stop) with focus in it: focus lands on the chosen game. */
  const afterClock = useCallback(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    switcherRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, []);

  /**
   * Run `go`, or, while the collect room is open with a live room or posts
   * not saved, ask first. Either way it is the host's own change, so the
   * room lets go of its game (ended first, when it was live): the games
   * panel holds a room on its game through anything else (a sync, or Amr
   * finishing or deleting the game), until the host closes it.
   */
  const ask = useCallback((what: RoomChange, go: () => void) => {
    const r = roomRef.current;
    const release = () => {
      roomRef.current = null;
      setRoom(null);
      go();
    };
    if (!r || (!r.live && !r.unsaved)) release();
    else setPending({ what, go: release });
  }, []);

  const onShow = useCallback((kind: ProductGameKind, id: string | null) => {
    setShownGames((s) => (s[kind] === id ? s : { ...s, [kind]: id }));
  }, []);

  /** Show a tab (and a game on it): asks first when that takes the room's game away. */
  const goTo = useCallback(
    (next: GameTab, gameId: string | null = null) => {
      const r = roomRef.current;
      const showsId = next === "buy" ? null : (gameId ?? shownRef.current[next] ?? null);
      const go = () => {
        setTab(next);
        setGameNote(null);
        if (next !== "buy") {
          setGamesKind(next);
          if (gameId) onShow(next, gameId);
        }
      };
      if (r && showsId !== r.gameId) ask("switch", go);
      else go();
    },
    [ask, onShow]
  );

  const openFromUrl = useCallback((params: URLSearchParams) => {
    const play = params.get("play");
    const game = params.get("game");
    if (!play && !game) return;
    dropSearchParams(["play", "game"]);
    if (game) setWanted(game);
    else if (isGameKind(play)) setWanted(`play:${play}`);
  }, []);

  useEffect(() => {
    if (!hydrated || !wanted) return;
    setWanted(null);
    if (wanted.startsWith("play:")) {
      const kind = wanted.slice(5);
      if (isGameKind(kind)) goTo(kind);
      return;
    }
    const kind = storedKind(wanted);
    if (kind) goTo(kind, wanted);
    else setGameNote("That game isn't here any more.");
  }, [hydrated, wanted, goTo]);

  // Amr started a game in this tab: open it, unless a live room would end.
  useEffect(
    () =>
      onProductGameStarted((id) => {
        const kind = storedKind(id);
        if (!kind) return;
        const r = roomRef.current;
        if (r && (r.live || r.unsaved))
          setGameNote("Amr started a game. Open it when the room is closed.");
        else goTo(kind, id);
      }),
    [goTo]
  );

  const confirmPending = () => {
    const go = pending?.go;
    if (!go) return;
    const r = roomRef.current;
    if (!r?.live) {
      go();
      return;
    }
    // End the room first, so every phone hears "The host ended the room";
    // then switch (after 3 s whatever happens).
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      go();
    };
    void r.end().then(once, once);
    window.setTimeout(once, 3000);
  };

  const features = useMemo(() => rows.map(featureLedger), [rows]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const unit = unitOf(game);
  const money = (n: number) => allocationAmount(n, unit);
  const pool = poolOf(game, features);
  const check = gameCheck(game, features);
  // Offered once the players are known, before any budget is.
  const suggestedBudget = isPlayers(game?.players)
    ? budgetCheck(pricesOf(features), game.players, game.budgetPerPlayer ?? 0).suggestedBudget
    : null;
  const verdict = buyAFeatureVerdict(features, game);
  const funded = features.filter(isFunded);
  const toSend = funded.filter((f) => !inBacklog(rowById.get(f.id)));
  const short = features.filter((f) => f.raised > 0 && !isFunded(f));
  const priced = features.filter((f) => f.price !== null);
  // What the features hold, capped at each price; "—" until there's a pool or money.
  const spent = features.reduce((s, f) => s + f.raised, 0);
  const { ordered, isStale, resort } = useStableOrder(features, keyOf, byRaised);
  const buyOff = pool
    ? null
    : "Set the players and each one's budget first: purchases come out of the pool.";

  /* ── Writes (never in the preview) ──────────────────────────────────── */

  const upsert = (row: PrioritizationItem) => ws().upsertPrioritization(row);

  /**
   * The Undo of a refund; call it right after `rows`' money went back to the
   * pool. Each feature gets its money again, over what was changed on it
   * since (its title, its price). One that raised money since keeps that, and
   * one deleted since stays deleted.
   */
  const undoOfRefund = (rows: readonly PrioritizationItem[]) => {
    const saved = new Map(freshRows().map((r) => [r.id, r]));
    return () => {
      const live = new Map(freshRows().map((r) => [r.id, r]));
      let kept = 0;
      for (const was of rows) {
        const row = live.get(was.id);
        if (!row) continue;
        if (sameStored(row, saved.get(was.id))) upsert(was);
        else if (featureLedger(row).raised > 0) kept++;
        else upsert(withRaised(row, featureLedger(was).raised, nowIso()));
      }
      if (kept > 0) {
        undoNote(
          `Not undone for ${kept} ${kept === 1 ? "feature" : "features"}: raised money again since.`
        );
      }
    };
  };

  const writeGame = (
    patch: Partial<Pick<BuyAFeatureGame, "players" | "budgetPerPlayer" | "unit">>
  ) => {
    if (preview) return;
    const next: BuyAFeatureGame = {
      ...(freshGame() ?? { id: BUY_A_FEATURE_ID }),
      ...patch,
      id: BUY_A_FEATURE_ID,
      updatedAt: nowIso(),
    };
    for (const key of ["players", "budgetPerPlayer", "unit"] as const) {
      if (next[key] === undefined) delete next[key];
    }
    ws().upsertBuyAFeatureGame(next);
  };

  const add = (v: FeatureValues) => {
    if (preview) return;
    const row = newFeatureRow(crypto.randomUUID(), v.title, v.price, nowIso());
    upsert(row);
    log(BUY_FEATURE_ACTIONS.FEATURE_ADDED, { title: row.title, price: v.price });
    announce(`Added ${row.title}, priced ${money(v.price)}`);
  };

  const edit = (f: FeatureLedger, v: FeatureValues) => {
    if (preview) return;
    const prev = freshRow(f.id);
    if (!prev) return;
    const repriced = withPrice({ ...prev, title: v.title }, v.price, nowIso());
    if (repriced.refunded === 0) {
      upsert(repriced.row);
      return;
    }
    // A lower price than it raised: say where the rest went, and offer it back.
    undoable({
      label: `Repriced “${v.title}”`,
      description: `${money(repriced.refunded)} went back to the pool: it had raised more than the new price.`,
      apply: () => upsert(repriced.row),
      revert: () => {
        const cur = freshRow(f.id);
        if (!cur) return;
        const back = withPriceBack(cur, prev, repriced.row, nowIso());
        upsert(back);
        if (featureLedger(back).price !== featureLedger(prev).price) {
          undoNote(`Not undone: “${cur.title}” was priced again since.`);
        }
      },
    });
  };

  /** Buy at the table; returns why it couldn't, or null once it bought. */
  const buy = (f: FeatureLedger, amount: number | undefined): string | null => {
    if (preview) return null;
    const row = freshRow(f.id);
    if (!row) return "This feature is no longer in the game.";
    const now = featureLedger(row);
    const problem = purchaseProblem(
      now,
      amount,
      poolOf(freshGame(), freshRows().map(featureLedger)),
      unit
    );
    if (problem || amount === undefined) return problem;
    const { raised, applied, refunded } = recordPurchase(now, amount);
    undoable({
      label: `Bought ${money(applied)} of ${row.title}`,
      description:
        refunded > 0
          ? `${money(refunded)} went back: it only needed ${money(applied)}.`
          : undefined,
      apply: () => upsert(withRaised(row, raised, nowIso())),
      // Take back only this purchase, so a later one survives.
      revert: () => {
        const cur = freshRow(f.id);
        if (cur)
          upsert(withRaised(cur, Math.max(0, featureLedger(cur).raised - applied), nowIso()));
      },
    });
    log(BUY_FEATURE_ACTIONS.PURCHASE_RECORDED, { id: row.id, amount, applied, refunded });
    const left = remaining({ ...now, raised });
    announce(
      left === 0
        ? `Bought ${money(applied)} of ${row.title}: it's funded.`
        : `Bought ${money(applied)} of ${row.title}: ${money(left)} to go.`
    );
    return null;
  };

  const refund = (f: FeatureLedger) => {
    if (preview) return;
    const row = freshRow(f.id);
    if (!row) return;
    const amount = featureLedger(row).raised;
    undoable({
      label: `Refunded ${money(amount)} from ${row.title}`,
      apply: () => upsert(withRaised(row, 0, nowIso())),
      revert: () => {
        const cur = freshRow(f.id);
        if (cur) upsert(withRaised(cur, featureLedger(cur).raised + amount, nowIso()));
      },
    });
    announce(`Refunded ${money(amount)} from ${row.title}`);
  };

  const remove = (f: FeatureLedger) => {
    if (preview) return;
    const row = freshRow(f.id);
    if (!row) return;
    undoable({
      label: `Deleted “${row.title}”`,
      description: row.fields?.raised ? "What it raised went back to the pool." : undefined,
      apply: () => {
        ws().removePrioritization(row.id);
        log(BUY_FEATURE_ACTIONS.FEATURE_REMOVED, { id: row.id });
      },
      revert: () => upsert(row),
    });
    announce(`Deleted ${row.title}`);
  };

  const pushFunded = () => {
    if (preview) return;
    const sendable = freshRows().filter((r) => isFunded(featureLedger(r)) && !inBacklog(r));
    if (sendable.length === 0) return;
    const n = sendable.length;
    const sent = sendHandoffBatch(
      "backlog-story",
      sendable.map((r) => ({
        src: { title: r.title, sourceRef: { tool: "buy-a-feature", id: r.id } },
        links: {
          getLinks: () => freshRow(r.id)?.sentTo,
          setLinks: (update) => {
            const cur = freshRow(r.id);
            if (cur) upsert({ ...cur, sentTo: update(cur.sentTo), updatedAt: nowIso() });
          },
        },
      })),
      `Added ${n} funded ${n === 1 ? "feature" : "features"} to the backlog`
    );
    if (sent.length > 0) {
      announce(
        `Added ${sent.length} funded ${sent.length === 1 ? "feature" : "features"} to the backlog as stories`
      );
    }
  };

  /* ── The round ──────────────────────────────────────────────────────── */

  // One rule for the page and the agent: the round's number, budget and sheet, or why not.
  const next = nextRound(features, game, rounds);
  const sheetKey = sheetKeyOf(next.sheet);
  const sheet = useMemo(
    () => next.sheet,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by what the sheet shows only
    [sheetKey]
  );
  // The count entry's sheet stays put while splits are typed or a saved round shows.
  const held = useHeldSheet(preview ? null : sheet);
  const roundSheet = preview ? sheet : held.sheet;
  const roundNo = roundSheet ? roundNumberOf(roundSheet.id) : null;
  const blockedReason = preview
    ? "Clear the example to run a round with your team."
    : room?.live
      ? `One live room at a time: end the room on “${room.title}” first.`
      : held.isHeld
        ? null
        : next.blocked;
  // Rounds follow each other, so none is dated before the last one.
  const lastRoundDay = rounds[0]?.date ?? null;

  /** Under a round's results: what it did once saved, or what saving it would do, or why it can't. */
  const renderResults = (r: AllocationRoundResult) => {
    const done = savedOutcomes[r.roundId];
    if (done !== undefined) {
      return (
        <SavedRoundNote
          roundId={r.roundId}
          text={done}
          onShown={held.noteShown}
          onGone={held.noteGone}
        />
      );
    }
    const now = freshRows().map(featureLedger);
    const problem = roundSaveProblem(now, freshGame(), gameRounds(ws().allocationRounds), r);
    if (problem) {
      return <p className="text-sm text-warning">This round can&apos;t be saved: {problem}</p>;
    }
    return (
      <p className="text-sm text-text">
        Saving it: {roundOutcomeText(applyAllocationRound(now, r), now, unit)}
      </p>
    );
  };

  const saveRound = (result: AllocationRoundResult) => {
    if (preview) return false;
    const rowsNow = freshRows();
    const ledgers = rowsNow.map(featureLedger);
    const roundsNow = gameRounds(ws().allocationRounds);
    // The preview's rule, checked again on the store as it is now. Refused,
    // the kit keeps Save round available.
    const problem =
      roundSaveProblem(ledgers, freshGame(), roundsNow, result) ??
      roundDayProblem(roundDay, todayIso(), roundsNow[0]?.date ?? null);
    if (problem) {
      toast.error(`${problem} Nothing was saved.`);
      return false;
    }
    const applied = applyAllocationRound(ledgers, result);
    const added = new Map<string, number>();
    const now = nowIso();
    for (const [id, raised] of Array.from(applied.next)) {
      const row = rowsNow.find((x) => x.id === id);
      if (!row) continue;
      added.set(id, raised - featureLedger(row).raised);
      upsert(withRaised(row, raised, now));
    }
    const saved = allocationRoundFrom(result, {
      id: `allocationRound_${nanoid(8)}`,
      date: roundDay,
    });
    ws().upsertAllocationRound(saved);
    // Counts only: a round never says who gave what.
    log(BUY_FEATURE_ACTIONS.ROUND_SAVED, {
      ballots: result.ballots,
      spent: applied.spends,
      refunded: applied.refunded,
      funded: applied.funded.length,
    });
    const text = roundOutcomeText(applied, ledgers, unit);
    setLastRound(text);
    setSavedOutcomes((o) => ({ ...o, [result.roundId]: text }));
    // A round typed in by hand keeps its sheet while it shows; a live room
    // keeps its own, and its New round needs the current one.
    if (result.source === "facilitator") held.keepSaved(result.roundId);
    else held.release();
    announce(text);
    return () => {
      for (const [id, amount] of Array.from(added)) {
        const cur = freshRow(id);
        if (cur) upsert(withRaised(cur, Math.max(0, featureLedger(cur).raised - amount), nowIso()));
      }
      ws().removeAllocationRound(saved.id);
      setLastRound(null);
      setSavedOutcomes((o) => {
        const rest = { ...o };
        delete rest[result.roundId];
        return rest;
      });
      held.unsave(result.roundId);
    };
  };

  /* ── Exports and prompts ────────────────────────────────────────────── */

  const markdown = useMemo(
    () => toMarkdown(rows, game, rounds, { inBacklog: (id) => inBacklog(rowById.get(id)) }),
    [rows, game, rounds, rowById]
  );

  const csvData = useMemo(
    () => ({
      headers: ["Feature", "Price", "Raised", "To go", "% funded"],
      rows: features.map((f) => [
        f.title,
        f.price ?? "",
        f.raised,
        f.price === null ? "" : remaining(f),
        f.price === null ? "—" : `${Math.round(Math.min(1, f.raised / f.price) * 100)}%`,
      ]),
    }),
    [features]
  );

  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
        prioritizations: s.prioritizations,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "Buy-a-Feature",
      // The prompt reads the rows through the game's ledger, as the page
      // does: raised capped at the price, "Not priced", the game's unit.
      prompts: generateBuyAFeaturePrompts({ items: rows, game }, workspace),
    }),
    [rows, game, workspace]
  );

  return (
    <ToolPageWrapper
      toolId="buy-a-feature"
      title="Buy-a-Feature Game"
      description="Players spend a limited budget of play money on priced features. The pool can't buy everything, so the trade-offs show what they value."
      nextStep={{ preview: tab === "buy" ? preview : gamesExample }}
    >
      <OnSearchParams onChange={openFromUrl} />
      <div ref={switcherRef} className="mb-4 space-y-2">
        {/* The group's own name says it to screen readers. */}
        <p aria-hidden="true" className="text-sm font-medium text-text">
          Game
        </p>
        <div className="@container">
          <ToggleGroup
            label="Game"
            value={tab}
            onValueChange={(v) => {
              if (v !== tab) goTo(v);
            }}
            options={GAME_TABS.map((t) => ({
              value: t.value,
              label: t.label,
              art: GAME_ART[t.value],
            }))}
            className="grid grid-cols-2 @[31rem]:inline-flex"
          />
        </div>
        {gameNote && (
          <p role="status" className="text-sm text-sub">
            {gameNote}
          </p>
        )}
        {pitch && <PitchClock timer={pitch} onGoneWithFocus={afterClock} />}
      </div>

      {gamesKind && (
        <div hidden={tab === "buy"}>
          <ProductGames
            kind={gamesKind}
            shownId={shownGames[gamesKind] ?? null}
            onShow={onShow}
            room={room}
            onRoomChange={setRoom}
            ask={ask}
            voteLive={voteLive}
            crypto={roomCrypto}
            onPreviewChange={setGamesExample}
          />
        </div>
      )}

      {/* Buy a feature stays mounted under the other games, so its live round goes on. */}
      <div hidden={tab !== "buy"}>
        {preview && (
          <div>
            <ExampleNotice onClear={() => setExample(null)} readOnly />
            <p className="-mt-2 mb-4 text-xs text-sub">
              Example: five customer advisers, $100 each, after one anonymous round. It&apos;s a
              read-only preview: nothing is saved or sent.
            </p>
          </div>
        )}

        <ActionRow>
          <AiPromptGenerator config={promptConfig} />
          <ExportButton
            filename="buy-a-feature"
            csvData={csvData}
            jsonData={{ features: rows, game, rounds }}
            markdown={markdown}
            targetRef={exportRef}
          />
        </ActionRow>

        <p className="mb-4 text-sm font-medium text-text" data-testid="buy-a-feature-verdict">
          {verdict}
        </p>

        <div ref={exportRef} className="space-y-4">
          <div className="@container">
            <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
              <StatCard
                variant="compact"
                label="Pool"
                art={POOL_PURSE}
                value={pool ? money(pool.pool) : "Not set"}
              />
              <StatCard
                variant="compact"
                label="Spent"
                art={SPENT_RECEIPT}
                value={spent > 0 || pool ? money(spent) : "—"}
              />
              <StatCard
                variant="compact"
                label="Left"
                art={LEFT_JAR}
                value={pool ? money(pool.left) : "—"}
              />
              <StatCard
                variant="compact"
                label="Funded"
                art={FUNDED_TICKET}
                value={priced.length === 0 ? "—" : `${funded.length} of ${priced.length}`}
              />
            </div>
          </div>

          <SectionCard title="The game" icon={Settings2}>
            <GameSettings
              game={game}
              unit={unit}
              pool={pool}
              check={check}
              suggestedBudget={suggestedBudget}
              rosterSize={preview ? 0 : roster.length}
              readOnly={preview}
              onChange={writeGame}
            />
          </SectionCard>

          <SectionCard title="Add feature" icon={Plus}>
            <AddFeatureForm disabled={preview} onAdd={add} />
          </SectionCard>

          {features.length === 0 ? (
            <EmptyState
              picture={AMR_PLAY_MONEY}
              icon={CircleDollarSign}
              action={<LoadExampleButton onLoad={() => setExample(buildExample())} />}
            >
              No features yet. Add each one with a price, set the players and their budget, then buy
              at the table or run a round. Or load an example to see a game under way.
            </EmptyState>
          ) : (
            <SectionCard
              title="Marketplace"
              icon={CircleDollarSign}
              actions={
                <>
                  {/* Each confirm keeps its own snapshot, so two open Undo toasts never mix. */}
                  <UndoableReset
                    label="Refund unfunded features"
                    title="Refund the features that fell short?"
                    description={`${short.length} ${short.length === 1 ? "feature gives" : "features give"} back ${money(short.reduce((s, f) => s + f.raised, 0))} to the pool. Funded features keep their money.`}
                    confirmLabel="Refund them"
                    doneLabel={`Refunded ${short.length} unfunded ${short.length === 1 ? "feature" : "features"}`}
                    disabled={preview || short.length === 0}
                    run={() => {
                      const rowsNow = freshRows();
                      const refunds = refundUnfunded(rowsNow.map(featureLedger));
                      const before = rowsNow.filter((r) => refunds.has(r.id));
                      const now = nowIso();
                      for (const r of before) upsert(withRaised(r, 0, now));
                      return undoOfRefund(before);
                    }}
                  />
                  <UndoableReset
                    label="Reset game"
                    title="Reset the game?"
                    description={`Every feature's money goes back to the pool, the budget per player is cleared${rounds.length > 0 ? ` and the ${rounds.length} saved ${rounds.length === 1 ? "round is" : "rounds are"} deleted` : ""}. The features, their prices and the players stay.`}
                    confirmLabel="Reset game"
                    doneLabel="Reset the game"
                    disabled={preview}
                    variant="danger-ghost"
                    run={() => {
                      const rowsNow = freshRows();
                      const before = {
                        rows: rowsNow.filter(
                          (r) => featureLedger(r).raised > 0 || r.fields?.raised
                        ),
                        game: freshGame(),
                        rounds: gameRounds(ws().allocationRounds),
                      };
                      const now = nowIso();
                      for (const r of before.rows) upsert(withRaised(r, 0, now));
                      const undoRefund = undoOfRefund(before.rows);
                      if (before.game) writeGame({ budgetPerPlayer: undefined });
                      const cleared = freshGame();
                      for (const r of before.rounds) ws().removeAllocationRound(r.id);
                      setLastRound(null);
                      held.release();
                      log(BUY_FEATURE_ACTIONS.GAME_RESET, {
                        features: rowsNow.length,
                        rounds: before.rounds.length,
                      });
                      return () => {
                        // A budget typed for the new game stays.
                        const game = freshGame();
                        if (game && before.game && cleared) {
                          ws().upsertBuyAFeatureGame(
                            putBackDoc(game, before.game, cleared, keptNote("the budget"))
                          );
                        }
                        undoRefund();
                        before.rounds.forEach((r) => ws().upsertAllocationRound(r));
                      };
                    }}
                  />
                </>
              }
            >
              {buyOff && !preview && <p className="mb-3 text-sm text-sub">{buyOff}</p>}
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                {pool && (
                  <Till left={pool.left} pool={pool.pool} caption={`${money(pool.left)} left`} />
                )}
                {/* On a phone beside what is left, with room for its three short lines. */}
                <div className="min-w-0 flex-1 basis-44 pointer-coarse:min-h-14">
                  <ResortChip isStale={isStale} onResort={resort} what="Amounts" />
                </div>
              </div>
              <ul className="space-y-3" aria-label="Features, most raised first">
                {ordered.map((f) => (
                  <FeatureRow
                    key={f.id}
                    f={f}
                    unit={unit}
                    inBacklog={inBacklog(rowById.get(f.id))}
                    readOnly={preview}
                    canBuy={buyOff}
                    onBuy={(amount) => buy(f, amount)}
                    onRefund={() => refund(f)}
                    onEdit={(v) => edit(f, v)}
                    onDelete={() => remove(f)}
                  />
                ))}
              </ul>
            </SectionCard>
          )}

          {funded.length > 0 && (
            <SectionCard title="Funded" icon={PackageCheck} contentClassName="@container space-y-3">
              <ul className="grid gap-2.5 text-sm @2xl:grid-cols-2" aria-label="Funded features">
                {funded.map((f) => {
                  const sent = inBacklog(rowById.get(f.id));
                  return (
                    <li
                      key={f.id}
                      className="ink-note flex items-stretch gap-3 pr-3"
                      style={TICKET_PAPER}
                    >
                      {/* The stub that is torn off once the feature is a story. */}
                      <span
                        className="flex w-10 shrink-0 items-center justify-center border-r-2 border-dashed border-sub"
                        aria-hidden="true"
                      >
                        {sent && <InkTick still />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 py-2.5">
                        <span className="min-w-0 break-words font-medium text-text">{f.title}</span>
                        <span className="text-xs text-sub">
                          {sent ? "In the backlog" : "Not in the backlog yet"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {toSend.length > 0 ? (
                <Button type="button" variant="toolkit" disabled={preview} onClick={pushFunded}>
                  Add {toSend.length} funded {toSend.length === 1 ? "feature" : "features"} to the
                  backlog
                </Button>
              ) : (
                <p className="text-sm text-sub">
                  Every funded feature is in the backlog as a story. Size them in Planning Poker.
                </p>
              )}
            </SectionCard>
          )}

          <SectionCard title="Play a round" icon={Radio} contentClassName="space-y-3">
            <p className="text-sm text-sub">
              Each player splits their share of what&apos;s left in the pool across the features
              still to fund
              {roundSheet && roundNo !== null && !blockedReason
                ? ` (round ${roundNo}: ${money(roundSheet.budget)} each${roundNo > 1 ? ", the pool's leftover split evenly" : ""})`
                : ""}
              , anonymously. Only each feature&apos;s total, how many backed it and the spread bands
              are kept, never anyone&apos;s split. A feature can&apos;t take more than it needs: the
              rest goes back to the pool.
            </p>
            {/* Disabled until hydration: text typed earlier would be lost. */}
            <ReadyFieldset>
              <DayField
                label="Round held on"
                value={roundDay}
                max={today}
                problem={(d) => roundDayProblem(d, today, lastRoundDay)}
                onChange={setRoundDay}
                hint={roundDay !== today ? "Backdated" : "Paper rounds can be backdated."}
                disabled={preview}
              />
            </ReadyFieldset>
            {held.stale && (
              <div
                role="status"
                className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-text"
              >
                <p>
                  The game changed after this round&apos;s splits were started (a purchase, say).
                  Saving caps each total again at what each feature still needs and what&apos;s left
                  in the pool.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmStartOver(true)}
                >
                  Start over with the current numbers
                </Button>
              </div>
            )}
            {/* Typing into the count entry holds its sheet (held-sheet.tsx). */}
            <div onChangeCapture={held.onEntryChange}>
              <VoteRoundPanel
                tool="buy-a-feature"
                toolName="Buy-a-Feature"
                sheet={roundSheet}
                onSave={saveRound}
                blockedReason={blockedReason}
                renderResults={renderResults}
                onLiveChange={(r) => setVoteLive(r !== null)}
                // Split anonymously: every way to count it asks for paper, never hands.
                paperOnly
              />
            </div>
            <ConfirmDialog
              open={confirmStartOver}
              onOpenChange={setConfirmStartOver}
              title="Start over with the current numbers?"
              description="The splits entered so far for this round are discarded."
              confirmLabel="Start over"
              onConfirm={() => {
                held.release();
                announce("The round starts over with the game's current numbers.");
              }}
            />
            {lastRound && (
              <p role="status" className="text-sm text-text">
                Last round: {lastRound}
              </p>
            )}
          </SectionCard>

          {(priced.length > 0 || rounds.length > 0) && (
            <SectionCard title="Results" icon={BarChart3} contentClassName="space-y-4">
              {priced.length > 0 && <FundingChart features={features} unit={unit} />}
              {rounds.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-text">Saved rounds</h3>
                  <GameRounds rounds={rounds} />
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={room?.live ? "End the live room?" : "Leave the posts unsaved?"}
        description={
          room?.live
            ? `The room on “${room.title}” is still live. ${pending ? CHANGE_TEXT[pending.what].doing : "This"} ends it for everyone in it${
                room.unsaved ? ", and the posts in its round aren't saved, so they'd be lost." : "."
              }`
            : `The room on “${room?.title ?? ""}” has ended, and the posts in its last round aren't saved. ${pending ? CHANGE_TEXT[pending.what].doing : "This"} drops them.`
        }
        confirmLabel={
          room?.live && pending ? CHANGE_TEXT[pending.what].confirm : "Leave them unsaved"
        }
        cancelLabel={room?.live ? "Keep the room" : "Go back"}
        onConfirm={confirmPending}
      />
    </ToolPageWrapper>
  );
}
