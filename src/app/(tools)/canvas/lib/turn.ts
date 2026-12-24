import { normalizedRect, rotateRect, type Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Which objects can be turned, and the angle one is drawn at. A pen
 * drawing, a kanban, a vote, an embed, a line, an arrow and a connector are
 * always drawn straight, but the rotate knob used to save an angle on them
 * all the same, so boards out there hold angles nothing shows. Read an
 * object's angle through here, never from `rotation` by itself, or what a
 * press, a marquee or a kanban's cards go by isn't what is on the board.
 */
const DRAWN_STRAIGHT: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "freehand",
  "kanban",
  "voting",
  "embed",
  "line",
  "arrow",
  "connector",
]);

/** Whether the rotate knob turns `o`. */
export const canTurn = (o: Pick<WhiteboardObject, "type">): boolean => !DRAWN_STRAIGHT.has(o.type);

/** The angle `o` is drawn at, degrees. */
export const drawnTurn = (o: Pick<WhiteboardObject, "type" | "rotation">): number =>
  canTurn(o) ? (o.rotation ?? 0) : 0;

/** The board box around `o` as it's drawn: a turned one's corners reach out of its own box. */
export const drawnRect = (o: WhiteboardObject): Rect => rotateRect(normalizedRect(o), drawnTurn(o));
