/**
 * Prompt Registry — one prompt version per name@version. The page's Save
 * draft and the agent's `workspace.prompt.create` / `.update` refuse a
 * second version under a name@version that is already saved, by this one
 * rule, so two drafts can't share a label the list, the CSV and the
 * production pointer tell versions apart by.
 */

import type { PromptVersion } from "@/lib/stores/workspace-types";

type Labelled = Pick<PromptVersion, "name" | "version">;

/** Whether two versions carry the same name@version (compared trimmed). */
export function sameNameVersion(a: Labelled, b: Labelled): boolean {
  return a.name.trim() === b.name.trim() && a.version.trim() === b.version.trim();
}

/**
 * The saved version, other than `candidate` itself (by id), that already
 * holds the candidate's name@version; undefined when the label is free.
 */
export function nameVersionClash(
  saved: readonly PromptVersion[],
  candidate: Labelled & { id?: string }
): PromptVersion | undefined {
  return saved.find((p) => p.id !== candidate.id && sameNameVersion(p, candidate));
}

/** What the page and the agent say about a clash. */
export function nameVersionClashMessage(clash: Labelled): string {
  return `${clash.name.trim()}@${clash.version.trim()} is already saved. Give this draft another version.`;
}
