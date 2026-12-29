import type { LinkedTest } from "@/lib/hypotheses/model";
import {
  FLASK_ANSWERED,
  FLASK_EMPTY,
  FLASK_RUNNING,
  OPPORTUNITY_VOICE,
  OUTCOME_PEAK,
  SOLUTION_SKETCH,
} from "@/lib/ink/drawings/options/opportunity-tree";
import type { InkDrawing } from "@/lib/ink/types";
import type { TreeNodeKind } from "@/lib/stores/workspace-types";

const FLASK: Readonly<Record<LinkedTest["state"], InkDrawing>> = {
  none: FLASK_EMPTY,
  testing: FLASK_RUNNING,
  tested: FLASK_ANSWERED,
};

const KIND_ART: Readonly<Record<Exclude<TreeNodeKind, "experiment">, InkDrawing>> = {
  outcome: OUTCOME_PEAK,
  opportunity: OPPORTUNITY_VOICE,
  solution: SOLUTION_SKETCH,
};

/** A node's picture, on its card and in the tree over the list: its kind, and how far a test is. */
export const nodeArt = (kind: TreeNodeKind, test: LinkedTest["state"]): InkDrawing =>
  kind === "experiment" ? FLASK[test] : KIND_ART[kind];
