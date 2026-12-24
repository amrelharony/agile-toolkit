/**
 * tool.ai_safety_checklist.* coverage (singleton doc).
 *
 *   1. registration — list_state read; set_item write + mcpHandler + no
 *      confirm.
 *   2. list_state — fixed 25-item catalog (AI-20 added five), all unchecked,
 *      completeness 0.
 *   3. set_item — valid id toggles + bumps completeness; unknown id →
 *      {updated:false} and no write.
 *   4. set_section — closes only the section that can not apply.
 *   5. The same two over MCP, and the generic create: what is closed is kept.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const server = vi.hoisted(() => ({ list: null as null | { id: string } }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverGetEntity: async () => server.list,
  serverUpsertEntity: async (_user: string, _kind: string, e: { id: string }) => {
    server.list = e;
  },
}));

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/ai-safety-checklist";
import "@/lib/actions/workspace";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.ai_safety_checklist — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.ai_safety_checklist.list_state")?.category).toBe("read");
    expect(registry.get("tool.ai_safety_checklist.set_item")?.category).toBe("write");
    expect(registry.get("tool.ai_safety_checklist.set_item")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.ai_safety_checklist.set_item")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.ai_safety_checklist.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ aiSafetyChecklists: [] }));

  it("returns the full catalog unchecked when nothing saved", async () => {
    const r = (await registry.get("tool.ai_safety_checklist.list_state")!.handler({}, ctx())) as {
      checkedCount: number;
      totalItems: number;
      completeness: number;
      sections: { title: string; items: { id: string; checked: boolean }[] }[];
    };
    expect(r.checkedCount).toBe(0);
    expect(r.totalItems).toBe(25);
    expect(r.completeness).toBe(0);
    expect(r.sections).toHaveLength(6);
    expect(r.sections.every((s) => s.items.every((i) => i.checked === false))).toBe(true);
  });
});

describe("tool.ai_safety_checklist.set_item", () => {
  beforeEach(() => useWorkspaceStore.setState({ aiSafetyChecklists: [] }));

  it("checks a valid item and bumps completeness", async () => {
    const r = (await registry
      .get("tool.ai_safety_checklist.set_item")!
      .handler({ itemId: "pii-scrub", checked: true }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(true);

    const state = (await registry
      .get("tool.ai_safety_checklist.list_state")!
      .handler({}, ctx())) as { checkedCount: number; completeness: number };
    expect(state.checkedCount).toBe(1);
    expect(state.completeness).toBe(0.04); // 1/25
  });

  it("rejects an unknown item id without writing", async () => {
    const r = (await registry
      .get("tool.ai_safety_checklist.set_item")!
      .handler({ itemId: "not-a-real-item", checked: true }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(false);
    expect(useWorkspaceStore.getState().aiSafetyChecklists ?? []).toHaveLength(0);
  });
});

describe("tool.ai_safety_checklist.set_section", () => {
  beforeEach(() => useWorkspaceStore.setState({ aiSafetyChecklists: [] }));

  const setSection = (sectionId: string, applies: boolean) =>
    registry
      .get("tool.ai_safety_checklist.set_section")!
      .handler({ sectionId, applies }, ctx()) as Promise<{ updated: boolean }>;
  const listState = () =>
    registry.get("tool.ai_safety_checklist.list_state")!.handler({}, ctx()) as Promise<{
      totalItems: number;
      sections: { id: string; applies: boolean }[];
    }>;

  it("leaves the two items out of the count, and opens them again", async () => {
    expect((await setSection("act-or-look-up", false)).updated).toBe(true);
    const closed = await listState();
    expect(closed.totalItems).toBe(23);
    expect(closed.sections.filter((s) => !s.applies).map((s) => s.id)).toEqual(["act-or-look-up"]);
    await setSection("act-or-look-up", true);
    expect((await listState()).totalItems).toBe(25);
  });

  it("refuses to close a section every feature needs", async () => {
    for (const id of ["privacy", "security", "nope"]) {
      expect((await setSection(id, false)).updated).toBe(false);
    }
    expect(useWorkspaceStore.getState().aiSafetyChecklists ?? []).toHaveLength(0);
  });
});

describe("tool.ai_safety_checklist over MCP", () => {
  const mcp = (name: string, params: object = {}) =>
    registry.get(`tool.ai_safety_checklist.${name}`)!.mcpHandler!(params as never, ctx());
  beforeEach(() => {
    server.list = null;
  });

  it("set_item and set_section each change one thing on the server", async () => {
    expect(await mcp("set_item", { itemId: "act-approval", checked: true })).toEqual({
      updated: true,
    });
    expect(await mcp("set_section", { sectionId: "act-or-look-up", applies: false })).toEqual({
      updated: true,
    });
    expect(server.list).toEqual({
      id: "aiSafetyChecklist:current",
      checks: { "act-approval": true },
      notApplicable: ["act-or-look-up"],
    });
    await mcp("set_item", { itemId: "consent", checked: true });
    expect(await mcp("list_state")).toMatchObject({ checkedCount: 1, totalItems: 23 });
    await mcp("set_section", { sectionId: "act-or-look-up", applies: true });
    expect(await mcp("list_state")).toMatchObject({ checkedCount: 2, totalItems: 25 });
  });

  it("refuses an item that is gone and a section every feature needs", async () => {
    expect(await mcp("set_item", { itemId: "prompt-injection", checked: true })).toEqual({
      updated: false,
    });
    expect(await mcp("set_section", { sectionId: "security", applies: false })).toEqual({
      updated: false,
    });
    expect(server.list).toBeNull();
  });

  it("workspace.ai_safety_checklist.create keeps what was closed", async () => {
    const create = registry.get("workspace.ai_safety_checklist.create")!;
    // Through the schema, which drops fields it doesn't know.
    const params = create.paramsSchema.parse({
      entity: { id: "c1", checks: { consent: true }, notApplicable: ["act-or-look-up"] },
    }) as never;
    useWorkspaceStore.setState({ aiSafetyChecklists: [] });
    await create.handler(params, ctx());
    await create.mcpHandler!(params, ctx());
    for (const stored of [useWorkspaceStore.getState().aiSafetyChecklists![0], server.list]) {
      expect(stored).toMatchObject({ notApplicable: ["act-or-look-up"] });
    }
  });
});
