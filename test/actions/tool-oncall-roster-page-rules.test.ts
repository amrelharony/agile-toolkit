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
import { writtenDate } from "@/lib/oncall/shifts";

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

/** Runs `run` with the process's clock in `zone`, the way test/sprints/ics.test.ts does. */
async function inZone(zone: string, run: () => Promise<void>): Promise<void> {
  const before = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  process.env.TZ = zone;
  try {
    await run();
  } finally {
    process.env.TZ = before;
  }
}

// Review note: over MCP the running clock is the server's (UTC on a typical
// deploy), so a page stamped 18:00 at -08:00 on Ana's last day was read as
// 02:00 the next day: naming Ana was refused, and without a shiftId the page
// went to Ben. A ts that names its offset is now counted on the date written
// in it. In the app the clock is the user's, so that path is unchanged.
describe("tool.oncall_roster.log_page: a ts with its offset, on a shift's last day", () => {
  beforeEach(() => {
    const doc: OncallRoster = {
      id: "oncallRoster:current",
      shifts: [
        { id: "ana", person: "Ana", startDate: "2026-05-01", endDate: "2026-05-07" },
        { id: "ben", person: "Ben", startDate: "2026-05-08", endDate: "2026-05-14" },
      ],
      pages: [],
    };
    useWorkspaceStore.setState({ oncallRosters: [doc] });
    rows.set(KEY, doc);
  });

  const lateOnAnasLastDay = "2026-05-07T18:00:00-08:00"; // 2026-05-08T02:00:00Z

  it.each(["UTC", "Asia/Tokyo"])(
    "over MCP, counts it on the date written in it (server clock %s)",
    (zone) =>
      inZone(zone, async () => {
        const named = await logPage(
          { shiftId: "ana", severity: "sev2", ts: lateOnAnasLastDay },
          "mcpHandler"
        );
        expect(named).toMatchObject({ logged: true, shiftId: "ana", person: "Ana" });
        expect(
          await logPage({ severity: "sev2", ts: lateOnAnasLastDay }, "mcpHandler")
        ).toMatchObject({ logged: true, shiftId: "ana" });
        expect(
          await logPage({ shiftId: "ben", severity: "sev2", ts: lateOnAnasLastDay }, "mcpHandler")
        ).toEqual({
          logged: false,
          reason: "not_on_call",
          onCall: [{ shiftId: "ana", person: "Ana" }],
        });
        // Z is an offset too: 23:30 UTC on the 7th is the 7th, in Tokyo as well.
        expect(
          await logPage({ severity: "sev3", ts: "2026-05-07T23:30:00Z" }, "mcpHandler")
        ).toMatchObject({ logged: true, shiftId: "ana" });
        // East of UTC: 01:00 on the 8th at +09:00 is Ben's first day.
        expect(
          await logPage({ severity: "sev3", ts: "2026-05-08T01:00:00+09:00" }, "mcpHandler")
        ).toMatchObject({ logged: true, shiftId: "ben" });
        // The page keeps the ts as it was sent.
        expect(stored("mcpHandler").pages[0]).toMatchObject({
          id: named.id,
          shiftId: "ana",
          ts: lateOnAnasLastDay,
        });
      })
  );

  // Review note: RFC 3339 lets a space stand for the T, and the running clock
  // reads that form with its offset (new Date() gives 02:00Z on the 8th), so
  // it used to fall back to the server's clock and go to Ben.
  it.each(["UTC", "Asia/Tokyo"])(
    "over MCP, counts the form with a space for the T the same way (server clock %s)",
    (zone) =>
      inZone(zone, async () => {
        const spaced = "2026-05-07 18:00:00-08:00";
        expect(
          await logPage({ shiftId: "ana", severity: "sev2", ts: spaced }, "mcpHandler")
        ).toMatchObject({ logged: true, shiftId: "ana", person: "Ana" });
        expect(await logPage({ severity: "sev2", ts: spaced }, "mcpHandler")).toMatchObject({
          logged: true,
          shiftId: "ana",
        });
      })
  );

  it("takes the written date only from an ISO time that names its offset", () => {
    expect(writtenDate("2026-05-07T18:00:00-08:00")).toBe("2026-05-07");
    expect(writtenDate("2026-05-07T18:00-0800")).toBe("2026-05-07");
    expect(writtenDate("2026-05-07T18:00:00.250+05:30")).toBe("2026-05-07");
    expect(writtenDate("2026-05-07t23:30:00z")).toBe("2026-05-07");
    // RFC 3339's space for the T.
    expect(writtenDate("2026-05-07 18:00:00-08:00")).toBe("2026-05-07");
    expect(writtenDate("2026-05-07 23:30Z")).toBe("2026-05-07");
    // No offset, or not an ISO time: the running clock reads it.
    expect(writtenDate("2026-05-07T18:00:00")).toBeNull();
    expect(writtenDate("2026-05-07")).toBeNull();
    expect(writtenDate("Thu, 07 May 2026 18:00:00 -0800")).toBeNull();
    // 24:00 is the next day's midnight, and 99:00 isn't a time.
    expect(writtenDate("2026-05-07T24:00:00Z")).toBeNull();
    expect(writtenDate("2026-05-07T99:00:00Z")).toBeNull();
  });

  it("in the app, reads it on the user's clock, as before", async () => {
    await inZone("Europe/Berlin", async () => {
      // 04:00 on the 8th in Berlin.
      expect(await logPage({ severity: "sev2", ts: lateOnAnasLastDay }, "handler")).toMatchObject({
        logged: true,
        shiftId: "ben",
      });
    });
    await inZone("America/Los_Angeles", async () => {
      // 19:00 on the 7th in Los Angeles (PDT).
      expect(await logPage({ severity: "sev2", ts: lateOnAnasLastDay }, "handler")).toMatchObject({
        logged: true,
        shiftId: "ana",
      });
    });
  });
});
