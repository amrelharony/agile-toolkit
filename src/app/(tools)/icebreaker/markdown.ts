import { icebreakers, type IceBreaker } from "@/lib/constants/icebreakers";
import { plural } from "@/lib/charts/chart-text";
import type { GameSession } from "@/lib/icebreaker/session";
import { daysAgoText } from "./filter";
import { peopleLabel } from "./sizes";
import type { IcebreakerUse } from "./store";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const byId = new Map(icebreakers.map((ib) => [ib.id, ib]));

export interface IcebreakerMarkdownInput {
  /** The activity on screen, if any. */
  selected: IceBreaker | null;
  /** The headcount filtered on; null for any size. */
  people: number | null;
  /** Favourite catalog ids. */
  favorites: readonly string[];
  /** Recorded uses, any order. */
  used: readonly IcebreakerUse[];
  /** The game played on the page in this tab, if one started. */
  game?: IcebreakerGameMarkdown | null;
}

/** The game played here, as the export shows it. */
export interface IcebreakerGameMarkdown {
  /** The activity's name. */
  name: string;
  mode?: "one-screen" | "live";
  /** The rounds the session log kept, oldest first. */
  rounds: readonly { n: number; prompt: string; totals: readonly number[]; note?: string }[];
  /** Players and their scores, when the game keeps score. */
  scores?: readonly { name: string; score: number }[];
  /** Lines about the game as a whole (an escape's time, the bingo words called). */
  summary?: readonly string[];
}

/** "12:05" for a number of seconds. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The built-in escape chain's locks. */
const ESCAPE_LOCKS = 4;
/** What a hint adds to an escape's time with hints, in seconds. */
const HINT_SECONDS = 60;

/**
 * The game played in this tab, as the export shows it: its rounds, the
 * drawing game's scores, the bingo words called and an escape's time.
 */
export function gameMarkdownOf(session: GameSession, name: string): IcebreakerGameMarkdown {
  const out: IcebreakerGameMarkdown = { name, mode: session.mode, rounds: session.log };
  if (session.game === "draw" && session.players.length > 0) {
    out.scores = session.players.map((p, i) => ({ name: p, score: session.scores[i] ?? 0 }));
  }
  const summary: string[] = [];
  if (session.game === "bingo" && session.bingo) {
    const b = session.bingo;
    summary.push(
      `${b.title ? `${b.title}: ` : ""}${b.called.length} of ${b.words.length} words called, on ${b.size}×${b.size} cards.`
    );
  }
  const run = session.game === "escape" ? session.escape : undefined;
  if (run?.finishedAt) {
    const seconds = Math.max(0, (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000);
    const hints = Object.values(run.hints).reduce((sum, n) => sum + n, 0);
    summary.push(
      `Opened ${run.opened ?? 0} of ${ESCAPE_LOCKS} locks in ${clockText(seconds)} with ${plural(run.players, "player")}${
        hints > 0
          ? `, and ${plural(hints, "hint")}: ${clockText(seconds + hints * HINT_SECONDS)} with hints.`
          : "."
      }`
    );
  }
  if (summary.length > 0) out.summary = summary;
  return out;
}

/** "## Played here": the game's rounds and totals, and the scores. */
function playedHere(game: IcebreakerGameMarkdown): string[] {
  const how =
    game.mode === "live"
      ? "on everyone's phones"
      : game.mode === "one-screen"
        ? "on this screen"
        : "here";
  const lines = ["## Played here", "", `${md(game.name)}, ${how}.`, ""];
  if (game.summary && game.summary.length > 0) lines.push(...game.summary.map(md), "");
  if (game.rounds.length === 0) {
    if (!game.summary?.length) lines.push("No rounds saved.", "");
  } else {
    lines.push(
      "| Round | Asked | Counted | Note |",
      "|---:|---|---|---|",
      ...game.rounds.map(
        (r) =>
          `| ${r.n} | ${md(r.prompt)} | ${
            r.totals.length > 0 ? r.totals.join(" · ") : "Not counted"
          } | ${md(r.note)} |`
      ),
      ""
    );
  }
  if (game.scores && game.scores.length > 0) {
    lines.push(
      "| Player | Score |",
      "|---|---:|",
      ...game.scores.map((s) => `| ${md(s.name)} | ${s.score} |`),
      ""
    );
  }
  return lines;
}

/**
 * A facilitation card for the chosen warm-up (time, people, energy, how to
 * run it), then the team's favourites and what it used lately: something
 * to paste into the meeting invite or the team's wiki.
 */
export function toMarkdown(
  { selected, people, favorites, used, game }: IcebreakerMarkdownInput,
  now: Date = new Date()
): string {
  const lines = [`# Icebreaker — ${mdDate(now)}`, ""];

  if (selected) {
    lines.push(
      `## ${md(selected.name)}`,
      "",
      `${capital(selected.category)} · ${selected.timeMinutes} min · ${peopleLabel(
        selected
      )} · ${selected.energyLevel} energy`,
      "",
      md(selected.description),
      "",
      `**How to run it:** ${md(selected.instructions)}`,
      ""
    );
    if (people !== null) lines.push(`Planned for ${plural(people, "person", "people")}.`, "");
  } else {
    lines.push("No activity picked yet.", "");
  }

  if (game) lines.push(...playedHere(game));

  const favs = favorites.map((id) => byId.get(id)).filter((ib): ib is IceBreaker => Boolean(ib));
  lines.push("## Favorites", "");
  if (favs.length === 0) lines.push("No favorites yet.", "");
  else {
    lines.push(
      ...favs.map((ib) => `- ${md(ib.name)} (${ib.timeMinutes} min, ${peopleLabel(ib)})`),
      ""
    );
  }

  const rows = [...used]
    .filter((u) => byId.has(u.icebreakerId))
    .sort((a, b) => Date.parse(b.usedAt) - Date.parse(a.usedAt));
  // Every use, as on the page: "recent" means the last two weeks only.
  lines.push("## History", "");
  if (rows.length === 0) lines.push("Nothing recorded yet.");
  else {
    lines.push(
      "| Date | Activity | Minutes | When |",
      "|---|---|---:|---|",
      ...rows.map(
        (u) =>
          `| ${mdDate(new Date(u.usedAt))} | ${md(byId.get(u.icebreakerId)?.name)} | ${
            u.minutes
          } | ${daysAgoText(u.usedAt, now)} |`
      )
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
