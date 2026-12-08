/**
 * Reteaming's Markdown export: the change shown, with who moves, the team
 * sizes, the checklist, the notes and the credit line.
 */

import { NOT_IN_TEAMS, STATUS_LABELS, dayLabel, teamSizes } from "@/lib/reteaming/model";
import { RETEAMING_CREDIT, WHEN_LABELS, patternOf } from "@/lib/reteaming/patterns";
import type { Reteaming } from "@/lib/stores/workspace-types";

/** A table cell: one line, its pipes escaped. */
const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();

export function reteamingToMarkdown(r: Reteaming | null): string {
  if (!r) return "# Reteaming\n\nNo team change planned yet.\n";
  const lines: string[] = [`# ${cell(r.title)}`, ""];
  lines.push(
    [patternOf(r.pattern).name, STATUS_LABELS[r.status], dayLabel(r.date)]
      .filter(Boolean)
      .join(" · ")
  );
  if (r.why) lines.push("", r.why.trim());

  lines.push("", "## Who moves", "");
  if (r.people.length === 0) lines.push("Nobody is listed yet.");
  else {
    lines.push("| Person | From | To | Role |", "| --- | --- | --- | --- |");
    for (const p of r.people) {
      lines.push(
        `| ${cell(p.label)} | ${cell(p.from ?? NOT_IN_TEAMS)} | ${cell(p.to ?? NOT_IN_TEAMS)} | ${cell(
          p.role ?? ""
        )} |`
      );
    }
  }

  lines.push("", "## Team sizes", "", "| Team | Before | After |", "| --- | --- | --- |");
  for (const s of teamSizes(r)) lines.push(`| ${cell(s.team)} | ${s.before} | ${s.after} |`);

  lines.push("", "## Checklist", "");
  if (r.checklist.length === 0) lines.push("No lines yet.");
  for (const c of r.checklist) {
    const extra = [c.owner, dayLabel(c.due)].filter(Boolean).join(", ");
    lines.push(
      `- [${c.done ? "x" : " "}] ${WHEN_LABELS[c.when]}: ${c.text.trim()}${extra ? ` (${extra})` : ""}`
    );
  }

  if (r.notes) lines.push("", "## Notes", "", r.notes.trim());
  lines.push("", `_${RETEAMING_CREDIT.text} ${RETEAMING_CREDIT.url}_`, "");
  return lines.join("\n");
}
