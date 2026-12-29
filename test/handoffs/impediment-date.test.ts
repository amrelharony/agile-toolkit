import { describe, it, expect } from "vitest";
import { buildImpediment } from "@/lib/handoffs/targets/impediment";
describe("impediment day on handoff", () => {
  it.each(["2026-02-29", "2027-04-31", "2027-01-08T10:00:00Z", "2027-01-08x", "", undefined])(
    "omits %s",
    (due) => {
      expect(
        buildImpediment({ title: "review", due, sourceRef: { tool: "retro", id: "action" } })
          .dueDate
      ).toBeUndefined();
    }
  );
  it("accepts a real leap day", () => {
    expect(
      buildImpediment({
        title: "review",
        due: "2028-02-29",
        sourceRef: { tool: "retro", id: "action" },
      }).dueDate
    ).toBe("2028-02-29");
  });
});
