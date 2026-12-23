/**
 * What a backup's stored keys hold, in the words a visitor knows: the tool
 * each key belongs to, or what else it is, and how many of each workspace
 * list the file holds against this browser. The restore confirmation shows
 * it (components/data/your-data-dialog.tsx), built from what parseBackup
 * read, so it names what can't be read too.
 */

import { tools, type ToolDefinition } from "@/lib/constants/tools";
import { restoreKeeps, type BackupFileV1 } from "@/lib/data/backup";

const APP_KEY_PREFIX = "agile-toolkit:";
const WORKSPACE_KEY = "agile-toolkit:workspace";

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

/** Words written in capitals (or their own way) in a workspace list's name. */
const WORDS: Readonly<Record<string, string>> = {
  ab: "A/B",
  adkar: "ADKAR",
  ai: "AI",
  csat: "CSAT",
  daci: "DACI",
  devex: "DevEx",
  dora: "DORA",
  hitl: "HITL",
  jtbd: "JTBD",
  llm: "LLM",
  nps: "NPS",
  okrs: "OKRs",
  ooda: "OODA",
  pi: "PI",
  raci: "RACI",
  rapid: "RAPID",
  rfcs: "RFCs",
  rlhf: "RLHF",
  slo: "SLO",
  sos: "SoS",
  wsjf: "WSJF",
};

/** A workspace list's name in words: "teamMembers" → "Team members", "okrs" → "OKRs". */
export function workspaceListLabel(field: string): string {
  const words = field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(" ")
    .map((w) => WORDS[w] ?? w);
  const [first = "", ...rest] = words;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(" ");
}

/**
 * How many items each list of a stored workspace holds, by field: null when
 * the value can't be read. A missing workspace holds none. The time-travel
 * stacks (`_tt…`) are not lists of work.
 */
function workspaceLists(raw: string | undefined): Map<string, number> | null {
  const lists = new Map<string, number>();
  if (raw === undefined) return lists;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!stored || typeof stored !== "object") return null;
  const box = stored as { state?: unknown };
  const state = box.state && typeof box.state === "object" ? box.state : stored;
  for (const [field, value] of Object.entries(state as Record<string, unknown>)) {
    if (!field.startsWith("_") && Array.isArray(value)) lists.set(field, value.length);
  }
  return lists;
}

/**
 * One line of the inventory: a count for a workspace list, whether there
 * is any data for a tool (or other data), or "unreadable" for what the
 * file holds but can't be read.
 */
export interface InventoryRow {
  /** The workspace's lists (shared by many tools), or a tool's or other data. */
  group: "workspace" | "other";
  label: string;
  file: number | boolean | "unreadable";
  here: number | boolean | "unreadable";
}

const sortLabels = (a: string, b: string) =>
  a === OTHER_DATA_LABEL ? 1 : b === OTHER_DATA_LABEL ? -1 : a.localeCompare(b);

/**
 * What `backup` holds against what this browser holds now (`here`, as a
 * backup's keys: collectBackup), for everything a restore changes: each
 * workspace list with items on either side, then each tool or other data.
 * What the restore leaves as it is (a partial file's missing keys, a key a
 * file may predate) is left out; what the file has but can't read is in,
 * since it stays as it is here.
 */
export function backupInventory(
  backup: BackupFileV1,
  here: Readonly<Record<string, string>>
): InventoryRow[] {
  const rows: InventoryRow[] = [];
  const unreadable = new Set(backup.unreadable ?? []);

  // The workspace, list by list, unless the restore leaves it as it is.
  if (unreadable.has(WORKSPACE_KEY)) {
    rows.push({
      group: "workspace",
      label: "Workspace",
      file: "unreadable",
      here: WORKSPACE_KEY in here,
    });
  } else if (!restoreKeeps(backup, WORKSPACE_KEY)) {
    const inFile = workspaceLists(backup.keys[WORKSPACE_KEY]);
    const inHere = workspaceLists(here[WORKSPACE_KEY]);
    const fields = new Set([
      ...Array.from(inFile?.keys() ?? []),
      ...Array.from(inHere?.keys() ?? []),
    ]);
    const lists = Array.from(fields)
      .map((field) => ({
        group: "workspace" as const,
        label: workspaceListLabel(field),
        file: inFile ? (inFile.get(field) ?? 0) : ("unreadable" as const),
        here: inHere ? (inHere.get(field) ?? 0) : ("unreadable" as const),
      }))
      .filter((row) => row.file !== 0 || row.here !== 0)
      .sort((a, b) => a.label.localeCompare(b.label));
    rows.push(...lists);
  }

  // Everything else, by what it is called.
  const byLabel = new Map<string, { file: boolean; unreadable: boolean; here: boolean }>();
  const keys = new Set([
    ...Object.keys(backup.keys),
    ...Array.from(unreadable),
    ...Object.keys(here),
  ]);
  keys.forEach((key) => {
    if (key === WORKSPACE_KEY) return;
    const inFile = key in backup.keys;
    if (!inFile && !unreadable.has(key) && restoreKeeps(backup, key)) return;
    const label = backupKeyLabel(key);
    const row = byLabel.get(label) ?? { file: false, unreadable: false, here: false };
    row.file ||= inFile;
    row.unreadable ||= unreadable.has(key);
    row.here ||= key in here;
    byLabel.set(label, row);
  });
  Array.from(byLabel.keys())
    .sort(sortLabels)
    .forEach((label) => {
      const row = byLabel.get(label)!;
      rows.push({
        group: "other",
        label,
        file: row.file ? true : row.unreadable ? "unreadable" : false,
        here: row.here,
      });
    });
  return rows;
}
