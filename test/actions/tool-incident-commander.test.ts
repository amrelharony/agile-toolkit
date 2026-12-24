/**
 * tool.incident_commander.* coverage (singleton doc, S8).
 *
 *   1. registration — list_state read; open/status/role/timeline/remove write.
 *   2. open_incident — active, severity tally, avgMttrHours null until resolved.
 *   3. add_timeline_entry — appends; unknown incident → {added:false}.
 *   4. set_status — resolved stamps resolvedAt; activeCount drops.
 *   5. assign_role / remove_incident — by id; unknown → false.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/incident-commander";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

const call = (verb: string, params: Record<string, unknown>) =>
  registry.get(`tool.incident_commander.${verb}`)!.handler(params, ctx());
const list = () =>
  call("list_state", {}) as Promise<{
    exists: boolean;
    total: number;
    activeCount: number;
    byStatus: Record<string, number>;
    bySeverity: Record<string, number>;
    avgMttrHours: number | null;
    incidents: {
      id: string;
      status: string;
      severity: string;
      commander?: string;
      timelineCount: number;
      resolvedAt?: string;
    }[];
  }>;

describe("tool.incident_commander — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.incident_commander.list_state")?.category).toBe("read");
    for (const verb of [
      "open_incident",
      "set_status",
      "assign_role",
      "add_timeline_entry",
      "remove_incident",
      "set_severity",
    ]) {
      expect(registry.get(`tool.incident_commander.${verb}`)?.category).toBe("write");
      expect(registry.get(`tool.incident_commander.${verb}`)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(`tool.incident_commander.${verb}`)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.incident_commander — lifecycle", () => {
  beforeEach(() => useWorkspaceStore.setState({ incidentCommanders: [] }));

  it("opens, logs timeline, resolves with MTTR, assigns roles, removes", async () => {
    const a = (await call("open_incident", {
      title: "API 500s",
      severity: "sev1",
      commander: "Ada",
    })) as { opened: boolean; id: string };
    expect(a.opened).toBe(true);

    let r = await list();
    expect(r.exists).toBe(true);
    expect(r.total).toBe(1);
    expect(r.activeCount).toBe(1);
    expect(r.byStatus.active).toBe(1);
    expect(r.bySeverity.sev1).toBe(1);
    expect(r.avgMttrHours).toBeNull(); // nothing resolved yet
    expect(r.incidents[0].commander).toBe("Ada");
    expect(r.incidents[0].timelineCount).toBe(0);

    // timeline
    const te = (await call("add_timeline_entry", {
      incidentId: a.id,
      text: "Paged on-call",
      author: "Ada",
    })) as { added: boolean; id: string };
    expect(te.added).toBe(true);
    const teBad = (await call("add_timeline_entry", {
      incidentId: "nope",
      text: "x",
    })) as { added: boolean };
    expect(teBad.added).toBe(false);
    r = await list();
    expect(r.incidents[0].timelineCount).toBe(1);

    // mitigate (still counts as active), then resolve
    await call("set_status", { incidentId: a.id, status: "mitigated" });
    r = await list();
    expect(r.activeCount).toBe(1);
    expect(r.byStatus.mitigated).toBe(1);

    const res = (await call("set_status", { incidentId: a.id, status: "resolved" })) as {
      updated: boolean;
    };
    expect(res.updated).toBe(true);
    r = await list();
    expect(r.activeCount).toBe(0);
    expect(r.byStatus.resolved).toBe(1);
    expect(r.incidents[0].resolvedAt).toBeTruthy();
    expect(typeof r.avgMttrHours).toBe("number");
    expect(r.avgMttrHours!).toBeGreaterThanOrEqual(0);

    const stBad = (await call("set_status", { incidentId: "nope", status: "active" })) as {
      updated: boolean;
    };
    expect(stBad.updated).toBe(false);

    // assign scribe; unknown id → false
    const role = (await call("assign_role", {
      incidentId: a.id,
      role: "scribe",
      value: "Grace",
    })) as { updated: boolean };
    expect(role.updated).toBe(true);
    const roleBad = (await call("assign_role", {
      incidentId: "nope",
      role: "commander",
      value: "x",
    })) as { updated: boolean };
    expect(roleBad.updated).toBe(false);

    // remove
    const rm = (await call("remove_incident", { incidentId: a.id })) as { removed: boolean };
    expect(rm.removed).toBe(true);
    const rmBad = (await call("remove_incident", { incidentId: a.id })) as { removed: boolean };
    expect(rmBad.removed).toBe(false);
    r = await list();
    expect(r.total).toBe(0);
  });
});

describe("tool.incident_commander: severity", () => {
  beforeEach(() => useWorkspaceStore.setState({ incidentCommanders: [] }));
  const saved = () => useWorkspaceStore.getState().incidentCommanders![0].incidents[0];

  it("moves the level with a line on the timeline, also once it's resolved", async () => {
    const { id } = (await call("open_incident", { title: "Checkout slow", severity: "sev3" })) as {
      id: string;
    };
    expect(await call("set_severity", { incidentId: id, severity: "sev1" })).toEqual({
      updated: true,
    });
    await call("set_status", { incidentId: id, status: "resolved" });
    const { resolvedAt } = saved();
    await call("set_severity", { incidentId: id, severity: "sev2" });
    expect(saved()).toMatchObject({ severity: "sev2", status: "resolved", resolvedAt });
    expect(saved().timeline.map((e) => `${e.author}: ${e.text}`)).toEqual([
      "agent: Severity changed from SEV-3 to SEV-1.",
      "agent: Status set to resolved.",
      "agent: Severity changed from SEV-1 to SEV-2.",
    ]);
    expect((await list()).bySeverity).toEqual({ sev1: 0, sev2: 1, sev3: 0, sev4: 0 });
  });

  it("changes nothing at the same level, and says so for an incident it can't find", async () => {
    const { id } = (await call("open_incident", { title: "X", severity: "sev3" })) as {
      id: string;
    };
    await call("set_severity", { incidentId: id, severity: "sev3" });
    expect(saved().timeline).toEqual([]);
    expect(await call("set_severity", { incidentId: "nope", severity: "sev1" })).toEqual({
      updated: false,
    });
  });

  it("tells an agent who is affected at each level before it picks one", () => {
    const text = registry.get("tool.incident_commander.open_incident")!.description;
    expect(text).toContain("sev1 most people can't use the product, or data is exposed");
    expect(text).toContain("sev4 nobody outside the team has noticed");
  });
});

describe("tool.incident_commander: recovery", () => {
  const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
  const run = (id: string, params: Record<string, unknown> = {}) =>
    registry.get(`tool.incident_commander.${id}`)!.handler(params as never, ctx);
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

  beforeEach(() => useWorkspaceStore.setState({ incidentCommanders: [] }));

  it("takes when it started, and ends recovery at mitigated", async () => {
    const { id } = (await run("open_incident", {
      title: "Checkout down",
      severity: "sev1",
      startedAt: ago(90),
    })) as { id: string };
    await run("set_status", { incidentId: id, status: "mitigated" });
    const list = (await run("list_state")) as {
      recovery: { recovered: number; median: number | null };
      incidents: { openedAt: string; mitigatedAt?: string }[];
    };
    expect(list.recovery).toMatchObject({ incidents: 1, recovered: 1, median: null });
    const [i] = list.incidents;
    const minutes = (Date.parse(i.mitigatedAt!) - Date.parse(i.openedAt)) / 60_000;
    expect(minutes).toBeCloseTo(90, 0);
  });

  it("refuses a start still to come, and saves nothing", async () => {
    expect(
      await run("open_incident", { title: "X", severity: "sev3", startedAt: ago(-60) })
    ).toEqual({ opened: false, reason: "bad_start" });
    expect(useWorkspaceStore.getState().incidentCommanders).toEqual([]);
  });
});
