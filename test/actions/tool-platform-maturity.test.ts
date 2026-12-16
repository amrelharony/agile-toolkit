/**
 * tool.platform_maturity.* coverage (singleton doc, S7).
 *
 *   1. registration — list_state read; set_dimension write + mcpHandler.
 *   2. list_state — a dimension not set reads null (not assessed), never
 *      level 1; averageScore covers assessed dimensions only (audit T057).
 *   3. set_dimension — sets level + note; null clears a level; unknown
 *      dimensionId → {updated:false}.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/platform-maturity";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

type State = {
  exists: boolean;
  assessedCount: number;
  averageScore: number | null;
  byDimension: { id: string; score: number | null; note: string }[];
};
const listState = async () =>
  (await registry.get("tool.platform_maturity.list_state")!.handler({}, ctx())) as State;

describe("tool.platform_maturity — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.platform_maturity.list_state")?.category).toBe("read");
    expect(registry.get("tool.platform_maturity.set_dimension")?.category).toBe("write");
    expect(registry.get("tool.platform_maturity.set_dimension")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.platform_maturity.set_dimension")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.platform_maturity.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ platformMaturities: [] }));

  it("reports all 8 dimensions as not assessed, with no average", async () => {
    const r = await listState();
    expect(r.exists).toBe(false);
    expect(r.byDimension).toHaveLength(8);
    expect(r.byDimension.every((d) => d.score === null)).toBe(true);
    expect(r.assessedCount).toBe(0);
    expect(r.averageScore).toBeNull();
  });

  it("reads a stored full assessment as it was saved", async () => {
    useWorkspaceStore.setState({
      platformMaturities: [
        {
          id: "platformMaturity:current",
          dimensions: {
            goldenPaths: 1,
            internalDevPlatform: 1,
            runbookHygiene: 1,
            onCallMaturity: 1,
            selfServiceProvisioning: 1,
            observabilityDefaults: 1,
            deploymentAutomation: 1,
            cognitiveLoadReduction: 5,
          },
          notes: {},
        },
      ],
    });
    const r = await listState();
    expect(r.assessedCount).toBe(8);
    expect(r.averageScore).toBe(1.5);
  });
});

describe("tool.platform_maturity.set_dimension", () => {
  beforeEach(() => useWorkspaceStore.setState({ platformMaturities: [] }));

  it("sets a dimension level + note; the average counts assessed dimensions only", async () => {
    const r = (await registry
      .get("tool.platform_maturity.set_dimension")!
      .handler({ dimensionId: "goldenPaths", score: 5, note: "mature" }, ctx())) as {
      updated: boolean;
    };
    expect(r.updated).toBe(true);

    const state = await listState();
    const gp = state.byDimension.find((d) => d.id === "goldenPaths")!;
    expect(gp.score).toBe(5);
    expect(gp.note).toBe("mature");
    // The seven unrated dimensions are not level 1s: (5) / 1, not (5 + 7*1) / 8.
    expect(state.assessedCount).toBe(1);
    expect(state.averageScore).toBe(5);
    expect(state.byDimension.find((d) => d.id === "onCallMaturity")?.score).toBeNull();
    expect(useWorkspaceStore.getState().platformMaturities?.[0].dimensions).toEqual({
      goldenPaths: 5,
    });
  });

  it("null clears a level back to not assessed", async () => {
    const set = registry.get("tool.platform_maturity.set_dimension")!;
    await set.handler({ dimensionId: "goldenPaths", score: 4 }, ctx());
    await set.handler({ dimensionId: "onCallMaturity", score: 2 }, ctx());
    await set.handler({ dimensionId: "goldenPaths", score: null }, ctx());
    const state = await listState();
    expect(state.byDimension.find((d) => d.id === "goldenPaths")?.score).toBeNull();
    expect(state.assessedCount).toBe(1);
    expect(state.averageScore).toBe(2);
  });

  it("returns updated:false for an unknown dimensionId", async () => {
    const r = (await registry
      .get("tool.platform_maturity.set_dimension")!
      .handler({ dimensionId: "not-a-dimension", score: 3 }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(false);
  });
});
