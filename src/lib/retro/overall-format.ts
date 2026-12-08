/**
 * The overall retro's format and the readers of its two fields (the tools
 * plan's phase 3, P3.10): `RetroBoard.teams`, the 2 to 12 teams taking
 * part, and `RetroCard.team`, the team that raised a card or, on an action
 * item, the team that takes it (ALL_TEAMS for all of them). The retro has
 * no board normaliser, and the CRUD keeps a card's `team` without capping
 * it, so every read of either goes through these: the page, its Markdown
 * and JSON, Amr's verbs and the share link's import.
 *
 * Light on purpose (no store, no React, no theme words), so lib/retro/board
 * and the share import tell an overall board apart without loading the
 * rest of it (lib/retro/overall), and the page and list_state tell the
 * overall example's board apart (isOverallExampleBoard). The format itself is
 * lib/constants/retro-formats' OVERALL_RETRO_FORMAT; a test pins its id and
 * column keys to these.
 */

import { ALL_TEAMS, type RetroBoard, type RetroCard } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";

export { ALL_TEAMS };

/** The overall retro's format id. */
export const OVERALL_RETRO_FORMAT_ID = "overall";

/** Its three columns' keys. */
export const OVERALL_COLUMNS = {
  helps: "across-helps",
  between: "between-us",
  system: "system",
} as const;

/** How long a team's name can be. */
export const TEAM_NAME_MAX = 60;
/** How many teams an overall retro takes: at least two, at most twelve. */
export const OVERALL_TEAMS_MIN = 2;
export const OVERALL_TEAMS_MAX = 12;

/** How ALL_TEAMS reads on the page and in the export. */
export const ALL_TEAMS_LABEL = "All teams";

/** Whether a board runs as an overall retro: its format, with the three columns. */
export function isOverallRetro(
  board: { format?: { id?: unknown; columns?: unknown } | null } | null | undefined
): boolean {
  const format = board?.format;
  if (!format || format.id !== OVERALL_RETRO_FORMAT_ID) return false;
  const columns = Array.isArray(format.columns) ? format.columns : [];
  const keys = new Set(
    columns.map((c: unknown) => (c && typeof c === "object" ? (c as { key?: unknown }).key : null))
  );
  return Object.values(OVERALL_COLUMNS).every((k) => keys.has(k));
}

/** A letter (in any script) or a digit. Built at run time: the `u` flag is beyond the TypeScript target. */
const LETTER_OR_DIGIT = new RegExp("[\\p{L}\\p{N}]", "u");

/** The same team, ignoring case and spaces at the ends. */
export const teamKey = (name: string): string => name.trim().toLowerCase();

/**
 * A team's name as it can be kept: trimmed, at most TEAM_NAME_MAX
 * characters, with at least one letter or digit (so ALL_TEAMS is never
 * one). Null for anything else.
 */
export function cleanTeamName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  if (!name || name.length > TEAM_NAME_MAX || !LETTER_OR_DIGIT.test(name)) return null;
  return name;
}

/**
 * The teams a stored or linked list holds: each name cleaned, a bad one or
 * a repeat (ignoring case; the first spelling wins) left out, at most
 * OVERALL_TEAMS_MAX. Null when fewer than OVERALL_TEAMS_MIN are left.
 */
export function readTeams(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const name = cleanTeamName(item);
    if (!name || seen.has(teamKey(name))) continue;
    seen.add(teamKey(name));
    out.push(name);
    if (out.length >= OVERALL_TEAMS_MAX) break;
  }
  return out.length >= OVERALL_TEAMS_MIN ? out : null;
}

/** An overall board's teams (readTeams), or null: another format, or too few valid teams. */
export function boardTeams(
  board: Pick<RetroBoard, "teams"> & { format?: { id?: unknown; columns?: unknown } | null }
): string[] | null {
  return isOverallRetro(board) ? readTeams(board.teams) : null;
}

/** The board's spelling of `name` when it is one of `teams` (ignoring case), else undefined. */
export function matchTeam(teams: readonly string[] | null, name: unknown): string | undefined {
  if (!teams || typeof name !== "string") return undefined;
  const k = teamKey(name);
  return teams.find((t) => teamKey(t) === k);
}

/**
 * A card's team among `teams`: one of them, as the board spells it, or
 * ALL_TEAMS on an action item; undefined for anything else (no team, a
 * name past TEAM_NAME_MAX or not on the board, ALL_TEAMS on a card that
 * isn't an action).
 */
export function teamIn(
  card: Pick<RetroCard, "team" | "isActionItem">,
  teams: readonly string[] | null
): string | undefined {
  const raw = card.team;
  if (typeof raw !== "string" || raw.length > TEAM_NAME_MAX) return undefined;
  if (raw === ALL_TEAMS) return card.isActionItem === true && teams ? ALL_TEAMS : undefined;
  return matchTeam(teams, raw);
}

/** `card`'s team on `board` (teamIn, with the board's own teams). */
export function teamOf(
  card: Pick<RetroCard, "team" | "isActionItem">,
  board: Pick<RetroBoard, "teams"> & { format?: { id?: unknown; columns?: unknown } | null }
): string | undefined {
  return teamIn(card, boardTeams(board));
}

/** How a card's team reads: "All teams" for ALL_TEAMS, else its name. */
export function teamLabel(team: string): string {
  return team === ALL_TEAMS ? ALL_TEAMS_LABEL : team;
}

/** How much of a name that can't be a team's the refusal quotes. */
const SHOWN_NAME_MAX = 40;

/**
 * Why a list of teams can't start an overall retro, or null when it can:
 * 2 to 12 names, each a team name (cleanTeamName), none twice ignoring
 * case. A name that fails is quoted (its first SHOWN_NAME_MAX characters),
 * so it can be found. The format picker and tool.retro.start ask it.
 */
export function overallTeamsProblem(raw: readonly unknown[]): string | null {
  const seen = new Set<string>();
  for (const item of raw) {
    const name = cleanTeamName(item);
    if (!name) {
      const rule = `each team a name of up to ${TEAM_NAME_MAX} characters, with a letter or a number.`;
      // Name the one that fails, so it can be found and unpicked.
      const shown = typeof item === "string" ? item.replace(/\s+/g, " ").trim() : "";
      if (!shown) return `Give ${rule}`;
      const cut =
        shown.length > SHOWN_NAME_MAX ? `${cutText(shown, SHOWN_NAME_MAX - 1).trimEnd()}…` : shown;
      return `“${cut}” can't be a team's name: give ${rule}`;
    }
    if (seen.has(teamKey(name))) return `“${name}” is there twice. Give each team its own name.`;
    seen.add(teamKey(name));
  }
  if (seen.size < OVERALL_TEAMS_MIN) return `Add at least ${OVERALL_TEAMS_MIN} teams.`;
  if (seen.size > OVERALL_TEAMS_MAX) return `Add at most ${OVERALL_TEAMS_MAX} teams.`;
  return null;
}

/* ── The overall example ───────────────────────────────────────────── */

/** The overall example's teams. */
export const OVERALL_EXAMPLE_TEAMS = ["Checkout", "Payments", "Data"];

/**
 * Whether a board is the overall example's: an overall retro whose teams
 * are still the example's made-up three (ignoring case and order; there is
 * no control to change a board's teams). Clear example takes such a board
 * whole, the cards added to it too, so those names never become a real
 * overall retro's teams. Here, not with the example, so list_state can say
 * so without loading the page's parts.
 */
export function isOverallExampleBoard(board: {
  format?: { id?: unknown; columns?: unknown } | null;
  teams?: unknown;
}): boolean {
  if (!isOverallRetro(board)) return false;
  const teams = (Array.isArray(board.teams) ? board.teams : []).map((t: unknown) =>
    typeof t === "string" ? t.trim().toLowerCase() : ""
  );
  const example = OVERALL_EXAMPLE_TEAMS.map((t) => t.toLowerCase());
  return teams.length === example.length && example.every((t) => teams.includes(t));
}
