import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isRichHtml } from "./plain-lines";

/** The marks on a note's words that a drawing has as plain words. */
const STYLED = /<(?:strong|b|em|i|u|s|a|h[1-3]|mark|code)[\s>]/i;

const hasStyledWords = (o: WhiteboardObject): boolean =>
  ((o.type === "sticky" || o.type === "text") && isRichHtml(o.content) && STYLED.test(o.content)) ||
  // A text box's size and font are drawn; a note's are not.
  (o.type === "sticky" && (o.fontSize !== undefined || o.fontFamily !== undefined));

const hasVotes = (o: WhiteboardObject): boolean =>
  (o.type === "sticky" && !!o.dotVotes) ||
  (o.type === "voting" && o.revealed && Object.keys(o.votes).length > 0);

/**
 * What the drawn exports (./export's SVG, and the PowerPoint file's
 * picture) leave out of `objects`, said by the board as it saves one; ""
 * when all of it is there. A picture format is the board as it's shown, so
 * it has these.
 */
export function leftOutOfDrawing(objects: readonly WhiteboardObject[]): string {
  const out: string[] = [];
  if (objects.some(hasStyledWords)) out.push("text styles");
  if (objects.some((o) => o.type === "diagramShape")) out.push("icons");
  if (objects.some(hasVotes)) out.push("vote counts");
  return out.length > 0 ? `Left out: ${out.join(", ")}. A PNG has them.` : "";
}
