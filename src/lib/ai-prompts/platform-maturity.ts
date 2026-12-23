import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";
import { buildWorkspaceContext } from "./cross-tool-context";
import type { Workspace } from "../stores/workspace-types";

interface PlatformDimensionData {
  id: string;
  label: string;
  /** 1-5, or null when the dimension isn't assessed yet. */
  score: number | null;
  description?: string;
}

/**
 * AI prompts for the Platform Engineering Maturity tool.
 *
 * The two prompts cover the typical platform-leader question loop:
 *   1. Where are the gaps?
 *   2. Where to invest next?
 *
 * A dimension not assessed yet reads "not assessed", never level 1, and
 * the average covers assessed dimensions only (audit T057).
 */
export function generatePlatformMaturityPrompts(
  data: {
    dimensions: PlatformDimensionData[];
  },
  workspace?: Workspace | null
): PromptDefinition[] {
  const assessed = data.dimensions.filter(
    (d): d is PlatformDimensionData & { score: number } => d.score !== null
  );
  if (assessed.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  const avg = assessed.reduce((a, d) => a + d.score, 0) / assessed.length;
  const coverage = `${assessed.length} of ${data.dimensions.length} dimensions assessed`;
  const unassessedNote =
    assessed.length < data.dimensions.length
      ? `\n\nDimensions marked "not assessed" have no score yet: treat them as unknown, not as weak.`
      : "";
  const dimTable = formatTable(
    ["Dimension", "Score", "Description"],
    data.dimensions.map((d) => [
      d.label,
      d.score === null ? "not assessed" : `${d.score}/5`,
      (d.description ?? "—").slice(0, 80),
    ])
  );

  return [
    {
      id: "platform-gaps",
      title: "Platform Gaps",
      description:
        "Identify the weakest 2-3 platform dimensions and explain the consequences of leaving them at the current level.",
      prompt:
        buildPreamble(
          "Platform Engineering Maturity",
          `Average maturity ${avg.toFixed(2)}/5 across ${coverage}.`
        ) +
        `## Dimensions\n\n${dimTable}${unassessedNote}${context}\n\n## Questions\n\n1. Identify the 2-3 weakest dimensions and the typical consequences of leaving them at this level (developer toil, cognitive load, incident risk, etc.).\n2. Are the gaps clustered (e.g. all "developer self-service") or spread evenly?\n3. What's a 1-paragraph "current state" summary you would share with engineering leadership?`,
    },
    {
      id: "platform-investment",
      title: "Investment Prioritization",
      description:
        "Recommend a 1-quarter sequenced investment plan focused on the highest-leverage dimensions.",
      prompt:
        buildPreamble(
          "Platform Engineering Maturity",
          `Avg ${avg.toFixed(2)}/5 across ${coverage} — ${assessed.filter((d) => d.score < 3).length} dimension(s) below "Repeatable" (3).`
        ) +
        `## Dimensions\n\n${dimTable}${unassessedNote}\n\n## Questions\n\n1. Pick the 2 highest-leverage dimensions to invest in next quarter and justify the choice.\n2. For each, name 2-3 concrete deliverables that would move it from level N to N+1.\n3. What do we deliberately NOT invest in this quarter, and why?${context}`,
    },
  ];
}
