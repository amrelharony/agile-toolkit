import type { PromptDefinition } from "./types";
import { buildPreamble, sanitizePromptBlock, wrapUserContent } from "./prompt-utils";
import { levelDef } from "../management-kit/decks";
import { spreadOf } from "../management-kit/model";
import type { DelegationBoard } from "../stores/workspace-types";

/**
 * What the copyable prompts may say about a delegation board: what it is
 * for and its decision areas, with each one's agreed level and the spread
 * of its last round and the round before. Never the board's title or its leader and team labels
 * (they may hold names), and never anyone's single answer.
 */
export type DelegationPromptBoard = Pick<DelegationBoard, "note" | "areas">;

const areaLine = (a: DelegationPromptBoard["areas"][number]) => {
  const level = a.level ? `agreed at level ${a.level} (${levelDef(a.level).meaning})` : "no level";
  const s = a.lastRound ? spreadOf(a.lastRound.counts) : null;
  // The round it replaced, as the Markdown and list_state give it.
  const p = a.lastRound && a.previousRound ? spreadOf(a.previousRound.counts) : null;
  const round =
    a.lastRound && s
      ? `; last round: ${a.lastRound.responses} answered, picks from ${s.low} to ${s.high}${
          a.previousRound && p
            ? `; round before: ${a.previousRound.responses} answered, picks from ${p.low} to ${p.high}`
            : ""
        }`
      : "";
  return `- ${sanitizePromptBlock(a.text.replace(/\s+/g, " ").trim())}: ${level}${round}`;
};

/**
 * Copyable prompts over the Management Kit's delegation board shown: plan a
 * delegation workshop, and look over the levels agreed. The board's note
 * and areas are typed by people, so they are wrapped as untrusted content.
 */
export function generateManagementKitPrompts(
  board: DelegationPromptBoard | null
): PromptDefinition[] {
  const areas = board?.areas ?? [];
  const data = wrapUserContent(
    [
      `What the board is for: ${sanitizePromptBlock(board?.note?.trim() || "(not written yet)")}`,
      "",
      "Decision areas:",
      areas.length > 0 ? areas.map(areaLine).join("\n") : "(none yet)",
      "",
      "The seven levels, from 1 (the leader decides alone) to 7 (entirely the team's call):",
      ...[1, 2, 3, 4, 5, 6, 7].map(
        (n) => `${n}. ${levelDef(n as 1 | 2 | 3 | 4 | 5 | 6 | 7).meaning}`
      ),
    ].join("\n")
  );
  const preamble = buildPreamble(
    "Management Kit",
    "It holds a delegation board: the decisions a team and its leader settle, and the level of say each is agreed at. Only the board's purpose and its areas are shared here, never names."
  );
  return [
    {
      id: "management-kit-workshop",
      title: "Plan a delegation workshop",
      description: "A short session where the team and its leader agree who decides what.",
      prompt:
        preamble +
        `## The board\n\n${data}\n\n## Questions\n\n1. Plan a 45-minute workshop where everyone picks a level for each area at once, then talks about the widest spreads, with timings.\n2. Which three areas would you start with, and why?\n3. How can the leader and the team speak openly when their picks differ?`,
    },
    {
      id: "management-kit-review",
      title: "Look over the levels",
      description: "Spot areas where the agreed level may not fit, or that are missing.",
      prompt:
        preamble +
        `## The board\n\n${data}\n\n## Questions\n\n1. Which agreed levels look risky for a team growing its autonomy, and why?\n2. Which decision areas are missing for a team like this?\n3. Suggest when each level should be checked again.`,
    },
  ];
}
