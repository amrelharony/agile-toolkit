import type { CSSProperties } from "react";
import { LINKED_RINGS, MEGAPHONE, ONE_WAY } from "@/lib/ink/drawings/options/scrum-of-scrums";
import { BARRIER } from "@/lib/ink/drawings/options/signs";
import type { InkDrawing } from "@/lib/ink/types";
import type { EntryKind } from "./agenda";

/** Each kind of entry as a picture: in the form's choice and on the agenda's slips. */
export const KIND_ART: Record<EntryKind, InkDrawing> = {
  blocker: BARRIER,
  dependency: LINKED_RINGS,
  decision: ONE_WAY,
  update: MEGAPHONE,
};

const paper = (pigment: string) =>
  ({ "--note": `color-mix(in srgb, ${pigment} 60%, var(--card))` }) as CSSProperties;

/** The paper each kind's slip is written on: pale, since a slip is as wide as the page. */
export const KIND_NOTE: Record<EntryKind, CSSProperties> = {
  blocker: paper("var(--pigment-danger)"),
  dependency: paper("var(--pigment-warning)"),
  decision: paper("var(--pigment-accent3)"),
  update: paper("var(--pigment-accent)"),
};

/** A resolved one needs nobody's eye: plain paper, with the stamp on it. */
export const RESOLVED_NOTE = { "--note": "var(--card)" } as CSSProperties;
