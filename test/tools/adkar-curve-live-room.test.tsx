import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import type { ChoiceRoundResult } from "@/lib/realtime/vote-room/choice";
import { ADKAR_DOC_ID, ADKAR_LEGACY_KEY, ADKAR_MOVED_KEY } from "@/lib/adkar/model";
import { CHANGE_CURVE_STAGES, CURVE_LABEL, CURVE_SHEET_ID } from "@/lib/adkar/curve";
import { ADKAR_CURVE_ROOM_NOTE } from "@/lib/site/org-disclosure";

/**
 * ADKAR's Ask the group with a live room open (amendments §All 16). jsdom
 * has no live rooms, so the vote kit's panel is a stub that opens and
 * closes a room the way the kit tells the page (`onLiveChange`), and the
 * test plays the kit's signed end (`endRoomRef`). Covered: the subject is
 * held from the room's first non-null call, every other Ask waits with
 * "End the live round to change this.", and deleting the asked group or
 * closing the card asks first ("End the live room?"), ends the room for
 * every phone and only then goes on.
 */

type PanelProps = {
  minN?: number;
  onLiveChange?: (room: { minN: number; unsaved: boolean } | null) => void;
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef?: { current: (() => Promise<void>) | null };
  onSave: (result: ChoiceRoundResult) => false | (() => void);
  oneScreen?: { action: ReactNode };
  blockedReason?: string | null;
};

const panel = vi.hoisted(() => ({
  props: null as PanelProps | null,
  /** The kit opening its room: its first non-null onLiveChange. */
  open: (() => undefined) as () => void,
  /** The kit telling the page again (results shown or saved). */
  tell: (() => undefined) as (unsaved: boolean) => void,
  /** The host closing the room. */
  close: (() => undefined) as () => void,
  /** The room ending on its own (End room, idle, its limit): its ended panel stays until Close. */
  end: (() => undefined) as () => void,
}));

vi.mock("@/components/collab/vote-room", async () => {
  const { useEffect, useRef, useState } = await import("react");
  return {
    VoteRoundPanel: (props: PanelProps) => {
      const [live, setLive] = useState(false);
      panel.props = props;
      // As the kit: a panel that goes while hosting tells the page null.
      const hosting = useRef({ live, tell: props.onLiveChange });
      hosting.current = { live, tell: props.onLiveChange };
      useEffect(
        () => () => {
          if (hosting.current.live) hosting.current.tell?.(null);
        },
        []
      );
      const minN = props.minN ?? 5;
      panel.open = () => {
        setLive(true);
        props.onLiveChange?.({ minN, unsaved: false });
      };
      panel.tell = (unsaved) => props.onLiveChange?.({ minN, unsaved });
      panel.close = () => {
        setLive(false);
        props.onLiveChange?.(null);
      };
      panel.end = () => props.onRoomEndedChange?.(true);
      // As the kit: the room replaces the run-mode card, and a blocked
      // round shows its reason instead of the buttons (an open room stays).
      if (live) return <p>The live room</p>;
      if (props.blockedReason) return <p>{props.blockedReason}</p>;
      return <div>{props.oneScreen?.action}</div>;
    },
  };
});
vi.mock("@/lib/realtime/vote-room/use-vote-room", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/realtime/vote-room/use-vote-room")>()),
  useVoteRoomsAvailable: () => ({ available: true, reason: null }),
}));

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/data/use-legacy-migration-mode", () => ({ useLegacyMigrationMode: () => "off" }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/app/(tools)/adkar/charts", () => ({ AdkarStageFunnelChart: () => null }));

import { AdkarTool } from "@/app/(tools)/adkar/adkar-client";

const NAME = "Trunk-based development";
const LIVE_REASON = "End the live round to change this.";

const initiative = (): AdkarInitiative => ({
  id: "i1",
  name: NAME,
  startDate: "2026-09-01",
  currentStage: "desire",
  stageHistory: [
    { stage: "awareness", enteredAt: "2026-09-01" },
    { stage: "desire", enteredAt: "2026-09-21" },
  ],
  groups: [
    { id: "g1", name: "Support", scores: { awareness: 4 } },
    { id: "g2", name: "Sales", scores: { awareness: 3 } },
  ],
});

const stored = () => useWorkspaceStore.getState().adkarDocs?.find((d) => d.id === ADKAR_DOC_ID);
const groupsNow = () => stored()?.initiatives[0]?.groups ?? [];

/** The room's totals for the curve's sheet, in stage order. */
const roomResult = (totals: number[]): ChoiceRoundResult => ({
  kind: "choice",
  roundId: "room-1",
  tool: "quick-vote",
  sheetId: CURVE_SHEET_ID,
  title: "Where are you now?",
  mode: "single",
  limit: 1,
  closedAt: new Date().toISOString(),
  minN: 5,
  ballots: totals.reduce((a, b) => a + b, 0),
  source: "live",
  options: CHANGE_CURVE_STAGES.map((s, k) => ({
    id: s,
    text: CURVE_LABEL[s],
    total: totals[k],
    backers: null,
  })),
});

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <AdkarTool />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const openTab = (label: string) => {
  const tab = screen.getByRole("tab", { name: `${label} for ${NAME}` });
  fireEvent.mouseDown(tab, { button: 0 });
  fireEvent.click(tab);
};

/** Open the round card for Support and open its live room. */
const goLive = async () => {
  renderPage();
  openTab("Change curve");
  fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
  await screen.findByRole("heading", { name: "Ask the group: Support" }, { timeout: 5000 });
  act(() => panel.open());
};

/** A signed end the test resolves by hand, as the kit's endRoomRef. */
const holdEnd = () => {
  let finish: () => void = () => undefined;
  const end = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  panel.props!.endRoomRef!.current = end;
  return { end, finish: () => finish() };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 30, 9, 0, 0));
  toastSpy.mockReset();
  logs.length = 0;
  panel.props = null;
  window.localStorage.removeItem(ADKAR_LEGACY_KEY);
  window.localStorage.removeItem(ADKAR_MOVED_KEY);
  useWorkspaceStore.setState({
    adkarDocs: [{ id: ADKAR_DOC_ID, initiatives: [initiative()] }],
    teamMembers: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.setState({ adkarDocs: [], teamMembers: [] });
});

describe("a live room on Ask the group", () => {
  it("holds its subject: every other Ask waits, and Save round writes to the asked group", async () => {
    await goLive();
    expect(screen.getByRole("button", { name: "Ask the group: Sales" })).toBeDisabled();
    expect(screen.getByText(LIVE_REASON)).toBeInTheDocument();
    // The card's tab goes back to ADKAR, and the kit tells the page again.
    openTab("ADKAR");
    act(() => panel.tell(true));
    let undo: false | (() => void) = false;
    act(() => {
      undo = panel.props!.onSave(roomResult([0, 0, 1, 4, 0, 0, 0]));
    });
    expect(undo).toBeTypeOf("function");
    const [support, sales] = groupsNow();
    expect(support.curve).toEqual([
      expect.objectContaining({ stage: "low", source: "room", answers: 5 }),
    ]);
    expect(sales.curve).toBeUndefined();
    expect(logs).toEqual([{ action: "curve_collected", payload: { stage: "low", answers: 5 } }]);
    // Closed, the other groups can be asked again.
    act(() => panel.close());
    openTab("Change curve");
    expect(await screen.findByRole("button", { name: "Ask the group: Sales" })).toBeEnabled();
    expect(screen.queryByText(LIVE_REASON)).toBeNull();
  });

  it("asks before deleting the asked group, and deletes only once the room has ended", async () => {
    await goLive();
    openTab("ADKAR");
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Support from ${NAME}` }));
    const dialog = await screen.findByRole("dialog", { name: "End the live room?" });
    expect(groupsNow().map((g) => g.id)).toEqual(["g1", "g2"]);
    // Keep the room: nothing happens.
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the room" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(groupsNow().map((g) => g.id)).toEqual(["g1", "g2"]);

    const { end, finish } = holdEnd();
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Support from ${NAME}` }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "End the live room?" })).getByRole(
        "button",
        { name: "End it and delete" }
      )
    );
    expect(end).toHaveBeenCalledTimes(1);
    // Phones hear the end first: the group is still there until it has gone out.
    expect(groupsNow().map((g) => g.id)).toEqual(["g1", "g2"]);
    await act(async () => finish());
    expect(groupsNow().map((g) => g.id)).toEqual(["g2"]);
  });

  it("keeps an open room after its group goes, refuses its save, then holds the round back", async () => {
    await goLive();
    openTab("ADKAR");
    const { finish } = holdEnd();
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Support from ${NAME}` }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "End the live room?" })).getByRole(
        "button",
        { name: "End it and delete" }
      )
    );
    await act(async () => finish());
    expect(groupsNow().map((g) => g.id)).toEqual(["g2"]);
    // The ended room stays until the host closes it; its Save round is refused.
    expect(screen.getByText("The live room")).toBeInTheDocument();
    let saved: false | (() => void) = () => undefined;
    act(() => {
      saved = panel.props!.onSave(roomResult([0, 0, 0, 5, 0, 0, 0]));
    });
    expect(saved).toBe(false);
    expect(
      screen.getByText("That group was removed, so the result wasn't saved.")
    ).toBeInTheDocument();
    expect(groupsNow()[0].curve).toBeUndefined();
    // Closed, no new round can start for a group that's gone.
    act(() => panel.close());
    expect(
      screen.getByText("That group was removed. Close this and ask another group.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Count the slips" })).toBeNull();
    expect(screen.queryByText(ADKAR_CURVE_ROOM_NOTE)).toBeNull();
  });

  it("deletes another group at once, without asking", async () => {
    await goLive();
    openTab("ADKAR");
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Sales from ${NAME}` }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(groupsNow().map((g) => g.id)).toEqual(["g1"]);
  });

  it("says how phones answer only where they can, beside the room's way", async () => {
    renderPage();
    openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    await screen.findByRole("heading", { name: "Ask the group: Support" }, { timeout: 5000 });
    expect(screen.getByText(ADKAR_CURVE_ROOM_NOTE)).toBeInTheDocument();
    // The slips' line is the kit's One screen way here, not a line of its own.
    expect(screen.queryByText(/^Collect paper slips/)).toBeNull();
    act(() => panel.open());
    expect(screen.getByText(ADKAR_CURVE_ROOM_NOTE)).toBeInTheDocument();
  });

  it("puts the counted slips away when the room opens, so one session saves once", async () => {
    renderPage();
    openTab("Change curve");
    fireEvent.click(await screen.findByRole("button", { name: "Ask the group: Support" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Count the slips" }, { timeout: 5000 })
    );
    expect(screen.getByRole("form", { name: /^Count the slips/ })).toBeInTheDocument();
    act(() => panel.open());
    expect(screen.queryByRole("form", { name: /^Count the slips/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    // Closed, the slips stay away until the host asks for them again.
    act(() => panel.close());
    expect(screen.queryByRole("form", { name: /^Count the slips/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Count the slips" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
  });

  it("asks before Clear all, and clears with its Undo only once the room has ended", async () => {
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clear initiatives" }));
    // Keep the room: nothing is cleared, and no "Cleared" toast offers an Undo.
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "End the live room?" })).getByRole(
        "button",
        { name: "Keep the room" }
      )
    );
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["i1"]);
    expect(toastSpy).not.toHaveBeenCalled();
    expect(logs).toEqual([]);

    const { end, finish } = holdEnd();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clear initiatives" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "End the live room?" })).getByRole(
        "button",
        { name: "End it and clear" }
      )
    );
    expect(end).toHaveBeenCalledTimes(1);
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["i1"]);
    expect(toastSpy).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(stored()?.initiatives).toEqual([]);
    expect(logs).toEqual([{ action: "adkar_reset", payload: {} }]);
    // Its Undo puts back what this clear took.
    expect(toastSpy).toHaveBeenCalledTimes(1);
    const [label, opts] = toastSpy.mock.calls[0] as [string, { action: { onClick: () => void } }];
    expect(label).toBe("Cleared every initiative");
    act(() => opts.action.onClick());
    expect(stored()?.initiatives.map((i) => i.id)).toEqual(["i1"]);
  });

  it("never calls an ended round open: the other Asks wait for Close, and it asks only about the results", async () => {
    await goLive();
    act(() => panel.tell(true));
    act(() => panel.end());
    expect(screen.getByRole("button", { name: "Ask the group: Sales" })).toBeDisabled();
    expect(screen.getByText("Close the ended round to change this.")).toBeInTheDocument();
    expect(screen.queryByText(LIVE_REASON)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close Ask the group" }));
    const dialog = await screen.findByRole("dialog", { name: "Lose the round's results?" });
    expect(dialog).toHaveTextContent(
      "The round asking Support has ended, and its results aren't saved. Closing the card loses them."
    );
    expect(dialog).not.toHaveTextContent(/still open|every phone/);
    expect(within(dialog).getByRole("button", { name: "Close anyway" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the results" }));
    expect(screen.getByRole("heading", { name: "Ask the group: Support" })).toBeInTheDocument();
  });

  it("says an ended round with nothing to save is only closed", async () => {
    await goLive();
    act(() => panel.end());
    openTab("ADKAR");
    fireEvent.click(screen.getByRole("button", { name: `Delete the group Support from ${NAME}` }));
    const dialog = await screen.findByRole("dialog", { name: "The round has ended" });
    expect(dialog).toHaveTextContent(
      "The round asking Support has ended, with nothing left to save. Deleting it closes the round."
    );
    expect(within(dialog).getByRole("button", { name: "Delete anyway" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep the room" })).toBeInTheDocument();
  });

  it("asks before closing the card, ending the room first", async () => {
    await goLive();
    const { end, finish } = holdEnd();
    fireEvent.click(screen.getByRole("button", { name: "Close Ask the group" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "End the live room?" })).getByRole(
        "button",
        { name: "End it and close" }
      )
    );
    expect(end).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Ask the group: Support" })).toBeInTheDocument();
    await act(async () => finish());
    expect(screen.queryByRole("heading", { name: "Ask the group: Support" })).toBeNull();
  });
});
