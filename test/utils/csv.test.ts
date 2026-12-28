/**
 * The shared CSV parser: quoted delimiters and line breaks, doubled quotes,
 * CRLF / LF / CR, a byte-order mark, blank lines dropped with the line
 * numbers kept, tab-separated pastes, and Canvas's table import (which pads
 * ragged rows) reading through it. And a cell as the exports write it:
 * numbers stay numbers, a formula stays text, and what an export guarded
 * reads back as it was, while another tool's file stays as it is written.
 */

import { describe, expect, it } from "vitest";
import {
  csvCell,
  headerKey,
  ownRows,
  padRows,
  parseCsv,
  parseCsvRows,
  sniffDelimiter,
} from "@/lib/utils/csv";
import { parseCsv as parseTableCsv } from "@/lib/whiteboard/csv-to-table";
import { readPastedText } from "@/lib/whiteboard/paste-text";
import { readJiraCsv } from "@/lib/jira/csv-export";
import { NPS_CSV_HEADERS, previewImport } from "@/app/(tools)/nps-csat/import";
import type { NpsResponse } from "@/lib/stores/workspace-types";

describe("csvCell", () => {
  it("leaves a negative number a number: it used to leave as '-8, which can't be summed", () => {
    for (const cell of [-8, -0.5, 0, 12, "-20", "-0.73", "-.5", "-12%"]) {
      expect(csvCell(cell), String(cell)).toBe(String(cell));
    }
    const worse = ["-0.8", "-0.73", "-0.12", "-0.07", "0"].map(csvCell).map(Number);
    expect(worse.reduce((a, b) => a + b, 0)).toBeCloseTo(-1.72, 10);
  });

  it("still keeps anything a spreadsheet would run from running", () => {
    for (const cell of [
      "=1+1",
      "=cmd|'/C calc'!A0",
      "-1+2",
      "-2-3",
      "-20 =1+1",
      "--1",
      "-",
      "-1e3",
      "-1\n=1+1",
      "+44 20 7946 0000",
      "+1",
      "@you",
      "\t=1+1",
      "\r=1+1",
      // Sheets skips the space and runs it; a line feed is on OWASP's list.
      " =1+1",
      "  @SUM(1)",
      "\n=1+1",
    ]) {
      expect(parseCsv(`${csvCell(cell)},x`)[0][0], cell).toBe(cell);
      expect(csvCell(cell).replace(/^"/, ""), cell).toMatch(/^'/);
    }
    expect(csvCell(-Infinity)).toBe("'-Infinity");
  });

  it("quotes what needs it, and leaves null and undefined empty", () => {
    expect(csvCell('He said "hi", twice')).toBe('"He said ""hi"", twice"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("- slow, on mobile")).toBe(`"'- slow, on mobile"`);
    expect([csvCell(null), csvCell(undefined), csvCell("")]).toEqual(["", "", ""]);
  });
});

describe("a file this app wrote", () => {
  it("reads back as it was, and leaves an apostrophe someone typed", () => {
    const cells = [
      "=1+1",
      "- slow checkout",
      "- don't ship on Fridays",
      "+1 for search",
      "@kai",
      "'tis fine",
      "it's",
      -8,
      "'",
      // Typed that way: the first quote came off, as if it were the guard.
      "'+' button is too small",
      "'@channel' pings all day",
      "'- slow",
      "''=1+1",
    ];
    expect(parseCsv(cells.map(csvCell).join(","))[0]).toEqual(cells.map(String));
    // Canvas's table import reads through the same parser.
    expect(parseTableCsv("'-8,ok")).toEqual([["-8", "ok"]]);
    // Known by its header, even a cell that could be a quoted term comes back.
    const own = [...cells, "- the users' list"];
    const file = `${own.map((_, i) => `H${i}`).join(",")}\n${own.map(csvCell).join(",")}`;
    expect(ownRows(parseCsvRows(file), ["H0", "H3"])[1].cells).toEqual(own.map(String));
  });

  it("adds no NPS answer twice: three of the first four came back as new, with an apostrophe", () => {
    const answers = [
      { score: 9, verbatim: "Fast support" },
      { score: 3, verbatim: "- slow checkout on mobile" },
      { score: 8, verbatim: "+1 for the new search" },
      { score: 2, verbatim: "Too many steps", respondent: "@kai" },
      { score: 4, verbatim: "'+' button is too small" },
      { score: 1, verbatim: "- the users' list never loads" },
    ].map((a, i) => ({ id: `r${i}`, kind: "nps", date: "2026-12-01", ...a }) as NpsResponse);
    const file = [
      NPS_CSV_HEADERS,
      ...answers.map((r) => {
        return [r.date, r.kind, r.score, "Passive", r.respondent ?? "", r.verbatim ?? "", ""];
      }),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const again = previewImport(file, { kind: null, today: "2026-12-23", existing: answers });
    expect([again.duplicates.length, again.ready.length, again.skipped.length]).toEqual([6, 0, 0]);
  });
});

describe("a file another tool wrote", () => {
  const title = "'@mention' in a comment does not notify";

  it("keeps the quote a Jira title starts with: it was taken for the export's guard", () => {
    const { issues } = readJiraCsv(`Issue key,Summary,Description\nPAY-1,${title},'- [ ]' prints`);
    expect(issues[0]).toMatchObject({ summary: title, description: "'- [ ]' prints" });
    // No quote closes this one, and still nothing in a Jira file is ours.
    expect(readJiraCsv("Key,Summary\nPAY-2,'=SUM(A1) shows as text").issues[0].summary).toBe(
      "'=SUM(A1) shows as text"
    );
  });

  it("keeps a survey tool's answer as it was given", () => {
    const survey = `Date,Kind,Score,Verbatim\n2026-12-01,nps,2,'+' button is too small`;
    const { ready } = previewImport(survey, { kind: null, today: "2026-12-23", existing: [] });
    expect(ready[0].response.verbatim).toBe("'+' button is too small");
  });

  it("keeps a quoted term in a table pasted on the Canvas, which doesn't say whose it is", () => {
    expect(parseTableCsv(`Key,Title\nPAY-1,${title}`)[1]).toEqual(["PAY-1", title]);
    expect(readPastedText(`Key\tTitle\nPAY-1\t'+ Add' does nothing`)).toMatchObject({
      rows: [
        ["Key", "Title"],
        ["PAY-1", "'+ Add' does nothing"],
      ],
    });
  });
});

describe("parseCsv", () => {
  it("keeps a quoted comma inside its cell", () => {
    expect(parseCsv('kind,verbatim\nnps,"Fast, but pricey"')).toEqual([
      ["kind", "verbatim"],
      ["nps", "Fast, but pricey"],
    ]);
  });

  it("reads a doubled quote as one quote", () => {
    expect(parseCsv('a,"He said ""hi"""\n')).toEqual([["a", 'He said "hi"']]);
    expect(parseCsv('"""quoted"""')).toEqual([['"quoted"']]);
  });

  it("a stray quote inside a cell is a literal: the rows after it stay rows", () => {
    expect(
      parseCsv('kind,score,verbatim\nnps,7,Screen is 27" wide\nnps,9,Great\nnps,3,Slow')
    ).toEqual([
      ["kind", "score", "verbatim"],
      ["nps", "7", 'Screen is 27" wide'],
      ["nps", "9", "Great"],
      ["nps", "3", "Slow"],
    ]);
    const rows = parseCsvRows('a,5" x 3"\nb,ok');
    expect(rows).toEqual([
      { line: 1, cells: ["a", '5" x 3"'] },
      { line: 2, cells: ["b", "ok"] },
    ]);
  });

  it("quotes inside an unquoted cell keep their place", () => {
    expect(parseCsv('a,I "love" it')).toEqual([["a", 'I "love" it']]);
    expect(parseCsv('a,"quoted" then more\nb')).toEqual([["a", "quoted then more"], ["b"]]);
    expect(parseCsv('x,"",y')).toEqual([["x", "", "y"]]);
  });

  it("splits on CRLF, LF and CR alike, and keeps a line break inside quotes", () => {
    expect(parseCsv("a,b\r\nc,d\re,f\ng,h")).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
      ["g", "h"],
    ]);
    expect(parseCsv('a,"two\r\nlines"\r\nb,c')).toEqual([
      ["a", "two\r\nlines"],
      ["b", "c"],
    ]);
  });

  it("strips a byte-order mark", () => {
    expect(parseCsv("﻿score,date\n9,2026-10-20")).toEqual([
      ["score", "date"],
      ["9", "2026-10-20"],
    ]);
  });

  it("drops blank lines, including whitespace-only and all-empty ones", () => {
    expect(parseCsv("\n\na,b\n\n   \n,,\nc,d\n\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\r\n\r\n")).toEqual([]);
  });

  it("keeps cells as written: untrimmed, empty ones included, ragged rows their own length", () => {
    expect(parseCsv(" a , b ,\nc")).toEqual([[" a ", " b ", ""], ["c"]]);
  });

  it("reads a tab-separated paste with the tab delimiter", () => {
    expect(parseCsv("kind\tscore\nnps\t9", "\t")).toEqual([
      ["kind", "score"],
      ["nps", "9"],
    ]);
    expect(parseCsv('a;"b;c"', ";")).toEqual([["a", "b;c"]]);
  });
});

describe("parseCsvRows", () => {
  it("numbers each row by the line it starts on, blank lines and quoted breaks counted", () => {
    const rows = parseCsvRows('h1,h2\r\n\r\nx,"multi\nline"\ny,z\n\n\nlast,1');
    expect(rows.map((r) => [r.line, r.cells[0]])).toEqual([
      [1, "h1"],
      [3, "x"],
      [5, "y"],
      [8, "last"],
    ]);
  });
});

describe("helpers", () => {
  it("sniffDelimiter picks the delimiter of the first non-blank line, outside quotes", () => {
    expect(sniffDelimiter("a,b,c\n1,2,3")).toBe(",");
    expect(sniffDelimiter("\n\na\tb\tc")).toBe("\t");
    expect(sniffDelimiter("a;b;c")).toBe(";");
    expect(sniffDelimiter('"a;b;c",d')).toBe(",");
    expect(sniffDelimiter('"a""b;c;d",e')).toBe(",");
    // A stray inch mark doesn't hide the tabs after it.
    expect(sniffDelimiter('27" screen\tsize\tnote')).toBe("\t");
    expect(sniffDelimiter("one column")).toBe(",");
    // A decimal comma is no delimiter beside a tab or a semicolon.
    expect(sniffDelimiter("Sprint 1\t20,5")).toBe("\t");
    expect(sniffDelimiter("Sprint 1\t20,5\t18,5")).toBe("\t");
    expect(sniffDelimiter("Sprint 1;20,5")).toBe(";");
    expect(sniffDelimiter("Sprint 1;20,5;18,5;7,5")).toBe(";");
    expect(sniffDelimiter("سبرنت ١;٢٠,٥;١٨,٥")).toBe(";");
    expect(sniffDelimiter("Sprint 1, Q4;21,5;20,5 pts")).toBe(";");
    expect(sniffDelimiter("Sprint 1, the long one\t20,5")).toBe("\t");
    // Commas between digits that part the cells are still delimiters.
    expect(sniffDelimiter("Release 3; Sprint 41,2026-11-02,2026-11-15,30,27")).toBe(",");
    expect(sniffDelimiter("Checkout; 41,49,18")).toBe(",");
    expect(sniffDelimiter("1,2,3")).toBe(",");
    // So are commas with a tab somewhere in the line, or lined up with tabs.
    expect(sniffDelimiter("1.\tSprint 1, 20, 18")).toBe(",");
    expect(sniffDelimiter("Sprint 1,20,18\t")).toBe(",");
    expect(sniffDelimiter("Issue key,\tSummary,\tStory Points")).toBe(",");
    expect(sniffDelimiter('412,ana,2,5,120,"Fix; 2,5"')).toBe(",");
    expect(sniffDelimiter("")).toBe(",");
  });

  it("padRows evens rows out to the widest", () => {
    expect(padRows([["a"], ["b", "c", "d"], []])).toEqual([
      ["a", "", ""],
      ["b", "c", "d"],
      ["", "", ""],
    ]);
    expect(padRows([])).toEqual([]);
  });

  it("headerKey matches column names however they're written", () => {
    expect(headerKey("Opened at")).toBe("openedat");
    expect(headerKey("opened_at")).toBe("openedat");
    expect(headerKey("﻿OpenedAt")).toBe("openedat");
    expect(headerKey("  PR # ")).toBe("pr");
  });
});

describe("Canvas's table import reads through it", () => {
  it("pads ragged rows to the widest and drops blank ones, as before", () => {
    expect(parseTableCsv('Name,Role,Team\n"Lee, J",Dev\n\nSam,PO,Core\n')).toEqual([
      ["Name", "Role", "Team"],
      ["Lee, J", "Dev", ""],
      ["Sam", "PO", "Core"],
    ]);
    expect(parseTableCsv("")).toEqual([]);
  });
});
