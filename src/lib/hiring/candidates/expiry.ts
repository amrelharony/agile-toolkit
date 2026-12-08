/**
 * The Hiring Kit's 90 days: a candidate is removed the first time the kit
 * opens more than 90 days after their last change (HIRING_CANDIDATES_NOTICE
 * and the guide say so). Example candidates never expire.
 *
 * - `expireCandidates` is the pure part: the stored list without the expired
 *   candidates, or null when nothing changes. It also drops rows the reader
 *   can't read (no id or plan) or repeats, which no page could show or
 *   remove, and dates a candidate with no time at all, or one dated past
 *   this device's clock (model's CLOCK_SLACK_MS), now, once, so it too
 *   expires 90 days later.
 * - `currentCandidates` is what every reader of the store shows: the clean
 *   list without the expired, so nothing past its 90 days shows even before
 *   the watcher has written.
 * - `watchCandidateExpiry` (a copy of lib/estimation/async-expiry's watcher)
 *   runs the check when hydration finishes, on every store change but its
 *   own write (a cloud pull arrives through the blob adapter's setSnapshot,
 *   a setState, so only a subscription sees it, as it sees a merge after
 *   sign-in, another device's row and an import), and when the page comes
 *   back into view. It writes outside the setState that brought the change,
 *   reports how many real candidates went through `onRemoved` (the page
 *   logs it: the history logger is a hook), and returns a stop function.
 *
 * Pure apart from the watcher's timers; no React, no "use client" module.
 */

import { isExampleId } from "@/lib/utils/example-id";
import {
  candidateTime,
  isAheadOf,
  readCandidate,
  readCandidates,
  type HiringCandidate,
} from "./model";

/** How long a candidate is kept after their last change. */
export const CANDIDATE_KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a candidate is past their 90 days at `now` (an example never is). */
export function isExpired(c: Pick<HiringCandidate, "id" | "updatedAt">, now: Date): boolean {
  if (isExampleId(c.id)) return false;
  const t = Date.parse(c.updatedAt);
  return Number.isFinite(t) && now.getTime() - t > CANDIDATE_KEEP_DAYS * DAY_MS;
}

/** The stored candidates, read clean, without any past their 90 days. */
export function currentCandidates(raw: unknown, now: Date = new Date()): HiringCandidate[] {
  return readCandidates(raw, now).filter((c) => !isExpired(c, now));
}

/**
 * `stored` without the expired candidates (and without rows nobody could
 * see), a timeless candidate dated `now`; or null when that changes
 * nothing. `removed` counts the real candidates that expired.
 */
export function expireCandidates(
  stored: unknown,
  now: Date = new Date()
): { candidates: HiringCandidate[]; removed: number } | null {
  if (!Array.isArray(stored)) return null;
  let changed = false;
  let removed = 0;
  const seen = new Set<string>();
  const out: HiringCandidate[] = [];
  for (const raw of stored) {
    const c = readCandidate(raw, now);
    if (!c || seen.has(c.id)) {
      changed = true;
      continue;
    }
    seen.add(c.id);
    if (isExpired(c, now)) {
      changed = true;
      removed++;
      continue;
    }
    // No time at all, or one past this device's clock (beyond the slack):
    // write the reader's date (now) back once, so the 90 days run from it.
    const time = candidateTime(raw);
    if (time === null || isAheadOf(time, now)) {
      changed = true;
      out.push(c);
      continue;
    }
    out.push(raw as HiringCandidate);
  }
  return changed ? { candidates: out, removed } : null;
}

interface CandidatesState {
  candidates?: unknown;
}

/** The part of the candidate store the watcher uses. */
export interface CandidateStore {
  getState(): CandidatesState;
  setState(partial: { candidates: HiringCandidate[] }): void;
  subscribe(listener: (state: CandidatesState, prev: CandidatesState) => void): () => void;
  persist: {
    hasHydrated(): boolean;
    onFinishHydration(listener: () => void): () => void;
  };
}

/**
 * Keep `store`'s candidates within their 90 days: see the file's comment.
 * `defer` runs the check after the current setState (a timeout by
 * default). Returns a function that stops watching.
 */
export function watchCandidateExpiry(
  store: CandidateStore,
  onRemoved: (count: number) => void,
  defer: (run: () => void) => void = (run) => {
    setTimeout(run, 0);
  }
): () => void {
  let stopped = false;
  let pending = false;
  let written: HiringCandidate[] | null = null;

  const run = () => {
    pending = false;
    if (stopped || !store.persist.hasHydrated()) return;
    const next = expireCandidates(store.getState().candidates);
    if (!next) return;
    written = next.candidates;
    store.setState({ candidates: next.candidates });
    if (next.removed > 0) onRemoved(next.removed);
  };
  const check = () => {
    if (pending || stopped) return;
    pending = true;
    defer(run);
  };

  const stopHydration = store.persist.onFinishHydration(check);
  const stopStore = store.subscribe((state, prev) => {
    const list = state.candidates;
    // The list this watcher wrote reads back unchanged: no second check for it.
    if (list !== prev.candidates && list !== written) check();
  });
  const onShow = () => {
    if (document.visibilityState === "visible") check();
  };
  const watchesView = typeof document !== "undefined";
  if (watchesView) document.addEventListener("visibilitychange", onShow);
  if (store.persist.hasHydrated()) check();

  return () => {
    stopped = true;
    stopHydration();
    stopStore();
    if (watchesView) document.removeEventListener("visibilitychange", onShow);
  };
}
