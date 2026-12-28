"use client";

/**
 * The ball in Amr's goal (docs/mascot/album-sheets.json A189): his sheet draws the dive,
 * the site shoots. It comes in from the front as he leaves his feet; one he takes and
 * holds, the other goes past his fingers. Drawn in ink like the panels, over him while it
 * flies and gone with the scene.
 */

import styles from "./mascot-assistant.module.css";

/** The shot a scene takes, if it's one of his goals. */
export function shotOf(clipName: string | undefined): "save" | "miss" | null {
  if (clipName === "scene:a189.save") return "save";
  if (clipName === "scene:a189.miss") return "miss";
  return null;
}

export function MascotBall({ shot }: { shot: "save" | "miss" }) {
  return (
    <svg
      viewBox="-12 -12 24 24"
      className={shot === "save" ? styles.ballSaved : styles.ballMissed}
      data-amr-ball={shot}
      aria-hidden="true"
    >
      <circle r="10.5" fill="#fff8e4" stroke="#22222b" strokeWidth="2" />
      <path d="M0-4.6 4.4-1.4 2.7 3.7H-2.7L-4.4-1.4Z" fill="#22222b" />
      <path
        d="M0-4.6V-10M4.4-1.4 9.6-3M2.7 3.7 6 8.2M-2.7 3.7-6 8.2M-4.4-1.4-9.6-3"
        stroke="#22222b"
        strokeWidth="1.6"
        fill="none"
      />
    </svg>
  );
}
