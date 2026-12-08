/**
 * The drawings a "Pin on a picture" round is pinned on: our own ink
 * pictures, drawn in a 100 × 100 box with `currentColor` strokes, so they
 * take the theme's ink in every theme and sit faintly behind the grid.
 * Each has a name and a one-sentence description a screen reader reads
 * where the picture shows.
 *
 * Loaded with the grid views (the vote kit's `pair-grid-*`, through a
 * dynamic import) and the page's picture preview, never with the page.
 *
 * Pure data: no imports but the ids.
 */

import { backdropName, isPinBackdropId, type PinBackdropId } from "./backdrop-ids";

export interface PinBackdropDrawing {
  id: PinBackdropId;
  name: string;
  /** One sentence for screen readers: what the picture shows. */
  description: string;
  /** Path data in a 100 × 100 box, drawn with `currentColor`. */
  paths: readonly string[];
}

const circle = (cx: number, cy: number, r: number) =>
  `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}`;

const DRAWINGS: Record<PinBackdropId, Omit<PinBackdropDrawing, "id" | "name">> = {
  grid: {
    description: "A plain square with a light grid and nothing drawn on it.",
    // Lines at a fifth, two fifths, … of the square: on the 5 × 5 cells a
    // pin round always has, so the drawing never shows a second grid.
    paths: [
      "M20.2 1L19.9 99M40.2 1.2L39.9 98.8M60.1 1L59.9 99M80.2 1.2L79.9 98.8",
      "M1 20.2L99 19.9M1.2 40.1L98.8 39.9M1 60.2L99 59.9M1.2 80.1L98.8 79.9",
    ],
  },
  target: {
    description: "A target: three rings round a bullseye in the middle.",
    paths: [circle(50, 50, 44), circle(50, 50, 31), circle(50, 50, 18), circle(50, 50, 6)],
  },
  road: {
    description: "A road winding from the bottom left up to a flag at the top right.",
    paths: [
      "M4 96Q30 84 26 66Q22 50 46 46Q70 42 66 28Q63 16 84 12",
      "M20 97Q44 86 40 66Q37 56 56 52Q82 48 78 30Q76 20 92 16",
      "M12 96L16 93M24 86L27 81M31 70L31 64M38 54L44 51M56 48L62 46M70 38L71 32M75 24L80 20",
      "M88 14L88 2M88 2L97 4.6L88 7.6",
      "M8 44L12 34L16 44ZM12 44L12 48",
      "M60 74L64 64L68 74ZM64 74L64 78",
      "M70 92L73 85L76 92Z",
    ],
  },
  mountain: {
    description: "A mountain with a path climbing to a flag on the top.",
    paths: [
      "M2 94L30 44L40 56L58 20L98 94",
      "M51 33L58 20L65 33L61 30L57 34L54 31Z",
      "M26 94Q44 86 38 78Q33 70 48 66Q62 62 54 52Q49 44 57 36",
      "M58 20L58 8M58 8L67 10.6L58 13.6",
      circle(18, 18, 6),
      "M80 30Q84 26 88 30Q92 28 94 32",
    ],
  },
  weather: {
    description: "The weather, from sunshine at the top right to a storm at the bottom left.",
    paths: [
      circle(80, 20, 8),
      "M80 6L80 2M80 38L80 34M66 20L62 20M98 20L94 20M70 10L67 7M90 30L93 33M90 10L93 7M70 30L67 33",
      "M38 60Q34 50 44 49Q48 41 58 45Q68 43 68 53Q76 55 72 61Z",
      "M8 82Q5 72 15 71Q19 63 29 67Q39 65 39 75Q47 77 43 83Z",
      "M24 84L19 92L25 92L20 99",
      "M10 86L8 92M34 86L32 92M14 94L12 99",
    ],
  },
  sea: {
    description: "The sea, with a boat, an island on the horizon and rocks below the waves.",
    paths: [
      "M2 40Q50 37 98 40",
      "M66 40Q78 28 94 40",
      "M82 34Q84 24 79 16M79 16Q72 16 70 21M79 16Q86 14 89 19M79 16Q80 10 75 8",
      "M14 62L44 62L39 71L19 71Z",
      "M29 62L29 40M29 42L42 60L29 60",
      "M2 80Q8 76 14 80Q20 84 26 80Q32 76 38 80Q44 84 50 80Q56 76 62 80Q68 84 74 80Q80 76 86 80Q92 84 98 80",
      "M60 98L66 88L71 92L77 85L84 98",
    ],
  },
};

/** A drawing by id, or undefined for an id that isn't one (the host's own picture included). */
export function backdropById(id: string | null | undefined): PinBackdropDrawing | undefined {
  if (!isPinBackdropId(id)) return undefined;
  return { id, name: backdropName(id) ?? id, ...DRAWINGS[id] };
}
