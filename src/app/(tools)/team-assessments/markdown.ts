/**
 * A Team Assessments round as Markdown, for the Export button: the
 * engine's export (title, date, "N people answered; totals only, nothing
 * per person", the dimension and statement tables, the kept summary and
 * the credit), with the round's verdict after its date line, where it was
 * sent (only sends whose card or impediment is still there) and its note.
 *
 * Since P3.1b: a paired Zombie Scrum round carries "## Team and
 * stakeholders" (both views by area, a notable gap reading "views
 * differ"); a Team dynamics round may carry the Psych Safety line as a
 * note (never part of the check's scores); and a coach's own conflict view
 * says "One person's view." under its title, with its trend and its "For
 * you" lines, and never a "Sent to" section.
 * Every cell goes through `mdCell`. Pure.
 */

import { answeredText, changeText, scoreText } from "@/lib/assessments/format";
import { assessmentMarkdown } from "@/lib/assessments/markdown";
import { compareScores, type RoundScore } from "@/lib/assessments/score";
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
  /** A paired Zombie Scrum round's two views, scored each on its own set. */
  paired?: { team: RoundScore; stakeholders: RoundScore } | null;
  /** The Psych Safety line beside a Team dynamics round: a note, not one of the check's scores. */
  psychSafety?: string | null;
  /** A conflict view's trend line ("Calming: from level 3 to 2 since …"), under its verdict. */
  trend?: string | null;
  /** A conflict view's "For you" lines: the level's meaning, its move and the coach's question. */
  forYou?: readonly string[] | null;
}

/** A pair's areas side by side: the team's score, the stakeholders', the gap. */
function pairLines(paired: { team: RoundScore; stakeholders: RoundScore }): string[] {
  const of = `of ${scoreText(paired.team.range.max)}`;
  const label = (id: string) =>
    paired.team.dimensions.find((d) => d.id === id)?.label ??
    paired.stakeholders.dimensions.find((d) => d.id === id)?.label ??
    id;
  const cell = (n: number | null) => (n === null ? "Too few answers" : `${scoreText(n)} ${of}`);
  const lines = ["| Area | The team | Stakeholders | Gap |", "|---|---|---|---|"];
  for (const c of compareScores(paired.team, paired.stakeholders)) {
    const gap =
      c.delta === null ? "" : `${changeText(c.delta)}${c.notable ? ", the views differ" : ""}`;
    lines.push(`| ${mdCell(label(c.id))} | ${cell(c.from)} | ${cell(c.to)} | ${gap} |`);
  }
  return lines;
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
  const own = round.audience === "self";
  if (own) {
    // One person's view: no "people answered; totals only" line, and it says whose it is.
    const answered = lines.findIndex((l) => l.startsWith(`${answeredText(o.score.responses)};`));
    if (answered >= 0) lines.splice(answered, 1);
    lines.splice(2, 0, "One person's view.");
  }
  // The verdict goes after the date line (or the title's block without one).
  const dateAt = lines.findIndex((l) => l.startsWith("Date: "));
  const verdict = [
    mdCell(o.verdict.text),
    ...(o.verdict.note ? [mdCell(o.verdict.note)] : []),
    ...(o.trend ? [mdCell(o.trend)] : []),
  ];
  lines.splice(dateAt >= 0 ? dateAt + 1 : 2, 0, ...verdict);

  if (o.paired) lines.push("", "## Team and stakeholders", "", ...pairLines(o.paired));
  if (o.psychSafety) {
    lines.push("", `Note: ${mdCell(o.psychSafety)} It isn't part of this check's scores.`);
  }
  if (o.forYou && o.forYou.length > 0) {
    lines.push("", "## For you", "", ...o.forYou.map((l) => `- ${mdCell(l)}`));
  }

  if (own) {
    if (round.note?.trim()) lines.push("", "## Notes", "", mdCell(round.note));
    return `${lines.join("\n").trimEnd()}\n`;
  }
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
