/**
 * The engine's round CRUD and a coach's own conflict views (Team
 * Assessments' Levels of conflict, the tools plan's P3.1b): on both
 * transports, list gives a view only as {id, toolId, instrumentId,
 * audience, date} and update refuses one, while every other round lists
 * whole and a view can still be deleted. So CONFLICT_CHECK_NOTE ("he sees
 * only each one's date and level") holds for every verb that reads the
 * rows, on every page that offers them and over MCP.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverUpsertEntity: vi.fn(async () => {}),
    serverDeleteEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { loadInstrument } from "@/lib/assessments/catalog";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { PRIVATE_VIEW_REFUSAL } from "@/lib/team-assessments/private-views";
import { conflictView, every, teamRound } from "../team-assessments/fixtures";
import "@/lib/actions/workspace";

const ctx = () => ({ userId: "u", source: "mcp" as const, squadProfileIds: [] as string[] });
const verb = (name: string) => registry.get(`workspace.assessment_round.${name}`)!;
const ws = () => useWorkspaceStore.getState();

let view: AssessmentRound;
let team: AssessmentRound;
const LISTED = {
  id: "asmt_view001",
  toolId: "team-assessments",
  instrumentId: "conflict-level",
  audience: "self",
  date: "2026-11-02",
};

beforeEach(async () => {
  const conflict = (await loadInstrument("conflict-level")) as AssessmentInstrument;
  const five = (await loadInstrument("five-layers")) as AssessmentInstrument;
  view = conflictView(conflict, { l3: [2, 2, 2] }, { note: "Ask both leads first." });
  team = teamRound(five, every(five, 4), { id: "asmt_five0001" });
  useWorkspaceStore.setState({ assessmentRounds: [view, team] });
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([view, team]);
  vi.mocked(serverStore.serverGetEntity)
    .mockReset()
    .mockImplementation(async (_u, _k, id) => [view, team].find((r) => r.id === id) ?? null);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
  vi.mocked(serverStore.serverDeleteEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("workspace.assessment_round and a coach's own conflict views", () => {
  it("lists a view only by its id, kind and day, and a team round whole, in the tab and over MCP", async () => {
    for (const out of [
      (await verb("list").handler({}, ctx())) as { items: unknown[] },
      (await verb("list").mcpHandler!({}, ctx())) as { items: unknown[] },
    ]) {
      expect(out.items).toEqual([LISTED, team]);
      const text = JSON.stringify(out.items[0]);
      expect(text).not.toContain("Release-date");
      expect(text).not.toContain("Ask both leads");
      expect(text).not.toContain("counts");
    }
  });

  it("refuses to update a view on both transports, writing nothing", async () => {
    const patch = { id: "asmt_view001", patch: { name: "Office move" } };
    await expect(verb("update").handler(patch, ctx())).rejects.toThrow(PRIVATE_VIEW_REFUSAL);
    await expect(verb("update").mcpHandler!(patch, ctx())).rejects.toThrow(PRIVATE_VIEW_REFUSAL);
    expect(ws().assessmentRounds![0]).toEqual(view);
    expect(serverStore.serverUpsertEntity).not.toHaveBeenCalled();
    // A team round still updates.
    expect(
      await verb("update").handler({ id: "asmt_five0001", patch: { note: "Ok" } }, ctx())
    ).toEqual({ updated: true });
  });

  it("still deletes a view, as remove_round does", async () => {
    expect(await verb("delete").handler({ id: "asmt_view001" }, ctx())).toEqual({ deleted: true });
    expect(ws().assessmentRounds!.map((r) => r.id)).toEqual(["asmt_five0001"]);
  });
});
