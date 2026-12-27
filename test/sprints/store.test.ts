/**
 * Removing a sprint from a sprint tool, then Undo, puts back everything the
 * removal took: the sprint, its series, and the story and canvas links that
 * `removeSprint` cleared. Its unfinished stories go back to the backlog in
 * the meantime. The story writers return the story as the store saved it,
 * after its own stamps and cleaning.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import { backlogStories } from "@/app/(tools)/sprint-planning/view";
import {
  removeSprintWithSeries,
  setStoryBlocked,
  setStoryDodCheck,
  setStorySprint,
  setStoryStatus,
  updateSeries,
  updateSprint,
} from "@/lib/sprints/store";
import { withDay } from "@/lib/sprints/series";
import { cardFixture } from "../canvas/object-fixtures";

const SPRINT: Sprint = {
  id: "sprint_1",
  name: "Sprint 1",
  startDate: "2026-10-05",
  endDate: "2026-10-16",
  pointsPlanned: 40,
  status: "active",
};

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  const ws = useWorkspaceStore.getState();
  ws.upsertSprint(SPRINT);
  ws.upsertStory({ id: "st1", title: "Login", status: "todo", sprintId: "sprint_1" });
  ws.upsertStory({ id: "st2", title: "Logout", status: "todo", sprintId: "sprint_1" });
  ws.upsertWhiteboardObjects([
    cardFixture({ id: "card1", sourceRef: { tool: "sprint", entityId: "sprint_1" } }),
  ]);
  updateSeries("sprint_1", (s) => withDay(s, 0, { remaining: 40 }));
});

describe("removeSprintWithSeries", () => {
  it("removes the sprint, its series and its links, and Undo restores them", () => {
    const undo = removeSprintWithSeries("sprint_1");
    let state = useWorkspaceStore.getState();
    expect(state.sprints).toEqual([]);
    expect(state.sprintSeries).toEqual([]);
    expect(state.stories.every((s) => s.sprintId === undefined)).toBe(true);
    expect(state.whiteboardObjects?.[0].sourceRef).toBeUndefined();

    // Meanwhile, one story was planned into another sprint.
    useWorkspaceStore
      .getState()
      .upsertStory({ id: "st2", title: "Logout", status: "todo", sprintId: "sprint_9" });

    undo!();
    state = useWorkspaceStore.getState();
    expect(state.sprints).toEqual([SPRINT]);
    expect(state.sprintSeries?.[0].days).toEqual([{ day: 0, remaining: 40 }]);
    expect(state.stories.find((s) => s.id === "st1")?.sprintId).toBe("sprint_1");
    // Not pulled back from the sprint it moved to.
    expect(state.stories.find((s) => s.id === "st2")?.sprintId).toBe("sprint_9");
    expect(state.whiteboardObjects?.[0].sourceRef).toEqual({
      tool: "sprint",
      entityId: "sprint_1",
    });
  });

  describe("with work under way", () => {
    const FLOW: Story[] = [
      { id: "todo", title: "To do", status: "todo", sprintId: "sprint_1", points: 5 },
      {
        id: "wip",
        title: "In progress",
        status: "in_progress",
        sprintId: "sprint_1",
        points: 3,
        startedAt: "2026-10-06T09:00:00.000Z",
        createdAt: "2026-10-01T09:00:00.000Z",
        statusHistory: [{ status: "in_progress", from: "todo", at: "2026-10-06T09:00:00.000Z" }],
        sprintHistory: [{ sprintId: "sprint_1", at: "2026-10-05T09:00:00.000Z", points: 3 }],
      },
      {
        id: "review",
        title: "Review",
        status: "review",
        sprintId: "sprint_1",
        startedAt: "2026-10-07T09:00:00.000Z",
      },
      {
        id: "done",
        title: "Done",
        status: "done",
        sprintId: "sprint_1",
        startedAt: "2026-10-06T09:00:00.000Z",
        doneAt: "2026-10-08T09:00:00.000Z",
      },
      { id: "waiting", title: "Never planned", status: "backlog" },
    ];
    const stories = () => useWorkspaceStore.getState().stories;
    const byId = (id: string) => stories().find((s) => s.id === id);
    beforeEach(() => useWorkspaceStore.setState({ stories: FLOW.map((s) => ({ ...s })) }));

    it("sends the unfinished stories back to the backlog, where they can be planned again", () => {
      removeSprintWithSeries("sprint_1");
      expect(stories().map((s) => [s.id, s.status, s.sprintId])).toEqual([
        ["todo", "backlog", undefined],
        ["wip", "backlog", undefined],
        ["review", "backlog", undefined],
        ["done", "done", undefined],
        ["waiting", "backlog", undefined],
      ]);
      expect(backlogStories(stories()).map((s) => s.id)).toEqual([
        "todo",
        "wip",
        "review",
        "waiting",
      ]);
      expect(byId("wip")?.statusHistory?.at(-1)).toMatchObject({
        from: "in_progress",
        status: "backlog",
      });
      expect(byId("done")?.doneAt).toBe("2026-10-08T09:00:00.000Z");
    });

    it("Undo puts every story back as it was, start times and history included", () => {
      const undo = removeSprintWithSeries("sprint_1")!;
      undo();
      // The store stamps a creation time on a row saved without one.
      expect(stories()).toEqual(FLOW.map((s) => ({ createdAt: byId(s.id)?.createdAt, ...s })));
    });

    it("Undo keeps an edit made since, and leaves a story planned again where it is", () => {
      const undo = removeSprintWithSeries("sprint_1")!;
      const ws = useWorkspaceStore.getState();
      ws.upsertStory({ ...byId("wip")!, title: "Renamed since" });
      setStorySprint("todo", "sprint_9");
      setStoryStatus("review", "todo");
      undo();
      expect(byId("wip")).toMatchObject({
        title: "Renamed since",
        status: "in_progress",
        sprintId: "sprint_1",
        startedAt: "2026-10-06T09:00:00.000Z",
      });
      expect(byId("todo")?.sprintId).toBe("sprint_9");
      expect(byId("review")).toMatchObject({ status: "todo" });
      expect(byId("review")?.sprintId).toBeUndefined();
    });
  });

  it("returns null for an unknown sprint", () => {
    expect(removeSprintWithSeries("nope")).toBeNull();
  });
});

describe("updateSprint", () => {
  it("patches a stored sprint and ignores unknown ids", () => {
    expect(updateSprint("sprint_1", { pointsCompleted: 31 })?.pointsCompleted).toBe(31);
    expect(useWorkspaceStore.getState().sprints[0].pointsCompleted).toBe(31);
    expect(updateSprint("nope", { name: "x" })).toBeNull();
  });
});

describe("the story writers return the story as saved", () => {
  // Set straight into the state, so the store's cleaning hasn't run on it:
  // the next write through `upsertStory` trims the notes.
  beforeEach(() => {
    useWorkspaceStore.setState({
      stories: [
        { id: "st1", title: "Login", status: "todo", sprintId: "sprint_1", notes: "  Use SSO  " },
      ],
    });
  });

  const stored = () => useWorkspaceStore.getState().stories.find((s) => s.id === "st1");

  it("setStoryStatus re-reads the row after the write", () => {
    const saved = setStoryStatus("st1", "in_progress", "2026-11-23T09:00:00.000Z");
    expect(saved).toBe(stored());
    expect(saved).toMatchObject({ status: "in_progress", notes: "Use SSO" });
  });

  it("setStoryBlocked re-reads the row after the write", () => {
    const saved = setStoryBlocked("st1", true);
    expect(saved).toBe(stored());
    expect(saved).toMatchObject({ blocked: true, notes: "Use SSO" });
  });

  it("setStorySprint and setStoryDodCheck do too", () => {
    expect(setStorySprint("st1", undefined)).toBe(stored());
    expect(stored()?.notes).toBe("Use SSO");
    expect(setStoryDodCheck("st1", "tests", true)).toBe(stored());
  });

  it("writes nothing and gives the stored row back when nothing changes", () => {
    const before = useWorkspaceStore.getState().stories;
    expect(setStoryStatus("st1", "todo")).toBe(before[0]);
    expect(setStoryBlocked("st1", false)).toBe(before[0]);
    expect(useWorkspaceStore.getState().stories).toBe(before);
  });
});
