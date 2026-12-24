import { beforeEach, describe, expect, it } from "vitest";
import { newHistoryId, saveHistory } from "@/lib/work-history/apply";
import { historyRecords, planWorkHistory } from "@/lib/work-history/plan";
import { readWorkHistory } from "@/lib/work-history/read";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

const now = new Date(2026, 11, 23, 10);
const ws = () => useWorkspaceStore.getState();
const HERE: Story = {
  id: "s1",
  title: "Here before",
  status: "todo",
  ticketKey: "A-1",
  createdAt: "2026-10-01T09:00:00.000Z",
};

function importFile(...rows: string[]) {
  const read = readWorkHistory(
    ["Issue key,Summary,Status,Created,Resolved,Story Points,Sprint", ...rows].join("\n"),
    { now }
  );
  const plan = planWorkHistory(
    read,
    { active: true, waiting: false, sprints: true },
    { stories: ws().stories, sprints: ws().sprints, today: "2026-12-23", cadenceDays: 14 }
  );
  return saveHistory(historyRecords(plan, "jira", newHistoryId, ws().sprints, now.toISOString()));
}

const ROWS = [
  "A-1,From Jira,Done,2026-10-01,2026-11-06,3,Sprint 1",
  "A-2,New one,Done,2026-10-01,2026-11-12,5,Sprint 1",
];

beforeEach(() => {
  useWorkspaceStore.setState({ stories: [], sprints: [] });
  ws().upsertStory(HERE);
});

describe("saveHistory", () => {
  it("keeps the file's own dates, which the store would otherwise stamp as today", () => {
    importFile(...ROWS);
    const added = ws().stories.find((s) => s.ticketKey === "A-2");
    expect(added?.createdAt?.slice(0, 10)).toBe("2026-10-01");
    expect(added?.doneAt?.slice(0, 7)).toBe("2026-11");
    expect(added?.sprintHistory).toMatchObject([{ imported: true }]);
    expect(ws().sprints).toHaveLength(1);
    expect(ws().sprints[0]).toMatchObject({ name: "Sprint 1", pointsCompleted: 8 });
  });

  it("keeps the size the file gave, so that the next file's can be told from the team's", () => {
    importFile(ROWS[1].replace("Done,", "In Progress,").replace("2026-11-12", ""));
    const key = () => ws().stories.find((s) => s.ticketKey === "A-2") as Story;
    expect(key()).toMatchObject({ points: 5, importedPoints: 5 });
    const undo = importFile(ROWS[1].replace(",5,", ",8,"));
    expect(key()).toMatchObject({ status: "done", points: 8, importedPoints: 8 });
    undo();
    expect(key()).toMatchObject({ status: "in_progress", points: 5, importedPoints: 5 });
    // The team sizes it: the file's size stays on record, and theirs is kept.
    ws().upsertStory({ ...key(), points: 13 });
    importFile(ROWS[1].replace(",5,", ",8,"));
    expect(key()).toMatchObject({ status: "done", points: 13, importedPoints: 5 });
  });

  it("puts everything back on Undo", () => {
    const stories = ws().stories;
    const undo = importFile(...ROWS);
    expect(ws().stories).toHaveLength(2);
    undo();
    expect(ws().stories).toEqual(stories);
    expect(ws().sprints).toEqual([]);
  });

  it("keeps what was changed after the import when undone", () => {
    const undo = importFile(...ROWS);
    const story = ws().stories.find((s) => s.id === "s1") as Story;
    ws().upsertStory({ ...story, title: "Renamed since", points: 13 });
    const sprint = ws().sprints[0];
    ws().upsertStory({ id: "mine", title: "Put in since", status: "todo", sprintId: sprint.id });
    undo();
    const after = ws().stories.find((s) => s.id === "s1");
    expect(after).toMatchObject({ title: "Renamed since", points: 13, status: "todo" });
    expect(after?.doneAt).toBeUndefined();
    // The sprint holds work now, so it stays.
    expect(ws().sprints.map((s) => s.id)).toEqual([sprint.id]);
  });
});
