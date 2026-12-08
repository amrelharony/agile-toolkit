import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import type {
  LiveVoteRoom,
  VoteRoundPanelProps,
} from "@/components/collab/vote-room/vote-round-panel";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * "Vote in the room" tells the page whether Quick Vote's room has ended
 * (the kit's `onRoomEndedChange`), so the page never calls an ended room
 * live: `live` is true while it is open, false once it has ended (its
 * ended panel shows until Close), and the room goes (null) at Close.
 */

const panel = vi.hoisted(() => ({ props: null as VoteRoundPanelProps | null }));
vi.mock("@/components/collab/vote-room/vote-round-panel", () => ({
  VoteRoundPanel: (props: VoteRoundPanelProps) => {
    panel.props = props;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: vi.fn() }) }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { RunVoteRoom } from "@/app/(tools)/liberating-structures/run-rooms";
import type { RunHandle } from "@/app/(tools)/liberating-structures/run-handle";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import { readWorkshopRun } from "@/lib/liberating-structures/runs";

const row = () =>
  readWorkshopRun(
    (useWorkspaceStore.getState().workshopRuns ?? []).find((r) => r.id === "wsrun_ff")
  )!;

const handle = (): RunHandle => ({
  run: row(),
  structureName: "Force Field",
  example: false,
  done: false,
  read: row,
  write: () => ({ ok: false, message: null }),
  log: vi.fn(),
});

beforeEach(() => {
  const [, ff] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
  useWorkspaceStore.setState({ workshopRuns: [{ ...ff, id: "wsrun_ff" }] });
  panel.props = null;
});

afterEach(() => cleanup());

describe("Vote in the room: an ended room", () => {
  it("is told as ended, not live, until its host closes it", () => {
    const onRoomChange = vi.fn();
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <RunVoteRoom
            handle={handle()}
            sectionId="hold"
            kind="strength"
            onRoomChange={onRoomChange}
            endRoomRef={createRef() as never}
          />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    const kit = () =>
      panel.props as {
        onLiveChange: (room: LiveVoteRoom | null) => void;
        onRoomEndedChange: (ended: boolean) => void;
      };
    act(() => kit().onLiveChange({ minN: 3, unsaved: false }));
    expect(onRoomChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ live: true, unsaved: false })
    );
    act(() => kit().onLiveChange({ minN: 3, unsaved: true }));
    act(() => kit().onRoomEndedChange(true));
    expect(onRoomChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ live: false, unsaved: true })
    );
    // Saved from the ended panel: still ended, nothing unsaved.
    act(() => kit().onLiveChange({ minN: 3, unsaved: false }));
    expect(onRoomChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ live: false, unsaved: false })
    );
    // Closed: the room goes, and its ended panel going says nothing more.
    act(() => kit().onLiveChange(null));
    expect(onRoomChange).toHaveBeenLastCalledWith(null);
    const calls = onRoomChange.mock.calls.length;
    act(() => kit().onRoomEndedChange(false));
    expect(onRoomChange).toHaveBeenCalledTimes(calls);
    // The next room opens live.
    act(() => kit().onLiveChange({ minN: 3, unsaved: false }));
    expect(onRoomChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ live: true, unsaved: false })
    );
  });
});
