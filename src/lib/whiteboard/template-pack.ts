/**
 * The retro and planning pack, and the gallery's full list of built-in
 * templates in category order.
 *
 * Retro: one template per format the Retro tool knows (retroFormats), so
 * a team can run any of them on the Canvas too. Each has a header with the
 * format's name and what it's for, a tinted frame per column with the
 * column's icon, its question and a first blank note in its pastel
 * (noteColumn), and a 5-minute timer for the writing. Retro boards keep
 * who wrote each note to themselves (defaults.showAuthors).
 *
 * Planning: a sprint goal, team capacity, a Definition of Ready, an
 * estimation ladder and a refinement board.
 *
 * Built like every template (./templates): from lib/create-object, laid
 * out from the origin, existing object types only.
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { retroFormats, type RetroColumn, type RetroFormat } from "@/lib/constants/retro-formats";
import { parseHexColor } from "@/app/(tools)/canvas/lib/color-contrast";
import {
  STICKY_PALETTE,
  TEMPLATES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_MUTED_INK,
  templateBuilders,
  type TemplateBuilders,
  type TemplateCategory,
  type TemplateDef,
} from "./templates";

/* ─── Pastels ───────────────────────────────────────────────────────── */

const [YELLOW, LIME, AQUA, PINK, LAVENDER, CORAL] = STICKY_PALETTE;

/** Each pastel's hue band, by where the band ends (degrees). */
const PASTEL_BANDS: readonly { upTo: number; pastel: string }[] = [
  { upTo: 15, pastel: CORAL }, // reds
  { upTo: 65, pastel: YELLOW }, // oranges, ambers, yellows
  { upTo: 165, pastel: LIME }, // greens
  { upTo: 215, pastel: AQUA }, // cyans, sky blues
  { upTo: 290, pastel: LAVENDER }, // blues, violets
  { upTo: 340, pastel: PINK }, // magentas
  { upTo: 360, pastel: CORAL },
];

/** Each pastel's own hue, for picking the next nearest when one is taken. */
const PASTEL_HUE: Readonly<Record<string, number>> = {
  [CORAL]: 0,
  [YELLOW]: 45,
  [LIME]: 110,
  [AQUA]: 190,
  [LAVENDER]: 255,
  [PINK]: 315,
};

/** A colour's hue (0-360), or null for a grey, a near-grey or a colour that isn't hex. */
function hueOf(color: string): number | null {
  const rgb = parseHexColor(color);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma / 255 < 0.2) return null;
  let h: number;
  if (max === r) h = ((g - b) / chroma) % 6;
  else if (max === g) h = (b - r) / chroma + 2;
  else h = (r - g) / chroma + 4;
  return (h * 60 + 360) % 360;
}

/**
 * The sticky pastel for a colour: a retro column's bright brand colour
 * becomes the pastel of its hue, so a column's notes match its frame. Only
 * ever one of the six pastels the bar offers (a sticky in any other colour
 * shows as Custom there). A pastel gives itself; a grey, or a colour that
 * isn't hex, gives the default yellow.
 */
export function pastelFor(color: string): string {
  const lower = color.trim().toLowerCase();
  if ((STICKY_PALETTE as readonly string[]).includes(lower)) return lower;
  const hue = hueOf(lower);
  if (hue === null) return YELLOW;
  return (PASTEL_BANDS.find((b) => hue < b.upTo) ?? PASTEL_BANDS[0]).pastel;
}

const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

/**
 * Pastels for a board's columns, one each and no two alike while there are
 * pastels left: a column whose hue's pastel is taken gets the nearest free
 * one (the Celebration Grid's blue and cyan both lean to aqua).
 */
export function distinctPastels(colors: readonly string[]): string[] {
  const used = new Set<string>();
  return colors.map((color) => {
    let pick = pastelFor(color);
    if (used.has(pick) && used.size < STICKY_PALETTE.length) {
      const hue = hueOf(color) ?? PASTEL_HUE[pick];
      pick = STICKY_PALETTE.filter((p) => !used.has(p)).sort(
        (a, b) => hueGap(hue, PASTEL_HUE[a]) - hueGap(hue, PASTEL_HUE[b])
      )[0];
    }
    used.add(pick);
    return pick;
  });
}

/** A frame's tint of a column colour: the colour at 15%, or its pastel's at 20%. */
function tint(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}26` : `${pastelFor(color)}33`;
}

/* ─── Shared layout ─────────────────────────────────────────────────── */

/** Where a template's frames start: under its two-line header, clear of the frames' name tabs. */
const FRAMES_TOP = 140;
const TIMER_SPACE = 180;

/** A template's title and what it's for, across `width`. */
function header(b: TemplateBuilders, title: string, prompt: string, width: number) {
  const w = Math.max(400, width);
  return [
    b.text(0, 0, title, 32, undefined, w, 48, "left"),
    b.text(0, 56, prompt, 16, TEMPLATE_MUTED_INK, w, 48, "left"),
  ];
}

/** Where a column goes on a template. */
interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A column's question: a line or two of quiet text at its top. */
const PROMPT_H = 48;
/** Where a column's notes start: under its question. */
const NOTES_TOP = 68;

/**
 * A column of notes: its tinted frame, what it asks as quiet text at its
 * top, and a first blank note in its pastel to type into (Tab after typing
 * adds the next beside it, in the same colour). The frame's new stickies
 * take that pastel too (its stickyColor), however they are made. The question is the
 * column's heading, not a note: nothing that counts, groups, tidies or
 * votes on the notes takes it for one of the team's, and nobody types
 * over it by mistake.
 */
function noteColumn(
  b: TemplateBuilders,
  s: Slot,
  label: string,
  prompt: string,
  color: string,
  pastel: string = pastelFor(color),
  note: { w: number; h: number } = { w: 200, h: 160 }
): WhiteboardObject[] {
  return [
    b.frame(s.x, s.y, s.w, s.h, label, tint(color), pastel),
    b.text(s.x + 16, s.y + 12, prompt, 16, TEMPLATE_MUTED_INK, s.w - 32, PROMPT_H, "left"),
    b.sticky(s.x + 16, s.y + NOTES_TOP, "", pastel, note.w, note.h),
  ];
}

/** The writing timer in a template's top-right corner. */
function cornerTimer(b: TemplateBuilders, width: number, label: string, durationSec = 300) {
  return b.timer({ x: width - 70, y: 50 }, label, durationSec);
}

/* ─── Retro ─────────────────────────────────────────────────────────── */

const COL_W = 440;
const COL_GAP = 32;
/** Between rows of frames: room for the lower row's name tabs. */
const ROW_GAP = 56;

/** What each column asks, by its key in retroFormats. */
const COLUMN_PROMPTS: Readonly<Record<string, string>> = {
  start: "What should we start doing?",
  stop: "What should we stop doing?",
  continue: "What's working that we should keep?",
  liked: "What did you like?",
  learned: "What did you learn?",
  lacked: "What was missing?",
  "longed-for": "What did you wish for?",
  anchor: "What held us back?",
  wind: "What pushed us forward?",
  rocks: "What risks are ahead?",
  island: "Where are we heading?",
  mad: "What made you mad?",
  sad: "What disappointed you?",
  glad: "What made you glad?",
  action: "What will we do next?",
  drop: "What should we drop?",
  add: "What should we add?",
  keep: "What should we keep?",
  improve: "What could be better?",
  "less-of": "What should we do less of?",
  "more-of": "What should we do more of?",
  "to-discuss": "A topic you'd like to talk about",
  discussing: "The topic we're on now",
  done: "Topics we've covered",
  q1: "What happened in Q1?",
  q2: "What happened in Q2?",
  q3: "What happened in Q3?",
  q4: "What happened in Q4?",
  "mistake-failed": "A mistake that hurt us",
  "mistake-worked": "A mistake that turned out fine",
  "experiment-failed": "An experiment that failed",
  "experiment-worked": "An experiment that worked",
  "practice-failed": "A practice that let us down",
  "practice-worked": "A practice that worked",
  highs: "When did it feel great?",
  steady: "When was it steady?",
  lows: "When did it feel low?",
};

export function columnPrompt(column: RetroColumn): string {
  return COLUMN_PROMPTS[column.key] ?? `What goes under ${column.label}?`;
}

/**
 * How a format's columns sit: in one row (up to five; more wrap into two
 * rows), as stacked bands (the Seismograph's highs over its lows), or in
 * pairs down each column (the Celebration Grid: what failed over what
 * worked, for mistakes, experiments and practices).
 */
type RetroLayout = "row" | "bands" | "pairs";

const RETRO_LAYOUTS: Readonly<Record<string, RetroLayout>> = {
  seismograph: "bands",
  "celebration-grid": "pairs",
};

function retroSlots(count: number, layout: RetroLayout): { slots: Slot[]; width: number } {
  if (layout === "bands") {
    const w = 3 * COL_W + 2 * COL_GAP;
    const h = 240;
    return {
      width: w,
      slots: Array.from({ length: count }, (_, i) => ({
        x: 0,
        y: FRAMES_TOP + i * (h + ROW_GAP),
        w,
        h,
      })),
    };
  }
  const cols =
    layout === "pairs" ? Math.ceil(count / 2) : count <= 5 ? count : Math.ceil(count / 2);
  const rows = Math.ceil(count / cols);
  const h = rows === 1 ? 600 : 420;
  const slots = Array.from({ length: count }, (_, i) => {
    const col = layout === "pairs" ? Math.floor(i / 2) : i % cols;
    const row = layout === "pairs" ? i % 2 : Math.floor(i / cols);
    return { x: col * (COL_W + COL_GAP), y: FRAMES_TOP + row * (h + ROW_GAP), w: COL_W, h };
  });
  return { width: cols * COL_W + (cols - 1) * COL_GAP, slots };
}

/** A retro board for `format`: header, timer, and a column of notes (noteColumn) per column. */
export function buildRetroBoard(
  format: RetroFormat,
  ctx?: Parameters<TemplateDef["build"]>[0]
): WhiteboardObject[] {
  const b = templateBuilders(ctx);
  const { slots, width } = retroSlots(format.columns.length, RETRO_LAYOUTS[format.id] ?? "row");
  const pastels = distinctPastels(format.columns.map((c) => c.color));
  const out: WhiteboardObject[] = [
    ...header(b, format.name, format.description, width - TIMER_SPACE),
    cornerTimer(b, width, "Writing time"),
  ];
  format.columns.forEach((column, i) => {
    const label = `${column.icon} ${column.label}`;
    out.push(...noteColumn(b, slots[i], label, columnPrompt(column), column.color, pastels[i]));
  });
  return out;
}

/** The four-corner retro the gallery always had, now built like the rest. */
const FOUR_CORNERS: RetroFormat = {
  id: "4-corner",
  name: "Mad / Sad / Glad / Action",
  description: "How the sprint felt, then what we'll do about it: the classic four corners.",
  columns: [
    { key: "mad", label: "Mad", color: "#ef4444", icon: "😠" },
    { key: "sad", label: "Sad", color: "#60a5fa", icon: "😢" },
    { key: "glad", label: "Glad", color: "#00ff88", icon: "😄" },
    { key: "action", label: "Action", color: "#00f0ff", icon: "→" },
  ],
};

const retroTemplate = (format: RetroFormat, id = `retro-${format.id}`): TemplateDef => ({
  id,
  name: format.name,
  description: format.description,
  category: "retro",
  defaults: { showAuthors: false },
  build: (ctx) => buildRetroBoard(format, ctx),
});

/** One per retro format, in the Retro tool's order, with the four corners after Mad / Sad / Glad. */
export const RETRO_TEMPLATES: readonly TemplateDef[] = retroFormats.flatMap((format) =>
  format.id === "mad-sad-glad"
    ? [retroTemplate(format), retroTemplate(FOUR_CORNERS, "retro-4-corner")]
    : [retroTemplate(format)]
);

/* ─── Planning and refinement ───────────────────────────────────────── */

/** Column colours for the planning boards' frames (the retro palette's). */
const GREEN = "#00ff88";
const CYAN = "#00f0ff";
const AMBER = "#f59e0b";
const PURPLE = "#a855f7";
const RED = "#ef4444";
const BLUE = "#60a5fa";

export const PLANNING_TEMPLATES: readonly TemplateDef[] = [
  {
    id: "sprint-goal",
    name: "Sprint goal",
    description:
      "One goal the whole team can rally behind: why it matters, how you'll know, the stories that serve it, and a confidence vote.",
    category: "planning",
    build: (ctx) => {
      const b = templateBuilders(ctx);
      const colW = 316;
      return [
        ...header(
          b,
          "Sprint goal",
          "One sentence the whole team can rally behind: what this sprint achieves, and why it matters.",
          1000
        ),
        b.frame(0, FRAMES_TOP, 1000, 280, "🎯 Sprint goal", tint(CYAN)),
        b.sticky(24, FRAMES_TOP + 24, "This sprint we will … so that …", YELLOW, 640, 232),
        b.vote({ x: 1180, y: FRAMES_TOP + 90 }, "How confident are we in this goal?", [
          "1",
          "2",
          "3",
          "4",
          "5",
        ]),
        ...(
          [
            ["💡 Why it matters", "Who gains when we reach it?", GREEN],
            ["📏 How we'll know", "What will we see when it's done?", AMBER],
            ["🧩 Stories that serve it", "A story that moves us toward it", PURPLE],
          ] as const
        ).flatMap(([label, prompt, color], i) =>
          noteColumn(
            b,
            { x: i * (colW + 26), y: FRAMES_TOP + 280 + ROW_GAP, w: colW, h: 320 },
            label,
            prompt,
            color
          )
        ),
      ];
    },
  },
  {
    id: "capacity",
    name: "Team capacity",
    description:
      "Who's in and for how many days, time off and events, and what the last sprints delivered, before you commit.",
    category: "planning",
    build: (ctx) => {
      const b = templateBuilders(ctx);
      const lowerY = FRAMES_TOP + 280 + ROW_GAP;
      return [
        ...header(
          b,
          "Team capacity",
          "Who's in, for how many days, and how much of their time goes to sprint work.",
          1000
        ),
        b.table(0, FRAMES_TOP, 720, 280, [
          ["Team member", "Days available", "Focus %", "Capacity (days)"],
          ...Array.from({ length: 6 }, () => ["", "", "", ""]),
        ]),
        b.sticky(760, FRAMES_TOP, "Our capacity this sprint: … points", LIME, 240, 160),
        ...noteColumn(
          b,
          { x: 0, y: lowerY, w: 340, h: 320 },
          "🌴 Time off and events",
          "Holidays, training, on-call…",
          AMBER
        ),
        ...noteColumn(
          b,
          { x: 380, y: lowerY, w: 340, h: 320 },
          "📈 Last sprints",
          "Done in each of the last 3 sprints",
          CYAN
        ),
      ];
    },
  },
  {
    id: "definition-of-ready",
    name: "Definition of Ready",
    description:
      "What a story needs before a sprint takes it, with columns to check each story against the list.",
    category: "refinement",
    build: (ctx) => {
      const b = templateBuilders(ctx);
      const criteria = [
        "Value is clear: who it's for and why",
        "Acceptance criteria agreed",
        "Small enough to finish in a sprint",
        "Dependencies known and handled",
        "Sized by the team",
        "We know how to test it",
      ];
      return [
        ...header(
          b,
          "Definition of Ready",
          "Agree what a story needs before a sprint takes it, then check each story against the list.",
          1424
        ),
        b.frame(0, FRAMES_TOP, 464, 620, "✅ Ready when…", tint(GREEN)),
        ...criteria.map((c, i) =>
          b.sticky(16 + (i % 2) * 224, FRAMES_TOP + 16 + Math.floor(i / 2) * 192, c, LIME)
        ),
        ...noteColumn(
          b,
          { x: 504, y: FRAMES_TOP, w: 440, h: 620 },
          "🔍 To check",
          "Stories to check against the list",
          AMBER
        ),
        ...noteColumn(
          b,
          { x: 984, y: FRAMES_TOP, w: 440, h: 620 },
          "🚀 Ready for the sprint",
          "Stories that meet every point",
          CYAN
        ),
      ];
    },
  },
  {
    id: "estimation-ladder",
    name: "Estimation ladder",
    description:
      "A reference story on each rung from 1 to 13 points, a place for work that's too big, and a planning-poker vote.",
    category: "refinement",
    build: (ctx) => {
      const b = templateBuilders(ctx);
      const rungs = [1, 2, 3, 5, 8, 13];
      const colors = [GREEN, CYAN, BLUE, PURPLE, AMBER, RED];
      const w = 240;
      const gap = 24;
      const step = 60;
      const bottom = FRAMES_TOP + 240 + step * (rungs.length - 1);
      const splitX = rungs.length * (w + gap);
      return [
        ...header(
          b,
          "Estimation ladder",
          "Put a finished story everyone knows on each rung, then size new work against them.",
          splitX + w
        ),
        // A staircase: each rung a step higher than the one before.
        ...rungs.flatMap((points, i) => {
          const h = 240 + i * step;
          const x = i * (w + gap);
          const y = bottom - h;
          const label = `${points} point${points === 1 ? "" : "s"}`;
          return noteColumn(b, { x, y, w, h }, label, "A story this size", colors[i], undefined, {
            w: 200,
            h: 120,
          });
        }),
        ...noteColumn(
          b,
          { x: splitX, y: FRAMES_TOP, w, h: bottom - FRAMES_TOP },
          "✂ Too big: split it",
          "Split it before sizing",
          RED,
          CORAL,
          { w: 200, h: 120 }
        ),
        b.vote({ x: 140, y: bottom + 40 + 90 }),
      ];
    },
  },
  {
    id: "refinement",
    name: "Refinement",
    description:
      "One story at a time: the questions to answer, the risks, and ideas to split it, in a 10-minute timebox.",
    category: "refinement",
    build: (ctx) => {
      const b = templateBuilders(ctx);
      const width = 1584;
      const columns = [
        ["❓ Questions", "What do we need to find out?", CYAN],
        ["⚠ Risks", "What could go wrong?", AMBER],
        ["✂ Split ideas", "How could we slice it smaller?", PURPLE],
      ] as const;
      return [
        ...header(
          b,
          "Refinement",
          "Take one story at a time: ask your questions, name the risks, and slice it small enough to finish.",
          width - TIMER_SPACE
        ),
        cornerTimer(b, width, "Timebox", 600),
        b.card(0, FRAMES_TOP, 280, 160, "Story to refine", "As a … I want … so that …"),
        ...columns.flatMap(([label, prompt, color], i) =>
          noteColumn(b, { x: 320 + i * 432, y: FRAMES_TOP, w: 400, h: 560 }, label, prompt, color)
        ),
      ];
    },
  },
];

/* ─── The gallery's list ────────────────────────────────────────────── */

/** Every built-in template, by category in the gallery's order; the pack first within each. */
export const ALL_TEMPLATES: readonly TemplateDef[] = TEMPLATE_CATEGORIES.flatMap(({ id }) =>
  [...RETRO_TEMPLATES, ...PLANNING_TEMPLATES, ...TEMPLATES].filter((t) => t.category === id)
);

export function templatesIn(category: TemplateCategory): TemplateDef[] {
  return ALL_TEMPLATES.filter((t) => t.category === category);
}

export function getTemplate(id: string): TemplateDef | undefined {
  return ALL_TEMPLATES.find((t) => t.id === id);
}
