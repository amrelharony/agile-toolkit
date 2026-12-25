import { describe, expect, it } from "vitest";
import { payloadText } from "@/lib/history/payload-text";

/** The history drawer showed "meetingId: mtg_8f2k… • note: undefined" under an event. */
describe("payloadText", () => {
  const line = (payload: unknown, fields = 2) =>
    payloadText(payload, { fields, letters: 30, between: " • " });

  it("names the fields in words and leaves out ids and blanks", () => {
    expect(
      line({ meetingId: "mtg_8f2k", title: "Ship it", owner: undefined, dueDate: "Mon" })
    ).toBe("Title: Ship it • Due date: Mon");
    expect(line({ id: "a", cardIds: ["b"], row_id: "c", note: null, kind: "" })).toBe("");
    // "paid" and "grid" end in "id" and aren't ids.
    expect(line({ paid: true, grid: 3 })).toBe("Paid: yes • Grid: 3");
  });

  it("reads a list as its words, and a list of records or a record not as JSON", () => {
    expect(line({ tags: ["ux", "api"], rows: [{ a: 1 }, { a: 2 }], source: { tool: "x" } })).toBe(
      "Tags: ux, api • Rows: 2"
    );
  });

  it("keeps to its fields and letters, and never halves an emoji", () => {
    expect(line({ a: 1, b: 2, c: 3 })).toBe("A: 1 • B: 2");
    expect(line({ title: "🚀".repeat(40) })).toBe(`Title: ${"🚀".repeat(30)}…`);
  });

  it("has nothing to say about no payload", () => {
    expect(line(undefined)).toBe("");
    expect(line("text")).toBe("");
  });
});
