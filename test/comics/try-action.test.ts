// @vitest-environment node
/**
 * A weekly story's "Try this week" line: its limit, the same on the story's own
 * routes as in the database (migration-0043.test.ts pins the SQL), and how a
 * stored one reads.
 */

import { describe, expect, it } from "vitest";
import { STORY_LIMITS } from "@/lib/comics/story-input";
import { TRY_ACTION_MAX, readTryAction } from "@/lib/comics/try-action";

describe("the Try this week line", () => {
  it("holds the line to the same limit here as on the story's own routes", () => {
    expect(TRY_ACTION_MAX).toBe(400);
    expect(STORY_LIMITS.tryAction).toBe(TRY_ACTION_MAX);
    expect(readTryAction("x".repeat(TRY_ACTION_MAX))).toHaveLength(TRY_ACTION_MAX);
    expect(readTryAction("x".repeat(TRY_ACTION_MAX + 1))).toBeNull();
  });

  it("reads a stored line trimmed and without control characters", () => {
    expect(readTryAction("  Ask one person first.\n")).toBe("Ask one person first.");
    expect(readTryAction("Ask\u0000 one\u0007 person\u001f first.\u007f")).toBe(
      "Ask one person first."
    );
    // Counted once the control characters are gone.
    expect(readTryAction(`${"x".repeat(TRY_ACTION_MAX)}\u0000`)).toHaveLength(TRY_ACTION_MAX);
  });

  it("reads an empty, blank or missing line as no line", () => {
    expect(readTryAction("")).toBeNull();
    expect(readTryAction(" \t\n ")).toBeNull();
    expect(readTryAction("\u0000\u0007")).toBeNull();
    expect(readTryAction(null)).toBeNull();
    expect(readTryAction(undefined)).toBeNull();
    expect(readTryAction(42)).toBeNull();
  });
});
