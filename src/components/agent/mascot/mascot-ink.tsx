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
export const accents: Partial<Record<string, Accent>> = {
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

  // The drawn versions (engine/reaction-clips.ts), placed against their own cells:
  // his hands, his lean and the winking eye are elsewhere in those.
  "drawn:wink": { glyph: "glint", x: 129, y: 44, step: 1 },
  "drawn:hairTidy": { glyph: "flick", x: 58, y: 23, step: 1 },
  "drawn:listenLeft": { glyph: "listen", x: 23, y: 74, step: 1, mirror: true },
  "drawn:listenRight": { glyph: "listen", x: 161, y: 74, step: 1 },
  "drawn:listenCloserLeft": { glyph: "listen", x: 23, y: 74, step: 1, mirror: true },
  "drawn:listenCloserRight": { glyph: "listen", x: 161, y: 74, step: 1 },
  "drawn:fingersWave": { glyph: "flick", x: 41, y: 47, step: 1 },
  "drawn:heelTapLeft": { glyph: "tap", x: 40, y: 187, step: 2 },
  "drawn:heelTapRight": { glyph: "tap", x: 160, y: 187, step: 2, mirror: true },
  "drawn:bashful": { glyph: "heart", x: 138, y: 44, step: 1 },
  "drawn:scan": { glyph: "lens", x: 17, y: 54, step: 0 },
  "drawn:reread": { glyph: "read", x: 20, y: 88, step: 0 },
  "drawn:rethink": { glyph: "undo", x: 137, y: 47, step: 1 },
  "drawn:weigh": { glyph: "glint", x: 149, y: 60, step: 1 },
  "drawn:unfold": { glyph: "open", x: 41, y: 73, step: 1 },
  "drawn:yes": { glyph: "check", x: 142, y: 50, step: 1 },
  "drawn:thumbsUp": { glyph: "glint", x: 31, y: 55, step: 1 },
  "drawn:bow": { glyph: "heart", x: 139, y: 52, step: 1 },
  "drawn:aha": { glyph: "glint", x: 49, y: 42, step: 0 },
  "drawn:highFive": { glyph: "strike", x: 47, y: 50, step: 0 },
};

// Draw the moving object and its hinge on separate layers. Their clocks start
// when the registered clip is visible, including after a slow pack download.
function GyroInk({ gesture }: { gesture: string }) {
  const turn = gesture.startsWith("turn-");
  const sweep = gesture.startsWith("sweep-");
  const right = gesture.endsWith("-right");
  const mint = "#72dac0",
    gold = "#ffc454",
    cream = "#fff2cc",
    ink = "#22222b";
  return (
    <svg
      className={styles.ink}
      data-amr-gyro={gesture}
      viewBox="0 0 192 208"
      aria-hidden="true"
      fill={mint}
      stroke={ink}
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform={right ? "translate(192 0) scale(-1 1)" : undefined}>
        {turn ? (
          // A rolling ball follows his leading shoe. Its panels turn while
          // its floor shadow stays flat and the planted foot stays still.
          <g className={styles.roll}>
            <ellipse cy="14" rx="13" ry="2" stroke="none" fill={ink} opacity=".23" />
            <g className={styles.panels}>
              <circle r="13" fill={gold} />
              <path d="M-12 -5 Q-1 -4 3 -12 Q8 -5 11 7 Q-1 3 -5 12 Q-10 8 -12 -5Z" />
              <path d="M-4 -3 Q0 -8 5 -3 L2 4 L-4 3Z" fill={cream} strokeWidth="1.5" />
            </g>
          </g>
        ) : sweep ? (
          // Folded paper glider takes off above the extended index finger.
          <g className={styles.glider}>
            <path d="M-19 -5 L17 -13 L10 2 L15 13Z" />
            <path d="M-19 -5 L16 -1 L5 3 L5 12 L-2 5Z" fill={cream} />
            <path d="M-19 -5 L15 13 L16 1Z" fill={gold} />
          </g>
        ) : gesture === "pitch-forward" ? (
          // His hand meets his heart and a second, smaller heart rises.
          <g className={styles.heart}>
            <path
              d="M0 15 C-6 10 -24 -3 -13 -13 Q-7 -18 0 -10 Q7 -18 14 -11 C23 -1 6 11 0 15Z"
              fill="#f37e61"
            />
            <path d="M-11 -6 Q-10 -10 -6 -9" fill="none" stroke={cream} strokeWidth="3" />
            <path
              d="M14 -14 Q20 -15 21 -23 Q22 -15 28 -14 Q22 -13 21 -5 Q20 -13 14 -14Z"
              fill={gold}
              strokeWidth="2"
            />
          </g>
        ) : gesture === "pitch-back" ? (
          <g className={styles.kite}>
            <path d="M-4 13 Q-19 11 -17 22 T-32 29" fill="none" />
            <path d="M-23 14 L-11 21 L-13 13 L-23 21Z" fill={gold} strokeWidth="1.6" />
            <path d="M-4 14 L-13 -6 L3 -15 L14 -2Z" />
            <path d="M-4 14 L3 -15 L14 -2Z" fill={gold} />
            <path d="M-13 -6 L14 -2" strokeWidth="1.7" />
          </g>
        ) : (
          // A pinwheel turns on the spot while he bends both knees.
          <g className={styles.pinwheel}>
            <path d="M0 0 L-4 39" fill="none" strokeWidth="5" />
            <path d="M0 0 L-4 39" stroke={cream} strokeWidth="2" />
            <g className={styles.blades}>
              {[0, 90, 180, 270].map((angle) => (
                <path
                  key={angle}
                  transform={`rotate(${angle})`}
                  d="M0 0 L-17 -14 L-2 -17 Q7 -15 0 0Z"
                  fill={angle % 180 ? gold : mint}
                />
              ))}
              <circle r="4" fill={cream} />
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}

export function MascotInk({ clip, src }: { clip: Clip; src: string }) {
  if (clip.name.startsWith("gyro-")) return <GyroInk gesture={clip.name.slice(5)} />;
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
