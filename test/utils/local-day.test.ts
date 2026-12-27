import { describe, expect, it } from "vitest";
import { localDayFrom } from "@/lib/utils/local-day";

describe("localDayFrom", () => {
  it("gives the day on the person's own clock, not London's", () => {
    // Half past midnight and half past eleven at night, on whatever clock runs this.
    expect(localDayFrom(new Date(2026, 11, 25, 0, 30))).toBe("2026-12-25");
    expect(localDayFrom(new Date(2026, 11, 25, 23, 30))).toBe("2026-12-25");
  });

  it("counts days over months, years and a clock change", () => {
    expect(localDayFrom(new Date(2026, 11, 25, 0, 30), 7)).toBe("2027-01-01");
    expect(localDayFrom(new Date(2028, 2, 1, 0, 30), -1)).toBe("2028-02-29");
    // Cairo's clocks go forward at midnight on 30 April 2027.
    expect(localDayFrom(new Date(2027, 4, 3, 0, 30), -3)).toBe("2027-04-30");
  });
});
