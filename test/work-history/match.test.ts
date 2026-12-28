/**
 * Which stories and sprints of a file are here already. Taking one for
 * another joins two teams' numbers; missing one counts its work twice.
 */
import { describe, expect, it } from "vitest";
import {
  matchSprints,
  matchStories,
  sameDays,
  sameTeam,
  type FileSprint,
} from "@/lib/work-history/match";
import type { HistoryItem } from "@/lib/work-history/read";
import { isoDayNumber } from "@/lib/sprints/calendar";
import type { Sprint, Story } from "@/lib/stores/workspace-types";

const at = (day: string) => new Date(`${day}T16:00:00`).toISOString();
const item = (title: string, day: string, more: Partial<HistoryItem> = {}): HistoryItem => ({
  line: 2,
  key: "",
  title,
  type: "Story",
  status: "Done",
  state: "done",
  doneAt: at(day),
  sprints: [],
  ...more,
});
const story = (id: string, title: string, day: string, more: Partial<Story> = {}): Story => ({
  id,
  title,
  status: "done",
  doneAt: at(day),
  ...more,
});

describe("matchStories", () => {
  it("takes a story for one item only, though two carry its key", () => {
    const here = story("s1", "Login", "2026-11-05", { ticketKey: "PAY-12" });
    const [first, second] = [
      item("Login", "2026-11-05", { key: "pay-12" }),
      item("Login again", "2026-11-09", { key: "PAY-12" }),
    ];
    const found = matchStories([first, second], [here]);
    expect([found.get(first)?.id, found.get(second)?.id]).toEqual(["s1", undefined]);
  });

  it("doesn't take two tickets with their own keys for one, though title and day agree", () => {
    const release = item("Release", "2026-11-05", { key: "PAY-12" });
    const other = story("s1", "Release", "2026-11-05", { ticketKey: "OPS-3" });
    expect(matchStories([release], [other]).size).toBe(0);
    // The one that was typed here without a key is the ticket's.
    const typed = story("s2", "Release", "2026-11-05");
    expect(matchStories([release], [other, typed]).get(release)?.id).toBe("s2");
  });
});

describe("matchSprints", () => {
  const sprint = (id: string, name: string, start: string, end: string): Sprint => ({
    id,
    name,
    startDate: start,
    endDate: end,
    pointsPlanned: 0,
    status: "completed",
  });
  const group = (name: string, items: HistoryItem[], longer?: string): FileSprint => ({
    key: name.toLowerCase(),
    name,
    longer,
    items,
    doneDays: items.map((i) => isoDayNumber(i.doneAt?.slice(0, 10)) as number),
  });
  const ALPHA = sprint("alpha", "Alpha", "2026-11-02", "2026-11-15");
  const BETA = sprint("beta", "Beta", "2026-11-16", "2026-11-29");
  const DAYS = ["2026-11-19", "2026-11-24", "2026-11-26"];
  const items = DAYS.map((day, i) => item(`T${i}`, day));
  /** The items as stories here, each finished on the same day in the sprint named. */
  const inSprints = (...ids: string[]) =>
    new Map(ids.map((id, i) => [items[i], story(`s${i}`, `T${i}`, DAYS[i], { sprintId: id })]));

  it("knows a sprint by where most of its work is, and by nothing when that is split", () => {
    const file = [group("PAY 7", items)];
    const most = matchSprints(file, [ALPHA, BETA], inSprints("beta", "beta", "alpha"));
    expect(most.get("pay 7")).toMatchObject({ sprint: { id: "beta" }, by: "stories" });
    const half = matchSprints(
      [group("PAY 7", items.slice(0, 2))],
      [ALPHA, BETA],
      inSprints("beta", "alpha")
    );
    expect(half.size).toBe(0);
  });

  it("knows a sprint by work closed here on another of its days, as in its review", () => {
    const review = new Map(
      items.map((i, n) => [i, story(`s${n}`, i.title, "2026-11-27", { sprintId: "beta" })])
    );
    const found = matchSprints([group("PAY 7", items)], [ALPHA, BETA], review);
    expect(found.get("pay 7")).toMatchObject({ sprint: { id: "beta" }, by: "stories" });
  });

  it("doesn't know a sprint by work that was finished again after it", () => {
    // Finished in Alpha in November, opened again, and finished in this sprint.
    const again = new Map(
      items.map((i, n) => [i, story(`s${n}`, i.title, "2026-11-12", { sprintId: "alpha" })])
    );
    const file = [group("PAY 7", items)];
    expect(matchSprints(file, [ALPHA, BETA], again).size).toBe(0);
    // One that was finished once is proof enough beside them.
    again.set(items[2], story("s2", "T2", DAYS[2], { sprintId: "beta" }));
    expect(matchSprints(file, [ALPHA, BETA], again).get("pay 7")?.sprint.id).toBe("beta");
  });

  it("knows a sprint by the longer name an earlier file needed, not by the short one's twin", () => {
    const here = [
      sprint("r3", "R3 Sprint 1", "2026-09-07", "2026-09-20"),
      sprint("r4", "R4 Sprint 1", "2026-11-16", "2026-11-29"),
    ];
    const found = matchSprints([group("Sprint 1", items, "R4 Sprint 1")], here, new Map());
    expect(found.get("sprint 1")).toMatchObject({ sprint: { id: "r4" }, by: "name" });
    // That name on other days is another year's.
    expect(
      matchSprints([group("Sprint 1", items, "R3 Sprint 1")], here, new Map()).get("sprint 1")
    ).toBeUndefined();
  });

  it("goes by the days only for a name that can be the same team's", () => {
    const days = { start: "2026-11-16", end: "2026-11-27" };
    expect(sameDays("PAY Sprint 7", days, [{ ...BETA, name: "Sprint 7" }])?.id).toBe("beta");
    expect(sameDays("PAY Sprint 7", days, [{ ...BETA, name: "Pay, 16 to 29 Nov" }])?.id).toBe(
      "beta"
    );
    expect(sameDays("PAY Sprint 7", days, [{ ...BETA, name: "Search Sprint 7" }])).toBeUndefined();
  });

  it.each([
    ["Team 1 Sprint 7", "Team 2 Sprint 7", false],
    ["Team Red Sprint 7", "Team Blue Sprint 7", false],
    ["PAY Web Sprint 7", "PAY App Sprint 7", false],
    ["PAY Web Sprint 7", "PAY Sprint 7", true],
    ["PAY Web Sprint 7", "Pay, 16 to 29 Nov", true],
    ["PAY Sprint 7", "2026 Q4 Sprint 3", true],
  ])("goes by what stands before the number too: %s on the days of %s, %s", (a, b, same) => {
    const days = { start: "2026-11-16", end: "2026-11-29" };
    expect(sameDays(a, days, [{ ...BETA, name: b }])?.id).toBe(same ? "beta" : undefined);
    expect(sameDays(b, days, [{ ...BETA, name: a }])?.id).toBe(same ? "beta" : undefined);
  });

  it("doesn't go by the days when the sprints here show two teams side by side", () => {
    const days = { start: "2026-11-16", end: "2026-11-29" };
    const plain = { ...BETA, name: "Sprint 7" };
    const pay = sprint("pay6", "PAY Sprint 6", "2026-11-02", "2026-11-15");
    const other = { ...pay, id: "other6", name: "Sprint 6" };
    const found = (...all: Sprint[]) =>
      sameDays("PAY Sprint 7", days, [plain], [plain, ...all])?.id;
    expect(found(pay, other)).toBeUndefined();
    // One team that planned its next sprint here by hand, or changed its names.
    expect(found(pay)).toBe("beta");
    expect(found(pay, { ...other, status: "cancelled" })).toBe("beta");
    expect(found(pay, { ...other, startDate: "2026-10-19", endDate: "2026-11-02" })).toBe("beta");
    // Dates typed a week off don't make a team another one than itself.
    const late = { ...pay, id: "pay5", name: "PAY Sprint 5", startDate: "2026-10-26" };
    const named = { ...BETA, name: "PAY Sprint 7" };
    expect(sameDays("PAY Sprint 7: Wallet", days, [named], [named, pay, late])?.id).toBe("beta");
  });
});

describe("sameTeam", () => {
  it.each([
    ["PAY Sprint 7", "PAY Sprint 12 Wallet", true],
    ["Sprint 7", "Sprint 8 (21 Dec – 3 Jan)", true],
    ["2026 S26", "2027 S1", true],
    ["2026 Q3 Sprint 6", "2026 Q4 Sprint 1", true],
    ["PI 12 Sprint 5", "PI 13 Sprint 1", true],
    ["Sprint 7 of 12", "Sprint 8 of 12", true],
    ["Team 1 Sprint 7", "Team 2 Sprint 8", false],
    ["PI 12 Sprint 5", "Sprint 7", false],
    ["Team Red Sprint 7", "Team Blue Sprint 7", false],
    ["Sprint 7", "Ops week 47", false],
    ["Sprint 7 - Pay", "Sprint 7 - Search", false],
  ])("%s and %s: %s", (a, b, same) => {
    expect(sameTeam(a, b)).toBe(same);
    expect(sameTeam(b, a)).toBe(same);
  });
});
