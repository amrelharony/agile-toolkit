import { runMarkdown } from "@/lib/flow-games/markdown";
import type { FlowGameRun } from "@/lib/flow-games/state";

/** A game as Markdown, for Export (lib/flow-games/markdown builds it). */
export function toMarkdown(run: FlowGameRun): string {
  return runMarkdown(run);
}
