import { disc, dot, ring, turn } from "../../pen";
import { r1 } from "../../rng";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/**
 * What people answer with in a live round: a hand, a face, a thumb, a pile of
 * coins. The hands and the faces are the ones `components/ink` draws beside a
 * word, here as drawings, which is what a scale's steps take.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Index to little finger: the middle of its root, its tip, and half its width. */
const FINGERS = [
  [17.4, 14.6, 7.6, 2.5],
  [22.6, 21.8, 4.6, 2.55],
  [27.7, 28.8, 6.8, 2.5],
  [32.4, 35.4, 12.4, 2.25],
] as const;

/** A hand holding up 0 (a fist) to 5 fingers, palm out. */
function hand(up: number): InkDrawing {
  let palm =
    up === 5
      ? "M18.2 45Q18 41.8 15.8 38.8Q12.4 34.6 6.8 27.4Q4.6 23.4 7.4 21.8Q9.8 20.6 12 23.6L15 27.4"
      : "M18.2 45Q18 41.8 15.8 38.8Q13.8 35.4 14 29.8";
  let folds = "";
  FINGERS.forEach(([root, x, y, half], i) => {
    const [l, r] = [root - half, root + half];
    if (i < up) {
      palm += `L${r1(x - half * 0.9)} ${r1(y + 2.4)}Q${r1(x - half * 0.6)} ${r1(y - 0.8)} ${r1(x + 0.2)} ${r1(y - 0.7)}`;
      palm += `Q${r1(x + half * 1.05)} ${r1(y - 0.4)} ${r1(x + half * 0.95)} ${r1(y + 2.6)}L${r1(r)} 24`;
    } else {
      palm += `L${r1(l)} 23.8Q${r1(l + 0.4)} 20 ${r1(root)} 20.2Q${r1(r - 0.2)} 20.2 ${r1(r)} 24`;
      folds += `M${r1(l + 0.3)} 24.8L${r1(l + 0.3)} 30.6Q${r1(root)} 34.4 ${r1(r - 0.3)} 30.4L${r1(r - 0.3)} 24.6`;
    }
  });
  const strokes: InkStroke[] = [
    { d: `${palm}Q35.8 31.4 34.4 36.2Q32.8 40.8 32.5 45`, fill: "warning" },
  ];
  if (folds) strokes.push({ d: folds, w: 1.7 });
  if (up < 5) {
    strokes.push({
      d: "M15.4 35.2Q19 31.2 24.6 31.2Q28.6 31.6 28 34.4Q26.8 36.8 21.4 36.8Q18.8 38 17.4 39.8",
      fill: "warning",
    });
  }
  return draw(`fingers-${up}`, strokes);
}

/** A fist of five, by the fingers held up. */
export const HANDS = [0, 1, 2, 3, 4, 5].map(hand);

const HEAD = ring(24, 24.4, 18.6, 18.2, -2.2, 0.34);
const EYES: InkStroke = { d: `${dot(17.6, 20.8)}${dot(30.2, 20.6)}`, w: 4 };
const GRIN: InkStroke[] = [
  { d: "M14 21.8Q17.4 16.4 20.6 21.2M27.4 21.2Q30.8 16 34 21.6" },
  { d: "M15.4 27.6Q24 28.6 32.8 27.4Q31.6 37.8 24 37.8Q16.6 37.6 15.4 27.6Z", fill: "paper" },
];
const face = (name: string, tone: InkTone, lines: InkStroke[]) =>
  draw(name, [{ d: HEAD, fill: tone }, ...lines]);

/** Five faces, from unhappy to delighted. */
export const FACES = [
  face("face-1", "danger", [
    EYES,
    { d: "M12.6 17L19 14M35.2 16.8L28.8 13.8M16 34.4Q24 25.8 32 34.2" },
  ]),
  face("face-2", "wood", [EYES, { d: "M17 33Q24 28.6 31 32.8" }]),
  face("face-3", "warning", [EYES, { d: "M17.2 31.4Q24 32.2 31 31" }]),
  face("face-4", "moss", [EYES, { d: "M16.2 28.8Q24 36.6 32 28.6" }]),
  face("face-5", "success", GRIN),
];

/** The six core feelings, in the wheel's order: glad, calm, sad, worried, cross, surprised. */
export const FEELING_FACES = [
  face("glad", "warning", GRIN),
  face("calm", "moss", [
    { d: "M13.8 20.6Q17.2 24.8 20.6 20.8M27.4 20.8Q30.8 24.8 34.2 20.4M18 30Q24 34.4 30 29.8" },
  ]),
  face("sad", "accent2", [
    EYES,
    { d: "M12.8 16.6L19.6 14M35.2 16.4L28.4 13.8M17.6 34Q24 28 30.4 33.8" },
    { d: "M32.4 24.6Q35.6 29.4 32.4 30.8Q29.2 29.4 32.4 24.6Z", fill: "info", w: 1.6 },
  ]),
  face("worried", "plum", [
    EYES,
    { d: "M12.8 17.4L19.4 13.4M35.2 17.2L28.6 13.2" },
    { d: "M15.6 32.4Q18.4 28.6 21.2 31.8Q24 35 26.8 31.6Q29.6 28.4 32.4 31.8" },
  ]),
  face("cross", "danger", [
    { d: `${dot(17.8, 23)}${dot(30, 22.8)}`, w: 4 },
    { d: "M12.8 15.2L20.8 19.4M35.2 15L27.2 19.2", w: 2.6 },
    { d: "M17.4 33Q24 29.8 30.6 32.8" },
  ]),
  face("surprised", "wood", [
    { d: ring(17.4, 20.6, 3.5, 3.7, -2, 0.2), fill: "paper", w: 1.8 },
    { d: ring(30.6, 20.4, 3.5, 3.7, -1, 0.2), fill: "paper", w: 1.8 },
    { d: "M13.6 12.8Q17.2 10.2 20.6 12.2M27.4 12.2Q31 10 34.4 12.6", w: 2 },
    { d: disc(24, 33.6, 3.6, 4.6), fill: "paper" },
  ]),
];

const FIST =
  "M13 23.6Q19 20.4 19.4 12.8Q19.2 5.8 23.4 5.8Q28.4 6.8 26.8 15L25.8 19.6L37.2 19.4Q41 20 40.8 23.2Q40.4 25.8 38.6 26.2Q41.6 27.4 40.8 30.2Q39.8 32.4 37.8 32.6Q40.2 34 39 36.6Q37.8 38.4 35.8 38.4Q36.6 41.6 33.2 42.2L20.6 42Q16.4 41.4 13 39.6Z";
const thumb = (name: string, deg: number, paint: InkTone = "warning") =>
  draw(name, [
    { d: turn(FIST, deg, 24, 24), fill: paint },
    { d: turn("M4.8 21.8L12.6 21.2L13.4 41.8L5.4 42.4Z", deg, 24, 24), fill: "accent2" },
    { d: turn("M38.6 26.2L31.4 26M37.8 32.6L31 32.4M35.8 38.4L30.4 38.2", deg, 24, 24), w: 1.8 },
  ]);

/** A Roman vote: thumb up, sideways, down. */
export const THUMBS = [thumb("yes", 0), thumb("either-way", -90), thumb("no", 180)];

/** What the time gave back: a tray with that many coins on it. */
function coins(n: number): InkDrawing {
  const strokes: InkStroke[] = [
    { d: "M4.6 39.4Q24 43.6 43.4 39.2L39.4 44.2Q24 46 8.6 44.4Z", fill: "wood" },
  ];
  if (n === 0) {
    // The place where the first coin would lie.
    strokes.push({
      d: "M11.4 34.4Q12.2 32.6 14.8 31.8M19.4 30.8Q21.6 30.4 24 30.4M28.8 30.8Q31.2 31.2 33.2 31.8M36.4 34.2Q36.6 36.4 34.2 37.4",
      tone: "sub",
      w: 1.8,
    });
  }
  for (let k = 0; k < n; k++) {
    const y = 34.4 - k * 6.6 + (k % 2) * 0.3;
    const x = k % 2 ? 0.8 : -0.4;
    const [l, r] = [r1(11 + x), r1(37 + x)];
    strokes.push(
      {
        d: `M${l} ${r1(y)}L${l} ${r1(y + 4.6)}A13 3.7 0 0 0 ${r} ${r1(y + 4.6)}L${r} ${r1(y)}Z`,
        fill: "warning",
        w: 1.9,
      },
      { d: ring(24 + x, y, 13, 3.7, 2.8, 0.2), fill: "warning", w: 1.9 }
    );
  }
  return draw(`coins-${n}`, strokes);
}
/** Return on time invested, 0 to 4. */
export const COINS = [0, 1, 2, 3, 4].map(coins);

/** A raised palm on a stop sign: enough, or "I block this". */
const STOP = (name: string) =>
  draw(name, [
    {
      d: "M16.1 4.6L32 4.4L43.4 15.8L43.6 31.8L32.2 43.4L16.2 43.6L4.6 32.2L4.4 16.2Z",
      fill: "danger",
    },
    {
      d: "M17 37.8Q12.8 32 10.6 26.8Q10 23.4 12.6 23.4L16.2 27.6L16 15.6Q16.8 12.8 19.6 13.8L20 23.4L20.2 11.6Q21.8 9 24 11.4L24 23L24.6 12Q26.6 9.8 28.2 12.6L28 23.6L28.8 16Q30.8 14.2 32.2 16.8L31.8 29.4Q31 34.6 28.6 38Z",
      fill: "paper",
    },
  ]);

/** Where somebody stands on a proposal: a thumb turning from up to down, then a block. */
export const AGREEMENT = [
  ...(["success", "success", "moss", "moss", "warning", "wood", "danger"] as const).map((t, i) =>
    thumb(`agreement-${i + 1}`, i * -26, t)
  ),
  STOP("block"),
];

/** ELMO's signals: keep going, enough, slow down, louder. */
export const SIGNALS = [
  draw("keep-going", [
    { d: "M15.4 17.2L27 17L26.8 7.6L44 23.8L27.2 40.2L27 31L15.6 31.2Z", fill: "success" },
    { d: "M4.4 18.6L10.6 18.4M3.8 24.4L10.8 24.2M4.6 30.2L10.6 30", tone: "sub", w: 2 },
  ]),
  STOP("enough"),
  draw("slow-down", [
    { d: "M34.6 27.4Q36 18.6 41 19.4Q45.4 21 43.6 26.2Q41.4 30.8 35.4 31.8", fill: "moss" },
    { d: "M10.4 33.4L9.8 39.4L15.4 39.6L16.4 34M28.4 34L29 39.4L34.4 39.2L34 33", fill: "moss" },
    { d: "M4.6 33.6Q6.4 13 21 12.6Q35.4 13 37 33.2Q21 36.4 4.6 33.6Z", fill: "wood" },
    {
      d: "M15.4 20L26.6 19.8L30 27.2L21 31.4L11.8 27.4ZM15.4 20L12.4 15.8M26.6 19.8L29.6 15.8",
      w: 1.8,
    },
    { d: dot(40.6, 23.4), w: 3 },
    { d: "M3.6 43Q24 44.6 44 42.8", tone: "sub", w: 1.6 },
  ]),
  draw("louder", [
    { d: "M13 29L16.6 42L22.6 41.2L20.2 28.6", fill: "wood" },
    { d: "M4.6 18.8L13.4 17.4L32.4 7L33 37.8L13.6 29.2L5 28.4Z", fill: "danger" },
    { d: "M13.4 17.4L13.6 29.2", w: 1.8 },
    { d: "M37.6 17.6Q40.6 22.4 37.8 27.4M41.6 12.8Q47 22.2 42 32.2", tone: "sub", w: 2 },
  ]),
];

/** Why somebody came: explorer, shopper, vacationer, prisoner. */
export const REASONS = [
  draw("explorer", [
    { d: ring(24, 6.4, 3, 2.8, 1, 0.2) },
    { d: ring(24, 27, 17.4, 17, -2.2, 0.3), fill: "paper" },
    { d: "M24 13.6L24 15.6M37.6 27L35.6 27M24 40.4L24 38.4M10.4 27L12.4 27", w: 2 },
    { d: "M32.6 16.2L27.2 29.4L20.8 24.6Z", fill: "danger" },
    { d: "M15.4 37.8L27.2 29.4L20.8 24.6Z", fill: "accent2" },
  ]),
  draw("shopper", [
    { d: "M9 17L39 16.4L41.4 43L7 43.6Z", fill: "accent2" },
    { d: "M16.4 21.8L16.6 12.6Q17.4 4.8 24 4.8Q30.8 5 31.4 12.4L31.6 21.4" },
  ]),
  draw("vacationer", [
    { d: ring(39.6, 8.6, 4, 3.9, -2.2, 0.3), fill: "warning" },
    { d: "M20.6 12.6L25.4 41", w: 2.4 },
    {
      d: "M3.6 27Q3.4 11.4 17.6 8.8Q31.6 7.4 37.2 21.2Q28.8 18.8 20.4 22.2Q11.2 22 3.6 27Z",
      fill: "danger",
    },
    { d: "M17.6 8.8Q11.6 14.4 11.8 23.4M17.6 8.8Q26 11.6 28.8 19.4", w: 1.8 },
    { d: "M4 44.2Q13.4 38 24.8 40Q36 38.4 44 44Z", fill: "warning" },
  ]),
  draw("prisoner", [
    { d: "M5.4 5.4L42.6 4.8L43 42.8L5.8 43.4Z", fill: "accent2" },
    { d: ring(24, 25.4, 10, 10.4, -2.2, 0.3), fill: "warning" },
    { d: `${dot(20.4, 23.4)}${dot(27.8, 23.2)}`, w: 3 },
    { d: "M20 30.8Q24 27.8 28 30.6", w: 2 },
    { d: "M14.2 5.6L14.4 43M24 5.4L24.2 14.6M33.8 5.2L34 42.8M24.2 36.4L24.2 43", w: 3 },
    {
      d: "M11.2 31.4L17.6 31.2L17.8 36.6L11.4 36.8ZM30.8 31L37.2 30.8L37.4 36.2L31 36.4Z",
      fill: "warning",
      w: 1.8,
    },
  ]),
];

/** Traffic lights by their value: 0 red, 1 yellow, 2 green. */
export const LIGHTS = (["danger", "warning", "success"] as const).map((tone, lit) =>
  draw(`light-${lit}`, [
    { d: "M12.8 3.8L35 3.4L35.4 44L12.6 44.4Z", fill: "paper" },
    ...[0, 1, 2].map(
      (i): InkStroke =>
        i === lit
          ? { d: ring(24, 11.2 + i * 12.8, 5.4, 5.3, -2, 0.2), fill: tone, w: 2 }
          : { d: ring(24, 11.2 + i * 12.8, 4.8, 4.7, -2, 0.2), tone: "sub", w: 1.4 }
    ),
  ])
);

const BOX = "M7.4 21L40.8 20.6L39.6 43.4L8.6 43.8Z";

/** A ballot box while answers come in: locked, a slip going into its slot. */
export const BALLOT_BOX = draw("ballot-box", [
  { d: "M17 17L16.6 3.8L31.2 3.6L31.4 17", fill: "paper" },
  { d: "M20.4 9.6L23.2 12.4L28 6.4", tone: "accent" },
  { d: BOX, fill: "accent2" },
  { d: "M4.4 15.2L43.8 14.8L44 21L4.6 21.4Z", fill: "accent2" },
  { d: "M20.6 28.6Q20.4 24.8 24.2 24.8Q28 24.8 27.8 28.4", w: 2 },
  { d: "M18.4 28.8L29.8 28.6L30 38.4L18.6 38.6Z", fill: "warning", w: 2 },
  { d: "M24.2 32L24.3 34.6", w: 2.4 },
]);

/** The same box once enough are in: its lid off, the slips to be read. */
export const BALLOT_BOX_OPEN = draw("ballot-box-open", [
  { d: "M10.6 26L8.6 14.4L20 12.2L22.4 25", fill: "paper" },
  { d: "M27.6 25L31 11.6L41 14.4L37.6 27", fill: "paper" },
  { d: "M18.4 25L18 10.4L30 10.2L30.2 25", fill: "paper" },
  { d: "M21 16.4L23.4 19L27.4 13.6", tone: "accent" },
  { d: BOX, fill: "accent2" },
  { d: "M4 10L43 3.4L43.8 8.4L4.8 15Z", fill: "accent2" },
  { d: "M17.6 31.6L22.4 36.4L31 27.6", w: 2.8 },
]);

/** An envelope stuck down: a question that kept its answers back. */
export const SHUT_ENVELOPE = draw("shut-envelope", [
  { d: "M4.6 11.4L43.2 11L43.6 38.4L5 38.8Z", fill: "paper" },
  { d: "M5.4 38L18.8 24.8M42.8 37.8L29.2 24.6", tone: "sub", w: 1.8 },
  { d: "M4.6 11.4L23.4 28.4Q24.2 29 25 28.2L43.2 11", w: 2.2 },
  { d: ring(24.2, 27.4, 5.6, 5.4, -2, 0.3), fill: "danger" },
]);
