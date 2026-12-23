import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { orderedFrames } from "@/lib/whiteboard/frame-order";
import { useCanvasStore } from "../use-canvas-store";
import { frameOf } from "./frame-membership";

/**
 * The slide Present starts on: the frame selected, or the one that holds
 * what is; the first with neither.
 */
export function startingFrame(): number {
  const { activeBoardId, selection } = useCanvasStore.getState();
  if (selection.length === 0) return 0;
  const objects = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o) => o.boardId === activeBoardId
  );
  const first = objects.find((o) => o.id === selection[0]);
  if (!first) return 0;
  const id = first.type === "frame" ? first.id : frameOf(first, objects)?.id;
  return Math.max(
    0,
    orderedFrames(objects).findIndex((f) => f.id === id)
  );
}
