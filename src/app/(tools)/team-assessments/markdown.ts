/**
 * A Team Assessments round as Markdown, for the Export button: the
 * engine's export (title, date, "N people answered; totals only, nothing
 * per person", the dimension and statement tables, the kept summary and
 * the credit), with the round's verdict after its date line, where it was
 * sent (only sends whose card or impediment is still there) and its note.
 * Every cell goes through `mdCell`. Pure.
 */

import { assessmentMarkdown } from "@/lib/assessments/markdown";
import type { RoundScore } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { mdCell } from "@/lib/realtime/vote-room/wire";
import type { AssessmentRound, HandoffRouteId } from "@/lib/stores/workspace-types";
import type { Verdict } from "@/lib/team-assessments/verdict";

/** How each route a round can go on is named in the export. */
const ROUTE_NAMES: Partial<Record<HandoffRouteId, string>> = {
  "retro-topic": "Retro topic",
  "retro-action": "Retro action",
  impediment: "Impediment",
};

export interface TeamAssessmentMarkdownOptions {
  inst: AssessmentInstrument;
  score: RoundScore;
  verdict: Verdict;
  /** The round compared with, scored the same way. */
  compare?: RoundScore | null;
  /** The routes the round itself went on, live ones only. */
  sent?: readonly HandoffRouteId[];
  /** Each focus line's live routes, by dimension id. */
  focusSent?: Readonly<Record<string, readonly HandoffRouteId[]>>;
}

/** The export's file name: "team-assessment-<check>-<date>". */
export function markdownFilename(round: Pick<AssessmentRound, "instrumentId" | "date">): string {
  return `team-assessment-${round.instrumentId}-${round.date}`;
}

export function teamAssessmentMarkdown(
  round: AssessmentRound,
  o: TeamAssessmentMarkdownOptions
): string {
  const base = assessmentMarkdown(o.inst, o.score, {
    name: round.name,
    date: round.date,
    ...(o.compare ? { compare: o.compare } : {}),
    ...(round.summary ? { summary: round.summary } : {}),
  });
  const lines = base.trimEnd().split("\n");
  // The verdict goes after the date line (or the title's block without one).
  const dateAt = lines.findIndex((l) => l.startsWith("Date: "));
  const verdict = [mdCell(o.verdict.text), ...(o.verdict.note ? [mdCell(o.verdict.note)] : [])];
  lines.splice(dateAt >= 0 ? dateAt + 1 : 2, 0, ...verdict);

  const sent: string[] = [];
  for (const route of o.sent ?? []) {
    sent.push(`- The round: ${ROUTE_NAMES[route] ?? route}`);
  }
  for (const f of round.summary?.focus ?? []) {
    const label = o.inst.dimensions.find((d) => d.id === f.dimensionId)?.label ?? f.dimensionId;
    for (const route of o.focusSent?.[f.dimensionId] ?? []) {
      sent.push(`- ${mdCell(label)}: ${ROUTE_NAMES[route] ?? route}`);
    }
  }
  if (sent.length > 0) lines.push("", "## Sent to", "", ...sent);
  if (round.note?.trim()) lines.push("", "## Notes", "", mdCell(round.note));
  return `${lines.join("\n").trimEnd()}\n`;
}
