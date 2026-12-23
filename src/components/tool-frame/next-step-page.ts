/**
 * What a tool's page hands its "Next step" card (`<ToolPageWrapper
 * nextStep>`): what the page shows that the card's rule can't read from
 * the workspace. A rule reads workspace slices (lib/tools/next-steps), so
 * an example held in the page's own state, or data in the tool's own
 * store, never reached it: the card read as a claim about the example
 * above it, or asked for data the page already showed.
 *
 * Types only, in a module of its own: the wrapper loads the card on the
 * client only, so it mustn't import the card's module.
 */
export interface NextStepPage {
  /**
   * An example the page keeps in its own state (or in the tool's own store,
   * or partly in workspace rows its rule leaves out) is on screen. No rule
   * ever sees it, so the card says its step is for the person's own data.
   * A tool that holds its example below the wrapper tells the page through
   * `useNextStepPreview` (next-step-preview).
   */
  preview?: boolean;
  /**
   * The page's own data for its rule's `steps` (lib/tools/next-steps
   * `NextStepRule`), in the shape that rule declares: Cycle Time's typed
   * items, say. Keep it a stable value (memoised): the card works the
   * steps out again whenever it changes.
   */
  data?: unknown;
}
