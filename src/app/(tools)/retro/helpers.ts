/**
 * Retro board — pure helpers (id/timer formatting, vote sorting, per-person
 * vote budgets, card delete and its undo, the JSON export; the common words
 * across cards live in themes.ts). No React, no side effects beyond
 * `crypto.randomUUID()` — kept framework-free so they stay trivially
 * testable and shareable between the board and its export path.
 */

import { retroFormats, type RetroFormat } from "@/lib/constants/retro-formats";
import { retroVotes } from "@/lib/retro/board";
import { voteCount, votesWithGroup } from "@/lib/retro/cards";
import { slug } from "@/lib/retro/custom-format";
import { isCardDay, isSeismograph } from "@/lib/retro/seismograph-format";
import { OVERALL_RETRO_FORMAT_ID, boardTeams, teamIn } from "@/lib/retro/overall-format";
import type { BoardState, RetroCard } from "./types";

export function makeId() {
  return crypto.randomUUID();
}

/** A card's text short enough for a one-line toast or an accessible name. */
export function shortText(text: string, max = 40): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function formatTimer(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

/**
 * Tailwind grid classes for a board with `count` columns. Six columns (a
 * Celebration Grid, or six of the team's own) stay three across from `lg`,
 * two even rows, rather than five and one left alone.
 */
export function columnGridClass(count: number): string {
  return count <= 2
    ? "grid-cols-1 sm:grid-cols-2"
    : count === 3
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
      : count === 4
        ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        : count === 6
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5";
}

/** Most votes first, a card's group counted with it; equal votes keep the board's order. */
export function sortedByVotes(cards: readonly RetroCard[], board: readonly RetroCard[] = cards) {
  const votes = votesWithGroup(board);
  return [...cards].sort((a, b) => votes(b) - votes(a));
}

// ── Facilitator mode: per-person votes ──────────────────────────────

/** Trimmed, case-insensitive name for matching voters. */
function voterMatch(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The `votesBy` key that holds `name`'s votes: an existing key that matches
 * it ignoring case and spaces, else the trimmed name.
 */
export function voterKey(votesBy: Record<string, number> | undefined, name: string): string {
  const want = voterMatch(name);
  return Object.keys(votesBy ?? {}).find((k) => voterMatch(k) === want) ?? name.trim();
}

/** Votes `name` has cast on this board. */
export function votesCastBy(votesBy: Record<string, number> | undefined, name: string): number {
  const n = votesBy?.[voterKey(votesBy, name)];
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Everyone who can vote: the team roster first, then the names on the board
 * (added by hand, or who voted before the roster changed). One entry per
 * person, matched ignoring case.
 */
export function voterNames(roster: readonly string[], votesBy?: Record<string, number>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...roster, ...Object.keys(votesBy ?? {})]) {
    const name = raw.trim();
    const key = voterMatch(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** The board with every person's votes dropped (Clear Board). */
export function withoutVotesBy(board: BoardState): BoardState {
  const next = { ...board };
  delete next.votesBy;
  return next;
}

/** Votes to give back or take again, by voter ("" for "Me"). */
export type FreedVotes = ReadonlyMap<string, number>;

/**
 * Whose votes go free when the cards in `removed` leave the board. `given`
 * says what this visit saw a voter put on a card. Votes cast before a
 * reload aren't known by voter, but nobody can have more votes spent than
 * the cards that stay hold, so the rest of the difference is theirs too.
 * That alone is what a page that never saw the voting has to go by.
 */
export function votesFreedBy(
  board: Pick<BoardState, "cards" | "userVotes" | "votesBy">,
  removed: ReadonlySet<string>,
  given: (voter: string, cardId: string) => number = () => 0
): FreedVotes {
  let left = 0;
  for (const c of board.cards) if (!removed.has(c.id)) left += voteCount(c.votes);
  const freed = new Map<string, number>();
  for (const voter of ["", ...Object.keys(board.votesBy ?? {})]) {
    const used = voter ? votesCastBy(board.votesBy, voter) : board.userVotes;
    let known = 0;
    removed.forEach((id) => (known += given(voter, id)));
    const back = Math.min(used, Math.max(known, used - left));
    if (back > 0) freed.set(voter, back);
  }
  return freed;
}

/** `board` with `freed` given back (-1), or spent again (1) by an Undo that brings the cards back. */
export function withVotesSpent<B extends Pick<BoardState, "userVotes" | "votesBy">>(
  board: B,
  freed: FreedVotes,
  step: 1 | -1
): B {
  if (freed.size === 0) return board;
  const next = { ...board };
  freed.forEach((votes, voter) => {
    if (!voter) next.userVotes = Math.max(0, next.userVotes + step * votes);
    else {
      const cast = votesCastBy(next.votesBy, voter) + step * votes;
      next.votesBy = { ...next.votesBy, [voterKey(next.votesBy, voter)]: Math.max(0, cast) };
    }
  });
  return next;
}

/**
 * Delete a card along with every card grouped under it, and unhook any
 * survivor that pointed at a removed card (exports and the AI prompt trip
 * over a dangling `groupedWith`). `removed` is what Undo has to put back.
 */
export function removeCardWithGroup(
  cards: RetroCard[],
  id: string
): { cards: RetroCard[]; removed: Set<string> } {
  const removed = new Set<string>([id]);
  for (const c of cards) if (c.groupedWith === id) removed.add(c.id);
  return {
    cards: cards
      .filter((c) => !removed.has(c.id))
      .map((c) => (c.groupedWith && removed.has(c.groupedWith) ? { ...c, groupedWith: null } : c)),
    removed,
  };
}

/**
 * The cards without `ids` (an Undo taking back cards it added), with any
 * card grouped under one of them standing on its own again: a column draws
 * only top-level cards and their children, so an orphan would vanish.
 */
export function withoutCards(cards: readonly RetroCard[], ids: ReadonlySet<string>): RetroCard[] {
  return cards
    .filter((c) => !ids.has(c.id))
    .map((c) => (c.groupedWith && ids.has(c.groupedWith) ? { ...c, groupedWith: null } : c));
}

/**
 * Undo for `removeCardWithGroup`: put the removed cards back at their old
 * positions (from `snapshot`, the cards before the delete) and re-hook the
 * survivors that were unhooked from them. Edits made since are kept, cards
 * added since stay at the end, and cards deleted since stay deleted.
 */
export function restoreRemovedCards(
  current: RetroCard[],
  snapshot: RetroCard[],
  removed: Set<string>
): RetroCard[] {
  const live = new Map(current.map((c) => [c.id, c]));
  const out: RetroCard[] = [];
  for (const before of snapshot) {
    const now = live.get(before.id);
    if (removed.has(before.id)) {
      out.push(now ?? before);
    } else if (now) {
      const unhooked =
        before.groupedWith !== null && removed.has(before.groupedWith) && now.groupedWith === null;
      out.push(unhooked ? { ...now, groupedWith: before.groupedWith } : now);
    }
    live.delete(before.id);
  }
  return [...out, ...current.filter((c) => live.has(c.id))];
}

/**
 * The start of an export's file name: "retro-" and a built-in format's id,
 * or for any other format (a custom one, or the one a live room's
 * participant draws from the host's columns) its name in lower case with
 * dashes ("retro-team-pulse"), not its id, so the host and everyone in the
 * room save the same name. "retro-custom" when the name gives nothing.
 */
export function retroFileStem(format: Pick<RetroFormat, "id" | "name">): string {
  if (retroFormats.some((f) => f.id === format.id) || format.id === OVERALL_RETRO_FORMAT_ID) {
    return `retro-${format.id}`;
  }
  const name = slug(format.name);
  // A room format without a name from the host is called "Retro".
  return `retro-${name && name !== "retro" ? name : "custom"}`;
}

/**
 * The JSON export: a card's sprint day goes along only on an Emotional
 * Seismograph board, and the teams and each card's team (ALL_TEAMS, "*",
 * for an action all teams take) only on an overall retro.
 */
export function buildExportJson(
  state: Pick<BoardState, "format" | "cards" | "votesPerPerson" | "teams">
) {
  const days = isSeismograph(state);
  const teams = boardTeams(state);
  return {
    format: state.format.name,
    votesPerPerson: retroVotes(state),
    date: new Date().toISOString(),
    ...(teams ? { teams } : {}),
    columns: state.format.columns.map((col) => ({
      label: col.label,
      cards: state.cards
        .filter((c) => c.columnKey === col.key)
        .map((c) => {
          const team = teams ? teamIn(c, teams) : undefined;
          return {
            text: c.text,
            votes: c.votes,
            isActionItem: c.isActionItem,
            assignee: c.assignee || undefined,
            ...(days && isCardDay(c.day) ? { day: c.day } : {}),
            ...(team ? { team } : {}),
          };
        }),
    })),
  };
}

/**
 * What the board's share link carries (Export's "Copy link") beside its
 * Markdown, for the copy someone imports (lib/share/snapshot-import's
 * readRetro): the format, a custom one included, Votes each, an overall
 * retro's teams, and each card with only what the link's page shows of it
 * (toMarkdown): its column, text, votes and group, whether it is an action
 * and an action's owner, with a sprint day on an Emotional Seismograph board
 * and a team on an overall retro, as the JSON export has them. Where a card
 * was sent, what it came from or was carried over from, its due day and
 * whether it is done stay in this browser. Links made before carry whole
 * cards, and readRetro still takes them.
 */
export function buildShareState(
  state: Pick<BoardState, "format" | "cards" | "votesPerPerson" | "teams">
) {
  const days = isSeismograph(state);
  const teams = boardTeams(state);
  return {
    format: state.format,
    cards: state.cards.map((c) => {
      const team = teams ? teamIn(c, teams) : undefined;
      return {
        id: c.id,
        columnKey: c.columnKey,
        text: c.text,
        votes: c.votes,
        groupedWith: c.groupedWith,
        isActionItem: c.isActionItem,
        ...(c.isActionItem && c.assignee ? { assignee: c.assignee } : {}),
        ...(days && isCardDay(c.day) ? { day: c.day } : {}),
        ...(team ? { team } : {}),
      };
    }),
    votesPerPerson: retroVotes(state),
    ...(teams ? { teams } : {}),
  };
}
