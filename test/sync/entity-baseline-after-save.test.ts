/**
 * A big workspace is saved at a pause (lib/stores/paced-storage), and the
 * sync record says what the account acknowledged for the copies saved here
 * (lib/sync/entity-baseline). The copies go first: a page the system kills
 * between the two must not leave a record of copies it never saved, which
 * the next load would read as edits made here and send over the account's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SLOW_WRITE_MS, pacedJSONStorage } from "@/lib/stores/paced-storage";
import {
  entityBaselineKey,
  hashEntityJson,
  isCleanCopy,
  loadEntityBaseline,
  replaceEntityBaseline,
  saveEntityBaseline,
  writeEntityBaselineSoon,
  type EntityBaselineRow,
} from "@/lib/sync/entity-baseline";
import { forgetLocalDataInMemory } from "@/lib/utils/local-data-resets";

const SAVED = "test:workspace";
const note = (text: string) => ({ id: "n1", text });
type State = { note: { id: string; text: string } };

let clock: number;
/** A phone on which each save is slow, so the next one waits. */
const phone = () =>
  pacedJSONStorage<State>(
    () => ({
      getItem: (k) => localStorage.getItem(k),
      setItem: (k, v) => {
        clock += SLOW_WRITE_MS * 5;
        localStorage.setItem(k, v);
      },
      removeItem: (k) => localStorage.removeItem(k),
    }),
    () => clock
  );
const save = (s: ReturnType<typeof phone>, text: string) =>
  s.setItem(SAVED, { state: { note: note(text) }, version: 1 });
const saved = () => (JSON.parse(localStorage.getItem(SAVED)!).state as State).note;
const acknowledged = (text: string, u = 1) =>
  new Map<string, EntityBaselineRow>([
    ["n1", { u, h: hashEntityJson(JSON.stringify(note(text))) }],
  ]);
/** What the next load asks: is the copy this browser saved the one the account has? */
const savedIsClean = () => {
  const row = loadEntityBaseline("notes", "owner")?.get("n1");
  return row !== undefined && isCleanCopy(row, hashEntityJson(JSON.stringify(saved())));
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  clock = 1_000;
});
afterEach(() => {
  forgetLocalDataInMemory("cleared");
  vi.useRealTimers();
});

describe("the sync record and a save still waiting", () => {
  it("saves the copy before the record of it", () => {
    const s = phone();
    save(s, "first");
    save(s, "second");
    expect(saved().text).toBe("first"); // waiting

    // The account answers the push of "second"; no timer has run since.
    saveEntityBaseline("notes", "owner", acknowledged("second"));

    expect(saved().text).toBe("second");
    expect(savedIsClean()).toBe(true);
  });

  it("saves the copy without the last item before the record goes", () => {
    const s = phone();
    save(s, "first");
    saveEntityBaseline("notes", "owner", acknowledged("first"));
    save(s, "last words");
    saveEntityBaseline("notes", "owner", new Map());
    expect(localStorage.getItem(entityBaselineKey("notes"))).toBeNull();
    expect(saved().text).toBe("last words");
  });

  it("leaves the save waiting when the record is as it was", () => {
    const s = phone();
    save(s, "first");
    saveEntityBaseline("notes", "owner", acknowledged("first"));
    save(s, "second");
    saveEntityBaseline("notes", "owner", acknowledged("first"));
    expect(saved().text).toBe("first");
  });

  it("writes no old copy over a restored one, though the record still goes out", () => {
    const s = phone();
    save(s, "before the restore");
    save(s, "typed just before it");
    writeEntityBaselineSoon("notes", () =>
      saveEntityBaseline("notes", "owner", acknowledged("before the restore"))
    );
    localStorage.setItem(SAVED, JSON.stringify({ state: { note: note("restored") }, version: 1 }));
    forgetLocalDataInMemory("restored");
    expect(loadEntityBaseline("notes", "owner")?.size).toBe(1);

    replaceEntityBaseline("notes", "owner", acknowledged("restored", 2));
    vi.runAllTimers();
    expect(saved().text).toBe("restored");
    expect(savedIsClean()).toBe(true);
  });
});
