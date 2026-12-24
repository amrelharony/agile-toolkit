import type { PromptDefinition } from "./types";
import { buildPreamble, sanitizePromptCell, wrapUserContent } from "./prompt-utils";
import { buildAiRecordsContext } from "./ai-records-context";
import type { Workspace } from "../stores/workspace-types";
import { buildWorkspaceContext } from "./cross-tool-context";
import { countAttacks } from "../red-team/findings";

interface Data {
  checks: Record<string, boolean>;
  /** The sections that apply. */
  sections: { title: string; items: { id: string; text: string }[] }[];
  /** Titles of the sections the team marked as not applying. */
  notApplicable?: string[];
}

export function generateAISafetyPrompts(
  data: Data,
  workspace?: Workspace | null
): PromptDefinition[] {
  const context = workspace ? buildWorkspaceContext(workspace) : "";
  // A full checklist with an attack that still works is the case that most
  // needs a second look, so there is a review to ask for then too.
  const attacks = countAttacks(workspace?.redTeamFindings ?? []).open > 0;
  // Checklist item text may be user-edited (templates support custom
  // items). Sanitize each row, wrap the joined list.
  const rows = (ticked: boolean) =>
    data.sections
      .flatMap((s) =>
        s.items
          .filter((i) => Boolean(data.checks[i.id]) === ticked)
          .map((i) => `- [${sanitizePromptCell(s.title, 40)}] ${sanitizePromptCell(i.text, 200)}`)
      )
      .slice(0, 200)
      .join("\n");
  const lines = rows(false);
  if (!lines && !attacks) return [];
  // An attack that still works can put a tick in doubt, so the ticked items
  // go along then: the questions below are about them.
  const ticked = attacks ? rows(true) : "";
  const open = lines ? wrapUserContent(lines) : "None: every item is ticked.";
  const closed = (data.notApplicable ?? []).map((t) => `“${sanitizePromptCell(t, 80)}”`);
  const closedLine =
    closed.length > 0
      ? `\nThe team marked ${closed.join(", ")} as not applying to this feature. Say so if anything here suggests it does.\n`
      : "";
  const questions = [
    ...(attacks
      ? [
          "Which of the attacks that still work are about this feature and should hold its launch, and which ticked items do they put in doubt?",
        ]
      : []),
    ...(lines
      ? [
          "Which 3 unchecked items are blockers (must do before launch)?",
          "Which can ship behind a feature flag with active monitoring?",
        ]
      : []),
    "Recommend a minimum viable safety bar for v1.0 vs a target bar for v1.1.",
    lines
      ? "For each blocker, sketch the test you'd run to mark it done."
      : "For each item in doubt, sketch the test that would show its tick still holds.",
    "What additional items are missing from this checklist for our specific use case?",
  ];
  return [
    {
      id: "safety-gap",
      title: "Safety Gap Analysis",
      description: "Prioritize the most critical missing safety items before launch.",
      prompt:
        buildPreamble(
          "AI Safety Review Checklist",
          "It tracks pre-launch safety items across privacy, security, content, ops, and NIST RMF."
        ) +
        `## Open items\n\n${open}\n${closedLine}` +
        (ticked ? `\n## Ticked items\n\n${wrapUserContent(ticked)}\n` : "") +
        context +
        buildAiRecordsContext(workspace) +
        `\n## Questions\n\n` +
        questions.map((q, i) => `${i + 1}. ${q}`).join("\n"),
    },
  ];
}
