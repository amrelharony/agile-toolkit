/**
 * A CSV this site exported reads back as it was saved: the apostrophe the
 * export puts before "- slow" or "+20 100" (its guard against formulas) comes
 * off again on import, in NPS / CSAT and in Code Review Metrics. Each knows
 * its own file by the export's columns.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NpsResponse } from "@/lib/stores/workspace-types";

const h = vi.hoisted(() => ({ saveAs: vi.fn() }));
vi.mock("html-to-image", () => ({ toPng: vi.fn() }));
vi.mock("file-saver", () => ({ saveAs: h.saveAs }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: vi.fn() }));

import { previewImport } from "@/app/(tools)/nps-csat/import";
import { VERBATIM_MAX } from "@/lib/nps/score";
import { parseReviewCsv, REVIEW_CSV_HEADERS } from "@/lib/quality/review";
import { csvCell, parseCsv } from "@/lib/utils/csv";
import { exportToCSV } from "@/lib/utils/export";

const readText = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

/** The text of the file `exportToCSV` saves. */
async function exported(headers: string[], rows: (string | number)[][]): Promise<string> {
  h.saveAs.mockReset();
  exportToCSV(headers, rows, "export");
  return readText((h.saveAs.mock.calls[0] as [Blob])[0]);
}

/** The responses as the NPS / CSAT page exports them. */
const exportResponses = (responses: readonly NpsResponse[]) =>
  exported(
    ["Date", "Kind", "Score", "Category", "Respondent", "Verbatim", "Tags"],
    responses.map((r) => [
      r.date,
      r.kind,
      r.score,
      "",
      r.respondent ?? "",
      r.verbatim ?? "",
      (r.tags ?? []).join(", "),
    ])
  );

const nps = (id: string, score: number, over: Partial<NpsResponse> = {}): NpsResponse => ({
  id,
  kind: "nps",
  date: "2026-10-01",
  score,
  ...over,
});

const opts = (existing: readonly NpsResponse[]) => ({ kind: null, today: "2026-10-20", existing });

beforeEach(() => h.saveAs.mockReset());

describe("NPS / CSAT", () => {
  const RESPONSES = [
    nps("a", 3, { verbatim: "- app is slow\n- no Arabic", tags: ["-speed", "arabic"] }),
    nps("b", 9, { respondent: "@mona", verbatim: "+1 from me" }),
    nps("c", 9, { respondent: "+20 100 555", verbatim: "-5" }),
    nps("d", 10, { verbatim: "Great" }),
  ];

  it("knows every answer in its own export as already saved", async () => {
    const p = previewImport(await exportResponses(RESPONSES), opts(RESPONSES));
    expect(p.ready).toEqual([]);
    expect(p.duplicates).toHaveLength(4);
  });

  it("brings the answers back as they were saved on another device", async () => {
    const p = previewImport(await exportResponses(RESPONSES), opts([]));
    expect(p.skipped).toEqual([]);
    expect(p.ready.map((r, i) => ({ id: RESPONSES[i].id, ...r.response }))).toEqual(RESPONSES);
  });

  it("knows an answer stored with an apostrophe of its own, one stored copy per row", async () => {
    // What an import before this fix saved: the same comment with the apostrophe left on.
    const stored = [
      nps("a", 3, { verbatim: "- slow" }),
      nps("b", 3, { verbatim: "'- slow", respondent: "'@mona" }),
      nps("c", 3, { verbatim: "'- slow" }),
    ];
    const p = previewImport(await exportResponses(stored), opts(stored));
    expect(p.ready).toEqual([]);
    expect(p.duplicates).toHaveLength(3);
  });

  it("measures a comment without the apostrophe", async () => {
    const full = nps("a", 3, { verbatim: `-${"x".repeat(VERBATIM_MAX - 1)}` });
    expect(previewImport(await exportResponses([full]), opts([])).skipped).toEqual([]);
  });
});

it("Code Review Metrics reads a description back without the apostrophe", async () => {
  const row: Record<string, string | number> = {
    "PR Number": "#12",
    Author: "mona",
    "Opened At": "2026-10-01T09:00",
    "Reviewer Count": 1,
    "Comment Count": 2,
    "Lines Changed": 40,
    Description: "- adds a cache",
  };
  const csv = await exported(REVIEW_CSV_HEADERS, [REVIEW_CSV_HEADERS.map((h) => row[h] ?? "")]);
  expect(csv).toContain("'- adds a cache");
  const back = parseReviewCsv(csv);
  expect(back.errors).toEqual([]);
  expect(back.samples[0].description).toBe("- adds a cache");
});

it("takes off only an apostrophe the guard puts on", () => {
  for (const text of ["=1+1", "+1", "-1+1", "@a", "\ta", "-5", "plain", "'quoted'", "'"]) {
    expect(parseCsv(csvCell(text))[0][0]).toBe(text);
  }
});
