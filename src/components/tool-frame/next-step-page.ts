/**
 * What a tool's page hands its "Next step" card (`<ToolPageWrapper
 * nextStep>`): what the page shows that the card's rule can't read from
 * the workspace. A rule reads workspace slices (lib/tools/next-steps), so
 * an example held in the page's own state never reached it, and the card
 * read as a claim about the example above it.
 *
 * Types only, in a module of its own: the wrapper loads the card on the
 * client only, so it mustn't import the card's module.
 */
export interface NextStepPage {
  /**
   * An example the page keeps in its own state is on screen. No rule ever
   * sees it, so the card says its step is for the person's own data.
   */
  preview?: boolean;
}
