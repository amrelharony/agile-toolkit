import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";
import {
  POINTS_HINT,
  takeQueuedStories,
  writeBackPokerEstimate,
} from "@/lib/handoffs/poker-writeback";
import {
  POKER_LOG_ID,
  STORY_QUEUE_TOOL,
  pokerQueueRoute,
  storyQueueSource,
} from "@/lib/handoffs/targets/poker-queue";
import { isValidSession } from "@/app/(tools)/planning-poker/types";

/**
 * Sprint Planning queues workspace stories for Planning Poker; an accepted
 * numeric estimate becomes the story's points. A T-shirt size is logged but
 * can't become points. A story's notes and acceptance criteria go with it,
 * folded into the description the session already carries.
 */

const ws = () => useWorkspaceStore.getState();
const log = () => ws().pokerEstimationLogs?.find((d) => d.id === POKER_LOG_ID);

beforeEach(() => {
  useWorkspaceStore.setState({
    stories: [{ id: "st1", title: "Fraud checks", status: "todo", sprintId: "s2" }],
    pokerEstimationLogs: [],
  });
});

function queueAndTake(): string {
  pokerQueueRoute.send({ title: "Fraud checks", sourceRef: { tool: "story", id: "st1" } });
  const [session] = takeQueuedStories();
  return session.id;
}

describe("poker write-back to stories", () => {
  it("writes a numeric estimate to the story's points and clears the queue", () => {
    const sessionStoryId = queueAndTake();
    const result = writeBackPokerEstimate({ sessionStoryId, value: "5", scaleType: "fibonacci" });
    expect(result.written).toBe(true);
    expect(result.reason).toBeUndefined();
    expect(ws().stories[0].points).toBe(5);
    expect(log()?.queue ?? []).toHaveLength(0);
    expect(log()?.estimates[0]).toMatchObject({
      storyTitle: "Fraud checks",
      finalEstimate: "5",
      sourceRef: { tool: "story", id: "st1" },
      // Which session story it was: the queue entry that knew is gone now.
      sessionStoryId,
    });
  });

  it("logs a non-numeric estimate without inventing points, and says it isn't points", () => {
    const sessionStoryId = queueAndTake();
    const result = writeBackPokerEstimate({ sessionStoryId, value: "M", scaleType: "tshirt" });
    expect(result.written).toBe(false);
    // The page tells the host the story still needs points: it has left the queue.
    expect(result.reason).toBe("not-points");
    // It had none, so it keeps none: the page says it still needs some.
    expect(result.keptPoints).toBeUndefined();
    expect(ws().stories[0].points).toBeUndefined();
    expect(log()?.estimates[0]?.finalEstimate).toBe("M");
    expect(log()?.queue ?? []).toHaveLength(0);
  });

  it("says a story that already has points keeps them, when the value isn't points", () => {
    // Sized while it waited in the queue (a round without a meeting can run
    // for weeks), or queued by an agent: a size agreed now leaves its points
    // as they are, and the page says so rather than that it needs some.
    const sessionStoryId = queueAndTake();
    useWorkspaceStore.setState({ stories: [{ ...ws().stories[0], points: 5 }] });
    const result = writeBackPokerEstimate({ sessionStoryId, value: "M", scaleType: "tshirt" });
    expect(result).toMatchObject({ written: false, reason: "not-points", keptPoints: 5 });
    expect(ws().stories[0].points).toBe(5);
    expect(log()?.estimates[0]?.finalEstimate).toBe("M");
  });

  it("takes a plain number like 0.5 as points, not a ½ card: the page's hint says which", () => {
    // A custom deck can hold "½". It isn't written, and the page says points
    // take a plain number, like 3 or 0.5: a "0.5" card is written.
    const half = queueAndTake();
    expect(
      writeBackPokerEstimate({ sessionStoryId: half, value: "½", scaleType: "custom" })
    ).toMatchObject({ written: false, reason: "not-points" });
    expect(ws().stories[0].points).toBeUndefined();
    expect(POINTS_HINT).toBe("A story's points take a plain number, like 3 or 0.5.");
    for (const [value, points] of [
      ["0.5", 0.5],
      ["3", 3],
    ] as const) {
      const sessionStoryId = queueAndTake();
      expect(writeBackPokerEstimate({ sessionStoryId, value, scaleType: "custom" }).written).toBe(
        true
      );
      expect(ws().stories[0].points).toBe(points);
    }
  });

  it("writes nothing when the story is gone, but still logs the estimate and clears the queue", () => {
    const sessionStoryId = queueAndTake();
    useWorkspaceStore.setState({ stories: [] });
    const result = writeBackPokerEstimate({ sessionStoryId, value: "3", scaleType: "fibonacci" });
    expect(result).toMatchObject({ written: false, reason: "source-gone" });
    expect(result.item?.sourceRef).toEqual({ tool: "story", id: "st1" });
    expect(log()?.estimates.map((e) => e.finalEstimate)).toEqual(["3"]);
    expect(log()?.queue ?? []).toHaveLength(0);
  });

  it("says the story is gone even for a value that isn't points", () => {
    // There is no story left to need points.
    const sessionStoryId = queueAndTake();
    useWorkspaceStore.setState({ stories: [] });
    expect(writeBackPokerEstimate({ sessionStoryId, value: "M", scaleType: "tshirt" }).reason).toBe(
      "source-gone"
    );
  });
});

describe("a queued story's notes and acceptance criteria", () => {
  const detailed: Story = {
    id: "st1",
    title: "Fraud checks",
    status: "todo",
    sprintId: "s2",
    notes: "Card payments only.",
    acceptanceCriteria: "- A flagged payment is held\n- The customer is told why",
    link: "https://tracker.example.com/PAY-12",
    ticketKey: "PAY-12",
  };
  const folded =
    "Card payments only.\n\nAcceptance criteria:\n- A flagged payment is held\n- The customer is told why";

  it("go to the queue as the one description Poker shows", () => {
    expect(storyQueueSource(detailed)).toEqual({
      title: "Fraud checks",
      description: folded,
      sourceRef: { tool: STORY_QUEUE_TOOL, id: "st1" },
    });
    // A story with neither sends no description, as before.
    expect(storyQueueSource({ id: "st2", title: "Receipts" })).toEqual({
      title: "Receipts",
      sourceRef: { tool: "story", id: "st2" },
    });
  });

  it("reach the session story unchanged, in the shape the live room already carries", () => {
    pokerQueueRoute.send(storyQueueSource(detailed));
    expect(log()?.queue?.[0]).toMatchObject({ title: "Fraud checks", description: folded });
    const [session] = takeQueuedStories();
    expect(session).toEqual({
      id: expect.any(String),
      title: "Fraud checks",
      description: folded,
      finalEstimate: null,
    });
    // The room's validator takes it: title, description, estimate, nothing new.
    expect(
      isValidSession({
        roomCode: "ABCD",
        sessionName: "Refinement",
        scale: ["1", "2", "3"],
        scaleType: "fibonacci",
        host: "Ann",
        hostId: "p1",
        participants: [{ id: "p1", name: "Ann", vote: null }],
        stories: [session],
        currentStoryIdx: 0,
        revealed: false,
      })
    ).toBe(true);
  });

  it("still write the estimate back to the story", () => {
    pokerQueueRoute.send(storyQueueSource(detailed));
    const [session] = takeQueuedStories();
    useWorkspaceStore.setState({ stories: [detailed] });
    expect(
      writeBackPokerEstimate({ sessionStoryId: session.id, value: "8", scaleType: "fibonacci" })
        .written
    ).toBe(true);
    expect(ws().stories[0]).toMatchObject({ points: 8, notes: "Card payments only." });
  });
});
