import type { PromptDefinition } from "./types";
import type { WorkflowDefinition } from "@/lib/stores/workspace-types";
import { lastDaysText } from "@/lib/flow/cycle";
import { buildPreamble, formatTable, newestFirst } from "./prompt-utils";

interface KCard {
  title: string;
  column: string;
  class: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  description?: string;
}

/** The card table's rows at most. */
const MAX_CARDS = 20;

export function generateKanbanPrompts(data: {
  cards: KCard[];
  wipLimits: Record<string, number>;
  /** Days from start to done, over the last `windowDays` days; null with too few cards to quote. */
  cycleAvg: number | null;
  cycleP85: number | null;
  windowDays: number;
  throughputLast7: number;
  /** The Definition of Workflow, when it describes the Flow board. */
  workflow?: WorkflowDefinition | null;
}): PromptDefinition[] {
  if (data.cards.length === 0) return [];
  const period = lastDaysText(data.windowDays);
  // A quiet period has no figures: say so, never "0.0d".
  const p85Line =
    data.cycleP85 === null
      ? `Too few cards with a start date finished in ${period} to quote a P85 cycle time.`
      : `P85 cycle time is ${data.cycleP85.toFixed(1)}d (cards finished in ${period}).`;
  const avgLine =
    data.cycleAvg === null ? "" : `Cycle avg ${data.cycleAvg.toFixed(1)}d in ${period}. `;
  const inFlight = data.cards.filter((c) => c.column !== "done" && c.column !== "backlog");
  const wipTable = formatTable(
    ["Column", "WIP Limit", "Current"],
    Object.entries(data.wipLimits).map(([col, lim]) => [
      col,
      lim,
      data.cards.filter((c) => c.column === col).length,
    ])
  );
  // What is moving now first, then what waits, then the latest finished: a
  // board keeps its done cards, and they would fill the table on their own.
  const ordered = [
    ...inFlight,
    ...data.cards.filter((c) => c.column === "backlog"),
    ...newestFirst(
      data.cards.filter((c) => c.column === "done"),
      (c) => c.completedAt
    ),
  ];
  const cardNote =
    ordered.length > MAX_CARDS
      ? `\n(Showing ${MAX_CARDS} of ${ordered.length} cards: those in flight first, then the backlog, then the latest done)`
      : "";
  const cardTable = `${formatTable(
    ["Title", "Column", "Class", "Description"],
    ordered
      .slice(0, MAX_CARDS)
      .map((c) => [c.title, c.column, c.class, (c.description ?? "—").slice(0, 80)])
  )}${cardNote}`;

  const workflow = data.workflow;
  const policyTable = workflow
    ? formatTable(
        ["Stage", "Enters when", "Leaves when"],
        (workflow.policies ?? []).map((p) => [p.stage, p.enter ?? "—", p.exit ?? "—"])
      )
    : "";
  const workflowPrompt: PromptDefinition[] = workflow
    ? [
        {
          id: "kanban-workflow",
          title: "Definition of Workflow Review",
          description: "Check the board's written policies against how cards actually flow.",
          prompt:
            buildPreamble(
              "Kanban Board",
              `Our Definition of Workflow. One work item: ${workflow.workItem ?? "not written"}. ${
                workflow.sle
                  ? `SLE: ${workflow.sle.pct}% within ${workflow.sle.days} days.`
                  : "No SLE yet."
              } ${p85Line}`
            ) +
            `## Policies\n\n${policyTable}\n\nWIP policy: ${workflow.wipPolicy ?? "—"}\nPull policy: ${workflow.pullPolicy ?? "—"}\nBlocker policy: ${workflow.blockerPolicy ?? "—"}\n\n## WIP Status\n\n${wipTable}\n\n## Questions\n\n1. Which policy is vague enough that two people would read it differently?\n2. ${
              !workflow.sle
                ? "What SLE could we set, and what would we have to finish or record first?"
                : data.cycleP85 === null
                  ? "Is the SLE one the team could keep, and what would tell us?"
                  : "Does the SLE match the P85 we actually see?"
            }\n3. Which stage has no exit policy, and what should it be?`,
        },
      ]
    : [];

  return [
    ...workflowPrompt,
    {
      id: "kanban-flow",
      title: "Flow Health Analysis",
      description: "Analyze cycle time, throughput, and WIP balance for flow efficiency.",
      prompt:
        buildPreamble(
          "Kanban Board",
          `${avgLine}${p85Line} Throughput last 7 days: ${data.throughputLast7}.`
        ) +
        `## WIP Status\n\n${wipTable}\n\n## Cards\n\n${cardTable}\n\n## Questions\n\n1. Where is flow getting stuck? Which column has disproportionate WIP?\n2. ${
          data.cycleP85 === null
            ? "What would we have to finish, or start recording, to know how long our cards take?"
            : "Is the cycle-time distribution acceptable, or is P85 too far from avg (unpredictable)?"
        }\n3. Recommend adjustments to WIP limits and class-of-service policies.`,
    },
    {
      id: "kanban-cos",
      title: "Class of Service Policy",
      description: "Evaluate the team's class-of-service policies and escalation paths.",
      prompt:
        buildPreamble(
          "Kanban Board",
          "Classes of service shape how cards are prioritized and expedited."
        ) +
        `${inFlight.length} cards in flight.\n\n## Cards\n\n${cardTable}\n\n## Questions\n\n1. Is the team using classes of service meaningfully or defaulting to standard?\n2. Are expedites being abused?\n3. Draft a 1-paragraph policy for each class.`,
    },
  ];
}
