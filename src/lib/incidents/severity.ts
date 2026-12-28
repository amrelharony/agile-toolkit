/**
 * Changing how bad an incident is, shared by the Incident Commander page and
 * its agent action.
 *
 * The first level is a guess made in a hurry. It goes up or down as the team
 * learns more, and is settled afterwards for one already over:
 * https://docs.incident.io/incidents/severities
 * The timeline keeps the old level, since that decided who was called.
 */

import { SEVERITY_LABEL } from "@/app/(tools)/incident-commander/constants";
import type {
  Incident,
  IncidentSeverity,
  IncidentTimelineEntry,
} from "@/lib/stores/workspace-types";

/** The incident at its new level with a line on its timeline, or null at the level it already has. */
export function withSeverity(
  incident: Incident,
  severity: IncidentSeverity,
  note: Omit<IncidentTimelineEntry, "text">
): Incident | null {
  if (incident.severity === severity) return null;
  const from = SEVERITY_LABEL[incident.severity];
  const text = `Severity changed from ${from} to ${SEVERITY_LABEL[severity]}.`;
  return { ...incident, severity, timeline: [...incident.timeline, { ...note, text }] };
}
