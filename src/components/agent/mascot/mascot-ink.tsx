import type { Clip } from "./engine/clips";
import styles from "./mascot-ink.module.css";

// Small pen strokes drawn in the same coordinates as Amr's 192 × 208 cells.
// One anchored, silent accent per action. Keep his face and fingers clear.
const pen = {
  glint: "M0 -14 Q1 -1 11 0 Q1 1 0 14 Q-1 1 -11 0 Q-1 -1 0 -14Z",
  listen: "M-4 -8 Q3 0 -4 8 M3 -13 Q15 0 3 13",
  flick: "M-10 8 Q-11 -3 -3 -10 M-3 6 Q-3 1 2 -4",
  strike: "M-12 4 L-3 7 M-7 -6 L0 1 M3 -11 L5 -3",
  heart: "M0 11 C-22 -2 -7 -17 0 -7 C7 -17 22 -2 0 11Z",
  tap: "M-13 3 Q-8 1 -3 2 M-7 -8 L-1 -4 M5 -11 L6 -6",
  read: "M-9 -10 H8 Q11 -10 11 -6 V10 H-9Z M-4 -4 H6 M-4 3 H2",
  lens: "M4 -3 A8 8 0 1 1 -12 -3 A8 8 0 1 1 4 -3 M2 3 L11 12",
  undo: "M-4 -12 L-12 -4 L-4 3 M-10 -4 C9 -10 15 0 6 10",
  open: "M-13 -8 Q-8 -11 0 -6 Q8 -11 13 -8 V9 Q8 6 0 11 Q-8 6 -13 9Z M0 -6 V10",
  check: "M-11 -1 Q-6 2 -4 8 Q2 -2 11 -11",
};

interface Accent {
  glyph: keyof typeof pen;
  x: number;
  y: number;
  step: number;
  mirror?: boolean;
}

// Cue points are pose indices. Time follows any future retiming of the clip.
const accents: Partial<Record<string, Accent>> = {
  wink: { glyph: "glint", x: 52, y: 49, step: 2 },
  hairTidy: { glyph: "flick", x: 56, y: 24, step: 2 },
  listenLeft: { glyph: "listen", x: 50, y: 57, step: 1, mirror: true },
  listenRight: { glyph: "listen", x: 141, y: 57, step: 1 },
  listenCloserLeft: { glyph: "listen", x: 50, y: 57, step: 1, mirror: true },
  listenCloserRight: { glyph: "listen", x: 141, y: 57, step: 1 },
  fingersWave: { glyph: "flick", x: 27, y: 43, step: 1 },
  highFive: { glyph: "strike", x: 31, y: 37, step: 0 },
  heelTapLeft: { glyph: "tap", x: 39, y: 190, step: 3 },
  heelTapRight: { glyph: "tap", x: 153, y: 190, step: 3, mirror: true },
  bashful: { glyph: "heart", x: 143, y: 45, step: 1 },
  scan: { glyph: "lens", x: 48, y: 70, step: 0 },
  reread: { glyph: "read", x: 47, y: 80, step: 1 },
  rethink: { glyph: "undo", x: 141, y: 47, step: 1 },
  weigh: { glyph: "glint", x: 43, y: 85, step: 3 },
  unfold: { glyph: "open", x: 43, y: 85, step: 2 },
  yes: { glyph: "check", x: 140, y: 51, step: 1 },
  thumbsUp: { glyph: "glint", x: 45, y: 73, step: 1 },
  bow: { glyph: "heart", x: 143, y: 49, step: 1 },
};

export function MascotInk({ clip, src }: { clip: Clip; src: string }) {
  const cue = accents[clip.name];
  if (!cue) return null;
  const { glyph, x, y, mirror, step } = cue;
  const delay = clip.steps.slice(0, step).reduce((sum, pose) => sum + pose.ms, 0);
  const solid = glyph === "glint" || glyph === "heart";
  return (
    <>
      {clip.name === "wink" && (
        // Exactly the left eyelid from the closed-eye cell, on the matching
        // open-eyed head only. The frame selector also handles dropped frames.
        <div className={styles.lid} style={{ backgroundImage: `url(${src})` }} />
      )}
      <svg className={styles.ink} data-amr-ink={glyph} viewBox="0 0 192 208" aria-hidden="true">
        <g transform={`translate(${x} ${y}) scale(${mirror ? -1 : 1} 1)`}>
          <g
            className={styles.mark}
            style={{ animationDelay: `${delay}ms` }}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={pen[glyph]} stroke="#fff8e4" strokeWidth={solid ? 6 : 9} />
            <path
              d={pen[glyph]}
              stroke="#22222b"
              strokeWidth={solid ? 3 : 5}
              fill={solid ? (glyph === "heart" ? "#fd8366" : "#ffc64f") : "none"}
            />
          </g>
        </g>
      </svg>
    </>
  );
}
