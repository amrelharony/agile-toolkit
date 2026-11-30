/**
 * Feedback Studio's statement set for a teammate: eight statements in our
 * own words, rated by the people they work with (shared parts in
 * `_feedback.ts`). Loaded through `loadInstrument("feedback-teammate")`.
 */

import { feedbackInstrument } from "./_feedback";

export const instrument = feedbackInstrument({
  id: "feedback-teammate",
  name: "Feedback for a teammate",
  about:
    "Eight statements about how a teammate helps and works with others, rated by the people they work with.",
  useWhen: "Ask your teammates how you work with them, or run it for a colleague who asked.",
  items: ["s1", "l1", "l2", "p1", "g1", "t1", "tm1", "tm2"],
});
