"use client";

/**
 * The done stories of the sprint under review that miss the Definition of
 * Done, each with what it still needs: the page's note and the export read
 * the same list. Empty for the example, and for a review of an older sprint
 * (dodAppliesTo). A closed sprint's stories aren't held to a criterion added
 * after they were done (heldTo).
 */

import { useMemo } from "react";
import { DOD_DOC_ID, dodAppliesTo, doneWithoutDod, heldTo, openCriteria } from "@/lib/dod/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";
import type { ReviewSource } from "./types";

export interface MissingDod {
  story: Story;
  /** The labels of the required criteria it is held to and hasn't ticked. */
  needs: string[];
}

export function useMissingDod({
  sprint,
  stories,
  example,
}: Pick<ReviewSource, "sprint" | "stories" | "example">): MissingDod[] {
  const criteria = useWorkspaceStore((s) =>
    (s.definitionsOfDone ?? []).find((d) => d.id === DOD_DOC_ID)
  );
  const sprints = useWorkspaceStore((s) => s.sprints);
  return useMemo(() => {
    if (!sprint || !criteria || example || !dodAppliesTo(sprint, sprints)) return [];
    return doneWithoutDod(
      stories.filter((s) => s.sprintId === sprint.id),
      criteria,
      sprint
    ).map((story) => ({
      story,
      needs: openCriteria(story, heldTo(story, criteria, sprint)).map((c) => c.label),
    }));
  }, [sprint, criteria, example, sprints, stories]);
}
