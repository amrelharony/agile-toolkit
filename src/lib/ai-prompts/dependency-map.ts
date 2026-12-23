import type { PromptDefinition } from "./types";
import { buildPreamble, sanitizePromptCell, wrapUserContent } from "./prompt-utils";

interface Node {
  id: string;
  label: string;
  team?: string;
  description?: string;
}

interface Edge {
  from: string;
  to: string;
  kind: string;
  status?: string;
  due?: string;
  owner?: string;
}

export function generateDependencyMapPrompts(data: {
  nodes: Node[];
  edges: Edge[];
  cycles: string[][];
  /** Node ids on the longest chain of open blocking links, provider first. */
  longestChain: string[];
  /** Links due before one they wait on, as sentences. */
  checkDates: string[];
}): PromptDefinition[] {
  if (data.nodes.length === 0) return [];
  // R5: every node label / team / description / edge kind is user-typed.
  // Sanitize per-cell, then wrap the composed structured blocks in
  // <user_content> so a determined injector can't close the wrapper.
  const label = (id: string) =>
    sanitizePromptCell(data.nodes.find((n) => n.id === id)?.label ?? id, 80);
  const nodeList = data.nodes
    .map(
      (n) =>
        `- ${sanitizePromptCell(n.label, 80)}${n.team ? ` [${sanitizePromptCell(n.team, 40)}]` : ""}${
          n.description ? ` — ${sanitizePromptCell(n.description, 120)}` : ""
        }`
    )
    .join("\n");
  const edgeList = data.edges
    .map((e) => {
      const facts = [
        sanitizePromptCell(e.status ?? "open", 24),
        e.due ? `due ${sanitizePromptCell(e.due, 10)}` : "no due date",
        e.owner?.trim() ? `owner ${sanitizePromptCell(e.owner, 60)}` : "no owner",
      ];
      return `- ${label(e.from)} ${sanitizePromptCell(e.kind, 24)} ${label(e.to)} (${facts.join(", ")})`;
    })
    .join("\n");
  const chainText =
    data.longestChain.length > 1 ? data.longestChain.map(label).join(" → ") : "(none)";
  const dateText =
    data.checkDates.length === 0
      ? "None."
      : data.checkDates.map((t) => `- ${sanitizePromptCell(t, 300)}`).join("\n");
  const cycleText =
    data.cycles.length === 0
      ? "None detected."
      : data.cycles
          .slice(0, 3)
          .map((c) => c.map(label).join(" → "))
          .join("\n");
  const wrappedNodes = wrapUserContent(nodeList || "(none)");
  const wrappedEdges = wrapUserContent(edgeList || "(none)");

  return [
    {
      id: "dep-risk",
      title: "Dependency Risk Assessment",
      description: "Surface risky dependencies and recommend breakdown strategies.",
      prompt:
        buildPreamble(
          "Dependency Map",
          `${data.nodes.length} nodes, ${data.edges.length} edges. Longest chain of open blocking links: ${Math.max(0, data.longestChain.length - 1)}. It is the chain with the most links, not the one that takes longest.`
        ) +
        `## Nodes\n\n${wrappedNodes}\n\n## Edges\n\n${wrappedEdges}\n\n## Longest chain\n\n${wrapUserContent(chainText)}\n\n## Due before a link they wait on\n\n${wrapUserContent(dateText)}\n\n## Cycles\n\n${cycleText}\n\n## Questions\n\n1. Where is coordination overhead highest?\n2. Which dependencies could be eliminated by splitting work differently?\n3. Which due dates should be agreed again, and with whom?\n4. If cycles exist, propose how to break them.`,
    },
    {
      id: "dep-ownership",
      title: "Cross-Team Coordination",
      description: "Coach on how to coordinate across team boundaries.",
      prompt:
        buildPreamble(
          "Dependency Map",
          "It lists who waits on whom, with each link's status, due date and owner."
        ) +
        `## Nodes\n\n${wrappedNodes}\n\n## Edges\n\n${wrappedEdges}\n\n## Questions\n\n1. Who should own the links that nobody owns yet?\n2. What rituals (Scrum of Scrums, async sync docs) best fit this shape?\n3. Which dependencies warrant a dedicated integration story?`,
    },
  ];
}
