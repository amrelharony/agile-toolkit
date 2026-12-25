// @vitest-environment node
/**
 * Team Types' model: the areas rule, a team's latest load check, the rules
 * What to look at lists (the band edges at 2.5 and 3.5 included, and
 * nothing before the browser has its day), the type board's cards, the
 * map's layout, the forms' checks, notes to look at, what a removal takes,
 * the review's input (the 20 teams with most to look at, nothing private)
 * and the Markdown.
 */

import { describe, expect, it } from "vitest";
import { instrument as LOAD } from "@/lib/assessments/instruments/team-load";
import { reviewInputFor } from "@/lib/ai/tasks/team-topologies.lite";
import { TEAM_TOPOLOGY_MAX } from "@/lib/stores/workspace-types";
import {
  EMPTY_LINK_DRAFT,
  EMPTY_TEAM_DRAFT,
  EXAMPLE_LINK_REFUSED,
  MAP_PER_ROW_NARROW,
  areaLoad,
  latestLoad,
  layoutTopology,
  linkChipText,
  linksInOrder,
  loadReading,
  overdueKind,
  readTeamMap,
  teamCards,
  teamDraftOf,
  teamRemoval,
  topologyGaps,
  validateInteraction,
  validateOrgTeam,
  withWatch,
} from "@/lib/team-topologies/model";
import { exampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { buildExample } from "@/app/(tools)/team-topologies/example";
import { topologyToMarkdown } from "@/app/(tools)/team-topologies/markdown";
import { AT, link, loadRound, team } from "./fixtures";

const TODAY = "2026-12-01";
const gapsOf = (
  teams: ReturnType<typeof team>[],
  links: ReturnType<typeof link>[] = [],
  rounds: unknown[] = []
) => topologyGaps({ teams, links }, rounds, TODAY, LOAD).map((g) => g.text);

describe("areaLoad", () => {
  it("flags more than one complex area, or more than three complicated ones", () => {
    expect(areaLoad([{ complexity: "complex" }])).toBeNull();
    expect(areaLoad([{ complexity: "complex" }, { complexity: "complex" }])).toEqual({
      complex: 2,
      complicated: 0,
    });
    const three = Array.from({ length: 3 }, () => ({ complexity: "complicated" as const }));
    expect(areaLoad(three)).toBeNull();
    expect(areaLoad([...three, { complexity: "complicated" }])?.complicated).toBe(4);
    expect(areaLoad(undefined)).toBeNull();
  });
});

describe("load checks", () => {
  it("finds a team's newest check, read and floored by the engine", () => {
    const rounds = [
      loadRound("a", "t1", { date: "2026-10-01" }),
      loadRound("b", "t1", { date: "2026-11-01" }),
      loadRound("c", "t2", { date: "2026-11-15" }),
      loadRound("thin", "t1", { date: "2026-11-20", people: 2 }),
    ];
    expect(latestLoad(rounds, "t1")?.id).toBe("b");
    expect(latestLoad(rounds, "t2")?.id).toBe("c");
    expect(latestLoad(rounds, "t3")).toBeNull();
  });

  it("reads the overall band, heaviest dimensions first, at the band edges", () => {
    const at = (answers: Record<string, number>) =>
      loadReading(LOAD, loadRound("r", "t1", { answers }));
    const stretchedEdge = at({ scope: 2, waiting: 3, focus: 2, friction: 3 });
    expect(stretchedEdge.overall).toBe(2.5);
    expect(stretchedEdge.band?.label).toBe("Stretched");
    expect(stretchedEdge.tooMuch).toBe(false);
    const tooMuchEdge = at({ scope: 3, waiting: 4, focus: 3, friction: 4 });
    expect(tooMuchEdge.overall).toBe(3.5);
    expect(tooMuchEdge.tooMuch).toBe(true);
    expect(tooMuchEdge.heaviest.map((d) => d.id)).toEqual([
      "waiting",
      "friction",
      "scope",
      "focus",
    ]);
    expect(at({ scope: 2, waiting: 2, focus: 3, friction: 2 }).band?.label).toBe("Manageable");
  });
});

describe("what to look at", () => {
  it("is empty until the browser has its own day", () => {
    expect(topologyGaps({ teams: [team("t1", "A")], links: [] }, [], "", LOAD)).toEqual([]);
  });

  it("names a team with no type, stream-aligned with no areas, too big, too small and too many hard areas", () => {
    const gaps = gapsOf([
      team("t1", "Alpha"),
      team("t2", "Beta", { type: "stream-aligned", size: 10 }),
      team("t3", "Gamma", { type: "platform", members: ["Sam", "Ana"] }),
      team("t4", "Delta", {
        type: "stream-aligned",
        size: 5,
        areas: [
          { id: "a1", name: "Cards", complexity: "complex" },
          { id: "a2", name: "Disputes", complexity: "complex" },
        ],
      }),
    ]);
    expect(gaps).toContain("Alpha has no type yet. Place it with Move to….");
    expect(gaps).toContain(
      "Beta is stream-aligned but owns no areas yet. Add the parts of the product it looks after."
    );
    expect(gaps).toContain("Beta has 10 people: nine is a common upper limit for one team.");
    expect(gaps).toContain("Gamma has 2 people: fewer than three is thin for a team.");
    expect(gaps.some((g) => g.startsWith("Delta owns 2 complex areas."))).toBe(true);
    expect(gaps.some((g) => g.startsWith("Gamma") && g.includes("9"))).toBe(false);
  });

  it("names a latest check in Too much (from 3.5, not at 3.49)", () => {
    const teams = [
      team("t1", "Alpha", { type: "platform" }),
      team("t2", "Beta", { type: "platform" }),
    ];
    const tooMuch = gapsOf(
      teams,
      [],
      [loadRound("r1", "t1", { answers: { scope: 3, waiting: 4, focus: 3, friction: 4 } })]
    );
    expect(tooMuch).toContain("Alpha's latest load check reads Too much (3.5 of 5).");
    const stretched = gapsOf(
      teams,
      [],
      [loadRound("r1", "t1", { answers: { scope: 3, waiting: 4, focus: 3, friction: 3 } })]
    );
    expect(stretched.some((g) => g.includes("Too much"))).toBe(false);
  });

  it("asks for a load check once two real teams have none in 90 days", () => {
    const teams = [team("t1", "A", { type: "enabling" }), team("t2", "B", { type: "enabling" })];
    expect(gapsOf(teams)).toContain("None of your teams' load has been checked yet.");
    expect(gapsOf(teams, [], [loadRound("r", "t1", { date: "2026-08-01" })])).toContain(
      "No team's load has been checked in the last 90 days."
    );
    expect(gapsOf(teams, [], [loadRound("r", "t1", { date: "2026-10-01" })]).join()).not.toMatch(
      /checked/
    );
    const examples = [team(exampleId("a"), "A"), team(exampleId("b"), "B")];
    expect(gapsOf(examples).join()).not.toMatch(/checked/);
  });

  it("names close work with no end day or past it, for collaborating and facilitating alike", () => {
    const teams = [
      team("t1", "Alpha", { type: "enabling" }),
      team("t2", "Beta", { type: "stream-aligned", areas: [{ id: "a", name: "X" }] }),
      team("t3", "Gamma", { type: "stream-aligned", areas: [{ id: "a", name: "Y" }] }),
    ];
    const gaps = gapsOf(teams, [
      link("l1", "t1", "t2", { mode: "facilitating" }),
      link("l2", "t2", "t3", { mode: "collaboration", until: "2026-11-30" }),
      link("l3", "t1", "t3", { mode: "facilitating", until: "2026-12-20" }),
      link("l4", "t1", "t3", { mode: "x-as-a-service" }),
    ]);
    expect(gaps).toContain("Alpha is facilitating Beta with no end day. Agree when it should end.");
    expect(gaps).toContain("Beta and Gamma were meant to stop collaborating on 30 Nov 2026.");
    expect(gaps.filter((g) => g.includes("end"))).toHaveLength(1);
  });

  it("names a team in three collaborations, an unused platform, an idle enabling team and a lone team", () => {
    const teams = [
      team("t1", "Hub", { type: "complicated-subsystem" }),
      team("t2", "B", { type: "enabling" }),
      team("t3", "C", { type: "platform" }),
      team("t4", "D", { type: "platform" }),
      team("t5", "Lone", { type: "platform" }),
    ];
    const until = { mode: "collaboration" as const, until: "2027-01-10" };
    const gaps = gapsOf(teams, [
      link("l1", "t2", "t1", until),
      link("l2", "t3", "t1", until),
      link("l3", "t4", "t1", until),
      link("l4", "t1", "t3"),
    ]);
    expect(gaps).toContain(
      "Hub is collaborating closely with 3 teams at once. That's a lot for one team."
    );
    expect(gaps).toContain("B isn't facilitating any team yet. Add the team it helps.");
    expect(gaps).toContain(
      "Lone doesn't work with any other team on the map yet. Add how it does."
    );
    expect(gaps.some((g) => g.startsWith("No team uses Lone"))).toBe(false);
    // D only collaborates: that counts as being used.
    expect(gaps.some((g) => g.startsWith("No team uses D"))).toBe(false);
  });

  it("orders overdue links first in the list", () => {
    const links = [
      link("ended", "a", "b", { status: "ended" }),
      link("plain", "a", "b"),
      link("due", "a", "b", { mode: "collaboration" }),
    ];
    expect(linksInOrder(links, TODAY).map((l) => l.id)).toEqual(["due", "plain", "ended"]);
    expect(overdueKind(links[2], TODAY)).toBe("no-end");
    expect(overdueKind({ ...links[2], until: "2026-11-01" }, TODAY)).toBe("past");
    expect(overdueKind({ ...links[2], until: "2026-12-02" }, TODAY)).toBeNull();
    expect(overdueKind({ ...links[2], status: "planned" }, TODAY)).toBeNull();
  });
});

describe("the type board and the map", () => {
  it("puts each team in its type's column, or the tray, in map order unless a move says otherwise", () => {
    const teams = [
      team("a", "A", { type: "platform" }),
      team("b", "B"),
      team("c", "C", { type: "platform" }),
    ];
    expect(teamCards(teams)).toEqual([
      { id: "a", text: "A", col: "platform", order: 0 },
      { id: "b", text: "B", col: null, order: 0 },
      { id: "c", text: "C", col: "platform", order: 1 },
    ]);
    const moved = teamCards(
      teams,
      new Map([
        ["a", 1],
        ["c", 0],
      ])
    );
    expect(moved.find((c) => c.id === "c")?.order).toBe(0);
  });

  it("draws a lane per type with teams, and a line per link that hasn't ended", () => {
    const teams = [
      team("a", "A", { type: "stream-aligned" }),
      team("b", "B", { type: "platform" }),
      team("c", "C"),
    ];
    const layout = layoutTopology(teams, [
      link("l1", "b", "a"),
      link("l2", "a", "c", { status: "ended" }),
    ]);
    expect(layout.lanes.map((l) => l.label)).toEqual(["Stream-aligned", "Platform", "No type yet"]);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.edges.map((e) => e.id)).toEqual(["l1"]);
    for (const n of layout.nodes) expect(n.x + layout.nodeW).toBeLessThanOrEqual(layout.width);
  });

  it("takes a line round the other teams' boxes, never behind one", () => {
    const types = ["stream-aligned", "platform", "enabling", "complicated-subsystem"] as const;
    const teams = types.flatMap((type) =>
      ["a", "b", "c", "d", "e"].map((n) => team(`${type}-${n}`, n, { type }))
    );
    const links = teams.flatMap((a, i) =>
      teams.slice(i + 1).map((b) => link(`${a.id}>${b.id}`, a.id, b.id))
    );
    for (const opts of [{}, { perRow: MAP_PER_ROW_NARROW }]) {
      const { edges, nodes, nodeW, nodeH } = layoutTopology(teams, links, opts);
      const inside = (n: (typeof nodes)[number], [x, y]: [number, number], room: number) =>
        x > n.x - room && x < n.x + nodeW + room && y > n.y - room && y < n.y + nodeH + room;
      for (const e of edges) {
        const [from, to] = e.id.split(">");
        const [a, b] = [nodes.find((n) => n.id === from)!, nodes.find((n) => n.id === to)!];
        // From one team's edge to the other's.
        expect(inside(a, e.points[0], 1) && !inside(a, e.points[0], -1)).toBe(true);
        expect(inside(b, e.points.at(-1)!, 1) && !inside(b, e.points.at(-1)!, -1)).toBe(true);
        for (let i = 1; i < e.points.length; i++) {
          const [[x1, y1], [x2, y2]] = [e.points[i - 1], e.points[i]];
          for (let s = 1; s < 40; s++) {
            const at: [number, number] = [x1 + ((x2 - x1) * s) / 40, y1 + ((y2 - y1) * s) / 40];
            const hit = nodes.find((n) => inside(n, at, -0.5));
            if (hit) throw new Error(`${e.id} runs behind ${hit.id}`);
          }
        }
      }
    }
  });

  it("keeps a line within one column by that column, apart from the next line", () => {
    const teams = [
      team("checkout", "Checkout", { type: "stream-aligned" }),
      team("payments", "Payments", { type: "stream-aligned" }),
      team("platform", "Platform", { type: "platform" }),
      team("coaches", "Coaches", { type: "enabling" }),
      team("fraud", "Fraud", { type: "complicated-subsystem" }),
    ];
    const { edges, nodeW, nodes } = layoutTopology(teams, [
      link("beside", "coaches", "checkout"),
      link("across", "payments", "fraud"),
      link("back", "fraud", "payments"),
    ]);
    const [left, right] = [nodes[0].x + nodeW, nodes[1].x];
    const [beside, across, back] = edges.map((e) => e.points[1][0]);
    expect(beside - left).toBeLessThan(right - beside);
    expect(across - beside).toBeGreaterThanOrEqual(4);
    expect(back).not.toBe(across);
  });

  it("moves the columns apart for the lines between them, each a stroke from the next", () => {
    const teams = [
      ...["a", "b", "c", "d", "e"].map((n) => team(n, n, { type: "stream-aligned" })),
      team("platform", "Platform", { type: "platform" }),
      team("fraud", "Fraud", { type: "complicated-subsystem" }),
    ];
    const opts = { perRow: MAP_PER_ROW_NARROW };
    const { edges, width } = layoutTopology(
      teams,
      [
        ...["a", "b", "c"].map((n) => link(`p-${n}`, "platform", n)),
        ...["a", "b"].map((n) => link(`f-${n}`, "fraud", n)),
      ],
      opts
    );
    expect(width).toBeGreaterThan(layoutTopology(teams, [], opts).width);
    const down = edges.map((e) => e.points[1][0]).sort((x, y) => x - y);
    expect(edges.every((e) => e.points.length > 2)).toBe(true);
    // A line is 2 wide.
    for (let i = 1; i < down.length; i++) expect(down[i] - down[i - 1]).toBeGreaterThan(2);
  });

  it("lays out two boxes a row on a phone, about 320 units wide", () => {
    const teams = Array.from({ length: 5 }, (_, i) =>
      team(`t${i}`, `T${i}`, { type: "stream-aligned" })
    );
    const wide = layoutTopology(teams, []);
    const narrow = layoutTopology(teams, [], { perRow: MAP_PER_ROW_NARROW });
    expect(wide.width).toBe(632);
    expect(narrow.width).toBe(320);
    // Five teams: two rows of four, or three rows of two.
    expect(new Set(wide.nodes.map((n) => n.y)).size).toBe(2);
    expect(new Set(narrow.nodes.map((n) => n.y)).size).toBe(3);
    expect(narrow.height).toBeGreaterThan(wide.height);
    for (const n of narrow.nodes) expect(n.x + narrow.nodeW).toBeLessThanOrEqual(narrow.width);
  });

  it("words a team's links from its own side", () => {
    const name = (id: string) => ({ p: "Cloud Platform", c: "Checkout", d: "Data" })[id] ?? "";
    expect(linkChipText(link("l", "p", "c"), "c", name)).toBe("Uses Cloud Platform as a service");
    expect(linkChipText(link("l", "p", "c"), "p", name)).toBe("Serves Checkout");
    expect(
      linkChipText(link("l", "c", "d", { mode: "collaboration", until: "2026-12-12" }), "c", name)
    ).toBe("Collaborating with Data until 12 Dec 2026");
    expect(
      linkChipText(link("l", "d", "c", { mode: "facilitating", status: "planned" }), "c", name)
    ).toBe("Planned: Helped by Data");
  });
});

describe("the forms' checks", () => {
  const others = [team("t1", "Payments", { ours: true })];

  it("refuses a name another team has, a second team marked ours and a bad size", () => {
    const v = validateOrgTeam(
      { ...EMPTY_TEAM_DRAFT, name: " payments ", ours: true, size: "0" },
      { id: "new", others, at: AT }
    );
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.errors.name).toBe("Payments is already on the team map. Give this team another name.");
    expect(v.errors.ours).toBe("Payments is already marked as your team. Only one team can be.");
    expect(v.errors.size).toBe("A team's size is a whole number from 1 to 99.");
  });

  it("asks a name of each area, keeps a team's first stamp on an edit and leaves its notes to the stored row", () => {
    const blank = validateOrgTeam(
      { ...EMPTY_TEAM_DRAFT, name: "Data", areas: [{ id: "a", name: " ", complexity: "" }] },
      { id: "new", others, at: AT }
    );
    expect(!blank.ok && blank.errors.areas).toBe("Give each area a name, or remove it.");
    const current = team("t2", "Data", {
      watch: [{ id: "w", text: "Look", addedAt: AT, from: "ai" }],
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    const edit = validateOrgTeam(
      { ...teamDraftOf(current), members: ["Sam"], size: "4" },
      { id: "t2", others: [...others, current], at: "2026-12-01T00:00:00.000Z", current }
    );
    expect(edit.ok && edit.values).toMatchObject({
      members: ["Sam"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    expect(edit.ok && "size" in edit.values).toBe(false);
    // The notes aren't the form's: the form opened on `current` may be stale.
    expect(edit.ok && "watch" in edit.values).toBe(false);
  });

  it("puts each problem under its own field, whatever the names say", () => {
    const named = [
      team("t1", "Rightsize", { ours: true }),
      team("t2", "The area team"),
      team("t3", "people at most"),
    ];
    const at = (draft: Partial<typeof EMPTY_TEAM_DRAFT>) => {
      const v = validateOrgTeam(
        { ...EMPTY_TEAM_DRAFT, ...draft },
        { id: "new", others: named, at: AT }
      );
      return v.ok ? {} : v.errors;
    };
    expect(at({ name: "rightsize", size: "0" })).toEqual({
      name: "Rightsize is already on the team map. Give this team another name.",
      size: "A team's size is a whole number from 1 to 99.",
    });
    expect(at({ name: "the area team" })).toEqual({
      name: "The area team is already on the team map. Give this team another name.",
    });
    expect(at({ name: "People at most" })).toEqual({
      name: "people at most is already on the team map. Give this team another name.",
    });
    expect(at({ name: "Data", ours: true })).toEqual({
      ours: "Rightsize is already marked as your team. Only one team can be.",
    });
    expect(
      at({
        name: "Data",
        members: ["The area X is listed twice", "the area x is listed twice"],
        areas: [
          { id: "a1", name: "Sizes", complexity: "" },
          { id: "a2", name: "sizes", complexity: "" },
        ],
      })
    ).toEqual({
      members: "the area x is listed twice is in the team twice.",
      areas: "The area sizes is listed twice.",
    });
  });

  it("doesn't check the size once people are listed (the field locks, and isn't saved)", () => {
    const listed = validateOrgTeam(
      { ...EMPTY_TEAM_DRAFT, name: "Data", members: ["Sam", "Kai"], size: "120" },
      { id: "new", others, at: AT }
    );
    expect(listed.ok).toBe(true);
    expect(listed.ok && listed.values.members).toEqual(["Sam", "Kai"]);
    expect(listed.ok && "size" in listed.values).toBe(false);
    const unlisted = validateOrgTeam(
      { ...EMPTY_TEAM_DRAFT, name: "Data", size: "120" },
      { id: "new", others, at: AT }
    );
    expect(!unlisted.ok && unlisted.errors.size).toBe(
      "A team's size is a whole number from 1 to 99."
    );
  });

  it("asks for two different teams, no twin link, and keeps an end day only for close work", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const same = validateInteraction(
      { ...EMPTY_LINK_DRAFT, from: "a", to: "a" },
      { id: "n", teams, links: [], at: AT }
    );
    expect(!same.ok && same.errors.to).toBe("Pick two different teams.");
    const twin = validateInteraction(
      { ...EMPTY_LINK_DRAFT, from: "b", to: "a", mode: "collaboration" },
      { id: "n", teams, links: [link("l", "a", "b", { mode: "collaboration" })], at: AT }
    );
    expect(!twin.ok && twin.errors.to).toMatch(/already work together this way/);
    const service = validateInteraction(
      { ...EMPTY_LINK_DRAFT, from: "a", to: "b", until: "2026-12-20" },
      { id: "n", teams, links: [], at: AT }
    );
    expect(service.ok && "until" in service.values).toBe(false);
  });

  it("never links an example team with one of the person's own", () => {
    const ex = exampleId("tt-a");
    const teams = [team(ex, "Example A"), team(exampleId("tt-b"), "Example B"), team("c", "C")];
    for (const [from, to] of [
      [ex, "c"],
      ["c", ex],
    ]) {
      const mixed = validateInteraction(
        { ...EMPTY_LINK_DRAFT, from, to },
        { id: "n", teams, links: [], at: AT }
      );
      expect(!mixed.ok && mixed.errors.to).toBe(EXAMPLE_LINK_REFUSED);
    }
    // Two example teams, or two of the person's own, link as before.
    expect(
      validateInteraction(
        { ...EMPTY_LINK_DRAFT, from: ex, to: exampleId("tt-b") },
        { id: "n", teams, links: [], at: AT }
      ).ok
    ).toBe(true);
  });
});

describe("notes to look at and removal", () => {
  it("adds notes once each, up to ten a team, and counts the ones that didn't fit", () => {
    const full = team("t", "T", {
      watch: Array.from({ length: 9 }, (_, i) => ({
        id: `w${i}`,
        text: `Note ${i}`,
        addedAt: AT,
        from: "ai" as const,
      })),
    });
    let n = 0;
    const out = withWatch(
      full,
      [
        { text: "note 1", from: "rules" },
        { text: "New one", from: "ai" },
        { text: "Another", from: "ai" },
      ],
      AT,
      () => `x${n++}`
    );
    expect(out).toMatchObject({ added: 1, skipped: 1, left: 1 });
    expect(out.team.watch).toHaveLength(TEAM_TOPOLOGY_MAX.watch);
  });

  it("takes a team's links and its own load checks, never another tool's", () => {
    const links = [link("l1", "t", "u"), link("l2", "u", "v"), link("l3", "v", "t")];
    const rounds = [
      loadRound("r1", "t"),
      loadRound("r2", "u"),
      { ...loadRound("r3", "t"), toolId: "team-assessments" as const },
    ];
    const gone = teamRemoval("t", links, rounds);
    expect(gone.links.map((l) => l.id)).toEqual(["l1", "l3"]);
    expect(gone.rounds.map((r) => r.id)).toEqual(["r1"]);
  });

  it("reads a malformed map without crashing", () => {
    const map = readTeamMap(
      [{ id: "a", name: "A" }, { id: "b" }, "junk", { id: "c", name: "a", type: "nope" }],
      [
        { id: "l", from: "a", to: "c", mode: "x-as-a-service" },
        { id: "m", from: "a", to: "zz", mode: "x-as-a-service" },
      ]
    );
    expect(map.teams.map((t) => t.name)).toEqual(["A", "a 2"]);
    expect(map.links.map((l) => l.id)).toEqual(["l"]);
  });
});

describe("the review's input", () => {
  it("sends the 20 teams with most to look at, and nothing private", () => {
    const teams = Array.from({ length: 24 }, (_, i) =>
      team(`t${i}`, `Team ${i}`, {
        type: i < 4 ? undefined : "platform",
        members: ["Secret Person"],
        contact: "secret-channel",
        offers: "Secret offer",
        purpose: "p".repeat(400),
        watch: [{ id: "w", text: "secret note", addedAt: AT, from: "ai" }],
      })
    );
    const req = reviewInputFor({ teams, links: [] }, [], LOAD, TODAY);
    expect(req.more).toBe(true);
    expect(req.input.teams).toHaveLength(20);
    // The four with no type have the most to look at.
    expect(req.input.teams.slice(0, 4).map((t) => t.name)).toEqual([
      "Team 0",
      "Team 1",
      "Team 2",
      "Team 3",
    ]);
    expect(req.refs.t1).toBe("t0");
    expect(req.input.teams[0].purpose?.length).toBe(160);
    expect(req.input.teams[0].purpose?.endsWith("…")).toBe(true);
    const text = JSON.stringify(req.input);
    for (const secret of ["Secret Person", "secret-channel", "Secret offer", "secret note"]) {
      expect(text).not.toContain(secret);
    }
    expect(req.input.teams[0].size).toBe(1);
  });

  it("carries the latest load and the links between the teams sent, overdue marked", () => {
    const teams = [
      team("a", "A", { type: "stream-aligned" }),
      team("b", "B", { type: "platform" }),
    ];
    const req = reviewInputFor(
      {
        teams,
        links: [link("l", "a", "b", { mode: "collaboration", until: "2026-11-01" })],
      },
      [
        loadRound("r", "a", {
          answers: { scope: 4, waiting: 4, focus: 3, friction: 2 },
          date: "2026-11-30",
        }),
      ],
      LOAD,
      TODAY
    );
    const a = req.input.teams.find((t) => t.name === "A");
    expect(a?.load).toEqual({
      overall: 3.25,
      date: "2026-11-30",
      band: "Stretched",
      high: ["scope", "waiting", "focus"],
    });
    expect(req.input.links).toEqual([
      expect.objectContaining({ mode: "collaboration", until: "2026-11-01", overdue: true }),
    ]);
    expect(jsonBytes(req.input)).toBeGreaterThan(0);
  });
});

describe("the Markdown", () => {
  it("has the teams, how they work together, the load checks, what to look at and the credit", () => {
    const ex = buildExample(TODAY);
    const map = readTeamMap(ex.teams, ex.links);
    const md = topologyToMarkdown({
      teams: map.teams,
      links: map.links,
      rounds: ex.rounds,
      today: TODAY,
      inst: LOAD,
      gaps: topologyGaps(map, ex.rounds, TODAY, LOAD),
    });
    expect(md).toMatch(/^# Team Types\n/);
    expect(md).toContain("| Team | Type | People | Areas | Latest load |");
    expect(md).toContain("| Payments | Stream-aligned | 6 |");
    expect(md).toContain("| Cloud Platform | As a service | Checkout |  | Active |");
    expect(md).toContain("| Active | Hosting and the build pipeline |");
    expect(md).toContain("## Load checks");
    expect(md).toContain("### Payments");
    expect(md).toContain("people answered; totals only, nothing per person.");
    expect(md).toContain("## To look at");
    expect(md).toContain("Payments's latest load check reads Too much");
    expect(md).toContain("named as in Matthew Skelton and Manuel Pais's book Team Topologies");
  });

  it("escapes a cell's pipes and line breaks", () => {
    const md = topologyToMarkdown({
      teams: [team("a", "A | B\nC")],
      links: [],
      rounds: [],
      today: TODAY,
      inst: null,
      gaps: [],
    });
    expect(md).toContain("| A \\| B C |");
  });

  it("holds what was typed about a team", () => {
    const md = topologyToMarkdown({
      teams: [
        team("a", "Payments", {
          purpose: "Takes card payments",
          offers: "A payments API",
          contact: "#payments",
        }),
        team("b", "Checkout"),
      ],
      links: [],
      rounds: [],
      today: TODAY,
      inst: null,
      gaps: [],
    });
    expect(md).toContain(
      "\nPayments:\n\n- Purpose: Takes card payments\n- Offers other teams: A payments API\n- How to reach them: #payments\n"
    );
    expect(md).not.toContain("\nCheckout:");
  });
});
