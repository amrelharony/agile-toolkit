/**
 * Scrum Guide & Patterns' next steps (lib/scrum-patterns/next-step): look
 * back at a pattern tried for 28 days with no look back from its 28th day
 * on, and mark a trying pattern as used once its retro action is done.
 * Example marks never count; the steps open the pattern's card.
 */

import { describe, expect, it } from "vitest";
import { scrumGuideNextSteps } from "@/lib/scrum-patterns/next-step";
import {
  SCRUM_PATTERN_LOG_ID,
  type RetroBoard,
  type ScrumPatternLog,
  type ScrumPatternMark,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-01T09:00:00.000Z";
const TODAY = "2026-12-01";
const mark = (over: Partial<ScrumPatternMark> = {}): ScrumPatternMark => ({
  id: "smark_1",
  patternId: "kaizen-pulse",
  status: "trying",
  since: "2026-11-01",
  updatedAt: AT,
  ...over,
});
const logs = (...marks: ScrumPatternMark[]): ScrumPatternLog[] => [
  { id: SCRUM_PATTERN_LOG_ID, marks, createdAt: AT, updatedAt: AT },
];
const board = (cards: { id: string; done?: boolean }[]): RetroBoard =>
  ({ id: "retro:current", cards }) as unknown as RetroBoard;

describe("scrumGuideNextSteps", () => {
  it("gives nothing without a log", () => {
    expect(scrumGuideNextSteps({ logs: undefined, boards: undefined }, TODAY)).toEqual([]);
  });

  it("asks to look back at a pattern tried for 28 days or more", () => {
    const [step] = scrumGuideNextSteps({ logs: logs(mark()), boards: [] }, TODAY);
    expect(step).toMatchObject({
      id: "scrum-guide-look-back",
      label: "Look back at Kaizen Pulse: keep it or drop it?",
      href: "/scrum-guide?pattern=kaizen-pulse",
    });
    expect(step.detail).toBe("The team has tried it for 30 days.");
  });

  it("waits until the 28th day, and a look back from that day on settles it", () => {
    expect(
      scrumGuideNextSteps({ logs: logs(mark({ since: "2026-11-04" })), boards: [] }, TODAY)
    ).toEqual([]);
    expect(
      scrumGuideNextSteps({ logs: logs(mark({ reviewedAt: "2026-11-29" })), boards: [] }, TODAY)
    ).toEqual([]);
    // An early look back doesn't count.
    expect(
      scrumGuideNextSteps({ logs: logs(mark({ reviewedAt: "2026-11-10" })), boards: [] }, TODAY)
    ).toHaveLength(1);
  });

  it("asks to mark a trying pattern as used once its retro action is done", () => {
    const sent = mark({
      since: "2026-11-20",
      sentTo: [{ route: "retro-action", targetId: "c1", at: AT }],
    });
    expect(
      scrumGuideNextSteps({ logs: logs(sent), boards: [board([{ id: "c1" }])] }, TODAY)
    ).toEqual([]);
    const [step] = scrumGuideNextSteps(
      { logs: logs(sent), boards: [board([{ id: "c1", done: true }])] },
      TODAY
    );
    expect(step).toMatchObject({
      id: "scrum-guide-adopt",
      label: "Mark Kaizen Pulse as one you use",
      href: "/scrum-guide?pattern=kaizen-pulse",
    });
  });

  it("never counts an example mark or a pattern that isn't trying", () => {
    const ex = mark({
      id: exampleId("kp"),
      sentTo: [{ route: "retro-action", targetId: "c1", at: AT }],
    });
    const done = board([{ id: "c1", done: true }]);
    expect(scrumGuideNextSteps({ logs: logs(ex), boards: [done] }, TODAY)).toEqual([]);
    expect(
      scrumGuideNextSteps({ logs: logs(mark({ status: "using" })), boards: [done] }, TODAY)
    ).toEqual([]);
  });
});
