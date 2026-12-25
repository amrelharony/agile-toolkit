import { describe, expect, it } from "vitest";
import { isDestructiveAction } from "@/lib/actions/destructive";

/**
 * What a connected AI agent is told may destroy data (the MCP tools'
 * destructiveHint): a write whose first word deletes, removes, resets, clears
 * or archives.
 */
describe("isDestructiveAction", () => {
  const write = (name: string) => isDestructiveAction({ name, category: "write" });

  it.each(["delete", "remove_check_in", "reset", "clear_all", "archive_dimension"])(
    "%s is",
    (name) => expect(write(name)).toBe(true)
  );

  it.each(["unarchive", "add_card", "deleted_list", "mark_resolved", "set_order"])(
    "%s isn't: only the whole first word counts",
    (name) => expect(write(name)).toBe(false)
  );

  it("a read never is, whatever it is called", () => {
    expect(isDestructiveAction({ name: "delete_preview", category: "read" })).toBe(false);
  });
});
