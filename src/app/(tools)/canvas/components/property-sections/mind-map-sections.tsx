"use client";

/**
 * A mind map's controls on the bar: the colour of the topics selected,
 * which everything under them takes too, and the way their whole map
 * grows (lib/whiteboard/mind-map-layout). Each pick is one undo step.
 */

import { ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight } from "lucide-react";
import {
  BRANCH_COLORS,
  branchColors,
  mindMapDirection,
  mindMapFamily,
  mindMapRoot,
  type MindMapDirection,
} from "@/lib/whiteboard/mind-map-layout";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";
import { setMapDirection } from "../../lib/mind-map-edit";
import { PaletteRow, patchAll, sharedValue, type SectionProps } from "./shared";
import { Segmented, type SegmentedOption } from "./primitives";

/** The whole map `topic` is in, as the board has it. */
function mapOf(
  topic: WhiteboardMindMapNode,
  objects: readonly WhiteboardObject[] | undefined
): WhiteboardMindMapNode[] {
  return mindMapFamily(objects ?? [], topic.mindMapId).filter((o) => o.boardId === topic.boardId);
}

export function TopicColorSection({ sel, onPatch }: SectionProps) {
  const { topics } = sel;
  const objects = useWorkspaceStore((s) => s.whiteboardObjects);
  // What each shows, its branch's when it has none of its own.
  const shown = (t: WhiteboardMindMapNode) => branchColors(mapOf(t, objects)).get(t.id) ?? "";
  return (
    <PaletteRow
      label="Topic colour"
      colors={BRANCH_COLORS}
      current={sharedValue(topics, shown) || null}
      onPick={(color) => patchAll(onPatch, topics, { color } as Partial<WhiteboardObject>)}
    />
  );
}

const icon = "h-3.5 w-3.5";
const DIRECTION_OPTIONS: readonly SegmentedOption<MindMapDirection>[] = [
  {
    value: "right",
    label: <ArrowRight className={icon} aria-hidden="true" />,
    name: "Right",
    title: "Topics to the right",
  },
  {
    value: "both",
    label: <ArrowLeftRight className={icon} aria-hidden="true" />,
    name: "Both sides",
    title: "Topics on both sides",
  },
  {
    value: "left",
    label: <ArrowLeft className={icon} aria-hidden="true" />,
    name: "Left",
    title: "Topics to the left",
  },
  {
    value: "down",
    label: <ArrowDown className={icon} aria-hidden="true" />,
    name: "Down",
    title: "Topics below, like an org chart",
  },
];

export function MapLayoutSection({ sel, onPatch }: SectionProps) {
  const topic = sel.topics[0];
  const direction = useWorkspaceStore((s) =>
    mindMapDirection(mindMapRoot(mapOf(topic, s.whiteboardObjects)))
  );
  const pick = (next: MindMapDirection) => {
    const family = mapOf(topic, useWorkspaceStore.getState().whiteboardObjects);
    onPatch(
      setMapDirection(family, next, new Date().toISOString()).map(({ id, x, y, layout, side }) => ({
        id,
        patch: { x, y, ...(layout ? { layout } : {}), ...(side ? { side } : {}) },
      }))
    );
  };
  return (
    <Segmented label="Map layout" options={DIRECTION_OPTIONS} value={direction} onChange={pick} />
  );
}
