/**
 * tool.team_topologies.* action coverage.
 *
 *   1. registration: list_state reads; add_team, update_team,
 *      set_interaction, end_interaction, record_load and remove_team write
 *      without a confirmation, each with an MCP handler, none kept from
 *      visitors; every flag reads as a failure in the chat when false
 *   2. list_state: the map as the page reads it, each team's latest load
 *      scored, examples marked and left out of the total, what to look at,
 *      and never who is on a team
 *   3. add_team / update_team: names once on the map, one team ours, the
 *      cap, examples refused, null clearing a field; update_team's confirm
 *      card names the team and says what a null clears
 *   4. set_interaction / end_interaction: teams by id or name, the live link
 *      for the same pair and mode updated, the refusals; both confirm cards
 *      name both teams, never their ids
 *   5. record_load: counts checked as the count entry checks them
 *      (checkCounts' sentence), thin statements held back, the future and
 *      examples refused; the confirm card names the team, the people and
 *      the statements kept
 *   6. remove_team: its links and load checks go with it, and its confirm
 *      card says so
 *   7. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { FAILURE_FLAGS } from "@/lib/agent/tool-result-text";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  ORG_TEAM_KIND,
  TEAM_INTERACTION_KIND,
  type OrgTeam,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { link, loadCounts, loadRound, team } from "../team-topologies/fixtures";

import "@/lib/actions/tools/team-topologies";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T = Record<string, unknown>>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.team_topologies.${id}`)!.handler(params, ctx())) as T;
const runMcp = async <T = Record<string, unknown>>(
  id: string,
  params: Record<string, unknown> = {}
) => (await registry.get(`tool.team_topologies.${id}`)!.mcpHandler!(params, ctx())) as T;

const VERBS = [
  "list_state",
  "add_team",
  "update_team",
  "set_interaction",
  "end_interaction",
  "record_load",
  "remove_team",
];

const seed = (o: { teams?: OrgTeam[]; links?: ReturnType<typeof link>[]; rounds?: unknown[] }) =>
  useWorkspaceStore.setState({
    orgTeams: o.teams ?? [],
    teamInteractions: o.links ?? [],
    assessmentRounds: (o.rounds ?? []) as never,
  });

beforeEach(() => {
  seed({});
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("registration", () => {
  it("reads with list_state and writes with the rest, on both transports, for visitors too", () => {
    for (const name of VERBS) {
      const a = registry.get(`tool.team_topologies.${name}`);
      expect(a, name).toBeDefined();
      expect(a!.category).toBe(name === "list_state" ? "read" : "write");
      expect(a!.mcpHandler, name).toBeTypeOf("function");
      expect(a!.visitor, name).not.toBe(false);
      if (name !== "list_state") expect(a!.requiresConfirmation).toBe(false);
    }
  });

  it("answers only with flags the chat reads as failures when false", () => {
    for (const flag of ["added", "updated", "set", "ended", "recorded", "removed"]) {
      expect(FAILURE_FLAGS as readonly string[]).toContain(flag);
    }
  });
});

describe("list_state", () => {
  it("lists the map as the page reads it, each team's latest load scored, never its members", async () => {
    seed({
      teams: [
        team("a", "Payments", { type: "stream-aligned", members: ["Secret Sam", "Ana", "Bo"] }),
        team("b", "Cloud", { type: "platform", size: 5 }),
        team(exampleId("x"), "Example team"),
      ],
      links: [link("l", "b", "a"), link("c", "a", "b", { mode: "collaboration" })],
      rounds: [loadRound("r", "a", { answers: { scope: 4, waiting: 4, focus: 3, friction: 3 } })],
    });
    const s = await run<{
      total: number;
      examples: number;
      check: { id: string; items: { id: string }[] };
      teams: {
        id: string;
        people: number | null;
        load: { band: string; overall: number } | null;
        example: boolean;
      }[];
      interactions: { id: string; overdue: boolean; fromName: string }[];
      gaps: { text: string }[];
    }>("list_state");
    expect(s.total).toBe(2);
    expect(s.examples).toBe(1);
    expect(s.check.id).toBe("team-load");
    expect(s.check.items).toHaveLength(8);
    expect(s.teams[0]).toMatchObject({
      id: "a",
      people: 3,
      load: { band: "Too much", overall: 3.5 },
    });
    expect(s.teams[1].load).toBeNull();
    expect(s.teams[2].example).toBe(true);
    expect(s.interactions.find((l) => l.id === "c")).toMatchObject({
      overdue: true,
      fromName: "Payments",
    });
    expect(s.gaps.some((g) => g.text.includes("Too much"))).toBe(true);
    expect(JSON.stringify(s)).not.toContain("Secret Sam");
  });
});

describe("add_team and update_team", () => {
  it("adds a team, and refuses a name on the map, a second team marked ours and a full map", async () => {
    seed({ teams: [team("a", "Payments", { ours: true })] });
    const ok = await run<{ added: boolean; teamId: string }>("add_team", {
      name: "Data",
      type: "platform",
      members: ["Sam", "sam", "Ana"],
      areas: [{ name: "Warehouse", complexity: "complex" }],
    });
    expect(ok.added).toBe(true);
    const added = ws().orgTeams!.find((t) => t.id === ok.teamId)!;
    expect(added).toMatchObject({ name: "Data", type: "platform", members: ["Sam", "Ana"] });
    expect(added.areas?.[0]).toMatchObject({ name: "Warehouse", complexity: "complex" });
    expect(await run("add_team", { name: "payments" })).toEqual({
      added: false,
      reason: "duplicate_name",
    });
    expect(await run("add_team", { name: "Ops", ours: true })).toEqual({
      added: false,
      reason: "ours_taken",
    });
    seed({ teams: Array.from({ length: 40 }, (_, i) => team(`t${i}`, `T${i}`)) });
    expect(await run("add_team", { name: "One more" })).toEqual({ added: false, reason: "full" });
  });

  it("updates fields, clears one with null, and leaves examples alone", async () => {
    seed({
      teams: [
        team("a", "Payments", { type: "stream-aligned", purpose: "Cards", size: 6 }),
        team(exampleId("x"), "Example"),
      ],
    });
    expect(await run("update_team", { teamId: "a", purpose: null, members: ["Sam"] })).toEqual({
      updated: true,
    });
    const a = ws().orgTeams!.find((t) => t.id === "a")!;
    expect(a.purpose).toBeUndefined();
    expect(a.members).toEqual(["Sam"]);
    expect(a.size).toBeUndefined();
    expect(await run("update_team", { teamId: exampleId("x"), name: "Y" })).toEqual({
      updated: false,
      reason: "example",
    });
    expect(await run("update_team", { teamId: "nope" })).toEqual({
      updated: false,
      reason: "not_found",
    });
  });

  it("names the team on update_team's confirm card, and says what a null clears", async () => {
    const action = registry.get("tool.team_topologies.update_team")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const PAY = "orgteam_Ab12Cd34";
    seed({
      teams: [
        team(PAY, "Payments", {
          type: "stream-aligned",
          purpose: "Cards",
          size: 6,
          offers: "Card payments",
          areas: [{ id: "area_1", name: "Refunds" }],
        }),
        team("b", "Data"),
        team(exampleId("x"), "Example"),
      ],
    });
    // The form's words for a type, and a null that clears, where the card said nothing.
    const typed = await detail({ teamId: PAY, type: "platform", purpose: null });
    expect(typed).toBe("Team: “Payments” · Type: Platform · Clears the purpose");
    expect(typed).not.toContain("orgteam_");
    expect(await detail({ teamId: PAY, size: null, offers: "" })).toBe(
      "Team: “Payments” · Clears the size · Clears what it offers"
    );
    // People once each, as they are saved; a size beside them is dropped, so the card doesn't say it.
    expect(
      await detail({ teamId: PAY, name: "Payments Core", members: ["Sam", "sam", "Ana"], size: 4 })
    ).toBe("Team: “Payments” · New name: “Payments Core” · People: “Sam”, “Ana”");
    expect(await detail({ teamId: PAY, areas: null, contact: null, ours: true, type: null })).toBe(
      "Team: “Payments” · Clears the type · Clears the areas · 2 more"
    );
    expect(await detail({ teamId: PAY, size: 7, ours: false })).toBe(
      "Team: “Payments” · Size: 7 people · Not our team"
    );
    // update_team would refuse: the card falls back to its own reading.
    expect(await detail({ teamId: "nope", purpose: null })).toBeNull();
    expect(await detail({ teamId: exampleId("x"), name: "Y" })).toBeNull();
    expect(await detail({ teamId: PAY, name: "data" })).toBeNull();
  });
});

describe("set_interaction and end_interaction", () => {
  beforeEach(() =>
    seed({ teams: [team("a", "Payments"), team("b", "Data"), team(exampleId("x"), "Ex")] })
  );

  it("adds a link between teams named or by id, then updates the live one for the same pair and mode", async () => {
    const first = await run<{ set: boolean; interactionId: string; created: boolean }>(
      "set_interaction",
      { from: "payments", to: "b", mode: "collaboration", until: "2027-01-10" }
    );
    expect(first).toMatchObject({ set: true, created: true });
    const again = await run<{ created: boolean; interactionId: string }>("set_interaction", {
      from: "Data",
      to: "Payments",
      mode: "collaboration",
      purpose: "Shared model",
    });
    expect(again).toMatchObject({ created: false, interactionId: first.interactionId });
    const l = ws().teamInteractions![0];
    expect(l).toMatchObject({ until: "2027-01-10", purpose: "Shared model", status: "active" });
  });

  it("drops an end day from a service link, and refuses unknown, same and example teams", async () => {
    const svc = await run<{ interactionId: string }>("set_interaction", {
      from: "a",
      to: "b",
      mode: "x-as-a-service",
      until: "2027-01-10",
    });
    expect(ws().teamInteractions!.find((x) => x.id === svc.interactionId)?.until).toBeUndefined();
    expect(await run("set_interaction", { from: "a", to: "zz", mode: "facilitating" })).toEqual({
      set: false,
      reason: "unknown_team",
    });
    expect(
      await run("set_interaction", { from: "a", to: "Payments", mode: "facilitating" })
    ).toEqual({
      set: false,
      reason: "same_team",
    });
    expect(
      await run("set_interaction", { from: "a", to: exampleId("x"), mode: "facilitating" })
    ).toEqual({
      set: false,
      reason: "example",
    });
  });

  it("names both teams on the confirm card as the page's list does, never their ids", async () => {
    const action = registry.get("tool.team_topologies.set_interaction")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const PAY = "orgteam_Ab12Cd34";
    const DATA = "orgteam_Xy98Zw76";
    seed({
      teams: [team(PAY, "Payments"), team(DATA, "Data"), team(exampleId("x"), "Ex")],
      links: [link("tint_live", DATA, PAY, { mode: "collaboration", purpose: "Shared model" })],
    });
    // By id, as list_state hands them out: the names, the mode as the list says it.
    const facilitating = await detail({
      from: PAY,
      to: DATA,
      mode: "facilitating",
      until: "2027-01-31",
    });
    expect(facilitating).toBe("“Payments” → “Data”, facilitating · Until: 31 Jan 2027");
    expect(facilitating).not.toContain("orgteam_");
    // By name, ignoring case; a service link drops its end day, so the card doesn't say one.
    expect(
      await detail({
        from: "data",
        to: "PAYMENTS",
        mode: "x-as-a-service",
        until: "2027-01-31",
        status: "planned",
      })
    ).toBe("“Data” → “Payments”, as a service · Where it stands: Planned");
    // The live collaboration either way round is the one updated, as it is saved.
    expect(await detail({ from: PAY, to: DATA, mode: "collaboration", purpose: "" })).toBe(
      "“Data” and “Payments”, collaborating · Clears what it's for"
    );
    // set_interaction would refuse: the card falls back to its own reading.
    expect(await detail({ from: PAY, to: "Nobody", mode: "facilitating" })).toBeNull();
    expect(await detail({ from: PAY, to: "payments", mode: "facilitating" })).toBeNull();
    expect(await detail({ from: PAY, to: exampleId("x"), mode: "facilitating" })).toBeNull();
    expect(
      await detail({ from: PAY, to: DATA, mode: "facilitating", until: "2027-02-30" })
    ).toBeNull();
  });

  it("names both teams and the way they work together on end_interaction's confirm card", async () => {
    const action = registry.get("tool.team_topologies.end_interaction")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const PAY = "orgteam_Ab12Cd34";
    const DATA = "orgteam_Xy98Zw76";
    seed({
      teams: [team(PAY, "Payments"), team(DATA, "Data")],
      links: [
        link("tint_live", DATA, PAY, { mode: "facilitating" }),
        link("tint_old", PAY, DATA, { mode: "collaboration", status: "ended" }),
        link(exampleId("l"), PAY, DATA),
      ],
    });
    const live = await detail({ interactionId: "tint_live" });
    expect(live).toBe("“Data” → “Payments”, facilitating");
    expect(live).not.toContain("orgteam_");
    expect(await detail({ interactionId: "tint_old" })).toBe(
      "“Payments” and “Data”, collaborating · Already ended"
    );
    // end_interaction would refuse: the card falls back to its own reading.
    expect(await detail({ interactionId: "tint_gone" })).toBeNull();
    expect(await detail({ interactionId: exampleId("l") })).toBeNull();
  });

  it("ends a link, and refuses an unknown one", async () => {
    seed({ teams: [team("a", "A"), team("b", "B")], links: [link("l", "a", "b")] });
    expect(await run("end_interaction", { interactionId: "l" })).toEqual({ ended: true });
    expect(ws().teamInteractions![0].status).toBe("ended");
    expect(await run("end_interaction", { interactionId: "zz" })).toEqual({
      ended: false,
      reason: "not_found",
    });
  });
});

describe("record_load", () => {
  beforeEach(() => seed({ teams: [team("a", "Payments"), team(exampleId("x"), "Ex")] }));

  it("saves the counts as totals only, under the team, and reads its band", async () => {
    const out = await run<{ recorded: boolean; roundId: string; overall: number; band: string }>(
      "record_load",
      {
        teamId: "a",
        responses: 5,
        counts: loadCounts({ scope: 4, waiting: 4, focus: 3, friction: 3 }),
      }
    );
    expect(out).toMatchObject({ recorded: true, overall: 3.5, band: "Too much" });
    const r = ws().assessmentRounds![0];
    expect(r).toMatchObject({
      id: out.roundId,
      toolId: "team-topologies",
      instrumentId: "team-load",
      subject: "a",
      name: "Payments load check",
      source: "count",
      audience: "team",
      minN: 3,
      date: todayLocalISO(),
    });
  });

  it("refuses counts the count entry refuses, with its sentence", async () => {
    const few = await run("record_load", {
      teamId: "a",
      responses: 2,
      counts: loadCounts({ scope: 2 }, 2),
    });
    expect(few).toEqual({
      recorded: false,
      reason: "bad_counts",
      message:
        "A round needs at least 3 people, so no one's answers can be singled out; this has 2.",
    });
    const odd = await run<{ reason: string; message: string }>("record_load", {
      teamId: "a",
      responses: 5,
      counts: { nope: [1, 1, 1, 1, 1] },
    });
    expect(odd).toMatchObject({
      reason: "bad_counts",
      message: '"nope" isn\'t a statement of this check.',
    });
    const thin = await run<{ reason: string; message: string }>("record_load", {
      teamId: "a",
      responses: 5,
      counts: { areas: [1, 1, 0, 0, 0] },
    });
    expect(thin).toMatchObject({ reason: "bad_counts" });
    expect(thin.message).toMatch(/fewer than 3 answers/);
  });

  it("names the team, the people and the statements kept on the confirm card, never their ids", async () => {
    const action = registry.get("tool.team_topologies.record_load")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const counts = loadCounts({ scope: 4, waiting: 4, focus: 3, friction: 3 });
    const card = await detail({ teamId: "a", responses: 5, counts, date: "2026-12-01" });
    expect(card).toBe("Load check: “Payments”, 1 Dec 2026 · Responses: 5 · 8 statements");
    expect(card).not.toContain("areas");
    // A statement with too few answers is held back, as it is saved.
    expect(
      await detail({
        teamId: "a",
        responses: 5,
        counts: { ...loadCounts({ waiting: 3 }), areas: [1, 1, 0, 0, 0] },
        date: "2026-12-01",
      })
    ).toBe("Load check: “Payments”, 1 Dec 2026 · Responses: 5 · 2 statements");
    // record_load would refuse: the card falls back to its own reading.
    expect(await detail({ teamId: "a", responses: 5, counts, date: "2999-01-01" })).toBeNull();
    expect(await detail({ teamId: exampleId("x"), responses: 5, counts })).toBeNull();
    expect(await detail({ teamId: "zz", responses: 5, counts })).toBeNull();
    expect(
      await detail({ teamId: "a", responses: 2, counts: loadCounts({ scope: 2 }, 2) })
    ).toBeNull();
  });

  it("refuses the future, an example team and an unknown one", async () => {
    const counts = loadCounts({ scope: 2 });
    expect(
      await run("record_load", { teamId: "a", responses: 5, counts, date: "2999-01-01" })
    ).toMatchObject({
      recorded: false,
      reason: "future_date",
    });
    expect(await run("record_load", { teamId: exampleId("x"), responses: 5, counts })).toEqual({
      recorded: false,
      reason: "example",
    });
    expect(await run("record_load", { teamId: "zz", responses: 5, counts })).toEqual({
      recorded: false,
      reason: "not_found",
    });
  });
});

describe("remove_team", () => {
  it("removes a team with its links and its load checks", async () => {
    seed({
      teams: [team("a", "A"), team("b", "B"), team("c", "C")],
      links: [link("l1", "a", "b"), link("l2", "b", "c")],
      rounds: [loadRound("r1", "a"), loadRound("r2", "b")],
    });
    expect(await run("remove_team", { teamId: "a" })).toEqual({
      removed: true,
      interactionsRemoved: 1,
      roundsRemoved: 1,
    });
    expect(ws().orgTeams!.map((t) => t.id)).toEqual(["b", "c"]);
    expect(ws().teamInteractions!.map((l) => l.id)).toEqual(["l2"]);
    expect(ws().assessmentRounds!.map((r) => r.id)).toEqual(["r2"]);
  });

  it("names the team on the confirm card, with the links and load checks that go with it", async () => {
    const action = registry.get("tool.team_topologies.remove_team")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    seed({
      teams: [
        team("a", "Payments"),
        team("b", "Data"),
        team("c", "Ops"),
        team(exampleId("x"), "Ex"),
      ],
      links: [link("l1", "a", "b"), link("l2", "b", "c"), link("l3", "c", "a")],
      rounds: [
        loadRound("r1", "a"),
        loadRound("r2", "a", { date: "2026-11-21" }),
        loadRound("r3", "b"),
      ],
    });
    expect(await detail({ teamId: "a" })).toBe(
      "Team: “Payments” · Also removes its 2 links and 2 load checks"
    );
    expect(await detail({ teamId: "b" })).toBe(
      "Team: “Data” · Also removes its 2 links and 1 load check"
    );
    seed({ teams: [team("d", "Design"), team(exampleId("x"), "Ex")] });
    expect(await detail({ teamId: "d" })).toBe("Team: “Design”");
    // remove_team would refuse: the card falls back to its own reading.
    expect(await detail({ teamId: exampleId("x") })).toBeNull();
    expect(await detail({ teamId: "zz" })).toBeNull();
  });

  it("leaves examples to Clear example", async () => {
    seed({ teams: [team(exampleId("x"), "Ex")] });
    expect(await run("remove_team", { teamId: exampleId("x") })).toEqual({
      removed: false,
      reason: "example",
    });
  });
});

describe("over MCP", () => {
  it("reads and writes the user's rows", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) => {
      if (kind === ORG_TEAM_KIND) return [team("a", "A"), team("b", "B")] as never;
      if (kind === TEAM_INTERACTION_KIND) return [link("l", "a", "b")] as never;
      if (kind === ASSESSMENT_ROUND_KIND) return [loadRound("r", "a")] as never;
      return [];
    });
    const s = await runMcp<{ total: number }>("list_state");
    expect(s.total).toBe(2);
    const added = await runMcp<{ added: boolean }>("add_team", { name: "C" });
    expect(added.added).toBe(true);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ORG_TEAM_KIND,
      expect.objectContaining({ name: "C" })
    );
    const rec = await runMcp<{ recorded: boolean }>("record_load", {
      teamId: "b",
      responses: 4,
      counts: loadCounts({ focus: 3 }, 4),
    });
    expect(rec.recorded).toBe(true);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      expect.objectContaining({ subject: "b", responses: 4 })
    );
    await runMcp("remove_team", { teamId: "a" });
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith(
      "test-user",
      TEAM_INTERACTION_KIND,
      "l"
    );
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      "r"
    );
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith("test-user", ORG_TEAM_KIND, "a");
  });
});
