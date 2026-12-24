import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, latestNote } from "./prompt-utils";
import type { Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";

interface AdkarInitiativeData {
  name: string;
  currentStage: "awareness" | "desire" | "knowledge" | "ability" | "reinforcement";
  stagesCompleted: string[];
  owner?: string;
  startDate: string;
  description?: string;
  /** The Kotter check's line ("3 of 8 done. First gap: …"), once a step is checked. */
  kotter?: string;
  /** Its Lean Change experiments: what, the stage's label, what was learned. */
  experiments?: { text: string; stage: string; learned?: string }[];
  /** Each group's latest place on the change curve, by label. */
  curve?: { group: string; stage: string }[];
}

/** The lenses as Markdown lines, or "" when no initiative has any. */
function lensLines(initiatives: AdkarInitiativeData[]): string {
  const blocks = initiatives.slice(0, 15).flatMap((i) => {
    const lines = [
      i.kotter ? `- Kotter check: ${i.kotter}` : "",
      ...(i.curve ?? []).map((c) => `- ${c.group} on the change curve: ${c.stage}`),
      ...(i.experiments ?? [])
        .slice(0, 12)
        .map(
          (e) => `- Experiment (${e.stage}): ${e.text}${e.learned ? `. Learned: ${e.learned}` : ""}`
        ),
    ].filter(Boolean);
    return lines.length > 0 ? [`### ${i.name}\n\n${lines.join("\n")}`] : [];
  });
  return blocks.join("\n\n");
}

export function generateAdkarPrompts(
  data: {
    initiatives: AdkarInitiativeData[];
    perStage: Record<string, number>;
    pctReinforcement: number;
    avgDaysPerStage: number | null;
  },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.initiatives.length === 0) return [];
  const wsContext = workspace ? buildWorkspaceContext(workspace) : "";

  const initiativeTable = formatTable(
    ["Name", "Current stage", "Owner", "Started", "Stages done", "Description"],
    data.initiatives
      .slice(0, 15)
      .map((i) => [
        i.name,
        i.currentStage,
        i.owner ?? "—",
        i.startDate,
        i.stagesCompleted.length,
        (i.description ?? "—").slice(0, 60),
      ])
  );
  const initiativeNote = latestNote(15, data.initiatives.length, "initiatives");

  const lenses = lensLines(data.initiatives);

  return [
    {
      id: "adkar-stuck",
      title: "Stage-stuck diagnosis",
      description: "Identify initiatives stuck at a stage and the most likely cause.",
      prompt:
        buildPreamble(
          "ADKAR Change Tracker",
          `${data.initiatives.length} initiatives. ${(data.pctReinforcement * 100).toFixed(
            0
          )}% reached Reinforcement. Avg days per stage: ${
            data.avgDaysPerStage !== null ? data.avgDaysPerStage.toFixed(1) + "d" : "n/a"
          }.`
        ) +
        `## Per-stage counts\n\n- Awareness: ${data.perStage.awareness}\n- Desire: ${data.perStage.desire}\n- Knowledge: ${data.perStage.knowledge}\n- Ability: ${data.perStage.ability}\n- Reinforcement: ${data.perStage.reinforcement}\n\n## Initiatives\n\n${initiativeTable}${initiativeNote}${wsContext}\n\n## Questions\n\n1. Which stage has the largest backlog of initiatives — and what does that imply about org-level change capability?\n2. For each initiative still in Awareness or Desire, what specific intervention would unblock it?\n3. Recommend a 30-day plan for the change-management team based on the distribution.`,
    },
    {
      id: "adkar-reinforcement",
      title: "Reinforcement tactics",
      description: "Suggest reinforcement plays so initiatives don't regress after rollout.",
      prompt:
        buildPreamble(
          "ADKAR Change Tracker",
          "Reinforcement is the stage where 60% of change initiatives quietly fail."
        ) +
        `## Initiatives\n\n${initiativeTable}${initiativeNote}${wsContext}\n\n## Questions\n\n1. For each initiative in Ability or Reinforcement, list 3 reinforcement tactics (recognition, metrics, rituals, escalation paths).\n2. Which initiatives are at highest risk of regression and why?\n3. Draft a 1-page reinforcement playbook this team can apply across initiatives.`,
    },
    ...(lenses
      ? [
          {
            id: "adkar-lenses",
            title: "Next experiments for each change",
            description:
              "Read the Kotter check, the change curve and the Lean Change experiments, and suggest what to try next.",
            prompt:
              buildPreamble(
                "ADKAR Change Tracker",
                "Each change has a Kotter check (how it is led), the groups' places on the change curve and Lean Change experiments."
              ) +
              `## Initiatives\n\n${initiativeTable}${initiativeNote}\n\n## Lenses\n\n${lenses}${wsContext}\n\n## Questions\n\n1. For each change, which group needs attention first, and why?\n2. Which Kotter step not done yet would help most, and what is one small way to start it?\n3. Suggest two small experiments per change, each with what we expect to see and when to look back on it.`,
          },
        ]
      : []),
  ];
}
