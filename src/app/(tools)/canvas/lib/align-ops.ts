import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  type LucideIcon,
} from "lucide-react";
import type { AlignOp, DistributeOp } from "@/lib/whiteboard/align";

/** An align or a distribute as a button: its name and its icon. */
export interface AlignChoice<Op extends string> {
  op: Op;
  label: string;
  icon: LucideIcon;
}

/** The six aligns, for the property bar's Align menu and a compact board's More sheet. */
export const ALIGN_CHOICES: readonly AlignChoice<AlignOp>[] = [
  { op: "align-left", label: "Align left", icon: AlignStartVertical },
  { op: "align-center-x", label: "Align centre", icon: AlignCenterVertical },
  { op: "align-right", label: "Align right", icon: AlignEndVertical },
  { op: "align-top", label: "Align top", icon: AlignStartHorizontal },
  { op: "align-center-y", label: "Align middle", icon: AlignCenterHorizontal },
  { op: "align-bottom", label: "Align bottom", icon: AlignEndHorizontal },
];

/** Even gaps, across and down: three objects or more. */
export const DISTRIBUTE_CHOICES: readonly AlignChoice<DistributeOp>[] = [
  { op: "distribute-h", label: "Space across", icon: AlignHorizontalDistributeCenter },
  { op: "distribute-v", label: "Space down", icon: AlignVerticalDistributeCenter },
];
