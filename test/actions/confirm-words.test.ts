// @vitest-environment node
/**
 * lib/actions/confirm-words: how a confirm card says a value, shared by the
 * card's own reader and the actions' detail lines. Dates are checked with the
 * time zone pinned, so the expected words never depend on the machine.
 */

import { describe, expect, it } from "vitest";
import {
  countWords,
  dateWords,
  detailLine,
  isUuidId,
  percentWords,
  quotedList,
  quotedWords,
  shownList,
} from "@/lib/actions/confirm-words";

const UUID = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";

function inZone<T>(zone: string, body: () => T): T {
  const before = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  process.env.TZ = zone;
  try {
    return body();
  } finally {
    process.env.TZ = before;
  }
}

describe("isUuidId", () => {
  it("takes a UUID, bare or behind a prefix", () => {
    for (const id of [UUID, UUID.toUpperCase(), `list_${UUID}`, `role-${UUID}`, ` ${UUID} `]) {
      expect(isUuidId(id), id).toBe(true);
    }
  });

  it("leaves stored keys, codes, tracker keys and words alone", () => {
    for (const text of [
      "went-well",
      "open-thank-you",
      "in_progress",
      "fixed_date",
      "mad-sad-glad",
      "custom-scale",
      "PAY-12",
      "2026-12-08",
      "sprint-2026",
      "re-Evaluate",
      "flaky CI",
      "Ana",
    ]) {
      expect(isUuidId(text), text).toBe(false);
    }
  });

  it("leaves names people write alone, even ones that look generated", () => {
    // Each has a lower-case prefix, a separator and a tail of 8 or more
    // characters with a digit, which a looser check once read as an id.
    for (const name of [
      "team_alpha2x9",
      "order-service2",
      "release-v2026",
      "custom-AbC12xyZ",
      "vsstage_k3Jd8sLq",
      "claude-opus-4-7",
      "claude-sonnet-4-5",
      "gpt-4o-2024-08-06",
      "checkout_v2_rollout",
      "new_checkout_v2",
      "summarize_ticket_v3",
      "sprint-2026-w49",
      "fix-login-500",
      "api-v2-migration",
      "sprint-12-retro",
      "checkout-p95-latency",
    ]) {
      expect(isUuidId(name), name).toBe(false);
    }
  });
});

describe("dateWords", () => {
  it("reads a day as that day in any zone (a local date, never through UTC)", () => {
    for (const zone of ["America/Los_Angeles", "Pacific/Kiritimati", "UTC"]) {
      expect(
        inZone(zone, () => dateWords("2026-12-08")),
        zone
      ).toBe("8 Dec 2026");
    }
  });

  it("reads a time with its day and hour in the reader's zone", () => {
    expect(inZone("Europe/London", () => dateWords("2026-12-22T10:00:00.000Z"))).toBe(
      "22 Dec 2026, 10:00"
    );
    expect(inZone("Asia/Tokyo", () => dateWords("2026-12-22T10:00:00Z"))).toBe(
      "22 Dec 2026, 19:00"
    );
    // No zone: the reader's own clock.
    expect(inZone("America/Los_Angeles", () => dateWords("2026-12-22T10:00"))).toBe(
      "22 Dec 2026, 10:00"
    );
  });

  it("is null for anything that isn't a real date", () => {
    for (const text of ["2026-02-30", "2026-13-01", "2026-12-22T25:00", "8 Dec", "2026-Q3", ""]) {
      expect(dateWords(text), text).toBeNull();
    }
  });
});

describe("the other words", () => {
  it("quotes and cuts text, and gives nothing for blank text", () => {
    expect(quotedWords("  flaky\n CI ")).toBe("“flaky CI”");
    expect(quotedWords("x".repeat(60))).toBe(`“${"x".repeat(39)}…”`);
    expect(quotedWords("   ")).toBe("");
  });

  it("never cuts an emoji in half", () => {
    // 38 letters, then emoji that straddle the cut: whole ones, no lone surrogate.
    const out = quotedWords(`${"x".repeat(38)}🎉🎉🎉`);
    expect(out).toBe(`“${"x".repeat(38)}🎉…”`);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    // 40 code points fit whole, though they are more than 40 UTF-16 units.
    expect(quotedWords("🎉".repeat(40))).toBe(`“${"🎉".repeat(40)}”`);
  });

  it("counts and cuts a flag or a joined emoji as the one character a reader sees", () => {
    // A flag is two code points, a family five: neither is ever split.
    expect(quotedWords(`${"x".repeat(38)}🇪🇬🇪🇬🇪🇬`)).toBe(`“${"x".repeat(38)}🇪🇬…”`);
    expect(quotedWords(`${"x".repeat(38)}👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧`)).toBe(`“${"x".repeat(38)}👨‍👩‍👧…”`);
    expect(quotedWords("🇪🇬".repeat(40))).toBe(`“${"🇪🇬".repeat(40)}”`);
  });

  it("quotes the first lines of a list, then counts the rest", () => {
    expect(quotedList(["Slow checkout", "Lost carts"])).toBe("“Slow checkout”, “Lost carts”");
    expect(quotedList(["A", " ", "B", "C", "D"])).toBe("“A”, “B” and 2 more");
    expect(quotedList(["A", "B", "C"], 1)).toBe("“A” and 2 more");
    expect(quotedList(["", "  "])).toBe("");
    // Lines already in the card's words keep what follows the quote.
    expect(shownList(["“A” (Ana)", "", "“B”", "“C”"])).toBe("“A” (Ana), “B” and 1 more");
  });

  it("writes a 0..1 share as a percent, to at most 4 decimals, keeping an SLO's nines", () => {
    expect(percentWords(0.15)).toBe("15%");
    expect(percentWords(0.999)).toBe("99.9%");
    expect(percentWords(0.99999)).toBe("99.999%");
    expect(percentWords(0.99995)).toBe("99.995%");
    expect(percentWords(0.12345)).toBe("12.345%");
    expect(percentWords(2 / 13)).toBe("15.3846%");
    expect(percentWords(1)).toBe("100%");
  });

  it("counts in the singular for one", () => {
    expect(countWords(1, "hour")).toBe("1 hour");
    expect(countWords(24, "hour")).toBe("24 hours");
    expect(countWords(30, "day")).toBe("30 days");
  });

  it("writes fields in one line, a label alone when it has no words, then counts the rest", () => {
    expect(
      detailLine([
        ["Column", "Went well"],
        ["Text", "“flaky CI”"],
      ])
    ).toBe("Column: Went well · Text: “flaky CI”");
    expect(
      detailLine([
        ["Story", "“Login”"],
        ["Replaces the open round", ""],
      ])
    ).toBe("Story: “Login” · Replaces the open round");
    expect(
      detailLine([
        ["A", "1"],
        ["B", "2"],
        ["C", "3"],
        ["D", "4"],
        ["E", "5"],
      ])
    ).toBe("A: 1 · B: 2 · C: 3 · 2 more");
    expect(
      detailLine(
        [
          ["", ""],
          ["A", "1"],
        ],
        5
      )
    ).toBe("A: 1");
  });
});
