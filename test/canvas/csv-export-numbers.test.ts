/**
 * The board's CSV: a note that is only a negative number stays a number, and
 * a line a spreadsheet would run as a formula is still defused.
 */

import { afterEach, expect, it, vi } from "vitest";
import { exportCsv } from "@/lib/whiteboard/export";
import { stickyFixture } from "./object-fixtures";

const note = (id: string, content: string) => stickyFixture({ id, content });

afterEach(() => vi.restoreAllMocks());

it("keeps a note's negative number a number and defuses formulas", () => {
  let href = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    href = this.href;
  });
  exportCsv(
    [
      note("a", "-5"),
      note("b", "-1+1"),
      note("c", "=1+1"),
      // A number on a line of its own is not one on its own: this is one formula.
      note("d", "-5\r*cmd|' /C calc'!A0"),
    ],
    new Map()
  );
  const csv = decodeURIComponent(href.slice(href.indexOf(",") + 1));
  const content = csv
    .split("\r\n")
    .slice(1)
    .map((line) => line.split(",")[3]);
  expect(content).toEqual(['"-5"', '"\'-1+1"', '"\'=1+1"', "\"'-5\r*cmd|' /C calc'!A0\""]);
});
