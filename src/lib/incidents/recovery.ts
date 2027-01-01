/**
 * How long incidents hurt, shared by Incident Commander, its agent actions
 * and the DORA Scorecard's "Fill from your data".
 *
 * An incident is over for its users when it is mitigated, so that is where
 * recovery ends; resolved comes later, when the fix is in and confirmed.
 * Incident tools keep the two apart for this reason (FireHydrant's Mitigated
 * is "when users stopped seeing problems"; its time to mitigate and time to
 * resolve both start at Started):
 * https://docs.firehydrant.com/docs/incident-milestones
 *
 * The typical time is a Kaplan-Meier median, so one still going counts as
 * "not recovered after n minutes" instead of being left out, which made the
 * numbers best while the worst incident was still running. Severities are
 * read apart, since a SEV-1 and a SEV-4 aren't worked the same way.
 */

import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { kaplanMeier, type SurvivalCurvePoint } from "@/lib/analytics/survival";
import type { Incident, IncidentSeverity, IncidentStatus } from "@/lib/stores/workspace-types";

export const SEVERITIES = ["sev1", "sev2", "sev3", "sev4"] as const;
/** Incidents are rare, so recovery is read over a year. */
export const RECOVERY_DAYS = 365;
const DAY_MS = 86_400_000;

type Timed = Pick<Incident, "status" | "openedAt" | "mitigatedAt" | "resolvedAt">;

/**
 * When users were well again: mitigated, else resolved. Null while active
 * (one opened again may keep an old stamp), and for one mitigated before the
 * time was recorded.
 */
export function recoveredAt(i: Timed): string | null {
  if (i.status === "active") return null;
  return i.mitigatedAt ?? (i.status === "resolved" ? (i.resolvedAt ?? null) : null);
}

/** Minutes from the start to recovery; null when there is none, or the times run backwards. */
export function recoveryMinutes(i: Timed): number | null {
  const end = recoveredAt(i);
  if (!end) return null;
  const ms = Date.parse(end) - Date.parse(i.openedAt);
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 60_000) : null;
}

/**
 * What a status change writes. The first move to mitigated stamps it, and so
 * does resolved for itself; going back to active clears both, because the
 * users were still, or again, affected.
 */
export function statusPatch(
  i: Timed,
  status: IncidentStatus,
  now: string
): Pick<Incident, "status" | "mitigatedAt" | "resolvedAt"> {
  if (status === "active") return { status, mitigatedAt: undefined, resolvedAt: undefined };
  if (status === "mitigated") {
    return {
      status,
      mitigatedAt: i.status === "mitigated" ? i.mitigatedAt : (recoveredAt(i) ?? now),
      resolvedAt: undefined,
    };
  }
  return {
    status,
    mitigatedAt: i.status === "active" ? undefined : i.mitigatedAt,
    resolvedAt: i.status === "resolved" ? (i.resolvedAt ?? now) : now,
  };
}

/** Why a start time can't be used, or null. `end` is the recovery, when there is one. */
export function startError(
  start: string,
  now: number,
  end: string | null = null,
  timeline: readonly { ts: string }[] = []
): string | null {
  const t = Date.parse(start);
  if (!Number.isFinite(t)) return "Pick a date and time.";
  if (t > now) return "That time hasn't come yet.";
  if (end !== null && t > Date.parse(end)) return "It can't start after it was over.";
  if (timeline.some((entry) => t > Date.parse(entry.ts)))
    return "It can't start after an event in the timeline.";
  return null;
}

export interface RecoveryRow {
  incidents: number;
  recovered: number;
  /** Half recover within this many minutes; null below 5 incidents, or while over half may still run. */
  median: number | null;
  /** 9 in 10 recover within this many minutes; null likewise. */
  p90: number | null;
}

export interface UrgentRecovery extends RecoveryRow {
  /** Incidents at the other two levels, which are left out. */
  leftOut: number;
}

export interface RecoverySummary {
  /**
   * The headline: SEV-1 and SEV-2 only. SEV-3 waits for business hours and
   * SEV-4 for the next sprint, so their time says when the team got to them,
   * not how fast it recovers: six SEV-4s beside five SEV-2s fixed within the
   * hour made "half recover within" nine days.
   */
  urgent: UrgentRecovery;
  all: RecoveryRow;
  /** One for each severity with an incident. */
  rows: (RecoveryRow & { severity: IncidentSeverity })[];
  curve: SurvivalCurvePoint[];
}

const within = (curve: readonly SurvivalCurvePoint[], share: number) =>
  curve.find((p) => p.survival <= 1 - share + 1e-9)?.t ?? null;

function read(incidents: readonly Incident[], now: number) {
  const obs = incidents.flatMap((i) => {
    const done = recoveryMinutes(i);
    if (done !== null) return [{ duration: done, event: true }];
    // Only one still active is known to run; the rest have no usable end.
    const sofar = Math.floor((now - Date.parse(i.openedAt)) / 60_000);
    return i.status === "active" && sofar >= 0 ? [{ duration: sofar, event: false }] : [];
  });
  const curve = kaplanMeier(obs);
  const enough = enoughData(obs.length, "distribution");
  const row = {
    incidents: obs.length,
    recovered: obs.filter((o) => o.event).length,
    median: enough ? within(curve, 0.5) : null,
    p90: enough ? within(curve, 0.9) : null,
  };
  return { row, curve };
}

/** Recovery over the incidents that started in the last RECOVERY_DAYS days, all and by severity. */
export function recoverySummary(incidents: readonly Incident[], now: number): RecoverySummary {
  const recent = incidents.filter((i) => {
    const t = Date.parse(i.openedAt);
    return Number.isFinite(t) && t > now - RECOVERY_DAYS * DAY_MS;
  });
  const rows = SEVERITIES.flatMap((severity) => {
    const { row } = read(
      recent.filter((i) => i.severity === severity),
      now
    );
    return row.incidents > 0 ? [{ severity, ...row }] : [];
  });
  const { row, curve } = read(recent, now);
  const urgent = recent.filter((i) => i.severity === "sev1" || i.severity === "sev2");
  const { row: head } = read(urgent, now);
  return { urgent: { ...head, leftOut: recent.length - urgent.length }, all: row, rows, curve };
}

/** "45 min", "2 h 5 min", "3 days 4 h". */
export function minutesText(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} days ${h % 24} h` : `${d} days`;
}

/** The typical recovery of SEV-1 and SEV-2 in words, or why it can't be said yet. */
export function urgentText({ incidents, median, leftOut }: UrgentRecovery): string {
  const more = MIN_SAMPLE.distribution - incidents;
  const time =
    median !== null
      ? `Half of SEV-1 and SEV-2 recover within ${minutesText(median)}, counting any still active.`
      : enoughData(incidents, "distribution")
        ? "Fewer than half of SEV-1 and SEV-2 have recovered, so there is no typical time yet."
        : `${more} more SEV-1 or SEV-2 ${more === 1 ? "incident" : "incidents"} needed for a typical time.`;
  if (leftOut === 0) return time;
  return `${time} ${leftOut} at SEV-3 or SEV-4 left out: those can wait.`;
}

/**
 * Incidents started in each full week (from Monday, local) since the first
 * one, newest last, 26 at most. The week still running is left out: half a
 * week of incidents looked like a fall.
 */
export function weeklyStarts(incidents: readonly Incident[], now: number): number[] {
  const monday = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  };
  const starts = incidents.map((i) => Date.parse(i.openedAt)).filter((t) => t <= now);
  if (starts.length === 0) return [];
  const first = monday(starts.reduce((a, b) => Math.min(a, b))).getTime();
  const out: number[] = [];
  const end = monday(now);
  while (out.length < 26 && end.getTime() > first) {
    const to = end.getTime();
    end.setDate(end.getDate() - 7);
    const from = end.getTime();
    out.unshift(starts.filter((t) => t >= from && t < to).length);
  }
  return out;
}
