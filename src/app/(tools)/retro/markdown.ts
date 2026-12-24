import type { BoardState, RetroCard } from "./types";
import type { FactLine } from "./facts-text";
import { themeCardTexts, type KeywordTheme } from "./themes";
import { sortedByVotes } from "./helpers";
import {
  isSeismograph,
  momentCards,
  placedCards,
  seismographDays,
  seismographMarkdown,
  type MoodPoint,
  type SeismographDay,
} from "@/lib/retro/seismograph";
import {
  celebrationGridCreditLine,
  celebrationGridMarkdown,
  gridCells,
  isCelebrationGrid,
} from "@/lib/retro/celebration-grid";
import { votesWithGroup } from "@/lib/retro/cards";
import { actionTeamText, overallMarkdown } from "@/lib/retro/overall";
import { boardTeams } from "@/lib/retro/overall-format";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A list item's text on one line. */
function oneLine(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .trim();
}

const votesText = (n: number) => `${n} ${n === 1 ? "vote" : "votes"}`;

/**
 * "Pair on flaky tests (3 votes)", or "(7 votes with its group)" when the
 * cards under it have some; no count before anyone has voted.
 */
function withVotes(card: RetroCard, total: number = card.votes): string {
  const text = oneLine(card.text);
  if (total <= 0) return text;
  return `${text} (${votesText(total)}${total > card.votes ? " with its group" : ""})`;
}

export interface MarkdownExtra {
  /** The sprint the retro looks back on, for the title. */
  sprintName?: string;
  /** The facts the retro opened with (facts-text.ts). */
  facts?: readonly FactLine[];
  /** The board's common words (themes.ts). */
  themes?: readonly KeywordTheme[];
  /**
   * An Emotional Seismograph board's days and the team's mood on them (the
   * host's page passes both). Without it the section shows only when a card
   * has a day, on Day 0–9.
   */
  seismograph?: { days: readonly SeismographDay[]; mood?: readonly MoodPoint[] };
}

/** How many cards the summary names under "Most votes", and how many common words. */
export const SUMMARY_TOP_CARDS = 3;
export const SUMMARY_THEMES = 5;

/**
 * The summary at the top: the retro in three lines, for a chat message or
 * the head of a wiki page, worked out from the board with no AI. The cards
 * with the most votes, their group's included (each with its column), the words several cards share
 * (when the caller found any), and the actions with their owners. The
 * sections below it are the full record. A line with nothing to say is left
 * out, except the actions: a retro that agreed none should say so.
 */
function summarySection(
  state: Pick<BoardState, "format" | "cards">,
  themes: readonly KeywordTheme[]
): string[] {
  const column = new Map(state.format.columns.map((c) => [c.key, oneLine(c.label)]));
  const votesOf = votesWithGroup(state.cards);
  const voted = sortedByVotes(
    state.cards.filter((c) => c.groupedWith === null && votesOf(c) > 0),
    state.cards
  );
  const actions = sortedByVotes(
    state.cards.filter((c) => c.isActionItem),
    state.cards
  );
  const lines = ["", "## Summary", ""];
  if (voted.length > 0) {
    const top = voted.slice(0, SUMMARY_TOP_CARDS).map((c) => {
      const votes = votesText(votesOf(c));
      const where = column.get(c.columnKey);
      return `${oneLine(c.text)} (${where ? `${votes}, ${where}` : votes})`;
    });
    lines.push(`- **Most votes:** ${top.join("; ")}`);
  }
  if (themes.length > 0) {
    const words = themes.slice(0, SUMMARY_THEMES).map((t) => {
      const n = t.cardIds.length;
      return `${oneLine(t.keyword)} (${n} ${n === 1 ? "card" : "cards"})`;
    });
    lines.push(`- **Common words:** ${words.join(", ")}`);
  }
  lines.push(
    actions.length === 0
      ? "- **Actions:** none agreed yet"
      : `- **Actions:** ${actions
          .map((a) => `${oneLine(a.text)} (${oneLine(a.assignee) || "no owner yet"})`)
          .join("; ")}`
  );
  return lines;
}

/** "- **Sprint goal:** Partly met: “…”." for each fact. */
function factsSection(facts: readonly FactLine[]): string[] {
  return ["", "## Facts", "", ...facts.map((f) => `- **${f.label}:** ${oneLine(f.sentence)}`)];
}

/** "- flaky (3 cards): Flaky UI tests; Flaky deploys; …" for each common word. */
function themesSection(themes: readonly KeywordTheme[], cards: readonly RetroCard[]): string[] {
  return [
    "",
    "## Common words",
    "",
    ...themes.map((t) => {
      const n = t.cardIds.length;
      const list = themeCardTexts(t, cards).map(oneLine);
      return `- ${oneLine(t.keyword)} (${n} ${n === 1 ? "card" : "cards"}): ${list.join("; ")}`;
    }),
  ];
}

/**
 * The retro board as Markdown, for the team wiki or the sprint channel: the
 * sprint in the title, a three-line summary (the most-voted cards, the
 * common words, the actions with their owners), the facts the retro opened
 * with (when the board has a sprint), one section per column (most-voted
 * first, grouped cards nested under their parent), on an Emotional
 * Seismograph board its cards day by day, on a Celebration Grid its cells
 * with the practice's credit, on an overall retro its teams with the cards
 * each raised and what more than one team raised, the action items with
 * their owners (and, on an overall retro, the team that takes each), then
 * the common words across the cards. The visitor room calls it with the
 * board and its common words (no sprint, facts or teams), and gets the
 * same summary.
 */
export function toMarkdown(
  state: Pick<BoardState, "format" | "cards" | "teams">,
  now: Date = new Date(),
  extra: MarkdownExtra = {}
): string {
  const sprint = extra.sprintName ? oneLine(extra.sprintName) : "";
  const title = `# Retro — ${sprint ? `${sprint} — ` : ""}${mdDate(now)} (${oneLine(state.format.name)})`;
  const facts = extra.facts && extra.facts.length > 0 ? factsSection(extra.facts) : [];
  if (state.cards.length === 0) {
    const credit = isCelebrationGrid(state) ? `\n${celebrationGridCreditLine()}\n` : "";
    return `${[title, ...facts].join("\n")}\n\nNo cards on the board yet.\n${credit}`;
  }

  const votesOf = votesWithGroup(state.cards);
  const lines = [title, ...summarySection(state, extra.themes ?? []), ...facts];
  for (const col of state.format.columns) {
    const cards = state.cards.filter((c) => c.columnKey === col.key);
    const top = sortedByVotes(
      cards.filter((c) => c.groupedWith === null),
      state.cards
    );
    lines.push("", `## ${oneLine(col.label)}`, "");
    if (top.length === 0) {
      lines.push("No cards.");
      continue;
    }
    for (const card of top) {
      lines.push(`- ${withVotes(card, votesOf(card))}`);
      for (const child of sortedByVotes(cards.filter((c) => c.groupedWith === card.id))) {
        lines.push(`  - ${withVotes(child)}`);
      }
    }
  }

  if (isSeismograph(state)) {
    const moments = momentCards(state.cards);
    if (extra.seismograph || moments.some((m) => m.day !== undefined)) {
      const days = extra.seismograph?.days ?? seismographDays(null);
      lines.push(
        ...seismographMarkdown(placedCards(moments, days), days, extra.seismograph?.mood ?? [])
      );
    }
  }

  if (isCelebrationGrid(state)) lines.push(...celebrationGridMarkdown(gridCells(state)));

  // An overall retro's teams and what more than one of them raised.
  const overall = boardTeams(state) !== null;
  if (overall) lines.push(...overallMarkdown(state));

  const actions = sortedByVotes(
    state.cards.filter((c) => c.isActionItem),
    state.cards
  );
  lines.push("", "## Action items", "");
  if (actions.length === 0) lines.push("No action items yet.");
  for (const a of actions) {
    const owner = oneLine(a.assignee);
    const team = overall ? ` — Team: ${oneLine(actionTeamText(a, state))}` : "";
    lines.push(`- ${oneLine(a.text)} — ${owner ? `Owner: ${owner}` : "No owner yet"}${team}`);
  }
  if (extra.themes && extra.themes.length > 0) {
    lines.push(...themesSection(extra.themes, state.cards));
  }
  return `${lines.join("\n")}\n`;
}
