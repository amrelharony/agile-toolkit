/**
 * Settings follow what other tabs save. Each settings store was read once
 * and saved whole from memory, so rewards turned off in one tab came back
 * on after any other setting was changed in a tab that was already open.
 *
 * The other tab is played as in tool-stores-other-tabs.test.ts: the key is
 * rewritten in localStorage and the `storage` event fired by hand.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { useHapticsStore } from "@/lib/stores/haptics-store";
import { useSonificationStore } from "@/lib/stores/sonification-store";
import { useHolidayStore } from "@/lib/stores/holiday-store";
import { useEmotionStore } from "@/lib/stores/emotion-store";
import { useKudosSettingsStore } from "@/lib/stores/kudos-settings-store";
import { ALARM_PREFS_KEY, useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";

type Saved = Record<string, unknown>;
const read = (key: string) =>
  JSON.parse(localStorage.getItem(key)!) as { state: Saved; version: number };

/** The other tab saves the stored copy with `patch` over it (null: removes the key). */
function otherTabSaves(key: string, patch: Saved | null) {
  if (patch === null) localStorage.removeItem(key);
  else {
    const now = read(key);
    localStorage.setItem(key, JSON.stringify({ ...now, state: { ...now.state, ...patch } }));
  }
  window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }));
}

const timer = () => useHapticsStore.getState().perCategory.timer;

const STORES = [
  {
    name: "notifications",
    key: "agile-toolkit:notification-prefs",
    store: useNotificationPrefsStore,
    reset: () =>
      useNotificationPrefsStore.setState(useNotificationPrefsStore.getInitialState(), true),
    there: { gamificationEnabled: false },
    here: () => useNotificationPrefsStore.getState().setConfirmationsAsToasts(true),
    mine: { confirmationsAsToasts: true },
  },
  {
    name: "sound",
    key: "agile-toolkit:sonification",
    store: useSonificationStore,
    reset: () => useSonificationStore.setState(useSonificationStore.getInitialState(), true),
    there: { enabled: true },
    here: () => useSonificationStore.getState().setMasterVolume(0.2),
    mine: { masterVolume: 0.2 },
  },
  {
    name: "seasonal looks",
    key: "agile-toolkit:holiday",
    store: useHolidayStore,
    reset: () => useHolidayStore.setState(useHolidayStore.getInitialState(), true),
    there: { enabled: false },
    here: () => useHolidayStore.getState().setPreview("new-year"),
    mine: { previewThemeId: "new-year" },
  },
  {
    name: "mood",
    key: "agile-toolkit:emotion",
    store: useEmotionStore,
    reset: () => useEmotionStore.setState(useEmotionStore.getInitialState(), true),
    there: { useTimeSignal: false },
    here: () => useEmotionStore.getState().setRespectReducedMotion(false),
    mine: { respectReducedMotion: false },
  },
  {
    name: "Kudos",
    key: "agile-toolkit:kudos-settings",
    store: useKudosSettingsStore,
    reset: () => useKudosSettingsStore.setState(useKudosSettingsStore.getInitialState(), true),
    there: { aiSentiment: false },
    here: () => useKudosSettingsStore.getState().setBeaconHeader(false),
    mine: { beaconHeader: false },
  },
];

beforeEach(async () => {
  localStorage.clear();
  for (const { store, reset } of STORES) {
    reset();
    await store.persist.rehydrate();
  }
  useHapticsStore.setState(useHapticsStore.getInitialState(), true);
  await useHapticsStore.persist.rehydrate();
});

describe.each(STORES)("$name settings in two tabs", ({ key, store, there, here, mine }) => {
  it("keeps the choice made in the other tab when another is made here", () => {
    otherTabSaves(key, there);
    expect(store.getState()).toMatchObject(there);
    here();
    expect(read(key).state).toMatchObject({ ...there, ...mine });
  });

  it("goes back to the starting settings when the other tab clears them, and saves nothing", () => {
    here();
    otherTabSaves(key, null);
    expect(store.getState()).not.toMatchObject(mine);
    expect(localStorage.getItem(key)).toBeNull();
  });
});

describe("vibration settings in two tabs", () => {
  it("keeps the kinds turned off in the other tab when another is changed here", () => {
    const key = "agile-toolkit:haptics";
    const { perCategory, toggleCategory } = useHapticsStore.getState();
    otherTabSaves(key, { perCategory: { ...perCategory, timer: !perCategory.timer } });
    expect(timer()).toBe(!perCategory.timer);
    toggleCategory("drag");
    expect(read(key).state.perCategory).toEqual({
      ...perCategory,
      timer: !perCategory.timer,
      drag: !perCategory.drag,
    });
  });
});

describe("the timers' sound in two tabs", () => {
  it("is on here once it is turned on in the other tab", () => {
    useAlarmPrefs.getState().setSound(false);
    otherTabSaves(ALARM_PREFS_KEY, { sound: true });
    expect(useAlarmPrefs.getState().sound).toBe(true);
  });
});
