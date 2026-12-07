import type { OverallPanel } from "./overall-panel";
import type { OverallStart } from "./overall-start";

/**
 * The overall retro's start form and teams panel come on chunks of their
 * own. Once fetched, each is kept here, so a form or board that shows one
 * later draws it in the same paint as what sits around it. Through
 * next/dynamic alone it would wait on a Suspense fallback, which React
 * reveals up to half a second later, and the columns below jump when it does.
 */
let start: typeof OverallStart | null = null;
let panel: typeof OverallPanel | null = null;

/**
 * Start fetching both, as soon as the Overall retro card is pointed at,
 * focused or pressed. Each is fetched once; a failed fetch is left for
 * next/dynamic to retry and report when the part is shown.
 */
export function preloadOverall(): void {
  if (!start) {
    void import("./overall-start").then(
      (m) => {
        start = m.OverallStart;
      },
      () => {}
    );
  }
  if (!panel) {
    void import("./overall-panel").then(
      (m) => {
        panel = m.OverallPanel;
      },
      () => {}
    );
  }
}

/** The start form, once its chunk is here; null before. */
export function loadedOverallStart(): typeof OverallStart | null {
  return start;
}

/** The teams panel, once its chunk is here; null before. */
export function loadedOverallPanel(): typeof OverallPanel | null {
  return panel;
}
