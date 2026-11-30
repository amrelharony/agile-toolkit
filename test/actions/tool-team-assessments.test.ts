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
 *      refused
 *   5. set_round / remove_round: examples refused, a day in the future
 *      refused, the note cleared, a removal final
 *   6. the MCP path reads and writes the user's rows (the day after the
 *      server's allowed)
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
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { check, countsAt, every, teamRound } from "../team-assessments/fixtures";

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
  it("lists the ten checks with their floors", async () => {
    const out = await run<ListResult>("list_state");
    expect(out.instruments).toHaveLength(10);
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
