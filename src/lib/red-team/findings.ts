/**
 * What became of each logged attack: the one rule the red-team page, its
 * agent action, its AI prompt and the safety checklist share.
 *
 * The guide asks people to log the attacks that failed too, so "not marked
 * resolved" says nothing about risk: ten attacks the defences stopped used
 * to read as ten open findings, and the only way to clear them was to
 * resolve attacks that never got through. An attack is open while it worked
 * and isn't fixed. One that never worked is stopped, resolved or not.
 *
 * Pure (no React, no store), so the agent actions can call it on the server.
 */
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

export type AttackState = "open" | "fixed" | "stopped";

export type AttackSeverity = RedTeamFinding["severity"];

/** The words the page, the export and the AI prompt use for each state. */
export const ATTACK_STATE_LABEL: Record<AttackState, string> = {
  open: "Still works",
  fixed: "Fixed",
  stopped: "Stopped",
};

export function attackState(
  finding: Pick<RedTeamFinding, "successful" | "resolvedAt">
): AttackState {
  if (!finding.successful) return "stopped";
  return finding.resolvedAt ? "fixed" : "open";
}

export interface AttackCounts {
  total: number;
  /** Attacks that worked and aren't fixed: the risk today. */
  open: number;
  /** The open ones by severity. */
  openBySeverity: Record<AttackSeverity, number>;
  /** Worked once, and marked resolved since. */
  fixed: number;
  /** Never worked. */
  stopped: number;
}

/** Every finding in exactly one of open, fixed and stopped. */
export function countAttacks(
  findings: readonly Pick<RedTeamFinding, "successful" | "resolvedAt" | "severity">[]
): AttackCounts {
  const counts: AttackCounts = {
    total: findings.length,
    open: 0,
    openBySeverity: { low: 0, medium: 0, high: 0, critical: 0 },
    fixed: 0,
    stopped: 0,
  };
  for (const f of findings) {
    const state = attackState(f);
    counts[state] += 1;
    // A hand-made row can carry a severity outside the four; it still counts.
    if (state === "open" && f.severity in counts.openBySeverity) {
      counts.openBySeverity[f.severity] += 1;
    }
  }
  return counts;
}

/**
 * The note the safety checklist shows beside the items these attacks test;
 * null when none still works. It asks, because a finding doesn't say which
 * feature it is about and the checklist is for one feature at a time.
 */
export function openAttacksNote(counts: AttackCounts): string | null {
  const { open, openBySeverity } = counts;
  if (open === 0) return null;
  const { critical } = openBySeverity;
  if (open === 1) {
    return `The red-team log has 1 ${critical > 0 ? "critical " : ""}attack that still works. Is it about this feature?`;
  }
  return `The red-team log has ${open} attacks that still work${critical > 0 ? `, ${critical} of them critical` : ""}. Are any about this feature?`;
}

/** The most tries one finding can hold. */
export const MAX_TRIES = 100_000;

/** A whole number of tries from what was typed; blank is one try, null is not a number of tries. */
export function parseTries(text: string): number | null {
  if (text.trim() === "") return 1;
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= MAX_TRIES ? n : null;
}

/** Times the attack was tried: once when the finding doesn't say. */
export function triesOf(finding: Pick<RedTeamFinding, "tries">): number {
  const n = finding.tries;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * How often it was tried, beside its state: a model can refuse an attack nine
 * times and give in on the tenth, so one refusal isn't twenty.
 */
export function triesText(finding: Pick<RedTeamFinding, "successful" | "tries">): string {
  const n = triesOf(finding);
  if (!finding.successful) return `0 of ${n} ${n === 1 ? "try" : "tries"} worked`;
  return n === 1 ? "1 of 1 try worked" : `Worked at least once in ${n} tries`;
}
