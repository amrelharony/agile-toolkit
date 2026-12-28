import { describe, expect, it } from "vitest";
import {
  countsTwice,
  HISTORY_MAX_CHARS,
  HISTORY_MAX_ROWS,
  readWorkHistory,
  wordKey,
} from "@/lib/work-history/read";

const now = new Date(2026, 11, 23, 10);

const JIRA_HEAD =
  "Issue Type,Issue key,Summary,Status,Status Category,Status Category Changed,Resolution,Created,Resolved,Custom field (Story Points),Assignee,Sprint,Sprint,Custom field (Start date)";
const jira = (...rows: string[]) => readWorkHistory([JIRA_HEAD, ...rows].join("\n"), { now });
const day = (iso?: string) => {
  if (!iso) return undefined;
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("readWorkHistory: Jira", () => {
  it("reads a finished story without inventing a cycle time from its creation", () => {
    const r = jira(
      "Story,PAY-1,Card payments,Done,Done,12/Nov/26 4:00 PM,Done,01/Nov/26 9:00 AM,12/Nov/26 4:00 PM,5,Sam Lee,Sprint 1,Sprint 2,03/Nov/26"
    );
    expect(r.tracker).toBe("jira");
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({
      key: "PAY-1",
      state: "done",
      points: 5,
      owner: "Sam Lee",
      workType: "feature",
      sprints: ["Sprint 1", "Sprint 2"],
    });
    expect(day(r.items[0].doneAt)).toBe("2026-11-12");
    expect(r.items[0].startedAt).toBeUndefined();
    // The planned start is named, so the page can say why it isn't used.
    expect(r.plannedStart).toBe("Custom field (Start date)");
  });

  it("dates a Done item by its category change when Resolved is blank", () => {
    const r = jira(
      "Bug,PAY-2,Refund,Done,Done,13/Nov/26 4:00 PM,,02/Nov/26 9:00 AM,,2,,Sprint 2,,"
    );
    expect(day(r.items[0].doneAt)).toBe("2026-11-13");
    expect(r.items[0].workType).toBe("defect");
    expect(r.datedByCategory).toBe(1);
  });

  it("dates the start of an item in progress by its category change", () => {
    const r = jira(
      "Story,PAY-4,Wallet,In Review,In Progress,18/Dec/26 10:00 AM,,02/Dec/26 9:00 AM,,8,,Sprint 3,,"
    );
    expect(r.items[0].state).toBe("active");
    expect(day(r.items[0].startedAt)).toBe("2026-12-18");
  });

  it.each(["Won't Do", "Duplicate", "Cannot Reproduce", "Declined"])(
    "sets work closed as %s apart: it was never delivered",
    (resolution) => {
      const r = jira(
        `Story,PAY-3,Old,Closed,Done,13/Nov/26 4:00 PM,${resolution},02/Nov/26 9:00 AM,13/Nov/26 4:00 PM,3,,,,`
      );
      expect(r.items[0].state).toBe("dropped");
    }
  );

  it("refuses a repeated key, naming the first line", () => {
    const row =
      "Story,PAY-1,Card,Done,Done,12/Nov/26 4:00 PM,Done,01/Nov/26 9:00 AM,12/Nov/26 4:00 PM,5,,,,";
    const r = jira(row, row);
    expect(r.items).toHaveLength(1);
    expect(r.errors).toEqual([{ line: 3, reason: "PAY-1 is already on line 2" }]);
  });

  it("refuses a finish that hasn't come and a date it can't read", () => {
    const r = jira(
      "Story,PAY-1,Later,Done,Done,,Done,01/Nov/26 9:00 AM,12/Nov/27 4:00 PM,5,,,,",
      "Story,PAY-2,Odd,Done,Done,,Done,01/Nov/26 9:00 AM,sometime,5,,,,"
    );
    expect(r.items).toHaveLength(0);
    expect(r.errors.map((e) => e.line)).toEqual([2, 3]);
  });
});

describe("readWorkHistory: words it doesn't know", () => {
  const GERMAN = [
    "Vorgangstyp,Vorgangsschlüssel,Zusammenfassung,Status,Statuskategorie,Lösung,Erstellt,Erledigt,Story Points,Sprint",
    "Story,PAY-1,Karte,Fertig,Fertig,Fertig,2026-11-01,2026-11-12,5,Sprint 1",
    "Story,PAY-2,Rückzahlung,Fertig,Fertig,Fertig,2026-11-01,2026-11-13,3,Sprint 1",
    "Story,PAY-3,Alt,Fertig,Fertig,Wird nicht erledigt,2026-11-01,2026-11-13,8,Sprint 1",
    "Story,PAY-4,Doppelt,Fertig,Fertig,Duplikat,2026-11-01,2026-11-13,8,Sprint 1",
    "Story,PAY-5,Später,Zu erledigen,Zu erledigen,,2026-11-01,,5,",
    "Unteraufgabe,PAY-6,Teil,Fertig,Fertig,Fertig,2026-11-01,2026-11-12,1,Sprint 1",
  ].join("\n");
  const COLUMNS = {
    type: 0,
    key: 1,
    title: 2,
    status: 3,
    category: 4,
    resolution: 5,
    created: 6,
    done: 7,
    points: 8,
    sprint: 9,
  };

  it("asks what the statuses and resolutions of another language mean, and goes by the answer", () => {
    const first = readWorkHistory(GERMAN, { now, mapping: COLUMNS });
    // Asked for, so that work closed as "Wird nicht erledigt" isn't taken for delivered.
    expect(first.unsure).toContainEqual({
      field: "resolution",
      word: "Wird nicht erledigt",
      count: 1,
    });
    expect(first.unsure).toContainEqual({ field: "resolution", word: "Duplikat", count: 1 });
    // The untouched backlog isn't work in progress.
    expect(first.items.find((i) => i.key === "PAY-5")?.state).toBe("waiting");
    const sorted = readWorkHistory(GERMAN, {
      now,
      mapping: COLUMNS,
      words: {
        [wordKey("resolution", "Wird nicht erledigt")]: "dropped",
        [wordKey("resolution", "Duplikat")]: "dropped",
      },
    });
    const delivered = sorted.items.filter(
      (i) => i.state === "done" && !countsTwice(i.type, "jira")
    );
    expect(delivered.reduce((n, i) => n + (i.points ?? 0), 0)).toBe(8); // was 24
  });

  it.each([
    "Product Backlog",
    "Refined",
    "Ready for Sprint",
    "Icebox",
    "Idea",
    "To-do",
    "Next",
    "Later",
    "Draft",
    "Parked",
    "Something of our own",
  ])("doesn't take %s for work in progress when nothing says it started", (status) => {
    const r = readWorkHistory(
      `Issue Type,Issue key,Summary,Status,Resolution,Created,Resolved\nStory,A-1,One,${status},,2026-11-01,`,
      { now }
    );
    expect(r.items[0].state).toBe("waiting"); // was active
  });

  it.each(["In Progress", "In Review", "Testing", "Ready for QA", "Blocked"])(
    "takes %s for work in progress",
    (status) => {
      const r = readWorkHistory(
        `Issue Type,Issue key,Summary,Status,Resolution,Created,Resolved\nStory,A-1,One,${status},,2026-11-01,`,
        { now }
      );
      expect(r.items[0].state).toBe("active");
    }
  );
});

describe("readWorkHistory: sprints that share a name", () => {
  it("keeps two releases' Sprint 1 apart, each named so it can be told", () => {
    const row = (id: number, points: number, path: string, closed: string) =>
      `${id},User Story,T${id},Closed,${points},Shop\\${path},2026-08-01,2026-08-20,${closed}`;
    const r = readWorkHistory(
      [
        "ID,Work Item Type,Title,State,Story Points,Iteration Path,Created Date,Activated Date,Closed Date",
        row(1, 5, "R3\\Sprint 1", "2026-09-10"),
        row(2, 8, "R3\\Sprint 2", "2026-09-24"),
        row(3, 5, "R4\\Sprint 1", "2026-11-05"),
        row(4, 8, "R4\\Sprint 3", "2026-11-19"),
      ].join("\n"),
      { now }
    );
    expect(r.items.map((i) => i.sprints)).toEqual([
      ["R3 Sprint 1"],
      ["Sprint 2"],
      ["R4 Sprint 1"],
      ["Sprint 3"],
    ]);
    expect(r.longerNames["sprint 2"]).toBe("R3 Sprint 2");
  });

  const LINEAR =
    "ID,Team,Title,Status,Estimate,Cycle Number,Cycle Name,Cycle Start,Cycle End,Created,Started,Completed,Canceled";
  it("keeps two Linear teams' cycles apart", () => {
    const r = readWorkHistory(
      [
        LINEAR,
        "P-1,Payments,A,Done,3,12,Cycle 12,2026-11-02,2026-11-16,2026-10-20,2026-11-03,2026-11-06,",
        "S-1,Search,B,Done,8,12,Cycle 12,2026-11-09,2026-11-23,2026-10-20,2026-11-10,2026-11-13,",
      ].join("\n"),
      { now }
    );
    expect(r.items.map((i) => i.sprints[0])).toEqual(["Payments Cycle 12", "Search Cycle 12"]);
  });

  it("names a cycle by its number when nobody gave it a name", () => {
    const r = readWorkHistory(
      [
        LINEAR,
        "ENG-1,Eng,A,Done,3,12,,2026-11-02,2026-11-16,2026-10-20,2026-11-03,2026-11-06,",
        "ENG-2,Eng,B,Done,5,13,,2026-11-16,2026-11-30,2026-10-20,2026-11-17,2026-11-20,",
      ].join("\n"),
      { now }
    );
    expect(r.items.map((i) => i.sprints)).toEqual([["Cycle 12"], ["Cycle 13"]]); // was none
  });
});

describe("readWorkHistory: Linear and Azure DevOps", () => {
  it("reads Linear's own start, finish and cycle dates", () => {
    const r = readWorkHistory(
      [
        "ID,Team,Title,Status,Estimate,Assignee,Labels,Cycle Number,Cycle Name,Cycle Start,Cycle End,Created,Started,Triaged,Completed,Canceled",
        "ENG-1,Eng,Login,Done,3,Ana,Bug,12,Cycle 12,2026-11-02T00:00:00.000Z,2026-11-16T00:00:00.000Z,2026-10-20T08:00:00.000Z,2026-11-03T08:00:00.000Z,,2026-11-06T08:00:00.000Z,",
        "ENG-2,Eng,Nope,Canceled,3,,,12,,,,2026-10-20T08:00:00.000Z,,,,2026-11-06T08:00:00.000Z",
      ].join("\n"),
      { now }
    );
    expect(r.tracker).toBe("linear");
    expect(r.items[0]).toMatchObject({
      state: "done",
      startedAt: "2026-11-03T08:00:00.000Z",
      doneAt: "2026-11-06T08:00:00.000Z",
      workType: "defect",
      sprints: ["Cycle 12"],
      sprintDates: { start: "2026-11-02T00:00:00.000Z", end: "2026-11-16T00:00:00.000Z" },
    });
    expect(r.items[1].state).toBe("dropped");
  });

  it("reads Azure DevOps dates month first when the file shows it, and the sprint off its path", () => {
    const r = readWorkHistory(
      [
        "ID,Work Item Type,Title,Assigned To,State,Story Points,Iteration Path,Created Date,Activated Date,Closed Date",
        "101,User Story,Search,Sam Lee <sam@example.com>,Closed,5,Shop\\R3\\Sprint 12,10/28/2026 9:12:00 AM,11/3/2026 9:12:00 AM,11/9/2026 5:00:00 PM",
        "103,User Story,Later,,New,3,Shop,10/28/2026 9:12:00 AM,,",
      ].join("\n"),
      { now }
    );
    expect([r.tracker, r.orderFound, r.order]).toEqual(["azure", "mdy", "mdy"]);
    expect(day(r.items[0].startedAt)).toBe("2026-11-03");
    expect(day(r.items[0].doneAt)).toBe("2026-11-09");
    expect(r.items[0].sprints).toEqual(["Sprint 12"]);
    // The email address is left behind.
    expect(r.items[0].owner).toBe("Sam Lee");
    // The project's root iteration is the backlog.
    expect(r.items[1]).toMatchObject({ state: "waiting", sprints: [] });
  });

  it("counts an epic, a sub-task and an Azure task once, with the story they belong to", () => {
    expect(countsTwice("Epic", "jira")).toBe(true);
    expect(countsTwice("Sub-task", "jira")).toBe(true);
    // A Jira Task is a piece of work of its own; an Azure one is a part of a story.
    expect(countsTwice("Task", "jira")).toBe(false);
    expect(countsTwice("Task", "azure")).toBe(true);
  });
});

describe("readWorkHistory: any table, and its limits", () => {
  it("asks which way round the dates are when the file can't say", () => {
    const text = "Title,Started,Done\nA,01/02/2026,03/02/2026\nB,02/03/2026,04/03/2026";
    const r = readWorkHistory(text, { now });
    expect(r.orderFound).toBe("ambiguous");
    expect(r.orderExample).toBe("01/02/2026");
    expect(day(readWorkHistory(text, { now, order: "dmy" }).items[0].doneAt)).toBe("2026-02-03");
    expect(day(readWorkHistory(text, { now, order: "mdy" }).items[0].doneAt)).toBe("2026-03-02");
  });

  it("reads columns picked by hand", () => {
    const text = "Was,Bezeichnung,Fertig\nx,Suche,2026-11-09";
    expect(readWorkHistory(text, { now }).problem).toMatch(/a title or a done date/);
    const r = readWorkHistory(text, { now, mapping: { title: 1, done: 2 } });
    expect(r.problem).toBeNull();
    expect(r.items[0]).toMatchObject({ title: "Suche", state: "done" });
  });

  it("reads a Trello board's table, a spreadsheet's bare day numbers and 12-hour times", () => {
    const r = readWorkHistory(
      "Card Name,Started,Done\nLogin,46308,2026-10-20 9:00 AM\nSearch,46308.5,46315",
      { now }
    );
    expect(r.errors).toEqual([]);
    expect(r.items.map((i) => [i.title, day(i.startedAt), day(i.doneAt)])).toEqual([
      ["Login", "2026-10-13", "2026-10-20"],
      ["Search", "2026-10-13", "2026-10-20"],
    ]);
  });

  it("brings work in without points when its size isn't a number, and says so", () => {
    const r = readWorkHistory(
      "Title,Status,Started,Done,Size\nLogin,Done,2026-11-03,2026-11-08,M\nSearch,Done,2026-11-04,2026-11-13,L",
      { now }
    );
    expect(r.items.map((i) => [i.state, i.points])).toEqual([
      ["done", undefined],
      ["done", undefined],
    ]); // both were refused
    expect([r.sizeNotNumber, r.sizeExample]).toEqual([2, "M"]);
  });

  it("reads points as the number boxes do: 1,200 was saved as 1.2", () => {
    const r = readWorkHistory(
      'Title,Done,Points\nA,2026-11-09,"1,200"\nB,2026-11-09,"2,5"\nC,2026-11-09,٨\nD,2026-11-09,\nE,2026-11-09,-3',
      { now }
    );
    expect(r.items.map((i) => i.points)).toEqual([1200, 2.5, 8, undefined, undefined]);
    expect([r.sizeNotNumber, r.sizeExample]).toEqual([1, "-3"]);
    // Parted by semicolons, a comma is always the point: 1,125 was saved as 1125.
    const semi = readWorkHistory(
      "Title;Done;Effort\nA;13.11.2026;1,125\nB;13.11.2026;3,000\nC;13.11.2026;0,500",
      { now }
    );
    expect(semi.items.map((i) => i.points)).toEqual([1.125, 3, 0.5]);
  });

  it("leaves out a start after the finish, and says how many", () => {
    const r = readWorkHistory("Title,Started,Done\nA,2026-11-12,2026-11-09", { now });
    expect(r.items[0].startedAt).toBeUndefined();
    expect(r.startAfterDone).toBe(1);
  });

  it("caps rows and size, and says so", () => {
    const rows = Array.from({ length: HISTORY_MAX_ROWS + 5 }, (_, i) => `T${i},2026-11-09`);
    const r = readWorkHistory(["Title,Done", ...rows].join("\n"), { now });
    expect(r.items).toHaveLength(HISTORY_MAX_ROWS);
    expect(r.overCap).toBe(5);
    expect(readWorkHistory("x".repeat(HISTORY_MAX_CHARS + 1), { now }).problem).toMatch(/8 MB/);
  });

  it("has nothing to say about an empty box", () => {
    expect(readWorkHistory("  \n", { now })).toMatchObject({ items: [], problem: null });
  });
});
