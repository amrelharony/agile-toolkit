import { RETRO_COLUMN_PALETTE, type RetroFormat } from "@/lib/constants/retro-formats";
import { draftBox, draftLine } from "@/lib/ink/draft";
import * as ART from "@/lib/ink/drawings/options/retro-formats";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkTone } from "@/lib/ink/types";

const FORMAT_ART: Readonly<Record<string, InkDrawing>> = {
  "start-stop-continue": ART.THREE_SIGNS,
  "4ls": ART.FOUR_NOTES,
  sailboat: ART.SAILBOAT,
  "mad-sad-glad": ART.THREE_FACES,
  daki: ART.FOUR_MOVES,
  starfish: ART.STARFISH,
  "lean-coffee": ART.CUP_AND_CARDS,
  timeline: ART.YEAR_LINE,
  "celebration-grid": ART.PENNANT_GRID,
  seismograph: ART.NEEDLE,
  overall: ART.SHARED_GROUND,
};

/** A format of the team's own, before it has any columns. */
export const NEW_FORMAT_ART = ART.OWN_COLUMNS;

/** The palette a custom format's columns take their colours from, as paint. */
const OWN_PAINTS: readonly InkTone[] = ["accent", "moss", "warning", "accent3", "danger", "info"];

const ownBoards = new Map<number, InkDrawing>();

/** The board a team's own columns make: as many of them, in the colours they get. */
export function ownBoard(count: number): InkDrawing {
  const n = Math.max(1, Math.min(RETRO_COLUMN_PALETTE.length, Math.floor(count) || 1));
  let board = ownBoards.get(n);
  if (!board) {
    const [left, right, top, foot] = [3.6, 44.4, 6, 42];
    const w = (right - left) / n;
    const at = (i: number) => left + w * i;
    board = {
      name: `own-board-${n}`,
      viewBox: OPTION_VIEWBOX,
      pen: OPTION_PEN,
      strokes: [
        { d: draftBox(left, top, right - left, foot - top, { seed: n, r: 1.4 }), fill: "paper" },
        ...Array.from({ length: n }, (_, i) => ({
          d: draftBox(at(i), top, w, 9.4, { seed: n * 7 + i, r: 1 }),
          fill: OWN_PAINTS[i % OWN_PAINTS.length],
          w: 1.8,
        })),
        ...Array.from({ length: n - 1 }, (_, i) => ({
          d: draftLine(at(i + 1), top + 9.4, at(i + 1), foot, { seed: n * 11 + i }),
          w: 1.8,
        })),
        {
          // A card or three in each column, so it reads as a board.
          d: Array.from({ length: n }, (_, i) =>
            Array.from({ length: 1 + ((i * 2 + n) % 3) }, (_, k) =>
              draftLine(at(i) + w * 0.24, 21.6 + k * 7, at(i) + w * 0.76, 21.4 + k * 7)
            ).join("")
          ).join(""),
          tone: "sub",
          w: 2.4,
        },
      ],
    };
    ownBoards.set(n, board);
  }
  return board;
}

/** A format's picture: the ready-made one, or the board its own columns make. */
export function formatPicture(format: Pick<RetroFormat, "id" | "columns">): InkDrawing {
  const ready = Object.prototype.hasOwnProperty.call(FORMAT_ART, format.id);
  return ready ? FORMAT_ART[format.id] : ownBoard(format.columns?.length ?? 0);
}
