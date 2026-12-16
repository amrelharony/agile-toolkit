/**
 * tool.space_pulse.add_score files a score the way the page's Add pulse does
 * (lib/space-pulse/score), on both transports: the quarter trimmed and
 * upper-cased, one pulse per quarter (a second one replaces the first), and
 * a quarter outside YYYY-Q1..Q4 saved with the page's warning. The agent used
 * to store "2026-q1" as typed next to "2026-Q1", so one quarter had two
 * pulses (audit: agent and MCP actions skip the UI's rules).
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
import { QUARTER_FORMAT_WARNING } from "@/lib/space-pulse/score";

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
    replaced: string | null;
    warning?: string;
  }>;
};

const scores = (path: Path) =>
  path === "handler"
    ? ((useWorkspaceStore.getState().spacePulses ?? [])[0]?.scores ?? [])
    : ((rows.get("workspace:spacePulse/spacePulse:current") as SpacePulse | undefined)?.scores ??
      []);

const ones = { satisfaction: 1, performance: 1, activity: 1, communication: 1, efficiency: 1 };
const fives = { satisfaction: 5, performance: 5, activity: 5, communication: 5, efficiency: 5 };

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ spacePulses: [] });
});

describe.each<Path>(["handler", "mcpHandler"])("tool.space_pulse.add_score (%s)", (path) => {
  it("stores the quarter trimmed and upper-cased, with no warning for YYYY-Qn", async () => {
    const r = await add({ quarter: " 2026-q1 ", ...ones, description: "  calm  " }, path);
    expect(r).toEqual({ added: true, id: r.id, quarter: "2026-Q1", replaced: null });
    expect(scores(path)).toEqual([{ id: r.id, quarter: "2026-Q1", ...ones, description: "calm" }]);
  });

  it("replaces the pulse already filed under the same quarter, in any case", async () => {
    const first = await add({ quarter: "2026-Q1", ...ones }, path);
    const second = await add({ quarter: "2026-q1", ...fives }, path);
    expect(second.replaced).toBe(first.id);
    expect(scores(path)).toEqual([{ id: second.id, quarter: "2026-Q1", ...fives }]);

    const other = await add({ quarter: "2026-Q2", ...ones }, path);
    expect(other.replaced).toBeNull();
    expect(scores(path).map((s) => s.quarter)).toEqual(["2026-Q1", "2026-Q2"]);
  });

  it("keeps a quarter outside YYYY-Q1..Q4 with the page's warning", async () => {
    const r = await add({ quarter: "2026-q5", ...ones }, path);
    expect(r.quarter).toBe("2026-Q5");
    expect(r.warning).toBe(QUARTER_FORMAT_WARNING);
    expect(scores(path).map((s) => s.quarter)).toEqual(["2026-Q5"]);
  });

  it("refuses a blank quarter", () => {
    expect(() => add({ quarter: "   ", ...ones }, path)).toThrow();
  });
});
