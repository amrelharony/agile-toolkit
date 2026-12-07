import type { CeremonyKind } from "@/lib/sprints/cadence";

/**
 * The ceremony the example sets the filter to, which Clear example (and its
 * Undo) checks. A module of its own so the page can read it without loading
 * the example (./example loads on Load example's click); ./example
 * re-exports it.
 */
export const EXAMPLE_CEREMONY: CeremonyKind = "retro";
