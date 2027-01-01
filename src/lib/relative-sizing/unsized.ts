/**
 * The backlog's unsized stories: the batch Relative Sizing sizes together
 * (`/relative-sizing?stories=unsized`), and what Refinement's link and next
 * step count. Relative Sizing's builder owns
 * it after the base, keeping these exports.
 */

import type { Story } from "@/lib/stores/workspace-types";
import { hasStoryPoints } from "@/lib/sprints/plan";
import { isExampleId } from "@/lib/utils/example-id";

/** The fewest unsized stories worth sizing together rather than one by one. */
export const UNSIZED_BATCH_MIN = 5;

/**
 * The backlog's stories with no size yet: in the backlog (not started, in no
 * sprint), without a valid estimate, excluding the example. In backlog order.
 * The same test as Refinement's isBacklogUnsized and the Sprint Cockpit's
 * "backlog stories to size", so a count from here matches the number those
 * pages show. An explicit zero is already sized.
 */
export function unsizedBacklog<S extends Story>(stories: readonly S[]): S[] {
  return stories.filter(
    (s) => !s.sprintId && s.status === "backlog" && !hasStoryPoints(s) && !isExampleId(s.id)
  );
}
