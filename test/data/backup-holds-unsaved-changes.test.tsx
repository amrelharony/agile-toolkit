/**
 * When the browser stops saving (storage full or blocked), the banner's
 * "Download backup" must save the work as the page holds it. The backup used
 * to read localStorage alone, so the file held the last values that saved
 * and none of the edits that caused the warning, and with storage reads
 * blocked the click threw and no file came at all.
 *
 * Real modules: the workspace store, the Team Mixer store
 * (createPersistedStore), usePersisted, the history and kudos settings
 * stores (each with its own storage wrapper), the banner and the backup code.
 * Mocked: file-saver (to read the file), the sync registry (network side),
 * and the storage failures themselves.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("@/lib/sync/register", () => ({
  registerEntityCollection: () => {},
  registerBlobStore: () => {},
}));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));

import { saveAs } from "file-saver";
import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import { collectBackup, parseBackup, restoreBackup } from "@/lib/data/backup";
import { downloadBackup } from "@/lib/data/download-backup";
import { useHistoryStore } from "@/lib/history/history-store";
import type { HistoryEvent } from "@/lib/history/types";
import { useKudosSettingsStore } from "@/lib/stores/kudos-settings-store";
import { flushPacedWrites } from "@/lib/stores/paced-storage";
import { safeJSONStorage } from "@/lib/stores/safe-storage";
import {
  reportStorageWriteSuccess,
  unsavedStorageValues,
  useStorageHealth,
} from "@/lib/stores/storage-health";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";
import { setCloudPersistedValue } from "@/lib/sync/use-cloud-persisted";
import { loadMixer, readMixer, updateMixer } from "@/lib/team-mixer/store";
import { usePersisted } from "@/lib/utils/use-persisted";
import { toast } from "@/lib/utils/toast";

const WS = "agile-toolkit:workspace";
const MIXER = "agile-toolkit:team-mixer";
const NOTES = "agile-toolkit:backup-test-notes";
const HISTORY = "agile-toolkit:history";
const KUDOS_SETTINGS = "agile-toolkit:kudos-settings";
/** Fired by recordBackup: the download counted as the last backup. */
const RECORDED = "agile-toolkit:backup-recorded";

function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(blob);
  });
}

type BackupFile = { keys: Record<string, string>; partial?: boolean };

async function lastFileText(): Promise<string> {
  const calls = vi.mocked(saveAs).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return blobText(calls[calls.length - 1][0] as Blob);
}

const lastFile = async () => JSON.parse(await lastFileText()) as BackupFile;

const stateOf = (file: BackupFile, key: string) =>
  JSON.parse(file.keys[key]).state as Record<string, unknown>;
const storedWs = () => JSON.parse(localStorage.getItem(WS) ?? "null")?.state;

/** Writes to these keys fail as a full storage's would. */
function failWritesTo(...keys: string[]) {
  const real = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (keys.includes(k)) throw new DOMException("full", "QuotaExceededError");
    return real.call(this, k, v);
  });
}

/** Site data blocked: every touch of localStorage throws. */
const blockStorage = () =>
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });

function countRecorded() {
  const seen = { n: 0 };
  const on = () => seen.n++;
  window.addEventListener(RECORDED, on);
  return { seen, stop: () => window.removeEventListener(RECORDED, on) };
}

const clickBannerDownload = () => {
  render(<StorageHealthBanner />);
  fireEvent.click(screen.getByRole("button", { name: /Download backup/ }));
};

beforeAll(async () => {
  localStorage.clear();
  await useWorkspaceStore.persist.rehydrate();
  await loadMixer();
  await useHistoryStore.persist.rehydrate();
  await useKudosSettingsStore.persist.rehydrate();
});

/** One history event, as a tool logs it. */
const historyEvent = (id: string) =>
  ({
    id,
    clientEventId: id,
    clientId: "c1",
    toolRunId: "r1",
    userId: null,
    toolId: "retro",
    action: "card_added",
    payload: {},
    isMilestone: false,
    occurredAt: new Date().toISOString(),
  }) as unknown as HistoryEvent;

const eventIds = (file: BackupFile) =>
  (stateOf(file, HISTORY).events as HistoryEvent[]).map((e) => e.id);

beforeEach(() => {
  vi.mocked(saveAs).mockClear();
  useStorageHealth.setState({ writeFailed: false, dismissed: false });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Every test starts with nothing held back.
  for (const key of Array.from(unsavedStorageValues().keys())) reportStorageWriteSuccess(key);
});

describe("the backup when writes fail", () => {
  it("holds the latest edits while storage works (control)", async () => {
    useWorkspaceStore.getState().setTeamName("Saved");
    updateMixer((s) => ({ ...s, title: "First" }));
    expect(useStorageHealth.getState().writeFailed).toBe(false);
    downloadBackup();
    const file = await lastFile();
    expect(stateOf(file, WS).teamName).toBe("Saved");
    expect(stateOf(file, MIXER).title).toBe("First");
  });

  it("from the banner, holds the edits that didn't save, and counts as a backup", async () => {
    useWorkspaceStore.getState().setTeamName("Saved");
    updateMixer((s) => ({ ...s, title: "First" }));
    failWritesTo(WS, MIXER);
    useWorkspaceStore.getState().setTeamName("Latest");
    updateMixer((s) => ({ ...s, title: "Latest mix" }));
    // Controls: the failure showed, and the browser still has the old copy.
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    expect(storedWs().teamName).toBe("Saved");
    expect(readMixer().title).toBe("Latest mix");

    const recorded = countRecorded();
    clickBannerDownload();
    recorded.stop();
    const file = await lastFile();
    expect(stateOf(file, WS).teamName).toBe("Latest");
    expect(stateOf(file, MIXER).title).toBe("Latest mix");
    expect(file.partial).toBeUndefined();
    // Storage could be read, so the file is whole.
    expect(recorded.seen.n).toBe(1);
  });

  it("holds a usePersisted tool's value that didn't save, and one set from another tool", async () => {
    const hook = renderHook(() => usePersisted<string[]>(NOTES, []));
    await act(async () => {});
    failWritesTo(NOTES);
    act(() => hook.result.current[1](["unsaved note"]));
    expect(localStorage.getItem(NOTES) ?? "").not.toContain("unsaved note");
    downloadBackup();
    expect(JSON.parse((await lastFile()).keys[NOTES])).toEqual(["unsaved note"]);

    act(() => setCloudPersistedValue(NOTES, ["pushed from another tool"]));
    downloadBackup();
    expect(JSON.parse((await lastFile()).keys[NOTES])).toEqual(["pushed from another tool"]);
    hook.unmount();
  });

  it("lets a later save that went through win over the value held back", async () => {
    const failing = failWritesTo(WS);
    useWorkspaceStore.getState().setTeamName("Held back");
    expect(unsavedStorageValues().has(WS)).toBe(true);
    failing.mockRestore();

    useWorkspaceStore.getState().setTeamName("Saved later");
    expect(unsavedStorageValues().has(WS)).toBe(false);
    downloadBackup();
    expect(stateOf(await lastFile(), WS).teamName).toBe("Saved later");
  });

  it("leaves out a key whose failed write was followed by its removal", async () => {
    const storage = safeJSONStorage("backup-test");
    const failing = failWritesTo("agile-toolkit:retro");
    storage?.setItem("agile-toolkit:retro", { state: { title: "never saved" }, version: 0 });
    failing.mockRestore();
    storage?.removeItem("agile-toolkit:retro");
    expect(collectBackup().keys).not.toHaveProperty("agile-toolkit:retro");
  });

  it("holds the history and the kudos settings that didn't save", async () => {
    useHistoryStore.getState().addEvent(historyEvent("saved-event"));
    failWritesTo(HISTORY, KUDOS_SETTINGS);
    // The history store drops its oldest events and tries again; that fails too.
    useHistoryStore.getState().addEvent(historyEvent("unsaved-event"));
    useKudosSettingsStore.getState().setAiSentiment(false);
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    expect(localStorage.getItem(HISTORY)).not.toContain("unsaved-event");

    downloadBackup();
    const file = await lastFile();
    expect(eventIds(file)).toEqual(expect.arrayContaining(["saved-event", "unsaved-event"]));
    expect(stateOf(file, KUDOS_SETTINGS).aiSentiment).toBe(false);
  });

  it("lets the history's save without its oldest events win over the value held back", async () => {
    const failing = failWritesTo(HISTORY);
    useHistoryStore.getState().addEvent(historyEvent("held-event"));
    expect(unsavedStorageValues().has(HISTORY)).toBe(true);
    failing.mockRestore();

    // Full once more: the first write fails and the retry, lighter, goes through.
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    useHistoryStore.getState().addEvent(historyEvent("after-event"));
    expect(unsavedStorageValues().has(HISTORY)).toBe(false);
    expect(localStorage.getItem(HISTORY)).not.toBeNull();
  });

  it("keeps out what never belongs in a backup, held back or not", () => {
    const failing = failWritesTo("agile-toolkit:llm");
    safeJSONStorage("llm")?.setItem("agile-toolkit:llm", {
      state: { key: "not-a-real-key" },
      version: 0,
    });
    failing.mockRestore();
    expect(unsavedStorageValues().has("agile-toolkit:llm")).toBe(true);
    expect(collectBackup().keys).not.toHaveProperty("agile-toolkit:llm");
  });
});

describe("the backup after the storage fills up for real", () => {
  // jsdom's localStorage holds 5,000,000 code units, keys and values together.
  const story = (id: string, fill: string, n: number) =>
    ({ id, title: fill.repeat(n), status: "backlog" }) as Story;

  it("carries the work done since into another browser", async () => {
    localStorage.clear();
    const s = () => useWorkspaceStore.getState();
    s().removeStories(s().stories.map((x) => x.id));
    // Another site's data on the same origin, not the toolkit's.
    localStorage.setItem("other-app:cache", "x".repeat(1_500_000));
    s().setTeamName("Saved");
    s().upsertStory(story("big-1", "A", 1_500_000));
    expect(useStorageHealth.getState().writeFailed).toBe(false);

    // One more big item and the workspace no longer fits; nor does any
    // edit after it, since the whole workspace is written each time.
    s().upsertStory(story("big-2", "B", 2_200_000));
    s().setTeamName("Latest");
    s().upsertStory({ id: "s-small", title: "Small story", status: "todo" } as Story);
    // A workspace this big is saved at a pause (paced-storage): let it pass.
    flushPacedWrites();
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    expect(storedWs().teamName).toBe("Saved");

    clickBannerDownload();
    const parsed = parseBackup(await lastFileText());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // "Use another browser": clean storage, restore, load.
    localStorage.clear();
    restoreBackup(parsed.backup);
    await useWorkspaceStore.persist.rehydrate();
    expect(s().teamName).toBe("Latest");
    expect(
      s()
        .stories.map((x) => x.id)
        .sort()
    ).toEqual(["big-1", "big-2", "s-small"]);
  });
});

describe("the backup when storage can't be read", () => {
  it("still gives a file of what didn't save, says it's partial, and doesn't count it", async () => {
    const failing = failWritesTo(WS);
    useWorkspaceStore.getState().setTeamName("Only in memory");
    failing.mockRestore();
    const warning = vi.spyOn(toast, "warning");
    const recorded = countRecorded();
    blockStorage();

    let result: ReturnType<typeof downloadBackup> | null = null;
    expect(() => {
      result = downloadBackup();
    }).not.toThrow();
    recorded.stop();

    expect(result).toEqual({ items: 1, partial: true });
    const file = await lastFile();
    expect(file.partial).toBe(true);
    expect(Object.keys(file.keys)).toEqual([WS]);
    expect(stateOf(file, WS).teamName).toBe("Only in memory");
    expect(warning).toHaveBeenCalledWith(
      "This backup is only part of your data",
      expect.objectContaining({
        description: expect.stringContaining("only the 1 item that didn't save"),
      })
    );
    expect(recorded.seen.n).toBe(0);
  });

  it("from the banner, says there's nothing to back up when nothing is held back", () => {
    useStorageHealth.setState({ writeFailed: true });
    const warning = vi.spyOn(toast, "warning");
    blockStorage();
    expect(() => clickBannerDownload()).not.toThrow();
    expect(saveAs).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith("Nothing to back up", expect.anything());
  });

  it("restores a partial file over only the keys it holds", () => {
    localStorage.clear();
    localStorage.setItem("agile-toolkit:retro", '{"state":{"kept":true},"version":0}');
    localStorage.setItem(WS, '{"state":{"teamName":"Old"},"version":1}');
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: "2026-12-16T10:00:00.000Z",
        partial: true,
        keys: { [WS]: '{"state":{"teamName":"From the partial file"},"version":1}' },
      })
    );
    expect(parsed.ok && parsed.backup.partial).toBe(true);
    if (!parsed.ok) return;
    expect(restoreBackup(parsed.backup)).toEqual({ written: 1, removed: 0 });
    expect(localStorage.getItem("agile-toolkit:retro")).toContain('"kept":true');
    expect(storedWs().teamName).toBe("From the partial file");
  });
});
