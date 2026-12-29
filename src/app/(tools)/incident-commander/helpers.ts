/**
 * Incident Commander — duration formatting + MTTR helpers. Pure, NaN/negative
 * guarded. No React.
 */

import type { Incident, IncidentStatus } from "./types";

export function formatDuration(ms: number): string {
  // Guard NaN as well as negative: a malformed `openedAt`/`resolvedAt`
  // (e.g. from a hand-edited JSON import) yields NaN ms, and `NaN < 0` is
  // false — without this the card rendered the literal "NaNh NaNm".
  // Mirrors the Number.isFinite guard in mttrHours below.
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function mttrHours(i: Incident): number | null {
  if (i.status !== "resolved" || !i.resolvedAt) return null;
  const ms = new Date(i.resolvedAt).getTime() - new Date(i.openedAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms / 3_600_000;
}

/**
 * The email's promise of the next update, by the severity matrix: SEV-1
 * and SEV-2 within 30 minutes, SEV-3 in business hours, SEV-4 when it
 * changes; and no time until a commander is named to keep it.
 */
export function nextUpdateLine(i: Pick<Incident, "severity" | "commander">): string {
  if (!i.commander) return "We will follow up once an incident commander is named.";
  if (i.severity === "sev1" || i.severity === "sev2") {
    return "We will follow up with another update within 30 minutes or sooner if status changes.";
  }
  if (i.severity === "sev3") {
    return "We will follow up during business hours, or sooner if status changes.";
  }
  return "We will follow up when the status changes.";
}

/** The timeline note a status change adds, on the page and from the agents. */
export function statusEntryText(status: IncidentStatus): string {
  return `Status set to ${status}.`;
}

/** The status a timeline note says was set, or null for any other note. */
export function statusOfEntry(text: string): IncidentStatus | null {
  const all: IncidentStatus[] = ["active", "mitigated", "resolved"];
  return all.find((status) => statusEntryText(status) === text) ?? null;
}

/** An ISO time as a datetime-local input holds it: local, to the minute. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function nowIso(): string {
  return new Date().toISOString();
}
