/**
 * The Management Kit's Markdown, one export per tab's open item. A
 * delegation board: its title, what it's for, the leader and the team, a
 * table of the decision areas with each one's level, when it was agreed
 * and its check-again day (an overdue one marked "(due)"), each area's last
 * round, and a key of the seven levels. Each Management 3.0 export ends
 * with its practice's credit line.
 */

import { DELEGATION_LEVELS, levelDef } from "@/lib/management-kit/decks";
import { PRACTICE_NAMES, practiceCredit } from "@/lib/management-kit/credit";
import { dayLabel, isOverdue, roundCounts } from "@/lib/management-kit/model";
import type { DelegationBoard } from "@/lib/stores/workspace-types";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");

/** A practice's credit as one Markdown line: its words, then its link (as the Celebration Grid's). */
export function creditLine(name: string): string {
  const c = practiceCredit(name);
  const url = c.url?.trim();
  return url ? `${oneLine(c.text)} · ${url}` : oneLine(c.text);
}

/** A file name's slug: "delegation-checkout-squad". */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "board"
  );
}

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
        lines.push(
          `- ${oneLine(a.text)}: ${roundCounts(r)} (${r.responses} answered, ${dayLabel(r.at)})`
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
  for (const l of DELEGATION_LEVELS) lines.push(`${l.value}. **${l.term}**: ${l.meaning}`);
  lines.push("", creditLine(PRACTICE_NAMES.delegation), "");
  return lines.join("\n");
}
