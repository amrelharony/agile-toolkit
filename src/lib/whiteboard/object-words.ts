/**
 * The words on an object, as someone reading the board aloud would say
 * them: no tags, no "[Sketch · 40 points]" (search's objectText is for the
 * AI and for finding things), and nothing for what has no words.
 */
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { noteText } from "./search";

const flat = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export function objectWords(o: WhiteboardObject): string {
  switch (o.type) {
    case "sticky":
    case "text":
      return flat(noteText(o.content));
    // Plain text always, as the board draws it.
    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle":
      return flat(o.content);
    case "card":
      return flat(o.title);
    case "voting":
      return flat(o.question);
    case "mindMapNode":
      return flat(o.text);
    case "frame":
    case "kanban":
    case "timer":
    case "diagramShape":
    case "connector":
    case "line":
    case "arrow":
      return flat(o.label);
    case "table":
      return (o.rows ?? [])
        .flat()
        .map((cell) => flat(cell))
        .filter((cell) => cell !== "")
        .join(", ");
    default:
      return "";
  }
}
