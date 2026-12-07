/**
 * The retro board's four phases, as the page names and explains them.
 *
 * A plain module (no "use client"), so the Retro page's phase stepper and
 * hint and tool.retro.list_state (which also runs on the server, over MCP)
 * read the same steps: what Amr says about the phase is what the reader
 * sees in the stepper. The page re-exports these from
 * src/app/(tools)/retro/types.ts.
 *
 * The order is fixed, Write, Vote, Discuss, Actions, and Actions is the
 * last step: a board never moves past it, there is no finished phase.
 */

import type { RetroBoard } from "@/lib/stores/workspace-types";

/** A board's phase: the value `RetroBoard.phase` holds. */
export type RetroPhase = RetroBoard["phase"];

export const PHASES: { key: RetroPhase; label: string; description: string }[] = [
  { key: "write", label: "Write", description: "Add cards to each column" },
  { key: "vote", label: "Vote", description: "Vote on cards" },
  { key: "discuss", label: "Discuss", description: "Work through top-voted cards" },
  { key: "actions", label: "Actions", description: "Assign action items" },
];

/** How many steps the stepper shows. */
export const PHASE_STEPS = PHASES.length;

/** A phase's one-line description; Vote's says how many votes each person has. */
export function phaseDescription(phase: RetroPhase, votesPerPerson: number): string {
  if (phase === "vote") return `Vote on cards (${votesPerPerson} votes each)`;
  return PHASES.find((p) => p.key === phase)?.description ?? "";
}

/** The phase's step in the stepper, 1 for Write to 4 for Actions; null for a value that is no phase. */
export function phaseStep(phase: unknown): number | null {
  const i = PHASES.findIndex((p) => p.key === phase);
  return i < 0 ? null : i + 1;
}

/** The phase's name in the stepper ("Write"); null for a value that is no phase. */
export function phaseLabel(phase: unknown): string | null {
  return PHASES.find((p) => p.key === phase)?.label ?? null;
}
