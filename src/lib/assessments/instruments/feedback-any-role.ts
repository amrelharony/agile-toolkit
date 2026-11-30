/**
 * Feedback Studio's statement set for any role: six statements in our own
 * words that suit anyone, rated by the people they work with (shared parts
 * in `_feedback.ts`). Loaded through `loadInstrument("feedback-any-role")`.
 */

import { feedbackInstrument } from "./_feedback";

export const instrument = feedbackInstrument({
  id: "feedback-any-role",
  name: "Feedback for any role",
  about: "Six statements that suit any role, rated by the people someone works with.",
  useWhen: "When no other role fits, or the people answering work with someone in different ways.",
  items: ["c1", "s1", "l1", "p1", "g1", "t1"],
});
