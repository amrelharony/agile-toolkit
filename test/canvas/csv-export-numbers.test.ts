/**
 * The board's CSV: a note that is only a negative number stays a number, and
 * a line a spreadsheet would run as a formula is still defused. Half an
 * emoji on the board, left where a long text was cut, doesn't stop the file.
 */

import { afterEach, expect, it, vi } from "vitest";
import { exportCsv, exportJson } from "@/lib/whiteboard/export";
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

it("leaves half an emoji out of the CSV, and is not stopped by it in the CSV or the JSON", () => {
  const files: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    files.push(decodeURIComponent(this.href.slice(this.href.indexOf(",") + 1)));
  });
  const cut = note("a", "Party 🎉 cut\ud83c");
  exportCsv([cut, note("b", "Next")], new Map([["a", "To do\udf89"]]));
  const at = "2026-12-01T09:00:00.000Z";
  exportJson({ id: "b1", name: "Board", createdAt: at, updatedAt: at }, [cut], []);
  expect(files).toHaveLength(2);
  const rows = files[0].split("\r\n");
  expect(rows).toHaveLength(3);
  expect(rows[1]).toContain('"To do","Party 🎉 cut"');
  expect(JSON.parse(files[1]).objects[0].content).toBe("Party 🎉 cut\ud83c");
});
