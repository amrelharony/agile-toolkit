import { retroVotes } from "@/lib/retro/board";
import { voteCount } from "@/lib/retro/cards";
import type { BoardState } from "./types";
import {
  restoreRemovedCards,
  votesCastBy,
  votesFreedBy,
  withVotesSpent,
  type FreedVotes,
} from "./helpers";

/** Which cards each voter voted on this visit: voter ("" for Me) → card id → votes. */
export type VoteRecord = Record<string, Record<string, number>>;

/** The record's key for a voter: "" for Me, else the name as it matches (any case). */
function recordKey(voter: string): string {
  return voter.trim().toLowerCase();
}

export const owns = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

/** `voter`'s votes per card in `record`. */
export function votesIn(record: VoteRecord, voter: string): Record<string, number> {
  const key = recordKey(voter);
  return owns(record, key) ? record[key] : {};
}

/** `record` with `voter`'s votes on `cardId` moved by `step`. */
export function stepVoteRecord(
  record: VoteRecord,
  voter: string,
  cardId: string,
  step: 1 | -1
): VoteRecord {
  const before = votesIn(record, voter);
  const n = (owns(before, cardId) ? before[cardId] : 0) + step;
  // Built from entries, so any card id is an own key.
  const entries = Object.entries(before).filter(([id]) => id !== cardId);
  if (n > 0) entries.push([cardId, n]);
  return { ...record, [recordKey(voter)]: Object.fromEntries(entries) };
}

/** The private per-card record stays in memory. A board reopened with just
 * counts can give a vote back only when the numbers prove whose it was. */
export function removalVotes(before: BoardState, ids: Set<string>, record: VoteRecord) {
  const freed = votesFreedBy(before, ids, (who, id) => {
    const given = votesIn(record, who);
    return owns(given, id) ? given[id] : 0;
  });
  const removedVotes = before.cards.reduce(
    (n, c) => n + (ids.has(c.id) ? voteCount(c.votes) : 0),
    0
  );
  const returned = Array.from(freed.values()).reduce((n, v) => n + v, 0);
  // In a room there can also be participants' votes with no local balance.
  const spent = before.userVotes + Object.values(before.votesBy ?? {}).reduce((n, v) => n + v, 0);
  return { freed, ambiguous: returned < Math.min(removedVotes, spent) };
}

/** Clearing a round retains the roster. Zero every count together. */
export function restartVoting(board: BoardState): BoardState {
  return {
    ...board,
    userVotes: 0,
    ...(board.votesBy
      ? { votesBy: Object.fromEntries(Object.keys(board.votesBy).map((name) => [name, 0])) }
      : {}),
    cards: board.cards.map((c) => (c.votes ? { ...c, votes: 0 } : c)),
  };
}

/** Keep any newer votes. Only return the votes a voter can still afford.
 * Deduct that person's known votes first, never another voter's. */
export function restoreVotes(
  now: BoardState,
  before: BoardState,
  removed: Set<string>,
  record: VoteRecord,
  freed: FreedVotes,
  reset: boolean
) {
  const limit = retroVotes(now);
  const restore = new Map<string, number>();
  const omit = new Map<string, number>();
  let unknown = 0;
  for (const [who, n] of Array.from(freed)) {
    const used = who ? votesCastBy(now.votesBy, who) : now.userVotes;
    const keep = Math.min(n, Math.max(0, limit - used));
    restore.set(who, keep);
    let skip = n - keep;
    for (const [id, count] of Object.entries(votesIn(record, who))) {
      if (!skip) break;
      if (!removed.has(id)) continue;
      const drop = Math.min(skip, count);
      omit.set(id, (omit.get(id) ?? 0) + drop);
      skip -= drop;
    }
    unknown += skip;
  }
  // For a new round the old votes can't be mixed with new ones.
  const present = new Set(now.cards.map((c) => c.id));
  // Repeating an Undo, or a separate restoration in another tab, must
  // never add a second spend to cards already on the board.
  if (Array.from(removed).some((id) => present.has(id)))
    return { restored: now, skipped: true, updateRecord: (current: VoteRecord) => current };
  // If a reset was necessary, restore the entire old round or none of it.
  // Count-only data cannot tell which of several voters' cards to debit.
  const newRound =
    (reset &&
      (now.cards.some((c) => voteCount(c.votes) > 0) ||
        unknown > 0 ||
        omit.size > 0 ||
        before.cards.some(
          (c) => voteCount(c.votes) > 0 && !removed.has(c.id) && !present.has(c.id)
        ))) ||
    (unknown > 0 && Array.from(freed.values()).filter((n) => n > 0).length > 1);
  const skipped = newRound || unknown > 0 || omit.size > 0;
  const snapshot = before.cards.map((c) => {
    if (!removed.has(c.id)) return c;
    if (newRound) return { ...c, votes: 0 };
    const votes = Math.max(0, voteCount(c.votes) - (omit.get(c.id) ?? 0));
    const drop = Math.min(unknown, votes);
    unknown -= drop;
    return votes - drop === c.votes ? c : { ...c, votes: votes - drop };
  });
  const cards = restoreRemovedCards(now.cards, snapshot, removed);
  // If a reset was required the other cards also had their votes cleared.
  if (reset && !newRound) {
    const counts = new Map(before.cards.map((c) => [c.id, c.votes]));
    for (const [index, card] of Array.from(cards.entries())) {
      if (counts.has(card.id)) cards[index] = { ...card, votes: counts.get(card.id)! };
    }
  }
  const state = { ...now, cards };
  const restored = newRound ? state : withVotesSpent(state, restore, 1);
  const updateRecord = (current: VoteRecord) => {
    if (newRound) return current;
    const entriesByVoter = new Map(Object.entries(current));
    for (const [who, entries] of Object.entries(record)) {
      let skip = freedFor(freed, who) - freedFor(restore, who);
      const saved = Object.entries(entries).flatMap(([id, count]): [string, number][] => {
        if (!removed.has(id) && !reset) return [];
        const drop = Math.min(count, skip);
        skip -= drop;
        return drop < count ? [[id, count - drop]] : [];
      });
      entriesByVoter.set(who, { ...votesIn(current, who), ...Object.fromEntries(saved) });
    }
    return Object.fromEntries(entriesByVoter);
  };
  return { restored, updateRecord, skipped };
}

function freedFor(totals: FreedVotes, who: string) {
  for (const [name, n] of Array.from(totals)) if (recordKey(name) === who) return n;
  return 0;
}

export function forgetVotes(record: VoteRecord, removed: ReadonlySet<string>): VoteRecord {
  return Object.fromEntries(
    Object.entries(record).map(([name, cards]) => [
      name,
      Object.fromEntries(Object.entries(cards).filter(([id]) => !removed.has(id))),
    ])
  );
}

export function allSpent(board: BoardState): FreedVotes {
  return new Map<string, number>([["", board.userVotes], ...Object.entries(board.votesBy ?? {})]);
}
