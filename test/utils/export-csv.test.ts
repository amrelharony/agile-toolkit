/**
 * The CSV every tool's Export menu writes: text a spreadsheet would run as a
 * formula is defused with a leading `'`, and a number stays a number, so a
 * column with negatives in it (Kano's Worse, an OKR baseline) still adds up.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ saveAs: vi.fn() }));
vi.mock("html-to-image", () => ({ toPng: vi.fn() }));
vi.mock("file-saver", () => ({ saveAs: h.saveAs }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: vi.fn() }));

import { exportToCSV } from "@/lib/utils/export";

const readText = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

/** The saved file's lines, without the byte-order mark. */
async function linesOf(headers: string[], rows: (string | number)[][]): Promise<string[]> {
  exportToCSV(headers, rows, "export");
  const [blob] = h.saveAs.mock.calls[0] as [Blob];
  return (await readText(blob)).replace(/^\uFEFF/, "").split("\r\n");
}

beforeEach(() => {
  h.saveAs.mockReset();
});

describe("exportToCSV", () => {
  it("leaves negative numbers as numbers, typed as one or written as text", async () => {
    const lines = await linesOf(
      ["KR", "Baseline", "Current", "Tiny"],
      [
        ["NPS", -20, -5, -1e-7],
        ["Margin", "-35.00", "-0.8", 0],
      ]
    );
    expect(lines).toEqual(["KR,Baseline,Current,Tiny", "NPS,-20,-5,-1e-7", "Margin,-35.00,-0.8,0"]);
  });

  it("still defuses text a spreadsheet would run", async () => {
    const [, ...cells] = await linesOf(
      ["Title"],
      [
        ["=1+1"],
        ["+1+1"],
        ["@SUM(A1)"],
        ["-1+cmd|' /C calc'!A0"],
        ["-1-1"],
        ["- app is slow"],
        ["-5\n=1+1"],
        ["\t=1+1"],
      ]
    );
    expect(cells).toEqual([
      "'=1+1",
      "'+1+1",
      "'@SUM(A1)",
      "'-1+cmd|' /C calc'!A0",
      "'-1-1",
      "'- app is slow",
      '"\'-5\n=1+1"',
      '"\'\t=1+1"',
    ]);
  });
});
