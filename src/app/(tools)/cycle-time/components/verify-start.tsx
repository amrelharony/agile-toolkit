"use client";
import { useState } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID } from "@/lib/stores/workspace-types";
import { ageingWip, cardItems, storyItems, type AgeingItem } from "@/lib/flow";
import { isCalendarDay } from "@/lib/utils/calendar-day";
import { todayIso } from "@/lib/sprints/series";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function saveVerifiedStart(item: AgeingItem, date: string, today: string) {
  const store = useWorkspaceStore.getState();
  const story = item.kind === "story" ? store.stories.find((s) => s.id === item.id) : undefined;
  const board = store.kanbanBoards?.find((b) => b.id === KANBAN_BOARD_ID);
  const card = item.kind === "card" ? board?.cards.find((c) => c.id === item.id) : undefined;
  const rows = story ? storyItems([story]) : card ? cardItems([card]) : [];
  const current = ageingWip(rows, today, null)[0];
  if (
    !current ||
    current.startedOn ||
    current.stage !== item.stage ||
    current.evidence?.basis !== item.evidence?.basis ||
    current.evidence?.date !== item.evidence?.date
  )
    return "This item has changed. Check the current row again.";
  if (!isCalendarDay(date) || date > today) return "Choose a valid work start through today.";
  const bound = current.evidence;
  if (bound?.date && bound.basis === "observed" && date > bound.date)
    return "Work was already active by " + bound.date + ".";
  if (bound?.basis === "arrival" && bound.date && date < bound.date)
    return "The start precedes arrival. Check the dates on the original item.";
  const startedAt = new Date(date + "T12:00:00").toISOString();
  if (story) store.upsertStory({ ...story, startedAt });
  else if (board && card)
    store.upsertKanbanBoard({
      ...board,
      cards: board.cards.map((c) => (c.id === item.id ? { ...c, startedAt } : c)),
    });
  return null;
}
export function VerifyStart({ item }: { item: AgeingItem }) {
  const [date, setDate] = useState("");
  const [issue, setIssue] = useState<string | null>(null);
  return (
    <details className="mt-1 text-left text-sm print:hidden">
      <summary className="cursor-pointer text-accent underline">Verify start</summary>
      <p className="my-2 text-xs text-sub">
        Use the day work actually began. Saving updates this item on its board.
      </p>
      <label>
        Actual start for {item.title}
        <Input
          type="date"
          value={date}
          max={todayIso()}
          onChange={(e) => {
            setIssue(null);
            setDate(e.target.value);
          }}
        />
      </label>
      <Button
        className="mt-2"
        type="button"
        size="sm"
        disabled={!date}
        onClick={() => setIssue(saveVerifiedStart(item, date, todayIso()))}
      >
        Save actual start
      </Button>
      {issue && (
        <p role="alert" className="text-danger">
          {issue}
        </p>
      )}
    </details>
  );
}
