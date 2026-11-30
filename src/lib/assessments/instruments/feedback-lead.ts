/**
 * Feedback Studio's statement set for a lead: nine statements in our own
 * words, rated by the people they lead or work with (shared parts in
 * `_feedback.ts`). Loaded through `loadInstrument("feedback-lead")`.
 */

import { feedbackInstrument } from "./_feedback";

export const instrument = feedbackInstrument({
  id: "feedback-lead",
  name: "Feedback for a lead",
  about:
    "Nine statements about how a lead gives direction and support, rated by the people they work with.",
  useWhen: "Ask the people you lead how you're doing, or run it for a lead who asked.",
  items: ["c1", "c2", "s1", "l1", "p1", "g1", "g2", "ld1", "ld2"],
});
