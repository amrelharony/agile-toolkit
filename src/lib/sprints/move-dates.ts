/**
 * Changing a sprint's dates from a sprint page (the cockpit's details,
 * Burndown's and Burnup's settings).
 *
 * The daily log is numbered from the first day, so moving that day used to
 * slide every reading onto another date: today's number showed on tomorrow
 * and the forecast went wrong. The store now keeps each one on its date
 * (./series withStartMoved); this says so, with an Undo, when there are
 * readings to speak of.
 */

import type { Sprint } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { undoable } from "@/lib/utils/undoable";
import { sprintDates } from "./hub-view";
import { seriesFor, withStartMoved } from "./series";
import { updateSprint } from "./store";

/** Save both dates. Returns the sprint as saved, or null when there is none. */
export function moveSprintDates(id: string, startDate: string, endDate: string): Sprint | null {
  const { sprints, sprintSeries } = useWorkspaceStore.getState();
  const before = sprints.find((s) => s.id === id);
  if (!before) return null;
  const log = seriesFor(sprintSeries, id);
  const moved = withStartMoved(log, before, { startDate, endDate });
  if (moved === log) return updateSprint(id, { startDate, endDate });

  let saved: Sprint | null = null;
  const aside = moved.earlierDays?.length ?? 0;
  undoable({
    label: `Moved ${before.name.trim() || "the sprint"} to ${sprintDates({ startDate, endDate })}`,
    description: `The daily log keeps its dates.${
      aside > 0
        ? ` ${aside} ${aside === 1 ? "reading" : "readings"} from before the first day ${aside === 1 ? "is" : "are"} set aside until you move it back.`
        : ""
    }`,
    kind: "success",
    apply: () => {
      saved = updateSprint(id, { startDate, endDate });
    },
    // The dates alone: the log follows them back, with anything logged since.
    // A day changed again since stays as it was typed, but never so that the
    // sprint would end before it starts.
    revert: () => {
      const now = useWorkspaceStore.getState().sprints.find((s) => s.id === id);
      if (!now) return;
      const startIsMine = now.startDate === startDate;
      const start = startIsMine ? before.startDate : now.startDate;
      const end = now.endDate === endDate ? before.endDate : now.endDate;
      updateSprint(id, {
        startDate: start,
        endDate: end > start ? end : startIsMine ? before.endDate : now.endDate,
      });
    },
  });
  return saved;
}
