import type { InkTone } from "./types";

/**
 * The Comic theme's colours as hex, for places that can't read CSS custom
 * properties: the link-preview images (app/og), which an image renderer
 * draws on the server. Each equals its token in globals.css's `.light`
 * block (test/ink/palette.test.ts reads them from there).
 */
export const COMIC_PALETTE: Record<InkTone, string> = {
  ink: "#102f35", // --text
  sub: "#43575b", // --sub
  paper: "#ffffff", // --card
  accent: "#00594f", // --accent
  accent2: "#1c4f94", // --accent2
  accent3: "#6a3560", // --accent3
  success: "#1c5f3d", // --success
  warning: "#6f510c", // --warning
  danger: "#9c1c2e", // --danger
  info: "#174f9c", // --info
  moss: "#4c5b20", // --neon-green
  wood: "#784a10", // --neon-amber
  plum: "#8a2a54", // --neon-magenta
};

/**
 * What the drawings are painted with (`--pigment-*`), for the same images.
 * Ink, sub and paper have no pigment of their own: they stay as in a line.
 */
export const PIGMENT_PALETTE: Record<InkTone, string> = {
  ink: COMIC_PALETTE.ink,
  sub: COMIC_PALETTE.sub,
  paper: COMIC_PALETTE.paper,
  accent: "#35a894",
  accent2: "#5f97dc",
  accent3: "#b985c4",
  success: "#74b96b",
  warning: "#f0b43c",
  danger: "#e56f70",
  info: "#6fb4dd",
  moss: "#a9bd55",
  wood: "#cf9150",
  plum: "#e08bab",
};

/** The page itself: paper, and the ink a panel is outlined in. */
export const COMIC_PAGE = {
  bg: "#faf9f5", // --bg
  border: "#657976", // --border
} as const;

/** Which custom property each tone stands for (the palette test checks these). */
export const TONE_TOKEN: Record<InkTone, string> = {
  ink: "--text",
  sub: "--sub",
  paper: "--card",
  accent: "--accent",
  accent2: "--accent2",
  accent3: "--accent3",
  success: "--success",
  warning: "--warning",
  danger: "--danger",
  info: "--info",
  moss: "--neon-green",
  wood: "--neon-amber",
  plum: "--neon-magenta",
};
