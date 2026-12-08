import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, sanitizePromptBlock, wrapUserContent } from "./prompt-utils";
import type { OpenSpaceEvent } from "../stores/workspace-types";
import { agendaProblems, goingOf, isPlaced, seatsText, slotOf, spaceOf } from "../open-space/model";

/**
 * Copyable prompts over the open space on screen: its theme, the agenda
 * (each session's title, space, slot and how many are going) and each
 * session's notes and actions, for planning the day and for writing up
 * what came of it. Never a name: the conveners and the actions' owners are
 * left out. The text is typed by people, so it is wrapped as untrusted
 * content.
 */
export function generateOpenSpacePrompts(e: OpenSpaceEvent | null): PromptDefinition[] {
  if (!e || e.sessions.length === 0) return [];
  const table = formatTable(
    ["Session", "Space", "Slot", "Going"],
    e.sessions.map((s) => [
      s.text || "Untitled session",
      isPlaced(e, s) ? (spaceOf(e, s)?.name ?? "-") : "Not placed",
      isPlaced(e, s) ? (slotOf(e, s)?.label ?? "-") : "-",
      goingOf(s),
    ])
  );
  const problems = agendaProblems(e)
    .filter((p) => p.kind !== "convener")
    .map((p) => `- ${p.text}`)
    .join("\n");
  const notes = e.sessions
    .filter((s) => (s.notes?.length ?? 0) > 0 || (s.actions?.length ?? 0) > 0)
    .map((s) =>
      [
        `### ${sanitizePromptBlock(s.text || "Untitled session", 200)}`,
        ...(s.notes ?? []).map((n) => `- ${sanitizePromptBlock(n, 280)}`),
        ...(s.actions ?? []).map((a) => `- Action: ${sanitizePromptBlock(a.text, 200)}`),
      ].join("\n")
    )
    .join("\n\n");
  const theme = sanitizePromptBlock(e.theme || "No theme yet", 200);
  const spaces = e.spaces.map((s) => `${s.name}${s.seats ? ` (${seatsText(s.seats)})` : ""}`);
  const agenda = wrapUserContent(
    `Theme: ${theme}\nSpaces: ${spaces.join(", ") || "none yet"}\n\n${table}${
      problems ? `\n\nTo look at:\n${problems}` : ""
    }`
  );
  const prompts: PromptDefinition[] = [
    {
      id: "open-space-agenda",
      title: "Shape the agenda",
      description: "Check the agenda for clashes, crowded rooms and sessions worth combining.",
      prompt:
        buildPreamble(
          "Open Space",
          "It holds the sessions people proposed for an open space event, where they sit on the agenda and how many said they'd go."
        ) +
        `## Agenda\n\n${agenda}\n\n## Questions\n\n1. Which sessions overlap enough to merge, and what would the merged session be called?\n2. Which time slots are crowded with popular sessions, and how would you spread them?\n3. Which sessions need a bigger space, and which could share a smaller one?\n4. What is missing from the agenda, given the theme?`,
    },
  ];
  if (notes) {
    prompts.push({
      id: "open-space-proceedings",
      title: "Write up the proceedings",
      description: "Turn the sessions' notes into a short write-up with themes and next steps.",
      prompt:
        buildPreamble(
          "Open Space",
          "Each session kept notes and actions during the event; write up what came of it for people who weren't there."
        ) +
        `## Notes\n\n${wrapUserContent(`Theme: ${theme}\n\n${notes}`)}\n\n## Questions\n\n1. Summarise what the sessions found in five sentences or fewer.\n2. What themes run across several sessions?\n3. Which actions matter most, and which could the team drop?\n4. What should the next open space be about?`,
    });
  }
  return prompts;
}
