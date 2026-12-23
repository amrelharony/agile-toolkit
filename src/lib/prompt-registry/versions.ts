/**
 * Prompt Registry — one prompt version per name@version. The page's Save
 * draft and the agent's `workspace.prompt.create` / `.update` refuse a
 * second version under a name@version that is already saved, by this one
 * rule, so two drafts can't share a label the list, the CSV and the
 * production pointer tell versions apart by. Pairs saved before the rule,
 * or saved offline on two devices and then synced, are kept and flagged
 * ({@link nameVersionCopies}).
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

/** Which copy of a shared name@version a saved version is (1-based, in stored order). */
export interface NameVersionCopy {
  copy: number;
  of: number;
}

/**
 * The saved versions that share their name@version with another (the
 * one-version rule refuses only a new one on the device that saves it), by
 * id: which
 * copy each is, in stored order, and of how many. A version whose label is
 * its own is not in the map. The page flags these, and names their controls
 * apart, without removing any.
 */
export function nameVersionCopies(saved: readonly PromptVersion[]): Map<string, NameVersionCopy> {
  const groups = new Map<string, PromptVersion[]>();
  for (const p of saved) {
    const key = JSON.stringify([p.name.trim(), p.version.trim()]);
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }
  const copies = new Map<string, NameVersionCopy>();
  groups.forEach((group) => {
    if (group.length < 2) return;
    group.forEach((p, i) => copies.set(p.id, { copy: i + 1, of: group.length }));
  });
  return copies;
}

/** What the page and the agent say about a clash. */
export function nameVersionClashMessage(clash: Labelled): string {
  return `${clash.name.trim()}@${clash.version.trim()} is already saved. Give this draft another version.`;
}
