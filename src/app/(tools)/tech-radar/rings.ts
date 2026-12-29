import type { InkDrawing } from "@/lib/ink/types";
import {
  ANGLE_BRACKETS,
  COMPASSES,
  PLATFORM_STACK,
  RING_ADOPT,
  RING_ASSESS,
  RING_HOLD,
  RING_TRIAL,
  SPANNER,
} from "@/lib/ink/drawings/options/tech-radar";

export type Ring = "adopt" | "trial" | "assess" | "hold";
export type Quadrant = "languages_frameworks" | "tools" | "platforms" | "techniques";

/** The rings from the middle out: the colour of their dots, their slips' paint and their picture. */
export const RINGS: {
  id: Ring;
  label: string;
  color: string;
  note: string;
  art: InkDrawing;
}[] = [
  {
    id: "adopt",
    label: "Adopt",
    color: "var(--success)",
    note: "var(--pigment-success)",
    art: RING_ADOPT,
  },
  {
    id: "trial",
    label: "Trial",
    color: "var(--info)",
    note: "var(--pigment-info)",
    art: RING_TRIAL,
  },
  {
    id: "assess",
    label: "Assess",
    color: "var(--accent3)",
    note: "var(--pigment-accent3)",
    art: RING_ASSESS,
  },
  {
    id: "hold",
    label: "Hold",
    color: "var(--danger)",
    note: "var(--pigment-danger)",
    art: RING_HOLD,
  },
];

export const RING_INDEX: Record<Ring, number> = {
  adopt: 0,
  trial: 1,
  assess: 2,
  hold: 3,
};

export const QUADRANTS: { id: Quadrant; label: string; art: InkDrawing }[] = [
  { id: "languages_frameworks", label: "Languages & Frameworks", art: ANGLE_BRACKETS },
  { id: "tools", label: "Tools", art: SPANNER },
  { id: "platforms", label: "Platforms", art: PLATFORM_STACK },
  { id: "techniques", label: "Techniques", art: COMPASSES },
];

// Quadrant index 0..3 maps to angular sector (top-right, bottom-right,
// bottom-left, top-left) in standard radar orientation.
export const QUADRANT_INDEX: Record<Quadrant, number> = {
  languages_frameworks: 0,
  tools: 1,
  platforms: 2,
  techniques: 3,
};
