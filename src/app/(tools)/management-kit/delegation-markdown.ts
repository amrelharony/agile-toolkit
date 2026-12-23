/**
 * A delegation board as Markdown: its title, what it's for, the leader and
 * the team, a table of the decision areas with each one's level, when it
 * was agreed and its check-again day (an overdue one marked "(due)"), each
 * area's last round, its notes, a key of the seven levels and the
 * practice's credit line. A module of its own (decks, credit and model
 * only), so the Delegation tab, the kit's first tab, loads none of the sort
 * rules the Motivators and Values tabs' Markdown needs (./markdown).
 */

import { DELEGATION_LEVELS, levelDef, levelKeyLine } from "@/lib/management-kit/decks";
import { PRACTICE_NAMES } from "@/lib/management-kit/credit";
import { dayLabel, isOverdue, roundCounts } from "@/lib/management-kit/model";
import type { DelegationBoard } from "@/lib/stores/workspace-types";
import { cell, creditLine, oneLine } from "./markdown-parts";

/** A delegation board as Markdown; `today` (YYYY-MM-DD, "" for none) marks overdue checks. */
export function delegationMarkdown(b: DelegationBoard, { today }: { today: string }): string {
  const lines = [`# ${oneLine(b.title) || "Delegation board"}`, ""];
  if (b.note?.trim()) lines.push(oneLine(b.note), "");
  lines.push(`Leader: ${oneLine(b.leader)} · Team: ${oneLine(b.team)}`, "");
  if (b.areas.length === 0) {
    lines.push("No decision areas yet.", "");
  } else {
    lines.push("| Decision area | Level | Agreed | Check again by |", "|---|---|---|---|");
    for (const a of b.areas) {
      const level = a.level ? levelDef(a.level).short : "Not agreed";
      const due = isOverdue(a, today) ? " (due)" : "";
      lines.push(
        `| ${cell(a.text)} | ${cell(level)} | ${cell(dayLabel(a.agreedAt) || "–")} | ${cell(
          a.reviewBy ? `${dayLabel(a.reviewBy)}${due}` : "–"
        )} |`
      );
    }
    lines.push("");
    const rounds = b.areas.filter((a) => a.lastRound);
    if (rounds.length > 0) {
      lines.push("## Last round", "");
      for (const a of rounds) {
        const r = a.lastRound!;
        const p = a.previousRound;
        lines.push(
          `- ${oneLine(a.text)}: ${roundCounts(r)} (${r.responses} answered, ${dayLabel(r.at)})${
            p
              ? `; round before: ${roundCounts(p)} (${p.responses} answered, ${dayLabel(p.at)})`
              : ""
          }`
        );
      }
      lines.push("");
    }
    const notes = b.areas.filter((a) => a.situation?.trim() || a.note?.trim());
    if (notes.length > 0) {
      lines.push("## Notes", "");
      for (const a of notes) {
        const parts = [a.situation?.trim(), a.note?.trim()].filter(Boolean).map((t) => oneLine(t!));
        lines.push(`- ${oneLine(a.text)}: ${parts.join(" ")}`);
      }
      lines.push("");
    }
  }
  lines.push("## The seven levels", "");
  for (const l of DELEGATION_LEVELS) lines.push(levelKeyLine(l));
  lines.push("", creditLine(PRACTICE_NAMES.delegation), "");
  return lines.join("\n");
}
