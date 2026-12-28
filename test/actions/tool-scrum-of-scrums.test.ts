/**
 * tool.scrum_of_scrums.* action coverage.
 *
 * CRUD-backed ceremony tool (squad S3). SosEntry is a record-keeping
 * entity, so — like DACI — there's no pure formula to assert. We cover:
 *
 *   1. both actions registered with the right category split
 *   2. mark_resolved exposes an mcpHandler (server-side path)
 *   3. list_state returns initialised byKind/byStatus buckets even when
 *      empty AND aggregates across mixed seeds
 *   4. staleBlockers surfaces ONLY open blockers aged ≥3 days
 *   5. mark_resolved resolves an entry, is idempotent on an already-
 *      resolved row, and returns {updated:false} for an unknown id
 *   6. a dependency on the Dependency Map stands where its edge does, and
 *      resolving it closes the edge, in the tab and over MCP
 *
 * The registry is a process-wide singleton; we import the side-effect
 * registration module once and don't unregister.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { edgeForEntry } from "@/lib/dependencies/sos-entry";
import { resolvedDay } from "@/app/(tools)/scrum-of-scrums/agenda";
import { localDay } from "@/lib/sprints/series";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DependencyEdge, DependencyMap, SosEntry } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow/days";
import { todayLocalISO } from "@/lib/utils/formatters";

// Side-effect import — registers the actions on the singleton.
import "@/lib/actions/tools/scrum-of-scrums";
import "@/lib/actions/workspace";

const EXPECTED_ACTIONS = [
  "tool.scrum_of_scrums.list_state",
  "tool.scrum_of_scrums.mark_resolved",
] as const;

function ctx() {
  return {
    userId: "test-user",
    source: "agent" as const,
    squadProfileIds: [] as string[],
  };
}

/** The local day N whole days before today, YYYY-MM-DD, as the page has it. */
function daysAgo(n: number): string {
  return addDays(todayLocalISO(), -n) as string;
}

/** Build a fully-formed SosEntry. Required: id / meetingDate / team /
 *  kind / text / status / loggedAt. */
function seed(partial: Partial<SosEntry> & Pick<SosEntry, "id">): SosEntry {
  return {
    meetingDate: daysAgo(0),
    team: "Team A",
    kind: "update",
    text: "status update",
    status: "open",
    loggedAt: new Date().toISOString(),
    ...partial,
  };
}

describe("tool.scrum_of_scrums — registration", () => {
  it("registers both expected actions", () => {
    for (const id of EXPECTED_ACTIONS) {
      expect(registry.get(id), `missing action: ${id}`).toBeDefined();
    }
  });

  it("list_state is read; mark_resolved is write with an mcpHandler", () => {
    expect(registry.get("tool.scrum_of_scrums.list_state")?.category).toBe("read");
    expect(registry.get("tool.scrum_of_scrums.mark_resolved")?.category).toBe("write");
    expect(registry.get("tool.scrum_of_scrums.mark_resolved")?.mcpHandler).toBeTypeOf("function");
  });

  it("mark_resolved is requiresConfirmation=false (non-destructive)", () => {
    expect(registry.get("tool.scrum_of_scrums.mark_resolved")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.scrum_of_scrums.list_state — summary", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ sosEntries: [] });
  });

  it("returns zeroed buckets and empty items when the workspace is empty", async () => {
    const action = registry.get("tool.scrum_of_scrums.list_state");
    const result = (await action!.handler({}, ctx())) as {
      total: number;
      byKind: Record<SosEntry["kind"], number>;
      byStatus: Record<SosEntry["status"], number>;
      staleBlockers: SosEntry[];
      items: SosEntry[];
    };
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
    expect(result.staleBlockers).toEqual([]);
    expect(result.byKind).toEqual({ blocker: 0, dependency: 0, decision: 0, update: 0 });
    expect(result.byStatus).toEqual({ open: 0, resolved: 0 });
  });

  it("aggregates byKind / byStatus across mixed seeds", async () => {
    const seeds: SosEntry[] = [
      seed({ id: "s1", kind: "blocker", status: "open" }),
      seed({ id: "s2", kind: "blocker", status: "resolved" }),
      seed({ id: "s3", kind: "dependency", status: "open" }),
      seed({ id: "s4", kind: "decision", status: "open" }),
      seed({ id: "s5", kind: "update", status: "open" }),
    ];
    for (const s of seeds) useWorkspaceStore.getState().upsertSosEntry(s);

    const action = registry.get("tool.scrum_of_scrums.list_state");
    const result = (await action!.handler({}, ctx())) as {
      total: number;
      byKind: Record<SosEntry["kind"], number>;
      byStatus: Record<SosEntry["status"], number>;
    };
    expect(result.total).toBe(5);
    expect(result.byKind.blocker).toBe(2);
    expect(result.byKind.dependency).toBe(1);
    expect(result.byKind.decision).toBe(1);
    expect(result.byKind.update).toBe(1);
    expect(result.byStatus.open).toBe(4);
    expect(result.byStatus.resolved).toBe(1);
  });

  it("staleBlockers surfaces only OPEN blockers aged >= 3 days", async () => {
    useWorkspaceStore
      .getState()
      .upsertSosEntry(
        seed({ id: "stale", kind: "blocker", status: "open", meetingDate: daysAgo(5) })
      );
    // fresh open blocker (today) — not stale
    useWorkspaceStore
      .getState()
      .upsertSosEntry(
        seed({ id: "fresh", kind: "blocker", status: "open", meetingDate: daysAgo(0) })
      );
    // old but resolved — not stale
    useWorkspaceStore
      .getState()
      .upsertSosEntry(
        seed({ id: "done", kind: "blocker", status: "resolved", meetingDate: daysAgo(9) })
      );
    // old dependency (not a blocker) — not stale
    useWorkspaceStore
      .getState()
      .upsertSosEntry(
        seed({ id: "dep", kind: "dependency", status: "open", meetingDate: daysAgo(9) })
      );

    const action = registry.get("tool.scrum_of_scrums.list_state");
    const result = (await action!.handler({}, ctx())) as { staleBlockers: SosEntry[] };
    expect(result.staleBlockers.map((e) => e.id)).toEqual(["stale"]);
  });
});

describe("tool.scrum_of_scrums.mark_resolved", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ sosEntries: [] });
  });

  it("resolves an open entry, stamps resolvedAt, and returns {updated: true}", async () => {
    useWorkspaceStore
      .getState()
      .upsertSosEntry(seed({ id: "s1", kind: "blocker", status: "open" }));

    const action = registry.get("tool.scrum_of_scrums.mark_resolved");
    const result = (await action!.handler({ id: "s1" }, ctx())) as { updated: boolean };
    expect(result.updated).toBe(true);

    const stored = (useWorkspaceStore.getState().sosEntries ?? []).find((e) => e.id === "s1");
    expect(stored?.status).toBe("resolved");
    expect(stored?.resolvedAt).toBeTruthy();
  });

  it("honours an explicit resolvedAt", async () => {
    useWorkspaceStore.getState().upsertSosEntry(seed({ id: "s2", status: "open" }));

    const action = registry.get("tool.scrum_of_scrums.mark_resolved");
    await action!.handler({ id: "s2", resolvedAt: "2026-01-15" }, ctx());

    const stored = (useWorkspaceStore.getState().sosEntries ?? []).find((e) => e.id === "s2");
    expect(stored?.resolvedAt).toBe("2026-01-15");
  });

  it("is idempotent — re-resolving a resolved entry stays {updated: true} and no-ops", async () => {
    useWorkspaceStore
      .getState()
      .upsertSosEntry(seed({ id: "s3", status: "resolved", resolvedAt: "2026-01-01" }));

    const action = registry.get("tool.scrum_of_scrums.mark_resolved");
    const result = (await action!.handler({ id: "s3", resolvedAt: "2026-02-02" }, ctx())) as {
      updated: boolean;
    };
    expect(result.updated).toBe(true);
    // resolvedAt is NOT overwritten on an already-resolved row
    const stored = (useWorkspaceStore.getState().sosEntries ?? []).find((e) => e.id === "s3");
    expect(stored?.resolvedAt).toBe("2026-01-01");
  });

  it("returns {updated: false} for an unknown id (no throw)", async () => {
    const action = registry.get("tool.scrum_of_scrums.mark_resolved");
    const result = (await action!.handler({ id: "nope" }, ctx())) as { updated: boolean };
    expect(result.updated).toBe(false);
  });
});

/**
 * The page reads a dependency's status from its edge on the Dependency Map,
 * so an entry resolved without it stayed open there and carried forward.
 */
describe.each(["tab", "mcp"] as const)("a dependency on the Dependency Map (%s)", (transport) => {
  const MAP_ID = "dependency-map:current";
  const waits = seed({
    id: "dep",
    team: "Checkout",
    kind: "dependency",
    text: "New API",
    blockedBy: "Payments",
    loggedAt: "2026-12-10T09:00:00.000Z",
  });
  const own = { sourceRef: { tool: "scrum-of-scrums", id: "dep" } } as Partial<DependencyEdge>;
  const edge = (id: string, over: Partial<DependencyEdge> = {}): DependencyEdge => ({
    id,
    from: "co",
    to: "pay",
    kind: "needs",
    status: "open",
    ...over,
  });

  const teams = [
    { id: "co", label: "Checkout" },
    { id: "pay", label: "Payments" },
  ];
  const put = (entry: SosEntry, edges: DependencyEdge[]) => {
    const map: DependencyMap = {
      id: MAP_ID,
      nodes: teams,
      edges,
    };
    if (transport === "tab") {
      useWorkspaceStore.setState({ sosEntries: [entry], dependencyMaps: [map] });
    } else {
      rows.set(`workspace:sosEntry/${entry.id}`, entry);
      rows.set(`workspace:dependencyMap/${MAP_ID}`, map);
    }
  };
  const edgeNow = (id: string) => {
    const map =
      transport === "tab"
        ? useWorkspaceStore.getState().dependencyMaps?.find((m) => m.id === MAP_ID)
        : (rows.get(`workspace:dependencyMap/${MAP_ID}`) as DependencyMap);
    return map?.edges.find((e) => e.id === id);
  };
  const run = (id: string, params: unknown) => {
    const action = registry.get(id)!;
    return transport === "tab"
      ? action.handler(params, ctx())
      : action.mcpHandler!(params, { ...ctx(), source: "mcp" });
  };
  const markResolved = () => run("tool.scrum_of_scrums.mark_resolved", { id: "dep" });

  beforeEach(() => {
    rows.clear();
    useWorkspaceStore.setState({ sosEntries: [], dependencyMaps: [] });
  });

  it("is resolved on the map too, whoever drew the edge", async () => {
    put(waits, [edge("e1", own)]);
    expect(await markResolved()).toEqual({ updated: true });
    expect(edgeNow("e1")).toMatchObject({ status: "resolved", resolvedAt: expect.any(String) });

    put(waits, [edge("pi", { sourceRef: { tool: "pi-planning", id: "f1" } })]);
    await markResolved();
    expect(edgeNow("pi")?.status).toBe("resolved");
  });

  it("repairs an entry resolved without its edge, but never closes a later dependency", async () => {
    const resolved: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-12" };
    put(resolved, [edge("e1", own), edge("later")]);
    expect(await markResolved()).toEqual({ updated: true });
    expect(edgeNow("e1")?.status).toBe("resolved");
    expect(edgeNow("later")?.status).toBe("open");

    put(resolved, [edge("later")]);
    await markResolved();
    expect(edgeNow("later")?.status).toBe("open");
  });

  it("is resolved on the map on the day the agent gave, however late it says so", async () => {
    const entryNow = () =>
      transport === "tab"
        ? useWorkspaceStore.getState().sosEntries?.find((e) => e.id === "dep")
        : (rows.get("workspace:sosEntry/dep") as SosEntry);
    const day = { resolvedAt: "2026-12-14" };
    put(waits, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", ...day });
    expect(localDay(edgeNow("e1")?.resolvedAt)).toBe("2026-12-14");
    // What the page and the minutes read.
    expect(resolvedDay(entryNow()!, edgeNow("e1"))).toBe("2026-12-14");

    put(waits, [edge("e1", own)]);
    await run("workspace.sos_entry.update", { id: "dep", patch: { status: "resolved", ...day } });
    expect(localDay(edgeNow("e1")?.resolvedAt)).toBe("2026-12-14");

    // A day nobody can read stamps now, and never fails the call.
    put(waits, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "last week" });
    expect(localDay(edgeNow("e1")?.resolvedAt)).toBe(todayLocalISO());
  });

  it("a blocker resolved by workspace.sos_entry.update gets its day, and loses it when reopened", async () => {
    const entryNow = () =>
      transport === "tab"
        ? useWorkspaceStore.getState().sosEntries?.find((e) => e.id === "b1")
        : (rows.get("workspace:sosEntry/b1") as SosEntry);
    const update = (patch: Partial<SosEntry>) =>
      run("workspace.sos_entry.update", { id: "b1", patch });
    put(seed({ id: "b1", kind: "blocker", status: "open" }), []);
    await update({ status: "resolved" });
    expect(entryNow()?.resolvedAt).toBe(todayLocalISO());
    await update({ text: "Reworded" });
    expect(entryNow()?.resolvedAt).toBe(todayLocalISO());
    await update({ status: "open" });
    expect(entryNow()).not.toHaveProperty("resolvedAt");

    // One stored without a day takes the day it is given, and keeps it.
    put(seed({ id: "b1", kind: "blocker", status: "resolved" }), []);
    for (const resolvedAt of ["2026-12-14", "2026-12-20"]) {
      await run("tool.scrum_of_scrums.mark_resolved", { id: "b1", resolvedAt });
      expect(entryNow()?.resolvedAt).toBe("2026-12-14");
    }
  });

  const entryNow = () =>
    transport === "tab"
      ? useWorkspaceStore.getState().sosEntries?.find((e) => e.id === "dep")
      : (rows.get("workspace:sosEntry/dep") as SosEntry);
  /** The day the page, the minutes and the CSV give, from the entry and its own edge. */
  const dayShown = () => resolvedDay(entryNow()!, edgeNow("e1"));
  const update = (patch: Partial<SosEntry>) =>
    run("workspace.sos_entry.update", { id: "dep", patch });

  it("reopened on the map, takes the day it is resolved again, not its old one", async () => {
    const old: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-12" };
    put(old, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "2026-12-20" });
    expect([dayShown(), entryNow()?.resolvedAt]).toEqual(["2026-12-20", "2026-12-20"]);

    put(old, [edge("e1", own)]);
    await markResolved();
    expect(dayShown()).toBe(todayLocalISO());

    put(old, [edge("e1", own)]);
    await update({ status: "resolved" });
    expect(dayShown()).toBe(todayLocalISO());
  });

  it("a corrected day moves its edge's day too, and resolves nothing by itself", async () => {
    const done: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-14" };
    const delivered = () =>
      edge("e1", { ...own, status: "resolved", resolvedAt: "2026-12-14T10:00:00.000Z" });
    put(done, [delivered()]);
    await update({ resolvedAt: "2026-12-11" });
    expect(dayShown()).toBe("2026-12-11");

    put(done, [delivered()]);
    await update({ status: "resolved", resolvedAt: "2026-12-11" });
    expect(dayShown()).toBe("2026-12-11");

    // Sent back as it is stored, or resolved once more, it keeps its day.
    put(done, [delivered()]);
    await update({ ...done, text: "The new API" });
    await update({ status: "resolved" });
    await markResolved();
    expect(edgeNow("e1")).toEqual(delivered());

    // The map has it open again: a date isn't a resolve.
    put(done, [edge("e1", own)]);
    await update({ resolvedAt: "2026-12-11" });
    expect(edgeNow("e1")?.status).toBe("open");
  });

  it("reopens another tool's edge, resolved on the day it was logged or before", async () => {
    const pi = { sourceRef: { tool: "pi-planning", id: "f1" } } as Partial<DependencyEdge>;
    for (const resolvedAt of ["2026-12-10", "2026-12-08"]) {
      put(waits, [edge("pi", pi)]);
      await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt });
      expect(edgeNow("pi")?.status).toBe("resolved");
      await update({ status: "open" });
      expect(edgeNow("pi")?.status, resolvedAt).toBe("open");
    }
  });

  it("reopening leaves an earlier dependency of the same two teams delivered", async () => {
    // Resolved on the day the entry was logged and resolved, but not with it.
    const done: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-10" };
    const other = { tool: "scrum-of-scrums", id: "other" } as const;
    const pi = { tool: "pi-planning", id: "f1" } as const;
    for (const earlier of [
      edge("a", { sourceRef: other, status: "resolved", resolvedAt: "2026-12-10T08:00:00.000Z" }),
      edge("a", { sourceRef: other, status: "resolved", resolvedAt: "2026-12-10" }),
      edge("a", { sourceRef: pi, status: "resolved", resolvedAt: "2026-12-10T08:00:00.000Z" }),
    ]) {
      put(done, [earlier]);
      expect(edgeForEntry({ nodes: teams, edges: [earlier] }, done, { asOpen: true })).toBe(
        undefined
      );
      await update({ status: "open" });
      expect(entryNow()?.status).toBe("open");
      expect(edgeNow("a")).toEqual(earlier);
    }
  });

  const other = { sourceRef: { tool: "scrum-of-scrums", id: "other" } } as Partial<DependencyEdge>;
  const pi = { sourceRef: { tool: "pi-planning", id: "f1" } } as Partial<DependencyEdge>;
  const resolveOn = (resolvedAt: string) =>
    run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt });

  it("reopens the edge another entry drew, when resolving this one closed it", async () => {
    for (const resolvedAt of ["2026-12-08", "2026-12-09T23:30:00Z"]) {
      put(waits, [edge("o", other)]);
      await resolveOn(resolvedAt);
      expect(edgeNow("o")?.status).toBe("resolved");
      await update({ status: "open" });
      expect(edgeNow("o"), resolvedAt).toEqual(edge("o", other));
    }
  });

  it("reopens the edge it closed after its day was corrected, whoever drew the edge", async () => {
    for (const drawn of [pi, other, {}]) {
      put(waits, [edge("b", drawn)]);
      await resolveOn("2026-12-08");
      await update({ resolvedAt: "2026-12-09" });
      // The map has the corrected day too, as it has for an edge the entry drew.
      expect(edgeNow("b")).toMatchObject({ status: "resolved", resolvedAt: "2026-12-09" });
      await update({ status: "open" });
      expect(edgeNow("b")).toEqual(edge("b", drawn));
    }
  });

  it("reopens the edge it closed, not another one delivered on the same day", async () => {
    // Both on the day this entry is resolved: one closed with another entry, one with this.
    put({ ...waits, id: "other" }, [edge("first", pi)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "other", resolvedAt: "2026-12-08" });
    const first = edgeNow("first")!;
    put(waits, [first, edge("second", pi)]);
    await resolveOn("2026-12-08");
    await update({ status: "open" });
    expect(edgeNow("first")).toEqual(first);
    expect(edgeNow("second")?.status).toBe("open");

    // Nothing was open to close: reopening the entry opens nothing on the map.
    put({ ...waits, status: "resolved", resolvedAt: "2026-12-08" }, [first]);
    await update({ status: "open" });
    expect(edgeNow("first")).toEqual(first);
  });

  it("lets the edge it closed go once it is edited to wait on another team", async () => {
    for (const edited of [{ blockedBy: "Search" }, { team: "Search" }, { blockedBy: "" }]) {
      put(waits, [edge("b", pi)]);
      await resolveOn("2026-12-08");
      const delivered = edgeNow("b")!;
      expect(delivered.status).toBe("resolved");
      await update(edited);
      await update({ resolvedAt: "2026-12-09" });
      expect(edgeNow("b")).toEqual(delivered);
      await update({ status: "open" });
      expect(entryNow()?.status).toBe("open");
      expect(edgeNow("b")).toEqual(delivered);
    }
    // Edited back before it is reopened, it is the one it closed again.
    put(waits, [edge("b", pi)]);
    await resolveOn("2026-12-08");
    await update({ blockedBy: "Search" });
    await update({ blockedBy: "payments" });
    await update({ status: "open" });
    expect(edgeNow("b")).toEqual(edge("b", pi));
  });

  it("keeps a date and time as that moment, so the map shows the day the entry does", async () => {
    const shown = () => localDay(edgeNow("e1")?.resolvedAt);
    // Kept as its UTC day, 14 December, it read a day early east of London.
    for (const [given, moment] of [
      ["2026-12-14T23:30:00Z", "2026-12-14T23:30:00.000Z"],
      ["2026-12-15T00:30:00+02:00", "2026-12-14T22:30:00.000Z"],
    ]) {
      put(waits, [edge("e1", own)]);
      await resolveOn(given);
      expect(edgeNow("e1")?.resolvedAt).toBe(moment);
      expect(shown()).toBe(localDay(entryNow()?.resolvedAt));
      // Corrected the same way.
      await update({ resolvedAt: "2026-12-13T22:30:00Z" });
      expect(edgeNow("e1")?.resolvedAt).toBe("2026-12-13T22:30:00.000Z");
      expect(shown()).toBe(localDay(entryNow()?.resolvedAt));
    }
    // With no time zone, it is the day it says.
    put(waits, [edge("e1", own)]);
    await resolveOn("2026-12-14T23:30:00");
    expect(edgeNow("e1")?.resolvedAt).toBe("2026-12-14");
  });

  it("workspace.sos_entry.update takes an empty day as none given", async () => {
    put(waits, [edge("e1", own)]);
    await update({ status: "resolved", resolvedAt: "" });
    expect(entryNow()).toMatchObject({ status: "resolved", resolvedAt: todayLocalISO() });
    expect(dayShown()).toBe(todayLocalISO());

    // Resolved already, it keeps its day, on the map too.
    const done: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-14" };
    const delivered = edge("e1", { ...own, status: "resolved", resolvedAt: "2026-12-14" });
    put(done, [delivered]);
    await update({ status: "resolved", resolvedAt: "" });
    expect(entryNow()?.resolvedAt).toBe("2026-12-14");
    expect(edgeNow("e1")).toEqual(delivered);

    // Reopened, it has none; and one stored empty before this is cleaned.
    await update({ status: "open", resolvedAt: "" });
    expect(entryNow()).not.toHaveProperty("resolvedAt");
    put({ ...waits, status: "resolved", resolvedAt: "" }, []);
    await update({ status: "resolved", resolvedAt: "" });
    expect(entryNow()).not.toHaveProperty("resolvedAt");
  });

  it("an empty day is no day: it is resolved today", async () => {
    put(waits, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "" });
    expect(entryNow()).toMatchObject({ status: "resolved", resolvedAt: todayLocalISO() });
    expect(edgeNow("e1")?.status).toBe("resolved");
  });

  it("stores a day written another way as a day, so it can be compared", async () => {
    put(waits, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "14 Dec 2026" });
    expect(edgeNow("e1")?.resolvedAt).toBe("2026-12-14");

    // Reopening still finds the edge that was resolved with it.
    put(waits, [edge("pi", { sourceRef: { tool: "pi-planning", id: "f1" } })]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "8 Dec 2026" });
    expect(edgeNow("pi")).toMatchObject({ status: "resolved", resolvedAt: "2026-12-08" });
    await update({ status: "open" });
    expect(edgeNow("pi")?.status).toBe("open");
  });

  it("keeps the day given as that day, whatever the reader's time zone", async () => {
    put(waits, [edge("e1", own)]);
    await run("tool.scrum_of_scrums.mark_resolved", { id: "dep", resolvedAt: "2026-12-14" });
    expect(edgeNow("e1")?.resolvedAt).toBe("2026-12-14");
  });

  it("list_state gives the day the page shows, and none while it is open", async () => {
    const items = async () =>
      ((await run("tool.scrum_of_scrums.list_state", {})) as { items: SosEntry[] }).items;
    const resolvedAt = "2026-12-20T10:00:00.000Z";
    put(waits, [edge("e1", { ...own, status: "resolved", resolvedAt })]);
    expect(await items()).toMatchObject([{ status: "resolved", resolvedAt: "2026-12-20" }]);

    const old: SosEntry = { ...waits, status: "resolved", resolvedAt: "2026-12-12" };
    put(old, [edge("e1", { ...own, status: "resolved", resolvedAt })]);
    expect(await items()).toMatchObject([{ status: "resolved", resolvedAt: "2026-12-20" }]);

    put(old, [edge("e1", own)]);
    const [open] = await items();
    expect(open.status).toBe("open");
    expect(open).not.toHaveProperty("resolvedAt");
  });

  it("list_state gives it the status the page shows", async () => {
    put(waits, [
      edge("e1", { ...own, status: "resolved", resolvedAt: "2026-12-12T10:00:00.000Z" }),
    ]);
    expect(await run("tool.scrum_of_scrums.list_state", {})).toMatchObject({
      byStatus: { open: 0, resolved: 1 },
      items: [{ id: "dep", status: "resolved" }],
    });
  });

  it("workspace.sos_entry.update resolves and reopens the edge, and leaves it on other edits", async () => {
    put(waits, [edge("e1", { ...own, status: "at-risk" })]);
    const update = (patch: Partial<SosEntry>) =>
      run("workspace.sos_entry.update", { id: "dep", patch });
    await update({ text: "The new API" });
    expect(edgeNow("e1")?.status).toBe("at-risk");
    await update({ status: "resolved", resolvedAt: "2026-12-14" });
    expect(edgeNow("e1")?.status).toBe("resolved");
    await update({ status: "open" });
    expect(edgeNow("e1")).toMatchObject({ status: "open" });
    expect(edgeNow("e1")).not.toHaveProperty("resolvedAt");
  });

  it("workspace.sos_entry.update reopens one that was resolved on the map alone", async () => {
    const delivered = edge("e1", {
      ...own,
      status: "resolved",
      resolvedAt: "2026-12-12T10:00:00.000Z",
    });
    const update = (patch: Partial<SosEntry>) =>
      run("workspace.sos_entry.update", { id: "dep", patch });
    put(waits, [delivered]);
    // An edit that sends the stored status along isn't asking to reopen it.
    await update({ text: "The new API", status: "open" });
    expect(edgeNow("e1")?.status).toBe("resolved");
    await update({ status: "open" });
    expect(edgeNow("e1")?.status).toBe("open");
    expect(await run("tool.scrum_of_scrums.list_state", {})).toMatchObject({
      byStatus: { open: 1, resolved: 0 },
    });
  });
});
