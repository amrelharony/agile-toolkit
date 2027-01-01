import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backupFilename,
  collectBackup,
  isBackupKey,
  parseBackup,
  restoreBackup,
  RestoreWriteError,
  serializeBackup,
  workSize,
} from "@/lib/data/backup";
import { RECENT_TOOL_KEY } from "@/app/(tools)/canvas/hooks/use-recent-tool";
import { INTRO_KINDS, introMarkKey } from "@/lib/comics/intro";
import { COUNTED_KEY, READING_KEY, RETIRED_KEY } from "@/lib/comics/reading";
import {
  LAST_BACKUP_KEY,
  LAST_RESTORE_KEY,
  WORK_AT_BACKUP_KEY,
  readLastBackupAt,
} from "@/lib/data/backup-meta";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";
import { loadMemory, MEMORY_KEY } from "@/lib/agent/mascot/memory";
import { __resetMindForTests, feel, getMind } from "@/lib/agent/mascot/mind";
import { MOTION_ASKED_KEY } from "@/lib/agent/mascot/store";
import { LIVE_ROOM_KEY_PREFIX } from "@/lib/realtime/live-visitor-room";
import { SELECTED_SPRINT_KEY } from "@/lib/sprints/use-selected-sprint";
import { entityBaselineKey } from "@/lib/sync/entity-baseline";
import { OPENING_KEY } from "@/lib/theme/opening-boot";
import { LEGACY_APP_KEYS } from "@/lib/utils/clear-local-data";

beforeEach(() => localStorage.clear());

describe("toolkit backup", () => {
  it("includes tool data and preferences but never secrets or identity", () => {
    expect(isBackupKey("agile-toolkit:workspace")).toBe(true);
    expect(isBackupKey("agile-toolkit:burndown")).toBe(true);
    expect(isBackupKey("ae-theme")).toBe(true);
    expect(isBackupKey("agile-toolkit:llm")).toBe(false);
    expect(isBackupKey("agile-toolkit:user")).toBe(false);
    expect(isBackupKey("agile-toolkit:sync:unsynced-blobs")).toBe(false);
    // What the cloud acknowledged for this browser's synced entities: true
    // only beside this browser's own cache.
    expect(isBackupKey(entityBaselineKey("workspace:story"))).toBe(false);
    expect(isBackupKey("someone-else:key")).toBe(false);
  });

  it("keeps the Activity inbox out, so a restore can't bring back stale unread rows", () => {
    expect(isBackupKey("agile-toolkit:activity")).toBe(false);
    // Moments still waiting for Amr belong to this browser too.
    expect(isBackupKey("agile-toolkit:moments")).toBe(false);
    // Notification preferences and the gamification profile do travel.
    expect(isBackupKey("agile-toolkit:notification-prefs")).toBe(true);
    expect(isBackupKey("agile-toolkit:vdna")).toBe(true);
  });

  it("keeps the comics count marks out of a backup, in both directions", () => {
    const mark = "agile-toolkit:comics:entry:poster:12:3";
    expect(isBackupKey(mark)).toBe(false);
    expect(isBackupKey("agile-toolkit:comics:entry:direct")).toBe(false);
    // Which intros this device has seen: another device should still see them.
    for (const kind of INTRO_KINDS) expect(isBackupKey(introMarkKey(kind))).toBe(false);

    localStorage.setItem(mark, "2026-11-01");
    localStorage.setItem("agile-toolkit:retro", "{}");
    expect(Object.keys(collectBackup(localStorage).keys)).toEqual(["agile-toolkit:retro"]);

    localStorage.clear();
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: "",
        keys: { [mark]: "2026-11-01", "agile-toolkit:retro": "{}" },
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage);
    expect(localStorage.getItem(mark)).toBeNull();
  });

  it("carries the comic's reading and its retired reads, never the device's counted loves", () => {
    expect(isBackupKey(READING_KEY)).toBe(true);
    expect(isBackupKey(RETIRED_KEY)).toBe(true);
    expect(isBackupKey(COUNTED_KEY)).toBe(false);

    localStorage.setItem(READING_KEY, '{"read":{}}');
    localStorage.setItem(RETIRED_KEY, '{"at":"2026-12-20T07:00:00.000Z","reads":[],"seconds":0}');
    localStorage.setItem(COUNTED_KEY, "{}");
    expect(Object.keys(collectBackup(localStorage).keys).sort()).toEqual(
      [READING_KEY, RETIRED_KEY].sort()
    );

    // A file from before the new editions has no retired key: a restore takes
    // this browser's away, so the next load moves the file's old reads again.
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        createdAt: "",
        keys: { [READING_KEY]: '{"read":{"27":"2026-11-01T09:00:00.000Z"}}' },
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage);
    expect(localStorage.getItem(RETIRED_KEY)).toBeNull();
    expect(localStorage.getItem(READING_KEY)).toContain('"27"');
    // The counted marks are this device's own: a restore leaves them be.
    expect(localStorage.getItem(COUNTED_KEY)).toBe("{}");
  });

  describe("visitor AI consent: each browser is asked for itself", () => {
    it("excludes the same key the consent card writes", () => {
      // backup.ts names the key as a literal. If the card's key changes, this fails.
      expect(VISITOR_AI_CONSENT_KEY).toBe("agile-toolkit:amr-ai-consent");
      expect(isBackupKey(VISITOR_AI_CONSENT_KEY)).toBe(false);
    });

    it("leaves the consent out of an export", () => {
      localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
      localStorage.setItem("agile-toolkit:retro", "{}");
      const backup = collectBackup(localStorage);
      expect(Object.keys(backup.keys)).toEqual(["agile-toolkit:retro"]);
      expect(serializeBackup(backup)).not.toContain(VISITOR_AI_CONSENT_KEY);
    });

    it("drops the consent from a file on restore, so the card still shows", () => {
      const parsed = parseBackup(
        JSON.stringify({
          format: "agile-toolkit-backup",
          version: 1,
          createdAt: "",
          keys: {
            [VISITOR_AI_CONSENT_KEY]: VISITOR_AI_CONSENT_VERSION,
            "agile-toolkit:retro": "{}",
          },
        })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      expect(Object.keys(parsed.backup.keys)).toEqual(["agile-toolkit:retro"]);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(VISITOR_AI_CONSENT_KEY)).toBeNull();
      expect(localStorage.getItem("agile-toolkit:retro")).toBe("{}");
    });

    it("keeps this browser's own consent through a restore", () => {
      localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
      const parsed = parseBackup(
        JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys: {} })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(VISITOR_AI_CONSENT_KEY)).toBe(VISITOR_AI_CONSENT_VERSION);
    });
  });

  describe("a yes to dictation in the AI chat, since removed: older browsers still hold it", () => {
    const VOICE_CONSENT_KEY = "agile-toolkit:amr-voice-consent";

    it("stays out of an export and a restore", () => {
      expect(isBackupKey(VOICE_CONSENT_KEY)).toBe(false);
      localStorage.setItem(VOICE_CONSENT_KEY, "v1");
      localStorage.setItem("agile-toolkit:retro", "{}");
      expect(Object.keys(collectBackup(localStorage).keys)).toEqual(["agile-toolkit:retro"]);
      localStorage.clear();
      const parsed = parseBackup(
        JSON.stringify({
          format: "agile-toolkit-backup",
          version: 1,
          createdAt: "",
          keys: { [VOICE_CONSENT_KEY]: "v1", "agile-toolkit:retro": "{}" },
        })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(VOICE_CONSENT_KEY)).toBeNull();
    });
  });

  describe("a tab's live room stamp: true for a few minutes, in this browser only", () => {
    const stamp = `${LIVE_ROOM_KEY_PREFIX}some-tab`;

    it("excludes the same prefix the room's tab writes", () => {
      // backup.ts names the prefix as a literal. If the stamp's key changes, this fails.
      expect(LIVE_ROOM_KEY_PREFIX).toBe("agile-toolkit:live-room:");
      expect(isBackupKey(stamp)).toBe(false);
    });

    it("leaves the stamp out of an export and drops it from a file", () => {
      localStorage.setItem(stamp, "1");
      localStorage.setItem("agile-toolkit:retro", "{}");
      expect(Object.keys(collectBackup(localStorage).keys)).toEqual(["agile-toolkit:retro"]);

      const parsed = parseBackup(
        JSON.stringify({
          format: "agile-toolkit-backup",
          version: 1,
          createdAt: "",
          keys: { [`${LIVE_ROOM_KEY_PREFIX}old-tab`]: "1", "agile-toolkit:retro": "{}" },
        })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      expect(Object.keys(parsed.backup.keys)).toEqual(["agile-toolkit:retro"]);
    });

    it("keeps another tab's stamp through a restore, so Amr stays without tools", () => {
      localStorage.setItem(stamp, "1");
      const parsed = parseBackup(
        JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys: {} })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(stamp)).toBe("1");
    });
  });

  describe("what Amr remembers of a visitor: it travels in a backup", () => {
    // Someone he has known a while, on the browser the backup is taken from.
    const memory = JSON.stringify({
      v: 1,
      firstDay: "2026-11-01",
      lastDay: "2026-11-09",
      days: 4,
      streak: 2,
      counts: { pat: 7 },
      recent: ["wave"],
    });
    // What the browser being restored into holds: he met someone there today.
    const own = JSON.stringify({
      v: 1,
      firstDay: "2026-11-10",
      lastDay: "2026-11-10",
      days: 1,
      streak: 1,
      counts: { poke: 2 },
      recent: [],
    });
    const file = (keys: Record<string, string>) =>
      JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys });

    afterEach(() => {
      vi.useRealTimers();
      __resetMindForTests();
    });

    it("is a backup key; his notes about the browser and the visit are not", () => {
      // clear-local-data.ts names the key as a literal. If the memory's key changes, this fails.
      expect(MEMORY_KEY).toBe("mascot_memory");
      expect(isBackupKey(MEMORY_KEY)).toBe(true);
      for (const key of ["mascot_last_day", "mascot_greeted", "mascot_helped", "mascot_weather"]) {
        expect(isBackupKey(key)).toBe(false);
      }
      // LEGACY_APP_KEYS is cleared AND backed up: of Amr's keys, his look and his memory.
      expect(LEGACY_APP_KEYS.filter((key) => key.startsWith("mascot_"))).toEqual([
        "mascot_appearance",
        MEMORY_KEY,
      ]);
      for (const key of LEGACY_APP_KEYS) expect(isBackupKey(key)).toBe(true);
    });

    it("goes into an export, without his notes about the browser", () => {
      localStorage.setItem(MEMORY_KEY, memory);
      localStorage.setItem("mascot_last_day", "2026-11-9");
      localStorage.setItem("mascot_greeted", "{}");
      localStorage.setItem("agile-toolkit:retro", "{}");
      const backup = collectBackup(localStorage);
      expect(backup.keys).toEqual({ "agile-toolkit:retro": "{}", [MEMORY_KEY]: memory });
      expect(serializeBackup(backup)).not.toMatch(/mascot_(last_day|greeted)/);
    });

    it("comes back on another browser, in place of what he remembered there", () => {
      localStorage.setItem(MEMORY_KEY, memory);
      const exported = serializeBackup(collectBackup(localStorage));

      localStorage.clear();
      localStorage.setItem(MEMORY_KEY, own);
      const parsed = parseBackup(exported);
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(MEMORY_KEY)).toBe(memory);
      // And he can read it: it is the memory he would have saved himself.
      expect(loadMemory(localStorage)).toEqual(JSON.parse(memory));
    });

    it("keeps this browser's own memory when the file has none (an older backup)", () => {
      localStorage.setItem(MEMORY_KEY, own);
      localStorage.setItem("agile-toolkit:retro", "stale");
      const parsed = parseBackup(file({ "agile-toolkit:burndown": "{}" }));
      if (!parsed.ok) throw new Error(parsed.error);
      // Everything else still ends up as the file has it.
      expect(restoreBackup(parsed.backup, localStorage)).toEqual({ written: 1, removed: 1 });
      expect(localStorage.getItem("agile-toolkit:retro")).toBeNull();
      expect(localStorage.getItem(MEMORY_KEY)).toBe(own);
    });

    it("a memory in a file that isn't his doesn't stick: he starts over", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 10, 12));
      const parsed = parseBackup(file({ [MEMORY_KEY]: JSON.stringify({ v: 99, days: "many" }) }));
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(loadMemory(localStorage)).toBeNull();
      // The reloaded page meets its visitor for the first time, and saves that.
      expect(getMind().arrival).toEqual({ kind: "first" });
      expect(loadMemory(localStorage)).toMatchObject({ firstDay: "2026-11-10", days: 1 });
    });

    it("a restore forgets what the open page holds, so a save on its way can't undo it", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 10, 12));
      // This browser's Amr has someone in mind, and something has just happened to him.
      localStorage.setItem(MEMORY_KEY, own);
      getMind();
      feel("poke"); // counted now, saved a moment later

      const parsed = parseBackup(file({ [MEMORY_KEY]: memory }));
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      // The page hasn't reloaded yet: the save that was on its way doesn't land.
      vi.advanceTimersByTime(5000);
      expect(localStorage.getItem(MEMORY_KEY)).toBe(memory);

      // If something happens to him before the reload, it is added to the restored memory.
      feel("poke");
      vi.advanceTimersByTime(5000);
      expect(JSON.parse(localStorage.getItem(MEMORY_KEY)!)).toMatchObject({
        firstDay: "2026-11-01",
        lastDay: "2026-11-10",
        days: 5,
        streak: 3,
        counts: { pat: 7, poke: 1 },
        recent: ["wave"],
      });
    });

    it("the same holds when the file has no memory: the one kept is this browser's stored one", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 10, 12));
      localStorage.setItem(MEMORY_KEY, own);
      getMind();
      feel("poke");
      vi.advanceTimersByTime(5000);
      const stored = localStorage.getItem(MEMORY_KEY)!;
      expect(JSON.parse(stored).counts).toEqual({ poke: 3 });
      feel("poke"); // one more, with its save on the way

      const parsed = parseBackup(file({}));
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      vi.advanceTimersByTime(5000);
      expect(localStorage.getItem(MEMORY_KEY)).toBe(stored);
    });
  });

  it("leaves out which of home's openings are still to come: nobody made them, each browser has its own", () => {
    expect(isBackupKey(OPENING_KEY)).toBe(false);
    localStorage.setItem(OPENING_KEY, "x".repeat(600));
    expect(workSize(localStorage)).toBe(0);
  });

  describe("Amr's offer to feel the phone: each phone is asked for itself", () => {
    const look = { auraColor: "#22d3ee", feelPhone: true };

    it("excludes the same key the mark is kept under", () => {
      // backup.ts names the key as a literal. If the store's key changes, this fails.
      expect(MOTION_ASKED_KEY).toBe("agile-toolkit:mascot:motion-asked");
      expect(isBackupKey(MOTION_ASKED_KEY)).toBe(false);
      // His look and the visitor's answer still travel.
      expect(isBackupKey("mascot_appearance")).toBe(true);
    });

    it("leaves the mark out of an export, the old one inside his appearance too", () => {
      localStorage.setItem(MOTION_ASKED_KEY, "1");
      localStorage.setItem("mascot_appearance", JSON.stringify({ ...look, motionAsked: true }));
      const backup = collectBackup(localStorage);
      expect(backup.keys).toEqual({ mascot_appearance: JSON.stringify(look) });
      expect(serializeBackup(backup)).not.toMatch(/motion-?asked/i);
      // The browser's own copy is not touched by taking a backup.
      expect(JSON.parse(localStorage.getItem("mascot_appearance")!).motionAsked).toBe(true);
    });

    it("drops the mark from a file, old or new, and keeps the rest of his appearance", () => {
      const parsed = parseBackup(
        JSON.stringify({
          format: "agile-toolkit-backup",
          version: 1,
          createdAt: "",
          keys: {
            [MOTION_ASKED_KEY]: "1",
            mascot_appearance: JSON.stringify({ ...look, motionAsked: true }),
          },
        })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      expect(parsed.backup.keys).toEqual({ mascot_appearance: JSON.stringify(look) });
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(MOTION_ASKED_KEY)).toBeNull();
      expect(JSON.parse(localStorage.getItem("mascot_appearance")!)).toEqual(look);
    });

    it("leaves an appearance it can't read, or one without the mark, as it is", () => {
      localStorage.setItem("mascot_appearance", "not json");
      expect(collectBackup(localStorage).keys.mascot_appearance).toBe("not json");
      localStorage.setItem("mascot_appearance", JSON.stringify(look));
      expect(collectBackup(localStorage).keys.mascot_appearance).toBe(JSON.stringify(look));
      // Only his appearance is looked into: a tool's own field of that name stays.
      localStorage.setItem("agile-toolkit:retro", JSON.stringify({ motionAsked: true }));
      expect(collectBackup(localStorage).keys["agile-toolkit:retro"]).toBe(
        JSON.stringify({ motionAsked: true })
      );
    });

    it("keeps this phone's own mark through a restore", () => {
      localStorage.setItem(MOTION_ASKED_KEY, "1");
      const parsed = parseBackup(
        JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys: {} })
      );
      if (!parsed.ok) throw new Error(parsed.error);
      restoreBackup(parsed.backup, localStorage);
      expect(localStorage.getItem(MOTION_ASKED_KEY)).toBe("1");
    });
  });

  it("round-trips the toolkit's data through a file", () => {
    localStorage.setItem("agile-toolkit:workspace", JSON.stringify({ state: { okrs: [1] } }));
    localStorage.setItem("agile-toolkit:burndown", JSON.stringify({ state: { points: 40 } }));
    localStorage.setItem("agile-toolkit:llm", JSON.stringify({ apiKey: "sk-secret" }));
    const file = serializeBackup(collectBackup(localStorage, new Date("2026-10-16T10:00:00Z")));
    expect(file).not.toContain("sk-secret");

    localStorage.clear();
    localStorage.setItem("agile-toolkit:retro", "stale");
    const parsed = parseBackup(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = restoreBackup(parsed.backup, localStorage);
    expect(result).toEqual({ written: 2, removed: 1 });
    expect(JSON.parse(localStorage.getItem("agile-toolkit:workspace")!)).toEqual({
      state: { okrs: [1] },
    });
    expect(localStorage.getItem("agile-toolkit:retro")).toBeNull();
  });

  it("leaves excluded keys alone on restore", () => {
    localStorage.setItem("agile-toolkit:llm", "keep-me");
    const parsed = parseBackup(
      JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys: {} })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage);
    expect(localStorage.getItem("agile-toolkit:llm")).toBe("keep-me");
  });

  it("rejects files that aren't backups", () => {
    expect(parseBackup("not json").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ hello: 1 })).ok).toBe(false);
    expect(
      parseBackup(JSON.stringify({ format: "agile-toolkit-backup", version: 99, keys: {} })).ok
    ).toBe(false);
  });

  it("says a file is from a newer toolkit only when its format number is higher", () => {
    const error = (version: unknown) => {
      const parsed = parseBackup(
        JSON.stringify({ format: "agile-toolkit-backup", version, keys: {} })
      );
      return parsed.ok ? null : parsed.error;
    };
    expect(error(99)).toBe("This backup is from a newer version of the toolkit (format 99).");
    expect(error(0)).toBe("This backup's format (0) isn't one the toolkit can read.");
    expect(error("1")).toBe("This backup's format (1) isn't one the toolkit can read.");
    expect(error(1.5)).toBe("This backup's format (1.5) isn't one the toolkit can read.");
    expect(error(undefined)).toBe("This backup is damaged: it doesn't say which format it is in.");
    expect(error(null)).toBe("This backup is damaged: it doesn't say which format it is in.");
  });

  it("drops foreign keys, secrets and prototype-polluting payloads", () => {
    const text = JSON.stringify({
      format: "agile-toolkit-backup",
      version: 1,
      createdAt: "",
      keys: {
        "agile-toolkit:llm": "smuggled",
        "evil:key": "x",
        "agile-toolkit:workspace": '{"__proto__":{"polluted":true},"state":{}}',
      },
    });
    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(Object.keys(parsed.backup.keys)).toEqual(["agile-toolkit:workspace"]);
    expect(parsed.backup.keys["agile-toolkit:workspace"]).toBe('{"state":{}}');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("names files by local date", () => {
    expect(backupFilename(new Date(2026, 9, 16, 23, 30))).toBe(
      "agile-toolkit-backup-2026-10-16.json"
    );
  });
});

/**
 * A file that is JSON outside but damaged inside (audit DATA-02): a store's
 * value that isn't JSON, or isn't text at all. parseBackup used to keep the
 * first as it was, so the store failed to load it and started empty, and
 * dropped the second without a word, so the restore then deleted this
 * browser's copy of that store. A file whose every entry was dropped still
 * offered to restore, and emptied the browser.
 */
describe("a backup whose data is damaged inside", () => {
  const WS = "agile-toolkit:workspace";
  const RETRO = "agile-toolkit:retro";
  const current = '{"state":{"teamName":"Current"},"version":1}';
  const file = (keys: Record<string, unknown>) =>
    JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys });

  beforeEach(() => {
    localStorage.setItem(WS, current);
    localStorage.setItem(RETRO, '{"r":"old"}');
  });

  it("names a store whose value isn't JSON, and the restore keeps this browser's copy of it", () => {
    const parsed = parseBackup(file({ [WS]: "incomplete {", [RETRO]: '{"r":"new"}' }));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.skipped).toEqual([{ key: WS, reason: "unreadable" }]);
    expect(parsed.backup.unreadable).toEqual([WS]);
    expect(Object.keys(parsed.backup.keys)).toEqual([RETRO]);

    expect(restoreBackup(parsed.backup, localStorage)).toEqual({ written: 1, removed: 0 });
    expect(localStorage.getItem(WS)).toBe(current);
    expect(localStorage.getItem(RETRO)).toBe('{"r":"new"}');
  });

  it("names a store written as an object instead of text, and keeps this browser's copy", () => {
    const parsed = parseBackup(
      file({ [WS]: { version: 1, state: { teamName: "Incoming" } }, [RETRO]: "{}" })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.skipped).toEqual([{ key: WS, reason: "unreadable" }]);
    restoreBackup(parsed.backup, localStorage);
    expect(localStorage.getItem(WS)).toBe(current);
  });

  it("keeps the values the toolkit stores as plain text, and a legacy key's copy, as they are", () => {
    // backup.ts names these keys as literals. If one changes, this fails.
    expect(SELECTED_SPRINT_KEY).toBe("agile-toolkit:sprint-metrics:selected");
    expect(RECENT_TOOL_KEY).toBe("agile-toolkit:canvas-recent-tool");
    const text = {
      "ae-theme": "dark",
      [SELECTED_SPRINT_KEY]: "sprint-7",
      "agile-toolkit:amr-panel-size": "large",
      [RECENT_TOOL_KEY]: "connector",
      // What a migration couldn't read, kept as it was (lib/data/migrate-legacy-key).
      "agile-toolkit:raci:migrated": "not json {",
      "agile-toolkit:raci:migrated:1700000000000": "also not json",
    };
    const parsed = parseBackup(file(text));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.skipped).toEqual([]);
    expect(parsed.backup.unreadable).toBeUndefined();
    expect(parsed.backup.keys).toEqual(text);
  });

  it("records what it leaves out that isn't the toolkit's to restore", () => {
    const parsed = parseBackup(
      file({ "agile-toolkit:llm": '{"apiKey":"x"}', "evil:key": "x", [RETRO]: "{}" })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.skipped).toEqual([
      { key: "agile-toolkit:llm", reason: "not-restored" },
      { key: "evil:key", reason: "not-restored" },
    ]);
  });

  it("refuses a file whose every entry is damaged, before anything changes", () => {
    const parsed = parseBackup(file({ [WS]: { version: 1, state: {} }, [RETRO]: 42 }));
    expect(parsed).toEqual({
      ok: false,
      error: "This backup is damaged: none of its data can be read.",
    });
    expect(localStorage.getItem(WS)).toBe(current);
  });

  it("refuses a file that holds only what a restore never brings back", () => {
    expect(parseBackup(file({ "agile-toolkit:llm": "{}", "evil:key": "x" }))).toEqual({
      ok: false,
      error: "This file holds no toolkit data to restore.",
    });
  });

  it("still takes a file with no entries at all, which empties this browser (control)", () => {
    const parsed = parseBackup(file({}));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.skipped).toEqual([]);
    restoreBackup(parsed.backup, localStorage);
    expect(localStorage.getItem(WS)).toBeNull();
  });
});

/**
 * A restore that doesn't fit (audit DATA-03). It removed and wrote key by
 * key with nothing to fall back on, so a write that failed part way (storage
 * full) left this browser half old, half new, and the open page, never
 * reloaded, then saved its old state over part of it. Now every key it
 * touched goes back as it was, and it says so.
 */
describe("a restore whose write fails part way", () => {
  const WS = "agile-toolkit:workspace";
  const THEME = "ae-theme";
  const RETRO = "agile-toolkit:retro";
  const NEW = "agile-toolkit:new";
  const OLD: Record<string, string> = {
    [WS]: '{"state":{"teamName":"Current"},"version":1}',
    [THEME]: "light",
    [RETRO]: '{"r":"old"}',
  };
  const NEXT: Record<string, string> = {
    [NEW]: '{"n":1}',
    [RETRO]: '{"r":"new"}',
    [WS]: '{"state":{"teamName":"Incoming"},"version":1}',
  };
  const file = (keys: Record<string, string>) =>
    JSON.stringify({ format: "agile-toolkit-backup", version: 1, createdAt: "", keys });
  const held = () => {
    const out: Record<string, string> = {};
    for (const key of [WS, THEME, RETRO, NEW]) {
      const value = localStorage.getItem(key);
      if (value !== null) out[key] = value;
    }
    return out;
  };

  /** Make the `n`th write from now on fail, or every one from it on. */
  function failWrite(n: number, { andAfter = false } = {}) {
    const real = Storage.prototype.setItem;
    let count = 0;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      count++;
      if (count === n || (andAfter && count > n)) {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      return real.call(this, key, value);
    });
  }

  beforeEach(() => {
    for (const [key, value] of Object.entries(OLD)) localStorage.setItem(key, value);
  });

  afterEach(() => vi.restoreAllMocks());

  // Writes 4 and 5 are the time of the restore and how much it holds, which
  // the backup reminder goes by.
  it.each([1, 2, 3, 4, 5])("puts everything back as it was when write %i fails", (n) => {
    const parsed = parseBackup(file(NEXT));
    if (!parsed.ok) throw new Error(parsed.error);
    failWrite(n);
    let thrown: unknown;
    try {
      restoreBackup(parsed.backup, localStorage);
    } catch (err) {
      thrown = err;
    }
    vi.restoreAllMocks();
    expect(thrown).toBeInstanceOf(RestoreWriteError);
    expect((thrown as RestoreWriteError).intact).toBe(true);
    expect((thrown as RestoreWriteError).cause).toMatchObject({ name: "QuotaExceededError" });
    expect(held()).toEqual(OLD);
    expect(localStorage.getItem(LAST_RESTORE_KEY)).toBeNull();
    expect(localStorage.getItem(WORK_AT_BACKUP_KEY)).toBeNull();
  });

  it("says so when not everything could go back", () => {
    const parsed = parseBackup(file(NEXT));
    if (!parsed.ok) throw new Error(parsed.error);
    failWrite(2, { andAfter: true });
    let thrown: unknown;
    try {
      restoreBackup(parsed.backup, localStorage);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(RestoreWriteError);
    expect((thrown as RestoreWriteError).intact).toBe(false);
  });

  it("puts everything back when the browser's real storage fills up", () => {
    const pad = (n: number) => "x".repeat(n);
    localStorage.clear();
    // The Activity inbox is never in a backup, and a restore leaves it alone.
    localStorage.setItem("agile-toolkit:activity", JSON.stringify({ rows: pad(2_200_000) }));
    localStorage.setItem(WS, JSON.stringify({ state: { notes: pad(200_000) }, version: 1 }));
    localStorage.setItem(RETRO, '{"r":"old"}');
    const all = () => {
      const out: Record<string, string | null> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        out[key] = localStorage.getItem(key);
      }
      return out;
    };
    const before = all();
    const parsed = parseBackup(
      file({
        "agile-toolkit:canvas": JSON.stringify({ state: { boards: pad(1_000_000) }, version: 0 }),
        [RETRO]: '{"r":"new"}',
        [WS]: JSON.stringify({ state: { notes: pad(2_000_000) }, version: 1 }),
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(() => restoreBackup(parsed.backup, localStorage)).toThrow(RestoreWriteError);
    expect(all()).toEqual(before);
  });

  it.each([true, false])(
    "restores a fitting backup in either key order near quota (growing first %s)",
    (growingFirst) => {
      localStorage.clear();
      const inbox = "agile-toolkit:activity";
      const retained = JSON.stringify({ rows: "i".repeat(2_000_000) });
      const small = JSON.stringify({ note: "short" });
      const large = JSON.stringify({ note: "x".repeat(2_000_000) });
      localStorage.setItem(inbox, retained);
      localStorage.setItem(WS, large);
      localStorage.setItem(RETRO, small);
      // Both snapshots fit. Writing the larger retro first would temporarily
      // require six million characters, before the old workspace shrinks.
      const entries = growingFirst
        ? { [RETRO]: large, [WS]: small }
        : { [WS]: small, [RETRO]: large };
      const parsed = parseBackup(file(entries));
      if (!parsed.ok) throw new Error(parsed.error);
      expect(restoreBackup(parsed.backup, localStorage)).toEqual({ written: 2, removed: 0 });
      expect(localStorage.getItem(inbox)).toBe(retained);
      expect(localStorage.getItem(WS)).toBe(small);
      expect(localStorage.getItem(RETRO)).toBe(large);
    }
  );

  it("a restore that fits still writes everything (control)", () => {
    const parsed = parseBackup(file(NEXT));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(restoreBackup(parsed.backup, localStorage)).toEqual({ written: 3, removed: 1 });
    expect(held()).toEqual(NEXT);
  });
});

/**
 * "Last backup" says how new the data here is. It is set by a download and
 * isn't in any file, so a restore left it as it was: after restoring a
 * November file over work downloaded today, it still said "today" for data
 * that was never in today's file (audit V3 validation, missed defects).
 */
describe("'Last backup' after a restore", () => {
  const RETRO = "agile-toolkit:retro";
  const TODAY = "2026-12-16T09:00:00.000Z";
  const NOVEMBER = "2026-11-01T12:00:00.000Z";
  /** When each restore here runs. */
  const NOW = "2026-12-21T12:00:00.000Z";
  const restore = (fields: Record<string, unknown>) => {
    const parsed = parseBackup(
      JSON.stringify({
        format: "agile-toolkit-backup",
        version: 1,
        keys: { [RETRO]: "{}" },
        ...fields,
      })
    );
    if (!parsed.ok) throw new Error(parsed.error);
    restoreBackup(parsed.backup, localStorage, new Date(NOW));
  };

  beforeEach(() => localStorage.setItem(LAST_BACKUP_KEY, TODAY));

  it("takes the restored file's date, older or newer", () => {
    restore({ createdAt: NOVEMBER });
    expect(readLastBackupAt()).toBe(NOVEMBER);
    restore({ createdAt: "2026-12-20T08:00:00.000Z" });
    expect(readLastBackupAt()).toBe("2026-12-20T08:00:00.000Z");
  });

  /**
   * The file's date isn't this browser's clock: a hand-edited file, or one
   * made where the clock ran ahead, said "Last backup: today" until 2099 and
   * kept the backup reminder quiet until then.
   */
  it("never takes a date later than the restore: a file dated in the future counts as made now", () => {
    restore({ createdAt: "2099-01-01T00:00:00.000Z" });
    expect(readLastBackupAt()).toBe(NOW);
  });

  it("forgets it when the file's date can't be read", () => {
    restore({ createdAt: "" });
    expect(readLastBackupAt()).toBeNull();
  });

  it("takes the earlier date when the file changed only part of the data", () => {
    restore({ createdAt: NOVEMBER, partial: true });
    expect(readLastBackupAt()).toBe(NOVEMBER);
    // The rest is still only as new as the last download.
    localStorage.setItem(LAST_BACKUP_KEY, TODAY);
    restore({ createdAt: "2026-12-20T08:00:00.000Z", partial: true });
    expect(readLastBackupAt()).toBe(TODAY);
    // A key the file can't read stays as it was here: the same.
    restore({
      createdAt: "2026-12-20T08:00:00.000Z",
      keys: { [RETRO]: "{}", "agile-toolkit:workspace": "incomplete {" },
    });
    expect(readLastBackupAt()).toBe(TODAY);
    // Nothing here was backed up: still none.
    localStorage.removeItem(LAST_BACKUP_KEY);
    restore({ createdAt: NOVEMBER, partial: true });
    expect(readLastBackupAt()).toBeNull();
  });

  it("stays as it was when the restore doesn't fit", () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key === RETRO)
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return real.call(this, key, value);
    });
    expect(() => restore({ createdAt: NOVEMBER })).toThrow(RestoreWriteError);
    vi.restoreAllMocks();
    expect(readLastBackupAt()).toBe(TODAY);
  });
});
