/**
 * tool.oncall_roster.log_page credits a page the way the page's Log page
 * does (lib/oncall/shifts), on both transports: only to a shift on call at
 * the page's time, and without a shiftId to the shift Log page would credit.
 * It used to take any shiftId, so an agent could put a page on a shift that
 * wasn't on call when it fired, which the page can't (audit E19/T060 note;
 * "agent and MCP actions skip the UI's rules").
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OncallRoster } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/oncall-roster";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";
type Logged = {
  logged: boolean;
  id?: string;
  shiftId?: string;
  person?: string;
  reason?: string;
  onCall?: { shiftId: string; person: string }[];
};

const logPage = (params: Record<string, unknown>, path: Path) => {
  const action = registry.get("tool.oncall_roster.log_page")!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<Logged>;
};

const KEY = "workspace:oncallRoster/oncallRoster:current";
const stored = (path: Path): OncallRoster =>
  path === "handler"
    ? (useWorkspaceStore.getState().oncallRosters ?? [])[0]
    : (rows.get(KEY) as OncallRoster);

beforeEach(() => {
  const doc: OncallRoster = {
    id: "oncallRoster:current",
    shifts: [
      { id: "ana", person: "Ana", startDate: "2026-05-01", endDate: "2026-05-07" },
      // Hand-over day 05-07: Ben starts while Ana is still on call.
      { id: "ben", person: "Ben", startDate: "2026-05-07", endDate: "2026-05-14" },
    ],
    pages: [],
  };
  useWorkspaceStore.setState({ oncallRosters: [doc] });
  rows.clear();
  rows.set(KEY, doc);
});

describe.each<Path>(["handler", "mcpHandler"])("tool.oncall_roster.log_page (%s)", (path) => {
  it("logs a page on the named shift when it is on call at the page's time", async () => {
    const r = await logPage({ shiftId: "ana", severity: "sev2", ts: "2026-05-03T10:00:00" }, path);
    expect(r).toMatchObject({ logged: true, shiftId: "ana", person: "Ana" });
    expect(stored(path).pages).toEqual([
      { id: r.id, shiftId: "ana", ts: "2026-05-03T10:00:00", severity: "sev2" },
    ]);
  });

  it("refuses a shift that wasn't on call then, naming the ones that were", async () => {
    const r = await logPage({ shiftId: "ana", severity: "sev1", ts: "2026-05-10T09:00:00" }, path);
    expect(r).toEqual({
      logged: false,
      reason: "not_on_call",
      onCall: [{ shiftId: "ben", person: "Ben" }],
    });
    expect(stored(path).pages).toEqual([]);
  });

  it("without a shiftId, credits the shift Log page would (the newest start)", async () => {
    const r = await logPage({ severity: "sev3", ts: "2026-05-07T12:00:00" }, path);
    expect(r).toMatchObject({ logged: true, shiftId: "ben", person: "Ben" });
  });

  it("can name either shift on a hand-over day", async () => {
    const r = await logPage({ shiftId: "ana", severity: "sev3", ts: "2026-05-07T12:00:00" }, path);
    expect(r).toMatchObject({ logged: true, shiftId: "ana" });
  });

  it("refuses with no shift on call, an unknown shift or an unreadable time", async () => {
    expect(await logPage({ severity: "sev3", ts: "2026-06-01" }, path)).toEqual({
      logged: false,
      reason: "no_shift_on_call",
    });
    expect(await logPage({ shiftId: "nope", severity: "sev3" }, path)).toEqual({
      logged: false,
      reason: "unknown_shift",
    });
    expect(await logPage({ shiftId: "ana", severity: "sev3", ts: "soon" }, path)).toEqual({
      logged: false,
      reason: "bad_time",
    });
    expect(stored(path).pages).toEqual([]);
  });
});
