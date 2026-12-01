import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CANDIDATES_LOADING,
  HIRING_CANDIDATES_STORE_KEY,
  hydrateHiringCandidates,
  putBackCandidates,
  takeCandidates,
  useHiringCandidates,
  writeCandidates,
} from "@/lib/hiring/candidates/store";
import { CANDIDATES_TOO_BIG, type HiringCandidate } from "@/lib/hiring/candidates/model";

/**
 * The Hiring Kit's candidate store (lib/hiring/candidates/store): its key,
 * reading back what the browser saved, and the one write path: it waits
 * for hydration, starts from the clean list, refuses a write that would
 * make the store too big to save (never an Undo's restore), and stores it.
 */

const AT = "2026-11-30T09:00:00.000Z";
const candidate = (id: string, over: Partial<HiringCandidate> = {}): HiringCandidate => ({
  id,
  planId: "hire_a",
  label: id,
  status: "interviewing",
  scorecards: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

beforeEach(() => {
  useHiringCandidates.setState({ candidates: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the candidate store", () => {
  it("lives under its own key, apart from the workspace", () => {
    expect(HIRING_CANDIDATES_STORE_KEY).toBe("agile-toolkit:hiring-candidates");
    expect(useHiringCandidates.persist.getOptions().name).toBe(HIRING_CANDIDATES_STORE_KEY);
  });

  it("reads back what this browser saved, and refuses writes until then", async () => {
    vi.spyOn(useHiringCandidates.persist, "hasHydrated").mockReturnValue(false);
    expect(writeCandidates((list) => [...list, candidate("a")])).toBe(CANDIDATES_LOADING);
    expect(useHiringCandidates.getState().candidates).toEqual([]);
    vi.restoreAllMocks();
    localStorage.setItem(
      HIRING_CANDIDATES_STORE_KEY,
      JSON.stringify({ state: { candidates: [candidate("saved")] }, version: 0 })
    );
    await hydrateHiringCandidates();
    expect(useHiringCandidates.persist.hasHydrated()).toBe(true);
    expect(useHiringCandidates.getState().candidates.map((c) => c.id)).toEqual(["saved"]);
  });

  describe("once hydrated", () => {
    beforeEach(() => {
      vi.spyOn(useHiringCandidates.persist, "hasHydrated").mockReturnValue(true);
    });

    it("writes from the clean list and stores it clean", () => {
      useHiringCandidates.setState({
        candidates: [
          candidate("a"),
          { id: "broken" } as unknown as HiringCandidate,
          candidate("a"),
        ],
      });
      expect(writeCandidates((list) => [...list, candidate("b")])).toBeNull();
      expect(useHiringCandidates.getState().candidates.map((c) => c.id)).toEqual(["a", "b"]);
    });

    it("writes nothing for null, and passes a refusal on", () => {
      useHiringCandidates.setState({ candidates: [candidate("a")] });
      const before = useHiringCandidates.getState().candidates;
      expect(writeCandidates(() => null)).toBeNull();
      expect(writeCandidates(() => "Not today.")).toBe("Not today.");
      expect(useHiringCandidates.getState().candidates).toBe(before);
    });

    it("refuses a write that makes the store too big to save, an Undo's restore included", () => {
      const heavy = (id: string) =>
        candidate(id, {
          scorecards: [
            {
              id: `${id}-s`,
              stageId: "s1",
              interviewer: "Ana",
              scores: {},
              evidence: Object.fromEntries(
                Array.from({ length: 40 }, (_, i) => [`q${i}`, "語".repeat(250)])
              ),
              updatedAt: AT,
            },
          ],
        });
      const many = Array.from({ length: 18 }, (_, i) => heavy(`c${i}`));
      expect(writeCandidates(() => many)).toBe(CANDIDATES_TOO_BIG);
      expect(useHiringCandidates.getState().candidates).toEqual([]);
      // A removal, then the store grows back meanwhile: its Undo can't pass the cap.
      useHiringCandidates.setState({ candidates: many.slice(0, 17) });
      const { removed } = takeCandidates((c) => c.id === "c0");
      expect(writeCandidates((list) => [...list, heavy("c17")])).toBeNull();
      expect(putBackCandidates(removed)).toBe(CANDIDATES_TOO_BIG);
      expect(useHiringCandidates.getState().candidates.map((c) => c.id)).not.toContain("c0");
    });

    it("takes candidates out and puts them back in their places", () => {
      useHiringCandidates.setState({
        candidates: [candidate("a"), candidate("b", { planId: "hire_b" }), candidate("c")],
      });
      const { problem, removed } = takeCandidates((c) => c.planId === "hire_a");
      expect(problem).toBeNull();
      expect(removed.items.map((i) => i.candidate.id)).toEqual(["a", "c"]);
      expect(useHiringCandidates.getState().candidates.map((c) => c.id)).toEqual(["b"]);
      expect(putBackCandidates(removed)).toBeNull();
      expect(useHiringCandidates.getState().candidates.map((c) => c.id)).toEqual(["a", "b", "c"]);
      expect(takeCandidates(() => false).removed.items).toEqual([]);
    });
  });
});
