/**
 * Before a restore replaces this browser's data, the confirmation shows what
 * the file holds against what is here now, and offers to download what is
 * here first (audits D02 and S12). It described the file only by its date
 * and a count of storage keys ("3 items": one key holds the whole
 * workspace), and its only buttons were Cancel and Restore backup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

const h = vi.hoisted(() => ({ announced: vi.fn() }));
vi.mock("@/lib/data/backup-meta", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/backup-meta")>()),
  announceRestored: h.announced,
}));

import { saveAs } from "file-saver";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { YourDataDialog } from "@/components/data/your-data-dialog";
import { parseBackup, type BackupFileV1 } from "@/lib/data/backup";
import {
  backupInventory,
  backupKeyLabel,
  OTHER_DATA_LABEL,
  workspaceListLabel,
} from "@/lib/data/backup-inventory";
import { LAST_BACKUP_KEY } from "@/lib/data/backup-meta";

const WS = "agile-toolkit:workspace";
const FEEDBACK = "agile-toolkit:feedback-studio";
const RETRO = "agile-toolkit:retro-board";

const workspace = (state: Record<string, unknown>) => JSON.stringify({ state, version: 1 });

/** Five kinds of work in three keys, as the D02 probe had it. */
const FILE_KEYS = {
  [WS]: workspace({
    teamName: "Backup team",
    teamMembers: [{ id: "m1", name: "Nour" }],
    sprints: [{ id: "s1", name: "Sprint 9" }],
    modelMigrations: [{ id: "mm1" }],
    stories: [],
    _ttPast: [{}, {}],
  }),
  [FEEDBACK]: JSON.stringify({ state: { notes: [{ id: "n1" }] }, version: 0 }),
  "agile-toolkit:history": JSON.stringify({ state: { events: [] }, version: 0 }),
};

const HERE_KEYS = {
  [WS]: workspace({
    teamName: "Current team",
    teamMembers: [{ id: "a" }, { id: "b" }, { id: "c" }],
    stories: [{ id: "x" }, { id: "y" }],
  }),
  [RETRO]: JSON.stringify({ state: {}, version: 0 }),
  "agile-toolkit:history": JSON.stringify({ state: { events: [] }, version: 0 }),
  mascot_memory: JSON.stringify({ v: 1 }),
};

function parsed(keys: Record<string, unknown>, extra: Record<string, unknown> = {}): BackupFileV1 {
  const result = parseBackup(
    JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys, ...extra })
  );
  if (!result.ok) throw new Error(result.error);
  return result.backup;
}

describe("what a backup key is called", () => {
  it("names a tool's key by the tool, Amr's by him, and the rest as other data", () => {
    expect(backupKeyLabel(WS)).toBe("Workspace");
    expect(backupKeyLabel(FEEDBACK)).toBe("Feedback Studio");
    // A key that starts with a tool's id and goes on.
    expect(backupKeyLabel(RETRO)).toBe("Retro Board");
    expect(backupKeyLabel("agile-toolkit:canvas-touch-tips-seen")).toBe("Canvas");
    expect(backupKeyLabel("agile-toolkit:raci:migrated")).toBe("RACI Matrix Builder");
    expect(backupKeyLabel("mascot_appearance")).toBe("Amr");
    expect(backupKeyLabel("agile-toolkit:amr-panel-size")).toBe("Amr");
    expect(backupKeyLabel("ae-theme")).toBe(OTHER_DATA_LABEL);
    expect(backupKeyLabel("agile-toolkit:dock-timer")).toBe(OTHER_DATA_LABEL);
  });

  it("writes a workspace list's name in words", () => {
    expect(workspaceListLabel("teamMembers")).toBe("Team members");
    expect(workspaceListLabel("modelMigrations")).toBe("Model migrations");
    expect(workspaceListLabel("okrs")).toBe("OKRs");
    expect(workspaceListLabel("llmEvals")).toBe("LLM evals");
    expect(workspaceListLabel("stories")).toBe("Stories");
  });
});

describe("the inventory of a backup against this browser", () => {
  it("counts each workspace list on either side, then says which tools have data where", () => {
    expect(backupInventory(parsed(FILE_KEYS), HERE_KEYS)).toEqual([
      { group: "workspace", label: "Model migrations", file: 1, here: 0 },
      { group: "workspace", label: "Sprints", file: 1, here: 0 },
      { group: "workspace", label: "Stories", file: 0, here: 2 },
      { group: "workspace", label: "Team members", file: 1, here: 3 },
      { group: "other", label: "Feedback Studio", file: true, here: false },
      { group: "other", label: "Retro Board", file: false, here: true },
      { group: "other", label: "Tool activity history", file: true, here: true },
      // Amr's memory stays when a file has none: not listed.
    ]);
  });

  it("lists only what a partial file holds, since the rest stays as it is", () => {
    const backup = parsed({ [FEEDBACK]: FILE_KEYS[FEEDBACK] }, { partial: true });
    expect(backupInventory(backup, HERE_KEYS)).toEqual([
      { group: "other", label: "Feedback Studio", file: true, here: false },
    ]);
  });

  it("says what the file has but can't read", () => {
    const backup = parsed({
      [WS]: "incomplete {",
      [FEEDBACK]: "{ also broken",
      "agile-toolkit:history": FILE_KEYS["agile-toolkit:history"],
    });
    expect(backupInventory(backup, HERE_KEYS)).toEqual([
      { group: "workspace", label: "Workspace", file: "unreadable", here: true },
      { group: "other", label: "Feedback Studio", file: "unreadable", here: false },
      { group: "other", label: "Retro Board", file: false, here: true },
      { group: "other", label: "Tool activity history", file: true, here: true },
    ]);
  });
});

describe("the restore confirmation", () => {
  const fileText = JSON.stringify({
    format: "agile-toolkit-backup",
    version: 1,
    createdAt: "2026-12-01T12:00:00.000Z",
    keys: FILE_KEYS,
  });

  beforeEach(() => {
    localStorage.clear();
    for (const [key, value] of Object.entries(HERE_KEYS)) localStorage.setItem(key, value);
    vi.mocked(saveAs).mockClear();
    h.announced.mockReset();
  });

  afterEach(() => cleanup());

  async function offer() {
    render(<YourDataDialog open onOpenChange={() => {}} />);
    const input = document.getElementById("restore-backup-file") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([fileText], "backup.json", { type: "application/json" })] },
    });
    return screen.findByRole("dialog", { name: "Replace this browser's data?" });
  }

  it("shows what the file holds against what is here now", async () => {
    const confirm = await offer();
    const table = within(confirm).getByRole("table", {
      name: "What the file holds, and what this browser holds now",
    });
    const row = (name: string) =>
      within(table).getByRole("rowheader", { name }).closest("tr")!.textContent?.replace(name, "");
    expect(row("Team members")).toBe("13");
    expect(row("Model migrations")).toBe("10");
    expect(row("Feedback Studio")).toBe("YesNo");
    expect(row("Retro Board")).toBe("NoYes");
  });

  it("offers to download what is here first, and stays open for the restore", async () => {
    const confirm = await offer();
    fireEvent.click(within(confirm).getByRole("button", { name: "Download what's here first" }));
    expect(saveAs).toHaveBeenCalledTimes(1);
    const blob = vi.mocked(saveAs).mock.calls[0][0] as Blob;
    expect(await blob.text()).toContain("Current team");
    expect(localStorage.getItem(LAST_BACKUP_KEY)).not.toBeNull();
    expect(within(confirm).getByRole("button", { name: "Downloaded what's here" })).toBeVisible();
    // Nothing is replaced until the restore itself.
    expect(localStorage.getItem(WS)).toContain("Current team");
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore backup" }));
    expect(localStorage.getItem(WS)).toContain("Backup team");
    expect(h.announced).toHaveBeenCalledTimes(1);
  });
});

describe("the download's confirmation in place", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(saveAs).mockClear();
  });

  afterEach(() => cleanup());

  it("counts one item as '1 item' (audit D02)", async () => {
    localStorage.setItem(WS, HERE_KEYS[WS]);
    render(
      <LiveAnnouncerProvider>
        <YourDataDialog open onOpenChange={() => {}} />
      </LiveAnnouncerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Download backup" }));
    expect(saveAs).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Backup downloaded: 1 item saved."
      )
    );
  });
});
