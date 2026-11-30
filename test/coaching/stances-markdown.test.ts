/**
 * Coaching Studio's stances export (`stancesToMarkdown`) compares as the
 * Stances tab does: once a reading is the person's own, the example's
 * readings leave the You, Team and Change columns (`comparedReadings`),
 * while the Readings list keeps every reading. The change is the stance's
 * share moving, so it reads in % beside the % columns.
 */

import { describe, expect, it } from "vitest";
import { stancesToMarkdown } from "@/app/(tools)/coaching-studio/markdown";
import { STANCES } from "@/lib/coaching/stances";
import type { StanceReading } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const reading = (over: Partial<StanceReading>): StanceReading => ({
  id: "stance_1",
  date: "2026-11-20",
  source: "self",
  points: {},
  createdAt: "2026-11-20T09:00:00.000Z",
  ...over,
});

const name = (id: string) => STANCES.find((s) => s.id === id)!.name;
const row = (md: string, id: string) =>
  md.split("\n").find((l) => l.startsWith(`| ${name(id)} |`) || l.startsWith(`| ${name(id)} (`));

describe("the stances export", () => {
  const exSelf = reading({
    id: exampleId("stances-earlier"),
    date: "2026-11-01",
    points: { coach: 20 },
  });
  const exTeam = reading({
    id: exampleId("stances-team"),
    date: "2026-11-10",
    source: "team",
    points: { facilitator: 20 },
    answers: 6,
  });

  it("leaves the example's readings out of the table once a reading is real", () => {
    const mine = reading({ id: "stance_mine", date: "2026-11-30", points: { mentor: 20 } });
    const md = stancesToMarkdown([exSelf, exTeam, mine]);
    expect(row(md, "mentor")).toBe(`| ${name("mentor")} | 100% | – | – |`);
    // The example's self reading is neither "You" nor the reading before.
    expect(row(md, "coach")).toBe(`| ${name("coach")} | 0% | – | – |`);
    // Its team round isn't "Team (latest)" beside a real reading.
    expect(row(md, "facilitator")).toBe(`| ${name("facilitator")} | 0% | – | – |`);
    // The list still names every reading.
    expect(md).toContain("- 30 Nov 2026: You");
    expect(md).toContain("- 10 Nov 2026: Team, 6 answers");
    expect(md).toContain("- 1 Nov 2026: You");
  });

  it("compares the example's readings with each other while they are all there is", () => {
    const md = stancesToMarkdown([exSelf, exTeam]);
    expect(row(md, "coach")).toBe(`| ${name("coach")} | 100% | 0% | – |`);
    expect(row(md, "facilitator")).toBe(`| ${name("facilitator")} | 0% | 100% | – |`);
  });

  it("writes the change since the reading before as a share in %", () => {
    const before = reading({
      id: "stance_a",
      date: "2026-11-01",
      points: { coach: 10, mentor: 10 },
    });
    const latest = reading({
      id: "stance_b",
      date: "2026-11-30",
      points: { coach: 15, mentor: 5 },
    });
    const md = stancesToMarkdown([before, latest]);
    expect(row(md, "coach")).toBe(`| ${name("coach")} | 75% | – | +25% |`);
    expect(row(md, "mentor")).toBe(`| ${name("mentor")} | 25% | – | -25% |`);
  });
});
