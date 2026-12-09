/**
 * tool.team_assessments.* action coverage.
 *
 *   1. registration: list_state and get_instrument read; log_round,
 *      set_round and remove_round write without a confirmation, each with
 *      an MCP handler, none kept from visitors (it's the visitor's own
 *      data); every failure flag reads as a failure in the chat
 *   2. list_state: the checks, and the rounds newest first, scored and
 *      worded as the page reads them; examples marked and left out of the
 *      totals; a stray row skipped; sends live only while their card or
 *      impediment is there
 *   3. get_instrument: the scale and the statements in the phones' order
 *   4. log_round: counts checked as the count entry checks them, thin
 *      statements held back, the future, a missing sprint and nothing left
 *      refused; its confirm card names the check, the round and the people
 *   5. set_round / remove_round: examples refused, a day in the future
 *      refused, the note cleared, a removal final; both confirm cards name
 *      the round (set_round the one it pairs with too), never their ids;
 *      log_conflict_view's names the view and the level it reaches
 *   6. the MCP path reads and writes the user's rows (the day after the
 *      server's allowed)
 *   7. a coach's own conflict views: what the engine's round CRUD may list
 *      of one and why its update refuses one (lib/team-assessments/
 *      private-views), so CONFLICT_CHECK_NOTE's "he sees only each one's
 *      date and level" holds for every verb that reads the rows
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
import { addDays } from "@/lib/impediments/model";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  type AssessmentRound,
  type HandoffLink,
  type RetroBoard,
} from "@/lib/stores/workspace-types";
import { CONFLICT_CHECK_NOTE } from "@/lib/site/assessment-disclosure";
import { GUIDES as TEAM_GUIDES } from "@/lib/tools/guides/team";
import {
  PRIVATE_VIEW_REFUSAL,
  crudRoundOf,
  isPrivateView,
} from "@/lib/team-assessments/private-views";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import {
  check,
  conflictView,
  countsAt,
  every,
  stakeholdersRound,
  teamRound,
} from "../team-assessments/fixtures";

import "@/lib/actions/tools/team-assessments";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.team_assessments.${id}`)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(`tool.team_assessments.${id}`)!.mcpHandler!(params, ctx())) as T;

const link = (route: HandoffLink["route"], targetId: string): HandoffLink => ({
  route,
  targetId,
  at: "2026-11-20T10:00:00.000Z",
});

interface ListResult {
  total: number;
  byInstrument: Record<string, number>;
  instruments: { id: string; minN: number; sensitive: boolean; items: number }[];
  rounds: {
    id: string;
    example: boolean;
    verdict: string;
    dimensions: { id: string; score: number | null; band: string | null }[];
    withheld: number;
    sent: string[];
    summary: { focus: { sent: string[] }[] } | null;
  }[];
}

async function five(o: Partial<AssessmentRound> = {}, people = 10) {
  const inst = await check("five-layers");
  return teamRound(
    inst,
    { trust: 3, debate: 4, commit: 4, account: 4, results: 4 },
    { id: "asmt_five0001", ...o },
    people
  );
}

beforeEach(() => {
  useWorkspaceStore.setState({
    assessmentRounds: [],
    retroBoards: [],
    impediments: [],
    sprints: [],
  });
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.team_assessments: registration", () => {
  it("reads with list_state and get_instrument, writes with log_round, set_round and remove_round", () => {
    for (const name of ["list_state", "get_instrument"]) {
      expect(registry.get(`tool.team_assessments.${name}`)?.category, name).toBe("read");
    }
    for (const name of ["log_round", "set_round", "remove_round"]) {
      const action = registry.get(`tool.team_assessments.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
    }
    for (const name of ["list_state", "get_instrument", "log_round", "set_round", "remove_round"]) {
      const action = registry.get(`tool.team_assessments.${name}`)!;
      expect(action.mcpHandler, name).toBeTypeOf("function");
      expect(action.visitor, name).not.toBe(false);
    }
  });

  it("refuses only with flags the chat reads as a failure", () => {
    for (const flag of ["logged", "updated", "removed", "ok"]) {
      expect(FAILURE_FLAGS as readonly string[]).toContain(flag);
    }
  });
});

describe("tool.team_assessments.list_state", () => {
  it("lists the checks with their floors", async () => {
    const out = await run<ListResult>("list_state");
    // The ten team checks, the stakeholders' Zombie Scrum set and Levels of conflict (P3.1b).
    expect(out.instruments).toHaveLength(12);
    expect(out.instruments[0]).toMatchObject({
      id: "five-layers",
      minN: 5,
      sensitive: true,
      items: 15,
    });
    expect(out.instruments.find((i) => i.id === "manifesto")).toMatchObject({
      minN: 3,
      sensitive: false,
      items: 16,
    });
    expect(out.total).toBe(0);
  });

  it("scores and words each round as the page does, newest first, examples marked and not counted", async () => {
    ws().upsertAssessmentRound(await five({ date: "2026-10-01" }));
    ws().upsertAssessmentRound(
      await five({ id: exampleId("five"), date: "2026-11-01", createdAt: "2026-11-01T10:00:00Z" })
    );
    // A stray row: another tool's check, a thin round.
    ws().upsertAssessmentRound({ ...(await five({ id: "asmt_thin" }, 4)) });
    const out = await run<ListResult>("list_state");
    expect(out.total).toBe(1);
    expect(out.byInstrument["five-layers"]).toBe(1);
    expect(out.rounds.map((r) => [r.id, r.example])).toEqual([
      [exampleId("five"), true],
      ["asmt_five0001", false],
    ]);
    expect(out.rounds[1].verdict).toBe(
      "Start with Trust (3 of 5): it's the first layer from the base below 3.5."
    );
    expect(out.rounds[1].dimensions[0]).toEqual({
      id: "trust",
      label: "Trust",
      score: 3,
      band: "Mixed",
    });
    expect(out.rounds[1].withheld).toBe(0);
    // Statement text stays out: only get_instrument gives it.
    expect(JSON.stringify(out)).not.toContain("without losing face");
  });

  it("filters by check and limits the list", async () => {
    ws().upsertAssessmentRound(await five({ date: "2026-10-01" }));
    ws().upsertAssessmentRound(await five({ id: "asmt_five0002", date: "2026-11-01" }));
    const one = await run<ListResult>("list_state", { instrument: "five-layers", limit: 1 });
    expect(one.rounds.map((r) => r.id)).toEqual(["asmt_five0002"]);
    const none = await run<ListResult>("list_state", { instrument: "westrum" });
    expect(none.rounds).toEqual([]);
  });

  it("lists a send only while its card or impediment is there", async () => {
    ws().upsertAssessmentRound(
      await five({
        sentTo: [link("retro-topic", "card1")],
        summary: {
          text: "Trust is lowest.",
          focus: [
            {
              dimensionId: "trust",
              text: "Own a mistake.",
              sentTo: [link("retro-action", "card2"), link("impediment", "imp_gone")],
            },
          ],
          source: "fallback",
          at: "2026-11-02T10:00:00.000Z",
        },
      })
    );
    useWorkspaceStore.setState({
      retroBoards: [
        {
          id: "retro-current",
          cards: [{ id: "card2", column: "c", text: "x", votes: 0 }],
        } as unknown as RetroBoard,
      ],
    });
    const out = await run<ListResult>("list_state");
    expect(out.rounds[0].sent).toEqual([]);
    expect(out.rounds[0].summary?.focus[0].sent).toEqual(["retro-action"]);
  });
});

describe("tool.team_assessments.get_instrument", () => {
  it("gives the scale and the statements in the phones' order", async () => {
    const out = await run<{
      name: string;
      scale: { value: number; label: string }[];
      minN: number;
      items: { id: string; dimension: string; reversed: boolean }[];
      scoring: string;
    }>("get_instrument", { instrument: "five-layers" });
    expect(out.name).toBe("Five layers of teamwork");
    expect(out.scale[0]).toEqual({ value: 1, label: "Strongly disagree" });
    expect(out.minN).toBe(5);
    expect(out.items.slice(0, 2).map((i) => i.id)).toEqual(["trust-1", "debate-1"]);
    expect(out.items.find((i) => i.id === "trust-3")?.reversed).toBe(true);
    expect(out.scoring).toMatch(/first one under 3.5/);
  });

  it("says a sensitive check is counted from paper only, as log_round does", async () => {
    const sensitive = await run<{ sensitive: boolean }>("get_instrument", {
      instrument: "five-layers",
    });
    expect(sensitive.sensitive).toBe(true);
    const open = await run<{ sensitive: boolean }>("get_instrument", {
      instrument: "fluency-zones",
    });
    expect(open.sensitive).toBe(false);
    const log = registry.get("tool.team_assessments.log_round")!.description;
    expect(log).toContain("by a show of hands only on a check that isn't sensitive");
    expect(log).toContain("counted from paper slips only");
  });
});

describe("tool.team_assessments.log_round", () => {
  it("saves a count round with the check's floor, holding back thin statements", async () => {
    const inst = await check("fluency-zones");
    const counts = countsAt(inst, every(inst, 3), 6);
    counts["focusing-1"] = [1, 1, 0, 0];
    const out = await run<{ logged: boolean; roundId: string; verdict: string }>("log_round", {
      instrument: "fluency-zones",
      counts,
      responses: 6,
    });
    expect(out.logged).toBe(true);
    const row = ws().assessmentRounds!.find((r) => r.id === out.roundId)!;
    expect(row).toMatchObject({
      toolId: "team-assessments",
      instrumentId: "fluency-zones",
      audience: "team",
      source: "count",
      responses: 6,
      minN: 3,
      name: "Round 1",
      date: todayLocalISO(),
    });
    expect(row.counts["focusing-1"]).toBeUndefined();
    expect(out.verdict).toBe("Fluent in all four zones.");
  });

  it("refuses counts the count entry refuses", async () => {
    const inst = await check("five-layers");
    const thin = await run<{ logged: boolean; reason: string }>("log_round", {
      instrument: "five-layers",
      counts: countsAt(inst, every(inst, 3), 4),
      responses: 4,
    });
    expect(thin).toEqual({
      logged: false,
      reason:
        "A round needs at least 5 people, so no one's answers can be singled out; this has 4.",
    });
    const unknown = await run<{ logged: boolean; reason: string }>("log_round", {
      instrument: "five-layers",
      counts: { "nope-1": [1, 1, 1, 1, 1] },
      responses: 5,
    });
    expect(unknown.logged).toBe(false);
    expect(ws().assessmentRounds).toEqual([]);
  });

  it("refuses the future, a missing sprint and a round with nothing left to save", async () => {
    const inst = await check("manifesto");
    const counts = countsAt(inst, every(inst, 3), 5);
    expect(
      await run("log_round", {
        instrument: "manifesto",
        counts,
        responses: 5,
        date: addDays(todayLocalISO(), 2),
      })
    ).toEqual({ logged: false, reason: "A round can't be dated in the future." });
    expect(
      await run("log_round", { instrument: "manifesto", counts, responses: 5, sprintId: "s9" })
    ).toEqual({ logged: false, reason: 'No sprint with id "s9".' });
    expect(
      await run("log_round", {
        instrument: "manifesto",
        counts: { "values-1": [1, 1, 0, 0, 0] },
        responses: 5,
      })
    ).toEqual({
      logged: false,
      reason: "Every statement had fewer than 3 answers, so there is nothing to save.",
    });
  });

  it("names the check, the round and the people on the confirm card, never a statement's id", async () => {
    const action = registry.get("tool.team_assessments.log_round")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const manifesto = await check("manifesto");
    const counts = countsAt(manifesto, every(manifesto, 3), 5);
    // The check as the page heads its results; the name the round will take.
    const card = await detail({
      instrument: "manifesto",
      counts,
      responses: 5,
      date: "2026-12-01",
    });
    expect(card).toBe("Manifesto check: “Round 1”, 1 Dec 2026 · Responses: 5 · 16 statements");
    expect(card).not.toContain("values-");
    // A statement with too few answers is held back, as it is saved; the sprint by its name.
    useWorkspaceStore.setState({ sprints: [{ id: "s1", name: "Sprint 14" } as never] });
    const fluency = await check("fluency-zones");
    const thin = { ...countsAt(fluency, every(fluency, 3), 6), "focusing-1": [1, 1, 0, 0] };
    expect(
      await detail({
        instrument: "fluency-zones",
        name: "Sprint 14 check",
        counts: thin,
        responses: 6,
        date: "2026-12-01",
        sprintId: "s1",
      })
    ).toBe("Fluency zones: “Sprint 14 check”, 1 Dec 2026 · Responses: 6 · 11 statements · 1 more");
    // log_round would refuse: the card falls back to its own reading.
    const five = await check("five-layers");
    expect(
      await detail({
        instrument: "five-layers",
        counts: countsAt(five, every(five, 3), 4),
        responses: 4,
      })
    ).toBeNull();
    expect(
      await detail({
        instrument: "manifesto",
        counts,
        responses: 5,
        date: addDays(todayLocalISO(), 2),
      })
    ).toBeNull();
    expect(
      await detail({ instrument: "manifesto", counts, responses: 5, sprintId: "s9" })
    ).toBeNull();
    expect(
      await detail({ instrument: "conflict-level", counts: { "l1-1": [1, 0, 0] }, responses: 1 })
    ).toBeNull();
  });
});

describe("tool.team_assessments.set_round and remove_round", () => {
  it("renames, redates and sets the note, and clears it", async () => {
    ws().upsertAssessmentRound(await five({ note: "Old note" }));
    const out = await run<{ updated: boolean; fields: string[] }>("set_round", {
      roundId: "asmt_five0001",
      name: "Renamed",
      date: "2026-10-30",
      note: "",
    });
    expect(out).toMatchObject({ updated: true, fields: ["name", "date", "note"] });
    const row = ws().assessmentRounds![0];
    expect(row).toMatchObject({ name: "Renamed", date: "2026-10-30" });
    expect(row.note).toBeUndefined();
  });

  it("refuses an example, an unknown round, the future and a missing sprint", async () => {
    ws().upsertAssessmentRound(await five({ id: exampleId("five") }));
    ws().upsertAssessmentRound(await five());
    expect(await run("set_round", { roundId: exampleId("five"), name: "x" })).toEqual({
      updated: false,
      reason: "example",
    });
    expect(await run("set_round", { roundId: "asmt_nope", name: "x" })).toEqual({
      updated: false,
      reason: "not_found",
    });
    expect(
      await run("set_round", { roundId: "asmt_five0001", date: addDays(todayLocalISO(), 3) })
    ).toEqual({ updated: false, reason: "A round can't be dated in the future." });
    expect(await run("set_round", { roundId: "asmt_five0001", sprintId: "s9" })).toEqual({
      updated: false,
      reason: 'No sprint with id "s9".',
    });
  });

  it("removes a real round for good, never an example", async () => {
    ws().upsertAssessmentRound(await five({ id: exampleId("five") }));
    ws().upsertAssessmentRound(await five());
    expect(await run("remove_round", { roundId: exampleId("five") })).toEqual({
      removed: false,
      reason: "example",
    });
    expect(await run("remove_round", { roundId: "asmt_five0001" })).toEqual({ removed: true });
    expect(ws().assessmentRounds!.map((r) => r.id)).toEqual([exampleId("five")]);
    expect(await run("remove_round", { roundId: "asmt_five0001" })).toEqual({
      removed: false,
      reason: "not_found",
    });
  });

  it("names the round on remove_round's confirm card, never its id", async () => {
    const action = registry.get("tool.team_assessments.remove_round")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    ws().upsertAssessmentRound(await five({ id: exampleId("five") }));
    ws().upsertAssessmentRound(await five());
    ws().upsertAssessmentRound(conflictView(await check("conflict-level"), { l2: [2, 2, 2] }));
    const card = await detail({ roundId: "asmt_five0001" });
    expect(card).toBe("Five layers of teamwork: “Q3 check”, 2 Nov 2026");
    expect(card).not.toContain("asmt_");
    // A coach's own view, as the Just you list names it.
    expect(await detail({ roundId: "asmt_view001" })).toBe(
      "Your view: “Release-date disagreement”, 2 Nov 2026"
    );
    // remove_round would refuse: the card falls back to its own reading.
    expect(await detail({ roundId: exampleId("five") })).toBeNull();
    expect(await detail({ roundId: "asmt_nope" })).toBeNull();
  });
});

describe("tool.team_assessments over MCP", () => {
  it("reads the user's rounds, cards and impediments, and writes their rows", async () => {
    const row = await five({ sentTo: [link("retro-topic", "card1")] });
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) => {
      if (kind === ASSESSMENT_ROUND_KIND) return [row];
      if (kind === "workspace:retroBoard") return [{ id: "b", cards: [{ id: "card1" }] }];
      return [];
    });
    const out = await runMcp<ListResult>("list_state");
    expect(out.rounds.map((r) => r.id)).toEqual(["asmt_five0001"]);
    expect(out.rounds[0].sent).toEqual(["retro-topic"]);

    await runMcp("set_round", { roundId: "asmt_five0001", note: "From Amr" });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      expect.objectContaining({ id: "asmt_five0001", note: "From Amr" })
    );
    await runMcp("remove_round", { roundId: "asmt_five0001" });
    expect(serverStore.serverDeleteEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      "asmt_five0001"
    );
  });

  it("saves a coach's own conflict view to the user's rows", async () => {
    const answers = Object.fromEntries(
      (await check("conflict-level")).items.map((i) => [i.id, i.dimension === "l2" ? 2 : 1])
    );
    const out = await runMcp<{ logged: boolean; level: number | null }>("log_conflict_view", {
      name: "Office move",
      answers,
    });
    expect(out).toMatchObject({ logged: true, level: 2 });
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      expect.objectContaining({ instrumentId: "conflict-level", audience: "self", responses: 1 })
    );
  });

  it("accepts the day after the server's, as the user's own day may be", async () => {
    const inst = await check("team-conditions");
    const out = await runMcp<{ logged: boolean }>("log_round", {
      instrument: "team-conditions",
      counts: countsAt(inst, every(inst, 4), 3),
      responses: 3,
      date: addDays(todayLocalISO(), 1),
    });
    expect(out.logged).toBe(true);
    expect(serverStore.serverUpsertEntity).toHaveBeenCalledWith(
      "test-user",
      ASSESSMENT_ROUND_KIND,
      expect.objectContaining({ instrumentId: "team-conditions", responses: 3 })
    );
  });
});

/* ── P3.1b: stakeholders, pairs and a coach's own conflict views ──────── */

describe("tool.team_assessments, P3.1b", () => {
  const conflictAnswers = async (level: string) =>
    Object.fromEntries(
      (await check("conflict-level")).items.map((i) => [i.id, i.dimension === level ? 3 : 1])
    );
  const zombieTeam = async (o: Partial<AssessmentRound> = {}) => {
    const inst = await check("zombie-scrum");
    return teamRound(inst, every(inst, 3.5), { id: "asmt_team0001", date: "2026-11-01", ...o });
  };
  const zombieOut = async (o: Partial<AssessmentRound> = {}) => {
    const inst = await check("zombie-scrum-outside");
    return stakeholdersRound(inst, every(inst, 2.5), { date: "2026-11-02", ...o });
  };

  it("registers log_conflict_view as a write any visitor may make, refusing with 'logged'", () => {
    const action = registry.get("tool.team_assessments.log_conflict_view")!;
    expect(action.category).toBe("write");
    expect(action.requiresConfirmation).toBe(false);
    expect(action.mcpHandler).toBeTypeOf("function");
    expect(action.visitor).not.toBe(false);
    expect(action.description).toContain("you see only its date and level");
  });

  it("claims for a conflict view only what holds: never sent to another tool, Amr sees its date and level", () => {
    const action = registry.get("tool.team_assessments.log_conflict_view")!;
    expect(action.description).toContain("is never sent to another tool");
    expect(action.description).not.toMatch(/never sent anywhere/);
    const guide = TEAM_GUIDES.find((g) => g.toolId === "team-assessments")!;
    const tip = guide.tips?.find((t) => /Levels of conflict/.test(t));
    expect(tip).toContain("never sent to another tool");
    expect(tip).toContain("Amr sees only their date and level");
  });

  it("lists who answers each check and its ways", async () => {
    const out = await run<{
      instruments: { id: string; audience: string; ways: string[]; minN: number }[];
    }>("list_state");
    const byId = new Map(out.instruments.map((i) => [i.id, i]));
    expect(byId.get("zombie-scrum-outside")).toMatchObject({
      audience: "stakeholders",
      ways: ["room", "device"],
      minN: 3,
    });
    expect(byId.get("conflict-level")).toMatchObject({ audience: "self", ways: ["self"], minN: 1 });
    expect(byId.get("five-layers")).toMatchObject({ audience: "team", ways: ["room", "device"] });
  });

  it("gives a coach's own views as their date and level only, never counted with the team's rounds", async () => {
    const conflict = await check("conflict-level");
    ws().upsertAssessmentRound(
      conflictView(conflict, { l3: [2, 2, 2] }, { note: "Ask both leads first." })
    );
    ws().upsertAssessmentRound(
      conflictView(conflict, {}, { id: exampleId("view"), date: "2026-11-01" })
    );
    ws().upsertAssessmentRound(await five());
    const out = await run<ListResult & { conflictViews: unknown[] }>("list_state");
    expect(out.total).toBe(1);
    expect(out.byInstrument).not.toHaveProperty("conflict-level");
    expect(out.rounds.map((r) => r.id)).toEqual(["asmt_five0001"]);
    expect(out.conflictViews).toEqual([
      { id: "asmt_view001", example: false, date: "2026-11-02", level: 3 },
      { id: exampleId("view"), example: true, date: "2026-11-01", level: null },
    ]);
    const text = JSON.stringify(out);
    expect(text).not.toContain("Release-date");
    expect(text).not.toContain("Ask both leads");
    // Asking for another check leaves the views out.
    const only = await run<{ conflictViews: unknown[] }>("list_state", {
      instrument: "five-layers",
    });
    expect(only.conflictViews).toEqual([]);
  });

  it("logs a coach's own view, every statement answered on its scale", async () => {
    const out = await run<{ logged: boolean; roundId: string; level: number | null }>(
      "log_conflict_view",
      { name: "  Release-date  disagreement ", answers: await conflictAnswers("l4") }
    );
    expect(out).toMatchObject({ logged: true, level: 4 });
    const row = ws().assessmentRounds!.find((r) => r.id === out.roundId)!;
    expect(row).toMatchObject({
      toolId: "team-assessments",
      instrumentId: "conflict-level",
      name: "Release-date  disagreement",
      audience: "self",
      source: "self",
      responses: 1,
      minN: 1,
      date: todayLocalISO(),
    });
    expect(row.counts["l4-1"]).toEqual([0, 0, 1]);
    expect(row.counts["l1-1"]).toEqual([1, 0, 0]);
  });

  it("refuses a view with a statement missing, unknown or off the scale, without a name, or in the future", async () => {
    const answers = await conflictAnswers("l2");
    const { ["l5-3"]: dropped, ...missing } = answers;
    void dropped;
    expect(await run("log_conflict_view", { name: "x", answers: missing })).toEqual({
      logged: false,
      reason: "Answer every statement: 1 is missing.",
    });
    expect(
      await run("log_conflict_view", { name: "x", answers: { ...answers, "nope-1": 1 } })
    ).toEqual({ logged: false, reason: '"nope-1" isn\'t a statement of Levels of conflict.' });
    expect(
      await run("log_conflict_view", { name: "x", answers: { ...answers, "l1-1": 4 } })
    ).toEqual({ logged: false, reason: "l1-1 needs a value from 1 to 3." });
    expect(await run("log_conflict_view", { name: "  ", answers })).toEqual({
      logged: false,
      reason: "Name the situation first.",
    });
    expect(
      await run("log_conflict_view", { name: "x", answers, date: addDays(todayLocalISO(), 2) })
    ).toEqual({ logged: false, reason: "A round can't be dated in the future." });
    expect(ws().assessmentRounds).toEqual([]);
  });

  it("names the view, the level it reaches and how much was answered on the confirm card, never an answer", async () => {
    const action = registry.get("tool.team_assessments.log_conflict_view")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    const answers = await conflictAnswers("l4");
    const card = await detail({ name: "Release-date disagreement", date: "2026-12-01", answers });
    expect(card).toBe(
      "Your view: “Release-date disagreement”, 1 Dec 2026 · Level 4: Taking sides for good · 15 statements"
    );
    expect(card).not.toMatch(/l\d-\d/);
    // Nothing seen anywhere: no level shows, as the page's list says.
    const calm = Object.fromEntries(Object.keys(answers).map((id) => [id, 1]));
    expect(await detail({ name: "Office move", date: "2026-12-01", answers: calm })).toBe(
      "Your view: “Office move”, 1 Dec 2026 · No clear level · 15 statements"
    );
    // log_conflict_view would refuse: the card falls back to its own reading.
    const { ["l5-3"]: dropped, ...missing } = answers;
    void dropped;
    expect(await detail({ name: "x", answers: missing })).toBeNull();
    expect(await detail({ name: "x", answers: { ...answers, "nope-1": 1 } })).toBeNull();
    expect(await detail({ name: "x", answers, date: addDays(todayLocalISO(), 2) })).toBeNull();
  });

  it("sends Levels of conflict to log_conflict_view, and logs a stakeholders' round of the outside set", async () => {
    expect(
      await run("log_round", {
        instrument: "conflict-level",
        counts: { "l1-1": [1, 0, 0] },
        responses: 1,
      })
    ).toEqual({ logged: false, reason: "Use log_conflict_view: this check is for one person." });
    const outside = await check("zombie-scrum-outside");
    const out = await run<{ logged: boolean; roundId: string; verdict: string }>("log_round", {
      instrument: "zombie-scrum-outside",
      counts: { ...countsAt(outside, every(outside, 3), 4), "release-s1": [0, 2, 2, 0, 0] },
      responses: 4,
    });
    expect(out).toMatchObject({ logged: true });
    expect(out.verdict).toMatch(/^Weakest from outside: /);
    expect(ws().assessmentRounds!.find((r) => r.id === out.roundId)).toMatchObject({
      instrumentId: "zombie-scrum-outside",
      audience: "stakeholders",
      source: "count",
    });
  });

  it("pairs a team round with a stakeholders' round on both rows, and unpairs one", async () => {
    ws().upsertAssessmentRound(await zombieTeam());
    ws().upsertAssessmentRound(await zombieOut());
    const out = await run<{ updated: boolean; round: { paired: string | null }; fields: string[] }>(
      "set_round",
      { roundId: "asmt_out0001", pairWith: "asmt_team0001" }
    );
    expect(out).toMatchObject({
      updated: true,
      round: { paired: "asmt_team0001" },
      fields: ["pairId"],
    });
    const rows = ws().assessmentRounds!;
    const pairId = rows.find((r) => r.id === "asmt_out0001")!.pairId;
    expect(pairId).toMatch(/^pair_/);
    expect(rows.find((r) => r.id === "asmt_team0001")!.pairId).toBe(pairId);
    const listed = await run<{ rounds: { id: string; paired: string | null }[] }>("list_state");
    expect(listed.rounds).toEqual([
      expect.objectContaining({ id: "asmt_out0001", paired: "asmt_team0001" }),
      expect.objectContaining({ id: "asmt_team0001", paired: "asmt_out0001" }),
    ]);

    const off = await run<{ updated: boolean; round: { paired: string | null } }>("set_round", {
      roundId: "asmt_team0001",
      pairWith: null,
    });
    expect(off).toMatchObject({ updated: true, round: { paired: null } });
    expect(ws().assessmentRounds!.find((r) => r.id === "asmt_team0001")!.pairId).toBeUndefined();
    // The partner keeps its pairId, and reads as unpaired.
    const after = await run<{ rounds: { id: string; paired: string | null }[] }>("list_state");
    expect(after.rounds.every((r) => r.paired === null)).toBe(true);
  });

  it("refuses a pair the page refuses", async () => {
    ws().upsertAssessmentRound(await zombieTeam());
    ws().upsertAssessmentRound(await five());
    expect(await run("set_round", { roundId: "asmt_team0001", pairWith: "asmt_five0001" })).toEqual(
      {
        updated: false,
        reason:
          "Only a team round and a stakeholders' round of the Zombie Scrum check can be paired.",
      }
    );
    expect(await run("set_round", { roundId: "asmt_team0001", pairWith: "asmt_gone" })).toEqual({
      updated: false,
      reason: "That round isn't there any more.",
    });
  });

  it("names the round and the one it pairs with on the confirm card, never their ids", async () => {
    const action = registry.get("tool.team_assessments.set_round")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    ws().upsertAssessmentRound(await zombieTeam({ name: "Team view" }));
    ws().upsertAssessmentRound(await zombieOut({ name: "Outside view" }));
    ws().upsertAssessmentRound(await five());
    ws().upsertAssessmentRound(conflictView(await check("conflict-level"), { l2: [2, 2, 2] }));
    useWorkspaceStore.setState({ sprints: [{ id: "s1", name: "Sprint 14" } as never] });
    // Named as the pair section names a round: "Paired with Team view, 1 Nov 2026".
    const pair = await detail({ roundId: "asmt_out0001", pairWith: "asmt_team0001" });
    expect(pair).toBe("Round: “Outside view” · Pair with: “Team view”, 1 Nov 2026");
    expect(pair).not.toContain("asmt_");
    await run("set_round", { roundId: "asmt_out0001", pairWith: "asmt_team0001" });
    // null unpairs: the card says from which round, where it used to say nothing.
    expect(await detail({ roundId: "asmt_team0001", pairWith: null })).toBe(
      "Round: “Team view” · Unpair from “Outside view”, 2 Nov 2026"
    );
    // Already paired with it: nothing about the pair changes, so the card names none.
    expect(
      await detail({ roundId: "asmt_team0001", pairWith: "asmt_out0001", sprintId: "s1" })
    ).toBe("Round: “Team view” · Sprint: “Sprint 14”");
    expect(
      await detail({
        roundId: "asmt_team0001",
        name: "Sprint 14 check",
        date: "2026-10-30",
        note: "",
      })
    ).toBe("Round: “Team view” · Round name: “Sprint 14 check” · Taken on: 30 Oct 2026");
    expect(await detail({ roundId: "asmt_view001", name: "Office move" })).toBe(
      "Your view: “Release-date disagreement” · The situation: “Office move”"
    );
    // set_round would refuse: the card falls back to its own reading.
    expect(await detail({ roundId: "asmt_team0001", pairWith: "asmt_five0001" })).toBeNull();
    expect(await detail({ roundId: "asmt_team0001", pairWith: "asmt_gone" })).toBeNull();
    expect(await detail({ roundId: "asmt_nope", name: "x" })).toBeNull();
    expect(await detail({ roundId: "asmt_team0001", sprintId: "s9" })).toBeNull();
    expect(
      await detail({ roundId: "asmt_team0001", date: addDays(todayLocalISO(), 3) })
    ).toBeNull();
  });

  it("changes a coach's own view and answers with its date and level only", async () => {
    const conflict = await check("conflict-level");
    ws().upsertAssessmentRound(conflictView(conflict, { l2: [2, 2, 2] }));
    const out = await run<{ updated: boolean; round: Record<string, unknown> }>("set_round", {
      roundId: "asmt_view001",
      name: "Office move",
      note: "Private",
    });
    expect(out).toEqual({
      updated: true,
      round: { id: "asmt_view001", date: "2026-11-02", level: 2 },
      fields: ["name", "note"],
    });
    expect(ws().assessmentRounds![0]).toMatchObject({ name: "Office move", note: "Private" });
    expect(await run("remove_round", { roundId: "asmt_view001" })).toEqual({ removed: true });
  });
});

/* ── P3.1b: a coach's own views, whichever verb reads the rows ────────── */

describe("a coach's own conflict views through the round CRUD (P3.1b)", () => {
  it("is what the page's note promises: a date and a level, never the situation", () => {
    expect(CONFLICT_CHECK_NOTE).toContain(
      "If you ask Amr about your checks, he sees only each one's date and level."
    );
  });

  it("lists a view only by its id, kind and day, and every other round as it is", async () => {
    const conflict = await check("conflict-level");
    const view = conflictView(conflict, { l3: [2, 2, 2] }, { note: "Ask both leads first." });
    const listed = crudRoundOf(view);
    expect(listed).toEqual({
      id: "asmt_view001",
      toolId: "team-assessments",
      instrumentId: "conflict-level",
      audience: "self",
      date: "2026-11-02",
    });
    const text = JSON.stringify(listed);
    expect(text).not.toContain("Release-date");
    expect(text).not.toContain("Ask both leads");
    expect(text).not.toContain("l3-1");
    // A team round, and another tool's round answered alone, are listed whole.
    const team = await five();
    expect(crudRoundOf(team)).toBe(team);
    const other: AssessmentRound = { ...view, toolId: "sm-growth", instrumentId: "_self-check" };
    expect(crudRoundOf(other)).toBe(other);
  });

  it("keeps a malformed view private too, before the tool's reader drops it", async () => {
    expect(isPrivateView({ toolId: "team-assessments", audience: "self" })).toBe(true);
    expect(
      isPrivateView({
        toolId: "team-assessments",
        instrumentId: "conflict-level",
        audience: "team",
      })
    ).toBe(true);
    expect(
      isPrivateView({ toolId: "team-assessments", instrumentId: "five-layers", audience: "team" })
    ).toBe(false);
    expect(
      isPrivateView({ toolId: "feedback-studio", instrumentId: "conflict-level", audience: "self" })
    ).toBe(false);
    expect(isPrivateView({})).toBe(false);
  });

  it("refuses a change through the CRUD, naming the verb that may make one", () => {
    expect(PRIVATE_VIEW_REFUSAL).toBe(
      "That is a coach's own view from Levels of conflict: change it with tool.team_assessments.set_round, or on the Team Assessments page."
    );
    expect(registry.get("tool.team_assessments.set_round")).toBeDefined();
  });
});
