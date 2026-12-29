/**
 * Card colours.
 *
 * A card stores its colour as the hex value the map has always saved (older
 * maps, the example and `tool.story_mapper.add_card` all send these), so the
 * stored value is an id, never painted. What's painted is a theme token: the
 * fixed hex was the same neon in every theme and washed out on the light one.
 * A colour from outside this list (a hand-edited map) is kept as stored and
 * drawn in the neutral tone.
 */
export interface CardColor {
  /** The stored value. */
  value: string;
  label: string;
  /** The painted strip down the card's left edge. */
  dot: string;
  /** The pale coat over the whole card (`.ink-note`). */
  note: string;
  /** The card's mark: a shape of its own per colour, in the colour's own ink. */
  shape: CardShape;
  ink: string;
}

export type CardShape = "dot" | "bar" | "triangle" | "square" | "ring" | "diamond";

export const CARD_COLORS: readonly CardColor[] = [
  {
    value: "#00f0ff",
    label: "Accent",
    dot: "bg-accent",
    note: "[--note:var(--pigment-accent)]",
    shape: "dot",
    ink: "text-accent",
  },
  {
    value: "#a78bfa",
    label: "Purple",
    dot: "bg-accent-3",
    note: "[--note:var(--pigment-accent3)]",
    shape: "triangle",
    ink: "text-accent-3",
  },
  {
    value: "#34d399",
    label: "Green",
    dot: "bg-accent-green",
    note: "[--note:var(--pigment-moss)]",
    shape: "square",
    ink: "text-accent-green",
  },
  {
    value: "#fb923c",
    label: "Orange",
    dot: "bg-accent-amber",
    note: "[--note:var(--pigment-wood)]",
    shape: "bar",
    ink: "text-accent-amber",
  },
  {
    value: "#f472b6",
    label: "Pink",
    dot: "bg-accent-magenta",
    note: "[--note:var(--pigment-plum)]",
    shape: "ring",
    ink: "text-accent-magenta",
  },
];

/** New cards start cyan, as they always have. */
export const DEFAULT_CARD_COLOR = CARD_COLORS[0].value;

const NEUTRAL: CardColor = {
  value: "",
  label: "Other",
  dot: "bg-sub",
  note: "[--note:var(--card)]",
  shape: "diamond",
  ink: "text-sub",
};

/** How a stored colour is drawn; unknown values get the neutral tone. */
export function cardColor(value: string | undefined): CardColor {
  const v = (value ?? "").trim().toLowerCase();
  return CARD_COLORS.find((c) => c.value === v) ?? NEUTRAL;
}
