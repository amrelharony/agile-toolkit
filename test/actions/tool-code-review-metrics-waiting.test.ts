/**
 * tool.code_review_metrics.* with pull requests still waiting, on both
 * transports: an open PR is stamped with when it was last known to be open
 * (openAsOf), update_sample moves the stamp, and list_state counts the wait
 * and says when there is no median because fewer than half got there. A log
 * with no first review in it says nothing of who waits, and "#30" is "30".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async (_u: string, kind: string, id: string) => {
      return rows.get(`${kind}/${id}`) ?? null;
    }),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CODE_REVIEW_LOG_ID, CODE_REVIEW_LOG_KIND } from "@/lib/quality/review";
import type { CodeReviewLog, PrSample } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/code-review-metrics";
import "@/lib/actions/workspace";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";
const PATHS: Path[] = ["handler", "mcpHandler"];
const run = <T>(path: Path, verb: string, params: Record<string, unknown> = {}) => {
  const action = registry.get(`tool.code_review_metrics.${verb}`)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<T>;
};
const seed = (path: Path, samples: PrSample[]) => {
  const doc: CodeReviewLog = {
    id: CODE_REVIEW_LOG_ID,
    samples,
    workingWindow: { start: "09:00", end: "17:00" },
  };
  if (path === "handler") useWorkspaceStore.setState({ codeReviewLogs: [doc] });
  else rows.set(`${CODE_REVIEW_LOG_KIND}/${CODE_REVIEW_LOG_ID}`, doc);
};
const stored = (path: Path) =>
  (path === "handler"
    ? (useWorkspaceStore.getState().codeReviewLogs ?? [])[0]
    : (rows.get(`${CODE_REVIEW_LOG_KIND}/${CODE_REVIEW_LOG_ID}`) as CodeReviewLog)
  ).samples;

const NOW = new Date(2026, 11, 23, 14, 0);
/** What each path stamps at NOW: this browser's time, or the earliest anywhere (UTC − 12 hours). */
const stampAt = (path: Path) => {
  if (path === "handler") return "2026-12-23T14:00";
  return new Date(NOW.getTime() - 12 * 3_600_000).toISOString().slice(0, 16);
};

const OPEN = {
  author: "Ana",
  openedAt: "2026-12-15T09:00",
  reviewerCount: 1,
  commentCount: 0,
  linesChanged: 40,
};
const pr = (id: string, over: Partial<PrSample> = {}): PrSample => ({ id, ...OPEN, ...over });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  rows.clear();
  useWorkspaceStore.setState({ codeReviewLogs: [], ceremonyCadences: [] });
});
afterEach(() => vi.useRealTimers());

describe.each(PATHS)("an open pull request's stamp (%s)", (path) => {
  it("is set when it is added, and never before it was opened", async () => {
    await run(path, "add_sample", OPEN);
    await run(path, "add_sample", { ...OPEN, openedAt: "2026-12-23T13:00" });
    await run(path, "add_sample", { ...OPEN, mergedAt: "2026-12-16T09:00" });
    const [first, second, third] = stored(path);
    expect(first.openAsOf).toBe(stampAt(path));
    expect(second.openAsOf).toBe(path === "handler" ? "2026-12-23T14:00" : "2026-12-23T13:00");
    expect(third).not.toHaveProperty("openAsOf");
  });

  it("moves with an empty patch, and goes once the PR merges", async () => {
    seed(path, [pr("a", { openAsOf: "2026-12-16T09:00" })]);
    expect(await run(path, "update_sample", { sampleId: "a", patch: {} })).toEqual({
      updated: true,
      id: "a",
      fields: ["openAsOf"],
    });
    expect(stored(path)[0].openAsOf).toBe(stampAt(path));
    await run(path, "update_sample", { sampleId: "a", patch: { mergedAt: "2026-12-17T09:00" } });
    expect(stored(path)[0]).not.toHaveProperty("openAsOf");
    expect(stored(path)[0].mergedAt).toBe("2026-12-17T09:00");
  });
});

describe.each(PATHS)("list_state with pull requests waiting (%s)", (path) => {
  it("says how many got a review and how long the others waited, with no median", async () => {
    seed(path, [
      ...Array.from({ length: 6 }, (_, i) =>
        pr(`r${i}`, {
          openedAt: "2026-12-14T09:00",
          firstReviewAt: "2026-12-14T11:00",
          mergedAt: "2026-12-14T15:48",
        })
      ),
      ...Array.from({ length: 8 }, (_, i) => pr(`w${i}`, { openAsOf: "2026-12-23T09:00" })),
    ]);
    expect(await run(path, "list_state")).toMatchObject({
      total: 14,
      openCount: 8,
      awaitingReviewCount: 8,
      medianFirstReviewWorkingHours: null,
      medianCycleWorkingHours: null,
      p85CycleWorkingHours: null,
      firstReview: {
        reached: 6,
        waiting: 8,
        untimed: 0,
        fewerThanHalf: true,
        longestReachedWorkingHours: 2,
        longestWaitingWorkingHours: 48,
      },
      merge: { reached: 6, waiting: 8, fewerThanHalf: true, longestReachedWorkingHours: 6.8 },
      mergedWithoutReviewCount: 0,
      openAsOf: "2026-12-23T09:00",
      verdict:
        "6 of 14 pull requests have had a first review, all within 2 working hours; the other 8 had waited up to 48 when last saved.",
    });
  });
});

describe.each(PATHS)("list_state with no first review recorded (%s)", (path) => {
  it("doesn't call the open ones unreviewed", async () => {
    const merged = { openedAt: "2026-12-14T09:00", mergedAt: "2026-12-14T17:00" };
    const open = Array.from({ length: 3 }, (_, i) => pr(`w${i}`, { openAsOf: "2026-12-23T09:00" }));
    seed(path, [...Array.from({ length: 10 }, (_, i) => pr(`m${i}`, merged)), ...open]);
    expect(await run(path, "list_state")).toMatchObject({
      openCount: 3,
      awaitingReviewCount: null,
      mergedWithoutReviewCount: 10,
      firstReview: { reached: 0, waiting: 0, untimed: 0, fewerThanHalf: false },
      medianCycleWorkingHours: 8,
      verdict: expect.stringMatching(
        /^Half of pull requests merge within 8 working hours\. No first review is recorded, so waiting times can't be told:/
      ),
    });
    // With none merged they are waiting.
    seed(path, open);
    expect(await run(path, "list_state")).toMatchObject({
      awaitingReviewCount: 3,
      verdict:
        "None of 3 pull requests has had a first review; the longest had waited 48 working hours when last saved.",
    });
  });
});

describe.each(PATHS)("a PR number with a # (%s)", (path) => {
  it("is the one without it: add_sample and update_sample refuse a second", async () => {
    seed(path, [pr("a", { prNumber: "#30" }), pr("b", { prNumber: "31" })]);
    expect(await run(path, "add_sample", { ...OPEN, prNumber: "30" })).toEqual({
      added: false,
      reason: "duplicate",
      id: "a",
    });
    expect(await run(path, "add_sample", { ...OPEN, prNumber: "# 31" })).toMatchObject({
      added: false,
      id: "b",
    });
    expect(await run(path, "update_sample", { sampleId: "a", patch: { prNumber: "#31" } })).toEqual(
      { updated: false, reason: "duplicate", id: "b" }
    );
    // Its own number may lose the "#", and another number is free.
    expect(
      await run(path, "update_sample", { sampleId: "a", patch: { prNumber: "30" } })
    ).toMatchObject({ updated: true });
    expect(stored(path)[0].prNumber).toBe("30");
    expect(await run(path, "add_sample", { ...OPEN, prNumber: "#300" })).toMatchObject({
      added: true,
    });
    expect(stored(path)[2].prNumber).toBe("#300");
  });

  it("can stand twice in an old log, and each can still be brought up to date", async () => {
    seed(path, [pr("a", { prNumber: "#30" }), pr("b", { prNumber: "30" })]);
    expect(
      await run(path, "update_sample", {
        sampleId: "a",
        patch: { mergedAt: "2026-12-17T09:00" },
      })
    ).toMatchObject({ updated: true, fields: ["mergedAt"] });
  });
});

describe("the generated workspace.code_review_log actions", () => {
  it("keep the stamp, and refuse one that isn't a time", () => {
    const schema = registry.get("workspace.code_review_log.create")!.paramsSchema;
    const log = (openAsOf: string) => ({ entity: { samples: [pr("a", { openAsOf })] } });
    const parsed = schema.parse(log("2026-12-23T09:00")) as { entity: { samples: PrSample[] } };
    expect(parsed.entity.samples[0].openAsOf).toBe("2026-12-23T09:00");
    expect(schema.safeParse(log("today")).success).toBe(false);
  });
});
