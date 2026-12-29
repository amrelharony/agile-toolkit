import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * What the canvas puts on a board as a picture: the sixteen diagram shapes, the
 * kinds of vote, and what a link that can't be framed leads to. All are drawn at
 * 20 to 48 px on something that repeats, so they have few strokes, and one
 * painted tone, `accent`: the object's own colour stands in for it
 * (canvas/components/objects/drawn-parts, `TintedArt`).
 */

const draw = (name: string, strokes: InkStroke[], pen = OPTION_PEN): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen,
  strokes,
});

/** An eight-toothed cog, a tooth not quite straight up. */
const COG =
  "M21.4 9.6L22.2 4.1Q25.2 3.2 28.2 4.4L28.3 10L32.4 12L36.8 8.7Q39.6 10.2 40.8 13.1L36.9 17.1" +
  "L38.4 21.4L43.9 22.2Q44.8 25.2 43.6 28.2L38 28.3L36 32.4L39.3 36.8Q37.8 39.6 34.9 40.8L30.9 36.9" +
  "L26.6 38.4L25.8 43.9Q22.8 44.8 19.8 43.6L19.7 38L15.6 36L11.2 39.3Q8.4 37.8 7.2 34.9L11.1 30.9" +
  "L9.6 26.6L4.1 25.8Q3.2 22.8 4.4 19.8L10 19.7L12 15.6L8.7 11.2Q10.2 8.4 13.1 7.2L17.1 11.1Z";

/** One of a cache's trays, its lip at `y`. */
const tray = (y: number) =>
  `M4.4 ${y}L8.6 ${y + 9.4}L39.6 ${y + 9}L43.6 ${y - 0.4}M4.4 ${y}L14.2 ${y - 0.1}M33.8 ${y - 0.3}L43.6 ${y - 0.4}`;
const trayFill = (y: number) => `M4.4 ${y}L8.6 ${y + 9.4}L39.6 ${y + 9}L43.6 ${y - 0.4}Z`;

/** Each kind of diagram shape (lib/whiteboard/diagram-kinds), by its id. */
export const DIAGRAM_ART = {
  // A hooped drum.
  database: draw("diagram-database", [
    {
      d: "M8.4 11.8L8.8 36Q9.6 43.8 24.2 43.8Q38.8 43.4 39.4 35.6L39.6 11.6",
      fillD: "M8.4 11.8L8.8 36Q9.6 43.8 24.2 43.8Q38.8 43.4 39.4 35.6L39.6 11.6Z",
      fill: "accent",
    },
    { d: "M8.6 20.4Q11 27.2 24.2 27.4Q37.4 27 39.5 20.2", w: 1.9 },
    { d: "M8.7 28.6Q11 35.4 24.2 35.6Q37.4 35.2 39.4 28.4", w: 1.9 },
    { d: ring(24, 11, 15.6, 6.8, -2.6, 0.3), fill: "paper" },
  ]),
  // A rack, a lamp on each drawer.
  server: draw("diagram-server", [
    {
      d: "M9.4 4.6L38.8 4.2Q40.4 4.4 40.4 6L40.8 42Q40.8 43.6 39.2 43.8L9 44.2Q7.4 44 7.4 42.4L7.6 6.2Q7.8 4.8 9.4 4.6Z",
      fill: "accent",
    },
    { d: "M7.6 17.6L40.4 17.2M7.6 31L40.6 30.6", w: 1.9 },
    { d: `${dot(14, 11)}${dot(14, 24.2)}${dot(14, 37.4)}`, w: 4.4 },
    { d: "M22.4 11L34 10.8M22.4 24.2L34.2 24M22.4 37.4L34.2 37.2", w: 2 },
  ]),
  cloud: draw("diagram-cloud", [
    {
      d: "M13.2 38.6Q3.6 38.2 3.6 29.8Q4 22.2 11.6 21.4Q12 10.4 22.8 9.6Q31.6 9.6 34 17.8Q44 18.2 44.4 28.2Q44 38 34.8 38.6Z",
      fill: "accent",
    },
    { d: "M18 23.4Q18.8 17.8 24 17.2M33.2 25.6Q36.8 26 37.6 29", w: 1.9 },
  ]),
  // Somebody.
  user: draw("diagram-user", [
    {
      d: "M5.8 43.8Q5.4 28 24 27.6Q42.6 28 42.2 43.6Z",
      fill: "accent",
    },
    { d: ring(24, 14.6, 9.8, 10.4, -2.2, 0.3), fill: "paper" },
    { d: "M17.8 28.2L24.2 35.4L30.4 28", w: 1.9 },
  ]),
  process: draw("diagram-process", [
    { d: COG, fill: "accent" },
    { d: ring(24, 24, 6.2, 6.2, -2, 0.4), fill: "paper" },
  ]),
  decision: draw("diagram-decision", [
    {
      d: "M22.2 4.4Q24 2.8 25.8 4.4L43.6 22Q45.2 23.8 43.6 25.8L26 43.6Q24.2 45.2 22.2 43.6L4.4 26Q2.8 24.2 4.4 22.2Z",
      fill: "accent",
    },
    {
      d: "M18.6 18.4Q19 12.6 24.4 12.6Q30.2 13 29.8 18.2Q29.4 21.6 25.8 23.6Q24.2 24.6 24.3 28.4",
      w: 2.6,
    },
    { d: dot(24.2, 34.4), w: 3.4 },
  ]),
  // Letters waiting their turn.
  queue: draw("diagram-queue", [
    { d: "M20.4 5.6L44.2 5.2L44.6 21.8L20.8 22.2Z", fill: "paper", w: 1.9 },
    { d: "M12.2 14L36.4 13.6L36.8 31.6L12.6 32Z", fill: "paper", w: 1.9 },
    { d: "M3.6 22.8L29.4 22.4L29.8 42.8L4 43.2Z", fill: "paper" },
    { d: "M3.6 22.8L16.8 34.2L29.4 22.4", fillD: "M3.6 22.8L16.8 34.2L29.4 22.4Z", fill: "accent" },
  ]),
  // A plug: something others connect to.
  api: draw("diagram-api", [
    { d: "M17 4L17.2 13.6M30.6 3.8L30.8 13.4", w: 3.2 },
    {
      d: "M9.8 14.2L38 13.6L37.8 22.4Q37 34 24 34.4Q11 34 10 22.8Z",
      fill: "accent",
    },
    { d: "M24 34.4L24.2 38.2Q24.6 44 31.2 43.8L44 43.4", w: 2.6 },
  ]),
  client: draw("diagram-client", [
    {
      d: "M5.8 6.4L42.2 6Q44 6.2 44 7.8L44.2 31.6Q44.2 33.2 42.6 33.4L6 33.8Q4.2 33.6 4.2 32L4 8Q4.2 6.6 5.8 6.4Z",
      fill: "accent",
    },
    { d: "M19.6 33.8L18 42.6M28.6 33.6L30.4 42.4M12.6 43L36 42.6", w: 2.4 },
    {
      d: "M20.4 12.6L20.8 26.4L24.2 23.2L26.8 28L29.2 26.6L26.8 22.2L31.2 21.6Z",
      fill: "paper",
      w: 1.8,
    },
  ]),
  mobile: draw("diagram-mobile", [
    {
      d: "M14.8 3.6L33.4 3.4Q36.6 3.6 36.6 6.8L36.8 41.2Q36.6 44.4 33.6 44.4L14.8 44.6Q11.8 44.4 11.8 41.4L11.6 6.8Q11.8 3.8 14.8 3.6Z",
      fill: "paper",
    },
    { d: "M12 9.8L36.6 9.6L36.7 35.2L11.9 35.4Z", fill: "accent", w: 1.8 },
    { d: dot(24, 39.9), w: 3.4 },
  ]),
  // A crate, its boards and its brace.
  container: draw("diagram-container", [
    { d: "M4.6 8.6L43.2 8.2L43.6 40.8L5 41.2Z", fill: "accent" },
    { d: "M4.8 17L43.2 16.6M4.9 32.8L43.4 32.4", w: 2 },
    { d: "M12.4 32.4L35.6 17M12.4 17L12.4 32.6M35.6 16.8L35.8 32.4", w: 2 },
  ]),
  auth: draw("diagram-auth", [
    { d: "M14 21L13.8 15.2Q14.2 4.2 24.2 4Q34.2 4.2 34.4 15L34.4 20.8", w: 3 },
    {
      d: "M9 21.2L39 20.8Q40.8 21 40.8 22.6L41 41.8Q41 43.4 39.2 43.6L9.2 44Q7.6 43.8 7.6 42.2L7.4 22.8Q7.4 21.4 9 21.2Z",
      fill: "accent",
    },
    { d: ring(24.2, 30.2, 2.4, 2.4, -2, 0.4), fill: "ink", w: 2 },
    { d: "M24.2 32.6L24.4 38", w: 2.8 },
  ]),
  // One step, then the next, then the next.
  workflow: draw("diagram-workflow", [
    { d: "M4 5L18.6 4.6L19 18.2L4.2 18.6Z", fill: "accent" },
    { d: "M29.2 29.4L43.8 29L44.2 43L29.4 43.4Z", fill: "accent" },
    { d: "M19 11.6L30.2 11.4Q36.8 11.6 36.7 18.2L36.7 26.4M31.8 21.8L36.8 27L41.6 21.6", w: 2.4 },
    { d: "M11.4 18.6L11.4 30Q11.6 36.4 18 36.3L29.2 36.2", w: 2.4 },
  ]),
  // Two ways in, one way out.
  gateway: draw("diagram-gateway", [
    {
      d: "M3.8 4.8Q20.4 5.6 24.8 18L30 17.8L29.8 10L44.6 24L30.2 38L30 30.2L25 30.2Q20.6 42.6 4 43.4L3.8 34.2Q14 33.4 17.4 24.1Q14 14.8 3.6 14Z",
      fill: "accent",
    },
  ]),
  // Trays within reach.
  cache: draw("diagram-cache", [
    { d: tray(7.2), fillD: trayFill(7.2), fill: "accent" },
    { d: tray(20.4), fillD: trayFill(20.4), fill: "accent" },
    { d: tray(33.6), fillD: trayFill(33.6), fill: "accent" },
  ]),
  notification: draw("diagram-notification", [
    { d: "M18.4 37Q19 43.8 24.2 43.8Q29.4 43.6 29.8 36.8", fill: "paper", w: 2.2 },
    {
      d: "M24 6.6Q35.4 7.2 36 20Q36.4 29.4 41.8 36.2L6.4 36.8Q11.8 30 12 20.4Q12.6 7.4 24 6.6Z",
      fill: "accent",
    },
    { d: "M24 6.4L24 3.6", w: 3 },
    { d: "M19 14.6Q17.4 17.4 17.4 21.6", w: 1.9 },
  ]),
} as const satisfies Record<string, InkDrawing>;

/** Estimate on a scale: a hand of three cards. */
export const VOTE_CARDS = draw("vote-cards", [
  {
    d: "M4.4 15.2L18.6 8.4Q20 8 20.6 9.4L31 33.8L15.8 40.6Q14.4 41 13.8 39.6L3.8 16.8Q3.4 15.6 4.4 15.2Z",
    fill: "paper",
    w: 1.9,
  },
  {
    d: "M29.4 8.6L43.6 15.4Q44.6 16 44.2 17.2L34.2 39.8Q33.6 41 32.2 40.6L17.2 33.8L27.4 9.4Q28 8.2 29.4 8.6Z",
    fill: "paper",
    w: 1.9,
  },
  {
    d: "M16.4 6.8L31.6 6.6Q33 6.8 33 8.2L33.2 35.4Q33.2 36.8 31.8 37L16.6 37.2Q15.2 37 15.2 35.6L15 8.4Q15 7 16.4 6.8Z",
    fill: "paper",
  },
  {
    d: "M20.8 18.4Q21 14.2 24.6 14.2Q28.2 14.6 27.6 18.4Q27 21.4 20.6 28.2L28.4 28",
    fillD: "M18.4 10L29.8 9.8L30 33.8L18.6 34Z",
    fill: "accent",
    w: 2.4,
  },
]);

/** Pick from a list: one of its lines ticked. */
export const VOTE_LIST = draw("vote-list", [
  {
    d: "M7.6 4.6L40.2 4.2Q41.4 4.4 41.4 5.6L41.8 42.4Q41.8 43.6 40.4 43.8L7.8 44.2Q6.6 44 6.6 42.8L6.4 5.8Q6.4 4.8 7.6 4.6Z",
    fill: "paper",
  },
  {
    d: "M10.4 23.4L13.4 26.8L18.2 19.4",
    fillD: "M7.6 18L40.4 17.6L40.6 29.6L7.8 30Z",
    fill: "accent",
    w: 2.8,
  },
  { d: "M21 12L35.6 11.8M21 23.8L35.8 23.6M21 35.8L32.6 35.6", w: 2.2 },
  { d: `${dot(13.4, 12)}${dot(13.4, 35.8)}`, w: 3.4 },
]);

/** What a link that can't be framed leads to, by the embed's kind. */
export const EMBED_ART = {
  // A strip of film.
  video: draw("embed-video", [
    { d: "M5.4 9.6L42.6 9.2L43 38.6L5.6 39Z", fill: "accent" },
    { d: "M11.8 9.6L12 39M36.2 9.2L36.4 38.6", w: 1.9 },
    {
      d: "M5.6 16.8L11.8 16.8M5.6 24.2L11.9 24.2M5.6 31.6L11.9 31.6M36.3 16.6L42.8 16.6M36.3 24L42.8 24M36.4 31.4L42.9 31.4",
      w: 1.9,
    },
    { d: "M19.8 16.4L30.6 23.8L20 31.4Z", fill: "paper", w: 2 },
  ]),
  // A nib over the shape it draws.
  design: draw("embed-design", [
    { d: "M5 15.4L26.8 15L27.2 42.6L5.2 43Z", fill: "accent" },
    {
      d: "M42.8 4L34.6 4.2L26.2 18.4Q24.6 25.4 21.4 31.8Q28.2 28.8 34 25.2L44.4 12.4Z",
      fill: "paper",
    },
    { d: "M21.6 31.6L30.4 20.6", w: 1.7 },
    { d: dot(31, 19.8), w: 3 },
  ]),
  // Two links of a chain.
  link: draw("embed-link", [
    {
      d: "M22.4 31.2L16.8 36.8Q11.8 41 7.4 36.8Q3.4 32.2 7.4 27.6L15.8 19Q20.6 15 25.2 18.8Q27.2 20.8 27.4 23.4",
      w: 6.6,
    },
    {
      d: "M22.4 31.2L16.8 36.8Q11.8 41 7.4 36.8Q3.4 32.2 7.4 27.6L15.8 19Q20.6 15 25.2 18.8Q27.2 20.8 27.4 23.4",
      tone: "accent",
      w: 3,
    },
    {
      d: "M25.6 16.8L31.2 11.2Q36.2 7 40.6 11.2Q44.6 15.8 40.6 20.4L32.2 29Q27.4 33 22.8 29.2Q20.8 27.2 20.6 24.6",
      w: 6.6,
    },
    {
      d: "M25.6 16.8L31.2 11.2Q36.2 7 40.6 11.2Q44.6 15.8 40.6 20.4L32.2 29Q27.4 33 22.8 29.2Q20.8 27.2 20.6 24.6",
      tone: "accent",
      w: 3,
    },
  ]),
} as const satisfies Record<string, InkDrawing>;
