import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, sanitizePromptCell, wrapUserContent } from "./prompt-utils";

interface PiTeam {
  id: string;
  name: string;
  /** Points per iteration; left out when the team hasn't set one. */
  velocity?: number;
  description?: string;
}

interface PiItem {
  teamId: string;
  iteration: number;
  title: string;
  points?: number;
  kind: "feature" | "dependency" | "risk";
  description?: string;
}

export function generatePiPlanningPrompts(data: {
  teams: PiTeam[];
  items: PiItem[];
  iterations: number;
  /** The iteration (from 1) kept for innovation and planning, when the board has one. */
  ipIteration?: number;
  overloads: { teamId: string; iteration: number; planned: number; capacity: number }[];
}): PromptDefinition[] {
  if (data.teams.length === 0) return [];
  const teamName = (id: string) => data.teams.find((t) => t.id === id)?.name ?? id;
  const table = formatTable(
    ["Team", "Iteration", "Planned", "Capacity", "%"],
    data.overloads.map((o) => [
      teamName(o.teamId),
      o.iteration + 1,
      o.planned,
      o.capacity,
      // Guard against div-by-zero — capacity is filtered to >0 in the client,
      // but a corrupted persisted state could surface a 0 here.
      o.capacity > 0 ? `${Math.round((o.planned / o.capacity) * 100)}%` : "n/a",
    ])
  );
  const teamTable = formatTable(
    ["Team", "Velocity", "Description"],
    data.teams.map((t) => [t.name, t.velocity || "Not set", (t.description ?? "—").slice(0, 80)])
  );
  // Item titles, descriptions, and (resolved) team names are user-typed.
  // Sanitize each and wrap the whole block in <user_content> so the AI
  // treats them as data rather than instructions.
  const risksDeps = data.items.filter((i) => i.kind !== "feature");
  const risksBlock =
    risksDeps.length === 0
      ? "(none tracked)"
      : wrapUserContent(
          risksDeps
            .slice(0, 50)
            .map(
              (i) =>
                `- [${i.kind}] ${sanitizePromptCell(i.title, 120)}${i.description ? ` — ${sanitizePromptCell(i.description, 80)}` : ""} (${sanitizePromptCell(teamName(i.teamId), 40)}, iter ${i.iteration + 1})`
            )
            .join("\n")
        );
  return [
    {
      id: "pi-balance",
      title: "Load Balancing Review",
      description: "Coach on rebalancing work across teams and iterations.",
      prompt:
        buildPreamble(
          "PI Planning Board",
          "PI planning balances features across team capacity over N iterations."
        ) +
        `## Teams\n\n${teamTable}\n\n${data.ipIteration ? `Iteration ${data.ipIteration} is for innovation and planning (IP): it is meant to stay free of features and isn't counted as capacity.\n\n` : ""}## Overloads\n\n${table || "(none)"}\n\n## Questions\n\n1. Which overloads are most severe?\n2. How would you rebalance without slipping commitments?\n3. What's the right contingency buffer for a ${data.iterations}-iteration PI?`,
    },
    {
      id: "pi-risks",
      title: "Dependency & Risk Review",
      description: "Surface hidden risks and cross-team dependencies.",
      prompt:
        buildPreamble(
          "PI Planning Board",
          "Cross-team dependencies are the top cause of PI failure."
        ) +
        `## Risks/Deps\n\n${risksBlock}\n\n## Questions\n\n1. Which dependencies should be resolved before PI start?\n2. Which risks warrant an owner and mitigation plan?\n3. What's one structural change that would reduce cross-team coupling?`,
    },
  ];
}
