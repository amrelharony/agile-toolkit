import type { PromptDefinition } from "./types";
import { buildPreamble, cutNote, formatTable } from "./prompt-utils";

interface RunbookLite {
  name: string;
  owner?: string;
  /** Absent while not scored yet. */
  freshness?: number;
  completeness?: number;
  testedRecently?: boolean;
  /** null until all three answers are in. */
  hygiene: number | null;
  lastReviewedAt?: string;
  description?: string;
}

/**
 * A runbook not scored yet reads "not scored", never 3 / untested, and the
 * averages and counts say how many runbooks they cover (audit E20/T062).
 */
export function generateRunbookScorerPrompts(data: {
  runbooks: RunbookLite[];
  /** Over scored runbooks only; null when none is scored. */
  avgHygiene: number | null;
  scoredCount: number;
  staleCount: number;
  /** Runbooks with no freshness score yet (not counted as stale or fresh). */
  freshnessUnscored: number;
  untestedCount: number;
  /** Runbooks with Tested recently not answered yet. */
  testedUnanswered: number;
}): PromptDefinition[] {
  if (data.runbooks.length === 0) return [];

  const runbookTable = formatTable(
    [
      "Runbook",
      "Owner",
      "Freshness",
      "Completeness",
      "Tested",
      "Hygiene",
      "Last reviewed",
      "Description",
    ],
    // The ones that need work first; those not scored yet (scores end at 5) last.
    [...data.runbooks]
      .sort((a, b) => (a.hygiene ?? 6) - (b.hygiene ?? 6))
      .slice(0, 20)
      .map((r) => [
        r.name,
        r.owner ?? "—",
        r.freshness ?? "not scored",
        r.completeness ?? "not scored",
        r.testedRecently === undefined ? "not answered" : r.testedRecently ? "yes" : "no",
        r.hygiene === null ? "not scored" : r.hygiene.toFixed(2),
        r.lastReviewedAt ?? "no review date",
        (r.description ?? "—").slice(0, 80),
      ])
  );

  const total = data.runbooks.length;
  const runbookNote = cutNote(20, total, "runbooks, the lowest hygiene first");
  const hygieneLine =
    data.avgHygiene === null
      ? `Avg hygiene: none of the ${total} runbooks is fully scored yet.`
      : `Avg hygiene: ${data.avgHygiene.toFixed(2)} / 5 over ${data.scoredCount} of ${total} runbooks fully scored.`;
  const staleLine =
    `Stale runbooks: ${data.staleCount}` +
    (data.freshnessUnscored > 0 ? ` (${data.freshnessUnscored} without a freshness score).` : ".");
  const untestedLine =
    `Untested: ${data.untestedCount}` +
    (data.testedUnanswered > 0 ? ` (${data.testedUnanswered} not answered).` : ".");
  const unscoredNote =
    data.scoredCount < total
      ? `\n\n"not scored" / "not answered" means nobody has rated it yet: treat it as unknown, not as a 3 or as untested.`
      : "";

  return [
    {
      id: "runbook-hygiene-gaps",
      title: "Runbook hygiene gaps",
      description: "Identify the runbooks at greatest risk of failing on-call when needed.",
      prompt:
        buildPreamble("Runbook Maturity Scorer", `${hygieneLine} ${staleLine} ${untestedLine}`) +
        `## Runbooks\n\n${runbookTable}${runbookNote}${unscoredNote}\n\n## Questions\n\n1. Which runbooks have the worst hygiene and why?\n2. For each top-3 worst runbook, suggest a concrete next step (rewrite, drill, retire).\n3. Recommend a quarterly hygiene cadence for the team.\n4. Identify any pattern (single owner, missing tests, very old reviews) that suggests a structural fix.`,
    },
    {
      id: "triage-prioritization",
      title: "Triage prioritization",
      description: "Recommend how to sequence runbook hygiene work given finite team time.",
      prompt:
        buildPreamble(
          "Runbook Maturity Scorer",
          "Hygiene work competes with feature delivery. Sequencing matters."
        ) +
        `## Runbooks\n\n${runbookTable}${runbookNote}${unscoredNote}\n\n## Questions\n\n1. Which runbooks should be addressed first based on impact-weighted risk (untested + stale)?\n2. Estimate effort vs. risk reduction for each of the top 3 candidates.\n3. Recommend a "tested" definition the team should adopt.\n4. Suggest a 2-sprint cleanup plan.`,
    },
  ];
}
