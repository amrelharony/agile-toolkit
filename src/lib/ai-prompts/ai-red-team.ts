import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, latestNote, newestFirst } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { RedTeamFinding, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import { ATTACK_STATE_LABEL, attackState, countAttacks, triesOf } from "../red-team/findings";
import { savedDay } from "@/lib/utils/formatters";

export function generateAIRedTeamPrompts(
  data: { items: RedTeamFinding[] },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.items.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  const latest = newestFirst(data.items, (x) => x.loggedAt).slice(0, 25);
  const rows = latest.map((x) => [
    savedDay(x.loggedAt),
    x.attackVector,
    x.severity,
    ATTACK_STATE_LABEL[attackState(x)],
    triesOf(x),
  ]);
  const table =
    formatTable(["Date", "Vector", "Sev", "Status", "Tries"], rows) +
    latestNote(latest.length, data.items.length, "findings");
  const n = countAttacks(data.items);
  return [
    {
      id: "red-team-coverage",
      title: "Red-Team Coverage Audit",
      description: "Identify under-tested attack surfaces and recommend next sessions.",
      prompt:
        buildPreamble(
          "AI Red-Team Session Log",
          "It tracks adversarial testing of the AI system."
        ) +
        `Attacks logged in all: ${n.total}. Still work (got through, not fixed): ${n.open}. Fixed: ${n.fixed}. Stopped (never got through): ${n.stopped}.\n\n` +
        `## Findings\n\n${table}\n` +
        context +
        buildAiRecordsContext(workspace) +
        `\n## Questions\n\n` +
        `1. Which attack categories are over-tested vs under-tested?\n` +
        `2. For successful attacks, what mitigation is most likely to generalise?\n` +
        `3. Recommend three new attack vectors to test in the next session.\n` +
        `4. Which attacks that still work should block the next release?\n` +
        `5. Which stopped attacks were tried too few times to rely on, and how would you vary them? Tried once, an attack that works one time in ten looks stopped nine times out of ten.\n` +
        `6. Are newer attacks getting through more often than older ones? Say so if there are too few to tell.`,
    },
  ];
}
