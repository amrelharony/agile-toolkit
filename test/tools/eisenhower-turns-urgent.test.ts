// @vitest-environment node
import { describe, expect, it } from "vitest";
import { previewText } from "@/app/(tools)/eisenhower/model";

/**
 * Audit V3 T109: a task answered not urgent moves to Do on its own once
 * its due date is 2 days away, but the editor's line only said where it
 * goes today. It now names the day it turns urgent and the pane it moves
 * to then.
 */

const TODAY = "2026-12-15";

describe("Eisenhower: the day a task turns urgent (T109)", () => {
  it("names the day and Do for an important task", () => {
    expect(previewText({ important: "true", urgent: "false", dueAt: "2026-12-18" }, TODAY)).toBe(
      "Goes to Schedule. From Dec 16, 2026 it's due within 2 days, so it turns urgent and moves to Do."
    );
  });

  it("names Delegate for a task that isn't important", () => {
    expect(previewText({ important: "false", urgent: "false", dueAt: "2027-01-10" }, TODAY)).toBe(
      "Goes to Delete. From Jan 8, 2027 it's due within 2 days, so it turns urgent and moves to Delegate."
    );
  });

  it("says nothing more without a due date, or once the date made it urgent", () => {
    expect(previewText({ important: "true", urgent: "false" }, TODAY)).toBe("Goes to Schedule.");
    expect(previewText({ important: "true", urgent: "false", dueAt: "2026-12-17" }, TODAY)).toBe(
      "Urgent because it's due in 2 days, so it goes to Do."
    );
    expect(previewText({ important: "true", urgent: "true", dueAt: "2026-12-30" }, TODAY)).toBe(
      "Goes to Do."
    );
  });
});
