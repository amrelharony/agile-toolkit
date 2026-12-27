import { describe, expect, it } from "vitest";
import { payloadRows, payloadText } from "@/lib/history/payload-text";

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

  it("leaves out an id under a plain name and reads codes as words, on the page only", () => {
    const payload = { movedTo: "sprint_V1StGXR8", status: "in_progress", title: "api_Login2FA" };
    const words = { fields: 3, letters: 30, between: " • " };
    expect(payloadText(payload, { ...words, onPage: true })).toBe(
      "Status: in progress • Title: api_Login2FA"
    );
    // The Markdown digest keeps what was logged.
    expect(payloadText(payload, words)).toBe(
      "Moved to: sprint_V1StGXR8 • Status: in_progress • Title: api_Login2FA"
    );
  });

  it("gives an opened row every field in words, a record's own fields too, without ids", () => {
    expect(
      payloadRows({
        meetingId: "mtg_8f2k",
        title: "Ship it",
        patch: { status: "done", ownerId: "m1", dueDate: "Mon" },
        round: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        rows: [{ a: 1 }],
        note: null,
      })
    ).toEqual([
      ["Title", "Ship it"],
      ["Patch, status", "done"],
      ["Patch, due date", "Mon"],
      ["Rows", "1"],
    ]);
    expect(payloadRows({ id: "a" })).toEqual([]);
    expect(payloadRows(undefined)).toEqual([]);
  });

  it("has nothing to say about no payload", () => {
    expect(line(undefined)).toBe("");
    expect(line("text")).toBe("");
  });
});
