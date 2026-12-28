import { describe, expect, it } from "vitest";
import { causeCounts, causesText } from "@/lib/hallucinations/causes";
import type { Hallucination } from "@/lib/stores/workspace-types";

type Row = Pick<Hallucination, "rootCause" | "resolvedAt">;
const rows = (rootCause: Hallucination["rootCause"], n: number, closed = false): Row[] =>
  Array.from({ length: n }, () => ({
    rootCause,
    ...(closed ? { resolvedAt: "2026-12-01T10:00:00.000Z" } : {}),
  }));

describe("causeCounts: open incidents first, closed ones apart", () => {
  it("leads with today's cause, not with the one the team has fixed", () => {
    const counts = causeCounts([
      ...rows("rag-miss", 8, true),
      ...rows("prompt", 3),
      ...rows("model", 1),
    ]);
    expect(counts).toEqual([
      { cause: "prompt", open: 3, closed: 0 },
      { cause: "model", open: 1, closed: 0 },
      { cause: "rag-miss", open: 0, closed: 8 },
    ]);
    expect(causesText(counts)).toEqual({
      summary: "Open: prompt 3, model 1. Closed: rag-miss 8.",
      table: {
        columns: ["Root cause", "Open", "Closed"],
        rows: [
          ["prompt", 3, 0],
          ["model", 1, 0],
          ["rag-miss", 0, 8],
        ],
      },
    });
  });

  it("says when nothing is open, and lists the closed ones by their own size", () => {
    const counts = causeCounts([
      ...rows("model", 1, true),
      ...rows("rag-miss", 8, true),
      ...rows("prompt", 3, true),
    ]);
    expect(causesText(counts).summary).toBe(
      "Nothing is open. Closed: rag-miss 8, prompt 3, model 1."
    );
  });

  it("orders each list by its own numbers", () => {
    const counts = causeCounts([
      ...rows("prompt", 2),
      ...rows("prompt", 1, true),
      ...rows("model", 1),
      ...rows("model", 5, true),
    ]);
    expect(causesText(counts).summary).toBe("Open: prompt 2, model 1. Closed: model 5, prompt 1.");
  });

  it("keeps incidents without a cause as unknown, and an empty log empty", () => {
    expect(causeCounts(rows(undefined, 2))).toEqual([{ cause: "unknown", open: 2, closed: 0 }]);
    expect(causesText(causeCounts(rows(undefined, 2))).summary).toBe(
      "Open: unknown 2. None closed yet."
    );
    expect(causeCounts([])).toEqual([]);
  });
});
