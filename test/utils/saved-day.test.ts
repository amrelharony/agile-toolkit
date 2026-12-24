import { describe, expect, it } from "vitest";
import { savedDay, savedTime } from "@/lib/utils/formatters";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "./in-zone";

/** Saved times are UTC; a visitor reads them on their own clock. */
describe("savedDay and savedTime", () => {
  it("name the viewer's own day and time, east and west of UTC", async () => {
    await inZone("Africa/Cairo", () => {
      expect(savedDay(CAIRO_NEW_YEAR)).toBe("2027-01-01");
      expect(savedTime(CAIRO_NEW_YEAR)).toBe("00:30");
      // Summer time: three hours ahead.
      expect(savedTime("2026-07-14T22:05:00.000Z")).toBe("01:05");
    });
    await inZone("America/New_York", () => {
      expect(savedDay(NEW_YORK_EVENING)).toBe("2026-12-24");
      expect(savedTime(NEW_YORK_EVENING)).toBe("20:30");
    });
  });

  it("leaves a plain day as it is, west of UTC too", async () => {
    await inZone("America/New_York", () => {
      expect(savedDay("2026-12-25")).toBe("2026-12-25");
    });
  });

  it("gives a plain day no clock time, for it names none", async () => {
    await inZone("Africa/Cairo", () => {
      expect(savedTime("2026-12-25")).toBe("");
    });
  });

  it("never prints NaN for a time it can't read", () => {
    expect(savedDay("junk")).toBe("junk");
    expect(savedDay("")).toBe("");
    expect(savedDay("2026-12-25Tjunk")).toBe("2026-12-25");
    expect(savedTime("junk")).toBe("");
    expect(savedTime("")).toBe("");
  });
});
