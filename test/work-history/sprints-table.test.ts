import { describe, expect, it } from "vitest";
import { pastSprintRecords, readPastSprints } from "@/lib/work-history/sprints-table";
import { predictability, velocity } from "@/lib/sprints/metrics";

const base = {
  now: new Date(2026, 11, 23, 10),
  today: "2026-12-23",
  lengthDays: 14,
  existing: [],
};
const ids = () => {
  let n = 0;
  return () => `sprint_${++n}`;
};

describe("readPastSprints", () => {
  it("reads a spreadsheet paste and fills velocity and say/do from it", () => {
    const read = readPastSprints(
      [
        "Sprint\tStart\tEnd\tCommitted\tCompleted",
        "Sprint 1\t2026-11-02\t2026-11-13\t20\t18",
        "Sprint 2\t2026-11-16\t2026-11-27\t20\t25",
        "Sprint 3\t2026-11-30\t2026-12-11\t24\t20,5",
      ].join("\n"),
      base
    );
    expect(read.rows.every((r) => !r.error && r.status === "completed")).toBe(true);
    const sprints = pastSprintRecords(read, ids());
    expect(velocity(sprints)).toMatchObject({ count: 3, average: 21.2 });
    expect(predictability(sprints).count).toBe(3);
  });

  it("gives a velocity chart's undated table back-to-back dates, newest row first or last", () => {
    const newestFirst =
      "Sprint,Commitment,Completed\nSprint 3,24,20\nSprint 2,20,25\nSprint 1,20,18";
    const oldestFirst =
      "Sprint,Commitment,Completed\nSprint 1,20,18\nSprint 2,20,25\nSprint 3,24,20";
    for (const text of [newestFirst, oldestFirst]) {
      const read = readPastSprints(text, { ...base, lastDay: "2026-12-13" });
      const dates = Object.fromEntries(read.rows.map((r) => [r.name, [r.start, r.end]]));
      expect(dates).toEqual({
        "Sprint 1": ["2026-11-02", "2026-11-15"],
        "Sprint 2": ["2026-11-16", "2026-11-29"],
        "Sprint 3": ["2026-11-30", "2026-12-13"],
      });
    }
  });

  const table = (...rows: [string, number][]) =>
    ["Sprint,Completed", ...rows.map(([name, done]) => `${name},${done}`)].join("\n");
  const YEARS: [string, number][] = [
    ["2026 S22", 10],
    ["2026 S23", 12],
    ["2026 S24", 14],
    ["2026 S25", 20],
    ["2026 S26", 22],
    ["2027 S1", 24],
  ];
  it.each([
    ["numbers that start again in a new year", YEARS, "2027 S1"],
    [
      "a quarter after the number",
      [
        ["Sprint 10 Q4", 10],
        ["Sprint 11 Q4", 20],
        ["Sprint 12 Q4", 30],
      ],
      "Sprint 12 Q4",
    ],
    [
      "dates in the name",
      [
        ["PAY Sprint 10 (9-22 Nov)", 10],
        ["PAY Sprint 11 (23 Nov-6 Dec)", 20],
        ["PAY Sprint 12 (7-20 Dec)", 30],
      ],
      "PAY Sprint 12 (7-20 Dec)",
    ],
    [
      "a new PI",
      [
        ["PI 26.4.5", 10],
        ["PI 26.4.6", 20],
        ["PI 27.1.1", 30],
      ],
      "PI 27.1.1",
    ],
  ] as [string, [string, number][], string][])(
    "puts the latest sprint last with %s, whichever way the table runs",
    (_, rows, latest) => {
      for (const order of [rows, [...rows].reverse()]) {
        const read = readPastSprints(table(...order), {
          ...base,
          today: "2027-01-05",
          now: new Date(2027, 0, 5, 10),
          lastDay: "2027-01-03",
        });
        expect(read.rows.find((r) => r.name === latest)?.end).toBe("2027-01-03");
        const last3 = rows.slice(-3).reduce((n, [, done]) => n + done, 0) / 3;
        expect(velocity(pastSprintRecords(read, ids())).average).toBeCloseTo(last3, 5);
      }
    }
  );

  it("takes the person's word for which end is the latest", () => {
    // Names that say nothing: the last row is taken for the latest until told otherwise.
    const text = table(["Apollo", 10], ["Borealis", 20]);
    const read = (newestFirst?: boolean) =>
      readPastSprints(text, { ...base, lastDay: "2026-12-13", newestFirst });
    expect(read().ends).toEqual(["Apollo", "Borealis"]);
    expect(read().rows.map((r) => r.end)).toEqual(["2026-11-29", "2026-12-13"]);
    expect(read(true).rows.map((r) => r.end)).toEqual(["2026-12-13", "2026-11-29"]);
  });

  it("says how many rows need a last day before they can be dated", () => {
    const read = readPastSprints("Sprint,Completed\nSprint 1,18", base);
    expect(read.undated).toBe(1);
    expect(pastSprintRecords(read, ids())).toEqual([]);
  });

  it("reads rows with no header", () => {
    const read = readPastSprints("Sprint 1, 2026-11-02, 2026-11-13, 20, 18", base);
    expect(read.rows[0]).toMatchObject({ name: "Sprint 1", committed: 20, completed: 18 });
    expect(readPastSprints("Sprint 1, 18", base).rows[0]).toMatchObject({ completed: 18 });
  });

  it.each([
    ["a tab and a decimal comma", "Sprint 1\t20,5", 20.5],
    ["a semicolon and a decimal comma", "Sprint 1;20,5", 20.5],
    ["a comma for thousands", "Sprint 1\t1,200 pts", 1200],
    ["Arabic digits", "Sprint 1\t٣٤", 34],
    ["an Arabic comma between them", "Sprint 1، ٣٤", 34],
    ["an Arabic comma and a decimal one", "Sprint 1، 20,5", 20.5],
    ["Arabic semicolons and decimal commas", "Sprint 1؛ ٢٢،٥؛ ٢٠،٥", 20.5],
    ["Arabic semicolons and Latin decimal commas", "Sprint 1؛ 22,5؛ 20,5", 20.5],
  ])("reads one row with no header, parted by %s", (_, text, points) => {
    const { rows } = readPastSprints(text, base);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Sprint 1", completed: points });
    expect(rows[0].error).toBeUndefined();
  });

  it("reads a table typed on an Arabic keyboard, dates included", () => {
    const { rows } = readPastSprints(
      "Sprint 1، ٢٠٢٦-١١-٠٢، ٢٠٢٦-١١-١٣، ٢٠، ١٨\nSprint 2، ٢٠٢٦-١١-١٦، ٢٠٢٦-١١-٢٧، ٢٠، ٢٥",
      base
    );
    expect(rows).toMatchObject([
      { name: "Sprint 1", start: "2026-11-02", end: "2026-11-13", committed: 20, completed: 18 },
      { name: "Sprint 2", start: "2026-11-16", end: "2026-11-27", committed: 20, completed: 25 },
    ]);
  });

  it("keeps a comma table whole when a name holds a semicolon, a tab or a comma", () => {
    const one = (text: string) => {
      const { name, committed, completed } = readPastSprints(text, base).rows[0];
      return [name, committed, completed];
    };
    expect(one("Release 3; Sprint 41,2026-11-02,2026-11-15,30,27")).toEqual([
      "Release 3; Sprint 41",
      30,
      27,
    ]);
    expect(one("1.\tSprint 1, 20, 18")).toEqual(["1. Sprint 1", 20, 18]);
    expect(one("Sprint 1, Q4;21,5;20,5")).toEqual(["Sprint 1, Q4", 21.5, 20.5]);
    expect(one("الفريق، أ,20,18")).toEqual(["الفريق، أ", 20, 18]);
  });

  it("takes a comma for the point in a file parted by semicolons, whatever follows it", () => {
    const { rows } = readPastSprints("Sprint;Committed;Completed\nS1;20,125;18,5", base);
    expect(rows[0]).toMatchObject({ completed: 18.5 });
    expect(rows[0].committed).toBeUndefined();
    expect(rows[0].error).toBe("“20,125” isn't a number of points");
  });

  it("finds the newest sprint first by numbers in Arabic digits too", () => {
    const read = readPastSprints("سبرنت ٤٢، ٣٠، ٢٧\nسبرنت ٤١، ٢٨، ٢٥\nسبرنت ٤٠، ٢٥، ٢٥", {
      ...base,
      lastDay: "2026-12-13",
    });
    expect(read.newestFirst).toBe(true);
    expect(read.rows.map((r) => r.end)).toEqual(["2026-12-13", "2026-11-29", "2026-11-15"]);
  });

  it("asks when the dates read both ways, and settles them when one row says", () => {
    const text = "Sprint,Start,End,Completed\nS1,01/02/2026,05/02/2026,9";
    const read = readPastSprints(text, base);
    expect([read.orderFound, read.orderExample]).toEqual(["ambiguous", "01/02/2026"]);
    expect(readPastSprints(text, { ...base, order: "mdy" }).rows[0].start).toBe("2026-01-02");
    expect(readPastSprints(`${text}\nS2,02/02/2026,15/02/2026,9`, base).orderFound).toBe("dmy");
  });

  it("refuses rows it can't trust, by name, and leaves sprints already here alone", () => {
    const read = readPastSprints(
      [
        "Sprint,Start,End,Committed,Completed",
        "S1,2026-11-13,2026-11-02,20,18",
        "S2,2026-11-16,2026-11-27,20,lots",
        "S3,2026-11-30,2026-12-11,20,18",
        "s3,2026-11-30,2026-12-11,20,18",
        "Here,2026-10-01,2026-10-14,20,18",
      ].join("\n"),
      { ...base, existing: [{ name: "here" }] }
    );
    expect(read.rows.map((r) => r.error)).toEqual([
      "it ends before it starts",
      "“lots” isn't a number of points",
      undefined,
      "an earlier row has the same name",
      undefined,
    ]);
    expect(pastSprintRecords(read, ids()).map((s) => s.name)).toEqual(["S3"]);
  });

  it("keeps a missing commitment unknown and a running sprint open", () => {
    const read = readPastSprints(
      "Sprint,Start,End,Completed\nS1,2026-11-30,2026-12-11,18\nS2,2026-12-14,2026-12-27,6",
      base
    );
    const [s1, s2] = pastSprintRecords(read, ids());
    expect(s1).toMatchObject({ pointsPlanned: 0, pointsCompleted: 18, status: "completed" });
    expect(s2.status).toBe("active");
    expect(s2.pointsCompleted).toBeUndefined();
    expect(predictability([s1, s2]).count).toBe(0);
  });

  it("explains a table with no points", () => {
    expect(readPastSprints("Sprint,Start,End\nS1,2026-11-02,2026-11-13", base).problem).toMatch(
      /No column of points/
    );
  });
});
