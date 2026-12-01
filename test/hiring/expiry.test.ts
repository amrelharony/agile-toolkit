import { afterEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import {
  CANDIDATE_KEEP_DAYS,
  currentCandidates,
  expireCandidates,
  isExpired,
  watchCandidateExpiry,
  type CandidateStore,
} from "@/lib/hiring/candidates/expiry";
import type { HiringCandidate } from "@/lib/hiring/candidates/model";

/**
 * The Hiring Kit's 90 days (lib/hiring/candidates/expiry): the pure check
 * (examples never expire; rows nobody could see go; a timeless candidate is
 * dated once), what every reader shows, and the watcher, which runs on
 * hydration, on a setState from a cloud pull (the blob adapter's
 * setSnapshot), and when the page comes back into view; its own write
 * starts no second check, and onRemoved gets the count. Time moves with a
 * Date subclass, never fake timers.
 */

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-01T09:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString();

const candidate = (id: string, updatedAt: string): HiringCandidate => ({
  id,
  planId: "hire_a",
  label: id,
  status: "interviewing",
  scorecards: [],
  createdAt: updatedAt,
  updatedAt,
});

const RealDate = Date;
/** Shift "now" to `at` for code that calls `new Date()` with no arguments. */
function shiftNow(at: Date) {
  const t = at.getTime();
  class Shifted extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date>) {
      super(...((args.length ? args : [t]) as [number]));
    }
    static now() {
      return t;
    }
  }
  vi.stubGlobal("Date", Shifted as DateConstructor);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the 90 days", () => {
  it("expires a real candidate more than 90 days after their last change, never an example", () => {
    expect(CANDIDATE_KEEP_DAYS).toBe(90);
    expect(isExpired(candidate("a", daysAgo(90)), NOW)).toBe(false);
    expect(isExpired(candidate("a", daysAgo(91)), NOW)).toBe(true);
    expect(isExpired(candidate("example-a", daysAgo(400)), NOW)).toBe(false);
  });

  it("leaves expired candidates out of what every reader shows", () => {
    const shown = currentCandidates(
      [candidate("old", daysAgo(120)), candidate("new", daysAgo(3))],
      NOW
    );
    expect(shown.map((c) => c.id)).toEqual(["new"]);
  });

  it("removes the expired, keeps the rest as stored, and counts real ones only", () => {
    const keep = candidate("new", daysAgo(3));
    const out = expireCandidates(
      [candidate("old", daysAgo(120)), keep, candidate("example-x", daysAgo(500))],
      NOW
    );
    expect(out?.removed).toBe(1);
    expect(out?.candidates.map((c) => c.id)).toEqual(["new", "example-x"]);
    expect(out?.candidates[0]).toBe(keep);
    expect(expireCandidates([keep], NOW)).toBeNull();
    expect(expireCandidates("nope", NOW)).toBeNull();
  });

  it("drops rows nobody could see and dates a timeless candidate once", () => {
    const out = expireCandidates(
      [
        { label: "no id" },
        candidate("a", daysAgo(1)),
        candidate("a", daysAgo(1)),
        { id: "t", planId: "p", label: "T" },
      ],
      NOW
    );
    expect(out?.removed).toBe(0);
    expect(out?.candidates.map((c) => c.id)).toEqual(["a", "t"]);
    expect(out?.candidates[1].updatedAt).toBe(NOW.toISOString());
    expect(expireCandidates(out!.candidates, NOW)).toBeNull();
  });

  it("dates a candidate from a clock a year ahead now, once, so it still goes 90 days later", () => {
    const yearAhead = new Date(NOW.getTime() + 365 * DAY).toISOString();
    const skewed = candidate("ahead", yearAhead);
    const slightly = candidate("slight", new Date(NOW.getTime() + 60 * 60 * 1000).toISOString());
    const out = expireCandidates([skewed, slightly], NOW);
    expect(out?.removed).toBe(0);
    expect(out?.candidates.map((c) => [c.id, c.updatedAt, c.createdAt])).toEqual([
      ["ahead", NOW.toISOString(), NOW.toISOString()],
      // An hour ahead is a clock a little apart: kept as stored.
      ["slight", slightly.updatedAt, slightly.createdAt],
    ]);
    expect(out?.candidates[1]).toBe(slightly);
    expect(expireCandidates(out!.candidates, NOW)).toBeNull();
    const later = new Date(NOW.getTime() + 91 * DAY);
    expect(expireCandidates(out!.candidates, later)?.candidates.map((c) => c.id)).toEqual([]);
    // Every reader shows it dated now, before the watcher has written.
    expect(currentCandidates([skewed], NOW)[0].updatedAt).toBe(NOW.toISOString());
  });
});

describe("watchCandidateExpiry", () => {
  function fakeStore(candidates: unknown[], hydrated = false) {
    let hydrationListeners: (() => void)[] = [];
    const state = create<{ candidates: unknown }>(() => ({ candidates }));
    let isHydrated = hydrated;
    const store: CandidateStore & { finishHydration: () => void; sets: number } = {
      sets: 0,
      getState: () => state.getState(),
      setState: (partial) => {
        store.sets++;
        state.setState(partial);
      },
      subscribe: (l) => state.subscribe(l),
      persist: {
        hasHydrated: () => isHydrated,
        onFinishHydration: (l) => {
          hydrationListeners.push(l);
          return () => {
            hydrationListeners = hydrationListeners.filter((x) => x !== l);
          };
        },
      },
      finishHydration: () => {
        isHydrated = true;
        for (const l of hydrationListeners) l();
      },
    };
    return { store, state };
  }
  const now = (run: () => void) => run();

  it("removes expired candidates when hydration finishes, and reports the count", () => {
    shiftNow(NOW);
    const { store } = fakeStore([candidate("old", daysAgo(100)), candidate("new", daysAgo(1))]);
    const removed: number[] = [];
    const stop = watchCandidateExpiry(store, (n) => removed.push(n), now);
    expect(store.sets).toBe(0);
    store.finishHydration();
    expect((store.getState().candidates as HiringCandidate[]).map((c) => c.id)).toEqual(["new"]);
    expect(removed).toEqual([1]);
    stop();
  });

  it("checks again on a cloud pull's setState, but not on its own write", () => {
    shiftNow(NOW);
    const { store, state } = fakeStore([candidate("new", daysAgo(1))], true);
    const removed: number[] = [];
    const stop = watchCandidateExpiry(store, (n) => removed.push(n), now);
    expect(store.sets).toBe(0);
    // A pull from another device brings an old candidate (setSnapshot → setState).
    state.setState({
      candidates: [candidate("new", daysAgo(1)), candidate("pulled", daysAgo(95))],
    });
    expect((store.getState().candidates as HiringCandidate[]).map((c) => c.id)).toEqual(["new"]);
    expect(store.sets).toBe(1);
    expect(removed).toEqual([1]);
    stop();
  });

  it("checks when the page comes back into view, as time passes, and stops", () => {
    shiftNow(NOW);
    const { store } = fakeStore([candidate("a", daysAgo(89))], true);
    const removed: number[] = [];
    const stop = watchCandidateExpiry(store, (n) => removed.push(n), now);
    expect(store.sets).toBe(0);
    shiftNow(new RealDate(NOW.getTime() + 2 * DAY));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(store.getState().candidates).toEqual([]);
    expect(removed).toEqual([1]);
    stop();
    store.setState({ candidates: [candidate("b", daysAgo(200))] });
    document.dispatchEvent(new Event("visibilitychange"));
    expect((store.getState().candidates as HiringCandidate[]).map((c) => c.id)).toEqual(["b"]);
  });

  it("writes nothing while nothing has expired", () => {
    shiftNow(NOW);
    const { store } = fakeStore([candidate("example-x", daysAgo(300))], true);
    const removed: number[] = [];
    const stop = watchCandidateExpiry(store, (n) => removed.push(n), now);
    expect(store.sets).toBe(0);
    expect(removed).toEqual([]);
    stop();
  });
});
