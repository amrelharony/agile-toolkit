import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { PromptVersion, Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";

export function generatePromptRegistryPrompts(
  data: { items: PromptVersion[] },
  workspace?: Workspace | null
): PromptDefinition[] {
  if (data.items.length === 0) return [];
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // A version has no created date, and the store adds to the end: the last
  // ones added are the latest. The ones in production always come first, as
  // the questions are about them.
  const lastAdded = [...data.items].reverse();
  const shown = [
    ...lastAdded.filter((p) => p.status === "production"),
    ...lastAdded.filter((p) => p.status !== "production"),
  ].slice(0, 20);
  const rows = shown.map((p) => [
    p.name,
    p.version,
    p.status,
    Number.isFinite(p.evalScore) ? `${(p.evalScore! * 100).toFixed(0)}%` : "not recorded",
    p.changeNote ?? "—",
  ]);
  const note =
    data.items.length > shown.length
      ? `\n(Showing ${shown.length} of ${data.items.length} versions: the ones in production, then the last added)\n`
      : "";
  const table =
    formatTable(["Name", "Version", "Status", "Eval score", "Change note"], rows) + note;

  return [
    {
      id: "prompt-registry-audit",
      title: "Registry Hygiene Audit",
      description: "Find risky drift, missing version notes, and deprecated stragglers.",
      prompt:
        buildPreamble("Prompt Registry", "It versions and lifecycles LLM prompts.") +
        `## Versions\n\n${table}\n` +
        context +
        buildAiRecordsContext(workspace) +
        `\n## Questions\n\n` +
        `1. Are there any prompts in production without a recorded eval score? Flag them.\n` +
        `2. Identify any orphaned drafts (no progress in a long time).\n` +
        `3. Are change-notes specific enough to roll back safely?\n` +
        `4. Recommend a versioning convention for this team based on the patterns you see.\n` +
        `5. Which prompts should be retired or consolidated?`,
    },
  ];
}
