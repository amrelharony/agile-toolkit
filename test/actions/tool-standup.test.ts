/**
 * tool.standup.* action coverage.
 *
 *   1. list_state (read) + resolve_blocker (write w/ mcpHandler, no confirm)
 *   2. list_state reports submitted vs missing roster members, and splits
 *      open vs resolved blockers, for the requested day
 *   3. resolve_blocker flips blockerResolved, is idempotent, and returns
 *      {updated:false} for an unknown id
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { StandupEntry, TeamMember } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

import "@/lib/actions/tools/async-standup";
import "@/lib/actions/tools/standup";

function ctx() {
  return { userId: "test-user", source: "agent" as const, squadProfileIds: [] as string[] };
}

const TODAY = todayLocalISO();

function seed(partial: Partial<StandupEntry> & Pick<StandupEntry, "id" | "member">): StandupEntry {
  return {
    date: TODAY,
    yesterday: "y",
    today: "t",
    blockers: "",
    timestamp: Date.now(),
    ...partial,
  };
}

function member(id: string, name: string): TeamMember {
  return { id, name } as TeamMember;
}

describe("tool.standup — registration", () => {
  it("registers list_state (read) and resolve_blocker (write + mcpHandler, no confirm)", () => {
    expect(registry.get("tool.standup.list_state")?.category).toBe("read");
    expect(registry.get("tool.standup.resolve_blocker")?.category).toBe("write");
    expect(registry.get("tool.standup.resolve_blocker")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.standup.resolve_blocker")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.standup.list_state", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ standupEntries: [], teamMembers: [] });
  });

  it("reports submitted vs missing roster members and splits blockers", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Alice"), member("m2", "Bob"), member("m3", "Carol")],
    });
    useWorkspaceStore.getState().upsertStandupEntry(seed({ id: "e1", member: "Alice" }));
    useWorkspaceStore
      .getState()
      .upsertStandupEntry(seed({ id: "e2", member: "Bob", blockers: "blocked on infra" }));
    useWorkspaceStore
      .getState()
      .upsertStandupEntry(
        seed({ id: "e3", member: "Carol", blockers: "was blocked", blockerResolved: true })
      );

    const action = registry.get("tool.standup.list_state");
    const r = (await action!.handler({}, ctx())) as {
      todaysCount: number;
      submittedToday: string[];
      missingMembers: string[];
      openBlockers: StandupEntry[];
      resolvedBlockers: StandupEntry[];
    };
    expect(r.todaysCount).toBe(3);
    expect(r.submittedToday.sort()).toEqual(["Alice", "Bob", "Carol"]);
    expect(r.missingMembers).toEqual([]);
    expect(r.openBlockers.map((e) => e.member)).toEqual(["Bob"]);
    expect(r.resolvedBlockers.map((e) => e.member)).toEqual(["Carol"]);
  });

  it("lists roster members who have not submitted for the day", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Alice"), member("m2", "Bob")],
    });
    useWorkspaceStore.getState().upsertStandupEntry(seed({ id: "e1", member: "Alice" }));

    const action = registry.get("tool.standup.list_state");
    const r = (await action!.handler({}, ctx())) as { missingMembers: string[] };
    expect(r.missingMembers).toEqual(["Bob"]);
  });

  it("scopes to the requested date", async () => {
    useWorkspaceStore.getState().upsertStandupEntry(seed({ id: "e1", member: "Alice" }));
    useWorkspaceStore
      .getState()
      .upsertStandupEntry(seed({ id: "old", member: "Old", date: "2026-01-01" }));

    const action = registry.get("tool.standup.list_state");
    const r = (await action!.handler({ date: "2026-01-01" }, ctx())) as {
      todaysCount: number;
      submittedToday: string[];
    };
    expect(r.todaysCount).toBe(1);
    expect(r.submittedToday).toEqual(["Old"]);
  });
});

describe("tool.standup.resolve_blocker", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ standupEntries: [], teamMembers: [] });
  });

  it("flips blockerResolved and returns {updated: true}", async () => {
    useWorkspaceStore
      .getState()
      .upsertStandupEntry(seed({ id: "e1", member: "Bob", blockers: "infra" }));

    const action = registry.get("tool.standup.resolve_blocker");
    const r = (await action!.handler({ id: "e1" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(true);
    const stored = (useWorkspaceStore.getState().standupEntries ?? []).find((e) => e.id === "e1");
    expect(stored?.blockerResolved).toBe(true);
  });

  it("is idempotent on an already-resolved entry", async () => {
    useWorkspaceStore
      .getState()
      .upsertStandupEntry(
        seed({ id: "e1", member: "Bob", blockers: "infra", blockerResolved: true })
      );

    const action = registry.get("tool.standup.resolve_blocker");
    const r = (await action!.handler({ id: "e1" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(true);
  });

  it("returns {updated: false} for an unknown id", async () => {
    const action = registry.get("tool.standup.resolve_blocker");
    const r = (await action!.handler({ id: "nope" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(false);
  });
});

describe("tool.standup.resolve_blocker — said again after it was resolved", () => {
  it("reopens the last time only", async () => {
    const EARLIER = todayLocalISO(new Date(Date.now() - 19 * 24 * 60 * 60 * 1000));
    const words = { member: "Ana", blockers: "Waiting for review" };
    useWorkspaceStore.setState({
      standupEntries: [seed({ id: "old", ...words, date: EARLIER })],
      asyncUpdates: [],
      teamMembers: [],
    });
    const resolve = registry.get("tool.standup.resolve_blocker")!;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    try {
      await resolve.handler({ id: "old" }, ctx());
      vi.setSystemTime(Date.now() + 60_000);
      useWorkspaceStore.getState().upsertStandupEntry(seed({ id: "new", ...words }));
      expect(await resolve.handler({ id: "new" }, ctx())).toEqual({ updated: true, days: 1 });
      expect(await resolve.handler({ id: "new", resolved: false }, ctx())).toEqual({
        updated: true,
        days: 1,
      });
    } finally {
      vi.useRealTimers();
    }
    const open = (useWorkspaceStore.getState().standupEntries ?? []).filter(
      (e) => !e.blockerResolved
    );
    expect(open.map((e) => e.id)).toEqual(["new"]);
    // Nothing of the resolve is left on it.
    expect("blockerResolvedAt" in open[0]).toBe(false);
  });
});

describe("tool.standup — one blocker said on several days", () => {
  const YESTERDAY = todayLocalISO(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const words = { member: "Ana", blockers: "Waiting for the test keys" };
  const open = () =>
    (useWorkspaceStore.getState().standupEntries ?? [])
      .filter((e) => !e.blockerResolved)
      .map((e) => e.id)
      .sort();
  beforeEach(() => {
    useWorkspaceStore.setState({
      standupEntries: [seed({ id: "y1", ...words, date: YESTERDAY }), seed({ id: "t1", ...words })],
      asyncUpdates: [],
      teamMembers: [],
    });
  });

  it("list_state gives it once, with the day it was first raised", async () => {
    const r = (await registry.get("tool.standup.list_state")!.handler({}, ctx())) as {
      openBlockers: (StandupEntry & { raisedOn: string })[];
    };
    expect(r.openBlockers.map((e) => [e.id, e.raisedOn])).toEqual([["t1", YESTERDAY]]);
  });

  it("the lists say who can clear it and where it was sent, given on an earlier day", async () => {
    const sentTo = [
      { route: "impediment" as const, targetId: "imp-1", at: `${YESTERDAY}T09:00:00.000Z` },
    ];
    const first = { mode: "async" as const, blockerDri: "Bo", sentTo };
    useWorkspaceStore.setState({
      standupEntries: [
        seed({ id: "y1", ...words, date: YESTERDAY, ...first }),
        seed({ id: "t1", ...words, mode: "live" }),
      ],
    });
    const row = { raisedOn: YESTERDAY, blockerDri: "Bo", sentTo };
    expect(await registry.get("tool.standup.list_state")!.handler({}, ctx())).toMatchObject({
      openBlockers: [{ id: "t1", ...row }],
    });
    useWorkspaceStore.setState((s) => ({
      standupEntries: s.standupEntries!.map((e) =>
        e.id === "t1" ? { ...e, mode: "async", blockerDri: "Bo" } : e
      ),
    }));
    expect(await registry.get("tool.async_standup.list_state")!.handler({}, ctx())).toMatchObject({
      todaysBlockers: [{ id: "t1", ...row }],
    });
  });

  it("resolve_blocker closes and reopens every day's copy, from any of them", async () => {
    const resolve = registry.get("tool.standup.resolve_blocker")!;
    expect(await resolve.handler({ id: "y1" }, ctx())).toEqual({ updated: true, days: 2 });
    expect(open()).toEqual([]);
    expect(await resolve.handler({ id: "t1", resolved: false }, ctx())).toEqual({
      updated: true,
      days: 2,
    });
    expect(open()).toEqual(["t1", "y1"]);
  });
});
