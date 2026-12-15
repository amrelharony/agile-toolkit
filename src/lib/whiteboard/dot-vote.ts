/**
 * A dot vote on the board's stickies (Canvas round 2, PR 15): the board
 * session's `vote` slot (lib/whiteboard/session) says what is voted on and
 * how, and each voter's dots travel on their own event, `whiteboard:ballot`.
 *
 * - The record: which stickies (the selection's, the stickies in some
 *   frames, or the whole board's), how many dots each person has (1-10,
 *   3 unless set), whether one sticky may take several of them, and
 *   whether the votes are revealed. The owner and the co-facilitators
 *   start, reveal and end it (session's authorise); editors and
 *   commenters vote; viewers see the results only.
 * - A ballot: one per person, keyed by the room id their patches carry,
 *   with a `seq` that only goes up (it starts from the sender's clock, so
 *   a reload's ballot still beats the one it sent before). A receiver
 *   keeps each sender's highest. Read leniently: a ballot never throws and
 *   is never refused for being too generous, its dots are only counted
 *   within the vote's rules (countedDots).
 * - Before the reveal each person sees only their own dots. That is a
 *   courtesy, not a secret: every ballot goes to everyone in the room.
 * - The reveal stamps each sticky voted on with its count (`dotVotes`),
 *   written once, by one client (chooseStamper), as one change and one
 *   undo step. Ending the vote before then stamps nothing; ending it
 *   after leaves the stamps on the stickies. A new vote hides the old
 *   stamps on what it covers while it runs, and its reveal writes over
 *   them (0 takes one off).
 *
 * Pure: no React, no store, nothing from the canvas app.
 */

import { MAX_DOT_VOTES, MAX_ID_LEN } from "./object-validator";

/** The ballot's format. A newer one is read for the fields this one knows. */
export const BALLOT_VERSION = 1;
/** Dots each person has: the fewest, the most, and unless set. */
export const DOT_VOTE_BUDGET_MIN = 1;
export const DOT_VOTE_BUDGET_MAX = 10;
export const DOT_VOTE_BUDGET_DEFAULT = 3;
/** The most a sticky's stamped count says (the validator's cap on `dotVotes`). */
export const DOT_VOTES_MAX = MAX_DOT_VOTES;
/** The most stickies or frames a vote's scope names. */
export const DOT_VOTE_SCOPE_MAX = 500;
/** The longest id a vote carries (its own, a person's). */
const MAX_TOKEN_LEN = 64;
/** More raw dots than this is no ballot of ours: dropped unread. */
const MAX_RAW_DOTS = 200;

/** What a vote covers. */
export type DotVoteScopeKind = "selection" | "frames" | "board";

export interface DotVoteScope {
  kind: DotVoteScopeKind;
  /** The stickies (selection), or the frames (frames); none for the board. */
  ids: string[];
}

/** The session record's `vote` slot. */
export interface DotVote {
  /** One per vote: a new start is a new id, and ballots name it. */
  id: string;
  scope: DotVoteScope;
  /** Dots each person has. */
  budget: number;
  /** Whether one sticky may take more than one of a person's dots. */
  stacking: boolean;
  /** Whether everyone sees everyone's dots now. */
  revealed: boolean;
  /** Who started it, by room id. */
  startedBy: string;
  /** The one client that stamps the counts once revealed (chooseStamper), if any. */
  stamper?: string;
  /** Whether it has stamped them: a reload of the stamper never stamps again. */
  stamped?: boolean;
}

/** A person's dots, by sticky id. */
export type Dots = Readonly<Record<string, number>>;

/** `whiteboard:ballot`: one person's dots in one vote. */
export interface BallotMessage {
  v: number;
  voteId: string;
  /** The sender, by room id. */
  by: string;
  /** Only goes up: a receiver keeps the highest. */
  seq: number;
  dots: Dots;
  /** The sender can edit the board: one who may stamp the counts (chooseStamper). */
  edits?: boolean;
  /** The sender said Done: through placing dots (dotVoteTurnout). */
  done?: boolean;
}

// ─── Reading ─────────────────────────────────────────────────────────────

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function readToken(raw: unknown, max: number = MAX_TOKEN_LEN): string | null {
  return typeof raw === "string" && raw.length > 0 && raw.length <= max ? raw : null;
}

/** `raw` as a budget, clamped to 1-10; 3 for anything but a number. */
export function clampBudget(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DOT_VOTE_BUDGET_DEFAULT;
  return Math.min(DOT_VOTE_BUDGET_MAX, Math.max(DOT_VOTE_BUDGET_MIN, Math.round(raw)));
}

const SCOPE_KINDS: ReadonlySet<string> = new Set(["selection", "frames", "board"]);

function readScope(raw: unknown): DotVoteScope | null {
  if (!isPlainObject(raw) || typeof raw.kind !== "string" || !SCOPE_KINDS.has(raw.kind)) {
    return null;
  }
  const kind = raw.kind as DotVoteScopeKind;
  if (kind === "board") return { kind, ids: [] };
  if (!Array.isArray(raw.ids)) return null;
  const ids: string[] = [];
  for (const x of raw.ids.slice(0, DOT_VOTE_SCOPE_MAX)) {
    const id = readToken(x, MAX_ID_LEN);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return { kind, ids };
}

/**
 * `raw` as the record's vote, or undefined for anything that isn't one
 * (the slot is dropped). A budget out of range is clamped, and a missing
 * stacking or reveal takes its default. Session's SLOT_READERS reads the
 * slot with it.
 */
export function readDotVote(raw: unknown): DotVote | undefined {
  if (!isPlainObject(raw)) return undefined;
  const id = readToken(raw.id);
  const startedBy = readToken(raw.startedBy);
  const scope = readScope(raw.scope);
  if (!id || !startedBy || !scope) return undefined;
  const stamper = readToken(raw.stamper);
  return {
    id,
    scope,
    budget: clampBudget(raw.budget),
    stacking: typeof raw.stacking === "boolean" ? raw.stacking : true,
    revealed: raw.revealed === true,
    startedBy,
    ...(stamper ? { stamper } : {}),
    ...(raw.stamped === true ? { stamped: true } : {}),
  };
}

/** A vote's own id. */
export function dotVoteToken(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** A new vote, hidden, started by `by`. */
export function newDotVote(
  setup: { scope: DotVoteScope; budget?: number; stacking?: boolean },
  by: string,
  id: string = dotVoteToken()
): DotVote {
  return {
    id,
    scope: {
      kind: setup.scope.kind,
      ids: setup.scope.kind === "board" ? [] : setup.scope.ids.slice(0, DOT_VOTE_SCOPE_MAX),
    },
    budget: clampBudget(setup.budget ?? DOT_VOTE_BUDGET_DEFAULT),
    stacking: setup.stacking ?? true,
    revealed: false,
    startedBy: by,
  };
}

/**
 * `raw` as a `whiteboard:ballot`, or null. Never throws. Each count is
 * cut to 1-10 and a count under 1 goes; what it may count for is the
 * vote's to say (countedDots).
 */
export function readBallotMessage(raw: unknown): BallotMessage | null {
  if (!isPlainObject(raw)) return null;
  const v = raw.v;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 1000) return null;
  const voteId = readToken(raw.voteId);
  const by = readToken(raw.by, MAX_ID_LEN);
  const seq = raw.seq;
  if (!voteId || !by) return null;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
  if (!isPlainObject(raw.dots)) return null;
  const keys = Object.keys(raw.dots);
  if (keys.length > MAX_RAW_DOTS) return null;
  const dots: Record<string, number> = {};
  for (const k of keys) {
    if (!readToken(k, MAX_ID_LEN) || k === "__proto__") continue;
    const n = raw.dots[k];
    if (typeof n !== "number" || !Number.isFinite(n)) continue;
    const count = Math.min(DOT_VOTE_BUDGET_MAX, Math.floor(n));
    if (count >= 1) dots[k] = count;
  }
  return {
    v,
    voteId,
    by,
    seq,
    dots,
    ...(raw.edits === true ? { edits: true } : {}),
    ...(raw.done === true ? { done: true } : {}),
  };
}

// ─── Counting ────────────────────────────────────────────────────────────

/** The most of one person's dots a sticky takes. */
export function dotsPerSticky(vote: Pick<DotVote, "budget" | "stacking">): number {
  return vote.stacking ? vote.budget : 1;
}

/**
 * What `dots` counts for in `vote`: only stickies in `scope` (one not
 * here yet, or out of the vote, counts nothing, though the ballot keeps
 * it), at most dotsPerSticky each, and the budget in all, taken in id
 * order so every client counts a ballot the same way.
 */
export function countedDots(
  dots: Dots,
  vote: Pick<DotVote, "budget" | "stacking">,
  scope: ReadonlySet<string>
): Map<string, number> {
  const out = new Map<string, number>();
  const per = dotsPerSticky(vote);
  let left = vote.budget;
  for (const id of Object.keys(dots).sort()) {
    if (left <= 0) break;
    if (!scope.has(id)) continue;
    const n = Math.min(per, left, Math.max(0, Math.floor(dots[id])));
    if (n <= 0) continue;
    out.set(id, n);
    left -= n;
  }
  return out;
}

/** How many dots `dots` has placed that count. */
export function placedDots(counted: ReadonlyMap<string, number>): number {
  let n = 0;
  counted.forEach((c) => {
    n += c;
  });
  return n;
}

/**
 * Every ballot counted: each sticky's total, and who has placed a dot
 * that counts (by room id).
 */
export function tallyDots(
  ballots: ReadonlyMap<string, { dots: Dots }>,
  vote: Pick<DotVote, "budget" | "stacking">,
  scope: ReadonlySet<string>
): { totals: Map<string, number>; voters: Set<string> } {
  const totals = new Map<string, number>();
  const voters = new Set<string>();
  ballots.forEach((ballot, by) => {
    const counted = countedDots(ballot.dots, vote, scope);
    if (counted.size === 0) return;
    voters.add(by);
    counted.forEach((n, id) => totals.set(id, (totals.get(id) ?? 0) + n));
  });
  return { totals, voters };
}

/**
 * Who has voted, of those who can: a facilitator's "8 of 12 voted", the
 * cue to reveal. Voted: said Done, or placed every dot that can be placed
 * (the budget, or fewer where the stickies can't take it all). Of:
 * everyone who sent a ballot and is still here (each voter sends one with
 * every heartbeat, an empty one too, and a viewer never does, so a viewer
 * is never waited for), everyone who voted (here or not: their dots
 * count), and this person (`self`) if they vote.
 */
export function dotVoteTurnout(
  ballots: ReadonlyMap<string, { dots: Dots; done?: boolean }>,
  vote: Pick<DotVote, "budget" | "stacking">,
  scope: ReadonlySet<string>,
  opts: { present: ReadonlySet<string>; self?: string | null }
): { voted: number; of: number } {
  const full = Math.min(vote.budget, dotsPerSticky(vote) * scope.size);
  const voted = new Set<string>();
  const of = new Set<string>();
  ballots.forEach((ballot, by) => {
    const spent = full > 0 && placedDots(countedDots(ballot.dots, vote, scope)) >= full;
    if (ballot.done || spent) voted.add(by);
    if (ballot.done || spent || opts.present.has(by)) of.add(by);
  });
  if (opts.self) of.add(opts.self);
  return { voted: voted.size, of: of.size };
}

/**
 * `dots` with one more (`delta` 1) or one fewer (-1) on `stickyId`, or
 * null when that can't be: no dots left, the sticky at its most, none of
 * this person's on it to take off. What no longer counts (a sticky gone,
 * or out of the vote) is dropped first, so its dots come back to spend.
 */
export function stepDots(
  dots: Dots,
  stickyId: string,
  delta: 1 | -1,
  vote: Pick<DotVote, "budget" | "stacking">,
  scope: ReadonlySet<string>
): Record<string, number> | null {
  if (!scope.has(stickyId)) return null;
  const counted = countedDots(dots, vote, scope);
  const here = counted.get(stickyId) ?? 0;
  if (delta > 0) {
    if (placedDots(counted) >= vote.budget || here >= dotsPerSticky(vote)) return null;
    counted.set(stickyId, here + 1);
  } else {
    if (here <= 0) return null;
    if (here === 1) counted.delete(stickyId);
    else counted.set(stickyId, here - 1);
  }
  return Object.fromEntries(counted);
}

/**
 * `ids` with a vote, most first: a tie keeps the order given (the board's
 * reading order, say). Stickies with no votes are left out.
 */
export function rankByVotes(ids: readonly string[], totals: ReadonlyMap<string, number>): string[] {
  return ids
    .map((id, i) => ({ id, i, n: totals.get(id) ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.id);
}

/**
 * The top `n` of `ranked` (rankByVotes'), and every sticky tied with the
 * last of them: a tie at the cut takes all of it, so 4 can come back for
 * a top 3. Fewer than `n` when fewer have votes.
 */
export function topVoted(
  ranked: readonly string[],
  totals: ReadonlyMap<string, number>,
  n: number
): string[] {
  if (ranked.length <= n) return ranked.slice();
  const cut = totals.get(ranked[n - 1]) ?? 0;
  return ranked.filter((id, i) => i < n || (totals.get(id) ?? 0) === cut);
}

/**
 * Who stamps the counts as the vote is revealed: exactly one client, the
 * same whichever client works it out (the revealer does, and writes it in
 * the record). The revealer, if it can edit the board; else the owner, if
 * here (the owner's board is always theirs to edit); else the co-facilitator
 * here with the lowest room id among those whose ballots say they edit.
 * Null for none: the counts show while the vote is revealed and are not
 * kept past its end.
 */
export function chooseStamper(opts: {
  revealer: string;
  revealerEdits: boolean;
  owner: string | null;
  /** Who is in the room, by room id. */
  present: ReadonlySet<string>;
  facilitators: readonly string[];
  /** Who can edit, as their ballots say. */
  editors: ReadonlySet<string>;
}): string | null {
  if (opts.revealerEdits) return opts.revealer;
  if (opts.owner && opts.present.has(opts.owner)) return opts.owner;
  const here = opts.facilitators.filter((id) => opts.present.has(id) && opts.editors.has(id));
  return here.sort()[0] ?? null;
}

/** A sticky's stamped count as the reveal writes it: undefined (no key) for none. */
export function stampValue(n: number): number | undefined {
  const count = Math.min(DOT_VOTES_MAX, Math.max(0, Math.floor(n)));
  return count > 0 ? count : undefined;
}
