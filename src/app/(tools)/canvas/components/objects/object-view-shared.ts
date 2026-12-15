import type React from "react";
import type { Vec2 } from "@/lib/geometry/bbox";

/**
 * Shared prop shape for the per-type object-view components carved out of
 * object-renderer's `switch (o.type)`. Each view re-derives the same
 * `handle`/`dblClick`/`commitEdit`/`selectionStyle` locals the switch did, so
 * its render body stays byte-identical to the original case. Frame additionally
 * takes `onMutate` (extends this).
 */
export interface ObjectViewBaseProps {
  selected: boolean;
  editing?: boolean;
  onPointerDown?: (e: React.PointerEvent, id: string) => void;
  /** A double-click; `world`, when given, is the board point it was on
   *  (a kanban's column name: the one it renames). */
  onDoubleClick?: (id: string, world?: Vec2) => void;
  onCommitEdit?: (id: string, text: string) => void;
}
