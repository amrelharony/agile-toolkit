import type { AdkarGroup, AdkarInitiative } from "@/lib/stores/workspace-types";

/** The Change curve tab's "Ask the group", which opens the page's one live round. */
export interface CurveAsk {
  /** Open the round card for this group. */
  onAsk: (group: AdkarGroup) => void;
  /** Why no group can be asked now (the example, a live round), or null. */
  reason: string | null;
  /** The group the round card is open for, when it is one of this initiative's. */
  askingGroupId: string | null;
}

/**
 * What a lens tab (Kotter check, Lean Change, Change curve) gets from the
 * page to change its own initiative: the page's write, which goes to the
 * workspace or, while the example is shown, to the example in memory.
 */
export interface Lens {
  /**
   * Change this initiative with `fn`. False when the document would be too
   * big to save: nothing was written, and the page says so.
   */
  change: (fn: (i: AdkarInitiative) => AdkarInitiative) => boolean;
  /** Log a history line (nothing is logged while the example is shown). */
  record: (action: string, payload?: Record<string, unknown>) => void;
  announce: (text: string) => void;
  /** Today, "YYYY-MM-DD". */
  today: string;
  /** The example is shown: nothing reaches the workspace. */
  preview: boolean;
}
