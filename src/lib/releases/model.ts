/**
 * What went out and when: every ship of every release, the reopened ones'
 * earlier ships included, so the on-time rate, the change-failure rate and
 * DORA's deployment frequency count the same deployments. Shared by the
 * Release Readiness page, its agent actions and DORA. Pure.
 */

import type { Release, ReleaseReadiness } from "@/lib/stores/workspace-types";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { gatesOf, teamGates } from "./gates";
import { planMoves } from "./plans";

/**
 * Whether a release went out: shipped, or rolled back after shipping (it
 * keeps its ship date). One rolled back straight from planning never went out.
 */
export function wentOut(r: Pick<Release, "status" | "shippedDate">): boolean {
  return r.status === "shipped" || (r.status === "rolled_back" && Boolean(r.shippedDate));
}

/** One time a release went out. */
export interface ShipEvent {
  releaseId: string;
  name: string;
  /** The day it was planned for last. */
  plannedDate: string;
  /** The day it was planned for first, and how often that moved (./plans). */
  firstPlannedDate: string;
  moves: number;
  shippedDate: string;
  rolledBack: boolean;
  rolledBackAt?: string;
  /** It was an unplanned fix for this release (a hotfix). */
  fixes?: string;
  /** The first release that was an unplanned fix for it. */
  fixedBy?: { releaseId: string; name: string; shippedDate: string };
  /** Gates still open when it shipped. */
  gatesOpen: number;
  gatesTotal: number;
  /** The ids of those open gates. */
  skippedGateIds: string[];
}

/**
 * Whether a ship failed in production: rolled back, or fixed by a later
 * release. DORA counts both (https://dora.dev/guides/dora-metrics/); a team
 * that fixes forward never rolls back, and read 0% failures with one in four
 * releases needing a hotfix.
 */
export const shipFailed = (e: Pick<ShipEvent, "rolledBack" | "fixedBy">): boolean =>
  e.rolledBack || e.fixedBy !== undefined;

interface Ship {
  plannedDate: string;
  plans?: Release["plans"];
  fixes?: string;
  shippedDate?: string;
  rolledBack: boolean;
  rolledBackAt?: string;
  gateIds?: string[];
  gateSnapshot?: Release["gateSnapshot"];
  gates: Record<string, boolean>;
  gatesOpenAtShip?: number;
}

/** A release's ships: its earlier ones (kept when it was reopened), then its current one if it went out. */
function shipsOf(r: Release): Ship[] {
  const ships: Ship[] = (r.previousShips ?? []).map((s) => ({
    // Judged against its own plan: a re-plan for the next try isn't this one's.
    plannedDate: s.plannedDate || r.plannedDate,
    plans: s.plans,
    fixes: s.fixes,
    shippedDate: s.shippedDate,
    rolledBack: Boolean(s.rolledBackAt),
    rolledBackAt: s.rolledBackAt,
    gateIds: s.gateIds,
    gateSnapshot: s.gateSnapshot,
    gates: s.gates ?? {},
    gatesOpenAtShip: s.gatesOpenAtShip,
  }));
  if (wentOut(r)) {
    ships.push({
      plannedDate: r.plannedDate,
      plans: r.plans,
      fixes: r.fixes,
      shippedDate: r.shippedDate,
      rolledBack: r.status === "rolled_back",
      rolledBackAt: r.rolledBackAt,
      gateIds: r.gateIds,
      gateSnapshot: r.gateSnapshot,
      gates: r.gates ?? {},
      gatesOpenAtShip: r.gatesOpenAtShip,
    });
  }
  return ships.filter((s) => Boolean(s.shippedDate));
}

/** A chain of current fixes may never lead back to the release being edited. */
export function fixChain(predecessors: ReadonlyMap<string, string | undefined>, fixes: string) {
  const seen = new Set<string>();
  let current: string | undefined = fixes;
  while (current) {
    if (seen.has(current)) break;
    seen.add(current);
    current = predecessors.get(current);
  }
  return seen;
}

export function circularFix(doc: ReleaseReadiness, id: string, fixes: string): boolean {
  return fixChain(new Map(doc.releases.map((r) => [r.id, r.fixes])), fixes).has(id);
}

/** Every ship, oldest first by ship date. */
export function shipEvents(doc: ReleaseReadiness | undefined): ShipEvent[] {
  const events: ShipEvent[] = [];
  for (const r of doc?.releases ?? []) {
    for (const ship of shipsOf(r)) {
      const defs = gatesOf(
        { status: "shipped", gateIds: ship.gateIds, gateSnapshot: ship.gateSnapshot },
        doc
      );
      const skipped = defs.filter((g) => !ship.gates[g.id]).map((g) => g.id);
      const plan = planMoves(ship, ship.shippedDate);
      events.push({
        releaseId: r.id,
        name: r.name,
        plannedDate: ship.plannedDate,
        firstPlannedDate: plan.first,
        moves: plan.moves,
        shippedDate: ship.shippedDate as string,
        rolledBack: ship.rolledBack,
        ...(ship.rolledBackAt ? { rolledBackAt: ship.rolledBackAt } : {}),
        ...(ship.fixes && ship.fixes !== r.id ? { fixes: ship.fixes } : {}),
        gatesOpen: ship.gatesOpenAtShip ?? skipped.length,
        gatesTotal: defs.length,
        skippedGateIds: skipped,
      });
    }
  }
  events.sort((a, b) => a.shippedDate.localeCompare(b.shippedDate));
  // A fix marks the last ship of the release it names, up to its own day.
  const predecessor = new Map<ShipEvent, ShipEvent>();
  for (const fix of events) {
    if (!fix.fixes) continue;
    const failed = events
      .filter((e) => e.releaseId === fix.fixes && day(e.shippedDate) <= day(fix.shippedDate))
      .pop();
    // Older imports can contain loops. Count only links that do not close
    // a cycle, using actual shipments so a reopened release is distinct.
    if (!failed) continue;
    let cursor: ShipEvent | undefined = failed;
    while (cursor && cursor !== fix) cursor = predecessor.get(cursor);
    if (cursor === fix) {
      delete fix.fixes;
      continue;
    }
    predecessor.set(fix, failed);
    if (!failed.fixedBy) {
      failed.fixedBy = { releaseId: fix.releaseId, name: fix.name, shippedDate: fix.shippedDate };
    }
  }
  return events;
}

const day = (iso: string) => iso.slice(0, 10);

/** Ships dated `from` to `to` (YYYY-MM-DD, both included). */
export function shippedBetween(
  events: readonly ShipEvent[],
  from: string,
  to: string
): ShipEvent[] {
  return events.filter((e) => day(e.shippedDate) >= from && day(e.shippedDate) <= to);
}

export interface OnTimeRate {
  /** % of ships that went out by their planned date, or null with none. */
  pct: number | null;
  /** Ships counted. */
  shipped: number;
  onTime: number;
  /** Of them, rolled back. */
  rolledBack: number;
  /** Not rolled back, but fixed by a later release (a hotfix). */
  fixed: number;
  /** Ships whose planned date moved. */
  moved: number;
  /** Ships that went out by the day they were first planned for. */
  onTimeFirst: number;
  /** Days late against that first day, on average over the ones late against it; null with none. */
  avgDaysPastFirst: number | null;
}

/**
 * "% on time" over every ship: against the date it had last, and beside it
 * against the first one. A rolled-back ship still went out, so it counts.
 */
export function onTimeRate(events: readonly ShipEvent[]): OnTimeRate {
  const onTime = events.filter((e) => day(e.shippedDate) <= e.plannedDate).length;
  const late = events
    .map((e) => {
      const from = isoDayNumber(e.firstPlannedDate);
      const to = isoDayNumber(day(e.shippedDate));
      return from === null || to === null ? 0 : to - from;
    })
    .filter((d) => d > 0);
  return {
    fixed: events.filter((e) => !e.rolledBack && e.fixedBy).length,
    moved: events.filter((e) => e.moves > 0).length,
    onTimeFirst: events.length - late.length,
    avgDaysPastFirst: late.length === 0 ? null : late.reduce((a, b) => a + b, 0) / late.length,
    pct: events.length === 0 ? null : (onTime / events.length) * 100,
    shipped: events.length,
    onTime,
    rolledBack: events.filter((e) => e.rolledBack).length,
  };
}

export interface ReleaseStats extends OnTimeRate {
  /** Mean gates still open at ship; null with no ships. */
  avgGatesOpen: number | null;
  /** How often each gate was open at ship, out of the ships it applied to; most skipped first. */
  skippedByGate: { gateId: string; label?: string; skipped: number; of: number }[];
}

/** The numbers Release Readiness shows, over every ship. */
export function releaseStats(doc: ReleaseReadiness | undefined): ReleaseStats {
  const events = shipEvents(doc);
  const labels = new Map(teamGates(doc).map((g) => [g.id, g.label]));
  const tally = new Map<string, ReleaseStats["skippedByGate"][number]>();
  for (const r of doc?.releases ?? []) {
    for (const ship of shipsOf(r)) {
      for (const g of gatesOf(
        { status: "shipped", gateIds: ship.gateIds, gateSnapshot: ship.gateSnapshot },
        doc
      )) {
        const key = JSON.stringify([g.id, g.label]);
        const label = ship.gateSnapshot && labels.get(g.id) !== g.label ? { label: g.label } : {};
        const t = tally.get(key) ?? { gateId: g.id, ...label, skipped: 0, of: 0 };
        t.of++;
        if (!ship.gates[g.id]) t.skipped++;
        tally.set(key, t);
      }
    }
  }
  return {
    ...onTimeRate(events),
    avgGatesOpen:
      events.length === 0 ? null : events.reduce((a, e) => a + e.gatesOpen, 0) / events.length,
    skippedByGate: Array.from(tally.values()).sort(
      (a, b) => b.skipped - a.skipped || a.gateId.localeCompare(b.gateId)
    ),
  };
}
