import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import "@/lib/actions/register-all";
import { registry } from "@/lib/actions/registry";
import { isDestructiveAction } from "@/lib/actions/destructive";
import type { ActionCategory } from "@/lib/actions/types";
import { handleJsonRpc } from "@/lib/mcp/transport-http";
import { capabilityCategoryForAction } from "@/lib/mcp/rate-limit";
import { levelAllowsCategory } from "@/lib/mcp/capability";

/**
 * MCP `tools/list` carries each tool's annotations (MCP's ToolAnnotations),
 * worked out from what the action already declares: `readOnlyHint` from its
 * category, `destructiveHint` from the delete/remove/reset/clear/archive rule
 * the in-app agent asks on. Without them a client could not tell a read it
 * may run unasked, or side by side, from a write.
 */

interface McpTool {
  name: string;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

async function listTools(): Promise<McpTool[]> {
  const res = await handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "u1");
  expect(res?.error).toBeUndefined();
  return (res?.result as { tools: McpTool[] }).tools;
}

const FAKES: Array<{ id: string; name: string; category: ActionCategory; toolId: string }> = [
  { id: "__annot.list_things", name: "list_things", category: "read", toolId: "__annot" },
  { id: "__annot.add_thing", name: "add_thing", category: "write", toolId: "__annot" },
  { id: "__annot.delete", name: "delete", category: "write", toolId: "__annot" },
  {
    id: "__annot.archive_dimension",
    name: "archive_dimension",
    category: "write",
    toolId: "__annot",
  },
  { id: "__annot.unarchive", name: "unarchive", category: "write", toolId: "__annot" },
  { id: "intent.__annot_summary", name: "summary", category: "read", toolId: "intent" },
  { id: "intent.__annot_reset", name: "reset", category: "intent", toolId: "intent" },
];

beforeEach(() => {
  for (const f of FAKES) {
    registry.register({
      ...f,
      description: f.name,
      paramsSchema: z.object({}),
      handler: async () => null,
    });
  }
});

afterEach(() => {
  for (const f of FAKES) registry.unregister(f.id);
});

describe("MCP tools/list annotations", () => {
  it("marks reads read-only, and only the deleting kind of change destructive", async () => {
    const byName = new Map((await listTools()).map((t) => [t.name, t.annotations]));
    expect(byName.get("__annot.list_things")).toEqual({ readOnlyHint: true });
    expect(byName.get("__annot.add_thing")).toEqual({ readOnlyHint: false });
    expect(byName.get("__annot.delete")).toEqual({ readOnlyHint: false, destructiveHint: true });
    expect(byName.get("__annot.archive_dimension")).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(byName.get("__annot.unarchive")).toEqual({ readOnlyHint: false });
    // An intent that only reads is read-only, as a read-only token sees it.
    expect(byName.get("intent.__annot_summary")).toEqual({ readOnlyHint: true });
    expect(byName.get("intent.__annot_reset")).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  it("annotates every registered action from its own metadata", async () => {
    const tools = await listTools();
    expect(tools.length).toBe(registry.list().length);
    let reads = 0;
    let destructive = 0;
    for (const tool of tools) {
      const action = registry.get(tool.name);
      expect(action, tool.name).toBeDefined();
      if (!action) continue;
      // Read-only exactly when a read-only PAT may call it.
      const readOnly = levelAllowsCategory("read", capabilityCategoryForAction(action));
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(readOnly);
      // Destructive exactly when the in-app agent always asks.
      expect(tool.annotations?.destructiveHint === true, tool.name).toBe(
        isDestructiveAction(action)
      );
      if (readOnly) reads++;
      if (isDestructiveAction(action)) destructive++;
    }
    expect(reads).toBeGreaterThan(0);
    expect(destructive).toBeGreaterThan(0);
    const byName = new Map(tools.map((t) => [t.name, t.annotations]));
    expect(byName.get("workspace.sprint.list")).toEqual({ readOnlyHint: true });
    expect(byName.get("workspace.sprint.delete")).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(byName.get("workspace.sprint.update")).toEqual({ readOnlyHint: false });
    expect(byName.get("intent.summarize_workspace")).toEqual({ readOnlyHint: true });
  });
});
