import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { LS_REFRAME_AI_SENDS } from "@/lib/site/workshop-disclosure";
import type { WorkshopRun } from "@/lib/stores/workspace-types";

/**
 * Workshop runs on the page (P3.8 a2): the Runs list (open, delete with
 * Undo, where focus goes after a delete and once the list is empty), Start
 * a run from a card with the question it shows, `?run=` opening a run,
 * lines added and deleted with Undo, marks, the example and [placeholder]
 * refusals, How-Now-Wow's batch send, the reframe through its answer
 * without AI (the line answering its problem, with Undo), Done logging and
 * cheering, and one room at a time: every switch asks first, an ended room
 * with unsaved results included, and a run Amr starts waits while a room
 * is up. The rooms themselves are covered in
 * liberating-structures-run-rooms.test.tsx: here a stand-in reports one.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logSpy = vi.hoisted(() => vi.fn());
const cheerSpy = vi.hoisted(() => vi.fn());
const roomEnd = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: cheerSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({
    markdown,
    filename,
    csvData,
    jsonData,
  }: {
    markdown?: string;
    filename?: string;
    csvData?: { headers: string[] };
    jsonData?: unknown;
  }) => (
    <pre
      data-testid="export-markdown"
      data-filename={filename}
      data-csv={csvData ? csvData.headers.join(",") : "none"}
      data-json={jsonData === undefined ? "none" : "some"}
    >
      {markdown}
    </pre>
  ),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: logSpy }),
}));
// The rooms are their own test's: a stand-in reports a live room (or one
// ended with something unsaved) to the panel, as the real ones do.
vi.mock("@/app/(tools)/liberating-structures/run-rooms", () => {
  function FakeRoom({
    onRoomChange,
  }: {
    onRoomChange: (
      r: { live: boolean | null; unsaved: boolean; end: () => Promise<void> } | null
    ) => void;
  }) {
    const [state, setState] = useState("idle");
    return (
      <div>
        <p>Room stand-in: {state}</p>
        <button
          type="button"
          onClick={() => {
            setState("live");
            onRoomChange({ live: true, unsaved: true, end: roomEnd });
          }}
        >
          Go live
        </button>
        <button
          type="button"
          onClick={() => {
            setState("ended");
            onRoomChange({ live: false, unsaved: true, end: roomEnd });
          }}
        >
          End with posts unsaved
        </button>
        <button
          type="button"
          onClick={() => {
            setState("ended, saved");
            onRoomChange({ live: false, unsaved: false, end: roomEnd });
          }}
        >
          End with nothing unsaved
        </button>
        <button
          type="button"
          onClick={() => {
            // The vote room: open, or ended without its kit saying.
            setState("voting");
            onRoomChange({ live: null, unsaved: false, end: roomEnd });
          }}
        >
          Open a vote
        </button>
      </div>
    );
  }
  return { RunCollectRoom: FakeRoom, RunVoteRoom: FakeRoom };
});

import { LiberatingStructuresClient } from "@/app/(tools)/liberating-structures/liberating-structures-client";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";
import {
  RUN_SENDS_NOTHING,
  START_RUN_HINT,
  START_RUN_HINT_KEEPS,
} from "@/app/(tools)/liberating-structures/components/structure-card";
import { captureFormat } from "@/lib/liberating-structures/capture";
import { LS_CATALOG } from "@/lib/liberating-structures/catalog";
import { runStarted } from "@/lib/liberating-structures/run-events";

const [EX_LDJ, EX_FF, EX_HNW] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));
/** The example as a team's own run (so it can be sent and logged). */
const own = (run: WorkshopRun, id: string, over: Partial<WorkshopRun> = {}): WorkshopRun => ({
  ...run,
  id,
  ...over,
});
const ws = () => useWorkspaceStore.getState();
const stored = (id: string) => (ws().workshopRuns ?? []).find((r) => r.id === id);
const logged = (action: string) =>
  logSpy.mock.calls.filter(([a]) => a === action).map(([, payload]) => payload);
const toastWith = (id: string) => {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[1]?.id === id);
  expect(call, `toast ${id}`).toBeTruthy();
  return { label: call![0] as string, undo: () => act(() => call![1].action.onClick()) };
};

async function mount() {
  const view = render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <LiberatingStructuresClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}
/** Open a run from the list and wait for its panel. */
async function openRun(title: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Open “${title}”`) }));
  // The first open loads the run panel's module: give it time on a busy machine.
  return screen.findByRole("region", { name: title }, { timeout: 5000 });
}
// A card's question panel and the run load with next/dynamic. Warm them, so
// the first test to open one does not pay the cold import inside its wait.
beforeAll(async () => {
  await import("@/app/(tools)/liberating-structures/components/invite-panel");
  await import("@/app/(tools)/liberating-structures/run-panel");
});

beforeEach(() => {
  toastSpy.mockReset();
  logSpy.mockReset();
  cheerSpy.mockReset();
  roomEnd.mockClear();
  sessionStorage.clear();
  useDockTimer.setState({ timer: null });
  useWorkspaceStore.setState({
    liberatingStructures: [],
    teamMembers: [],
    workshopRuns: [],
    hypothesisTrackers: [],
    retroBoards: [],
    stories: [],
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState({}, "", "/");
});

// ─────────────────────────────────────────────────────────────
describe("the Runs list", () => {
  it("shows once there is a run, newest first, and opens one", async () => {
    await mount();
    expect(screen.queryByRole("heading", { name: /^Runs/ })).toBeNull();
    act(() => {
      for (const r of [own(EX_LDJ, "wsrun_ldj"), own(EX_FF, "wsrun_ff")]) ws().upsertWorkshopRun(r);
    });
    const list = screen.getByRole("heading", { name: "Runs (2)" }).closest("section")!;
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.querySelector("p")?.textContent)
    ).toEqual(["Move to trunk-based development", "Releases slip every sprint"]);
    const panel = await openRun("Releases slip every sprint");
    expect(within(panel).getByText("Lightning Decision Jam")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Releases slip every sprint" })
      ).toBeInTheDocument()
    );
    const exported = screen.getByTestId("export-markdown");
    expect(exported).toHaveAttribute("data-filename", "workshop-run");
    expect(exported.textContent).toContain("# Releases slip every sprint");
    // The favourites' CSV and JSON aren't offered under the run's name.
    expect(exported).toHaveAttribute("data-csv", "none");
    expect(exported).toHaveAttribute("data-json", "none");
    fireEvent.click(screen.getByRole("button", { name: "Close the run" }));
    await waitFor(() =>
      expect(screen.getByTestId("export-markdown")).toHaveAttribute(
        "data-filename",
        "liberating-structures"
      )
    );
    expect(screen.getByTestId("export-markdown")).toHaveAttribute(
      "data-csv",
      "Name,Purpose,Timing,People,Steps,Source,Description"
    );
    expect(screen.getByTestId("export-markdown")).toHaveAttribute("data-json", "some");
  });

  it("deletes with Undo, and focus goes to the next run, then to the heading once empty", async () => {
    act(() => {
      for (const r of [own(EX_LDJ, "wsrun_ldj"), own(EX_FF, "wsrun_ff")]) ws().upsertWorkshopRun(r);
    });
    await mount();
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete the run “Move to trunk-based development”/ })
    );
    expect(stored("wsrun_ff")).toBeUndefined();
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.RUN_REMOVED)).toEqual([
      { structureId: "ws-force-field" },
    ]);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^Open “Releases slip every sprint”/ })
      ).toHaveFocus()
    );
    toastWith("ls-run-remove-wsrun_ff").undo();
    expect(stored("wsrun_ff")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete the run “Move to trunk-based development”/ })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete the run “Releases slip every sprint”/ })
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Runs (0)" })).toHaveFocus());
    expect(screen.getByText(/No runs left/)).toBeInTheDocument();
  });

  it("opens the run `?run=` names", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff")));
    window.history.replaceState({}, "", "/liberating-structures?run=wsrun_ff");
    await mount();
    expect(
      await screen.findByRole("region", { name: "Move to trunk-based development" })
    ).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});

describe("starting a run", () => {
  it("starts from a card that keeps results, carrying the question it shows", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "1-2-4-All", expanded: false }));
    const goal = await screen.findByLabelText("What's it for?");
    fireEvent.change(goal, { target: { value: "Fewer late releases" } });
    fireEvent.click(screen.getByRole("button", { name: "Start a run" }));
    const panel = await screen.findByRole("region", { name: "1-2-4-All" });
    const [run] = ws().workshopRuns ?? [];
    expect(run).toMatchObject({
      structureId: "ls-1-2-4-all",
      title: "1-2-4-All",
      invite: "What ideas do you have for fewer late releases?",
      status: "open",
    });
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.RUN_STARTED)).toEqual([
      { structureId: "ls-1-2-4-all" },
    ]);
    expect(within(panel).getByLabelText("The question")).toHaveValue(
      "What ideas do you have for fewer late releases?"
    );
  });

  it("promises a send on only where the run can send on: not on Sparring", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Sparring", expanded: false }));
    await screen.findByLabelText("What's it for?");
    expect(screen.getByText(START_RUN_HINT_KEEPS)).toBeInTheDocument();
    expect(screen.queryByText(START_RUN_HINT)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1-2-4-All", expanded: false }));
    await waitFor(() => expect(screen.getByText(START_RUN_HINT)).toBeInTheDocument());
  });

  it("keeps the cards' list of runs that send nothing in step with the capture formats", () => {
    const keeping = LS_CATALOG.filter((s) => s.capture);
    expect(keeping.length).toBeGreaterThan(0);
    for (const s of keeping) {
      const format = captureFormat(s.id);
      expect(format, s.id).toBeTruthy();
      const sends = format!.sections.some(
        (d) => (d.routes?.length ?? 0) > 0 || Object.keys(d.colourRoutes ?? {}).length > 0
      );
      expect(RUN_SENDS_NOTHING.has(s.id), s.id).toBe(!sends);
    }
    expect(RUN_SENDS_NOTHING.has("ws-sparring")).toBe(true);
  });

  it("offers no run on a card that keeps nothing, and says why for Heard, Seen, Respected", async () => {
    await mount();
    fireEvent.click(
      screen.getByRole("button", { name: "Heard, Seen, Respected", expanded: false })
    );
    await screen.findByLabelText("What's it for?");
    expect(screen.queryByRole("button", { name: "Start a run" })).toBeNull();
    expect(
      screen.getByText("Nothing is captured for this one: the stories stay in the room.")
    ).toBeInTheDocument();
  });
});

describe("a run's lines", () => {
  it("adds and deletes a line with Undo, and says what's still open", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff", { sections: { change: [] } })));
    await mount();
    const panel = await openRun("Move to trunk-based development");
    expect(within(panel).getByText("“The change” is empty.")).toBeInTheDocument();
    const add = within(panel).getByLabelText("Add to Pushing for it");
    fireEvent.change(add, { target: { value: "Fewer merge conflicts" } });
    fireEvent.keyDown(add, { key: "Enter" });
    expect(stored("wsrun_ff")!.sections.push.map((i) => i.text)).toEqual(["Fewer merge conflicts"]);
    expect(
      within(panel).getByText("“Fewer merge conflicts” has no strength yet.")
    ).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Delete “Fewer merge conflicts”" }));
    expect(stored("wsrun_ff")!.sections.push).toEqual([]);
    const undo = [...toastSpy.mock.calls]
      .reverse()
      .find((c) => c[0] === "Deleted “Fewer merge conflicts”");
    act(() => undo![1].action.onClick());
    expect(stored("wsrun_ff")!.sections.push).toHaveLength(1);
  });

  it("points a step at the force it weakens again when the force's delete is undone", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff")));
    const force = EX_FF.sections.hold.find((i) => i.id === "ex-ff-h1")!;
    const step = () => stored("wsrun_ff")!.sections.do.find((i) => i.text === stepText)!;
    const stepText = EX_FF.sections.do.find((i) => i.covers === "ex-ff-h1")!.text;
    await mount();
    const panel = await openRun("Move to trunk-based development");
    fireEvent.click(within(panel).getByRole("button", { name: `Delete “${force.text}”` }));
    const undo = [...toastSpy.mock.calls].reverse().find((c) => c[0] === `Deleted “${force.text}”`);
    act(() => undo![1].action.onClick());
    expect(stored("wsrun_ff")!.sections.hold.map((i) => i.id)).toContain("ex-ff-h1");
    expect(step().covers).toBe("ex-ff-h1");
  });

  it("marks lines: votes, a strength and a colour", async () => {
    act(() => {
      ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj", { status: "open" }));
      ws().upsertWorkshopRun(own(EX_HNW, "wsrun_hnw", { status: "open" }));
    });
    await mount();
    let panel = await openRun("Releases slip every sprint");
    const votes = within(panel).getByLabelText("Votes for “Too many meetings on release day”");
    fireEvent.change(votes, { target: { value: "7" } });
    fireEvent.blur(votes);
    expect(stored("wsrun_ldj")!.sections.problems[4].votes).toBe(7);
    panel = await openRun("Experiments for next quarter");
    fireEvent.click(within(panel).getAllByRole("button", { name: /^Wow for “/ })[5]);
    expect(stored("wsrun_hnw")!.sections.ideas[5].colour).toBe("wow");
    expect(within(panel).getByText(/a tie goes Now, then Wow, then How/)).toBeInTheDocument();
  });

  it("refuses a vote count it can't keep, says why, and shows the saved count again", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj", { status: "open" })));
    await mount();
    const panel = await openRun("Releases slip every sprint");
    const label = "Votes for “Too many meetings on release day”";
    const before = stored("wsrun_ldj")!.sections.problems[4].votes;
    for (const typed of ["1000", "-2", "2.5"]) {
      const votes = within(panel).getByLabelText(label);
      fireEvent.change(votes, { target: { value: typed } });
      fireEvent.blur(votes);
      expect(stored("wsrun_ldj")!.sections.problems[4].votes).toBe(before);
      const alert = within(panel).getByRole("alert");
      expect(alert).toHaveTextContent(
        `Votes: a whole number from 0 to 999. “${typed}” wasn't saved.`
      );
      const box = within(panel).getByLabelText(label);
      expect(box).toHaveValue(before === undefined ? null : before);
      expect(box).toHaveAccessibleDescription(alert.textContent ?? "");
    }
    // A count it keeps is saved, and the warning goes.
    const votes = within(panel).getByLabelText(label);
    fireEvent.change(votes, { target: { value: "12" } });
    fireEvent.blur(votes);
    expect(stored("wsrun_ldj")!.sections.problems[4].votes).toBe(12);
    expect(within(panel).queryByRole("alert")).toBeNull();
  });

  it("names each colour button by its idea, with the colour's meaning as its description", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_HNW, "wsrun_hnw", { status: "open" })));
    await mount();
    const panel = await openRun("Experiments for next quarter");
    const nows = within(panel).getAllByRole("button", { name: /^Now for “/ });
    const ideas = stored("wsrun_hnw")!.sections.ideas;
    expect(nows).toHaveLength(ideas.length);
    const names = nows.map((b) => b.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
    expect(nows[0]).toHaveAccessibleName(`Now for “${ideas[0].text}”`);
    expect(nows[0]).toHaveAccessibleDescription("Familiar and easy to do");
    expect(
      within(panel).getAllByRole("button", { name: /^Wow for “/ })[0]
    ).toHaveAccessibleDescription("Bold and doable");
  });

  it("keeps example runs from being sent, saying why once, and a [placeholder] line too", async () => {
    act(() => {
      ws().upsertWorkshopRun({ ...EX_LDJ, status: "open" });
      ws().upsertWorkshopRun(
        own(EX_FF, "wsrun_ff", {
          sections: {
            ...EX_FF.sections,
            do: [{ id: "d1", text: "Ask [who] to help", owner: "Lena" }],
          },
        })
      );
    });
    await mount();
    let panel = await openRun("Releases slip every sprint");
    expect(within(panel).getAllByText("Example runs can't be sent.")).toHaveLength(1);
    for (const b of within(panel).getAllByRole("button", { name: /^Send to…/ })) {
      expect(b).toBeDisabled();
    }
    panel = await openRun("Move to trunk-based development");
    expect(
      within(panel).getByRole("button", { name: /^Send to… Ask \[who\] to help/ })
    ).toBeDisabled();
    expect(within(panel).getByText("Fill in the [brackets] first.")).toBeInTheDocument();
  });
});

describe("How-Now-Wow's batch sends", () => {
  it("tests the Wow ideas in one send, with one Undo, and logs it", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_HNW, "wsrun_hnw")));
    await mount();
    const panel = await openRun("Experiments for next quarter");
    const test = within(panel).getByRole("button", { name: "Test the Wow ideas (3)" });
    await act(async () => {
      fireEvent.click(test);
    });
    await waitFor(() => expect(ws().hypothesisTrackers?.[0]?.hypotheses).toHaveLength(3));
    const hypotheses = ws().hypothesisTrackers![0].hypotheses;
    expect(hypotheses.map((h) => h.sourceRef)).toEqual(
      expect.arrayContaining([{ tool: "liberating-structures", id: "ex-hnw-3", doc: "wsrun_hnw" }])
    );
    const sent = stored("wsrun_hnw")!.sections.ideas.filter((i) => i.sentTo?.length);
    expect(sent.map((i) => i.id).sort()).toEqual(["ex-hnw-3", "ex-hnw-5", "ex-hnw-8"]);
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.ITEM_SENT)).toEqual([
      { structureId: "ws-how-now-wow", section: "ideas", route: "hypothesis" },
    ]);
    expect(within(panel).getByRole("button", { name: "Test the Wow ideas (0)" })).toBeDisabled();
    // The button is off now, so the keyboard's place is the batch still to send.
    await waitFor(() =>
      expect(
        within(panel).getByRole("button", { name: /^Send the Now ideas to the backlog/ })
      ).toHaveFocus()
    );
    const undo = [...toastSpy.mock.calls]
      .reverse()
      .find((c) => c[0] === "Added the Wow ideas as hypotheses");
    act(() => undo![1].action.onClick());
    expect(ws().hypothesisTrackers![0].hypotheses).toHaveLength(0);
    expect(stored("wsrun_hnw")!.sections.ideas.some((i) => i.sentTo?.length)).toBe(false);
  });
});

describe("How-Now-Wow's batch counts", () => {
  it("counts only the ideas the send would take, and says a [placeholder] holds the rest", async () => {
    act(() =>
      ws().upsertWorkshopRun(
        own(EX_HNW, "wsrun_hnw", {
          sections: {
            ideas: [
              { id: "i1", text: "Ask [who] about pricing", colour: "now" },
              { id: "i2", text: "Tidy the settings page", colour: "now" },
            ],
          },
        })
      )
    );
    await mount();
    const panel = await openRun("Experiments for next quarter");
    const send = within(panel).getByRole("button", {
      name: "Send the Now ideas to the backlog (1)",
    });
    expect(send).toBeEnabled();
    expect(send).not.toHaveAccessibleDescription();
    await act(async () => {
      fireEvent.click(send);
    });
    await waitFor(() => expect(ws().stories).toHaveLength(1));
    expect(ws().stories![0].title).toBe("Tidy the settings page");
    // Only the idea in [brackets] is left: off, saying why, never "sent already".
    const held = within(panel).getByRole("button", {
      name: "Send the Now ideas to the backlog (0)",
    });
    expect(held).toBeDisabled();
    expect(held).toHaveAccessibleDescription("Fill in the [brackets] first.");
    // No batch is left to send: on to the last idea's own menu.
    await waitFor(() =>
      expect(
        within(panel).getByRole("button", { name: /^Send to… Tidy the settings page/ })
      ).toHaveFocus()
    );
    expect(within(panel).queryByText(/every one was sent already/)).toBeNull();
    expect(
      within(panel).getByRole("button", { name: "Test the Wow ideas (0)" })
    ).not.toHaveAccessibleDescription();
  });
});

describe("the reframe", () => {
  it("answers without AI, keeps a question answering its problem, with Undo", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj", { status: "open" })));
    await mount();
    const panel = await openRun("Releases slip every sprint");
    // AI is off here: nothing is sent, so the line about what it sends stays away.
    expect(within(panel).queryByText(LS_REFRAME_AI_SENDS)).toBeNull();
    fireEvent.click(await within(panel).findByRole("button", { name: "Reframe without AI" }));
    const keep = await within(panel).findAllByRole("button", { name: /^Keep: / });
    expect(keep.length).toBeGreaterThan(0);
    fireEvent.click(keep[0]);
    const hmw = stored("wsrun_ldj")!.sections.hmw;
    expect(hmw).toHaveLength(3);
    expect(hmw[2]).toMatchObject({
      text: "How might we change things so that “Flaky tests block the pipeline” stops getting in our way?",
      covers: "ex-ldj-p3",
    });
    toastWith("ls-accept-wsrun_ldj-hmw").undo();
    expect(stored("wsrun_ldj")!.sections.hmw).toHaveLength(2);
  });

  it("says what Ask Amr sends while it will send", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    act(() => ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj", { status: "open" })));
    await mount();
    const panel = await openRun("Releases slip every sprint");
    expect(await within(panel).findByText(LS_REFRAME_AI_SENDS)).toBeInTheDocument();
  });
});

describe("Done", () => {
  it("logs the run done and cheers in the same moment, and Reopen opens it again", async () => {
    act(() => ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff")));
    await mount();
    const panel = await openRun("Move to trunk-based development");
    fireEvent.click(within(panel).getByRole("button", { name: "Done" }));
    expect(stored("wsrun_ff")).toMatchObject({ status: "done" });
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.RUN_DONE)).toEqual([
      { structureId: "ws-force-field", items: 11 },
    ]);
    expect(cheerSpy).toHaveBeenCalledWith("liberating-structures", "done");
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: "Reopen" })).toHaveFocus()
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Reopen" }));
    expect(stored("wsrun_ff")).toMatchObject({ status: "open" });
    expect(stored("wsrun_ff")!.doneAt).toBeUndefined();
  });
});

describe("one room at a time", () => {
  async function liveRoomOnLdj() {
    act(() => {
      ws().upsertWorkshopRun(own(EX_LDJ, "wsrun_ldj", { status: "open" }));
      ws().upsertWorkshopRun(own(EX_FF, "wsrun_ff"));
    });
    await mount();
    const panel = await openRun("Releases slip every sprint");
    fireEvent.click(
      within(panel).getByRole("button", { name: "Collect from the room into “Problems”" })
    );
    fireEvent.click(await within(panel).findByRole("button", { name: "Go live" }));
    return panel;
  }

  it("hides the other room buttons while a room is up", async () => {
    const panel = await liveRoomOnLdj();
    expect(within(panel).queryByRole("button", { name: /^Vote in the room/ })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Collect from the room into/ })).toBeNull();
  });

  it("asks before opening another run, then ends the room with the signed end", async () => {
    await liveRoomOnLdj();
    fireEvent.click(
      screen.getByRole("button", { name: /^Open “Move to trunk-based development”/ })
    );
    const dialog = await screen.findByRole("dialog", { name: "End the live room?" });
    expect(dialog).toHaveTextContent("Opening another run ends the room for everyone in it");
    // The run with the room stays on screen until the host answers (behind the dialog).
    expect(
      screen.getByRole("region", { name: "Releases slip every sprint", hidden: true })
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End it and open" }));
    });
    expect(roomEnd).toHaveBeenCalled();
    expect(
      await screen.findByRole("region", { name: "Move to trunk-based development" })
    ).toBeInTheDocument();
  });

  it("asks before Done, deleting the run and clearing nothing else; Keep the room keeps it", async () => {
    const panel = await liveRoomOnLdj();
    fireEvent.click(within(panel).getByRole("button", { name: "Done" }));
    let dialog = await screen.findByRole("dialog", { name: "End the live room?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the room" }));
    expect(stored("wsrun_ldj")).toMatchObject({ status: "open" });
    // Deleting another run doesn't touch the room: no question.
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete the run “Move to trunk-based development”/ })
    );
    expect(stored("wsrun_ff")).toBeUndefined();
    fireEvent.click(
      screen.getByRole("button", { name: /^Delete the run “Releases slip every sprint”/ })
    );
    dialog = await screen.findByRole("dialog", { name: "End the live room?" });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End it and delete" }));
    });
    expect(stored("wsrun_ldj")).toBeUndefined();
  });

  it("asks before leaving an ended room whose posts aren't saved", async () => {
    const panel = await liveRoomOnLdj();
    fireEvent.click(within(panel).getByRole("button", { name: "End with posts unsaved" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Close the room" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    roomEnd.mockClear();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Leave without saving" }));
    });
    // Already ended: nothing more to end.
    expect(roomEnd).not.toHaveBeenCalled();
    expect(within(panel).queryByText(/Room stand-in/)).toBeNull();
    // Focus goes back to the button that opened the room.
    await waitFor(() =>
      expect(
        within(panel).getByRole("button", { name: "Collect from the room into “Problems”" })
      ).toHaveFocus()
    );
  });

  it("asks nothing once an ended room holds nothing unsaved", async () => {
    const panel = await liveRoomOnLdj();
    fireEvent.click(within(panel).getByRole("button", { name: "End with nothing unsaved" }));
    roomEnd.mockClear();
    // Done, then Close the run: neither asks, and nothing is ended again.
    fireEvent.click(within(panel).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored("wsrun_ldj")).toMatchObject({ status: "done" });
    fireEvent.click(within(panel).getByRole("button", { name: "Close the run" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("region", { name: "Releases slip every sprint" })).toBeNull();
    expect(roomEnd).not.toHaveBeenCalled();
  });

  it("shows the room buttons again once an ended room holds nothing unsaved", async () => {
    const panel = await liveRoomOnLdj();
    fireEvent.click(within(panel).getByRole("button", { name: "End with nothing unsaved" }));
    expect(
      within(panel).getByRole("button", { name: "Vote in the room: Dot-vote on “Problems”" })
    ).toBeInTheDocument();
    // A run Amr starts opens now: nothing is left to lose.
    act(() => runStarted("wsrun_ff"));
    expect(
      await screen.findByRole("region", { name: "Move to trunk-based development" })
    ).toBeInTheDocument();
  });

  it("asks a vote room it can't tell has ended, without saying it ends for certain", async () => {
    const panel = await liveRoomOnLdj();
    fireEvent.click(within(panel).getByRole("button", { name: "Open a vote" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Close the room" }));
    const dialog = await screen.findByRole("dialog", { name: "Close the room?" });
    expect(dialog).toHaveTextContent(
      "If the room is still live, closing the room ends it for everyone in it."
    );
    expect(dialog).not.toHaveTextContent("ends the room for everyone in it");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End it and close" }));
    });
    // The signed end still goes out: it does nothing to a room already over.
    expect(roomEnd).toHaveBeenCalled();
    expect(within(panel).queryByText(/Room stand-in/)).toBeNull();
  });

  it("keeps a live room mounted when its run is deleted elsewhere, and ends it through the ask", async () => {
    const panel = await liveRoomOnLdj();
    // Amr's delete verb, or a synced delete from another tab: nothing on this page asked.
    act(() => ws().removeWorkshopRun("wsrun_ldj"));
    expect(
      within(panel).getByText(/^This run isn't here any more\. Its room stays until you close it/)
    ).toBeInTheDocument();
    // The same room, never remounted: still live, with nothing else of the run around it.
    expect(within(panel).getByText("Room stand-in: live")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Done" })).toBeNull();
    expect(roomEnd).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole("button", { name: "Close the run" }));
    const dialog = await screen.findByRole("dialog", { name: "End the live room?" });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End it and close" }));
    });
    expect(roomEnd).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Releases slip every sprint" })).toBeNull()
    );
  });

  it("keeps the screen when Amr starts a run while a room is up", async () => {
    await liveRoomOnLdj();
    act(() => runStarted("wsrun_ff"));
    expect(
      screen.getByText("Amr started a run. Open it from Runs when the room is closed.")
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Releases slip every sprint" })).toBeInTheDocument();
  });
});
