import { describe, expect, it } from "vitest";
import { detectDateOrder, readTrackerDate, type DateOrder } from "@/lib/work-history/dates";

const NOW = new Date(2026, 11, 23, 10);
const local = (y: number, m: number, d: number, h = 12, min = 0, s = 0) =>
  new Date(y, m - 1, d, h, min, s).getTime();
const read = (raw: string, order: DateOrder = "dmy") => readTrackerDate(raw, order)?.getTime();

describe("readTrackerDate", () => {
  it.each([
    ["13/Dec/26 4:21 PM", local(2026, 12, 13, 16, 21)],
    ["1/Jan/26 12:05 AM", local(2026, 1, 1, 0, 5)],
    ["2026-12-13", local(2026, 12, 13)],
    ["2026-12-13 16:21", local(2026, 12, 13, 16, 21)],
    ["Dec 13, 2026, 4:21 PM", local(2026, 12, 13, 16, 21)],
    ["13. Dez. 2026", local(2026, 12, 13)],
    ["13 déc. 2026", local(2026, 12, 13)],
    ["13.12.2026 16:21", local(2026, 12, 13, 16, 21)],
    ["2026-10-01 9:00 AM", local(2026, 10, 1, 9, 0)],
    ["2026-10-01 12:30 PM", local(2026, 10, 1, 12, 30)],
    ["01/Eki/26 9:00 AM", local(2026, 10, 1, 9, 0)],
    // A spreadsheet's date saved as the number it is.
    ["46308", local(2026, 10, 13)],
    // Typed on an Arabic keyboard.
    ["٢٠٢٦-١٢-١٣", local(2026, 12, 13)],
    ["١٣/١٢/٢٠٢٦ ١٦:٢١", local(2026, 12, 13, 16, 21)],
  ])("reads %s", (raw, at) => {
    expect(read(raw)).toBe(at);
  });

  it("reads a time with a zone as that moment, wherever the browser is", () => {
    expect(read("2026-12-13T16:21:33.000Z")).toBe(Date.UTC(2026, 11, 13, 16, 21, 33));
    expect(read("2026-12-13T16:21:33+02:00")).toBe(Date.UTC(2026, 11, 13, 14, 21, 33));
    expect(read("Tue Nov 01 2022 15:21:06 GMT+0000 (GMT+00:00)")).toBe(
      Date.UTC(2022, 10, 1, 15, 21, 6)
    );
  });

  it("reads 03/04 as the order says, and dots always day first", () => {
    expect(read("03/04/2026", "dmy")).toBe(local(2026, 4, 3));
    expect(read("03/04/2026", "mdy")).toBe(local(2026, 3, 4));
    expect(read("03.04.2026", "mdy")).toBe(local(2026, 4, 3));
  });

  it.each(["", "soon", "31/02/2026", "13/13/2026", "2026-02-30", "10/10/2026 25:00"])(
    "refuses %j instead of guessing",
    (raw) => {
      expect(readTrackerDate(raw, "dmy")).toBeNull();
    }
  );
});

describe("detectDateOrder", () => {
  it("settles on a day over 12", () => {
    expect(detectDateOrder([["25/11/2026"], ["03/04/2026"]], NOW)).toBe("dmy");
    expect(detectDateOrder([["11/25/2026"], ["03/04/2026"]], NOW)).toBe("mdy");
  });

  it("settles on dates that would run backwards the other way round", () => {
    // Created 2 May, done 3 April? No: created 5 Feb, done 4 March.
    expect(detectDateOrder([["02/05/2026", undefined, "03/04/2026"]], NOW)).toBe("mdy");
  });

  it("settles on a finish that would be in the future", () => {
    // 1 December or 12 January 2027 (not yet).
    expect(detectDateOrder([["12/01/2027"], ["01/12/2026"]], new Date(2027, 0, 15))).toBe("dmy");
  });

  it("asks when both ways fit, and has nothing to ask of dates that say", () => {
    expect(detectDateOrder([["03/04/2026", undefined, "05/06/2026"]], NOW)).toBe("ambiguous");
    expect(detectDateOrder([["2026-04-03"], ["3/Apr/26"], ["03.04.2026"]], NOW)).toBe("none");
  });

  it("isn't left undecided by one broken cell in a long file", () => {
    const rows = Array.from({ length: 40 }, (_, i) => [`${13 + (i % 15)}/11/2026`]);
    expect(detectDateOrder([...rows, ["11/31/2026"]], NOW)).toBe("dmy");
  });
});
