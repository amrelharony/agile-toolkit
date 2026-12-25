/**
 * Retro visitor room: the person who started the room comes back to it.
 *
 * While their connection was down someone else hosted (`use-retro-room.ts`),
 * so there are two boards, and both may have moved on. Whoever hosted
 * meanwhile hands the room over (`HandOver`), and these pure functions put it
 * into the returning host's own board, the one saved in their browser:
 *  - a card either board has is kept, unless this host deleted it;
 *  - votes cast meanwhile are added to the ones the board had;
 *  - a card's text changes only if this host didn't change it too;
 *  - the room's phase goes on, unless this host moved it meanwhile: then the
 *    later of the two;
 *  - the countdown is this host's own, which may be a new one, unless whoever
 *    hosted meanwhile changed theirs.
 *
 * A hand-over says who sent which card and vote, with their locks, so the
 * returning host can hide the others' cards and everyone can still take back
 * what is theirs. The requests themselves said the same to every peer
 * (protocol.ts), and no tab shows it.
 *
 * Every inbound hand-over is untrusted: `readHandOver` checks shape and size,
 * and the hook decides who may send one.
 */

import { isWithinJsonSize } from "@/lib/realtime/sanitize";
import { VISITOR_LIMITS, isVisitorMemberId } from "@/lib/realtime/visitor-rooms";
import { withTimerRunning, withTimerStopped } from "@/lib/retro/board-timer";
import { PHASES, type BoardPhase, type BoardState, type RetroCard } from "../types";
import type { IntentLedger } from "./intents";
import {
  BOARD_CARD_CAP,
  MAX_VOTES_PER_PERSON,
  RETRO_ROOM_PROTOCOL_VERSION,
  isLock,
  type RoomSnapshot,
} from "./protocol";
import { MAX_TIMER_SECONDS, readRoomSnapshot } from "./snapshot";

/** Most votes one hand-over lists (20 people with 20 votes each, and some room). */
const MAX_HANDED_VOTES = 1_000;
/** Two full boards become one of at most this many cards. */
const JOINED_CARD_CAP = 2 * BOARD_CARD_CAP;

export interface HandedCard {
  id: string;
  /** Who added it through the room. */
  by: string;
  lock: string | null;
}

export interface HandedVote {
  cardId: string;
  by: string;
  lock: string;
}

interface Countdown {
  running: boolean;
  remaining: number;
}

/** What the room's own host last shared, where the room has something else now. */
export interface HandedBefore {
  phase: BoardPhase;
  /** Its countdown, as it would stand now. Absent from a tab on an older build. */
  timer?: Countdown;
  texts: [cardId: string, text: string][];
  votes: [cardId: string, votes: number][];
  /** Votes each member had spent. */
  spent: [memberId: string, votes: number][];
}

/** The room as its sender has it, for the host coming back (`to`). */
export interface HandOver {
  v: typeof RETRO_ROOM_PROTOCOL_VERSION;
  to: string;
  /** False: only the sender's own cards, which the host's board lacks. */
  whole: boolean;
  /** The room now, with every card, also while the room hides them. */
  state: RoomSnapshot;
  cards: HandedCard[];
  /** Votes cast since that host was last heard. */
  votes: HandedVote[];
  /**
   * The sender's own votes, taken back just as that host went: `before` has
   * them, `state` doesn't, and the host may have heard it, or not. Absent
   * from a tab on an older build.
   */
  undone?: HandedVote[];
  /** Null when the sender joined after that host had gone. */
  before: HandedBefore | null;
}

// ── Sending ──────────────────────────────────────────────────────────

/** `before` for a hand-over of `state`: what differs from `last`, that host's last snapshot. */
export function beforeOf(
  state: RoomSnapshot,
  last: { board: BoardState; votesUsed: Readonly<Record<string, number>>; timer: Countdown },
  /** Texts of the sender's own cards as they first went out (a hidden board shows none). */
  sentTexts: ReadonlyMap<string, string>
): HandedBefore {
  const old = new Map(last.board.cards.map((c) => [c.id, c]));
  const texts: HandedBefore["texts"] = [];
  const votes: HandedBefore["votes"] = [];
  for (const c of state.cards) {
    const text = old.get(c.id)?.text ?? sentTexts.get(c.id);
    if (text !== undefined && text !== c.text) texts.push([c.id, text]);
    const had = old.get(c.id)?.votes ?? 0;
    if (had !== c.votes) votes.push([c.id, had]);
  }
  return {
    phase: last.board.phase,
    timer: last.timer,
    texts,
    votes,
    spent: Object.entries(last.votesUsed),
  };
}

/** `h`, in as many parts as the size limit asks for (each part is a hand-over). */
export function inParts(h: HandOver): HandOver[] {
  if (isWithinJsonSize(h, VISITOR_LIMITS.maxPayloadChars)) return [h];
  const { cards } = h.state;
  if (cards.length < 2) return [];
  const half = Math.ceil(cards.length / 2);
  return [cards.slice(0, half), cards.slice(half)].flatMap((some) => {
    const ids = new Set(some.map((c) => c.id));
    return inParts({
      ...h,
      state: { ...h.state, cards: some },
      cards: h.cards.filter((c) => ids.has(c.id)),
      votes: h.votes.filter((v) => ids.has(v.cardId)),
      ...(h.undone ? { undone: h.undone.filter((v) => ids.has(v.cardId)) } : {}),
      before: h.before && {
        ...h.before,
        texts: h.before.texts.filter(([id]) => ids.has(id)),
        votes: h.before.votes.filter(([id]) => ids.has(id)),
      },
    });
  });
}

// ── Reading ──────────────────────────────────────────────────────────

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const isCount = (v: unknown, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

/** A list of `[key, value]` pairs whose keys and values pass, or null. */
function readPairs<T>(
  raw: unknown,
  max: number,
  isId: (id: string) => boolean,
  isValue: (v: unknown) => v is T
): [string, T][] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const pairs: [string, T][] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [id, value] = p as unknown[];
    if (typeof id !== "string" || !isId(id) || !isValue(value)) return null;
    pairs.push([id, value]);
  }
  return pairs;
}

function readVotes(raw: unknown, cardIds: ReadonlySet<string>): HandedVote[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_HANDED_VOTES) return null;
  const votes: HandedVote[] = [];
  for (const rv of raw) {
    const v = obj(rv);
    if (!v || typeof v.cardId !== "string" || !cardIds.has(v.cardId)) return null;
    if (!isVisitorMemberId(v.by) || !isLock(v.lock)) return null;
    votes.push({ cardId: v.cardId, by: v.by, lock: v.lock });
  }
  return votes;
}

function readCountdown(raw: unknown): Countdown | null {
  const t = obj(raw);
  if (typeof t?.running !== "boolean" || !isCount(t.remaining, MAX_TIMER_SECONDS)) return null;
  return { running: t.running, remaining: t.remaining };
}

/** A validated hand-over, rebuilt from known fields only, or null. */
export function readHandOver(raw: unknown): HandOver | null {
  if (!isWithinJsonSize(raw, VISITOR_LIMITS.maxPayloadChars)) return null;
  const h = obj(raw);
  if (!h || h.v !== RETRO_ROOM_PROTOCOL_VERSION) return null;
  if (!isVisitorMemberId(h.to) || typeof h.whole !== "boolean") return null;
  const state = readRoomSnapshot(h.state);
  if (!state) return null;
  const ids = new Set(state.cards.map((c) => c.id));

  if (!Array.isArray(h.cards) || h.cards.length > BOARD_CARD_CAP) return null;
  const cards: HandedCard[] = [];
  for (const rc of h.cards) {
    const c = obj(rc);
    if (!c || typeof c.id !== "string" || !ids.has(c.id) || !isVisitorMemberId(c.by)) return null;
    if (c.lock !== null && !isLock(c.lock)) return null;
    cards.push({ id: c.id, by: c.by, lock: c.lock });
  }
  const votes = readVotes(h.votes, ids);
  const undone = h.undone === undefined ? undefined : readVotes(h.undone, ids);
  if (!votes || undone === null) return null;

  let before: HandedBefore | null = null;
  if (h.before !== null) {
    const b = obj(h.before);
    const phase = PHASES.find((p) => p.key === b?.phase)?.key;
    if (!b || !phase) return null;
    const known = (id: string) => ids.has(id);
    const texts = readPairs(
      b.texts,
      BOARD_CARD_CAP,
      known,
      (t): t is string => typeof t === "string" && t.length <= VISITOR_LIMITS.maxTextChars
    );
    const had = readPairs(b.votes, BOARD_CARD_CAP, known, (n): n is number => isCount(n, 999));
    const spent = readPairs(
      b.spent,
      VISITOR_LIMITS.maxMembers,
      isVisitorMemberId,
      (n): n is number => isCount(n, MAX_VOTES_PER_PERSON)
    );
    const timer = b.timer === undefined ? undefined : readCountdown(b.timer);
    if (!texts || !had || !spent || timer === null) return null;
    before = { phase, ...(timer ? { timer } : {}), texts, votes: had, spent };
  }
  return {
    v: RETRO_ROOM_PROTOCOL_VERSION,
    to: h.to,
    whole: h.whole,
    state,
    cards,
    votes,
    ...(undone ? { undone } : {}),
    before,
  };
}

// ── Taking the room back ─────────────────────────────────────────────

/** What a hand-over changes on the host's board (`applyReturn`). */
export interface ReturnPlan {
  add: RetroCard[];
  /** Votes to add to a card (or take off it). */
  votes: ReadonlyMap<string, number>;
  /** New texts, for a card that still says `was`. */
  texts: ReadonlyMap<string, { was: string; text: string }>;
  /** The phase and countdown the room goes on with. */
  round: { phase: BoardPhase; timer: Countdown | null } | null;
}

export interface ReturnContext {
  selfId: string;
  /** This host has waited for the hand-over: the room's round goes on. */
  waiting: boolean;
  /**
   * Cards and members whose votes this host has already taken over since it
   * was away. Filled here, so a second hand-over adds none of them twice.
   */
  counted: Set<string>;
}

const later = (a: BoardPhase, b: BoardPhase): BoardPhase => {
  const at = (p: BoardPhase) => PHASES.findIndex((x) => x.key === p);
  return at(a) > at(b) ? a : b;
};

/** Two devices' clocks and the way between them put this many seconds between one countdown. */
const SAME_COUNTDOWN_S = 3;

/** Whether `a` and `b` are the same countdown. One that has run out isn't running. */
const sameCountdown = (a: Countdown, b: Countdown): boolean =>
  (a.running && a.remaining > 0) === (b.running && b.remaining > 0) &&
  Math.abs(a.remaining - b.remaining) <= SAME_COUNTDOWN_S;

const own = <T>(record: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;

/** What `handed` brings to `mine`, and the ledger that goes with it. */
export function planReturn(
  mine: BoardState,
  ledger: IntentLedger,
  handed: HandOver,
  ctx: ReturnContext
): { plan: ReturnPlan; ledger: IntentLedger } {
  const { state, before } = handed;
  const have = new Map(mine.cards.map((c) => [c.id, c]));
  const from = new Map(handed.cards.map((c) => [c.id, c]));
  const columns = mine.format.columns.map((c) => c.key);

  // Cards this board lacks, and who may delete them.
  const add: RetroCard[] = [];
  const ownerOf = { ...ledger.ownerOf };
  const cardLocks = { ...ledger.cardLocks };
  const cardsBy = { ...ledger.cardsBy };
  for (const c of state.cards) {
    if (have.has(c.id) || ledger.retired.includes(c.id) || columns.length === 0) continue;
    if (mine.cards.length + add.length >= JOINED_CARD_CAP) break;
    // A format changed meanwhile must not take the card off the screen.
    const columnKey = columns.includes(c.columnKey) ? c.columnKey : columns[0];
    add.push({ ...c, columnKey, groupedWith: null });
    const sender = from.get(c.id);
    // Never this host's own, or its screen would show a card it should hide.
    const by = sender && sender.by !== ctx.selfId ? sender.by : state.by;
    ownerOf[c.id] = by;
    cardsBy[by] = (own(cardsBy, by) ?? 0) + 1;
    if (sender?.lock) cardLocks[c.id] = sender.lock;
  }
  const added = new Set(add.map((c) => c.id));

  // Votes by lock: the ones both hosts heard are on this board already.
  const locks = new Map<string, Map<string, string[]>>();
  for (const [by, cards] of Object.entries(ledger.voteLocks)) {
    locks.set(by, new Map(Object.entries(cards)));
  }
  const heard = new Map<string, number>();
  // Another hand-over counted these: a difference no longer tells, only a lock does.
  const settled = new Set(ctx.counted);
  const late: { vote: HandedVote; n: 1 | -1 }[] = [];
  const count = (key: string, n = 1) => heard.set(key, (heard.get(key) ?? 0) + n);
  if (handed.whole) {
    for (const v of handed.votes) {
      if (!have.has(v.cardId) && !added.has(v.cardId)) {
        // On a card this host took off the board: theirs to use again.
        count(`member:${v.by}`);
        continue;
      }
      const theirs = locks.get(v.by) ?? new Map<string, string[]>();
      const there = theirs.get(v.cardId) ?? [];
      if (there.includes(v.lock)) {
        count(`card:${v.cardId}`);
        count(`member:${v.by}`);
        continue;
      }
      // Every vote counted for them has its lock: this one was taken back since.
      const held = Array.from(theirs.values()).reduce((n, l) => n + l.length, 0);
      if (settled.has(`member:${v.by}`) && held >= (own(ledger.votesUsed, v.by) ?? 0)) continue;
      theirs.set(v.cardId, [...there, v.lock]);
      locks.set(v.by, theirs);
      // The other hand-over knew of no vote of theirs.
      if (settled.has(`card:${v.cardId}`) && !settled.has(`member:${v.by}`)) {
        late.push({ vote: v, n: 1 });
      }
    }
    for (const v of handed.undone ?? []) {
      const there = locks.get(v.by)?.get(v.cardId) ?? [];
      if (there.includes(v.lock)) {
        locks.get(v.by)?.set(
          v.cardId,
          there.filter((l) => l !== v.lock)
        );
        // The other one may have come after: then it isn't in that count.
        const over = (own(ledger.votesUsed, v.by) ?? 0) - (own(state.votesUsed, v.by) ?? 0);
        const off = late.filter((l) => l.n < 0).length;
        if (settled.has(`card:${v.cardId}`) && off < over) late.push({ vote: v, n: -1 });
      } else {
        // This host heard it, and took the vote off already.
        count(`card:${v.cardId}`, -1);
        count(`member:${v.by}`, -1);
      }
    }
  }

  const votes = new Map<string, number>();
  const texts = new Map<string, { was: string; text: string }>();
  const votesUsed = { ...ledger.votesUsed };
  const hadText = new Map(before?.texts);
  const hadVotes = new Map(before?.votes);
  /** Votes the room has beyond this board's, for `key`. Counted once. */
  const extra = (key: string, now: number, was: number | undefined, held: number): number => {
    if (!handed.whole || ctx.counted.has(key)) return 0;
    ctx.counted.add(key);
    // Without that host's last word there is only the bigger of the two.
    if (!before) return Math.max(0, now - held);
    // Not in `before`: the same as it was (beforeOf).
    return now - (was ?? now) - (heard.get(key) ?? 0);
  };
  for (const c of state.cards) {
    const card = have.get(c.id);
    if (!card) {
      // It came with its votes.
      if (added.has(c.id)) ctx.counted.add(`card:${c.id}`);
      continue;
    }
    const n = extra(`card:${c.id}`, c.votes, hadVotes.get(c.id), card.votes);
    if (n !== 0) votes.set(c.id, n);
    const was = hadText.get(c.id);
    if (was !== undefined) texts.set(c.id, { was, text: c.text });
  }
  const spent = new Map(before?.spent);
  const voters = new Set([...Object.keys(state.votesUsed), ...Array.from(spent.keys())]);
  for (const id of Array.from(voters)) {
    const held = own(votesUsed, id) ?? 0;
    const n = extra(`member:${id}`, own(state.votesUsed, id) ?? 0, spent.get(id) ?? 0, held);
    // Not capped at what each person has: one of these may be a vote moved
    // since, whose take-back comes next, and the count then has to be right.
    if (n !== 0) votesUsed[id] = Math.max(0, held + n);
  }
  for (const { vote, n } of late) {
    votes.set(vote.cardId, (votes.get(vote.cardId) ?? 0) + n);
    if (settled.has(`member:${vote.by}`)) {
      votesUsed[vote.by] = Math.max(0, (own(votesUsed, vote.by) ?? 0) + n);
    }
  }

  let round: ReturnPlan["round"] = null;
  if (handed.whole && ctx.waiting) {
    const phase =
      before && mine.phase !== before.phase ? later(mine.phase, state.phase) : state.phase;
    // Nobody touched the room's countdown: this host's may be a new one, for
    // the next topic, and is the same one otherwise.
    const untouched = before?.timer !== undefined && sameCountdown(before.timer, state.timer);
    round = { phase, timer: phase === state.phase && !untouched ? state.timer : null };
  }
  return {
    plan: { add, votes, texts, round },
    ledger: {
      ...ledger,
      ownerOf,
      cardLocks,
      cardsBy,
      votesUsed,
      voteLocks: Object.fromEntries(
        Array.from(locks, ([by, cards]) => [by, Object.fromEntries(cards)])
      ),
    },
  };
}

/** The host's board with `plan` in it. Safe on a board that has moved on since. */
export function applyReturn(board: BoardState, plan: ReturnPlan): BoardState {
  const there = new Set(board.cards.map((c) => c.id));
  const cards = board.cards.map((c) => {
    const n = plan.votes.get(c.id) ?? 0;
    const t = plan.texts.get(c.id);
    const text = t && t.was === c.text ? t.text : c.text;
    return n === 0 && text === c.text ? c : { ...c, text, votes: Math.max(0, c.votes + n) };
  });
  const back: BoardState = {
    ...board,
    cards: [...cards, ...plan.add.filter((c) => !there.has(c.id))],
    ...(plan.round ? { phase: plan.round.phase } : {}),
  };
  const timer = plan.round?.timer;
  if (!timer) return back;
  return timer.running && timer.remaining > 0
    ? withTimerRunning(back, timer.remaining)
    : withTimerStopped(back, timer.remaining);
}
