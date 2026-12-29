import {
  DENIAL,
  DISCLOSURE,
  ELEVATION,
  REPUDIATION,
  SHIELD_HOLDS,
  SHIELD_OPEN,
  SHIELD_RISING,
  SIGNED_FOR,
  SPOOFING,
  TAMPERING,
} from "@/lib/ink/drawings/options/threat-model";
import type { InkDrawing } from "@/lib/ink/types";
import type { ThreatStatus as Status, ThreatStride as Stride } from "@/lib/stores/workspace-types";

/** The six ways STRIDE names, in its own order, each with its letter and its picture. */
export const STRIDE_OPTIONS: { value: Stride; tag: string; label: string; art: InkDrawing }[] = [
  { value: "spoofing", tag: "S", label: "Spoofing", art: SPOOFING },
  { value: "tampering", tag: "T", label: "Tampering", art: TAMPERING },
  { value: "repudiation", tag: "R", label: "Repudiation", art: REPUDIATION },
  {
    value: "information_disclosure",
    tag: "I",
    label: "Information Disclosure",
    art: DISCLOSURE,
  },
  { value: "denial_of_service", tag: "D", label: "Denial of Service", art: DENIAL },
  { value: "elevation_of_privilege", tag: "E", label: "Elevation of Privilege", art: ELEVATION },
];

const BY_VALUE = new Map<string, (typeof STRIDE_OPTIONS)[number]>(
  STRIDE_OPTIONS.map((o) => [o.value, o])
);

/**
 * Normalise a possibly-stale persisted category into a valid one.
 * A hand-edited localStorage payload (or a schema migration that left
 * an old category alias behind) used to render the badge as
 * "undefined · undefined", masking the threat entirely. Default to
 * `spoofing` so the row remains visible and editable.
 */
export const strideOf = (value: unknown) =>
  BY_VALUE.get(typeof value === "string" ? value : "") ?? STRIDE_OPTIONS[0];

export const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "mitigating", label: "Mitigating" },
  { value: "mitigated", label: "Mitigated" },
  { value: "accepted", label: "Accepted" },
];

/** What stands between the threat and the service. */
export const STATUS_ART: Record<Status, InkDrawing> = {
  open: SHIELD_OPEN,
  mitigating: SHIELD_RISING,
  mitigated: SHIELD_HOLDS,
  accepted: SIGNED_FOR,
};
