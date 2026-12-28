/**
 * What the threat registry's tiles, its AI prompts and
 * tool.threat_model.list_state say about the same threats.
 *
 * The mitigation rate leaves accepted threats out, on both sides: a team
 * that owns up to living with a small one shouldn't be marked down for it.
 * That alone let the rate reach 100% by accepting the worst threats, so the
 * rate is green only when no severe threat is open, being mitigated or
 * accepted, and the accepted severe ones are named beside it. Who accepted
 * one and why has no field of its own, so nothing here says it was a good
 * call. Pure and server-safe.
 */

import type { Threat, ThreatStride } from "@/lib/stores/workspace-types";

/** From this severity on a threat is severe: the page's "Critical (4-5)". */
export const SEVERE = 4;
/** The rate a green tile needs. */
export const GREEN_RATE = 0.6;
/** Accepted severe threats named in the sentence; the rest are counted. */
const NAMED = 5;

export const STRIDE_OPTIONS: { value: ThreatStride; label: string }[] = [
  { value: "spoofing", label: "Spoofing" },
  { value: "tampering", label: "Tampering" },
  { value: "repudiation", label: "Repudiation" },
  { value: "information_disclosure", label: "Information Disclosure" },
  { value: "denial_of_service", label: "Denial of Service" },
  { value: "elevation_of_privilege", label: "Elevation of Privilege" },
];

export const STRIDE_LABEL: Record<ThreatStride, string> = Object.fromEntries(
  STRIDE_OPTIONS.map((o) => [o.value, o.label])
) as Record<ThreatStride, string>;

/**
 * Normalise a possibly-stale persisted category into a valid one. A
 * hand-edited payload (or a schema migration that left an old category
 * alias behind) used to render the badge as "undefined · undefined",
 * masking the threat entirely. Default to `spoofing` so the row remains
 * visible and editable.
 */
export function safeStride(value: unknown): ThreatStride {
  return typeof value === "string" && value in STRIDE_LABEL ? (value as ThreatStride) : "spoofing";
}

/** A stored severity as a whole number from 1 to 5; one that can't be read is a 3. */
export function severityOf(value: unknown): number {
  const raw = Number(value);
  return Number.isFinite(raw) ? Math.min(5, Math.max(1, Math.round(raw))) : 3;
}

export interface ThreatSummary {
  /** Status "open" (not yet being mitigated). */
  open: number;
  accepted: number;
  /** Level 4 and 5 threats open or being mitigated. */
  severeOpen: number;
  /** Level 4 and 5 threats the team accepted, worst first. */
  severeAccepted: Threat[];
  /** Mitigated over all but the accepted ones, 0–1; null with none of those. */
  rate: number | null;
  /** Whether the rate may show as good. */
  green: boolean;
  /** "3 of 5 mitigated, 2 severe not yet, 1 accepted left out"; null without threats. */
  rateText: string | null;
  /** The accepted severe threats by name; null with none. */
  acceptedText: string | null;
  /** Both in one line, for a report or an agent: "No threats yet." without any. */
  note: string;
}

const threatName = (t: Threat) =>
  `${t.service}, ${STRIDE_LABEL[safeStride(t.category)]} (${severityOf(t.severity)})`;

function acceptedSentence(severe: readonly Threat[]): string | null {
  if (severe.length === 0) return null;
  const one = severe.length === 1;
  const names = severe.slice(0, NAMED).map(threatName);
  if (severe.length > NAMED) names.push(`and ${severe.length - NAMED} more`);
  return `${severe.length} severe ${one ? "threat is" : "threats are"} accepted, not fixed: ${names.join("; ")}. ${one ? "It is" : "They are"} not in the critical count or the rate.`;
}

export function threatSummary(threats: readonly Threat[]): ThreatSummary {
  const severe = (t: Threat) => severityOf(t.severity) >= SEVERE;
  const accepted = threats.filter((t) => t.status === "accepted");
  const counted = threats.filter((t) => t.status !== "accepted");
  const mitigated = counted.filter((t) => t.status === "mitigated").length;
  const severeOpen = counted.filter((t) => t.status !== "mitigated" && severe(t)).length;
  const severeAccepted = accepted
    .filter(severe)
    .sort((a, b) => severityOf(b.severity) - severityOf(a.severity));
  const rate = counted.length > 0 ? mitigated / counted.length : null;
  const parts = [
    counted.length > 0 ? `${mitigated} of ${counted.length} mitigated` : null,
    severeOpen > 0 ? `${severeOpen} severe not yet` : null,
    accepted.length > 0 ? `${accepted.length} accepted left out` : null,
  ].filter((p): p is string => p !== null);
  const rateText = parts.length > 0 ? parts.join(", ") : null;
  const acceptedText = acceptedSentence(severeAccepted);
  return {
    open: threats.filter((t) => t.status === "open").length,
    accepted: accepted.length,
    severeOpen,
    severeAccepted,
    rate,
    green: rate !== null && rate >= GREEN_RATE && severeOpen === 0 && severeAccepted.length === 0,
    rateText,
    acceptedText,
    note: rateText
      ? `Mitigation: ${rateText}.${acceptedText ? ` ${acceptedText}` : ""}`
      : "No threats yet.",
  };
}
