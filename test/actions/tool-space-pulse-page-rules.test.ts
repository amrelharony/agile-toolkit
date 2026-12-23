/**
 * tool.space_pulse.add_score files a score the way the page's Add pulse does
 * (lib/space-pulse/score), on both transports: only a YYYY-Q1..Q4 quarter,
 * trimmed and upper-cased, and one pulse per quarter (a second one replaces
 * the first). The agent used to store "2026-q1" as typed next to "2026-Q1",
 * so one quarter had two pulses (audit: agent and MCP actions skip the UI's
 * rules), and kept "2026-Q5" with a warning, which then sorted as the latest
 * pulse (audit E10/T054), as a well-formed "9999-Q4" still did until the
 * year was held to 1900-2200, the quarters lib/roadmap/quarters reads. Docs
 * that old add_score wrote still hold such pulses: a new score for the
 * quarter replaces all of them, once.
 *
 * tool.space_pulse.list_state reads `latest` as the page's cards and radar
 * do (pulseTimeline): the newest quarter placed in time. It used to take the
 * last pulse stored, so a flagged "2026-Q5", or a 2025-Q2 backfilled after
 * 2026-Q4, was the agent's latest while the page showed another (final
 * review note on E10/T054).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SpacePulse } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  QUARTER_FORMAT_MESSAGE,
  QUARTER_YEAR_MESSAGE,
  quarterError,
} from "@/lib/space-pulse/score";

import "@/lib/actions/tools/space-pulse";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

// As the MCP and agent runtimes do: the params go through the schema first.
const add = (params: Record<string, unknown>, path: Path) => {
  const action = registry.get("tool.space_pulse.add_score")!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<{
    added: boolean;
    id: string;
    quarter: string;
    replaced: string[];
  }>;
};

const KEY = "workspace:spacePulse/spacePulse:current";
const scores = (path: Path) =>
  path === "handler"
    ? ((useWorkspaceStore.getState().spacePulses ?? [])[0]?.scores ?? [])
    : ((rows.get(KEY) as SpacePulse | undefined)?.scores ?? []);

const seed = (doc: SpacePulse) => {
  useWorkspaceStore.setState({ spacePulses: [doc] });
  rows.set(KEY, doc);
};

const ones = { satisfaction: 1, performance: 1, activity: 1, communication: 1, efficiency: 1 };
const fives = { satisfaction: 5, performance: 5, activity: 5, communication: 5, efficiency: 5 };

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ spacePulses: [] });
});

describe.each<Path>(["handler", "mcpHandler"])("tool.space_pulse.add_score (%s)", (path) => {
  it("stores the quarter trimmed and upper-cased, with no warning for YYYY-Qn", async () => {
    const r = await add({ quarter: " 2026-q1 ", ...ones, description: "  calm  " }, path);
    expect(r).toEqual({ added: true, id: r.id, quarter: "2026-Q1", replaced: [] });
    expect(scores(path)).toEqual([{ id: r.id, quarter: "2026-Q1", ...ones, description: "calm" }]);
  });

  it("replaces the pulse already filed under the same quarter, in any case", async () => {
    const first = await add({ quarter: "2026-Q1", ...ones }, path);
    const second = await add({ quarter: "2026-q1", ...fives }, path);
    expect(second.replaced).toEqual([first.id]);
    expect(scores(path)).toEqual([{ id: second.id, quarter: "2026-Q1", ...fives }]);

    const other = await add({ quarter: "2026-Q2", ...ones }, path);
    expect(other.replaced).toEqual([]);
    expect(scores(path).map((s) => s.quarter)).toEqual(["2026-Q1", "2026-Q2"]);
  });

  // What the old add_score left behind: it appended as typed, so a quarter
  // could hold two pulses ("a" and "b") or one stored in lower case.
  it("folds a quarter's legacy twins and a lower-case quarter into one pulse, in place", async () => {
    seed({
      id: "spacePulse:current",
      scores: [
        { id: "a", quarter: "2026-Q1", ...ones },
        { id: "q2", quarter: "2026-Q2", ...ones },
        { id: "b", quarter: "2026-Q1", ...ones },
        { id: "c", quarter: "2026-q1", ...ones },
        { id: "low", quarter: "2026-q3", ...ones },
      ],
    });

    const q1 = await add({ quarter: "2026-Q1", ...fives }, path);
    expect(q1.replaced).toEqual(["a", "b", "c"]);
    expect(scores(path).map((s) => [s.id, s.quarter])).toEqual([
      [q1.id, "2026-Q1"],
      ["q2", "2026-Q2"],
      ["low", "2026-q3"],
    ]);

    const q3 = await add({ quarter: "2026-Q3", ...fives }, path);
    expect(q3.replaced).toEqual(["low"]);
    expect(scores(path).map((s) => [s.id, s.quarter])).toEqual([
      [q1.id, "2026-Q1"],
      ["q2", "2026-Q2"],
      [q3.id, "2026-Q3"],
    ]);
  });

  it("refuses a quarter outside YYYY-Q1..Q4 and saves nothing", async () => {
    await add({ quarter: "2026-Q1", ...ones }, path);
    for (const quarter of ["2026-q5", "2026-Q0", "Q1 2026", "2026 Q1", "2026-Q1x", "26-Q1"]) {
      expect(() => add({ quarter, ...fives }, path), quarter).toThrow(QUARTER_FORMAT_MESSAGE);
    }
    expect(scores(path)).toEqual([expect.objectContaining({ quarter: "2026-Q1", ...ones })]);
  });

  it("refuses a blank quarter", () => {
    expect(() => add({ quarter: "   ", ...ones }, path)).toThrow();
  });

  // "9999-Q4" sorted after every real quarter and, as the latest pulse,
  // drove the cards and the radar for good: E10's symptom, well formed.
  it("refuses a YYYY-Qn quarter outside 1900 to 2200 and saves nothing", async () => {
    await add({ quarter: "2026-Q1", ...ones }, path);
    for (const quarter of ["9999-Q4", "0000-Q1", "1899-Q4", "2201-q1"]) {
      expect(() => add({ quarter, ...fives }, path), quarter).toThrow(QUARTER_YEAR_MESSAGE);
    }
    expect(scores(path)).toEqual([expect.objectContaining({ quarter: "2026-Q1", ...ones })]);

    // A malformed quarter gets the format message only.
    let refused = "";
    try {
      void add({ quarter: "2026-Q5", ...fives }, path);
    } catch (e) {
      refused = (e as Error).message;
    }
    expect(refused).toContain(QUARTER_FORMAT_MESSAGE);
    expect(refused).not.toContain(QUARTER_YEAR_MESSAGE);

    // The ends of the range save.
    const first = await add({ quarter: "1900-q1", ...ones }, path);
    const last = await add({ quarter: "2200-Q4", ...ones }, path);
    expect([first.quarter, last.quarter]).toEqual(["1900-Q1", "2200-Q4"]);
  });
});

type State = {
  exists: boolean;
  total: number;
  undated: number;
  latest: { id: string; quarter: string } | null;
  averages: { satisfaction: number; overall: number };
};
const listState = (path: Path) =>
  registry.get("tool.space_pulse.list_state")![path]!({}, ctx) as Promise<State>;

describe.each<Path>(["handler", "mcpHandler"])("tool.space_pulse.list_state (%s)", (path) => {
  // For this doc the page reads "Radar — 2026-Q3" and flags the other two.
  it("never answers a flagged quarter as latest, and counts the flagged pulses", async () => {
    seed({
      id: "spacePulse:current",
      scores: [
        { id: "q3", quarter: "2026-Q3", ...ones },
        { id: "q5", quarter: "2026-Q5", ...fives },
        { id: "far", quarter: "9999-Q4", ...fives },
      ],
    });
    const r = await listState(path);
    expect(r.latest).toEqual(expect.objectContaining({ id: "q3", quarter: "2026-Q3" }));
    expect(r.undated).toBe(2);
    // total and the averages still cover every stored pulse.
    expect(r.total).toBe(3);
    expect(r.averages.satisfaction).toBe(3.67); // (1+5+5)/3
  });

  it("answers the newest quarter as latest, not the pulse logged last", async () => {
    seed({
      id: "spacePulse:current",
      scores: [
        { id: "new", quarter: "2026-Q4", ...ones },
        { id: "backfill", quarter: "2025-Q2", ...fives },
        // Stored before quarters were canonicalised: still 2026-Q1.
        { id: "low", quarter: "2026-q1", ...fives },
      ],
    });
    const r = await listState(path);
    expect(r.latest).toEqual(expect.objectContaining({ id: "new", quarter: "2026-Q4" }));
    expect(r.undated).toBe(0);
  });

  it("answers latest null when no pulse has a quarter placed in time", async () => {
    expect(await listState(path)).toEqual(
      expect.objectContaining({ exists: false, total: 0, undated: 0, latest: null })
    );
    seed({ id: "spacePulse:current", scores: [{ id: "q5", quarter: "2026-Q5", ...fives }] });
    expect(await listState(path)).toEqual(
      expect.objectContaining({ exists: true, total: 1, undated: 1, latest: null })
    );
  });
});

describe("the page's quarter backstop (quarterError)", () => {
  it("refuses what add_score refuses, with the same messages", () => {
    expect(quarterError("")).toBe("Pick a quarter.");
    expect(quarterError("2026-Q5")).toBe(QUARTER_FORMAT_MESSAGE);
    expect(quarterError("9999-Q4")).toBe(QUARTER_YEAR_MESSAGE);
    expect(quarterError("1899-q4")).toBe(QUARTER_YEAR_MESSAGE);
    expect(quarterError(" 2026-q3 ")).toBeNull();
    expect(quarterError("2200-Q4")).toBeNull();
  });
});
