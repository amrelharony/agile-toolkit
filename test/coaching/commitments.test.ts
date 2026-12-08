/**
 * lib/coaching/commitments.ts, the 1:1 Meeting Tracker's "From coaching":
 * the action items of open sessions with the 1:1's report, matched by
 * member id when both sides have one, else by name; examples, sessions
 * about your own situation, done sessions and other steps left out; an
 * action already on the agenda (as Add to agenda would write it, cut to
 * the cap) not offered again; earliest due first.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  agendaTextOf,
  openCommitmentsFor,
  sessionIsWith,
  type CommitmentMeeting,
} from "@/lib/coaching/commitments";
import type { CoachingSession } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";
const MAX = 200;

const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "Moving into the PO role",
  self: false,
  who: "Sam Lee",
  date: "2026-11-20",
  sections: {
    goal: [{ id: "g1", text: "Feel ready to own the backlog" }],
    will: [
      { id: "w1", text: "Shadow the PO at refinement", due: "2026-12-04" },
      { id: "w2", text: "Read the Product Goal section" },
    ],
  },
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const meeting = (over: Partial<CommitmentMeeting> = {}): CommitmentMeeting => ({
  report: "Sam Lee",
  agenda: [],
  ...over,
});

const texts = (sessions: unknown, m: CommitmentMeeting) =>
  openCommitmentsFor(sessions, m, MAX).map((c) => c.text);

describe("which sessions count", () => {
  it("takes the action step of an open session with the report, by name in any case", () => {
    const got = openCommitmentsFor([session()], meeting({ report: "  sam lee " }), MAX);
    expect(got).toEqual([
      {
        sessionId: "csession_1",
        itemId: "w1",
        text: "Shadow the PO at refinement",
        agendaText: "Shadow the PO at refinement",
        due: "2026-12-04",
        title: "Moving into the PO role",
      },
      {
        sessionId: "csession_1",
        itemId: "w2",
        text: "Read the Product Goal section",
        agendaText: "Read the Product Goal section",
        title: "Moving into the PO role",
      },
    ]);
  });

  it("matches by member id when both sides have one, and by name otherwise", () => {
    const byId = session({ who: "Sam", whoMemberId: "m1" });
    expect(sessionIsWith(byId, meeting({ report: "Samantha Lee", reportMemberId: "m1" }))).toBe(
      true
    );
    // Same name, another member: the ids decide.
    expect(sessionIsWith(session({ whoMemberId: "m2" }), meeting({ reportMemberId: "m1" }))).toBe(
      false
    );
    // Only one side has an id: the names decide.
    expect(sessionIsWith(session({ whoMemberId: "m2" }), meeting())).toBe(true);
    expect(sessionIsWith(session(), meeting({ reportMemberId: "m1" }))).toBe(true);
    expect(sessionIsWith(session({ who: "Alex" }), meeting())).toBe(false);
    expect(sessionIsWith(session({ who: undefined }), meeting({ report: "" }))).toBe(false);
  });

  it("leaves out examples, your own sessions and done sessions", () => {
    expect(texts([session({ id: exampleId("noor") })], meeting())).toEqual([]);
    expect(texts([session({ self: true, who: undefined })], meeting())).toEqual([]);
    expect(texts([session({ status: "done", doneAt: AT })], meeting())).toEqual([]);
  });

  it("takes each model's own action step, and nothing from the other steps", () => {
    const oskar = session({
      id: "csession_2",
      model: "oskar",
      sections: {
        outcome: [{ id: "o1", text: "Calmer sprints" }],
        action: [{ id: "a1", text: "Ask for one quiet hour" }],
      },
    });
    const clean = session({
      id: "csession_3",
      model: "clean",
      sections: {
        explore: [{ id: "e1", text: "Like a fog" }],
        next: [{ id: "n1", text: "Write down the fog days" }],
      },
    });
    expect(texts([oskar, clean], meeting())).toEqual([
      "Ask for one quiet hour",
      "Write down the fog days",
    ]);
  });

  it("reads stored rows through the rows reader, dropping a row it can't use", () => {
    expect(texts([{ id: "x" }, null, "junk", session()], meeting())).toHaveLength(2);
    expect(texts("not a list", meeting())).toEqual([]);
  });
});

describe("what's already on the agenda", () => {
  it("leaves out an action the agenda holds, ignoring case and spaces", () => {
    const m = meeting({ agenda: [{ text: "shadow the  PO at refinement " }] });
    expect(texts([session()], m)).toEqual(["Read the Product Goal section"]);
  });

  it("offers a 300-character action once, then not after it was added cut to 200", () => {
    const long = `${"Pair with the PO on the backlog ".repeat(10)}`.trim();
    expect(long.length).toBeGreaterThan(300);
    const s = session({ sections: { will: [{ id: "w1", text: long }] } });
    const [offered] = openCommitmentsFor([s], meeting(), MAX);
    expect(offered.agendaText.length).toBeLessThanOrEqual(MAX);
    expect(offered.agendaText).toBe(agendaTextOf(long, MAX));
    // The 1:1 adds the cut text; the action isn't offered again.
    expect(texts([s], meeting({ agenda: [{ text: offered.agendaText }] }))).toEqual([]);
  });

  it("writes one line, cut without splitting a character", () => {
    expect(agendaTextOf("Ask\n\nthe   team", 200)).toBe("Ask the team");
    expect(agendaTextOf(`${"a".repeat(9)}😀b`, 10)).toBe("a".repeat(9));
  });

  it("offers two actions that would read the same on the agenda once", () => {
    const a = session({ sections: { will: [{ id: "w1", text: "Book a pairing day" }] } });
    const b = session({
      id: "csession_9",
      sections: { will: [{ id: "w9", text: "book a  pairing day" }] },
    });
    expect(texts([a, b], meeting())).toEqual(["Book a pairing day"]);
  });
});

describe("the order", () => {
  it("puts the earliest due first, undated last, then the older session first", () => {
    const older = session({
      id: "csession_old",
      date: "2026-10-01",
      sections: {
        will: [
          { id: "o1", text: "Undated, older" },
          { id: "o2", text: "Due late", due: "2026-12-20" },
        ],
      },
    });
    const newer = session({
      id: "csession_new",
      date: "2026-11-25",
      sections: {
        will: [
          { id: "n1", text: "Undated, newer" },
          { id: "n2", text: "Due soon", due: "2026-12-01" },
        ],
      },
    });
    expect(texts([newer, older], meeting())).toEqual([
      "Due soon",
      "Due late",
      "Undated, older",
      "Undated, newer",
    ]);
  });
});

describe("the 1:1 page stays light", () => {
  it("never loads the talk models or the sectioned kit", () => {
    const src = readFileSync(path.join(__dirname, "../../src/lib/coaching/commitments.ts"), "utf8");
    const imports = Array.from(src.matchAll(/from "([^"]+)"/g), (m) => m[1]);
    expect(imports.sort()).toEqual([
      "./rows",
      "@/lib/stores/workspace-types",
      "@/lib/team/names",
      "@/lib/utils/cut-text",
      "@/lib/utils/example-id",
    ]);
  });
});
