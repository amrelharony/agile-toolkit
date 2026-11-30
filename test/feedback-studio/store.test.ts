/**
 * Feedback Studio's store (lib/feedback-studio/store): a write that would
 * hold more notes or asks than the store keeps is refused ("full"), rather
 * than cut to the newest by the reader, which would drop someone's oldest
 * rows without a word. A write at the caps is still taken.
 */

import { beforeEach, describe, expect, it } from "vitest";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_STUDIO_INITIAL,
  type FeedbackAsk,
  type FeedbackNote,
} from "@/lib/feedback-studio/state";
import {
  feedbackStudioState,
  hydrateFeedbackStudio,
  updateFeedbackStudio,
  useFeedbackStudio,
} from "@/lib/feedback-studio/store";

const AT = "2026-11-20T09:00:00.000Z";
const note = (id: string, createdAt = AT): FeedbackNote => ({
  id,
  model: "sbi",
  kind: "change",
  parts: { situation: "In standup", behaviour: "you spoke first", impact: "we heard you" },
  status: "draft",
  createdAt,
  updatedAt: createdAt,
});
const ask = (id: string): FeedbackAsk => ({
  id,
  about: "me",
  subject: "Alex",
  role: "lead",
  instrumentId: "feedback-lead",
  version: 1,
  invited: 6,
  createdAt: AT,
  updatedAt: AT,
});

beforeEach(async () => {
  await hydrateFeedbackStudio();
  useFeedbackStudio.setState({ ...FEEDBACK_STUDIO_INITIAL });
});

describe("updateFeedbackStudio and the lists' caps", () => {
  it("refuses a write past the notes' cap and keeps every note", () => {
    const mine = Array.from({ length: FEEDBACK_LIMITS.notes }, (_, i) =>
      note(`n${i}`, new Date(Date.UTC(2026, 8, 1 + i)).toISOString())
    );
    expect(updateFeedbackStudio((s) => ({ ...s, notes: mine }))).toEqual({ ok: true });
    // A newer row would have pushed the oldest out through the reader's cut.
    expect(updateFeedbackStudio((s) => ({ ...s, notes: [note("new"), ...s.notes] }))).toEqual({
      ok: false,
      reason: "full",
    });
    expect(
      feedbackStudioState()
        .notes.map((n) => n.id)
        .sort()
    ).toEqual(mine.map((n) => n.id).sort());
  });

  it("refuses a write past the asks' cap", () => {
    const mine = Array.from({ length: FEEDBACK_LIMITS.asks }, (_, i) => ask(`fbask_${i}`));
    expect(updateFeedbackStudio((s) => ({ ...s, asks: mine }))).toEqual({ ok: true });
    expect(updateFeedbackStudio((s) => ({ ...s, asks: [ask("fbask_new"), ...s.asks] }))).toEqual({
      ok: false,
      reason: "full",
    });
    expect(feedbackStudioState().asks).toHaveLength(FEEDBACK_LIMITS.asks);
  });
});
