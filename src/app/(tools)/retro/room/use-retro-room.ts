"use client";

/**
 * Retro visitor room: one hook for both ends of the channel.
 *
 * Host (the visitor who pressed "Everyone on their own device"):
 *  - owns the board. Intents from admitted members go through `applyIntent`
 *    against its latest board, then into the board through `onHostUpdate`
 *    (the Board's own updater);
 *  - keeps who added which card and who voted on which card in memory only
 *    (the ledger), so a member can delete their own card or take their own
 *    vote back. No snapshot carries it and the board never saves it;
 *  - "Hide cards while writing" (on by default): during Write a snapshot
 *    carries a count per column instead of the cards, and `hiddenIds` names
 *    the others' cards its own screen hides too. `hidesCard` answers the
 *    same from the ledger when called, so a screen drawing a card that just
 *    arrived hides it in that same render (the ledger changes first);
 *  - never applies an inbound snapshot;
 *  - sends a snapshot at most every 500 ms when the board changes (a timer
 *    tick is not a change), when someone joins, and every 30 s as a
 *    keepalive. A board too big to share is not sent, and the host is told;
 *    while cards are hidden it checks the snapshot Vote will send too, so
 *    the warning comes while there is still time to shorten cards;
 *  - gives everyone their votes and card allowance back when its own change
 *    empties the board (Clear Board), never when members' deletes do: or
 *    one could delete its own cards and add 30 more, again and again;
 *  - ends the room at its 3-hour limit, and after 30 minutes with no
 *    activity asks first, then ends it a minute later;
 *  - can remove a member: a blocklist (their intents are dropped) plus a
 *    `retro:kick` asking their client to leave. Soft: a new tab gets a new id;
 *  - runs the Lean Coffee thumbs vote (protocol revision 2, `thumbs`): who
 *    put which thumb stays in memory here (thumbs.ts) and no snapshot says;
 *    a snapshot says how many voted, and the totals once the vote is
 *    closed, if at least 3 voted (with fewer, nobody gets them, the host's
 *    own view included). A member who leaves or is removed while it's open
 *    takes their thumb with them; once closed, the totals stay as shown.
 *    (The thumb intents themselves reach every peer unsealed, like votes:
 *    thumbs.ts.)
 *
 * Participant:
 *  - trusts the first host it hears from that is in presence, then only that
 *    id while it stays present (or, once it has been gone 10 s, the member
 *    every peer elects). Snapshots, kicks and "end" from anyone else, or
 *    from the host while it is missing from presence, are dropped;
 *  - keeps the board in memory only. Nothing reaches the workspace store
 *    unless the person presses "Save a copy", and nothing is logged to
 *    history on either side;
 *  - remembers the cards it added (their text, while the host hides cards)
 *    and the votes it cast, in memory, so it can show its own cards, delete
 *    them and take its votes back. Each card and vote has a random key that
 *    never leaves this tab until it is used: the add or vote sends its lock
 *    (a hash), the delete or take-back sends the key, so nobody else can
 *    undo them. Once its last request is 2 s old, the host's snapshot wins
 *    over that memory: by card id (a snapshot that hides cards still lists
 *    their ids), a card the host never took is dropped, and a deleted card
 *    the host still has (the delete was refused) comes back. A deleted card
 *    stays in memory until then, so Undo puts it back rather than adding a
 *    copy;
 *  - puts a thumb up or down on the host's open vote (`thumb`), and may
 *    change it: the key behind the first thumb's lock stays in this tab;
 *  - leaves at the room's 3-hour limit (its own join time + 3 h, or the
 *    host's `endsAt` if sooner): `useRoom` doesn't enforce `hardTtlMs`;
 *  - when elected, continues hosting from the last snapshot, still in memory,
 *    and can fix a card's text there (`editCard`). If the old host left
 *    while cards were hidden, the new host never had them: the room stays in
 *    Write and starts again from the new host's own cards, and, if anyone
 *    else had written a card, everyone is told to add theirs again
 *    (`cardsLost`). A new host knows nothing of who added or voted on what
 *    before it took over.
 *
 * The room stays its founder's: the host who started it. Once their
 * connection is back they ask for it (`retro:back`) and send nothing for 3 s;
 * whoever hosted meanwhile hands over everything they have, cards that are
 * hidden included, and is a participant again. The founder's board, the one
 * saved in their browser, takes it all in (host-return.ts), and everyone
 * follows the founder's next snapshot. Every tab remembers what it added,
 * deleted and voted under each host, so its cards are its own again, and a
 * card the founder's board still lacks is handed over by the tab that wrote
 * it. Two stand-ins who meet (the first one's connection dropped as well)
 * settle it the same way: the one coming back hands over and follows.
 *
 * Nothing opens before the caller mounts this hook, which happens only after
 * the consent dialog. A terminal status (ended, expired, kicked, full, left,
 * unavailable) drops the room code, so `useRoom` closes the channel.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { useRoom, type PresenceMember } from "@/lib/realtime/use-room";
import {
  electNewHost,
  hostMissingLongEnough,
  HOST_MIGRATION_DELAY_MS,
} from "@/lib/realtime/host-election";
import { isWithinJsonSize, shareableText } from "@/lib/realtime/sanitize";
import { VISITOR_LIMITS, type VisitorIdentity } from "@/lib/realtime/visitor-rooms";
import type { RoomExtrasPort } from "@/lib/realtime/use-room-extras";
import { toast } from "@/lib/utils/toast";
import { DEFAULT_RETRO_VOTES, retroVotes } from "@/lib/retro/board";
import { boardTimerLeft } from "@/lib/retro/board-timer";
import { voteCount } from "@/lib/retro/cards";
import type { BoardPhase, BoardState, RetroCard } from "../types";
import {
  applyIntent,
  applyPatch,
  createIntentLedger,
  holdsVote,
  ownerOfCard,
  freeVotes,
  resetAllowances,
  retireIds,
  spendVotes,
  type IntentLedger,
  type IntentPatch,
  type IntentRejection,
} from "./intents";
import {
  applyReturn,
  beforeOf,
  inParts,
  planReturn,
  readHandOver,
  type HandOver,
  type HandedCard,
  type HandedVote,
} from "./host-return";
import {
  BOARD_CARD_CAP,
  IDLE_GRACE_MS,
  MEMBER_CARD_CAP,
  RETRO_ROOM_EVENTS,
  RETRO_ROOM_PROTOCOL_VERSION,
  SNAPSHOT_THROTTLE_MS,
  cardsHidden,
  readAskMessage,
  readEndMessage,
  readIntentEnv,
  readKickMessage,
  lockOf,
  otherVersionSender,
  type IntentEnv,
  type RetroIntent,
  type RoomMember,
  type RoomPoll,
  type RoomSnapshot,
  type ThumbChoice,
} from "./protocol";
import {
  boardFromSnapshot,
  readRoomSnapshot,
  roomSignature,
  toRoomSnapshot,
  type SnapshotMeta,
} from "./snapshot";
import { hideCards, hiddenTotal } from "./hidden";
import {
  applyThumb,
  closeThumbPoll,
  openThumbPoll,
  thumbTally,
  thumbsTotalsShown,
  toRoomPoll,
  withoutVoters,
  type ThumbPoll,
} from "./thumbs";

/** How often the host checks whether the room has gone idle. */
const IDLE_CHECK_MS = 30_000;

/** The host's warning for a board too big to share live. */
export const BOARD_TOO_BIG = `This board is too big to share live (${BOARD_CARD_CAP} cards at most). Shorten or remove some cards.`;
/** The same while cards are hidden: the snapshot that reveals them would be refused. */
export const BOARD_TOO_BIG_TO_REVEAL = `This board will be too big to share when you move to Vote (${BOARD_CARD_CAP} cards at most). Shorten or remove some cards first.`;

/**
 * Once a participant's last request is this old, the host's snapshot has
 * answered it, so the snapshot wins over what the participant remembers.
 */
export const SETTLE_MS = 2_000;

/** A founder whose connection was down asks for the room this often, this many times... */
const BACK_ASK_MS = 1_000;
/** ...then goes on from its own board. */
const BACK_ASKS = 3;
/** A hand-over goes out again after this long without the host's board holding it, 3 times in all. */
const HAND_OVER_RETRY_MS = 3_000;
const HAND_OVER_TRIES = 3;
/** A participant still without a board says so this often. */
const WAIT_ASK_MS = 4_000;
/** A stand-in back from a drop gives way to whoever hosts now, if it hears from them this soon. */
const GIVE_WAY_MS = VISITOR_LIMITS.keepaliveMs + 5_000;
/** Requests a returning founder keeps until the room is handed over. */
const HELD_INTENTS = 200;

export type RetroRoomRole = "host" | "participant";

export type RetroRoomStatus =
  /** Channel opening, or (participant) waiting for the host's first snapshot. */
  | "connecting"
  | "live"
  /** The host ended the room (or, for the host, it ended after going idle). */
  | "ended"
  /** The room reached its 3-hour limit. */
  | "expired"
  /** The host removed this participant. */
  | "kicked"
  /** The room already had 20 people. */
  | "full"
  /** This participant left. */
  | "left"
  /** Realtime isn't available here (no Supabase config, or the gate refused). */
  | "unavailable";

export type EndReason = "host" | "idle" | "expired";

/** A countdown anchored on this device's clock. */
export interface RoomTimerView {
  running: boolean;
  /** Seconds left at `anchoredAt`. */
  remaining: number;
  /** Local epoch ms. */
  anchoredAt: number;
}

/** Seconds left on `timer` at `now`. */
export function timerRemaining(timer: RoomTimerView, now: number = Date.now()): number {
  if (!timer.running) return timer.remaining;
  return Math.max(0, timer.remaining - Math.floor((now - timer.anchoredAt) / 1000));
}

/** A card this tab added through the room, as it remembers it. */
export interface OwnCard {
  id: string;
  columnKey: string;
  text: string;
}

/** An own card with the key that deletes it (the add sent its lock). Never leaves this tab. */
interface HeldCard extends OwnCard {
  key: string;
  /**
   * Undo was pressed before its delete settled: if the delete turns out to
   * have gone through, the card is added again, as a new card.
   */
  revive?: boolean;
}

/** A vote this tab cast, with the key that takes it back (the vote sent its lock). */
interface HeldVote {
  cardId: string;
  key: string;
  /** Its request's id: sent again, a host that counted it knows it. */
  iid: string;
  /** When it was cast (epoch ms). */
  at: number;
  /** Taken back: how many snapshots this tab had heard then. */
  back?: number;
}

/** What this tab did under the hosts before the present one, keys included. */
interface Stash {
  cards: HeldCard[];
  /** Deleted by this tab; the founder may still have them. */
  deleted: HeldCard[];
  votes: HeldVote[];
  /** Taken back by this tab; the founder may still count them. */
  undone: HeldVote[];
}

const NO_STASH: Stash = { cards: [], deleted: [], votes: [], undone: [] };

/** A hand-over on its way: kept until the host's board holds its cards. */
interface Owed {
  message: HandOver;
  /** The cards the host is waiting for (the ones it can't have). */
  ids: string[];
  tries: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Cards of all lists, each once: the first list that has it wins. */
function joinHeld(...lists: readonly (readonly HeldCard[])[]): HeldCard[] {
  const byId = new Map<string, HeldCard>();
  for (const list of lists) for (const c of list) if (!byId.has(c.id)) byId.set(c.id, c);
  return Array.from(byId.values());
}

/** Votes of both lists, each once. */
function joinVotes(first: readonly HeldVote[], second: readonly HeldVote[]): HeldVote[] {
  const keys = new Set(first.map((v) => v.key));
  return [...first, ...second.filter((v) => !keys.has(v.key))];
}

/** The request that adds `c`, the same one each time: a host takes it once. */
const addIntent = (c: HeldCard): RetroIntent => ({
  t: "card:add",
  iid: c.id,
  columnKey: c.columnKey,
  text: c.text,
  lock: lockOf(c.key),
});

/** The request that casts `v`, the same one each time. */
const voteIntent = (v: HeldVote): RetroIntent => ({
  t: "vote",
  iid: v.iid,
  cardId: v.cardId,
  lock: lockOf(v.key),
});

/** A request that takes `v` back. */
const undoIntent = (v: HeldVote): RetroIntent => ({
  t: "vote:undo",
  iid: nanoid(12),
  cardId: v.cardId,
  key: v.key,
});

/**
 * What a host's count says of this tab's votes. `known`: the ones in it, with
 * those of `undoing`, whose take-back it hasn't heard. `unheard`: the votes of
 * `held` beyond it, cast as that host's connection was going. A count at the
 * budget may be capped (see `reconcile`), so it says nothing.
 */
function countedOf(
  held: readonly HeldVote[],
  undoing: readonly HeldVote[],
  counted: number,
  budget: number,
  cards: readonly Pick<RetroCard, "id" | "votes">[]
): { known: HeldVote[]; unheard: HeldVote[] } {
  if (counted >= budget && undoing.length === 0) return { known: [...held], unheard: [] };
  const all = [...held, ...undoing].sort((a, b) => a.at - b.at);
  // A card with no vote left on it for one of them: not that one, then.
  const left = new Map(cards.map((c) => [c.id, voteCount(c.votes)]));
  const known: HeldVote[] = [];
  for (const v of all) {
    const n = left.get(v.cardId) ?? 0;
    if (known.length >= counted || n === 0) continue;
    left.set(v.cardId, n - 1);
    known.push(v);
  }
  // Counted all the same: a take-back from before, then, that crossed with this count.
  for (const v of undoing) {
    if (known.length < counted && !known.includes(v)) known.push(v);
  }
  return {
    known,
    unheard: all.filter((v) => !known.includes(v) && !undoing.includes(v)),
  };
}

/** The ids of every card a snapshot stands for: a hidden one lists them. */
function idsIn(snap: RoomSnapshot): Set<string> {
  return new Set(cardsHidden(snap) ? snap.ids : snap.cards.map((c) => c.id));
}

/** A new random key for a card or a vote. */
const newKey = (): string => nanoid(21);

/** The participant's (or promoted host's) in-memory room. */
interface RoomView {
  board: BoardState;
  timer: RoomTimerView;
  members: RoomMember[];
  votesUsed: Record<string, number>;
  hostId: string;
  endsAt: number;
  seq: number;
  /** The host's "Hide cards while writing" setting. */
  hideWhileWriting: boolean;
  /** While the host hides the cards: its count per column (everyone's, this tab's included). */
  counts: Record<string, number> | null;
  /** While the host hides the cards: the ids of every card it holds. */
  ids: ReadonlySet<string> | null;
  votesPerPerson: number;
  /** Revision 2: the host's thumbs vote, as its snapshot carries it. */
  poll: RoomPoll | null;
}

/**
 * A thumbs vote as its host sees it: the totals while it's open too (the
 * runner shows only the count until it closes). Once closed with fewer
 * than THUMBS_MIN_VOTERS voters it has no totals, like the room's copy.
 */
export interface ThumbPollView {
  id: string;
  topic: string;
  open: boolean;
  /** Absent on a vote closed with fewer than THUMBS_MIN_VOTERS voters. */
  keep?: number;
  move?: number;
  voters: number;
}

/** Hosting: the Lean Coffee thumbs vote ("keep going or move on?"). */
export interface RetroThumbsHost {
  /** The vote running, with its totals; null when none is. */
  poll: ThumbPollView | null;
  /** Ask the room about `topic`: a new, open vote (any earlier one is dropped). */
  open: (topic: string) => void;
  /** Stop taking thumbs and show everyone the totals (with at least 3 voters). */
  close: () => void;
  /** Take the vote off everyone's screen. */
  clear: () => void;
}

/** A participant's own thumb, with the key that changes it (the thumb sent its lock). */
interface HeldThumb {
  pollId: string;
  choice: ThumbChoice;
  key: string;
}

export type AddCardResult =
  | "added"
  | "sent"
  | "bad-text"
  | "member-cap"
  | "board-full"
  | "wrong-phase"
  | "not-admitted"
  | "closed";

export interface UseRetroRoomOptions {
  code: string;
  identity: VisitorIdentity;
  role: RetroRoomRole;
  /** Host only: the host's live board. */
  hostBoard?: BoardState | null;
  /** Host only: apply a change to the host's board (the Board's `onUpdate`). */
  onHostUpdate?: (updater: (prev: BoardState) => BoardState) => void;
  /** Host only: when the room started (epoch ms). Defaults to mount time. */
  startedAt?: number;
}

export interface RetroRoom {
  status: RetroRoomStatus;
  endReason: EndReason | null;
  /** This client is the host now (started the room, or was elected). */
  isHost: boolean;
  /** This participant took over hosting after the host left. */
  promoted: boolean;
  selfId: string;
  /** Who this client takes as host (itself when hosting). */
  hostId: string | null;
  hostName: string | null;
  /** The host is the person who started the room (true again once they are back). */
  founderHosts: boolean;
  /**
   * Host: `hostBoard`. Participant: the last snapshot, in memory (no cards
   * while the host hides them). Null before the first one.
   */
  board: BoardState | null;
  /**
   * The cards this screen shows: the board's, or while cards are hidden,
   * this client's own (a host: all but the others' hidden ones). Null
   * before the first snapshot.
   */
  shownCards: RetroCard[] | null;
  /** While cards are hidden from this screen: how many each column hides. Null otherwise. */
  hiddenCounts: Record<string, number> | null;
  /** Hosting: ids of the others' cards this host's screen hides right now, or null. */
  hiddenIds: ReadonlySet<string> | null;
  /**
   * Hosting with hiding on: whether a card is one of the others', read from
   * the ledger when called. The ledger changes before the board does, so a
   * screen that asks while drawing a card that just arrived already hides
   * it. The caller checks the phase (cards hide only in Write). Null when
   * nothing is hidden: hiding off, or not hosting. Stable while those hold.
   */
  hidesCard: ((cardId: string) => boolean) | null;
  /** The host's "Hide cards while writing" setting (this client's own when hosting). */
  hideWhileWriting: boolean;
  /** Ids of cards this client added through the room, which it may delete in Write. */
  ownIds: ReadonlySet<string>;
  /** Votes this client cast through the room, per card, as far as it knows. */
  myVotes: Readonly<Record<string, number>>;
  /**
   * The host left during Write while cards were hidden, so the cards written so
   * far were lost. With `founderHosts`: some of this tab's cards didn't reach
   * the host who came back.
   */
  cardsLost: boolean;
  /**
   * Participant, still connecting: the host's state came in another protocol
   * version (one of the two tabs runs an older build), so it can't be read.
   */
  otherVersion: boolean;
  /** Participant: its cards from before the host left, to add again. */
  unsharedCards: OwnCard[];
  /** Participant and promoted host: the countdown. Null for the host (its board has the timer). */
  timer: RoomTimerView | null;
  /** People in the channel, as `useRoom` seats them (at most 20). */
  members: PresenceMember[];
  /** Ids the host removed (host only). */
  removedIds: ReadonlySet<string>;
  /** Participant: the host's snapshot lists this client, so its intents count. */
  admitted: boolean;
  /** Votes each person has. */
  votesPerPerson: number;
  /** Votes this client has left in the Vote phase. */
  votesLeft: number;
  /** When the room closes for everyone (epoch ms), once known. */
  endsAt: number | null;
  /** Host: the room has been idle 30 minutes and will end unless kept open. */
  idlePrompt: boolean;
  addCard: (columnKey: string, text: string) => AddCardResult;
  /** Participant: add one of `unsharedCards` again (it leaves the list once sent). */
  addAgain: (id: string) => AddCardResult;
  /**
   * "Delete my card": a card this client added, in Write. The starting host
   * deletes through its own Board, so this is false for it.
   */
  deleteCard: (cardId: string) => boolean;
  /**
   * Undo of "Delete my card". A card whose delete hasn't settled comes back
   * as it was (and is added again only if the delete did go through); after
   * a settled delete it is added again as a new card.
   */
  undoDelete: (card: OwnCard) => AddCardResult;
  vote: (cardId: string) => boolean;
  /** "Take my vote back": one of this client's votes on `cardId`, in Vote. False for the starting host. */
  unvote: (cardId: string) => boolean;
  /** Hosting: switch "Hide cards while writing". */
  setHideWhileWriting: (on: boolean) => void;
  /** Host: remove a member (soft). */
  kick: (id: string) => void;
  /** Host: end the room for everyone. */
  end: (reason?: EndReason) => void;
  /** Host: answer the idle prompt. */
  keepOpen: () => void;
  /** Participant: leave the room. */
  leave: () => void;
  /** Promoted host: move the in-memory board to `phase`. */
  setPhase: (phase: BoardPhase) => void;
  /** Promoted host: start or pause the countdown. */
  toggleTimer: () => void;
  /** Promoted host: set the countdown (paused). */
  setTimerSeconds: (seconds: number) => void;
  /**
   * Promoted host: change a card's text on the in-memory board. False when
   * this client doesn't host it, the card has gone, or the text is empty.
   * The starting host edits through its own Board.
   */
  editCard: (cardId: string, text: string) => boolean;
  /**
   * For the room's reactions (`useRoomExtras(room.extras, { timer: false })`):
   * the countdown already travels in the snapshot. Trusts the host the room
   * takes, unsigned, as the snapshot does.
   */
  extras: RoomExtrasPort;
  /**
   * Revision 2, the thumbs vote. Participant: the host's vote from its last
   * snapshot (how many voted; the totals once it's closed). Hosting: the
   * vote this client runs, as the room sees it. Null when none is running.
   */
  poll: RoomPoll | null;
  /** Participant: this tab's thumb on the current vote, or null. */
  myThumb: ThumbChoice | null;
  /**
   * Participant: thumb up ("keep") or down ("move") on the open vote, or
   * change it. False when there is no open vote or no seat.
   */
  thumb: (choice: ThumbChoice) => boolean;
  /** Hosting: run the thumbs vote. */
  thumbs: RetroThumbsHost;
}

const TERMINAL: ReadonlySet<RetroRoomStatus> = new Set<RetroRoomStatus>([
  "ended",
  "expired",
  "kicked",
  "full",
  "left",
  "unavailable",
]);

const NO_IDS: ReadonlySet<string> = new Set<string>();

function rejectionToResult(reason: IntentRejection): AddCardResult {
  switch (reason) {
    case "bad-text":
      return "bad-text";
    case "member-card-cap":
      return "member-cap";
    case "board-card-cap":
      return "board-full";
    case "wrong-phase":
    case "unknown-column":
      return "wrong-phase";
    case "removed":
    case "not-admitted":
      return "not-admitted";
    default:
      return "closed";
  }
}

function ownToCard(c: OwnCard): RetroCard {
  return {
    id: c.id,
    columnKey: c.columnKey,
    text: c.text,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
  };
}

/** Votes per card from a list of card ids (built from entries, so every id is an own key). */
function countVotes(list: readonly string[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const id of list) counts.set(id, (counts.get(id) ?? 0) + 1);
  return Object.fromEntries(counts);
}

function sumCounts(counts: Readonly<Record<string, number>> | null): number {
  return hiddenTotal(counts);
}

export function useRetroRoom(opts: UseRetroRoomOptions): RetroRoom {
  const { code, identity, role } = opts;
  const selfId = identity.id;

  const [status, setStatus] = useState<RetroRoomStatus>("connecting");
  const [endReason, setEndReason] = useState<EndReason | null>(null);
  const [promoted, setPromoted] = useState(false);
  const [view, setView] = useState<RoomView | null>(null);
  /** Votes cast (+1) and taken back (−1) since the last snapshot. */
  const [pendingVotes, setPendingVotes] = useState(0);
  const [idlePrompt, setIdlePrompt] = useState(false);
  const [removedVersion, setRemovedVersion] = useState(0);
  const [hostId, setHostId] = useState<string | null>(role === "host" ? selfId : null);
  /** "Hide cards while writing", while this client hosts. */
  const [hide, setHide] = useState(true);
  /** Bumped when the ledger changes, so what derives from it re-renders. */
  const [ledgerVersion, setLedgerVersion] = useState(0);
  const [ownCards, setOwnCardsState] = useState<HeldCard[]>([]);
  const [myVoteList, setMyVoteListState] = useState<HeldVote[]>([]);
  const [unsharedCards, setUnsharedState] = useState<HeldCard[]>([]);
  /** Participant: own cards whose delete is on its way, until a settled snapshot says how it went. */
  const [deleting, setDeletingState] = useState<HeldCard[]>([]);
  const [cardsLost, setCardsLost] = useState(false);
  /** Participant: the host's state is of another protocol version (a tab on another build). */
  const [otherVersion, setOtherVersion] = useState(false);
  /** Participant: a host whose page was loaded again. It is here, but hosts no more. */
  const [hostGone, setHostGone] = useState<string | null>(null);
  /** Hosting: bumped when the thumbs vote (in a ref) changes, so its view re-renders. */
  const [pollVersion, setPollVersion] = useState(0);
  /** Participant: this tab's thumb on the host's current vote. */
  const [myThumbState, setMyThumbState] = useState<HeldThumb | null>(null);

  const active = !TERMINAL.has(status);
  const isHost = role === "host" || promoted;

  const room = useRoom<null>("retro", active ? code : null, null, {
    visitor: true,
    identity,
  });

  // ── Refs read by handlers and timers ─────────────────────────────
  const roomRef = useRef(room);
  roomRef.current = room;
  const activeRef = useRef(active);
  activeRef.current = active;
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const viewRef = useRef<RoomView | null>(view);
  const hostBoardRef = useRef<BoardState | null>(opts.hostBoard ?? null);
  hostBoardRef.current = opts.hostBoard ?? null;
  const onHostUpdateRef = useRef(opts.onHostUpdate);
  onHostUpdateRef.current = opts.onHostUpdate;
  const hideRef = useRef(hide);
  hideRef.current = hide;

  const trustedRef = useRef<string | null>(role === "host" ? selfId : null);
  const pendingSnapRef = useRef<RoomSnapshot | null>(null);
  const missingSinceRef = useRef<number | null>(null);
  const ledgerRef = useRef<IntentLedger>(createIntentLedger());
  const blockedRef = useRef<Set<string>>(new Set());
  const seqRef = useRef(0);
  const mountedAtRef = useRef(Date.now());
  const endsAtRef = useRef<number>(
    (opts.startedAt ?? mountedAtRef.current) + VISITOR_LIMITS.hardTtlMs
  );
  const lastSentRef = useRef(0);
  const sendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef(Date.now());
  const sizeWarnedRef = useRef(false);
  const sentCardsRef = useRef(0);
  const seenMembersRef = useRef<Set<string>>(new Set());
  /** Participant: when it last sent an intent (epoch ms). */
  const lastIntentAtRef = useRef(0);
  const ownCardsRef = useRef<HeldCard[]>([]);
  const myVotesRef = useRef<HeldVote[]>([]);
  /** Participant: votes it asked to take back, until a settled snapshot says how it went. */
  const undoingRef = useRef<HeldVote[]>([]);
  /** Participant: how many snapshots it has heard. */
  const snapsRef = useRef(0);
  /** Participant: votes it took back that this stand-in still counts: it can't have heard whose they were. */
  const lingeringRef = useRef<HeldVote[]>([]);
  /** Participant: the votes it asked a host who is back about, by key, while that one's count lacks any. */
  const recastRef = useRef<ReadonlySet<string> | null>(null);
  const unsharedRef = useRef<HeldCard[]>([]);
  const deletingRef = useRef<HeldCard[]>([]);
  /** `addCard`, for the reconcile that re-adds a card undone before its delete settled. */
  const addCardRef = useRef<((columnKey: string, text: string) => AddCardResult) | null>(null);
  /** `send`, for what is asked again of a new host, or of one who is back. */
  const sendRef = useRef<((intent: RetroIntent) => void) | null>(null);
  /** Host: the card ids on its board at the last change, to notice cards that leave it. */
  const boardIdsRef = useRef<Set<string> | null>(null);
  /** Host: cards members deleted through the room since the last board change. */
  const intentDeletedRef = useRef<Set<string>>(new Set());
  /** Hosting: cards that left the board, with the votes members got back for them. */
  const freedRef = useRef<{ ids: string[]; freed: Record<string, number> }[]>([]);
  /** Participant: "Delete my card" requests sent since the last snapshot. */
  const deletesSinceSnapRef = useRef(0);
  /** Participant: the host cleared the board since the last settled snapshot. */
  const clearedRef = useRef(false);
  /** Hosting: the thumbs vote, who voted what included. In memory only. */
  const pollRef = useRef<ThumbPoll | null>(null);
  /** Participant: its own thumb, with its key. */
  const myThumbRef = useRef<HeldThumb | null>(null);
  /** Whose room it is: the host who started it (the first one heard, or the one a stand-in names). */
  const founderRef = useRef<string | null>(role === "host" ? selfId : null);
  /** The room as the founder last sent it, to tell what changed after. */
  const founderViewRef = useRef<RoomView | null>(null);
  const formerHostsRef = useRef<Set<string>>(new Set());
  const stashRef = useRef<Stash>(NO_STASH);
  /** This tab stood in as host and has given the room up since the last snapshot. */
  const gaveUpRef = useRef(false);
  /** What it knew as host then, for when that host is gone again before anyone heard them. */
  const gaveUpLedgerRef = useRef<IntentLedger | null>(null);
  const owedRef = useRef<Owed | null>(null);
  /** The connection: up at least once, down now, back since; and a founder's was ever down. */
  const wasLiveRef = useRef(false);
  const downRef = useRef(false);
  const backAtRef = useRef(0);
  const wasAwayRef = useRef(false);
  /** Founder: running while it waits for the room. */
  const holdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const heldIntentsRef = useRef<unknown[]>([]);
  const countedRef = useRef<Set<string>>(new Set());
  /** Founder: the locks of the votes it was handed. */
  const handedLocksRef = useRef<Set<string>>(new Set());
  /** The locks of this tab's own votes in the founder's last count, as the founder went. */
  const lastWordRef = useRef<Set<string>>(new Set());
  /** Stand-in: the ones of those it has taken back. */
  const undoneRef = useRef<HandedVote[]>([]);
  /** Participant: its host, or this tab, was out of the room, so its last requests may not have arrived. */
  const mayHaveMissedRef = useRef(false);
  const hostGoneRef = useRef<string | null>(null);
  hostGoneRef.current = hostGone;

  const setPoll = useCallback((next: ThumbPoll | null) => {
    if (next === pollRef.current) return;
    pollRef.current = next;
    setPollVersion((n) => n + 1);
  }, []);
  const setMyThumb = useCallback((next: HeldThumb | null) => {
    myThumbRef.current = next;
    setMyThumbState(next);
  }, []);

  // Each memory list has a ref (read by handlers) and state (renders); set both together.
  const setOwnCards = useCallback((next: HeldCard[]) => {
    ownCardsRef.current = next;
    setOwnCardsState(next);
  }, []);
  const setMyVotes = useCallback((next: HeldVote[]) => {
    myVotesRef.current = next;
    setMyVoteListState(next);
  }, []);
  const setUnshared = useCallback((next: HeldCard[]) => {
    unsharedRef.current = next;
    setUnsharedState(next);
  }, []);
  const setDeleting = useCallback((next: HeldCard[]) => {
    deletingRef.current = next;
    setDeletingState(next);
  }, []);
  const setLedger = useCallback((next: IntentLedger) => {
    if (next === ledgerRef.current) return;
    ledgerRef.current = next;
    setLedgerVersion((n) => n + 1);
  }, []);

  /** Every in-memory view change goes through here, so `viewRef` is always current. */
  const updateView = useCallback((fn: (v: RoomView) => RoomView | null) => {
    const cur = viewRef.current;
    if (!cur) return;
    const next = fn(cur);
    viewRef.current = next;
    setView(next);
  }, []);

  /** The board this client hosts right now, or null. */
  const hostedBoard = useCallback((): BoardState | null => {
    if (!isHostRef.current) return null;
    return role === "host" ? hostBoardRef.current : (viewRef.current?.board ?? null);
  }, [role]);

  /**
   * Votes each person has: the "Votes each" of the board it started the room
   * with, else the last snapshot's.
   */
  const budget = useCallback(
    (): number =>
      role === "host"
        ? retroVotes(hostBoardRef.current)
        : (viewRef.current?.votesPerPerson ?? DEFAULT_RETRO_VOTES),
    [role]
  );

  const commitPatch = useCallback(
    (patch: IntentPatch, next: BoardState) => {
      // A board a member's delete empties wasn't cleared: allowances stay.
      if (patch.t === "card:delete") intentDeletedRef.current.add(patch.cardId);
      if (role === "host") {
        // Mirror first, so a second intent in the same tick sees this one.
        hostBoardRef.current = next;
        onHostUpdateRef.current?.((prev) => applyPatch(prev, patch));
      } else {
        updateView((v) => ({ ...v, board: applyPatch(v.board, patch) }));
      }
    },
    [role, updateView]
  );

  const touch = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIdlePrompt(false);
  }, []);

  // ── Host: snapshots ──────────────────────────────────────────────

  /** What this host's snapshot says besides the board. */
  const snapshotMeta = useCallback(
    (board: BoardState): SnapshotMeta => {
      const r = roomRef.current;
      const now = Date.now();
      const v = viewRef.current;
      const timer =
        role === "host" || !v
          ? { running: board.timerRunning, remaining: boardTimerLeft(board, now) }
          : { running: v.timer.running, remaining: timerRemaining(v.timer, now) };
      const members: RoomMember[] = [];
      const seen = new Set<string>();
      const self = r.members.find((m) => m.id === selfId);
      members.push({ id: selfId, name: self?.name ?? identity.name });
      seen.add(selfId);
      for (const m of r.members) {
        if (seen.has(m.id) || blockedRef.current.has(m.id)) continue;
        seen.add(m.id);
        members.push({ id: m.id, name: m.name });
      }
      return {
        by: selfId,
        seq: seqRef.current + 1,
        endsAt: endsAtRef.current,
        members,
        votesUsed: Object.fromEntries(
          Object.entries(ledgerRef.current.votesUsed).filter(([id]) => !blockedRef.current.has(id))
        ),
        timer,
        now,
        hideWhileWriting: hideRef.current,
        votesPerPerson: budget(),
        poll: pollRef.current ? toRoomPoll(pollRef.current) : null,
        // Named by the founder too when it goes on from the last snapshot: its
        // page was loaded again, and it knows no more than a stand-in does.
        founder: role === "host" ? null : founderRef.current,
      };
    },
    [budget, identity.name, role, selfId]
  );

  const sendSnapshot = useCallback(() => {
    if (!isHostRef.current || !activeRef.current) return;
    // A founder just back sends nothing until it has the room's cards.
    if (holdRef.current !== null) return;
    const r = roomRef.current;
    if (!r.isConnected) return;
    const board = hostedBoard();
    if (!board) return;
    const meta = snapshotMeta(board);
    const snap = toRoomSnapshot(board, meta);
    // Participants refuse anything bigger, so don't spend the quota sending it.
    const fits = (s: RoomSnapshot) =>
      s.cards.length + sumCounts(s.counts) <= BOARD_CARD_CAP &&
      isWithinJsonSize(s, VISITOR_LIMITS.maxPayloadChars);
    const sendable = fits(snap);
    // Hidden cards make a small snapshot whatever they hold: check the one Vote will send.
    const revealable =
      !sendable ||
      !cardsHidden(snap) ||
      fits(toRoomSnapshot(board, { ...meta, hideWhileWriting: false }));
    if (!sendable || !revealable) {
      if (!sizeWarnedRef.current) {
        sizeWarnedRef.current = true;
        toast.error(sendable ? BOARD_TOO_BIG_TO_REVEAL : BOARD_TOO_BIG);
      }
      if (!sendable) return;
    } else {
      sizeWarnedRef.current = false;
    }
    seqRef.current = snap.seq;
    lastSentRef.current = meta.now;
    r.broadcast(RETRO_ROOM_EVENTS.state, snap);
  }, [hostedBoard, snapshotMeta]);

  /** Send soon: at once if the last snapshot is 500 ms old, else when it will be. */
  const scheduleSnapshot = useCallback(() => {
    if (!isHostRef.current || sendTimerRef.current !== null) return;
    const wait = Math.max(0, SNAPSHOT_THROTTLE_MS - (Date.now() - lastSentRef.current));
    sendTimerRef.current = setTimeout(() => {
      sendTimerRef.current = null;
      sendSnapshot();
    }, wait);
  }, [sendSnapshot]);

  useEffect(
    () => () => {
      if (sendTimerRef.current !== null) clearTimeout(sendTimerRef.current);
      sendTimerRef.current = null;
    },
    []
  );

  // ── Host: ending ─────────────────────────────────────────────────

  const end = useCallback(
    (reason: EndReason = "host") => {
      if (!isHostRef.current || !activeRef.current) return;
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.end, { by: selfId });
      if (sendTimerRef.current !== null) clearTimeout(sendTimerRef.current);
      sendTimerRef.current = null;
      activeRef.current = false;
      setIdlePrompt(false);
      setEndReason(reason);
      setStatus(reason === "expired" ? "expired" : "ended");
    },
    [selfId]
  );

  // ── The founder comes back ───────────────────────────────────────

  const dropOwed = useCallback(() => {
    const timer = owedRef.current?.timer;
    if (timer) clearTimeout(timer);
    owedRef.current = null;
  }, []);
  useEffect(() => dropOwed, [dropOwed]);

  /** Another host now: what this tab did under the last one is kept aside. */
  const stashAway = useCallback(() => {
    const stash = stashRef.current;
    stashRef.current = {
      cards: joinHeld(ownCardsRef.current, stash.cards),
      deleted: joinHeld(deletingRef.current, stash.deleted),
      votes: joinVotes(stash.votes, myVotesRef.current),
      undone: joinVotes(stash.undone, undoingRef.current),
    };
  }, []);

  /**
   * The votes this tab cast under the hosts before this one, on cards still
   * there: a stand-in counts them too, on top of the ones cast under it.
   */
  const earlierVotes = useCallback((there: ReadonlySet<string>): HeldVote[] => {
    const now = new Set(myVotesRef.current.map((v) => v.key));
    return stashRef.current.votes.filter((v) => there.has(v.cardId) && !now.has(v.key));
  }, []);

  /** Votes taken back that this stand-in counts all the same, on cards still there. */
  const lingering = useCallback(
    (there: ReadonlySet<string>): HeldVote[] =>
      lingeringRef.current.filter((v) => there.has(v.cardId)),
    []
  );

  /** Take-backs the last snapshot didn't have: whoever goes on from that one counts these votes. */
  const takenBackSince = useCallback(
    (there: ReadonlySet<string>): HeldVote[] => [
      ...lingering(there),
      ...undoingRef.current.filter((v) => there.has(v.cardId) && v.back === snapsRef.current),
    ],
    [lingering]
  );

  /**
   * A stand-in took its own vote back. In the founder's last count: the
   * hand-over tells the founder. Another one the founder may have heard too,
   * and hears that it is gone once back.
   */
  const takenBackHere = useCallback(
    (v: HeldVote) => {
      const lock = lockOf(v.key);
      if (lastWordRef.current.has(lock)) {
        undoneRef.current = [...undoneRef.current, { cardId: v.cardId, by: selfId, lock }];
      } else {
        stashRef.current = { ...stashRef.current, undone: [...stashRef.current.undone, v] };
      }
    },
    [selfId]
  );

  /**
   * The room for `to`: everything this tab has of it, or with `only`, those
   * cards of its own. While the last host hid the cards a tab that didn't
   * host has only its own.
   */
  const handOverFor = useCallback(
    (to: string, only: readonly HeldCard[] | null): HandOver | null => {
      const v = viewRef.current;
      if (!v) return null;
      const hosted = isHostRef.current;
      const mine = hosted ? stashRef.current.cards : ownCardsRef.current;
      const cards = only
        ? only.map(ownToCard)
        : v.counts !== null
          ? mine.map(ownToCard)
          : v.board.cards;
      const board: BoardState = { ...v.board, cards: cards.slice(0, BOARD_CARD_CAP) };
      const meta: SnapshotMeta = hosted
        ? snapshotMeta(board)
        : {
            by: selfId,
            seq: v.seq,
            endsAt: v.endsAt,
            members: v.members,
            votesUsed: v.votesUsed,
            timer: { running: v.timer.running, remaining: timerRemaining(v.timer) },
            now: Date.now(),
            hideWhileWriting: false,
            votesPerPerson: v.votesPerPerson,
          };
      const state = toRoomSnapshot(board, { ...meta, hideWhileWriting: false, poll: null });
      const ledger = ledgerRef.current;
      const senders: HandedCard[] = [];
      const votes: HandedVote[] = [];
      const own = new Map((only ?? mine).map((c) => [c.id, c]));
      for (const c of state.cards) {
        const held = own.get(c.id);
        if (held) senders.push({ id: c.id, by: selfId, lock: lockOf(held.key) });
        else if (hosted) {
          const by = ownerOfCard(ledger, c.id);
          const lock = Object.entries(ledger.cardLocks).find(([id]) => id === c.id)?.[1] ?? null;
          if (by) senders.push({ id: c.id, by, lock });
        }
      }
      const ids = new Set(state.cards.map((c) => c.id));
      if (!only) {
        const add = (by: string, cardId: string, lock: string) => {
          if (ids.has(cardId) && !lastWordRef.current.has(lock)) votes.push({ cardId, by, lock });
        };
        if (hosted) {
          for (const [by, onCards] of Object.entries(ledger.voteLocks)) {
            for (const [cardId, locks] of Object.entries(onCards)) {
              for (const l of locks) add(by, cardId, l);
            }
          }
        } else {
          // The ones in the room's count. The others are cast again.
          const undoing = takenBackSince(ids);
          const { known } = countedOf(
            [...earlierVotes(ids), ...myVotesRef.current.filter((mv) => ids.has(mv.cardId))],
            undoing,
            v.votesUsed[selfId] ?? 0,
            v.votesPerPerson,
            v.board.cards
          );
          const cast = [...myVotesRef.current, ...undoing];
          for (const mv of known) if (cast.includes(mv)) add(selfId, mv.cardId, lockOf(mv.key));
        }
      }
      const last = founderViewRef.current;
      return {
        v: RETRO_ROOM_PROTOCOL_VERSION,
        to,
        whole: only === null,
        state,
        cards: senders,
        votes,
        ...(hosted && !only && undoneRef.current.length > 0
          ? { undone: undoneRef.current.filter((u) => ids.has(u.cardId)) }
          : {}),
        before:
          only === null && last !== null
            ? beforeOf(
                state,
                {
                  board: last.board,
                  votesUsed: last.votesUsed,
                  timer: { running: last.timer.running, remaining: timerRemaining(last.timer) },
                },
                new Map(mine.map((c) => [c.id, c.text]))
              )
            : null,
      };
    },
    [earlierVotes, selfId, snapshotMeta, takenBackSince]
  );

  /** Send what the host is owed, again until its board holds it or `HAND_OVER_TRIES` have gone. */
  const sendOwed = useCallback(() => {
    const owed = owedRef.current;
    if (!owed || !activeRef.current) return;
    if (owed.timer !== null) clearTimeout(owed.timer);
    owed.timer = null;
    const { isConnected, members } = roomRef.current;
    if (!isConnected || !members.some((m) => m.id === owed.message.to)) {
      // One of the two is out of the room again before it had everything: kept
      // for when they are back, or for whoever hosts instead.
      owed.timer = setTimeout(sendOwed, HAND_OVER_RETRY_MS);
      return;
    }
    if (owed.tries >= HAND_OVER_TRIES) {
      owedRef.current = null;
      // What the host's board shows did arrive, through this tab or another one.
      const v = viewRef.current;
      const there = v?.ids ?? new Set(v?.board.cards.map((c) => c.id));
      const missing = new Set(owed.ids.filter((id) => !there.has(id)));
      const own = ownCardsRef.current.filter((c) => missing.has(c.id));
      if (own.length > 0 && viewRef.current?.board.phase !== "write") {
        toast.error("The host didn't get all your cards", {
          description: `Tell them: ${own.map((c) => `“${c.text}”`).join(", ")}`,
        });
      } else if (own.length > 0) {
        // Listed again, with "Add again".
        setOwnCards(ownCardsRef.current.filter((c) => !missing.has(c.id)));
        setUnshared(joinHeld(unsharedRef.current, own));
        setCardsLost(true);
      }
      const others = missing.size - own.length;
      if (others > 0) {
        toast.error(
          `${others} ${others === 1 ? "card" : "cards"} from while you hosted didn't reach the host. Ask everyone to check theirs.`
        );
      }
      return;
    }
    owed.tries += 1;
    for (const part of inParts(owed.message)) {
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.handOver, part);
    }
    lastIntentAtRef.current = Date.now();
    owed.timer = setTimeout(sendOwed, HAND_OVER_RETRY_MS);
  }, [setOwnCards, setUnshared]);

  /** Hand `to` the room, or with `only`, this tab's cards that `to` lacks. */
  const handOver = useCallback(
    (to: string, only: readonly HeldCard[] | null) => {
      const message = handOverFor(to, only);
      if (!message) return;
      dropOwed();
      // A card the founder had, and has no more, is one the founder took off the board.
      const last = to === founderRef.current ? founderViewRef.current : null;
      const knew = last ? (last.ids ?? new Set(last.board.cards.map((c) => c.id))) : NO_IDS;
      const ids = message.state.cards.map((c) => c.id).filter((id) => !knew.has(id));
      owedRef.current = { message, ids, tries: 0, timer: null };
      sendOwed();
    },
    [dropOwed, handOverFor, sendOwed]
  );

  /** This stand-in's turn is over: `to` hosts (the founder, or a second stand-in). */
  const giveUpRoom = useCallback(
    (to: string) => {
      const v = viewRef.current;
      const board = hostedBoard();
      if (!v || !board) return;
      handOver(to, null);
      const shared = toRoomSnapshot(board, snapshotMeta(board));
      const hidden = cardsHidden(shared);
      const text = new Map(board.cards.map((c) => [c.id, c.text]));
      setOwnCards(stashRef.current.cards.map((c) => ({ ...c, text: text.get(c.id) ?? c.text })));
      setMyVotes(stashRef.current.votes);
      const name = roomRef.current.members.find((m) => m.id === to)?.name ?? "The host";
      gaveUpRef.current = true;
      isHostRef.current = false;
      trustedRef.current = to;
      missingSinceRef.current = null;
      setPromoted(false);
      setHostId(to);
      setPoll(null);
      setIdlePrompt(false);
      setCardsLost(false);
      // Until the host's snapshot is here: what a participant sees of this board.
      updateView((cur) => ({
        ...cur,
        board: hidden ? { ...cur.board, cards: [] } : cur.board,
        counts: hidden ? shared.counts : null,
        ids: hidden ? new Set(shared.ids) : null,
        votesUsed: shared.votesUsed,
      }));
      gaveUpLedgerRef.current = ledgerRef.current;
      setLedger(createIntentLedger());
      // A warning, so it shows here at once: other toasts wait while a ceremony is on.
      toast.warning(
        to === founderRef.current
          ? `${name} is back and hosts the room again`
          : `${name} hosts the room now`
      );
    },
    [handOver, hostedBoard, setLedger, setMyVotes, setOwnCards, setPoll, snapshotMeta, updateView]
  );

  // ── Inbound ──────────────────────────────────────────────────────

  /**
   * Bring what this participant remembers in line with the host's snapshot,
   * once its own last request has had time to land, by card id: cards and
   * votes the host doesn't have are dropped, a delete the host refused gives
   * the card back (and a refused take-back the vote), and a card undone
   * before its delete settled is added again if the delete went through. A board that just emptied, by more
   * than this tab's own deletes, was cleared, so the card allowance starts
   * again too, as it does on the host's side.
   */
  const reconcile = useCallback(
    (snap: RoomSnapshot, before: number, ownDeletes: number) => {
      const hidden = cardsHidden(snap);
      const total = snap.cards.length + sumCounts(snap.counts);
      const settled = Date.now() - lastIntentAtRef.current >= SETTLE_MS;
      if (total === 0 && before > ownDeletes) {
        sentCardsRef.current = 0;
        clearedRef.current = true;
      } else if (total > 0) {
        clearedRef.current = false;
      }
      if (!settled) return;
      if (clearedRef.current) {
        // Cleared: nothing of this tab's is left, and nothing comes back.
        clearedRef.current = false;
        undoingRef.current = [];
        if (ownCardsRef.current.length > 0) setOwnCards([]);
        if (deletingRef.current.length > 0) setDeleting([]);
        if (myVotesRef.current.length > 0) setMyVotes([]);
        return;
      }
      // While cards are hidden the snapshot still lists their ids.
      const ids = new Set(hidden ? snap.ids : snap.cards.map((c) => c.id));
      // A delete the host refused leaves the card on its board: it is this tab's again.
      const refused = deletingRef.current.filter((c) => ids.has(c.id));
      if (deletingRef.current.length > 0) setDeleting([]);
      const own = ownCardsRef.current;
      const keep: HeldCard[] = [];
      const readd: HeldCard[] = [];
      for (const c of [...own, ...refused]) {
        if (ids.has(c.id)) keep.push(c.revive ? { ...c, revive: false } : c);
        // Still on its way to a host who came back.
        else if (owedRef.current?.ids.includes(c.id)) keep.push(c);
        // Undone before its delete settled, and the delete went through: add it again.
        else if (c.revive) readd.push(c);
        // Otherwise it never landed (or was lost): the host's board wins.
      }
      if (keep.length !== own.length || keep.some((c, i) => c !== own[i])) setOwnCards(keep);
      for (const c of readd) addCardRef.current?.(c.columnKey, c.text);

      const mine = myVotesRef.current;
      let votes = mine.filter((v) => ids.has(v.cardId));
      const used = Object.prototype.hasOwnProperty.call(snap.votesUsed, selfId)
        ? snap.votesUsed[selfId]
        : 0;
      const confirmed = Math.max(0, used - earlierVotes(ids).length - lingering(ids).length);
      // The host counts more votes than this tab remembers: take-backs it refused, newest first.
      const undone = undoingRef.current.filter((v) => ids.has(v.cardId));
      undoingRef.current = [];
      while (votes.length < confirmed && undone.length > 0) votes = [...votes, undone.pop()!];
      // Fewer than this tab remembers: votes that never landed. A count at the
      // budget may be capped (the host lowered Votes each after they were
      // cast), so the votes on the cards stay this tab's to take back.
      if (votes.length > confirmed && used < snap.votesPerPerson) {
        votes = votes.slice(0, confirmed);
      }
      if (votes.length !== mine.length || votes.some((v, i) => v !== mine[i])) setMyVotes(votes);
    },
    [earlierVotes, lingering, selfId, setDeleting, setMyVotes, setOwnCards]
  );

  /**
   * As many votes as the host's count lacks go to it again, the newest ones.
   * Which it lacks can't be told from a count, and one it was handed without
   * its lock it would count twice, so the rest wait for its next count: a
   * vote it knows changes nothing, and then the ones before go.
   */
  const recast = useCallback(
    (snap: RoomSnapshot) => {
      const there = idsIn(snap);
      const asked = recastRef.current ?? new Set<string>();
      const votes = myVotesRef.current.filter((v) => there.has(v.cardId));
      const mine = votes.length + earlierVotes(there).length + lingering(there).length;
      const used = Object.entries(snap.votesUsed).find(([id]) => id === selfId)?.[1] ?? 0;
      const missing = Math.min(mine, snap.votesPerPerson) - used;
      if (snap.phase !== "vote" || missing <= 0) {
        // A take-back still on its way makes room for one.
        const waits = snap.phase === "vote" && undoingRef.current.length > 0;
        if (!waits) recastRef.current = null;
        return;
      }
      // One over the budget is the last cast: the host won't count it.
      const ask = [...votes]
        .sort((a, b) => a.at - b.at)
        .slice(0, snap.votesPerPerson)
        .filter((v) => !asked.has(v.key))
        .slice(-missing)
        .reverse();
      recastRef.current =
        ask.length > 0 ? new Set([...Array.from(asked), ...ask.map((v) => v.key)]) : null;
      for (const v of ask) sendRef.current?.(voteIntent(v));
      if (ask.length > 0) setPendingVotes(missing);
    },
    [earlierVotes, lingering, selfId]
  );

  /**
   * Votes the last host never heard go to this one. `undone` were taken back:
   * the founder hears that again, and a stand-in counts them until then.
   */
  const castAgain = useCallback(
    (snap: RoomSnapshot, held: readonly HeldVote[], undone: readonly HeldVote[]) => {
      lingeringRef.current = [];
      recastRef.current = null;
      if (snap.phase !== "vote") return [];
      const mine = Object.entries(snap.votesUsed).find(([id]) => id === selfId)?.[1] ?? 0;
      if (snap.hostId !== founderRef.current || snap.founder) {
        const { known, unheard } = countedOf(held, undone, mine, snap.votesPerPerson, snap.cards);
        lingeringRef.current = undone.filter((v) => known.includes(v));
        for (const v of unheard) sendRef.current?.(voteIntent(v));
        setPendingVotes(unheard.length);
        return unheard;
      }
      recastRef.current = new Set();
      if (undone.length === 0) {
        recast(snap);
        return [...held];
      }
      // Its next count says whether it had them, and then what it lacks.
      for (const v of undone) sendRef.current?.(undoIntent(v));
      const after = Math.min(held.length, snap.votesPerPerson);
      setPendingVotes(Math.max(after - mine, -undone.length));
      return [...held];
    },
    [recast, selfId]
  );

  /**
   * The same host, heard again after a gap: a card, a delete, a vote or a
   * take-back from meanwhile may never have arrived, so it is asked again,
   * each as it was, and a host who did get it changes nothing. `knew`: the
   * cards the host had when it was last heard.
   */
  const askAgain = useCallback(
    (snap: RoomSnapshot, knew: ReadonlySet<string>) => {
      // What was taken back meanwhile it counts still, in this one too.
      undoingRef.current = undoingRef.current.map((v) =>
        v.back === snapsRef.current ? { ...v, back: snapsRef.current + 1 } : v
      );
      if (!snap.members.some((m) => m.id === selfId)) {
        // It doesn't see this tab in the room yet: nothing is settled, ask later.
        lastIntentAtRef.current = Date.now();
        return;
      }
      mayHaveMissedRef.current = false;
      const there = idsIn(snap);
      const lacking = ownCardsRef.current.filter(
        (c) => !c.revive && !there.has(c.id) && !knew.has(c.id)
      );
      if (snap.phase === "write") {
        for (const c of lacking) sendRef.current?.(addIntent(c));
        for (const c of deletingRef.current) {
          if (!there.has(c.id)) continue;
          sendRef.current?.({ t: "card:delete", iid: nanoid(12), cardId: c.id, key: c.key });
        }
      } else if (lacking.length > 0 && owedRef.current === null) {
        // The room has moved on: a host who was away still takes them this way.
        handOver(snap.by, lacking);
      }
      if (snap.phase !== "vote") return;
      const used = Object.entries(snap.votesUsed).find(([id]) => id === selfId)?.[1] ?? 0;
      const undone = undoingRef.current.filter((v) => there.has(v.cardId));
      const votes = myVotesRef.current.filter((v) => there.has(v.cardId));
      recastRef.current = new Set();
      if (undone.length === 0) {
        recast(snap);
        return;
      }
      for (const v of undone) sendRef.current?.(undoIntent(v));
      const mine = votes.length + earlierVotes(there).length + lingering(there).length;
      setPendingVotes(Math.max(Math.min(mine, snap.votesPerPerson) - used, -undone.length));
    },
    [earlierVotes, handOver, lingering, recast, selfId]
  );

  /**
   * A host who has this tab's cards again: the founder is back (or this tab
   * stood in, and handed over what it had). What it wrote, deleted and voted
   * under each host is its own again. `knew`: the cards that host had when it
   * was last heard.
   */
  const regain = useCallback(
    (snap: RoomSnapshot, knew: ReadonlySet<string>) => {
      const there = idsIn(snap);
      const stash = stashRef.current;
      const kept = new Set(ownCardsRef.current.map((c) => c.id));
      const deleted = joinHeld(deletingRef.current, stash.deleted).filter((c) => !kept.has(c.id));
      const gone = new Set(deleted.map((c) => c.id));
      const own = joinHeld(ownCardsRef.current, unsharedRef.current, stash.cards)
        .filter((c) => !gone.has(c.id))
        .map((c) => (c.revive ? { ...c, revive: false } : c));
      // The founder had it and doesn't now: taken off the board, not lost.
      const lacking = own.filter((c) => !there.has(c.id) && !knew.has(c.id));
      setOwnCards(own.filter((c) => there.has(c.id) || !knew.has(c.id)));
      setUnshared([]);
      setCardsLost(false);
      const votes = joinVotes(stash.votes, myVotesRef.current).filter((v) => there.has(v.cardId));
      setMyVotes(votes);
      // What it deleted or took back is said again to the founder too, once they are back.
      const byFounder = snap.hostId === founderRef.current;
      const undone = joinVotes(stash.undone, undoingRef.current);
      // A founder who goes on from the last snapshot can't tell whose a vote is.
      const knowsWhose = byFounder && !snap.founder;
      const undoing = knowsWhose
        ? undone.filter((v) => there.has(v.cardId))
        : takenBackSince(there);
      castAgain(snap, votes, undoing);
      stashRef.current = byFounder ? NO_STASH : { ...NO_STASH, deleted: stash.deleted, undone };
      undoingRef.current = knowsWhose ? undoing : [];
      sentCardsRef.current = own.length;
      clearedRef.current = false;
      const again = snap.phase === "write" ? deleted.filter((c) => there.has(c.id)) : [];
      setDeleting(again);
      for (const c of again) {
        sendRef.current?.({ t: "card:delete", iid: nanoid(12), cardId: c.id, key: c.key });
      }
      if (lacking.length > 0 && owedRef.current?.message.to !== snap.by) {
        handOver(snap.by, lacking);
      }
    },
    [castAgain, handOver, setDeleting, setMyVotes, setOwnCards, setUnshared, takenBackSince]
  );

  const applySnapshot = useCallback(
    (snap: RoomSnapshot) => {
      const prev = viewRef.current;
      const before = prev ? prev.board.cards.length + sumCounts(prev.counts) : 0;
      const ownDeletes = deletesSinceSnapRef.current;
      deletesSinceSnapRef.current = 0;
      trustedRef.current = snap.by;
      pendingSnapRef.current = null;
      missingSinceRef.current = null;
      const hidden = cardsHidden(snap);
      const next: RoomView = {
        board: boardFromSnapshot(snap),
        timer: {
          running: snap.timer.running,
          remaining: snap.timer.remaining,
          anchoredAt: Date.now(),
        },
        members: snap.members,
        votesUsed: snap.votesUsed,
        hostId: snap.hostId,
        endsAt: snap.endsAt,
        seq: snap.seq,
        hideWhileWriting: snap.hideWhileWriting,
        counts: hidden ? snap.counts : null,
        ids: hidden ? new Set(snap.ids) : null,
        votesPerPerson: snap.votesPerPerson,
        poll: snap.poll ?? null,
      };
      viewRef.current = next;
      setView(next);
      founderRef.current ??= snap.founder ?? snap.hostId;
      const byFounder = snap.hostId === founderRef.current;
      // A thumb belongs to one vote: a new vote, or none, starts this tab afresh.
      // The founder's own vote may go on once they are back, so a stand-in ends nothing.
      if (myThumbRef.current && myThumbRef.current.pollId !== snap.poll?.id && byFounder) {
        setMyThumb(null);
      }
      setHostId(snap.hostId);
      setHostGone((id) => (id === snap.hostId ? null : id));
      setPendingVotes(0);
      setOtherVersion(false);
      const last = founderViewRef.current;
      if (byFounder) {
        founderViewRef.current = next;
        undoneRef.current = [];
      }
      if (prev && prev.hostId !== snap.hostId) formerHostsRef.current.add(prev.hostId);
      // The host's board holds what it was owed: done.
      const there = idsIn(snap);
      if (
        owedRef.current?.message.to === snap.by &&
        owedRef.current.ids.every((id) => there.has(id))
      )
        dropOwed();
      if (prev && prev.hostId !== snap.hostId && (byFounder || gaveUpRef.current)) {
        const knew = byFounder ? last : null;
        regain(snap, knew?.ids ?? new Set(knew?.board.cards.map((c) => c.id)));
      } else if (prev && prev.hostId !== snap.hostId) {
        if (prev.hostId === founderRef.current) {
          const { known } = countedOf(
            joinVotes(stashRef.current.votes, myVotesRef.current).filter((v) =>
              there.has(v.cardId)
            ),
            takenBackSince(there),
            Object.entries(prev.votesUsed).find(([id]) => id === selfId)?.[1] ?? 0,
            prev.votesPerPerson,
            prev.board.cards
          );
          lastWordRef.current = new Set(known.map((v) => lockOf(v.key)));
        }
        stashAway();
        // A new host knows nothing of who added or voted on what before it.
        // If cards were hidden, it never had them either: keep this tab's
        // text so the person can add those cards again. Nothing to say if
        // nobody had written a card.
        if (prev.counts !== null && snap.phase === "write") {
          const lost = joinHeld(unsharedRef.current, ownCardsRef.current);
          if (hiddenTotal(prev.counts) > 0 || lost.length > 0) {
            setUnshared(lost);
            setCardsLost(true);
          }
        }
        // The rest is on the new host's board, but for what the last one never heard.
        const again =
          prev.counts === null && snap.phase === "write"
            ? ownCardsRef.current.filter((c) => !there.has(c.id))
            : [];
        for (const c of again) sendRef.current?.(addIntent(c));
        setOwnCards(again);
        setDeleting([]);
        // Its count is of all of them, whichever host they were cast under.
        const held = stashRef.current.votes.filter((v) => there.has(v.cardId));
        setMyVotes(castAgain(snap, held, takenBackSince(there)));
        undoingRef.current = [];
        sentCardsRef.current = again.length;
        clearedRef.current = false;
      } else {
        // The count starts over: this host gave the room to the founder, who
        // was gone again before anyone heard them, and has taken it back.
        // Nobody was hosting in between, whatever this tab was told since.
        if (prev && snap.seq <= prev.seq) mayHaveMissedRef.current = true;
        if (mayHaveMissedRef.current) {
          askAgain(snap, prev?.ids ?? new Set(prev?.board.cards.map((c) => c.id)));
        } else if (recastRef.current) recast(snap);
        reconcile(snap, before, ownDeletes);
      }
      if (prev?.hostId !== snap.hostId) mayHaveMissedRef.current = false;
      gaveUpRef.current = false;
      if (snap.phase !== "write") {
        setCardsLost(false);
        if (unsharedRef.current.length > 0) setUnshared([]);
      }
      snapsRef.current += 1;
      setStatus((s) => (s === "connecting" ? "live" : s));
    },
    [
      askAgain,
      castAgain,
      dropOwed,
      recast,
      reconcile,
      regain,
      setDeleting,
      setMyThumb,
      setMyVotes,
      setOwnCards,
      setUnshared,
      selfId,
      stashAway,
      takenBackSince,
    ]
  );

  /**
   * Whether a snapshot from `by` may be applied: the trusted host, and only
   * while it is in presence. Pins the host on first use.
   */
  const trusts = useCallback((by: string): boolean => {
    const members = roomRef.current.members;
    const present = (id: string) => members.some((m) => m.id === id);
    const trusted = trustedRef.current;
    if (trusted === null) return present(by);
    if (by === trusted) return present(by);
    // The founder is back in the room: it is theirs again.
    if (by === founderRef.current) return present(by);
    // The host has gone: accept the member every peer elects without waiting
    // for this client's own migration timer, so everyone converges at once.
    if (!present(trusted) || hostGoneRef.current === trusted) {
      const elected = electNewHost(members, trusted);
      if (elected && elected.id === by) {
        trustedRef.current = by;
        return true;
      }
    }
    return false;
  }, []);

  /**
   * Control messages (end, kick) count only from the trusted host while it is
   * present, or from the founder just back (for a stand-in too).
   */
  const fromPresentHost = useCallback(
    (by: string): boolean =>
      by !== selfId &&
      (by === founderRef.current || (by === trustedRef.current && !isHostRef.current)) &&
      roomRef.current.members.some((m) => m.id === by),
    [selfId]
  );

  /** One request to this host, decided by the reducer against its latest board. */
  const takeIntent = useCallback(
    (raw: unknown) => {
      if (!isHostRef.current || !activeRef.current) return;
      const env = readIntentEnv(raw);
      if (!env || env.by === selfId) return;
      const board = hostedBoard();
      if (!board) return;
      const admitted = new Set<string>();
      for (const m of roomRef.current.members) if (m.id !== selfId) admitted.add(m.id);
      if (env.intent.t === "thumb") {
        // Revision 2: a thumb changes the host's vote, never the board.
        const voted = applyThumb(pollRef.current, env, {
          admitted,
          removed: blockedRef.current,
        });
        if (!voted.ok) return;
        setPoll(voted.poll);
        touch();
        scheduleSnapshot();
        return;
      }
      // Asked again, and counted already: it came with the hand-over.
      if (
        env.intent.t === "vote" &&
        handedLocksRef.current.has(env.intent.lock) &&
        holdsVote(ledgerRef.current, env.by, env.intent.cardId, env.intent.lock)
      ) {
        scheduleSnapshot();
        return;
      }
      const res = applyIntent(board, ledgerRef.current, env, {
        admitted,
        removed: blockedRef.current,
        votesPerPerson: budget(),
      });
      if (!res.ok) {
        // The room may be a phase (or a card) ahead of a founder just back:
        // asked again once the room is handed over.
        if (holdRef.current !== null && heldIntentsRef.current.length < HELD_INTENTS) {
          heldIntentsRef.current.push(raw);
        }
        // Asked again, or refused: the sender goes on from the next count.
        if (env.intent.t === "vote" || env.intent.t === "vote:undo") scheduleSnapshot();
        return;
      }
      setLedger(res.ledger);
      commitPatch(res.patch, res.board);
      touch();
      scheduleSnapshot();
    },
    [budget, commitPatch, hostedBoard, scheduleSnapshot, selfId, setLedger, setPoll, touch]
  );

  /** The founder has the room's cards, or has waited long enough for them. */
  const endHold = useCallback(() => {
    if (holdRef.current !== null) clearInterval(holdRef.current);
    holdRef.current = null;
    const held = heldIntentsRef.current;
    heldIntentsRef.current = [];
    for (const raw of held) {
      const env = readIntentEnv(raw);
      const vote = env?.intent.t === "vote" ? env.intent : null;
      // A vote the stand-in counted came with the hand-over.
      if (env && vote && holdsVote(ledgerRef.current, env.by, vote.cardId, vote.lock)) continue;
      takeIntent(raw);
    }
  }, [takeIntent]);

  /** The room, or some of someone's cards, handed to this host. */
  const takeHandOver = useCallback(
    (raw: unknown) => {
      if (!isHostRef.current || !activeRef.current) return;
      const handed = readHandOver(raw);
      const by = handed?.state.by;
      if (!handed || !by || handed.to !== selfId || by === selfId) return;
      if (blockedRef.current.has(by)) return;
      if (!roomRef.current.members.some((m) => m.id === by)) return;
      // Only a host who was away is handed anything, or a stand-in by the one before it.
      if (role === "host" ? !wasAwayRef.current : !formerHostsRef.current.has(by)) return;
      const board = hostedBoard();
      if (!board) return;
      const waiting = holdRef.current !== null;
      if (role === "host") for (const v of handed.votes) handedLocksRef.current.add(v.lock);
      // A second stand-in went on from the first one's snapshot: only cards are new.
      const { plan, ledger } = planReturn(
        board,
        ledgerRef.current,
        role === "host" ? handed : { ...handed, whole: false },
        { selfId, waiting, counted: countedRef.current }
      );
      // The ledger first: it says which of the new cards this screen hides.
      setLedger(ledger);
      if (role === "host") {
        hostBoardRef.current = applyReturn(board, plan);
        onHostUpdateRef.current?.((prev) => applyReturn(prev, plan));
      } else {
        updateView((v) => ({ ...v, board: applyReturn(v.board, plan) }));
      }
      touch();
      if (waiting && handed.whole) {
        endHold();
        // A warning, so it shows here at once: other toasts wait while a ceremony is on.
        toast.warning("You're hosting again", {
          description: "What the room did while you were away is kept.",
        });
      }
      scheduleSnapshot();
    },
    [endHold, hostedBoard, role, scheduleSnapshot, selfId, setLedger, touch, updateView]
  );

  /** The founder asks for the room back: whoever has it hands it over. */
  const answerFounder = useCallback(
    (raw: unknown) => {
      const by = readAskMessage(raw);
      if (role === "host" || !activeRef.current || by === null || by === selfId) return;
      const { members } = roomRef.current;
      if (by !== founderRef.current || !members.some((m) => m.id === by)) return;
      // Nobody may have been hosting for a moment, whoever hosts next.
      mayHaveMissedRef.current = true;
      if (isHostRef.current) {
        giveUpRoom(by);
        return;
      }
      if (owedRef.current?.message.to === by) {
        // Asked again: the hand-over got lost, and they are listening now.
        owedRef.current.tries = 0;
        sendOwed();
        return;
      }
      // The stand-in has gone too: the next in line hands over what it knows.
      const trusted = trustedRef.current;
      if (trusted === by || trusted === null || members.some((m) => m.id === trusted)) return;
      if (electNewHost(members, by)?.id === selfId) handOver(by, null);
    },
    [giveUpRoom, handOver, role, selfId, sendOwed]
  );

  useEffect(() => {
    const r = roomRef.current;
    const offIntent = r.subscribeToEvent(RETRO_ROOM_EVENTS.intent, takeIntent);
    const offHandOver = r.subscribeToEvent(RETRO_ROOM_EVENTS.handOver, takeHandOver);
    const offBack = r.subscribeToEvent(RETRO_ROOM_EVENTS.back, answerFounder);
    const offWait = r.subscribeToEvent(RETRO_ROOM_EVENTS.wait, (raw) => {
      // The host this tab follows has no board: its page was loaded again.
      const by = readAskMessage(raw);
      if (isHostRef.current || by === null || by !== trustedRef.current) return;
      setHostGone(by);
    });
    const offState = r.subscribeToEvent(RETRO_ROOM_EVENTS.state, (raw) => {
      // The founder's own board is the only truth: inbound state is never applied.
      if (role === "host" || !activeRef.current) return;
      const snap = readRoomSnapshot(raw);
      if (!snap) {
        if (isHostRef.current) return;
        // Refused on its version, once per message: say why the board never comes,
        // while this tab still waits for a host and the sender is in the room.
        const by = otherVersionSender(raw);
        if (
          by !== null &&
          by !== selfId &&
          trustedRef.current === null &&
          roomRef.current.members.some((m) => m.id === by)
        ) {
          setOtherVersion(true);
        }
        return;
      }
      if (snap.by === selfId) return;
      const founder = snap.by === founderRef.current;
      if (isHostRef.current) {
        // A stand-in gives way to the founder, and after a drop of its own to
        // whoever hosts now. Nobody else's state counts.
        const givesWay = founder || Date.now() - backAtRef.current < GIVE_WAY_MS;
        if (!givesWay) return;
        if (roomRef.current.members.some((m) => m.id === snap.by)) giveUpRoom(snap.by);
        else if (founder) pendingSnapRef.current = snap;
        if (isHostRef.current) return;
      } else if (!trusts(snap.by)) {
        if (trustedRef.current === null || founder) pendingSnapRef.current = snap;
        return;
      }
      applySnapshot(snap);
    });
    const offKick = r.subscribeToEvent(RETRO_ROOM_EVENTS.kick, (raw) => {
      if (role === "host" || !activeRef.current) return;
      const msg = readKickMessage(raw);
      if (!msg || msg.id !== selfId || !fromPresentHost(msg.by)) return;
      activeRef.current = false;
      setStatus("kicked");
    });
    const offEnd = r.subscribeToEvent(RETRO_ROOM_EVENTS.end, (raw) => {
      if (role === "host" || !activeRef.current) return;
      const msg = readEndMessage(raw);
      if (!msg || !fromPresentHost(msg.by)) return;
      activeRef.current = false;
      setEndReason("host");
      setStatus("ended");
    });
    return () => {
      offIntent();
      offHandOver();
      offBack();
      offWait();
      offState();
      offKick();
      offEnd();
    };
  }, [
    answerFounder,
    applySnapshot,
    fromPresentHost,
    giveUpRoom,
    role,
    selfId,
    takeHandOver,
    takeIntent,
    trusts,
  ]);

  // A first snapshot (or the first of a founder who is back) that beat the
  // sender's presence entry: apply it once it shows up.
  useEffect(() => {
    const pending = pendingSnapRef.current;
    if (!pending || role === "host") return;
    if (trustedRef.current !== null && pending.by !== founderRef.current) return;
    if (!room.members.some((m) => m.id === pending.by)) return;
    if (isHostRef.current) giveUpRoom(pending.by);
    applySnapshot(pending);
  }, [room.members, role, applySnapshot, giveUpRoom]);

  // The connection went, or is back. Someone may have hosted meanwhile, so the
  // founder asks for the room and waits a moment before sending its own board.
  // (Before the effects below, which would send it at once.)
  useEffect(() => {
    if (!active) return;
    if (!room.isConnected) {
      if (wasLiveRef.current) downRef.current = true;
      // How long the host has been away can't be told from in here.
      missingSinceRef.current = null;
      return;
    }
    wasLiveRef.current = true;
    if (!downRef.current) return;
    downRef.current = false;
    backAtRef.current = Date.now();
    mayHaveMissedRef.current = true;
    if (role !== "host") return;
    wasAwayRef.current = true;
    countedRef.current = new Set();
    const ask = () =>
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.back, {
        v: RETRO_ROOM_PROTOCOL_VERSION,
        by: selfId,
      });
    let asks = 1;
    holdRef.current = setInterval(() => {
      if (asks < BACK_ASKS) {
        asks += 1;
        ask();
        return;
      }
      endHold();
      scheduleSnapshot();
    }, BACK_ASK_MS);
    ask();
    return () => {
      if (holdRef.current !== null) clearInterval(holdRef.current);
      holdRef.current = null;
    };
  }, [active, room.isConnected, role, selfId, endHold, scheduleSnapshot]);

  // No board yet. Everyone else hears it, and if this tab is the host they
  // follow (its page was loaded again, from the link), someone takes over.
  const waiting = role === "participant" && status === "connecting" && room.isConnected;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => {
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.wait, {
        v: RETRO_ROOM_PROTOCOL_VERSION,
        by: selfId,
      });
    }, WAIT_ASK_MS);
    return () => clearInterval(id);
  }, [waiting, selfId]);

  // ── Status from the channel ──────────────────────────────────────

  useEffect(() => {
    if (room.roomFull && active) {
      activeRef.current = false;
      setStatus("full");
    }
  }, [room.roomFull, active]);

  useEffect(() => {
    if (active && room.isLocalOnly) {
      activeRef.current = false;
      setStatus("unavailable");
    }
  }, [active, room.isLocalOnly]);

  useEffect(() => {
    if (role === "host" && room.isConnected) {
      setStatus((s) => (s === "connecting" ? "live" : s));
    }
  }, [role, room.isConnected]);

  // ── Host: send on change, on join, and as a keepalive ────────────

  const liveBoard =
    role === "host" ? (opts.hostBoard ?? null) : promoted ? (view?.board ?? null) : null;
  const signature = useMemo(
    () => (liveBoard ? roomSignature(liveBoard, hide) : ""),
    [liveBoard, hide]
  );

  useEffect(() => {
    if (!isHost || !active || !signature) return;
    touch();
    scheduleSnapshot();
  }, [signature, isHost, active, touch, scheduleSnapshot]);

  // Cards that leave the board (deleted, cleared) can't lend their ids to a new card:
  // an Undo on this side could bring them back. The members' votes on them are
  // free to use again, and spent again on that Undo. A board this host's own change
  // empties (Clear Board) gives everyone their votes and card allowance back;
  // one the members' own deletes empty doesn't.
  useEffect(() => {
    if (!isHost || !liveBoard) {
      boardIdsRef.current = null;
      intentDeletedRef.current = new Set();
      freedRef.current = [];
      return;
    }
    const ids = new Set(liveBoard.cards.map((c) => c.id));
    const byIntent = intentDeletedRef.current;
    // Keep the members' deletes still to land (their card is still here); drop the rest.
    intentDeletedRef.current = new Set(Array.from(byIntent).filter((id) => ids.has(id)));
    const before = boardIdsRef.current;
    boardIdsRef.current = ids;
    if (!before) return;
    const back = freedRef.current.filter((f) => f.ids.some((id) => ids.has(id)));
    if (back.length > 0) {
      freedRef.current = freedRef.current.filter((f) => !back.includes(f));
      setLedger(back.reduce((ledger, f) => spendVotes(ledger, f.freed), ledgerRef.current));
    }
    const gone: string[] = [];
    before.forEach((id) => {
      if (!ids.has(id)) gone.push(id);
    });
    if (gone.length === 0) return;
    const retired = retireIds(ledgerRef.current, gone);
    if (ids.size === 0 && gone.some((id) => !byIntent.has(id))) {
      freedRef.current = [];
      setLedger(resetAllowances(retired));
    } else {
      const left = liveBoard.cards.reduce((n, c) => n + voteCount(c.votes), 0);
      const { ledger, freed } = freeVotes(retired, gone, left);
      if (ledger === retired) ledgerRef.current = retired;
      else {
        freedRef.current = [...freedRef.current, { ids: gone, freed }];
        setLedger(ledger);
      }
    }
  }, [isHost, liveBoard, setLedger]);

  useEffect(() => {
    if (!isHost || !active || !room.isConnected) return;
    const ids = new Set(room.members.map((m) => m.id));
    let joined = false;
    ids.forEach((id) => {
      if (!seenMembersRef.current.has(id)) joined = true;
    });
    const left = Array.from(seenMembersRef.current).some((id) => !ids.has(id));
    seenMembersRef.current = ids;
    if (joined || left) touch();
    // Someone who left an open vote takes their thumb with them: the totals
    // count who's here. A closed vote keeps the totals it showed (thumbs.ts).
    const poll = pollRef.current;
    if (left && poll) {
      const next = withoutVoters(poll, (id) => !ids.has(id));
      if (next !== poll) {
        setPoll(next);
        scheduleSnapshot();
      }
    }
    if (joined) scheduleSnapshot();
  }, [room.members, room.isConnected, isHost, active, touch, scheduleSnapshot, setPoll]);

  useEffect(() => {
    if (!isHost || !active || !room.isConnected) return;
    scheduleSnapshot();
    const id = setInterval(sendSnapshot, VISITOR_LIMITS.keepaliveMs);
    return () => clearInterval(id);
  }, [isHost, active, room.isConnected, scheduleSnapshot, sendSnapshot]);

  // ── Host: idle prompt, then end ──────────────────────────────────

  useEffect(() => {
    if (!isHost || !active) return;
    const id = setInterval(() => {
      if (Date.now() - lastActivityRef.current >= VISITOR_LIMITS.idleMs) setIdlePrompt(true);
    }, IDLE_CHECK_MS);
    return () => clearInterval(id);
  }, [isHost, active]);

  useEffect(() => {
    if (!idlePrompt || !isHost || !active) return;
    const t = setTimeout(() => end("idle"), IDLE_GRACE_MS);
    return () => clearTimeout(t);
  }, [idlePrompt, isHost, active, end]);

  // ── Everyone: the hard TTL ───────────────────────────────────────

  const viewEndsAt = view?.endsAt ?? null;
  useEffect(() => {
    if (!active) return;
    const ownLimit = mountedAtRef.current + VISITOR_LIMITS.hardTtlMs;
    const deadline = isHost
      ? Math.min(endsAtRef.current, role === "host" ? Infinity : ownLimit)
      : Math.min(ownLimit, viewEndsAt ?? Infinity);
    const t = setTimeout(
      () => {
        if (isHostRef.current) {
          end("expired");
        } else {
          activeRef.current = false;
          setEndReason("expired");
          setStatus("expired");
        }
      },
      Math.max(0, deadline - Date.now())
    );
    return () => clearTimeout(t);
  }, [active, isHost, role, viewEndsAt, end]);

  // ── Participant: host migration ──────────────────────────────────

  useEffect(() => {
    if (isHost || !active || !room.isConnected) return;
    const trusted = trustedRef.current;
    if (!trusted || room.members.length === 0) return;
    const missing = (members: readonly PresenceMember[]) =>
      hostGone === trusted || !members.some((m) => m.id === trusted);
    if (!missing(room.members)) {
      missingSinceRef.current = null;
      return;
    }
    if (missingSinceRef.current === null) missingSinceRef.current = Date.now();
    mayHaveMissedRef.current = true;
    const wait = Math.max(0, HOST_MIGRATION_DELAY_MS - (Date.now() - missingSinceRef.current));
    const t = setTimeout(() => {
      const members = roomRef.current.members;
      if (trustedRef.current !== trusted || !missing(members)) return;
      if (!hostMissingLongEnough(missingSinceRef.current, Date.now())) return;
      const next = electNewHost(members, trusted);
      if (!next) return;
      missingSinceRef.current = null;
      trustedRef.current = next.id;
      setHostId(next.id);
      if (next.id !== selfId) return;
      // Elected: continue from the last snapshot, in memory only.
      const v = viewRef.current;
      if (!v) return;
      formerHostsRef.current.add(trusted);
      stashAway();
      // Cards an earlier host took with it, not added again yet, are its own too.
      const own = joinHeld(ownCardsRef.current, unsharedRef.current);
      stashRef.current = { ...stashRef.current, cards: joinHeld(own, stashRef.current.cards) };
      // The old host hid the cards and took them with it: start again from this tab's own.
      const lost = v.counts !== null;
      // Others wrote cards, now gone, if the old host held more than this tab's own.
      const counted = [...own, ...deletingRef.current].filter(
        (c) => v.ids?.has(c.id) ?? false
      ).length;
      const othersLost = lost && hiddenTotal(v.counts) > counted;
      let board = v.board;
      if (lost) {
        const keys = new Set(board.format.columns.map((c) => c.key));
        board = {
          ...board,
          cards: own
            .filter((c) => keys.has(c.columnKey))
            .slice(0, BOARD_CARD_CAP)
            .map(ownToCard),
        };
      } else if (deletingRef.current.length > 0) {
        // Its own deletes still on their way: this board is the one that counts now.
        const gone = new Set(deletingRef.current.map((c) => c.id));
        board = {
          ...board,
          cards: board.cards
            .filter((c) => !gone.has(c.id))
            .map((c) =>
              c.groupedWith !== null && gone.has(c.groupedWith) ? { ...c, groupedWith: null } : c
            ),
        };
      }
      // Its own cards and votes stay its own; nobody else's are known.
      const onBoard = new Set(board.cards.map((c) => c.id));
      const ownerOf: Record<string, string> = {};
      let mine = 0;
      for (const c of own) {
        if (!onBoard.has(c.id)) continue;
        ownerOf[c.id] = selfId;
        mine += 1;
      }
      // Its own votes keep their locks: lost cards took everyone's votes with them.
      const myLocks = new Map<string, string[]>();
      const votes = lost ? [] : myVotesRef.current.filter((mv) => onBoard.has(mv.cardId));
      const counts = Object.entries(v.votesUsed).find(([id]) => id === selfId)?.[1] ?? 0;
      const cast = [...(lost ? [] : earlierVotes(onBoard)), ...votes];
      // Its own take-backs still on their way: this board counts those votes.
      const undoing = lost ? [] : takenBackSince(onBoard);
      const { known, unheard: late } = countedOf(
        cast,
        undoing,
        counts,
        v.votesPerPerson,
        v.board.cards
      );
      const undone = undoing.filter((mv) => known.includes(mv));
      if (!lost) {
        for (const mv of [...votes, ...undone]) {
          if (late.includes(mv)) continue;
          myLocks.set(mv.cardId, [...(myLocks.get(mv.cardId) ?? []), lockOf(mv.key)]);
        }
        if (v.hostId === founderRef.current) {
          lastWordRef.current = new Set(known.map((mv) => lockOf(mv.key)));
        }
        // Taken back on this board, below.
        const back = new Set(undone.map((mv) => mv.key));
        const said = stashRef.current.undone.filter((mv) => !back.has(mv.key));
        stashRef.current = { ...stashRef.current, undone: said };
        undone.forEach(takenBackHere);
      }
      const seeded = retireIds(
        createIntentLedger({
          // Lost cards took their votes with them: everyone's come back.
          votesUsed: lost ? {} : v.votesUsed,
          votesPerPerson: v.votesPerPerson,
        }),
        // What this tab deleted stays deleted, also when an earlier stand-in still has it.
        stashRef.current.deleted.map((c) => c.id).filter((id) => !onBoard.has(id))
      );
      let ledger: IntentLedger = {
        ...seeded,
        ownerOf,
        cardsBy: mine > 0 ? { [selfId]: mine } : {},
        voteLocks: myLocks.size > 0 ? { [selfId]: Object.fromEntries(myLocks) } : {},
      };
      // It gave the room up, and that host has said nothing since: still the
      // same board, and it knows whose the votes on it are.
      const before = gaveUpRef.current && !lost ? gaveUpLedgerRef.current : null;
      if (before) ledger = before;
      // What the old host never heard from this tab: now its own to take.
      const mineLate = [
        ...own.filter((c) => !lost && !onBoard.has(c.id)).map(addIntent),
        ...undone.map(undoIntent),
        ...late.map(voteIntent),
      ];
      for (const intent of mineLate) {
        const env: IntentEnv = { v: RETRO_ROOM_PROTOCOL_VERSION, by: selfId, intent };
        const res = applyIntent(board, ledger, env, {
          admitted: new Set([selfId]),
          removed: new Set(),
          votesPerPerson: v.votesPerPerson,
          local: true,
        });
        if (res.ok) ({ board, ledger } = res);
      }
      // It hosted before, and the last host never got all of what it handed over.
      const owed = owedRef.current?.message;
      dropOwed();
      if (owed) {
        const back = planReturn(
          board,
          ledger,
          { ...owed, whole: false },
          {
            selfId,
            waiting: false,
            counted: new Set(),
          }
        );
        board = applyReturn(board, back.plan);
        ledger = back.ledger;
      }
      setLedger(ledger);
      endsAtRef.current = v.endsAt;
      seqRef.current = v.seq;
      blockedRef.current = new Set();
      isHostRef.current = true;
      hideRef.current = v.hideWhileWriting;
      setHide(v.hideWhileWriting);
      // The old host's thumbs vote went with it: nobody's thumb is known here.
      setPoll(null);
      backAtRef.current = 0;
      gaveUpRef.current = false;
      updateView((cur) => ({ ...cur, board, hostId: selfId, counts: null, ids: null, poll: null }));
      setOwnCards([]);
      setDeleting([]);
      setUnshared([]);
      setMyVotes([]);
      undoingRef.current = [];
      lingeringRef.current = [];
      setPendingVotes(0);
      if (othersLost) setCardsLost(true);
      setPromoted(true);
      lastActivityRef.current = Date.now();
    }, wait);
    return () => clearTimeout(t);
  }, [
    room.members,
    room.isConnected,
    hostGone,
    isHost,
    active,
    selfId,
    dropOwed,
    earlierVotes,
    setDeleting,
    setLedger,
    setMyVotes,
    setOwnCards,
    setPoll,
    setUnshared,
    stashAway,
    takenBackHere,
    takenBackSince,
    updateView,
  ]);

  // ── Actions ──────────────────────────────────────────────────────

  /**
   * The promoted host runs its own intents through the same reducer, as its
   * own (`local`): no key is asked for, and the channel's handler drops any
   * message that claims to come from this tab.
   */
  const applyOwn = useCallback(
    (intent: RetroIntent) => {
      const board = hostedBoard();
      if (!board) return { ok: false as const, reason: "bad-shape" as IntentRejection };
      const env: IntentEnv = { v: RETRO_ROOM_PROTOCOL_VERSION, by: selfId, intent };
      const res = applyIntent(board, ledgerRef.current, env, {
        admitted: new Set([selfId]),
        removed: new Set(),
        votesPerPerson: budget(),
        local: true,
      });
      if (res.ok) {
        setLedger(res.ledger);
        commitPatch(res.patch, res.board);
        touch();
        scheduleSnapshot();
      }
      return res;
    },
    [budget, commitPatch, hostedBoard, scheduleSnapshot, selfId, setLedger, touch]
  );

  /** A participant's request to the host. */
  const send = useCallback(
    (intent: RetroIntent) => {
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.intent, {
        v: RETRO_ROOM_PROTOCOL_VERSION,
        by: selfId,
        intent,
      });
      lastIntentAtRef.current = Date.now();
    },
    [selfId]
  );

  sendRef.current = send;

  /** The participant's view, if it may act in `phase` (has a seat). */
  const seatedView = useCallback(
    (phase: BoardPhase): RoomView | null => {
      const v = viewRef.current;
      if (!v || v.board.phase !== phase) return null;
      return v.members.some((m) => m.id === selfId) ? v : null;
    },
    [selfId]
  );

  const addHeld = useCallback(
    (columnKey: string, text: string, again: HeldCard | null): AddCardResult => {
      if (!activeRef.current) return "closed";
      // The person's own words: hidden direction marks (common in copied Arabic)
      // are taken out, not refused.
      const clean = shareableText(text, VISITOR_LIMITS.maxTextChars);
      if (clean === "") return "bad-text";
      // The request's id becomes the card's id: this tab's handle on its own card.
      // The key stays here; its lock goes with the card, so only this tab can delete it.
      // A card added again keeps both: a host who still has it knows it's the same one.
      const card: HeldCard = {
        id: again?.id ?? nanoid(12),
        columnKey,
        text: clean,
        key: again?.key ?? newKey(),
      };
      const intent = addIntent(card);
      if (isHostRef.current) {
        const res = applyOwn(intent);
        if (!res.ok) return rejectionToResult(res.reason);
        stashRef.current = { ...stashRef.current, cards: [...stashRef.current.cards, card] };
        return "added";
      }
      const v = viewRef.current;
      if (!v) return "closed";
      if (!v.members.some((m) => m.id === selfId)) return "not-admitted";
      if (v.board.phase !== "write") return "wrong-phase";
      if (sentCardsRef.current >= MEMBER_CARD_CAP) return "member-cap";
      if (v.board.cards.length + sumCounts(v.counts) >= BOARD_CARD_CAP) return "board-full";
      send(intent);
      sentCardsRef.current += 1;
      setOwnCards([...ownCardsRef.current, card]);
      return "sent";
    },
    [applyOwn, selfId, send, setOwnCards]
  );
  const addCard = useCallback(
    (columnKey: string, text: string) => addHeld(columnKey, text, null),
    [addHeld]
  );

  addCardRef.current = addCard;

  const addAgain = useCallback(
    (id: string): AddCardResult => {
      const c = unsharedRef.current.find((u) => u.id === id);
      if (!c) return "closed";
      const res = addHeld(c.columnKey, c.text, c);
      if (res === "sent" || res === "added") {
        setUnshared(unsharedRef.current.filter((u) => u.id !== id));
      }
      return res;
    },
    [addHeld, setUnshared]
  );

  const deleteCard = useCallback(
    (cardId: string): boolean => {
      if (!activeRef.current || role === "host") return false;
      // Under a stand-in: the founder may have the card as well, and hears of it once back.
      const forFounder = (c: HeldCard) => {
        if (trustedRef.current === founderRef.current) return;
        const { cards, deleted } = stashRef.current;
        stashRef.current = {
          ...stashRef.current,
          cards: cards.filter((x) => x.id !== c.id),
          deleted: joinHeld([c], deleted),
        };
      };
      if (isHostRef.current) {
        const held = stashRef.current.cards.find((c) => c.id === cardId);
        const { ok } = applyOwn({ t: "card:delete", iid: nanoid(12), cardId, key: newKey() });
        if (ok && held) forFounder(held);
        return ok;
      }
      if (!seatedView("write")) return false;
      const own = ownCardsRef.current.find((c) => c.id === cardId);
      if (!own) return false;
      forFounder(own);
      send({ t: "card:delete", iid: nanoid(12), cardId, key: own.key });
      deletesSinceSnapRef.current += 1;
      // Off the screen at once, but kept until a settled snapshot shows how the delete went.
      setOwnCards(ownCardsRef.current.filter((c) => c.id !== cardId));
      setDeleting([...deletingRef.current, { ...own, revive: false }]);
      return true;
    },
    [applyOwn, role, seatedView, send, setDeleting, setOwnCards]
  );

  const undoDelete = useCallback(
    (card: OwnCard): AddCardResult => {
      if (!activeRef.current) return "closed";
      const pending = deletingRef.current.find((c) => c.id === card.id);
      if (pending) {
        // Not settled yet: back on the screen now, and added again only if the delete went through.
        setDeleting(deletingRef.current.filter((c) => c.id !== card.id));
        setOwnCards([...ownCardsRef.current, { ...pending, revive: true }]);
        return "sent";
      }
      // The host refused the delete, and the card is back already.
      if (ownCardsRef.current.some((c) => c.id === card.id)) return "sent";
      return addCard(card.columnKey, card.text);
    },
    [addCard, setDeleting, setOwnCards]
  );

  const vote = useCallback(
    (cardId: string): boolean => {
      if (!activeRef.current) return false;
      const held: HeldVote = { cardId, key: newKey(), iid: nanoid(12), at: Date.now() };
      const intent = voteIntent(held);
      if (isHostRef.current) {
        const { ok } = applyOwn(intent);
        const { votes } = stashRef.current;
        if (ok && role !== "host") {
          stashRef.current = { ...stashRef.current, votes: [...votes, held] };
        }
        return ok;
      }
      const v = seatedView("vote");
      if (!v || !v.board.cards.some((c) => c.id === cardId)) return false;
      const used = (v.votesUsed[selfId] ?? 0) + pendingVotes;
      if (used >= v.votesPerPerson) return false;
      // Cast a moment ago: a count that came since may not have them yet.
      const there = new Set(v.board.cards.map((c) => c.id));
      const cast = myVotesRef.current.filter((mv) => there.has(mv.cardId)).length;
      const mine = cast + earlierVotes(there).length + lingering(there).length;
      if (mine >= v.votesPerPerson && Date.now() - lastIntentAtRef.current < SETTLE_MS) {
        return false;
      }
      send(intent);
      setMyVotes([...myVotesRef.current, held]);
      setPendingVotes((n) => n + 1);
      return true;
    },
    [applyOwn, earlierVotes, lingering, pendingVotes, role, seatedView, selfId, send, setMyVotes]
  );

  const unvote = useCallback(
    (cardId: string): boolean => {
      if (!activeRef.current || role === "host") return false;
      if (isHostRef.current) {
        const mine = Object.entries(ledgerRef.current.voteLocks).find(([id]) => id === selfId)?.[1];
        const lock = Object.entries(mine ?? {})
          .find(([id]) => id === cardId)?.[1]
          .at(-1);
        const { ok } = applyOwn({ t: "vote:undo", iid: nanoid(12), cardId, key: newKey() });
        const held = stashRef.current.votes.find((mv) => lockOf(mv.key) === lock);
        if (ok && held) {
          const votes = stashRef.current.votes.filter((mv) => mv !== held);
          stashRef.current = { ...stashRef.current, votes };
          takenBackHere(held);
        }
        return ok;
      }
      if (!seatedView("vote")) return false;
      const list = myVotesRef.current;
      let at = -1;
      for (let i = list.length - 1; i >= 0 && at < 0; i--) if (list[i].cardId === cardId) at = i;
      if (at < 0) return false;
      send(undoIntent(list[at]));
      // Kept aside until a settled snapshot shows the host took it back.
      const back: HeldVote = { ...list[at], back: snapsRef.current };
      undoingRef.current = [...undoingRef.current, back];
      const { votes, undone } = stashRef.current;
      stashRef.current = {
        ...stashRef.current,
        votes: votes.filter((v) => v !== list[at]),
        // Under a stand-in: the founder may count it as well.
        undone: trustedRef.current === founderRef.current ? undone : [...undone, back],
      };
      setMyVotes([...list.slice(0, at), ...list.slice(at + 1)]);
      setPendingVotes((n) => n - 1);
      return true;
    },
    [applyOwn, role, seatedView, selfId, send, setMyVotes, takenBackHere]
  );

  const setHideWhileWriting = useCallback(
    (on: boolean) => {
      if (!isHostRef.current || !activeRef.current) return;
      hideRef.current = on;
      setHide(on);
      touch();
    },
    [touch]
  );

  const kick = useCallback(
    (id: string) => {
      if (!isHostRef.current || !activeRef.current || id === selfId) return;
      blockedRef.current.add(id);
      setRemovedVersion((n) => n + 1);
      roomRef.current.broadcast(RETRO_ROOM_EVENTS.kick, { by: selfId, id });
      // A removed member's thumb no longer counts while the vote is open.
      if (pollRef.current) setPoll(withoutVoters(pollRef.current, (m) => m === id));
      scheduleSnapshot();
    },
    [scheduleSnapshot, selfId, setPoll]
  );

  // ── The thumbs vote (revision 2) ─────────────────────────────────

  const thumb = useCallback(
    (choice: ThumbChoice): boolean => {
      if (!activeRef.current || isHostRef.current) return false;
      const v = viewRef.current;
      const poll = v?.poll;
      if (!v || !poll || !poll.open || !v.members.some((m) => m.id === selfId)) return false;
      const mine = myThumbRef.current?.pollId === poll.id ? myThumbRef.current : null;
      if (mine?.choice === choice) return true;
      // A change proves it's this tab's thumb with the key behind the first lock.
      const key = newKey();
      send({
        t: "thumb",
        iid: nanoid(12),
        pollId: poll.id,
        choice,
        lock: lockOf(key),
        ...(mine ? { key: mine.key } : {}),
      });
      setMyThumb({ pollId: poll.id, choice, key });
      return true;
    },
    [selfId, send, setMyThumb]
  );

  const openPoll = useCallback(
    (topic: string) => {
      if (!isHostRef.current || !activeRef.current) return;
      setPoll(openThumbPoll(nanoid(10), topic));
      touch();
      scheduleSnapshot();
    },
    [scheduleSnapshot, setPoll, touch]
  );

  const closePoll = useCallback(() => {
    if (!isHostRef.current || !pollRef.current?.open) return;
    setPoll(closeThumbPoll(pollRef.current));
    touch();
    scheduleSnapshot();
  }, [scheduleSnapshot, setPoll, touch]);

  const clearPoll = useCallback(() => {
    if (!isHostRef.current || !pollRef.current) return;
    setPoll(null);
    scheduleSnapshot();
  }, [scheduleSnapshot, setPoll]);

  const thumbs = useMemo((): RetroThumbsHost => {
    const p = pollRef.current;
    let view: ThumbPollView | null = null;
    if (p) {
      const t = thumbTally(p);
      // Closed with too few voters: the count only, as the room gets it.
      view =
        p.open || thumbsTotalsShown(t.voters)
          ? { id: p.id, topic: p.topic, open: p.open, ...t }
          : { id: p.id, topic: p.topic, open: false, voters: t.voters };
    }
    return { poll: view, open: openPoll, close: closePoll, clear: clearPoll };
    // `pollVersion` stands for the poll, which lives in a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollVersion, openPoll, closePoll, clearPoll]);

  const leave = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    setStatus("left");
  }, []);

  const keepOpen = useCallback(() => touch(), [touch]);

  const setPhase = useCallback(
    (phase: BoardPhase) => {
      if (role === "host" || !isHostRef.current) return;
      updateView((v) => ({ ...v, board: { ...v.board, phase } }));
      if (phase !== "write") setCardsLost(false);
      touch();
    },
    [role, touch, updateView]
  );

  const toggleTimer = useCallback(() => {
    if (role === "host" || !isHostRef.current) return;
    updateView((v) => {
      const now = Date.now();
      const remaining = timerRemaining(v.timer, now);
      const running = !v.timer.running && remaining > 0;
      return {
        ...v,
        timer: { running, remaining, anchoredAt: now },
        board: { ...v.board, timerRunning: running, timerSeconds: remaining },
      };
    });
    touch();
  }, [role, touch, updateView]);

  const setTimerSeconds = useCallback(
    (seconds: number) => {
      if (role === "host" || !isHostRef.current) return;
      const s = Math.max(0, Math.min(24 * 60 * 60, Math.round(seconds)));
      updateView((v) => ({
        ...v,
        timer: { running: false, remaining: s, anchoredAt: Date.now() },
        board: { ...v.board, timerRunning: false, timerSeconds: s },
      }));
      touch();
    },
    [role, touch, updateView]
  );

  const editCard = useCallback(
    (cardId: string, text: string): boolean => {
      if (role === "host" || !isHostRef.current || !activeRef.current) return false;
      const clean = shareableText(text, VISITOR_LIMITS.maxTextChars);
      if (clean === "") return false;
      if (!viewRef.current?.board.cards.some((c) => c.id === cardId)) return false;
      updateView((v) => ({
        ...v,
        board: {
          ...v.board,
          cards: v.board.cards.map((c) => (c.id === cardId ? { ...c, text: clean } : c)),
        },
      }));
      touch();
      return true;
    },
    [role, touch, updateView]
  );

  // ── Result ───────────────────────────────────────────────────────

  const board = role === "host" ? (opts.hostBoard ?? null) : (view?.board ?? null);
  const livePhase = liveBoard?.phase ?? null;

  // The others' cards a host's screen hides: the room's own record of who added what.
  const hiddenIds = useMemo((): ReadonlySet<string> | null => {
    if (!isHost || !hide || livePhase !== "write") return null;
    const ids = new Set<string>();
    for (const [cardId, owner] of Object.entries(ledgerRef.current.ownerOf)) {
      if (owner !== selfId) ids.add(cardId);
    }
    return ids;
    // `ledgerVersion` stands for the ledger, which lives in a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, hide, livePhase, ledgerVersion, selfId]);

  const hidesCard = useMemo(
    () =>
      isHost && hide
        ? (cardId: string): boolean => {
            const owner = ownerOfCard(ledgerRef.current, cardId);
            return owner !== null && owner !== selfId;
          }
        : null,
    [isHost, hide, selfId]
  );

  const shown = useMemo((): {
    cards: RetroCard[] | null;
    counts: Record<string, number> | null;
  } => {
    if (isHost) {
      if (!liveBoard) return { cards: null, counts: null };
      const h = hideCards(liveBoard.cards, hiddenIds);
      return { cards: h.shown, counts: h.hiddenCounts };
    }
    if (!view) return { cards: null, counts: null };
    if (view.counts === null) return { cards: view.board.cards, counts: null };
    // Cards are hidden: this tab's own, and a count of the rest per column.
    const keys = view.board.format.columns.map((c) => c.key);
    const cards = ownCards.filter((c) => keys.includes(c.columnKey)).map(ownToCard);
    // The host counts this tab's cards it has (by id), deleted ones still on their way included.
    const counted = [...ownCards, ...deleting].filter((c) => view.ids?.has(c.id) ?? false);
    const counts: Record<string, number> = {};
    for (const key of keys) {
      const all = Object.prototype.hasOwnProperty.call(view.counts, key) ? view.counts[key] : 0;
      const mine = counted.filter((c) => c.columnKey === key).length;
      counts[key] = Math.max(0, all - mine);
    }
    return { cards, counts };
  }, [deleting, hiddenIds, isHost, liveBoard, ownCards, view]);

  const ownIds = useMemo((): ReadonlySet<string> => {
    if (role === "host") return NO_IDS;
    if (promoted) {
      const ids = new Set<string>();
      for (const [cardId, owner] of Object.entries(ledgerRef.current.ownerOf)) {
        if (owner === selfId) ids.add(cardId);
      }
      return ids;
    }
    return new Set(ownCards.map((c) => c.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, promoted, ownCards, ledgerVersion, selfId]);

  const myVotes = useMemo((): Readonly<Record<string, number>> => {
    if (role === "host") return {};
    if (promoted) {
      const all = ledgerRef.current.voteLocks;
      if (!Object.prototype.hasOwnProperty.call(all, selfId)) return {};
      return Object.fromEntries(
        Object.entries(all[selfId]).map(([cardId, locks]) => [cardId, locks.length])
      );
    }
    return countVotes(myVoteList.map((mv) => mv.cardId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, promoted, myVoteList, ledgerVersion, selfId]);

  const votesPerPerson =
    role === "host" ? retroVotes(opts.hostBoard) : (view?.votesPerPerson ?? DEFAULT_RETRO_VOTES);
  const usedVotes = isHost
    ? (ledgerRef.current.votesUsed[selfId] ?? 0)
    : Math.max(0, (view?.votesUsed[selfId] ?? 0) + pendingVotes);
  const hostName =
    hostId === selfId
      ? identity.name
      : (view?.members.find((m) => m.id === hostId)?.name ??
        room.members.find((m) => m.id === hostId)?.name ??
        null);
  // `removedVersion` re-renders the member list after a kick.
  const removedIds = useMemo(
    () => new Set(blockedRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [removedVersion, promoted]
  );

  return {
    status,
    endReason,
    isHost,
    promoted,
    selfId,
    hostId,
    hostName,
    founderHosts: hostId !== null && hostId === founderRef.current,
    board,
    shownCards: shown.cards,
    hiddenCounts: shown.counts,
    hiddenIds,
    hidesCard,
    hideWhileWriting: isHost ? hide : (view?.hideWhileWriting ?? true),
    ownIds,
    myVotes,
    cardsLost,
    unsharedCards,
    otherVersion,
    timer: role === "host" ? null : (view?.timer ?? null),
    members: room.members,
    removedIds,
    admitted: isHost || (view?.members.some((m) => m.id === selfId) ?? false),
    votesPerPerson,
    votesLeft: Math.max(0, votesPerPerson - usedVotes),
    endsAt: isHost ? endsAtRef.current : (view?.endsAt ?? null),
    idlePrompt,
    addCard,
    addAgain,
    deleteCard,
    undoDelete,
    vote,
    unvote,
    setHideWhileWriting,
    kick,
    end,
    keepOpen,
    leave,
    setPhase,
    toggleTimer,
    setTimerSeconds,
    editCard,
    extras: {
      tool: "retro",
      code,
      role: isHost ? "host" : "participant",
      selfId,
      hostId,
      live: active,
      channel: room,
      signer: null,
      blocked: (id) => blockedRef.current.has(id),
    },
    poll: isHost ? (pollRef.current ? toRoomPoll(pollRef.current) : null) : (view?.poll ?? null),
    myThumb:
      !isHost && view?.poll && myThumbState?.pollId === view.poll.id ? myThumbState.choice : null,
    thumb,
    thumbs,
  };
}
