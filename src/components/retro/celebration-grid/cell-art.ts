import {
  BANANA_SKIN,
  CLOVER,
  FLASK_CRACKED,
  FLASK_WORKED,
  LIST_KEPT,
  LIST_TORN,
} from "@/lib/ink/drawings/options/celebration-grid";
import type { InkDrawing } from "@/lib/ink/types";
import type { GridCellKey } from "@/lib/retro/celebration-grid";

/** Each cell's picture, on the grid and over its column on the retro board. */
export const GRID_CELL_ART: Readonly<Record<GridCellKey, InkDrawing>> = {
  "mistake-worked": CLOVER,
  "mistake-failed": BANANA_SKIN,
  "experiment-worked": FLASK_WORKED,
  "experiment-failed": FLASK_CRACKED,
  "practice-worked": LIST_KEPT,
  "practice-failed": LIST_TORN,
};
