/**
 * Feedback Studio open in two tabs: a note saved in one survives a save in
 * another tab that was opened earlier. Each tab read the store once on
 * mount and saved its whole copy from memory, so the older tab's next save
 * (a new note, or marking one given) erased the note the other tab had
 * saved.
 *
 * Two tabs = two module instances of the real store (vi.resetModules),
 * sharing this jsdom localStorage the way two tabs share the site's. Each
 * tab reads the store as the page does (hydrateFeedbackStudio) and saves as
 * write-tab.tsx does. After a save the browser fires `storage` at the other
 * tabs; jsdom doesn't, so it is dispatched by hand.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { newNoteId, planNote, type NoteDraft } from "@/lib/feedback-studio/asks";

vi.mock("@/lib/sync/register", () => ({ registerBlobStore: () => {} }));

type StoreMod = typeof import("@/lib/feedback-studio/store");

const KEY = "agile-toolkit:feedback-studio";

/** Open Feedback Studio in a new tab: a fresh module instance, read back. */
async function openTab(): Promise<StoreMod> {
  vi.resetModules();
  const mod = (await import("@/lib/feedback-studio/store")) as StoreMod;
  await mod.hydrateFeedbackStudio();
  expect(mod.feedbackStudioReady()).toBe(true);
  return mod;
}

const draft = (marker: string): NoteDraft => ({
  model: "sbi",
  kind: "change",
  for: "",
  parts: { situation: `Meeting ${marker}`, behaviour: "Summarized", impact: "Team aligned" },
});

/** The storage event the other tabs get after a write. */
function announce(oldValue: string | null) {
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: KEY,
      oldValue,
      newValue: localStorage.getItem(KEY),
      storageArea: localStorage,
    })
  );
}

/** write-tab.tsx save() for a new note, minus the React bits. */
function save(tab: StoreMod, marker: string): string {
  const oldValue = localStorage.getItem(KEY);
  const id = newNoteId();
  const w = tab.updateFeedbackStudio((s) => {
    const plan = planNote(s, draft(marker), id, new Date().toISOString(), { create: true });
    return plan.ok ? plan.state : null;
  });
  expect(w.ok, `save of ${marker}`).toBe(true);
  announce(oldValue);
  return id;
}

const situations = (tab: StoreMod) =>
  tab
    .feedbackStudioState()
    .notes.map((x) => x.parts.situation)
    .sort();

beforeEach(() => {
  localStorage.clear();
});

describe("Feedback Studio in two tabs", () => {
  it("keeps a note saved in one tab when an older tab saves another", async () => {
    const tabA = await openTab();
    const tabB = await openTab(); // both open before either has a note
    expect(situations(tabB)).toEqual([]);

    save(tabA, "Willow");
    expect(situations(await openTab()), "a page opened now sees Willow").toEqual([
      "Meeting Willow",
    ]);

    // Tab B, brought forward without a reload, shows Willow and keeps it.
    expect(situations(tabB)).toEqual(["Meeting Willow"]);
    save(tabB, "Cedar");
    expect(situations(await openTab())).toEqual(["Meeting Cedar", "Meeting Willow"]);
  });

  it("keeps another tab's note when this tab marks its own note given", async () => {
    const tabA = await openTab();
    const oakId = save(tabA, "Oak");
    const tabB = await openTab();
    save(tabB, "Birch");
    expect(situations(tabA)).toEqual(["Meeting Birch", "Meeting Oak"]);

    // write-tab.tsx markGiven.
    const oldValue = localStorage.getItem(KEY);
    const w = tabA.updateFeedbackStudio((s) => ({
      ...s,
      notes: s.notes.map((x) =>
        x.id === oakId
          ? { ...x, status: "given", givenOn: "2026-12-15", updatedAt: new Date().toISOString() }
          : x
      ),
    }));
    expect(w.ok).toBe(true);
    announce(oldValue);

    const fresh = await openTab();
    expect(situations(fresh)).toEqual(["Meeting Birch", "Meeting Oak"]);
    expect(fresh.feedbackStudioState().notes.find((x) => x.id === oakId)?.status).toBe("given");
  });

  it("CONTROL: a tab reloaded after the other's save keeps both notes", async () => {
    const tabA = await openTab();
    save(tabA, "Willow");
    const tabBReloaded = await openTab();
    save(tabBReloaded, "Cedar");
    expect(situations(await openTab())).toEqual(["Meeting Cedar", "Meeting Willow"]);
  });
});
