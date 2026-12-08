/**
 * tool.liberating_structures.find with the From filter (family) and the run
 * aids it now returns, and get_run_aids (P3.8 a1): both read the shared
 * catalog, so Amr's answers match what an open card shows, in the browser
 * and over MCP alike.
 */

import { describe, it, expect } from "vitest";
import { registry } from "@/lib/actions/registry";
import { readsOnly, toolLabel } from "@/lib/agent/tool-label";
import { LS_CATALOG, LS_CREDIT, lsStructure } from "@/lib/liberating-structures/catalog";

import "@/lib/actions/tools/liberating-structures";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

interface Found {
  id: string;
  name: string;
  family: string;
  source: string;
  credit: string;
  invite: string;
}

describe("tool.liberating_structures.find", () => {
  const find = registry.get("tool.liberating_structures.find")!;

  it("filters by family and returns each format's family, source, credit and question", async () => {
    const all = (await find.handler({}, ctx())) as { structures: Found[] };
    expect(all.structures).toHaveLength(26);
    const other = (await find.handler({ family: "other" }, ctx())) as { structures: Found[] };
    expect(other.structures.map((s) => s.id)).toEqual([
      "ws-lightning-decision-jam",
      "ws-how-now-wow",
      "ws-sparring",
      "ws-force-field",
    ]);
    expect(other.structures[0]).toMatchObject({
      family: "other",
      source: "AJ&Smart",
      credit: "After AJ&Smart's Lightning Decision Jam",
      invite: "What's getting in the way of [the goal] right now?",
    });
    const ls = (await find.handler({ family: "ls", purpose: "prioritize" }, ctx())) as {
      structures: Found[];
    };
    expect(ls.structures.map((s) => s.id)).toEqual(["ls-25-10"]);
    expect(ls.structures[0].credit).toBe(LS_CREDIT.text);
  });

  it("refuses a family it doesn't know, and stays a read", () => {
    expect(find.paramsSchema.safeParse({ family: "agile" }).success).toBe(false);
    expect(find.paramsSchema.safeParse({ family: "ls" }).success).toBe(true);
    expect(find.category).toBe("read");
  });
});

describe("tool.liberating_structures.get_run_aids", () => {
  const aids = registry.get("tool.liberating_structures.get_run_aids")!;

  it("is a read the chat reads as one, with no MCP-only path", () => {
    expect(aids.category).toBe("read");
    expect(readsOnly(toolLabel(aids.id))).toBe(true);
    expect(aids.mcpHandler).toBeUndefined();
  });

  it("returns an open card's aids: question, materials, room, steps, links, credit", async () => {
    const out = await aids.handler({ structureId: "ws-force-field" }, ctx());
    const s = lsStructure("ws-force-field")!;
    expect(out).toEqual({
      invite: s.invite,
      materials: [...s.materials!],
      setup: null,
      steps: s.steps!.map((st) => ({
        id: st.id,
        label: st.label,
        minutes: st.minutes,
        hint: st.hint,
      })),
      links: [{ toolId: "adkar", leadIn: "Plan the change in", href: "/adkar" }],
      credit: "After Kurt Lewin's force field analysis",
      creditUrl: "https://en.wikipedia.org/wiki/Force-field_analysis",
      captures: true,
      // What a workshop run of it holds (P3.8 a2).
      sections: [
        expect.objectContaining({ id: "change", kind: "single", max: 1, routes: [] }),
        expect.objectContaining({ id: "push", marks: ["strength"], rooms: ["strength"] }),
        expect.objectContaining({ id: "hold", marks: ["strength"], rooms: ["strength"] }),
        expect.objectContaining({ id: "do", owner: true, routes: ["retro-action"] }),
      ],
    });
  });

  it("says when a format runs as one open session and keeps nothing", async () => {
    const out = (await aids.handler({ structureId: "ls-open-space" }, ctx())) as {
      steps: unknown;
      captures: boolean;
      setup: string | null;
      links: { toolId: string }[];
    };
    expect(out.steps).toBeNull();
    expect(out.captures).toBe(false);
    expect(out.setup).toBeTruthy();
    expect(out.links.map((l) => l.toolId)).toEqual(["open-space"]);
  });

  it("answers every catalog id, and refuses one it doesn't have", async () => {
    for (const s of LS_CATALOG) {
      const out = (await aids.handler({ structureId: s.id }, ctx())) as { invite: string };
      expect(out.invite, s.id).toBe(s.invite);
    }
    expect(aids.paramsSchema.safeParse({ structureId: "ls-nope" }).success).toBe(false);
    expect(await aids.handler({ structureId: "ls-nope" }, ctx())).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});
