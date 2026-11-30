/**
 * Feedback Studio's statement set for a Product Owner: eight statements in
 * our own words, rated by the people they work with (shared parts in
 * `_feedback.ts`). Loaded through `loadInstrument("feedback-product-owner")`.
 */

import { feedbackInstrument } from "./_feedback";

export const instrument = feedbackInstrument({
  id: "feedback-product-owner",
  name: "Feedback for a Product Owner",
  about:
    "Eight statements about how a Product Owner sets direction and listens, rated by the people they work with.",
  useWhen: "Ask your team how you're doing as their Product Owner, or run it for one who asked.",
  items: ["c1", "c2", "l1", "l2", "p1", "g2", "po1", "po2"],
});
