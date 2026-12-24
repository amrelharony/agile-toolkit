import { beforeAll, describe, expect, it, vi } from "vitest";
import { registry } from "@/lib/actions/registry";

/**
 * Every action is sent to an agent with a schema that describes it. MCP
 * requires `type: "object"` of each tool's inputSchema and a client may check
 * the list as one, so a single action whose fields can't be described makes
 * all of them unusable. Two were sent as `{}`: a `.transform()` on the day.
 */

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

beforeAll(async () => {
  await import("@/lib/actions/register-all");
}, 60_000);

describe("the tool list", () => {
  it("describes every action's fields", () => {
    warn.mockClear();
    const tools = registry.toMcpTools();
    expect(tools.length).toBeGreaterThan(1000);
    expect(tools.filter((t) => t.inputSchema.type !== "object").map((t) => t.name)).toEqual([]);
    // A field that can't be described falls back with a warning: none does.
    expect(warn.mock.calls.filter(([m]) => /zodToJsonSchema/.test(String(m)))).toEqual([]);
  }, 60_000);

  it("names the fields of the two that had none, and still checks the day", () => {
    const fields = (id: string) =>
      Object.keys(
        (registry.toMcpTools().find((t) => t.name === id)!.inputSchema.properties ?? {}) as object
      );
    expect(fields("tool.design_sprint.add_task")).toEqual(["day", "text", "owner"]);
    expect(fields("tool.design_sprint.add_output")).toEqual([
      "kind",
      "text",
      "day",
      "url",
      "signal",
      "seenIn",
    ]);
    const { paramsSchema } = registry.get("tool.design_sprint.add_task")!;
    expect(paramsSchema.safeParse({ day: 6, text: "Interview" }).success).toBe(false);
    expect(paramsSchema.safeParse({ day: 5, text: "Interview" }).success).toBe(true);
  }, 60_000);
});
