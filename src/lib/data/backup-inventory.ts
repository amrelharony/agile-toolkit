/**
 * What a backup's stored keys hold, in the words a visitor knows: the tool
 * each key belongs to, or what else it is. The restore confirmation names
 * them (components/data/your-data-dialog.tsx).
 */

import { tools, type ToolDefinition } from "@/lib/constants/tools";

const APP_KEY_PREFIX = "agile-toolkit:";

/** Everything that isn't a tool's or the workspace's: preferences, marks, legacy copies. */
export const OTHER_DATA_LABEL = "Settings and other saved data";

/** Stored data under the prefix that isn't one tool's. */
const OWN_NAMES: Readonly<Record<string, string>> = {
  workspace: "Workspace",
  history: "Tool activity history",
  vdna: "Progress and badges",
};

/** The tool `head` (a key's first part) belongs to: its id, or the longest id it starts with. */
function toolFor(head: string): ToolDefinition | undefined {
  const exact = tools.find((t) => t.id === head);
  if (exact) return exact;
  // "canvas-touch-tips-seen", "retro-board", "raci-migration".
  let best: ToolDefinition | undefined;
  for (const t of tools) {
    if (head.startsWith(`${t.id}-`) && (!best || t.id.length > best.id.length)) best = t;
  }
  return best;
}

/** What the data under a backup key is called: a tool's name, "Amr", "Workspace", or other data. */
export function backupKeyLabel(key: string): string {
  if (key.startsWith("mascot_")) return "Amr";
  if (!key.startsWith(APP_KEY_PREFIX)) return OTHER_DATA_LABEL;
  const head = key.slice(APP_KEY_PREFIX.length).split(":")[0];
  if (head === "mascot" || head.startsWith("amr-")) return "Amr";
  return OWN_NAMES[head] ?? toolFor(head)?.name ?? OTHER_DATA_LABEL;
}
