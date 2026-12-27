/**
 * The coin-flip kanban game: every player flips a coin each day and makes
 * the move the coin gives on a board of Doing, Checking and Done. A round
 * with no limits fills the board with half-done cards; a round with work
 * in progress limits finishes them sooner. The rules and the lines here are
 * in our own words, written from the generic coin-flip kanban idea.
 *
 * The page makes the usual move for each flip (real players choose; the
 * card's Change menu covers a different choice), so a round replays from
 * its flips, and "Flip for everyone" from the run's seed.
 *
 * Lead time uses the Cumulative Flow rule: Little's Law over day 0 and the
 * end of each day played (`littlesLawByDay`), plus the toolkit's same-day
 * day, so "Lead time (Little's Law)" means one number in both tools.
 *
 * Pure: no store, no React.
 */

import { fmt, listAnd, mean, plural } from "@/lib/charts/chart-text";
import { cycleSummary, type CycleSummary } from "@/lib/flow/cycle";
import { littlesLawByDay } from "@/lib/flow/throughput";
import { createRng, flipCoin } from "@/lib/utils/random";
import { FLOW_GAMES_LIMITS, wholeIn, type FbCard, type FbCounts, type FbRound } from "./state";

/** The board's columns, by a card's `stage`: To do is a count only. */
export const FB_STAGES = ["To do", "Doing", "Checking", "Done"] as const;
export const DOING = 1;
export const CHECKING = 2;
export const DONE = 3;

export type Flip = "heads" | "tails";

/** How a round is played, in our own words. */
export const FB_RULES: readonly string[] = [
  "Each day every player flips a coin and makes one move. The first player changes each day.",
  "Heads: unblock your oldest blocked card; else move your oldest card on, from Checking to Done or from Doing to Checking; else help the player whose card has waited longest; else start a new card.",
  "Tails: block your newest card in Doing or Checking, then start a new card.",
  "A card can't move into a column that is at its limit. Blocked cards still count towards it.",
];

export const BOARD_FULL = "The board is full: no new card.";
export const NO_LEAD = "No card was finished, so there is no lead time.";
export const FB_ROUND_PLAYING = "Play the rest of this round's days first.";
export const FB_ROUND_DONE = "This round has had all its days. Start the next round.";
export const FB_NO_ROUND = "Start a round first.";
export const FB_NO_CARD = "That card isn't on the board any more.";
export const FB_FLIPS = "Give heads or tails for every player.";

/** A player's letter on their cards: A for the first player, B for the second… */
export const playerLetter = (i: number) => String.fromCharCode(65 + Math.max(0, Math.min(25, i)));

/** The default limits: Doing at players − 1 (at least 2), Checking at half the players (at least 1). */
export function defaultLimits(players: number): { doing: number; checking: number } {
  return { doing: Math.max(2, players - 1), checking: Math.max(1, Math.floor(players / 2)) };
}

/** "limits 3 and 2", "Doing limit 3", "Checking limit 2" or "no limits". */
export function limitsText(limits: FbRound["limits"]): string {
  if (limits.doing > 0 && limits.checking > 0)
    return `limits ${limits.doing} and ${limits.checking}`;
  if (limits.doing > 0) return `Doing limit ${limits.doing}`;
  if (limits.checking > 0) return `Checking limit ${limits.checking}`;
  return "no limits";
}

/** "Round 2: limits 3 and 2": built from numbers only, never a name. */
export const fbRoundLabel = (r: Pick<FbRound, "n" | "limits">) =>
  `Round ${r.n}: ${limitsText(r.limits)}`;

/* ── The board ───────────────────────────────────────────────────────── */

const seqOf = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? 0);
const lettersOf = (id: string) => id.replace(/\d+$/, "");

/** Oldest first: by start day, then by id (A2 before A10). */
export function byAge(a: FbCard, b: FbCard): number {
  return (
    a.startDay - b.startDay ||
    lettersOf(a.id).localeCompare(lettersOf(b.id)) ||
    seqOf(a.id) - seqOf(b.id)
  );
}

/** The cards on the board (a card in To do is only a count). */
export const boardCards = (cards: readonly FbCard[]) =>
  cards.filter((c) => c.stage >= DOING && c.stage <= DONE);

const inProgress = (c: FbCard) => c.stage === DOING || c.stage === CHECKING;

/** How many cards are in each column, and how many of them are blocked. */
export function countsOf(cards: readonly FbCard[]): FbCounts {
  let doing = 0;
  let checking = 0;
  let done = 0;
  let blocked = 0;
  for (const c of cards) {
    if (c.stage === DOING) doing++;
    else if (c.stage === CHECKING) checking++;
    else if (c.stage === DONE) done++;
    if (inProgress(c) && c.blocked) blocked++;
  }
  return { doing, checking, done, blocked };
}

/** Whether `stage` can take one more card: a limit of 0 is no limit. */
export function hasRoom(
  cards: readonly FbCard[],
  stage: typeof DOING | typeof CHECKING,
  limits: FbRound["limits"]
): boolean {
  const limit = stage === DOING ? limits.doing : limits.checking;
  return limit <= 0 || cards.filter((c) => c.stage === stage).length < limit;
}

/** Why a card can't move into `stage` now ("Checking is at its limit."), or null when it can. */
export function fullColumn(round: Pick<FbRound, "cards" | "limits">, stage: number): string | null {
  if (stage !== DOING && stage !== CHECKING) return null;
  return hasRoom(round.cards ?? [], stage, round.limits)
    ? null
    : `${FB_STAGES[stage]} is at its limit.`;
}

/** Whether the board has room for a new card at all (the 80-card cap). */
export const boardFull = (cards: readonly FbCard[]) =>
  boardCards(cards).length >= FLOW_GAMES_LIMITS.cards;

/** The round's latest figures from its cards: the day's counts, the cycles and the unfinished cards. */
export function settle(round: FbRound): FbRound {
  const cards = round.cards ?? [];
  const day = round.day;
  const counts = round.counts.slice(0, day);
  while (counts.length < day) counts.push(counts[counts.length - 1] ?? countsOf([]));
  counts.push(countsOf(cards));
  const done = cards.filter((c) => c.stage === DONE && c.doneDay !== undefined);
  const cycles = done
    .slice()
    .sort((a, b) => (a.doneDay ?? 0) - (b.doneDay ?? 0) || byAge(a, b))
    .map((c) => (c.doneDay ?? day) - c.startDay + 1);
  const open = cards.filter(inProgress);
  const age = mean(open.map((c) => day - c.startDay + 1));
  return {
    ...round,
    counts,
    cycles,
    unfinished: open.length,
    unfinishedAge: age === null ? 0 : Math.round(age * 10) / 10,
  };
}

/**
 * A new round: an empty board ("Start fresh"), or the last round's cards
 * still in progress carried in at day 0 ("Carry on"), blocked ones still
 * blocked. Finished cards stay with the round they finished in.
 */
export function newRound(
  n: number,
  opts: { days: number; limits: FbRound["limits"]; carry?: readonly FbCard[] | null }
): FbRound {
  const carried = (opts.carry ?? []).filter(inProgress).map(
    (c): FbCard => ({
      id: c.id,
      owner: c.owner,
      stage: c.stage,
      blocked: c.blocked,
      startDay: 0,
      blockedDays: 0,
    })
  );
  return settle({
    n,
    days: opts.days,
    limits: opts.limits,
    day: 0,
    fresh: !opts.carry,
    counts: [],
    cycles: [],
    unfinished: 0,
    unfinishedAge: 0,
    cards: carried,
  });
}

/* ── A day ───────────────────────────────────────────────────────────── */

/** The first player of `day` (1, 2, …): player (day − 1) mod players. */
export const firstPlayer = (day: number, players: number) =>
  players > 0 ? (((day - 1) % players) + players) % players : 0;

/** Flips for every player on a day, from the run's seed: the same seed, round and day always give the same flips. */
export function dayFlips(seed: number, round: number, day: number, players: number): Flip[] {
  const rng = createRng(`flow-games:fb:${seed}:${round}:${day}`);
  return Array.from({ length: players }, () => flipCoin(rng));
}

type Move = { card: FbCard; to?: number; unblock?: true };

/** A player's first heads move among moves 1–3, or null. */
function ownMove(cards: FbCard[], owner: number, limits: FbRound["limits"]): Move | null {
  const mine = cards.filter((c) => c.owner === owner && inProgress(c)).sort(byAge);
  const blocked = mine.find((c) => c.blocked);
  if (blocked) return { card: blocked, unblock: true };
  const checking = mine.find((c) => !c.blocked && c.stage === CHECKING);
  if (checking) return { card: checking, to: DONE };
  const doing = mine.find((c) => !c.blocked && c.stage === DOING);
  if (doing && hasRoom(cards, CHECKING, limits)) return { card: doing, to: CHECKING };
  return null;
}

function moveText(m: Move): string {
  return m.unblock ? `unblocked ${m.card.id}` : `moved ${m.card.id} to ${FB_STAGES[m.to ?? 0]}`;
}

function apply(m: Move, day: number): void {
  if (m.unblock) {
    m.card.blocked = false;
    return;
  }
  m.card.stage = m.to ?? m.card.stage;
  if (m.card.stage === DONE) m.card.doneDay = day;
}

/** Start a new card for `owner` in Doing, or why not. */
function start(
  cards: FbCard[],
  owner: number,
  day: number,
  limits: FbRound["limits"]
): { id: string } | { why: "full" | "board" } {
  if (boardFull(cards)) return { why: "board" };
  if (!hasRoom(cards, DOING, limits)) return { why: "full" };
  const letter = playerLetter(owner);
  const seq = Math.max(
    0,
    ...cards.filter((c) => lettersOf(c.id) === letter).map((c) => seqOf(c.id))
  );
  const id = `${letter}${seq + 1}`;
  cards.push({ id, owner, stage: DOING, blocked: false, startDay: day, blockedDays: 0 });
  return { id };
}

/**
 * Play one day: each player's flip, from the day's first player round the
 * table, makes the move it gives. Returns the round after the day (its
 * counts, cycles and unfinished cards updated) and a line for each player,
 * for example "Ana: heads, moved A3 to Done." A round with all its days, no
 * cards or flips that don't match the players comes back as it was.
 */
export function playDay(
  round: FbRound,
  flips: readonly Flip[],
  names: readonly string[]
): { round: FbRound; lines: string[] } {
  const players = names.length;
  if (round.day >= round.days || players === 0 || flips.length !== players)
    return { round, lines: [] };
  const day = round.day + 1;
  const cards = (round.cards ?? []).map((c) => ({ ...c }));
  const { limits } = round;
  const lines: string[] = [];
  const first = firstPlayer(day, players);
  for (let k = 0; k < players; k++) {
    const p = (first + k) % players;
    const who = names[p];
    if (flips[p] === "heads") {
      const own = ownMove(cards, p, limits);
      if (own) {
        apply(own, day);
        lines.push(`${who}: heads, ${moveText(own)}.`);
        continue;
      }
      // Help: the other player whose oldest card is the oldest, among those with a move.
      const others = Array.from({ length: players }, (_, q) => q)
        .filter((q) => q !== p)
        .map((q) => ({
          q,
          oldest: cards.filter((c) => c.owner === q && inProgress(c)).sort(byAge)[0],
        }))
        .filter((o): o is { q: number; oldest: FbCard } => o.oldest !== undefined)
        .sort((a, b) => byAge(a.oldest, b.oldest));
      let helped = false;
      for (const { q } of others) {
        const m = ownMove(cards, q, limits);
        if (!m) continue;
        apply(m, day);
        lines.push(`${who}: heads, helped ${names[q]}: ${moveText(m)}.`);
        helped = true;
        break;
      }
      if (helped) continue;
      const s = start(cards, p, day, limits);
      lines.push(
        "id" in s
          ? `${who}: heads, started ${s.id}.`
          : s.why === "board"
            ? `${who}: heads. ${BOARD_FULL}`
            : `${who}: heads, nothing to move and Doing is full.`
      );
    } else {
      const newest = cards
        .filter((c) => c.owner === p && inProgress(c) && !c.blocked)
        .sort(byAge)
        .pop();
      if (newest) newest.blocked = true;
      const blocked = newest ? `blocked ${newest.id}` : "nothing to block";
      const s = start(cards, p, day, limits);
      lines.push(
        "id" in s
          ? newest
            ? `${who}: tails, ${blocked} and started ${s.id}.`
            : `${who}: tails, started ${s.id}.`
          : s.why === "board"
            ? `${who}: tails, ${blocked}. ${BOARD_FULL}`
            : `${who}: tails, ${blocked}; Doing is full.`
      );
    }
  }
  for (const c of cards) if (inProgress(c) && c.blocked) c.blockedDays += 1;
  return { round: settle({ ...round, day, cards }), lines };
}

/** Every day of a round played with the seed's flips: Amr's figures and the example. */
export function playRound(round: FbRound, seed: number, names: readonly string[]): FbRound {
  let r = round;
  while (r.day < r.days) {
    const next = playDay(r, dayFlips(seed, r.n, r.day + 1, names.length), names).round;
    if (next === r) break;
    r = next;
  }
  return r;
}

/* ── A card changed by hand ──────────────────────────────────────────── */

export type FbChange = { kind: "move"; to: number } | { kind: "block" } | { kind: "unblock" };

/**
 * A card a player moved differently from the page's usual move: moved to
 * another column (a column at its limit refuses it), blocked or unblocked.
 * It counts as part of the last day played. The round's figures follow.
 */
export function changeCard(
  round: FbRound,
  cardId: string,
  change: FbChange
): { ok: true; round: FbRound } | { ok: false; reason: string } {
  const cards = (round.cards ?? []).map((c) => ({ ...c }));
  const card = cards.find((c) => c.id === cardId && c.stage >= DOING && c.stage <= DONE);
  if (!card) return { ok: false, reason: FB_NO_CARD };
  if (change.kind === "move") {
    const to = wholeIn(change.to, DOING, DONE);
    if (to === undefined || to === card.stage)
      return { ok: false, reason: `${card.id} is already in ${FB_STAGES[card.stage]}.` };
    const full = fullColumn({ cards, limits: round.limits }, to);
    if (full) return { ok: false, reason: full };
    card.stage = to;
    if (to === DONE) {
      card.doneDay = Math.max(card.startDay, round.day);
      card.blocked = false;
    } else delete card.doneDay;
  } else {
    if (!inProgress(card))
      return { ok: false, reason: "Only a card in Doing or Checking can be blocked." };
    const blocked = change.kind === "block";
    if (card.blocked === blocked)
      return { ok: false, reason: `${card.id} is already ${blocked ? "blocked" : "unblocked"}.` };
    card.blocked = blocked;
  }
  return { ok: true, round: settle({ ...round, cards }) };
}

/* ── Results ─────────────────────────────────────────────────────────── */

export interface FbMetrics {
  /** Cards finished in the round. */
  throughput: number;
  /** The mean of Doing plus Checking over day 0 and the end of each day played. */
  avgWip: number;
  /** Lead time (Little's Law) in days, on the toolkit's day rule; null when nothing finished. */
  lead: number | null;
  unfinished: number;
  /** The unfinished cards' mean age in days. */
  unfinishedAge: number;
  /** The finished cards' cycle days: "Finished cards only". */
  finishedCycle: CycleSummary;
}

/** The day 0 and end-of-day points Little's Law reads: WIP is Doing plus Checking. */
export const lawPoints = (round: Pick<FbRound, "counts">) =>
  round.counts.map((c, day) => ({ day, wip: c.doing + c.checking, done: c.done }));

/**
 * A round's results, from its counts, cycles and unfinished figures (all a
 * finished round keeps). The lead time is Little's Law on Cumulative
 * Flow's rule: `littlesLawByDay(points).leadTimeDays + 1`.
 */
export function roundMetrics(round: FbRound): FbMetrics {
  const points = lawPoints(round);
  const law = littlesLawByDay(points);
  return {
    throughput: round.cycles.length,
    avgWip: mean(points.map((p) => p.wip)) ?? 0,
    lead: law ? law.leadTimeDays + 1 : null,
    unfinished: round.unfinished,
    unfinishedAge: round.unfinishedAge,
    finishedCycle: cycleSummary(round.cycles),
  };
}

const days = (n: number) => plural(Math.round(n * 10) / 10, "day");

/** "At this pace a card would take about 17 days from start to done." Or why there is no lead time. */
export function paceLine(m: Pick<FbMetrics, "lead">): string {
  return m.lead === null
    ? NO_LEAD
    : `At this pace a card would take about ${days(m.lead)} from start to done.`;
}

/**
 * What changed, in a sentence: the round with the shortest lead time
 * (or every round that ties for it, as shown) against round 1, or the
 * first round's pace while it is the only one played. Empty before a day
 * is played.
 */
export function fbTakeaway(rounds: readonly FbRound[]): string {
  const played = rounds.filter((r) => r.day > 0);
  if (played.length === 0) return "";
  const first = played[0];
  const m1 = roundMetrics(first);
  if (played.length === 1) return paceLine(m1);
  const timed = played
    .map((r) => ({ r, m: roundMetrics(r) }))
    .filter((x): x is { r: FbRound; m: FbMetrics & { lead: number } } => x.m.lead !== null);
  const best = timed.reduce<(typeof timed)[number] | null>(
    (a, b) => (a === null || b.m.lead < a.m.lead ? b : a),
    null
  );
  if (!best) return NO_LEAD;
  const tied = timed.filter((x) => fmt(x.m.lead) === fmt(best.m.lead));
  if (tied.length > 1) {
    const against =
      tied[0].r === first
        ? ""
        : m1.lead === null
          ? "; round 1 finished none"
          : `, against ${fmt(m1.lead)} in round 1`;
    return `Rounds ${listAnd(tied.map((x) => String(x.r.n)))} had the shortest lead time: about ${days(best.m.lead)} each${against}.`;
  }
  if (best.r === first)
    return `Round 1 (${limitsText(first.limits)}) still had the shortest lead time: about ${days(best.m.lead)}.`;
  const cards = (n: number) => plural(n, "card");
  return m1.lead === null
    ? `Round ${best.r.n} (${limitsText(best.r.limits)}) finished ${cards(best.m.throughput)} in about ${days(best.m.lead)} each; round 1 finished none.`
    : `Round ${best.r.n} (${limitsText(best.r.limits)}) took about ${days(best.m.lead)} from start to done against ${fmt(m1.lead)} in round 1, and finished ${cards(best.m.throughput)} instead of ${fmt(m1.throughput)}.`;
}

/** A round's days are all played. */
export const roundComplete = (r: FbRound) => r.day >= r.days;

/** The days a round can have: 3 to 15. */
export const FB_DAYS_RANGE = [3, FLOW_GAMES_LIMITS.fbDays] as const;
