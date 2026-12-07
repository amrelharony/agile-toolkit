export interface RetroColumn {
  key: string;
  label: string;
  color: string;
  icon: string;
}

export interface RetroFormat {
  id: string;
  name: string;
  description: string;
  columns: RetroColumn[];
}

/**
 * The colours a column gets when nobody chose one: a custom format's
 * columns, and a live room's columns from a format the participant doesn't
 * have, in this order. All brand colours `themed()` maps onto each theme,
 * so they stay readable in comic, night and high contrast.
 */
export const RETRO_COLUMN_PALETTE: readonly string[] = [
  "#00f0ff",
  "#00ff88",
  "#f59e0b",
  "#a855f7",
  "#ef4444",
  "#60a5fa",
];

export const retroFormats: RetroFormat[] = [
  {
    id: "start-stop-continue",
    name: "Start / Stop / Continue",
    description:
      "Classic 3-column format. Identify new practices to adopt, habits to drop, and things working well to keep.",
    columns: [
      { key: "start", label: "Start", color: "#00ff88", icon: "▶" },
      { key: "stop", label: "Stop", color: "#ef4444", icon: "■" },
      { key: "continue", label: "Continue", color: "#00f0ff", icon: "↻" },
    ],
  },
  {
    id: "4ls",
    name: "4Ls",
    description:
      "Liked, Learned, Lacked, Longed For — a deep-dive retrospective that uncovers both positives and gaps.",
    columns: [
      { key: "liked", label: "Liked", color: "#00ff88", icon: "♥" },
      { key: "learned", label: "Learned", color: "#00f0ff", icon: "✦" },
      { key: "lacked", label: "Lacked", color: "#f59e0b", icon: "△" },
      { key: "longed-for", label: "Longed For", color: "#a855f7", icon: "★" },
    ],
  },
  {
    id: "sailboat",
    name: "Sailboat",
    description:
      "A metaphorical format. Anchors hold you back, Wind propels you forward, Rocks are risks ahead, Island is your goal.",
    columns: [
      { key: "anchor", label: "Anchor", color: "#ef4444", icon: "⚓" },
      { key: "wind", label: "Wind", color: "#00ff88", icon: "💨" },
      { key: "rocks", label: "Rocks", color: "#f59e0b", icon: "🪨" },
      { key: "island", label: "Island", color: "#00f0ff", icon: "🏝" },
    ],
  },
  {
    id: "mad-sad-glad",
    name: "Mad / Sad / Glad",
    description:
      "Emotion-focused format. Surface frustrations, disappointments, and wins to drive team morale insights.",
    columns: [
      { key: "mad", label: "Mad", color: "#ef4444", icon: "😠" },
      { key: "sad", label: "Sad", color: "#60a5fa", icon: "😢" },
      { key: "glad", label: "Glad", color: "#00ff88", icon: "😄" },
    ],
  },
  {
    id: "daki",
    name: "DAKI",
    description:
      "Drop, Add, Keep, Improve — a structured format for process improvement focused on concrete changes.",
    columns: [
      { key: "drop", label: "Drop", color: "#ef4444", icon: "✕" },
      { key: "add", label: "Add", color: "#00ff88", icon: "+" },
      { key: "keep", label: "Keep", color: "#00f0ff", icon: "✓" },
      { key: "improve", label: "Improve", color: "#f59e0b", icon: "↑" },
    ],
  },
  {
    id: "starfish",
    name: "Starfish",
    description:
      "Five-point retrospective: Stop, Less Of, Keep, More Of, Start — perfect for nuanced team calibration.",
    columns: [
      { key: "stop", label: "Stop", color: "#ef4444", icon: "✕" },
      { key: "less-of", label: "Less Of", color: "#f97316", icon: "↓" },
      { key: "keep", label: "Keep", color: "#00f0ff", icon: "✓" },
      { key: "more-of", label: "More Of", color: "#a855f7", icon: "↑" },
      { key: "start", label: "Start", color: "#00ff88", icon: "▶" },
    ],
  },
  {
    id: "lean-coffee",
    name: "Lean Coffee",
    description:
      "Agenda-less meeting format. Team members propose topics, vote on priority, then discuss in order.",
    columns: [
      { key: "to-discuss", label: "To Discuss", color: "#00f0ff", icon: "💬" },
      { key: "discussing", label: "Discussing", color: "#f59e0b", icon: "▶" },
      { key: "done", label: "Done", color: "#00ff88", icon: "✓" },
    ],
  },
  {
    id: "timeline",
    name: "Timeline",
    description:
      "Quarter-by-quarter review of the year. Reflect on what happened in Q1–Q4 to spot seasonal patterns.",
    columns: [
      { key: "q1", label: "Q1 (Jan–Mar)", color: "#00f0ff", icon: "①" },
      { key: "q2", label: "Q2 (Apr–Jun)", color: "#00ff88", icon: "②" },
      { key: "q3", label: "Q3 (Jul–Sep)", color: "#f59e0b", icon: "③" },
      { key: "q4", label: "Q4 (Oct–Dec)", color: "#a855f7", icon: "④" },
    ],
  },
  {
    // lib/retro/celebration-grid reads a board in it as the grid; its credit
    // (lib/management-kit/credit) is rendered and exported, never stored.
    id: "celebration-grid",
    name: "Celebration Grid",
    description:
      "Sort what happened into mistakes, experiments and everyday practices, and by whether each worked. Celebrate what you learned, not only what went well.",
    columns: [
      { key: "mistake-failed", label: "Mistake that hurt", color: "#ef4444", icon: "⚠" },
      {
        key: "mistake-worked",
        label: "Mistake that turned out fine",
        color: "#f59e0b",
        icon: "🍀",
      },
      { key: "experiment-failed", label: "Experiment that failed", color: "#a855f7", icon: "🧪" },
      { key: "experiment-worked", label: "Experiment that worked", color: "#00f0ff", icon: "💡" },
      { key: "practice-failed", label: "Practice that let us down", color: "#60a5fa", icon: "🔧" },
      { key: "practice-worked", label: "Practice that worked", color: "#00ff88", icon: "✓" },
    ],
  },
  {
    id: "seismograph",
    name: "Emotional Seismograph",
    description:
      "Draw how the sprint felt, day by day: each card is a high, a steady stretch or a low on the day it happened. Then talk through the peaks and dips.",
    columns: [
      { key: "highs", label: "Highs", color: "#00ff88", icon: "▲" },
      { key: "steady", label: "Steady", color: "#60a5fa", icon: "–" },
      { key: "lows", label: "Lows", color: "#f59e0b", icon: "▼" },
    ],
  },
];

/**
 * An overall retro across teams (the tools plan's phase 3, P3.10): after
 * their own retros, each team brings its top items, the room finds what
 * they share and agrees changes no team can make alone. Kept out of
 * `retroFormats`, so Surprise me, the format count and every list of the
 * team formats leave it out: the format picker starts it from a card of
 * its own, with the teams (lib/retro/overall). Its id and column keys are
 * lib/retro/overall-format's.
 */
export const OVERALL_RETRO_FORMAT: RetroFormat = {
  id: "overall",
  name: "Overall retro",
  description:
    "For several teams after their own retros: each brings its top items, you find what's shared, and agree changes no team can make alone.",
  columns: [
    { key: "across-helps", label: "Helps across teams", color: "#00ff88", icon: "✦" },
    { key: "between-us", label: "Gets in the way between teams", color: "#f59e0b", icon: "△" },
    { key: "system", label: "Change the system", color: "#00f0ff", icon: "↻" },
  ],
};
