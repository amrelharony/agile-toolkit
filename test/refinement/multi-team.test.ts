/**
 * lib/refinement/multi-team.ts — refinement with several teams: the reader
 * every caller goes through (page, verbs, Markdown), the pick writes, the
 * per-team summary, the dependency a story becomes, the start check and
 * the Markdown; and, from the AI task's lite half, the fallback's word
 * matching (its golden test is test/ai/tasks/refinement.test.ts).
 */

import { describe, expect, it } from "vitest";
import {
  DEPENDENCY_EXAMPLE_REASON,
  DEPENDENCY_NO_TEAM_REASON,
  closedSessions,
  dayLabel,
  defaultSessionTitle,
  dependencyItem,
  dependencyNodeIds,
  dependencyProblem,
  endedSession,
  liveDependencyLinks,
  multiTeamLines,
  multiTeamMarkdown,
  multiTeamSummary,
  newMultiTeamSession,
  noRoomForPicks,
  openSession,
  pickFor,
  readMultiTeamRefinement,
  readMultiTeamRefinements,
  reopenedSession,
  sessionFits,
  sessionNames,
  staleOpenSessions,
  startProblem,
  teamLineText,
  validateStart,
  withPick,
  withPickLinks,
  withPicksFrom,
  withSuggestedPicks,
} from "@/lib/refinement/multi-team";
import { suggestTeamsFallback, suggestTeamsInput } from "@/lib/ai/tasks/refinement.lite";
import {
  MULTI_TEAM_REFINEMENT_MAX as MAX,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";
import { AT, LATER, MULTI_TEAM_REFINEMENT, ORG_TEAM } from "../stores/phase44-fixtures";

const NOW = "2026-12-01T09:00:00.000Z";

const session = (over: Partial<MultiTeamRefinement> = {}): MultiTeamRefinement => ({
  id: "mtref_a",
  title: "Joint refinement",
  date: "2026-12-01",
  teams: ["Payments", "Platform", "Data"],
  picks: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  status: "backlog",
  ...over,
});

describe("readMultiTeamRefinements", () => {
  it("reads the base's fixture as it is", () => {
    expect(readMultiTeamRefinements([MULTI_TEAM_REFINEMENT], ["story_1"])).toEqual([
      MULTI_TEAM_REFINEMENT,
    ]);
    // No story list: every pick stays.
    expect(readMultiTeamRefinements([MULTI_TEAM_REFINEMENT])).toEqual([MULTI_TEAM_REFINEMENT]);
  });

  it("reads nothing from what isn't a list, and drops a row with no id, no day or fewer than two teams", () => {
    expect(readMultiTeamRefinements(null)).toEqual([]);
    expect(readMultiTeamRefinements({ id: "x" })).toEqual([]);
    expect(
      readMultiTeamRefinements([
        { ...session(), id: "" },
        { ...session(), id: "no-day", date: "soon", createdAt: "later" },
        { ...session(), id: "one-team", teams: ["Payments", "payments "] },
        "nonsense",
        session({ id: "kept" }),
        session({ id: "kept", title: "A twin" }),
      ]).map((s) => s.id)
    ).toEqual(["kept"]);
    // A bad day falls back to the day it was made.
    expect(readMultiTeamRefinement({ ...session(), date: "2026-02-31" })?.date).toBe("2026-11-30");
  });

  it("drops picks for stories that are gone, keeps one pick a story, and caps every list", () => {
    const raw = {
      ...session(),
      title: `  ${"t".repeat(200)}  `,
      teams: [
        "Payments",
        "PAYMENTS",
        "  Platform   team ",
        ...Array.from({ length: 10 }, (_, i) => `T${i}`),
      ],
      picks: [
        { storyId: "s1", team: "payments", question: `${"q".repeat(400)}`, questionFor: "nobody" },
        { storyId: "s1", team: "T0" },
        { storyId: "gone", team: "Payments" },
        { storyId: "s2", team: "Marketing", also: ["platform team", "T0", "T0", "Payments", 7] },
        { storyId: "s3" },
        ...Array.from({ length: 120 }, (_, i) => ({ storyId: `x${i}`, team: "T1" })),
      ],
    };
    const ids = ["s1", "s2", "s3", ...Array.from({ length: 120 }, (_, i) => `x${i}`)];
    const read = readMultiTeamRefinement(raw, new Set(ids))!;
    expect(read.title).toHaveLength(MAX.title);
    expect(read.teams).toHaveLength(MAX.teams);
    expect(read.teams.slice(0, 3)).toEqual(["Payments", "Platform team", "T0"]);
    expect(read.picks).toHaveLength(MAX.picks);
    expect(read.picks[0]).toEqual({
      storyId: "s1",
      team: "Payments",
      question: "q".repeat(MAX.question),
    });
    // An unknown likely team goes; the "also" teams the session has stay, once each.
    expect(read.picks[1]).toEqual({
      storyId: "s2",
      also: ["Platform team", "T0", "Payments"],
    });
    // An empty pick (s3) and a pick for a story that's gone are dropped.
    expect(pickFor(read, "s3")).toBeUndefined();
    expect(pickFor(read, "gone")).toBeUndefined();
  });

  it("keeps one session open, the newest, and reads an unknown status as closed", () => {
    const read = readMultiTeamRefinements([
      session({ id: "old", createdAt: "2026-11-01T09:00:00.000Z", updatedAt: LATER }),
      session({ id: "new", createdAt: "2026-11-20T09:00:00.000Z" }),
      { ...session({ id: "odd" }), status: "paused" },
    ]);
    expect(openSession(read)?.id).toBe("new");
    expect(read.find((s) => s.id === "old")).toMatchObject({ status: "closed", closedAt: LATER });
    expect(read.find((s) => s.id === "odd")?.status).toBe("closed");
    expect(closedSessions(read).map((s) => s.id)).toEqual(["old", "odd"]);
  });

  it("finds the stored-open sessions it reads as closed, in their closed form, to store them so", () => {
    const raw = [
      session({ id: "old", createdAt: "2026-11-01T09:00:00.000Z", updatedAt: LATER }),
      session({ id: "new", createdAt: "2026-11-20T09:00:00.000Z" }),
      session({ id: "done", status: "closed", closedAt: AT }),
      { ...session({ id: "odd" }), status: "paused" },
    ];
    const stale = staleOpenSessions(raw, null, NOW);
    expect(stale).toEqual([
      {
        ...session({ id: "old", createdAt: "2026-11-01T09:00:00.000Z" }),
        status: "closed",
        closedAt: LATER,
        updatedAt: NOW,
      },
    ]);
    // Stored back, the newest is the only open one, and once it ends none is.
    const stored = raw.map((r) => stale.find((s) => s.id === r.id) ?? r);
    expect(openSession(readMultiTeamRefinements(stored))?.id).toBe("new");
    const ended = stored.map((r) =>
      r.id === "new" ? endedSession(r as MultiTeamRefinement, NOW) : r
    );
    expect(openSession(readMultiTeamRefinements(ended))).toBeNull();
    expect(staleOpenSessions(ended, null, NOW)).toEqual([]);
    expect(staleOpenSessions(undefined, null, NOW)).toEqual([]);
  });

  it("names sessions apart, numbering a shared title from the one started first", () => {
    const names = sessionNames([
      session({ id: "c", title: "Refinement 1 Dec 2026", createdAt: LATER }),
      session({ id: "b", title: "Q1 joint" }),
      session({ id: "a", title: "refinement 1 dec 2026", createdAt: AT }),
    ]);
    expect(Object.fromEntries(names)).toEqual({
      a: "refinement 1 dec 2026 (1)",
      b: "Q1 joint",
      c: "Refinement 1 Dec 2026 (2)",
    });
  });

  it("rebuilds links from known fields, one per route", () => {
    const read = readMultiTeamRefinement({
      ...session(),
      picks: [
        {
          storyId: "s1",
          team: "Data",
          sentTo: [
            { route: "dependency", targetId: "n1", at: AT },
            { route: "nowhere", targetId: "n2", at: AT },
            { route: "dependency", targetId: "n3", at: LATER },
            { route: "dependency", at: AT },
          ],
        },
      ],
    })!;
    expect(read.picks[0].sentTo).toEqual([{ route: "dependency", targetId: "n3", at: LATER }]);
  });

  it("gives a session with no title the day's own", () => {
    expect(readMultiTeamRefinement({ ...session(), title: "  " })?.title).toBe(
      "Refinement 1 Dec 2026"
    );
    expect(dayLabel("2026-12-01")).toBe("1 Dec 2026");
    expect(defaultSessionTitle("")).toBe("Refinement");
  });
});

describe("picks", () => {
  it("sets a likely team in the session's spelling and leaves it out of 'also'", () => {
    const r = withPick(session(), "s1", { team: "payments", also: ["DATA", "Payments"] }, NOW);
    expect("session" in r && r.session.picks).toEqual([
      { storyId: "s1", team: "Payments", also: ["Data"] },
    ]);
    expect("session" in r && r.session.updatedAt).toBe(NOW);
  });

  it("refuses a team the session doesn't have, and a new story past the cap", () => {
    expect(withPick(session(), "s1", { team: "Marketing" }, NOW)).toEqual({
      reason: "unknown_team",
    });
    expect(withPick(session(), "s1", { also: ["Marketing"] }, NOW)).toEqual({
      reason: "unknown_team",
    });
    expect(withPick(session(), "s1", { questionFor: "Marketing" }, NOW)).toEqual({
      reason: "unknown_team",
    });
    const full = session({
      picks: Array.from({ length: MAX.picks }, (_, i) => ({ storyId: `x${i}`, team: "Data" })),
    });
    expect(withPick(full, "new", { team: "Data" }, NOW)).toEqual({ reason: "full" });
    // Eight teams and no likely one: all eight can't be "also" (seven at most).
    const eight = session({ teams: ["A", "B", "C", "D", "E", "F", "G", "H"] });
    expect(withPick(eight, "s1", { also: eight.teams }, NOW)).toEqual({ reason: "too_many_also" });
    expect("session" in withPick(eight, "s1", { also: eight.teams.slice(1) }, NOW)).toBe(true);
    // With a likely team among them, the other seven fit.
    const r = withPick(eight, "s1", { team: "A", also: eight.teams }, NOW);
    expect("session" in r && pickFor(r.session, "s1")?.also).toEqual(eight.teams.slice(1));
    // A story that already has a pick can still change it.
    expect("session" in withPick(full, "x1", { team: "Payments" }, NOW)).toBe(true);
  });

  it("keeps what a change leaves out, drops the question's team with the question, and drops an empty pick", () => {
    let s = session();
    const step = (change: Parameters<typeof withPick>[2]) => {
      const r = withPick(s, "s1", change, NOW);
      if (!("session" in r)) throw new Error(r.reason);
      s = r.session;
    };
    step({ team: "Data", question: "  Can you   help? ", questionFor: "platform" });
    expect(pickFor(s, "s1")).toEqual({
      storyId: "s1",
      team: "Data",
      question: "Can you help?",
      questionFor: "Platform",
    });
    step({ also: ["Payments"] });
    expect(pickFor(s, "s1")?.question).toBe("Can you help?");
    step({ question: "" });
    expect(pickFor(s, "s1")).toEqual({ storyId: "s1", team: "Data", also: ["Payments"] });
    step({ team: null, also: [] });
    expect(s.picks).toEqual([]);
  });

  it("records and drops a dependency's links", () => {
    const link = { route: "dependency" as const, targetId: "n1", at: NOW };
    const sent = withPickLinks(
      session({ picks: [{ storyId: "s1", team: "Data", also: ["Payments"] }] }),
      "s1",
      (links) => [...(links ?? []), link],
      NOW
    );
    expect(pickFor(sent, "s1")?.sentTo).toEqual([link]);
    const back = withPickLinks(sent, "s1", () => [], NOW);
    expect(pickFor(back, "s1")?.sentTo).toBeUndefined();
  });

  it("sets suggestions only on stories with no likely team, and Undo puts back only those", () => {
    const before = session({ picks: [{ storyId: "s1", team: "Data" }] });
    const { session: after, applied } = withSuggestedPicks(
      before,
      [
        { storyId: "s1", team: "Payments" },
        { storyId: "s2", team: "Payments", also: ["Data"] },
        { storyId: "s2", team: "Platform" },
        { storyId: "s3", team: "Nowhere" },
      ],
      NOW
    );
    expect(applied).toEqual(["s2"]);
    expect(pickFor(after, "s1")?.team).toBe("Data");
    expect(pickFor(after, "s2")).toEqual({ storyId: "s2", team: "Payments", also: ["Data"] });
    // A pick made on another story since stays when the suggestion is undone.
    const r = withPick(after, "s4", { team: "Platform" }, NOW);
    const later = "session" in r ? r.session : after;
    const undone = withPicksFrom(later, before, applied, NOW);
    expect(pickFor(undone, "s2")).toBeUndefined();
    expect(pickFor(undone, "s4")?.team).toBe("Platform");
    expect(pickFor(undone, "s1")?.team).toBe("Data");
  });

  it("names the suggestions a full session has no room for, and knows when none fits", () => {
    const picks = Array.from({ length: MAX.picks }, (_, i) => ({
      storyId: `x${i}`,
      ...(i === 0 ? { also: ["Data"] } : { team: "Data" }),
    }));
    const full = session({ picks });
    const { applied, full: noRoom } = withSuggestedPicks(
      full,
      [
        { storyId: "new", team: "Payments" },
        { storyId: "x0", team: "Payments" },
        { storyId: "x1", team: "Payments" },
      ],
      NOW
    );
    // x0's pick had no likely team: it can take one; "new" has no room; x1 had a team.
    expect(applied).toEqual(["x0"]);
    expect(noRoom).toEqual(["new"]);
    expect(withSuggestedPicks(session(), [{ storyId: "s1", team: "Data" }], NOW).full).toEqual([]);
    // No undecided story can take a pick only when none of them already has one.
    expect(noRoomForPicks(full, ["new"])).toBe(true);
    expect(noRoomForPicks(full, ["new", "x0"])).toBe(false);
    expect(noRoomForPicks(full, [])).toBe(false);
    expect(noRoomForPicks(session(), ["new"])).toBe(false);
  });

  it("ends a session and opens it again", () => {
    const ended = endedSession(session(), NOW);
    expect(ended).toMatchObject({ status: "closed", closedAt: NOW, updatedAt: NOW });
    const open = reopenedSession(ended, LATER);
    expect(open.status).toBe("open");
    expect(open).not.toHaveProperty("closedAt");
  });

  it("knows when a session is too big to save", () => {
    expect(sessionFits(session())).toBe(true);
    const wide = "界".repeat(MAX.question);
    const huge = session({
      picks: Array.from({ length: MAX.picks }, (_, i) => ({
        storyId: `story-${i}`,
        question: wide,
        sentTo: Array.from({ length: 400 }, (_, j) => ({
          route: "dependency" as const,
          targetId: `n${j}`,
          at: NOW,
        })),
      })),
    });
    expect(sessionFits(huge)).toBe(false);
  });
});

describe("the summary", () => {
  const s = session({
    picks: [
      {
        storyId: "a",
        team: "Payments",
        also: ["Data"],
        question: "Who owns refunds?",
        questionFor: "Data",
      },
      { storyId: "b", team: "Payments" },
      { storyId: "c", also: ["Data", "Platform"] },
      { storyId: "gone", team: "Platform" },
    ],
  });
  const stories = [
    story("a", { points: 3, readiness: { checked: [], ready: true, updatedAt: AT } }),
    story("b"),
    story("c"),
    story("d", { points: 5 }),
  ];

  it("counts each team's stories, ready and unsized, and lists what needs several teams, what isn't decided and the questions", () => {
    const sum = multiTeamSummary(s, stories);
    expect(sum.byTeam).toEqual([
      { team: "Payments", storyIds: ["a", "b"], ready: 1, unsized: 1 },
      { team: "Platform", storyIds: [], ready: 0, unsized: 0 },
      { team: "Data", storyIds: [], ready: 0, unsized: 0 },
    ]);
    expect(sum.multiTeam).toEqual(["a", "c"]);
    expect(sum.undecided).toEqual(["c", "d"]);
    expect(sum.questions).toEqual([{ storyId: "a", question: "Who owns refunds?", for: "Data" }]);
    expect(teamLineText(sum.byTeam[0])).toBe("Payments: 2 stories (1 ready, 1 unsized)");
    expect(teamLineText({ team: "Data", storyIds: ["x"], ready: 0, unsized: 1 })).toBe(
      "Data: 1 story (0 ready, 1 unsized)"
    );
    expect(teamLineText(sum.byTeam[1])).toBe("Platform: no stories yet");
  });

  it("writes the page's section and an earlier session's own Markdown", () => {
    const lines = multiTeamLines(s, stories, { own: false, undecided: true }).join("\n");
    expect(lines).toContain("## Multi-team session");
    expect(lines).toContain("**Joint refinement** · 1 Dec 2026 · Payments, Platform, Data");
    expect(lines).toContain("### Payments (2)");
    expect(lines).toContain("- Story a (ready; also needs Data)");
    expect(lines).toContain("- Story b (unsized)");
    expect(lines).toContain("- Story a — for Data: Who owns refunds?");
    expect(lines).toContain("### Not decided (2)");
    const own = multiTeamMarkdown(s, stories);
    expect(own.startsWith("# Joint refinement\n\n1 Dec 2026 · Payments, Platform, Data")).toBe(
      true
    );
    expect(own).not.toContain("Not decided");
  });
});

describe("the dependency a story becomes", () => {
  it("is the story's title, owned by its likely team, saying what else it needs, with no dependsOn", () => {
    const pick = {
      storyId: "story_1",
      team: "Payments",
      also: ["Platform", "Data"],
      question: "Can the pipeline run contract tests?",
      questionFor: "Platform",
    };
    const item = dependencyItem({ id: "mtref_1" }, { id: "story_1", title: "Pay by card" }, pick);
    expect(item).toEqual({
      title: "Pay by card",
      owner: "Payments",
      description:
        "Also needs: Platform, Data.\nQuestion for Platform: Can the pipeline run contract tests?",
      sourceRef: { tool: "refinement", id: "story_1", doc: "mtref_1" },
    });
    expect(item).not.toHaveProperty("dependsOn");
  });

  it("isn't sent for an example story or one with no likely team", () => {
    expect(dependencyProblem({ id: "example-refinement-1" }, { storyId: "x", team: "A" })).toBe(
      DEPENDENCY_EXAMPLE_REASON
    );
    expect(dependencyProblem({ id: "s1" }, { storyId: "s1", also: ["A", "B"] })).toBe(
      DEPENDENCY_NO_TEAM_REASON
    );
    expect(dependencyProblem({ id: "s1" }, { storyId: "s1", team: "A", also: ["B"] })).toBeNull();
  });

  it("counts as sent only while its node is on the map", () => {
    const links = [
      { route: "dependency" as const, targetId: "n1", at: AT },
      { route: "risk" as const, targetId: "n2", at: AT },
    ];
    const nodes = dependencyNodeIds({ id: "dependency-map:current", nodes: [{ id: "n1" }, "bad"] });
    expect(liveDependencyLinks(links, nodes)).toEqual([links[0]]);
    expect(liveDependencyLinks(links, dependencyNodeIds(null))).toEqual([]);
  });
});

describe("starting a session", () => {
  it("needs two to eight teams, each once ignoring case", () => {
    expect(startProblem(["Payments"])).toBe("too_few_teams");
    expect(startProblem(["Payments", " payments"])).toBe("duplicate_team");
    expect(startProblem(Array.from({ length: 9 }, (_, i) => `T${i}`))).toBe("too_many_teams");
    expect(startProblem(["Payments", "Data"])).toBeNull();
  });

  it("says what's wrong in the form, and hands back clean values", () => {
    expect(validateStart({ title: " ", teams: ["A"] })).toEqual({
      ok: false,
      errors: { title: "Give the session a title.", teams: "Pick at least two teams." },
    });
    expect(validateStart({ title: "T", teams: ["Payments", "PAYMENTS"] })).toEqual({
      ok: false,
      errors: { teams: "PAYMENTS is in the list twice." },
    });
    expect(validateStart({ title: " Q1  refinement ", teams: [" Payments ", "Data"] })).toEqual({
      ok: true,
      values: { title: "Q1 refinement", teams: ["Payments", "Data"] },
    });
  });

  it("opens a session with today's title by default", () => {
    expect(
      newMultiTeamSession({ id: "mtref_x", teams: ["A", "B"], date: "2026-12-01", now: NOW })
    ).toEqual({
      id: "mtref_x",
      title: "Refinement 1 Dec 2026",
      date: "2026-12-01",
      teams: ["A", "B"],
      picks: [],
      status: "open",
      createdAt: NOW,
      updatedAt: NOW,
    });
  });
});

describe("likely teams without AI", () => {
  it("gives a story the team it shares the most words with, using the team map's purpose and areas", () => {
    const { input, refs } = suggestTeamsInput(
      ["Payments", "Platform"],
      [ORG_TEAM],
      [
        { id: "s-1", title: "Speed up the checkout", tags: ["shops"] },
        { id: "s-2", title: "Platform upgrade for the build agents" },
        { id: "s-3", title: "Nothing in common" },
      ]
    );
    expect(refs).toEqual({ s1: "s-1", s2: "s-2", s3: "s-3" });
    expect(input.teams[0]).toEqual({
      name: "Payments",
      purpose: "Card payments for small shops.",
      areas: ["Checkout"],
    });
    const out = suggestTeamsFallback(input);
    expect(out.picks.map((p) => [p.story, p.team])).toEqual([
      ["s1", "Payments"],
      ["s2", "Platform"],
    ]);
    expect(out.picks[0].why).toBe("Words it shares with Payments: checkout, shops.");
  });
});
