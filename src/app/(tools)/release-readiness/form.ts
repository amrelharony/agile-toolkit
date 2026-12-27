/**
 * Release Readiness: the drafts behind the add form, the release editor and
 * the gate editor, their checks, and how saved values land on a release.
 * Pure.
 *
 * The old form saved a release planned for today when no date was picked,
 * and ignored an Add with no name without saying why. Now both are
 * required and say so; the planned date can be in the past (a release
 * logged late) and is never filled in for the user.
 */

import type { Release } from "@/lib/stores/workspace-types";
import { movePlan } from "@/lib/releases/plans";
import { isIsoDate } from "@/lib/sprints/calendar";
import { editedOver } from "@/lib/utils/edited-over";
import type { FormErrors, Validation } from "@/lib/utils/form";

/** Caps, as the agent actions enforce them (tool.release_readiness.add_release). */
export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 2000;
export const GATE_LABEL_MAX = 80;
export const GATE_DESCRIPTION_MAX = 200;

export interface ReleaseDraft {
  name: string;
  /** "YYYY-MM-DD", or "" until picked. */
  plannedDate: string;
  description: string;
  /** The release it was an unplanned fix for, "" for none. Asked once it has gone out. */
  fixes: string;
}

export type ReleaseField = keyof ReleaseDraft;

export interface ReleaseValues {
  name: string;
  plannedDate: string;
  description?: string;
  fixes?: string;
}

export const EMPTY_RELEASE: ReleaseDraft = {
  name: "",
  plannedDate: "",
  description: "",
  fixes: "",
};

/** One line, trimmed: pasted line breaks become spaces. */
const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** Check a release draft: a name and a planned day, nothing defaulted. */
export function validateRelease(d: ReleaseDraft): Validation<ReleaseValues, ReleaseField> {
  const errors: FormErrors<ReleaseField> = {};
  const name = oneLine(d.name);
  const description = d.description.trim();
  if (!name) errors.name = "Name the release, e.g. v3.4 Checkout redesign.";
  else if (name.length > NAME_MAX) errors.name = `Keep the name to ${NAME_MAX} characters.`;
  if (!d.plannedDate) errors.plannedDate = "Pick the day it is planned to ship.";
  else if (!isIsoDate(d.plannedDate)) errors.plannedDate = "Use a date like 2026-11-05.";
  // A slip in the year ("0202") is a date to a date box.
  else if (!/^20\d\d-/.test(d.plannedDate)) errors.plannedDate = "Check the year.";
  if (description.length > DESCRIPTION_MAX)
    errors.description = `Keep the description to ${DESCRIPTION_MAX} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      name,
      plannedDate: d.plannedDate,
      ...(description ? { description } : {}),
      ...(d.fixes ? { fixes: d.fixes } : {}),
    },
  };
}

/** The editor's draft for a stored release. */
export function draftFrom(r: Release): ReleaseDraft {
  return {
    name: typeof r.name === "string" ? r.name : "",
    plannedDate: isIsoDate(r.plannedDate) ? r.plannedDate.slice(0, 10) : "",
    description: r.description ?? "",
    fixes: r.fixes ?? "",
  };
}

/**
 * What the editor saves: its values over the release as it is now (`now`),
 * only where they differ from what it opened with. Saving every box put back
 * a date that another tab had changed since.
 */
export function editedRelease(now: Release, opened: ReleaseDraft, v: ReleaseValues): ReleaseValues {
  const { description, fixes, ...rest } = editedOver<ReleaseDraft>(draftFrom(now), opened, {
    ...v,
    description: v.description ?? "",
    fixes: v.fixes ?? "",
  });
  return { ...rest, ...(description ? { description } : {}), ...(fixes ? { fixes } : {}) };
}

/** A new release in planning, every gate open, its first plan dated `today`. */
export function newRelease(v: ReleaseValues, id: string, today: string): Release {
  return {
    id,
    status: "planning",
    gates: {},
    ...v,
    plans: movePlan({ plannedDate: "", plans: [] }, v.plannedDate, today),
  };
}

/** `r` with the editor's values, a new planned date logged on `today`; unchanged: the same object. */
export function applyRelease(r: Release, v: ReleaseValues, today: string): Release {
  if (
    r.name === v.name &&
    r.plannedDate === v.plannedDate &&
    (r.description ?? "") === (v.description ?? "") &&
    (r.fixes ?? "") === (v.fixes ?? "")
  ) {
    return r;
  }
  const { description, fixes, ...rest } = r;
  void description;
  void fixes;
  return {
    ...rest,
    name: v.name,
    plannedDate: v.plannedDate,
    ...(r.plannedDate !== v.plannedDate ? { plans: movePlan(r, v.plannedDate, today) } : {}),
    ...(v.description ? { description: v.description } : {}),
    ...(v.fixes ? { fixes: v.fixes } : {}),
  };
}

/* ── A gate in the team's list ──────────────────────────────────────── */

export interface GateDraft {
  label: string;
  description: string;
}

export type GateField = keyof GateDraft;

export interface GateValues {
  label: string;
  description?: string;
}

export const EMPTY_GATE: GateDraft = { label: "", description: "" };

/** The editor's draft for a gate on the list. */
export const gateDraftFrom = (g: { label: string; description?: string }): GateDraft => ({
  label: g.label,
  description: g.description ?? "",
});

/** `editedRelease` for a gate. */
export function editedGate(now: GateDraft, opened: GateDraft, v: GateValues): GateValues {
  const { label, description } = editedOver<GateDraft>(now, opened, gateDraftFrom(v));
  return description ? { label, description } : { label };
}

/** A gate needs a name; `taken` holds the labels of the gates already on the list. */
export function validateGate(
  d: GateDraft,
  taken: readonly string[] = []
): Validation<GateValues, GateField> {
  const errors: FormErrors<GateField> = {};
  const label = oneLine(d.label);
  const description = oneLine(d.description);
  if (!label) errors.label = "Name the gate, e.g. Smoke test in staging.";
  else if (label.length > GATE_LABEL_MAX) errors.label = `Keep it to ${GATE_LABEL_MAX} characters.`;
  else if (taken.some((t) => t.trim().toLowerCase() === label.toLowerCase()))
    errors.label = "There is a gate with that name already.";
  if (description.length > GATE_DESCRIPTION_MAX)
    errors.description = `Keep it to ${GATE_DESCRIPTION_MAX} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, values: { label, ...(description ? { description } : {}) } };
}
