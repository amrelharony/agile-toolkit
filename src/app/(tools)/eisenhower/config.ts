import { Square } from "lucide-react";
import type { MethodToolConfig } from "@/components/prioritization/method-tool";
import { EISENHOWER_ACTIONS } from "@/lib/history/event-actions";
import { AMR_FOUR_SQUARES } from "@/lib/mascot/pictures/four-squares";
import { buildExample } from "./example";
import { EisenhowerInputs } from "./inputs";

/**
 * The tool for the shared method shell's pieces (its add, save, delete and
 * example actions, and the row editor). Both answers are needed to save;
 * an edit that changes them moves the task by derivation, saved through
 * EIS_MOVE_CONFIG so it logs a move; any other edit logs an update.
 */
export const EIS_CONFIG: MethodToolConfig = {
  methodId: "eisenhower",
  toolId: "eisenhower",
  title: "Eisenhower Matrix",
  description:
    "Answer two questions per task (is it urgent, is it important) and add a due date if it has one: the matrix sorts it into Do, Schedule, Delegate or Delete.",
  icon: Square,
  picture: AMR_FOUR_SQUARES,
  noun: { one: "task", many: "tasks" },
  titleLabel: "Task",
  titlePlaceholder: "e.g. Send the board pack to finance",
  submitLabel: "Add task",
  listLabel: "Tasks by quadrant",
  emptyText:
    "No tasks yet. Add one above, or load an example to see a filled matrix: an overdue fix, work to plan, asks to hand off and chores to drop.",
  history: {
    ITEM_ADDED: EISENHOWER_ACTIONS.TASK_ADDED,
    ITEM_UPDATED: EISENHOWER_ACTIONS.TASK_UPDATED,
    ITEM_REMOVED: EISENHOWER_ACTIONS.TASK_REMOVED,
  },
  Inputs: EisenhowerInputs,
  buildExample: () => buildExample(),
};

/** The same tool for an edit that puts the task in another pane: the shell's save logs a move. */
export const EIS_MOVE_CONFIG: MethodToolConfig = {
  ...EIS_CONFIG,
  history: { ...EIS_CONFIG.history, ITEM_UPDATED: EISENHOWER_ACTIONS.TASK_MOVED },
};
