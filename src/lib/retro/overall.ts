/**
 * The overall retro across teams (the tools plan's phase 3, P3.10): after
 * their own retros, several teams put their top items on one board, find
 * what more than one of them raised, and agree changes no team can make
 * alone. The format and the readers of `teams` and `team` are
 * lib/retro/overall-format's, re-exported here; this module holds the rest:
 *
 *   - what more than one team raised (`sharedThemes`): the board's common
 *     words (lib/retro/recurring-themes' keyword finder) across teams
 *     instead of across retros, from the raised cards that carry a team;
 *   - a team's top items typed in, one per line (`teamItemLines`), and our
 *     own last retro's most-voted cards (`lastRetroTopItems`);
 *   - what Amr reads for retro.overall_themes (`overallThemesInput`) and
 *     how his themes are read back (`themesFromOverallAi`);
 *   - list_state's summary (`overallSummary`) and the Markdown's sections.
 *
 * An overall retro is never a team's sprint retro (lib/retro/board's
 * `retroFor` and `newestArchivedRetro` leave it out), its cards never read
 * as a team's recurring themes, and in a live room its team tags stay on
 * the host's board: the room's cards carry no team.
 *
 * Pure: no store, no React. The page, Amr's verbs and the AI task's
 * fallback read it alike.
 */

import { listAnd } from "@/lib/charts/chart-text";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { RETRO_CARD_MAX, newestArchivedRetro } from "./board";
import { drawnCards } from "./cards";
import { keywordRecurring } from "./recurring-themes";
import {
  ALL_TEAMS,
  ALL_TEAMS_LABEL,
  OVERALL_COLUMNS,
  boardTeams,
  teamIn,
  teamLabel,
} from "./overall-format";

export * from "./overall-format";

/** A team's top items added at once, at most. */
export const TEAM_ITEMS_MAX = 5;
/** How many of our last retro's cards "Add our last retro's top 3" offers. */
export const TOP_ITEMS = 3;
/** What more than one team raised: themes shown at most. */
export const SHARED_THEMES_MAX = 8;
/** A theme is shared when this many teams raised it. */
export const SHARED_THEME_MIN_TEAMS = 2;

/** What Amr reads: the most-voted tagged cards, at most this many, each cut to OVERALL_AI_TEXT_MAX. */
export const OVERALL_AI_CARDS_MAX = 80;
export const OVERALL_AI_TEXT_MAX = 200;
/** What Amr answers: at most this many themes, each named in OVERALL_AI_NAME_MAX characters. */
export const OVERALL_AI_THEMES_MAX = 8;
export const OVERALL_AI_NAME_MAX = 60;
/** A theme's cards, at most, and its reason's length. */
export const OVERALL_AI_THEME_REFS_MAX = 40;
export const OVERALL_AI_WHY_MAX = 200;

/**
 * Where the overall retro comes from (Decisions D4 and D5): plain text with
 * a link, rendered by the page and appended to the Markdown, never stored
 * in a board. Its own words: the columns, hints and lines are ours.
 */
export const OVERALL_RETRO_CREDIT = {
  text: "After the Overall Retrospective in LeSS (Large-Scale Scrum).",
  url: "https://less.works/",
} as const;

/** The credit as one Markdown line: "… · https://less.works/". */
export function overallRetroCreditLine(): string {
  return `${OVERALL_RETRO_CREDIT.text} · ${OVERALL_RETRO_CREDIT.url}`;
}

/** The board this module reads: a current or archived Retro board, or the page's own state. */
export type OverallBoard = Pick<RetroBoard, "teams" | "format"> & {
  cards: readonly RetroCard[];
};

/** A raised card with its team: the board's spelling, never ALL_TEAMS. */
interface TaggedCard {
  card: RetroCard;
  index: number;
  team: string;
}

/**
 * The cards teams raised: not action items (an action's team is the one
 * that takes it), with text, tagged with one of the board's teams.
 */
function raisedCards(board: OverallBoard): TaggedCard[] {
  const teams = boardTeams(board);
  if (!teams) return [];
  const out: TaggedCard[] = [];
  board.cards.forEach((card, index) => {
    if (card.isActionItem || !card.text.trim()) return;
    const team = teamIn(card, teams);
    if (team && team !== ALL_TEAMS) out.push({ card, index, team });
  });
  return out;
}

/** Most votes first; equal votes keep the board's order. */
const byVotes = (a: TaggedCard, b: TaggedCard) =>
  Math.max(0, b.card.votes) - Math.max(0, a.card.votes) || a.index - b.index;

/* ── Raised by more than one team ──────────────────────────────────── */

export interface SharedTheme {
  /** The word as the cards spell it most often. */
  name: string;
  /** The teams that raised it, in the order their cards come. */
  teams: string[];
  cardIds: string[];
}

/**
 * Words cards of two or more teams share, most teams first: the retro's
 * keyword finder with each card's team in place of its retro, so each card
 * joins one theme at most. `items` hold any id and any team key (a board's
 * team names, or the AI task's team numbers).
 */
export function sharedThemesFrom(
  items: readonly { id: string; team: string; text: string }[],
  max: number = SHARED_THEMES_MAX
): SharedTheme[] {
  return keywordRecurring(
    items.map((i) => ({ id: i.id, retro: i.team, text: i.text })),
    { minRetros: SHARED_THEME_MIN_TEAMS, max }
  ).map((g) => ({ name: g.name, teams: g.retros, cardIds: g.cardIds }));
}

/**
 * What more than one team raised on `board`: its raised cards that carry
 * a team (cards with no team, action items and ALL_TEAMS left out).
 */
export function sharedThemes(board: OverallBoard): SharedTheme[] {
  return sharedThemesFrom(
    raisedCards(board).map(({ card, team }) => ({ id: card.id, team, text: card.text }))
  );
}

/** "Raised by 3 teams: test environments". */
export function sharedThemeLine(theme: Pick<SharedTheme, "name" | "teams">): string {
  return `Raised by ${theme.teams.length} teams: ${theme.name}`;
}

/**
 * The card a shared theme becomes in Change the system: "Test environments
 * (raised by Checkout, Payments and Data)", within a card's length.
 */
export function themeCardText(name: string, teams: readonly string[]): string {
  const text = `${name.trim()} (raised by ${listAnd([...teams])})`;
  return text.length > RETRO_CARD_MAX ? `${cutText(text, RETRO_CARD_MAX - 1).trimEnd()}…` : text;
}

/* ── A team's top items ────────────────────────────────────────────── */

/**
 * A team's top items as typed, one per line: blank lines dropped, each line
 * trimmed. Refused with a sentence when there is none, more than
 * TEAM_ITEMS_MAX, or a line longer than a card.
 */
export function teamItemLines(
  text: string
): { ok: true; lines: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Write at least one item, one per line." };
  if (lines.length > TEAM_ITEMS_MAX) {
    return { ok: false, error: `Add at most ${TEAM_ITEMS_MAX} items at a time.` };
  }
  if (lines.some((l) => l.length > RETRO_CARD_MAX)) {
    return { ok: false, error: `Keep each item to ${RETRO_CARD_MAX} characters.` };
  }
  return { ok: true, lines };
}

/** New cards for `texts` in `columnKey`, each raised by `team`. */
export function teamCards(
  texts: readonly string[],
  team: string,
  columnKey: string,
  makeId: () => string
): RetroCard[] {
  return texts.map((text) => ({
    id: makeId(),
    columnKey,
    text: text.trim().slice(0, RETRO_CARD_MAX),
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
    team,
  }));
}

/* ── Our last retro's top 3 ────────────────────────────────────────── */

export interface TopItem {
  /** The card on the archived retro. */
  id: string;
  text: string;
  /** Its votes and those of the cards grouped under it. */
  votes: number;
}

/**
 * Our last retro's most-voted cards: from the newest archived retro that
 * isn't an overall one, its top-level cards that aren't action items or
 * carried-over copies (example cards left out), most votes first (a
 * group's votes added in), then in board order. Null without such a retro.
 * Cards are read as the page draws them (drawnCards in lib/retro/cards): a
 * card it never draws (in a column the format doesn't have, or under a card
 * it can't sit under) neither ranks nor adds its votes; one stored without
 * groupedWith is top-level, and votes count through voteCount.
 */
export function lastRetroTopItems(
  boards: readonly RetroBoard[],
  n: number = TOP_ITEMS
): { retro: RetroBoard; items: TopItem[] } | null {
  const retro = newestArchivedRetro(boards);
  if (!retro) return null;
  // groupedWith is null at the top and votes are counts here (withDrawnFields).
  const cards = drawnCards(retro);
  const items = cards
    .map((card, index) => ({ card, index }))
    .filter(
      ({ card }) =>
        card.groupedWith === null &&
        !card.isActionItem &&
        !card.carriedFrom &&
        !isExampleId(card.id) &&
        card.text.trim() !== ""
    )
    .map(({ card, index }) => ({
      index,
      item: {
        id: card.id,
        text: card.text.trim(),
        votes:
          card.votes +
          cards.filter((c) => c.groupedWith === card.id).reduce((sum, c) => sum + c.votes, 0),
      },
    }))
    .sort((a, b) => b.item.votes - a.item.votes || a.index - b.index)
    .slice(0, n)
    .map((x) => x.item);
  return { retro, items };
}

/** Whether `text` is already on the board as a card of `team` (ignoring case and spacing). */
export function onBoardFor(board: OverallBoard, team: string, text: string): boolean {
  const teams = boardTeams(board);
  const want = text.replace(/\s+/g, " ").trim().toLowerCase();
  return board.cards.some(
    (c) => teamIn(c, teams) === team && c.text.replace(/\s+/g, " ").trim().toLowerCase() === want
  );
}

/* ── Filtering by team ─────────────────────────────────────────────── */

/** The filter's value for cards with no team. */
export const NO_TEAM_FILTER = "__no-team__";

/** The team filter's control on the page, as it is labelled. */
export const TEAM_FILTER_LABEL = "Show cards from";

/**
 * How a team filter's choice reads, as its option on the page: "Every
 * team" for "", "Actions for all teams" for ALL_TEAMS, "No team yet" for
 * NO_TEAM_FILTER, else the team's name.
 */
export function teamFilterLabel(filter: string): string {
  if (!filter) return "Every team";
  if (filter === ALL_TEAMS) return `Actions for ${ALL_TEAMS_LABEL.toLowerCase()}`;
  if (filter === NO_TEAM_FILTER) return "No team yet";
  return filter;
}

/**
 * What is said when the team filter goes back to every card so that the
 * `count` cards just added show (the filter would have hidden them).
 */
export function teamFilterCleared(count: number): string {
  const cards = count === 1 ? "the new card shows" : "the new cards show";
  return `${TEAM_FILTER_LABEL} is back on ${teamFilterLabel("")}, so ${cards}.`;
}

/**
 * The cards a team filter shows: each group (a top card and the cards
 * grouped under it) whose cards carry that team, whole, so a column never
 * shows a grouped card without its top card. `filter` is a team, ALL_TEAMS
 * (actions all teams take) or NO_TEAM_FILTER; "" shows every card.
 */
export function cardsForTeam<C extends RetroCard>(
  cards: readonly C[],
  teams: readonly string[] | null,
  filter: string
): C[] {
  if (!filter) return [...cards];
  const matches = (c: C) => {
    const team = teamIn(c, teams);
    return filter === NO_TEAM_FILTER ? team === undefined : team === filter;
  };
  const ids = new Set(cards.map((c) => c.id));
  const topOf = (c: C) => (c.groupedWith && ids.has(c.groupedWith) ? c.groupedWith : c.id);
  const shown = new Set<string>();
  for (const c of cards) if (matches(c)) shown.add(topOf(c));
  return cards.filter((c) => shown.has(topOf(c)));
}

/* ── By team, for list_state and the Markdown ─────────────────────── */

export interface TeamCards {
  /** A board team, ALL_TEAMS (actions all teams take), or "" for cards with no team. */
  team: string;
  cards: RetroCard[];
}

/**
 * The board's cards by team, in the board's team order, then the actions
 * all teams take, then the cards with no team. Groups with no cards are
 * kept for the teams (so every team shows) and left out otherwise.
 */
export function cardsByTeam(board: OverallBoard): TeamCards[] {
  const teams = boardTeams(board) ?? [];
  const by = new Map<string, RetroCard[]>([...teams.map((t) => [t, []] as [string, RetroCard[]])]);
  const all: RetroCard[] = [];
  const none: RetroCard[] = [];
  for (const card of board.cards) {
    const team = teamIn(card, teams);
    if (team === ALL_TEAMS) all.push(card);
    else if (team) by.get(team)?.push(card);
    else none.push(card);
  }
  return [
    ...teams.map((team) => ({ team, cards: by.get(team) ?? [] })),
    ...(all.length > 0 ? [{ team: ALL_TEAMS, cards: all }] : []),
    ...(none.length > 0 ? [{ team: "", cards: none }] : []),
  ];
}

/** How a group of `cardsByTeam` reads: the team, "All teams" or "No team". */
export function teamGroupLabel(team: string): string {
  return team === "" ? "No team" : teamLabel(team);
}

/**
 * What tool.retro.list_state says about an overall board, or null for any
 * other. `byTeam` counts each team's cards (raised, and the actions it
 * takes), then the actions all teams take (team ALL_TEAMS) and the cards
 * with no team (team null), when there are some.
 */
export function overallSummary(board: OverallBoard): {
  teams: string[];
  byTeam: { team: string | null; cards: number }[];
  shared: { name: string; teams: string[]; cardIds: string[] }[];
} | null {
  const teams = boardTeams(board);
  if (!teams) return null;
  return {
    teams,
    byTeam: cardsByTeam(board).map((g) => ({
      team: g.team === "" ? null : g.team,
      cards: g.cards.length,
    })),
    shared: sharedThemes(board).map((t) => ({ name: t.name, teams: t.teams, cardIds: t.cardIds })),
  };
}

/* ── What Amr reads, and how his themes come back ──────────────────── */

export interface OverallThemesInput {
  /** The board's teams, in order; each card names one by its place. */
  teams: string[];
  /** The most-voted raised cards, by a short ref ("c1"…), each cut to OVERALL_AI_TEXT_MAX. */
  cards: { ref: string; team: number; text: string }[];
}

/** A card's text on one line, cut to OVERALL_AI_TEXT_MAX with "…". */
function clip(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > OVERALL_AI_TEXT_MAX ? `${cutText(t, OVERALL_AI_TEXT_MAX - 1).trimEnd()}…` : t;
}

/**
 * What retro.overall_themes reads: the board's teams, and its most-voted
 * raised cards that carry a team (OVERALL_AI_CARDS_MAX at most), each by a
 * short ref with its team's place and its text cut to OVERALL_AI_TEXT_MAX.
 * `refs` maps the refs back to the cards; `more` says cards were left out.
 * Null when the board has no teams.
 */
export function overallThemesInput(
  board: OverallBoard
): { input: OverallThemesInput; refs: Map<string, string>; more: boolean } | null {
  const teams = boardTeams(board);
  if (!teams) return null;
  const tagged = raisedCards(board).sort(byVotes);
  const refs = new Map<string, string>();
  const cards = tagged.slice(0, OVERALL_AI_CARDS_MAX).map(({ card, team }, i) => {
    const ref = `c${i + 1}`;
    refs.set(ref, card.id);
    return { ref, team: teams.indexOf(team), text: clip(card.text) };
  });
  return {
    input: { teams: [...teams], cards },
    refs,
    more: tagged.length > OVERALL_AI_CARDS_MAX,
  };
}

/** A theme Amr (or the fallback) found, read against the board. */
export interface FoundTheme extends SharedTheme {
  /** Why these belong together, when Amr said. */
  why?: string;
}

/**
 * Amr's themes read against the board: refs mapped back to its raised
 * cards (an unknown ref, or a card already in an earlier theme, dropped),
 * each theme's teams from its cards (in the board's team order), and a
 * theme kept only when its name is there and two or more teams raised it.
 * At most OVERALL_AI_THEMES_MAX.
 */
export function themesFromOverallAi(
  board: OverallBoard,
  refs: ReadonlyMap<string, string>,
  themes: readonly { name: string; cardRefs: readonly string[]; why?: string }[]
): FoundTheme[] {
  const teams = boardTeams(board) ?? [];
  const teamOfCard = new Map(raisedCards(board).map(({ card, team }) => [card.id, team]));
  const used = new Set<string>();
  const out: FoundTheme[] = [];
  for (const t of themes) {
    const name = t.name.replace(/\s+/g, " ").trim().slice(0, OVERALL_AI_NAME_MAX).trim();
    if (!name) continue;
    const cardIds: string[] = [];
    for (const ref of t.cardRefs) {
      const id = refs.get(ref);
      if (!id || used.has(id) || cardIds.includes(id) || !teamOfCard.has(id)) continue;
      cardIds.push(id);
    }
    const raisedBy = new Set(cardIds.map((id) => teamOfCard.get(id) as string));
    if (raisedBy.size < SHARED_THEME_MIN_TEAMS) continue;
    for (const id of cardIds) used.add(id);
    const why = t.why?.replace(/\s+/g, " ").trim().slice(0, OVERALL_AI_WHY_MAX).trim();
    out.push({
      name,
      teams: teams.filter((team) => raisedBy.has(team)),
      cardIds,
      ...(why ? { why } : {}),
    });
    if (out.length >= OVERALL_AI_THEMES_MAX) break;
  }
  return out;
}

/* ── The Markdown's sections ───────────────────────────────────────── */

const oneLine = (v: string) => v.replace(/\s*[\r\n]+\s*/g, " ").trim();

const withVotes = (card: RetroCard) =>
  card.votes > 0
    ? `${oneLine(card.text)} (${card.votes} ${card.votes === 1 ? "vote" : "votes"})`
    : oneLine(card.text);

/**
 * An overall board's own Markdown: "## Teams", with the cards each team
 * raised (and the actions each takes), and "## Raised by more than one
 * team", closed by the credit. Empty for any other board.
 */
export function overallMarkdown(board: OverallBoard): string[] {
  const teams = boardTeams(board);
  if (!teams) return [];
  const lines = ["", "## Teams", "", listAnd([...teams]) + "."];
  for (const group of cardsByTeam(board)) {
    lines.push("", `### ${oneLine(teamGroupLabel(group.team))}`, "");
    if (group.cards.length === 0) {
      lines.push("No cards.");
      continue;
    }
    const sorted = [...group.cards].sort((a, b) => b.votes - a.votes);
    for (const card of sorted) {
      lines.push(`- ${card.isActionItem ? "Action: " : ""}${withVotes(card)}`);
    }
  }
  const shared = sharedThemes(board);
  const text = new Map(board.cards.map((c) => [c.id, c.text]));
  lines.push("", "## Raised by more than one team", "");
  if (shared.length === 0) lines.push("Nothing yet.");
  for (const theme of shared) {
    const cards = theme.cardIds.map((id) => `“${oneLine(text.get(id) ?? "")}”`).join("; ");
    lines.push(`- ${oneLine(sharedThemeLine(theme))} (${listAnd(theme.teams)}): ${cards}`);
  }
  lines.push("", overallRetroCreditLine());
  return lines;
}

/** An action's team as the Markdown's actions say it: the team, "All teams" or "No team yet". */
export function actionTeamText(card: RetroCard, board: OverallBoard): string {
  const team = teamIn(card, boardTeams(board));
  return team ? (team === ALL_TEAMS ? ALL_TEAMS_LABEL : team) : "No team yet";
}

/** The column a team's items go in when the host picks none. */
export const TEAM_ITEMS_COLUMN = OVERALL_COLUMNS.between;
/** The column a shared theme's card goes in. */
export const THEMES_COLUMN = OVERALL_COLUMNS.system;
