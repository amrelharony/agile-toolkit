/**
 * Polarity Map — what a polarity is made of. The page draws a polarity only
 * with both poles: a Polarity row ({title, greaterPurpose, deeperFear}) and
 * a PolarityPole row per side ({label, upsides, downsides}). The page's
 * Create polarity and the agent's `tool.polarity_map.create_polarity` both
 * build them here, so an agent's polarity is one the page shows. The agent
 * used to write only the Polarity row, which the page never drew.
 */

import type { Polarity, PolarityPole } from "@/lib/stores/workspace-types";

/** Server-side kinds of the two rows (the workspace store's collections). */
export const KIND_POLARITY = "workspace:polarity";
export const KIND_POLARITY_POLE = "workspace:polarityPole";

export const POLE_SIDES = ["left", "right"] as const;
export type PoleSide = (typeof POLE_SIDES)[number];

export interface NewPolarityInput {
  title: string;
  leftPole: string;
  rightPole: string;
  greaterPurpose?: string;
  deeperFear?: string;
}

/**
 * Whether both poles carry one label, trimmed and in any case. A polarity
 * is a tension between two things: one label twice makes two cards that
 * read as one (audit V3 T118).
 */
export function samePoleLabels(input: Partial<NewPolarityInput>): boolean {
  const left = input.leftPole?.trim().toLocaleLowerCase();
  return !!left && left === input.rightPole?.trim().toLocaleLowerCase();
}

/**
 * What the input still lacks, in the page's words ("a left pole label"),
 * including a right label that differs from the left.
 */
export function missingPolarityFields(input: Partial<NewPolarityInput>): string[] {
  return [
    ...(input.title?.trim() ? [] : ["a polarity title"]),
    ...(input.leftPole?.trim() ? [] : ["a left pole label"]),
    ...(input.rightPole?.trim() ? [] : ["a right pole label"]),
    ...(samePoleLabels(input) ? ["a right pole label that differs from the left one"] : []),
  ];
}

/** An empty pole on one side of a polarity. */
export function newPole(
  polarityId: string,
  side: PoleSide,
  label: string,
  makeId: () => string
): PolarityPole {
  return { id: makeId(), polarityId, side, label: label.trim(), upsides: [], downsides: [] };
}

/**
 * A polarity and its two poles, text trimmed and blank anchors dropped.
 * The caller checks missingPolarityFields first.
 */
export function newPolarityWithPoles(
  input: NewPolarityInput,
  makeId: () => string,
  polarityId: string = makeId()
): { polarity: Polarity; poles: [PolarityPole, PolarityPole] } {
  return {
    polarity: {
      id: polarityId,
      title: input.title.trim(),
      greaterPurpose: input.greaterPurpose?.trim() || undefined,
      deeperFear: input.deeperFear?.trim() || undefined,
    },
    poles: [
      newPole(polarityId, "left", input.leftPole, makeId),
      newPole(polarityId, "right", input.rightPole, makeId),
    ],
  };
}

/** The sides a polarity has no pole for yet (the page can't draw it until both exist). */
export function missingPoleSides(polarityId: string, poles: readonly PolarityPole[]): PoleSide[] {
  return POLE_SIDES.filter(
    (side) => !poles.some((p) => p.polarityId === polarityId && p.side === side)
  );
}
