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

  it("says a field's own name in words, and how many for a list of ids", () => {
    // As logged by the Post-mortem, Root Cause, Sprint Review and the Dependency Map.
    const rows = (payload: unknown) => payloadRows(payload);
    expect(rows({ fields: ["contributingFactors", "decidedAt", "nice_to_have"] })).toEqual([
      ["Fields", "contributing factors, decided at, nice to have"],
    ]);
    expect(rows({ field: "postMortemId" })).toEqual([["Field", "post mortem"]]);
    expect(rows({ fromStories: ["story_V1StGXR8", "story_a8Kd02Lq"] })).toEqual([
      ["From stories", "2"],
    ]);
    // Six letters of an id tell nothing by themselves: the arrow's record does.
    expect(rows({ edgeId: "e1", from: "V1StGX", to: "kdLqwe", kind: "blocks" })).toEqual([
      ["Kind", "blocks"],
    ]);
    expect(rows({ statusChange: { from: "in_progress", to: "done" } })).toEqual([
      ["Status change, from", "in progress"],
      ["Status change, to", "done"],
    ]);
    expect(rows({ text: "Late", carriedFrom: "V1StGXR8_Z5jdHi6B-myT" })).toEqual([
      ["Text", "Late"],
    ]);
  });

  it("gives a saved time as the reader's own, and what someone wrote as it is", () => {
    const at = new Date(2026, 11, 27, 9, 5).toISOString();
    expect(payloadRows({ usedAt: at, suite: "checkout_flow", owner: "mona_hassan" })).toEqual([
      ["Used at", "2026-12-27 09:05"],
      ["Suite", "checkout_flow"],
      ["Owner", "mona_hassan"],
    ]);
  });

  it("has nothing to say about no payload", () => {
    expect(line(undefined)).toBe("");
    expect(line("text")).toBe("");
  });
});
