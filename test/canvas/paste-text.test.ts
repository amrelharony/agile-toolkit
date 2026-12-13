import { describe, expect, it } from "vitest";

/**
 * Plain text pasted on the board (canvas round 2 PR 4): what it is read
 * as (lib/whiteboard/paste-text), and what the canvas makes of it
 * (lib/paste-objects): a sticky a line in the remembered style, as a grid
 * 16 px apart at the paste point; a table from tab- or comma-separated
 * rows; an embed or a card from a link. csv-to-table splits on tabs.
 */

import { parseCsv, tableDelimiter } from "@/lib/whiteboard/csv-to-table";
import {
  embedKindOf,
  PASTE_LINES_MAX,
  readPastedText,
  stickyContent,
  stripListMarker,
} from "@/lib/whiteboard/paste-text";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { objectsFromPaste, pastedCount } from "@/app/(tools)/canvas/lib/paste-objects";
import { STICKY_DEFAULT } from "@/app/(tools)/canvas/constants";

describe("what pasted text is read as", () => {
  it("makes a sticky a line, bullets and numbering off, blank lines dropped", () => {
    const paste = readPastedText(
      "- Standups ran long\n\n* Deploys failed twice\r\n1. Too many meetings\n2) Pairing helped\n• [ ] Fix CI\n   \n#### Retro"
    );
    expect(paste).toEqual({
      kind: "lines",
      lines: [
        "Standups ran long",
        "Deploys failed twice",
        "Too many meetings",
        "Pairing helped",
        "Fix CI",
        "Retro",
      ],
      dropped: 0,
    });
  });

  it("keeps what only looks like a marker", () => {
    expect(stripListMarker("3.5 points left")).toBe("3.5 points left");
    expect(stripListMarker("*really* slow")).toBe("*really* slow");
    expect(stripListMarker("#123 broke")).toBe("#123 broke");
    expect(stripListMarker("-1 for this")).toBe("-1 for this");
    // Word's nested labels count only with its tab after them.
    expect(stripListMarker("o boy")).toBe("o boy");
    expect(stripListMarker("A. Smith said so")).toBe("A. Smith said so");
  });

  it("reads a list copied from Word, Outlook or TextEdit (a tab after each label) as lines", () => {
    const lines = (text: string) => {
      const paste = readPastedText(text);
      return paste.kind === "lines" ? paste.lines : paste;
    };
    // Word and Outlook: a number or a bullet, then a tab.
    expect(lines("1.\tToo many meetings\r\n2.\tPairing helped\r\n")).toEqual([
      "Too many meetings",
      "Pairing helped",
    ]);
    expect(lines("•\tFix CI\n•\tUpdate docs")).toEqual(["Fix CI", "Update docs"]);
    expect(lines("·\tFix CI\n·\tUpdate docs")).toEqual(["Fix CI", "Update docs"]);
    // Word's nested levels: "o" and "§" bullets, letters and roman numerals.
    expect(lines("·\tTop\no\tUnder it\n§\tDeeper\n1.\tOne\na.\tOne a\nii.\tOne a ii")).toEqual([
      "Top",
      "Under it",
      "Deeper",
      "One",
      "One a",
      "One a ii",
    ]);
    // Word's other library bullets come out as their Wingdings codes: the
    // check mark "ü", the arrow "Ø", the diamond "v".
    expect(lines("ü\tFix CI\r\nü\tUpdate docs\r\n")).toEqual(["Fix CI", "Update docs"]);
    expect(lines("Ø\tFix CI\nØ\tUpdate docs")).toEqual(["Fix CI", "Update docs"]);
    expect(lines("v\tFix CI\nv\tUpdate docs")).toEqual(["Fix CI", "Update docs"]);
    // Any other one-symbol bullet, as a custom bullet or another app has it.
    expect(lines("➢\tFix CI\n✓\tUpdate docs\n¨\tShip")).toEqual(["Fix CI", "Update docs", "Ship"]);
    // Multilevel numbering, and letters or numerals in parentheses.
    expect(lines("1.\tGoals\n1.1.\tShip login\n1.2.1.\tFix CI")).toEqual([
      "Goals",
      "Ship login",
      "Fix CI",
    ]);
    expect(lines("(a)\tOne\n(b)\tTwo\n(ii)\tTwo ii")).toEqual(["One", "Two", "Two ii"]);
    // TextEdit and Pages: a tab before the bullet too.
    expect(lines("\t•\tFix CI\n\t•\tUpdate docs")).toEqual(["Fix CI", "Update docs"]);
    // Markdown with commas in it is a list too, not a table of "- a".
    expect(lines("- Login, fast\n- Signup,slow")).toEqual(["Login, fast", "Signup,slow"]);
  });

  it("makes one line one sticky, a tab or a comma in it included", () => {
    expect(readPastedText("Ship it, then rest")).toEqual({
      kind: "lines",
      lines: ["Ship it, then rest"],
      dropped: 0,
    });
    expect(readPastedText("Name\tPoints")).toMatchObject({ kind: "lines" });
  });

  it("caps a long list at 100 lines and says how many were left out", () => {
    const text = Array.from({ length: 130 }, (_, i) => `Idea ${i + 1}`).join("\n");
    const paste = readPastedText(text);
    expect(PASTE_LINES_MAX).toBe(100);
    expect(paste).toMatchObject({ kind: "lines", dropped: 30 });
    if (paste.kind !== "lines") throw new Error("lines");
    expect(paste.lines).toHaveLength(100);
    expect(paste.lines[99]).toBe("Idea 100");
  });

  it("reads a spreadsheet's copy (tabs) as a table", () => {
    expect(readPastedText("Story\tPoints\nLogin\t3\nSignup, fast\t5\n")).toEqual({
      kind: "table",
      rows: [
        ["Story", "Points"],
        ["Login", "3"],
        ["Signup, fast", "5"],
      ],
      dropped: 0,
    });
    // A "#" column's header looks like a heading's marker; its numbers don't.
    expect(readPastedText("#\tStory\n1\tLogin\n2\tSignup").kind).toBe("table");
    // Nor does a column of decimals look like multilevel numbering.
    expect(readPastedText("3.5\tLogin\n2.5\tSignup").kind).toBe("table");
  });

  it("reads comma-separated rows as a table, quotes and all", () => {
    expect(readPastedText('Name,Owner\n"Smith, J",Ana\nRisk,Bo')).toMatchObject({
      kind: "table",
      rows: [
        ["Name", "Owner"],
        ["Smith, J", "Ana"],
        ["Risk", "Bo"],
      ],
    });
  });

  it("needs 2 rows and 2 columns, every row as wide as the first", () => {
    // Ragged: a list where only some lines have a comma.
    expect(readPastedText("a,b\nc\nd,e").kind).toBe("lines");
    // An outline indented by tabs has one column with anything in it.
    expect(readPastedText("\tShip v2\n\tHire").kind).toBe("lines");
  });

  it("reads commas that each start a phrase as sentences, not cells", () => {
    expect(readPastedText("Standups ran long, again\nDeploys failed, twice").kind).toBe("lines");
  });

  it("reads a comma inside a number as part of it, not a cell's end", () => {
    // Thousands separators.
    expect(readPastedText("Velocity: 1,200 points\nBugs closed: 3,450")).toEqual({
      kind: "lines",
      lines: ["Velocity: 1,200 points", "Bugs closed: 3,450"],
      dropped: 0,
    });
    expect(readPastedText("Closed 1,024 tickets\nOpened 2,048 tickets").kind).toBe("lines");
    expect(readPastedText("1,200 signups\n3,400 visits").kind).toBe("lines");
    expect(readPastedText("Reach 1,250,000\nSpend 3,400,500").kind).toBe("lines");
    // A decimal comma in a line of words.
    expect(readPastedText("Velocity 32,5\nFocus 40,0").kind).toBe("lines");
    // A number's comma and a sentence's in the same lines.
    expect(
      readPastedText("Closed 1,024 tickets, mostly bugs\nOpened 2,048 tickets, mostly features")
    ).toEqual({
      kind: "lines",
      lines: ["Closed 1,024 tickets, mostly bugs", "Opened 2,048 tickets, mostly features"],
      dropped: 0,
    });
    expect(readPastedText("Velocity 32,5, up from 30\nFocus 40,0, flat").kind).toBe("lines");
    // One comma that's neither is a cell's end: still a table.
    expect(readPastedText("Login, 3,Ana\nSignup, 5,Bo").kind).toBe("table");
    // Numbers that are cells stay a table: a CSV of numbers, quoted ones.
    expect(readPastedText("10,20\n30,40").kind).toBe("table");
    // A header's words never make the number rows' commas decimal ones.
    expect(readPastedText("Sprint, Points\n1,32\n2,40").kind).toBe("table");
    expect(readPastedText("Year, Revenue\n2023,1200\n2024,1500").kind).toBe("table");
    expect(readPastedText('"1,200","3,400"\n"5,600","7,800"')).toMatchObject({
      kind: "table",
      rows: [
        ["1,200", "3,400"],
        ["5,600", "7,800"],
      ],
    });
  });

  it("reads a lone link as a link, and a list of links as lines", () => {
    expect(readPastedText("  https://example.com/a?b=1  ")).toEqual({
      kind: "url",
      url: "https://example.com/a?b=1",
    });
    expect(readPastedText("https://a.example\nhttps://b.example").kind).toBe("lines");
    expect(readPastedText("javascript:alert(1)").kind).toBe("lines");
    expect(readPastedText("see https://example.com").kind).toBe("lines");
  });

  it("reads nothing in blank text", () => {
    expect(readPastedText("  \n\t\n")).toEqual({ kind: "none" });
    expect(readPastedText("")).toEqual({ kind: "none" });
  });

  it("knows the embeddable hosts", () => {
    expect(embedKindOf("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("youtube");
    expect(embedKindOf("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(embedKindOf("https://www.loom.com/share/abc")).toBe("loom");
    expect(embedKindOf("https://figma.com/file/abc")).toBe("figma");
    expect(embedKindOf("https://github.com/x/y")).toBeNull();
  });

  it("escapes a line the sticky or its editor would read as markup", () => {
    expect(stickyContent("Ship it")).toBe("Ship it");
    expect(stickyContent("<b>bold</b> & co")).toBe("<p>&lt;b&gt;bold&lt;/b&gt; &amp; co</p>");
    // A tag mid-line shows as text, but the editor (which reads its text as
    // HTML) would drop it: escaped too, as are entities.
    expect(stickyContent("Replace <div> wrapper with <section>")).toBe(
      "<p>Replace &lt;div&gt; wrapper with &lt;section&gt;</p>"
    );
    expect(stickyContent("R&amp;D")).toBe("<p>R&amp;amp;D</p>");
  });
});

describe("csv-to-table", () => {
  it("splits on tabs when the first line has one, on commas otherwise", () => {
    expect(tableDelimiter("a\tb, c\n1\t2")).toBe("\t");
    expect(tableDelimiter("\n\na,b\n1\t2")).toBe(",");
    expect(parseCsv("Story\tPoints\nLogin\t3")).toEqual([
      ["Story", "Points"],
      ["Login", "3"],
    ]);
    expect(parseCsv("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("what the canvas makes of it", () => {
  const ctx = { boardId: "b1", z: 10, author: { id: "me", name: "Me" } };
  const style = { color: "#bbf7d0", fontSize: 28 };

  it("makes stickies in the remembered style, a √n grid 16 px apart centred on the point", () => {
    const paste = readPastedText("one\ntwo\nthree\nfour\nfive");
    expect(pastedCount(paste)).toBe(5);
    const made = objectsFromPaste(paste, { x: 1000, y: 500 }, ctx, style)!;
    expect(made.label).toBe("Added 5 stickies");
    expect(made.objects.map((o) => o.type)).toEqual(Array(5).fill("sticky"));
    const { w, h } = STICKY_DEFAULT;
    // 3 columns, 2 rows: 3w + 32 wide, 2h + 16 tall, centred on the point.
    const left = 1000 - (3 * w + 32) / 2;
    const top = 500 - (2 * h + 16) / 2;
    expect(made.objects.map((o) => [o.x, o.y])).toEqual([
      [left, top],
      [left + w + 16, top],
      [left + 2 * (w + 16), top],
      [left, top + h + 16],
      [left + w + 16, top + h + 16],
    ]);
    for (const [i, o] of Array.from(made.objects.entries())) {
      expect(o).toMatchObject({
        content: ["one", "two", "three", "four", "five"][i],
        color: "#bbf7d0",
        fontSize: 28,
        createdBy: "me",
        createdByName: "Me",
        z: 10 + i,
        version: 1,
        boardId: "b1",
      });
      expect(isValidObject(o)).toBe(true);
    }
    expect(new Set(made.objects.map((o) => o.id)).size).toBe(5);
  });

  it("says when a list was cut short", () => {
    const text = Array.from({ length: 101 }, (_, i) => `n${i}`).join("\n");
    const made = objectsFromPaste(readPastedText(text), { x: 0, y: 0 }, ctx, style)!;
    expect(made.label).toBe("Added 100 stickies, the first 100 of 101 lines");
  });

  it("makes a table centred on the point, the paster's", () => {
    const made = objectsFromPaste(
      readPastedText("Story\tPoints\nLogin\t3"),
      { x: 0, y: 0 },
      ctx,
      style
    )!;
    const [table] = made.objects;
    expect(made.label).toBe("Added a table");
    expect(table).toMatchObject({
      type: "table",
      rows: [
        ["Story", "Points"],
        ["Login", "3"],
      ],
      headerRow: true,
      createdBy: "me",
      z: 10,
    });
    expect(table.x + table.w / 2).toBe(0);
    expect(table.y + table.h / 2).toBe(0);
    expect(isValidObject(table)).toBe(true);
  });

  it("makes an embed of a link it can show, and a card of any other", () => {
    const video = objectsFromPaste(
      readPastedText("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
      { x: 0, y: 0 },
      ctx,
      style
    )!;
    expect(video.label).toBe("Added a YouTube embed");
    expect(video.objects[0]).toMatchObject({
      type: "embed",
      kind: "youtube",
      src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      createdBy: "me",
    });
    expect(isValidObject(video.objects[0])).toBe(true);

    // A YouTube link that isn't a video can't be shown: a card.
    const channel = objectsFromPaste(
      readPastedText("https://www.youtube.com/@agile"),
      { x: 0, y: 0 },
      ctx,
      style
    )!;
    expect(channel.objects[0].type).toBe("card");

    const link = objectsFromPaste(
      readPastedText("https://www.jira.example.com/browse/AT-12"),
      { x: 0, y: 0 },
      ctx,
      style
    )!;
    expect(link.label).toBe("Added a link card");
    expect(link.objects[0]).toMatchObject({
      type: "card",
      title: "jira.example.com",
      description: "https://www.jira.example.com/browse/AT-12",
      createdBy: "me",
    });
    expect(isValidObject(link.objects[0])).toBe(true);
  });

  it("makes nothing of blank text", () => {
    expect(objectsFromPaste(readPastedText(" \n "), { x: 0, y: 0 }, ctx, style)).toBeNull();
  });
});
