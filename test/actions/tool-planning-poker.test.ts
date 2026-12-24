/**
 * tool.planning_poker.* coverage.
 *
 * The live session is realtime-only (no server state), so the agent surface is:
 *   - a persisted estimation LOG (record/list/remove) it can read + append, and
 *   - stateless compute helpers (consensus math + scale reference).
 *
 *   1. registration — list_state/compute_consensus/list_scales read;
 *      record_estimate/remove_estimate write.
 *   2. record_estimate + list_state — append + per-scale tally; list_state
 *      also reports the queue (stories sent from other tools).
 *   3. remove_estimate refuses an unknown id.
 *   4. compute_consensus — average/median/mode/spread + consensus band.
 *   5. list_scales — fibonacci/t-shirt reference.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/planning-poker";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.planning_poker — registration", () => {
  it("read/compute vs write categories + write hardening", () => {
    for (const verb of ["list_state", "compute_consensus", "list_scales"]) {
      expect(registry.get(`tool.planning_poker.${verb}`)?.category).toBe("read");
    }
    for (const verb of ["record_estimate", "remove_estimate"]) {
      expect(registry.get(`tool.planning_poker.${verb}`)?.category).toBe("write");
      expect(registry.get(`tool.planning_poker.${verb}`)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(`tool.planning_poker.${verb}`)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.planning_poker estimation log", () => {
  beforeEach(() => useWorkspaceStore.setState({ pokerEstimationLogs: [] }));

  it("records an estimate and tallies by scale", async () => {
    const a = (await registry.get("tool.planning_poker.record_estimate")!.handler(
      {
        storyTitle: "Login flow",
        finalEstimate: "5",
        scaleType: "fibonacci",
        votes: ["3", "5", "5"],
      },
      ctx()
    )) as { added: boolean; id: string };
    expect(a.added).toBe(true);

    const r = (await registry.get("tool.planning_poker.list_state")!.handler({}, ctx())) as {
      exists: boolean;
      totalEstimates: number;
      byScale: Record<string, number>;
      estimates: { storyTitle: string; finalEstimate: string }[];
    };
    expect(r.exists).toBe(true);
    expect(r.totalEstimates).toBe(1);
    expect(r.byScale["fibonacci"]).toBe(1);
    expect(r.estimates[0]).toMatchObject({ storyTitle: "Login flow", finalEstimate: "5" });
  });

  it("list_state reports the queue of stories waiting for estimation", async () => {
    const empty = (await registry.get("tool.planning_poker.list_state")!.handler({}, ctx())) as {
      queue: unknown[];
    };
    expect(empty.queue).toEqual([]);

    const item = {
      id: "q1",
      title: "Search products",
      sourceRef: { tool: "story-mapper", id: "c1", doc: "story-mapper:current" },
      queuedAt: "2026-10-19T09:00:00.000Z",
    };
    useWorkspaceStore.setState({
      pokerEstimationLogs: [{ id: "pokerEstimationLog:current", estimates: [], queue: [item] }],
    });
    const r = (await registry.get("tool.planning_poker.list_state")!.handler({}, ctx())) as {
      totalEstimates: number;
      queue: unknown[];
    };
    expect(r.totalEstimates).toBe(0);
    expect(r.queue).toEqual([item]);

    // Recording an estimate keeps the queue.
    await registry
      .get("tool.planning_poker.record_estimate")!
      .handler({ storyTitle: "Other", finalEstimate: "3" }, ctx());
    const after = (await registry.get("tool.planning_poker.list_state")!.handler({}, ctx())) as {
      queue: unknown[];
    };
    expect(after.queue).toEqual([item]);
  });

  it("remove_estimate refuses an unknown id", async () => {
    const r = (await registry
      .get("tool.planning_poker.remove_estimate")!
      .handler({ id: "ghost" }, ctx())) as { removed: boolean };
    expect(r.removed).toBe(false);
  });
});

describe("tool.planning_poker compute helpers", () => {
  it("gives a decimal deck's numbers without the float's noise", async () => {
    const stats = async (votes: string[]) =>
      registry
        .get("tool.planning_poker.compute_consensus")!
        .handler({ votes, deck: ["0.1", "0.2", "0.7", "1.4", "2.1"] }, ctx());
    expect(await stats(["0.1", "0.2"])).toMatchObject({ average: 0.15, median: 0.15, spread: 0.1 });
    expect(await stats(["0.7", "1.4"])).toMatchObject({ average: 1.05, median: 1.05 });
    expect(await stats(["0.7", "2.1"])).toMatchObject({ spread: 1.4 });
  });

  it("compute_consensus returns stats + a consensus band", async () => {
    const r = (await registry
      .get("tool.planning_poker.compute_consensus")!
      .handler({ votes: ["3", "3", "5"] }, ctx())) as {
      average: number;
      median: number;
      mode: string;
      spread: number;
      consensus: string;
      suggestion: string;
    };
    expect(r.average).toBeCloseTo(11 / 3, 5);
    expect(r.median).toBe(3);
    expect(r.mode).toBe("3");
    expect(r.spread).toBe(2);
    expect(r.consensus).toBe("close"); // spread <= 2
    expect(r.suggestion).toBe("3");

    const agree = (await registry
      .get("tool.planning_poker.compute_consensus")!
      .handler({ votes: ["5", "5", "5"] }, ctx())) as { consensus: string; spread: number };
    expect(agree.consensus).toBe("agree");
    expect(agree.spread).toBe(0);

    const wide = (await registry
      .get("tool.planning_poker.compute_consensus")!
      .handler({ votes: ["1", "13"] }, ctx())) as { consensus: string };
    expect(wide.consensus).toBe("spread"); // spread > 2
  });

  it("list_scales returns the fibonacci + t-shirt reference", async () => {
    const r = (await registry.get("tool.planning_poker.list_scales")!.handler({}, ctx())) as {
      scales: Record<string, string[]>;
    };
    expect(r.scales.fibonacci).toContain("8");
    expect(r.scales.tshirt).toContain("XL");
  });
});

describe("tool.planning_poker.compute_consensus counts card positions", () => {
  type R = {
    consensus: string;
    level: string | null;
    cardsApart: number | null;
    abstained: number;
    suggestion: string | null;
    verdict: string;
  };
  const run = async (params: Record<string, unknown>) =>
    (await registry.get("tool.planning_poker.compute_consensus")!.handler(params, ctx())) as R;

  it("reads neighbouring big cards as close and two cards apart as spread", async () => {
    expect((await run({ votes: ["13", "21"] })).consensus).toBe("close");
    expect((await run({ votes: ["1", "3"] })).consensus).toBe("spread");
  });

  it("gives T-shirt decks a verdict and a suggestion", async () => {
    const r = await run({ votes: ["M", "L", "M"] });
    expect(r).toMatchObject({ consensus: "close", cardsApart: 1, suggestion: "M" });
    expect(r.verdict).toMatch(/^Neighbouring cards, M and L/);
  });

  it("counts '?' and ∞ as abstained, and has no level when nobody estimated", async () => {
    expect(await run({ votes: ["5", "?", "∞"] })).toMatchObject({ abstained: 2, level: "agree" });
    expect(await run({ votes: ["?", "?"] })).toMatchObject({ level: null, abstained: 2 });
  });

  it("uses an explicit deck when given", async () => {
    // On a Powers-of-2 deck 4 and 8 are neighbours.
    expect(
      (await run({ votes: ["4", "8"], deck: ["1", "2", "4", "8", "16", "32"] })).consensus
    ).toBe("close");
  });
});

describe("tool.planning_poker.three_point", () => {
  type R = {
    computed: boolean;
    expected?: number;
    sd?: number;
    low?: number;
    high?: number;
    card?: string | null;
    aboveDeck?: boolean;
    note?: string;
    problem?: string;
  };
  const action = () => registry.get("tool.planning_poker.three_point")!;
  const run = async (params: Record<string, unknown>) =>
    (await action().handler(params, ctx())) as R;

  it("is a pure read a visitor's chat may use", () => {
    expect(action().category).toBe("read");
    expect(action().visitor).not.toBe(false);
    expect(action().mcpHandler).toBeUndefined();
  });

  it("weighs the cases and rounds up to a Fibonacci card by default", async () => {
    expect(await run({ optimistic: 2, likely: 5, pessimistic: 13 })).toEqual({
      computed: true,
      expected: 5.83,
      sd: 1.83,
      low: 4,
      high: 7.67,
      card: "8",
      aboveDeck: false,
      note: "Wide: talk about the risks before you accept, or split the story.",
    });
  });

  it("reads the card on the deck it's given, and none on a T-shirt deck", async () => {
    const pow2 = { optimistic: 3, likely: 5, pessimistic: 8, deck: ["1", "2", "4", "8", "16"] };
    expect((await run(pow2)).card).toBe("8");
    expect((await run({ optimistic: 1, likely: 2, pessimistic: 3, scale: "tshirt" })).card).toBe(
      null
    );
    expect((await run({ optimistic: 30, likely: 40, pessimistic: 50 })).card).toBe("21");
  });

  it("flags a size past the deck's largest card, where the top card understates it", async () => {
    const past = await run({ optimistic: 30, likely: 40, pessimistic: 50 });
    expect(past).toMatchObject({ computed: true, expected: 40, card: "21", aboveDeck: true });
    const pow2 = { optimistic: 16, likely: 20, pessimistic: 30, deck: ["1", "2", "4", "8", "16"] };
    expect(await run(pow2)).toMatchObject({ card: "16", aboveDeck: true });
    // At the top card itself, it's that card.
    expect(await run({ optimistic: 21, likely: 21, pessimistic: 21 })).toMatchObject({
      card: "21",
      aboveDeck: false,
    });
    // A T-shirt deck has no card, and nothing to be past.
    expect(
      await run({ optimistic: 30, likely: 40, pessimistic: 50, scale: "tshirt" })
    ).toMatchObject({ card: null, aboveDeck: false });
  });

  it("says what's wrong with cases out of order", async () => {
    expect(await run({ optimistic: 5, likely: 3, pessimistic: 8 })).toEqual({
      computed: false,
      problem: "The likely case can't be smaller than the best case.",
    });
  });

  it("refuses cases out of range at the schema", () => {
    const schema = action().paramsSchema;
    expect(schema.safeParse({ optimistic: -1, likely: 2, pessimistic: 3 }).success).toBe(false);
    expect(schema.safeParse({ optimistic: 1, likely: 2, pessimistic: 1001 }).success).toBe(false);
  });
});
