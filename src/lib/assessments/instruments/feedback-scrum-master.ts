/**
 * Feedback Studio's statement set for a Scrum Master: nine statements in our
 * own words, rated by the people they work with (shared parts in
 * `_feedback.ts`). Loaded through `loadInstrument("feedback-scrum-master")`.
 */

import { feedbackInstrument } from "./_feedback";

export const instrument = feedbackInstrument({
  id: "feedback-scrum-master",
  name: "Feedback for a Scrum Master",
  about:
    "Nine statements about how a Scrum Master helps the team, rated by the people they work with.",
  useWhen: "Ask your team how you're doing as their Scrum Master, or run it for one who asked.",
  items: ["c2", "s1", "s2", "l1", "p1", "t1", "t2", "sm1", "sm2"],
});
