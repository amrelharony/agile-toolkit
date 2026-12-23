/**
 * The Team Structure Game's Markdown export: the game shown, with its
 * people's labels, each structure's teams, the challenges table (with each
 * structure's mean and lowest score), the choice and the credit line.
 */

import { practiceCredit } from "@/lib/management-kit/credit";
import {
  TYPE_LABELS,
  compareStructures,
  incompleteComparison,
  ratingOf,
  structureOf,
} from "@/lib/meddlers/model";
import type { MeddlersGame } from "@/lib/stores/workspace-types";

/** A table cell: one line, its pipes escaped. */
const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
const score = (n: number | null | undefined) => (n === null || n === undefined ? "–" : String(n));

/** The credit line: Meddlers is a Management 3.0 practice; the cards and words are our own. */
export const MEDDLERS_CREDIT = practiceCredit("Meddlers");

export function gameToMarkdown(game: MeddlersGame | null): string {
  if (!game) return "# Team Structure Game\n\nNo game yet.\n";
  const lines: string[] = [`# ${cell(game.title)}`, ""];
  if (game.context) lines.push(game.context.trim(), "");
  lines.push("## People", "", game.people.map((p) => p.label).join(", ") || "Nobody yet.", "");

  lines.push("## Structures", "");
  if (game.structures.length === 0) lines.push("No structures yet.", "");
  for (const s of game.structures) {
    lines.push(`### ${cell(s.name)}${s.today ? " (how it is today)" : ""}`, "");
    if (s.teams.length === 0) lines.push("No teams yet.");
    for (const t of s.teams) {
      const people = t.people
        .map((id) => game.people.find((p) => p.id === id)?.label)
        .filter(Boolean)
        .join(", ");
      lines.push(
        `- ${t.name}${t.type ? ` (${TYPE_LABELS[t.type]})` : ""}: ${people || "nobody yet"}`
      );
    }
    if (s.note) lines.push("", s.note.trim());
    lines.push("");
  }

  if (game.challenges.length > 0 && game.structures.length > 0) {
    const header = ["Challenge", ...game.structures.map((s) => cell(s.name))];
    lines.push(
      "## Challenges",
      "",
      `| ${header.join(" | ")} |`,
      `| ${header.map(() => "---").join(" | ")} |`
    );
    for (const c of game.challenges) {
      const scores = game.structures.map((s) => score(ratingOf(game, s.id, c.id)?.score));
      lines.push(`| ${cell(c.text)} | ${scores.join(" | ")} |`);
    }
    const compare = compareStructures(game);
    lines.push(`| Mean | ${compare.map((x) => score(x.mean)).join(" | ")} |`);
    lines.push(`| Lowest | ${compare.map((x) => score(x.lowest)).join(" | ")} |`, "");
    const incomplete = incompleteComparison(game);
    if (incomplete) lines.push(incomplete, "");
  }

  const chosen = structureOf(game, game.chosenId);
  if (chosen) lines.push(`Chosen: ${chosen.name}.`, "");
  lines.push(`_${MEDDLERS_CREDIT.text} ${MEDDLERS_CREDIT.url}_`, "");
  return lines.join("\n");
}
