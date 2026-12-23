/**
 * Blameless Post-Mortem — what a post-mortem still lacks when it is
 * published. The page notes it on a published post-mortem and the agent's
 * `tool.post_mortem.set_status` answers it when it publishes one, from this
 * one rule. Publishing is never refused: an empty post-mortem can be
 * published on purpose, and both surfaces say what it is missing instead.
 */

/** A part of a post-mortem the review relies on (see the tool guide). */
export type PublishGap = "summary" | "factors" | "actions";

/** The fields the rule reads; the page's and the workspace's types both fit. */
interface Readable {
  summary?: string;
  contributingFactors: readonly string[];
  actions: readonly unknown[];
}

/** What `pm` lacks, in the order the page asks for it; empty when nothing is missing. */
export function publishGaps(pm: Readable): PublishGap[] {
  const gaps: PublishGap[] = [];
  if (!pm.summary?.trim()) gaps.push("summary");
  if (!pm.contributingFactors.some((f) => f.trim())) gaps.push("factors");
  if (pm.actions.length === 0) gaps.push("actions");
  return gaps;
}

const GAP_WORDS: Record<PublishGap, string> = {
  summary: "a summary",
  factors: "contributing factors",
  actions: "action items",
};

/** The page's note for a published post-mortem with gaps, e.g. "Published without a summary or action items." */
export function publishGapsNote(gaps: readonly PublishGap[]): string {
  const words = gaps.map((g) => GAP_WORDS[g]);
  const list =
    words.length <= 1
      ? (words[0] ?? "")
      : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
  return `Published without ${list}.`;
}
