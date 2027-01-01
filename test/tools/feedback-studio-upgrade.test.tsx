import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Feedback Studio (P3.3): the Write tab (the models' boxes and caps, the
 * checks, Copy, Tidy without AI with Use, Use all and Undo, names put
 * back, focus after Use, Save with its checks, Edit, Mark as given,
 * Delete with Undo and focus, the 40-note limit, unique button names,
 * notes hidden while presenting, the team list without example members
 * and the owner-aware notes line), and the Ask tab (the new-round form's
 * checks and the recent warning, the run panel through the engine with
 * the vote kit faked, the round marked asked when results show and the
 * ways that leave, Undo of a count save, the live round held on screen
 * and asked about before a switch, the read views, the summary without AI
 * and no Send to, the plan kept in the store, "We've told the group"),
 * the example, `?ask=` and `?tab=`, and both exports.
 */

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null } | null,
  params: null as URLSearchParams | null,
  panel: null as null | Record<string, unknown>,
  result: null as unknown,
  end: vi.fn(async () => {}),
  saveUndo: null as null | (() => void),
  logs: [] as { action: string; payload?: Record<string, unknown> }[],
  cheers: [] as unknown[][],
  exported: {} as Record<string, string>,
}));

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => h.logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => h.cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/feedback-studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => h.params,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    h.exported[filename] = markdown;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => h.auth }));
vi.mock("@/components/collab/vote-room/vote-round-panel", async () => {
  const React = await import("react");
  function VoteRoundPanel(props: Record<string, unknown>) {
    h.panel = props;
    const [result, setResult] = React.useState<unknown>(null);
    const ref = props.endRoomRef as { current: unknown } | undefined;
    const live = props.onLiveChange as (l: { minN: number; unsaved: boolean } | null) => void;
    return (
      <div data-testid="vote-round-panel">
        <button
          type="button"
          onClick={() => {
            if (ref) ref.current = h.end;
            live({ minN: 5, unsaved: false });
          }}
        >
          Fake open
        </button>
        {/* The live room's revealed results, not saved yet (the kit's own signal). */}
        <button type="button" onClick={() => live({ minN: 5, unsaved: true })}>
          Fake unsaved
        </button>
        <button type="button" onClick={() => setResult(h.result)}>
          Fake reveal
        </button>
        <button
          type="button"
          onClick={() => {
            // The vote kit offers the save's Undo in its toast; the test keeps it.
            const undo = (props.onSave as (r: unknown) => unknown)(h.result);
            h.saveUndo = typeof undo === "function" ? (undo as () => void) : null;
          }}
        >
          Fake save
        </button>
        <button type="button" onClick={() => live(null)}>
          Fake close
        </button>
        {/* The run panel's other one-screen way ("Pass one phone round"). */}
        {(props.alsoOneScreen as { action?: ReactNode } | undefined)?.action}
        {result !== null && (props.renderResults as (r: unknown) => ReactNode)(result)}
      </div>
    );
  }
  return { VoteRoundPanel };
});

import { FeedbackStudioClient } from "@/app/(tools)/feedback-studio/feedback-studio-client";
import {
  EXAMPLE_ASK_UPWARD,
  EXAMPLE_ROUND_TEAM,
  buildExample,
} from "@/app/(tools)/feedback-studio/example";
import { feedbackNotesMarkdown } from "@/app/(tools)/feedback-studio/markdown";
import { noteNames } from "@/app/(tools)/feedback-studio/write-tab";
import { startPresenting, stopPresenting } from "@/components/presentation/presentation-mode";
import { questionnaireIdOf } from "@/lib/assessments/counts";
import { FEEDBACK_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import {
  FEEDBACK_STUDIO_INITIAL,
  type FeedbackAsk,
  type FeedbackNote,
} from "@/lib/feedback-studio/state";
import {
  feedbackStudioState,
  hydrateFeedbackStudio,
  useFeedbackStudio,
} from "@/lib/feedback-studio/store";
import {
  FEEDBACK_NOTES_SAVED_OWNER,
  FEEDBACK_NOTES_SAVED_VISITOR,
  FEEDBACK_ROUNDS_LINE,
} from "@/lib/site/feedback-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound, TeamMember } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

const AT = "2026-11-20T09:00:00.000Z";
const LOADED = { timeout: 8000 };

beforeAll(async () => {
  await import("@/app/(tools)/feedback-studio/ask-tab");
  await import("@/app/(tools)/feedback-studio/rewrite-panel");
  await import("@/components/collab/vote-room/vote-round-panel");
});

const fs = () => feedbackStudioState();
const ws = () => useWorkspaceStore.getState();
const actions = () => h.logs.map((l) => l.action);

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const note = (over: Partial<FeedbackNote> = {}): FeedbackNote => ({
  id: "fbn_1",
  model: "sbi",
  kind: "change",
  for: "Lee",
  parts: {
    situation: "In standup",
    behaviour: "you spoke over Sam",
    impact: "we missed a blocker",
  },
  status: "draft",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const ask = (over: Partial<FeedbackAsk> = {}): FeedbackAsk => ({
  id: "fbask_me",
  about: "me",
  subject: "Alex (Scrum Master)",
  role: "scrum-master",
  instrumentId: "feedback-scrum-master",
  version: 1,
  invited: 7,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const ITEMS = ["c2", "s1", "s2", "l1", "p1", "t1", "t2", "sm1", "sm2"];
const row = (over: Partial<AssessmentRound> = {}): AssessmentRound => ({
  id: "asmt_1",
  toolId: "feedback-studio",
  instrumentId: "feedback-scrum-master",
  version: 1,
  name: "Upward feedback (Scrum Master)",
  date: "2026-11-20",
  audience: "team",
  pairId: "fbask_me",
  source: "room",
  responses: 6,
  minN: 5,
  counts: Object.fromEntries(ITEMS.filter((i) => i !== "sm2").map((i) => [i, [0, 1, 1, 2, 2]])),
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
/** A revealed vote result of the Scrum Master set, six people at "Mostly true". */
function result(source: "live" | "facilitator" = "live") {
  return {
    roundId: "r1",
    tool: "feedback-studio",
    questionnaireId: questionnaireIdOf({ id: "feedback-scrum-master", version: 1 }),
    title: "Feedback for Alex",
    scale: { id: "how-true", points: [1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) })) },
    closedAt: AT,
    minN: 5,
    ballots: 6,
    source,
    questions: ITEMS.map((id) => ({
      id,
      text: id,
      responses: id === "sm2" ? 4 : 6,
      distribution: id === "sm2" ? null : [0, 0, 0, 6, 0],
    })),
  };
}

const seed = (s: { notes?: FeedbackNote[]; asks?: FeedbackAsk[] }) =>
  useFeedbackStudio.setState({ ...FEEDBACK_STUDIO_INITIAL, ...s });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <FeedbackStudioClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const openAskTab = async () => {
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Ask" }));
  return screen.findByRole("heading", { name: "Rounds" }, LOADED);
};

beforeEach(async () => {
  h.auth = null;
  h.params = null;
  h.panel = null;
  h.result = result();
  h.end.mockClear();
  h.saveUndo = null;
  h.logs = [];
  h.cheers = [];
  h.exported = {};
  toastSpy.mockClear();
  await hydrateFeedbackStudio();
  useFeedbackStudio.setState({ ...FEEDBACK_STUDIO_INITIAL });
  useWorkspaceStore.setState({ assessmentRounds: [], teamMembers: [] });
  stopPresenting();
});
afterEach(cleanup);

describe("Feedback Studio: the Write tab", () => {
  it("starts empty with Load example in each tab", async () => {
    renderPage();
    expect(
      await screen.findByText(/No feedback notes yet\. Pick a model above/)
    ).toBeInTheDocument();
    await openAskTab();
    expect(screen.getByText(/No rounds yet\. Set one up above/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Load an example" }).length).toBeGreaterThan(0);
  });

  it("loads the example and clears it with Undo", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Load an example" }));
    // The example loads on click.
    await waitFor(() => expect(fs().notes).toHaveLength(3));
    expect(fs().asks).toHaveLength(2);
    expect(ws().assessmentRounds?.map((r) => r.id)).toContain(EXAMPLE_ROUND_TEAM);
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(fs().notes).toEqual([]);
    expect(ws().assessmentRounds).toEqual([]);
    undo("Cleared the example");
    expect(fs().notes).toHaveLength(3);
    expect(ws().assessmentRounds).toHaveLength(2);
    // Examples are never counted.
    expect(h.logs).toEqual([]);
  });

  it("loads and clears only its own example rounds, never another tool's", async () => {
    // The rounds are shared with Team Assessments, SM Growth and Team Types.
    const other = row({ id: exampleId("ta-round"), toolId: "team-assessments" });
    useWorkspaceStore.setState({ assessmentRounds: [other] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Load an example" }));
    await waitFor(() =>
      expect(ws().assessmentRounds?.map((r) => r.id)).toContain(EXAMPLE_ROUND_TEAM)
    );
    expect(ws().assessmentRounds?.map((r) => r.id)).toContain(other.id);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().assessmentRounds?.map((r) => r.id)).toEqual([other.id]);
    undo("Cleared the example");
    expect(ws().assessmentRounds).toHaveLength(3);
  });

  it("shows each model's boxes, capped at 500 characters", async () => {
    renderPage();
    expect(await screen.findByRole("textbox", { name: /^Situation/ })).toHaveAttribute(
      "maxlength",
      "500"
    );
    fireEvent.click(screen.getByRole("radio", { name: /COIN/ }));
    for (const label of ["Context", "Observation", "Impact", "Next steps"]) {
      expect(screen.getByRole("textbox", { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("radio", { name: /Feedback Wrap/ }));
    expect(screen.getByRole("textbox", { name: /^How it felt/ })).toBeInTheDocument();
    expect(screen.getByText(/Feedback Wrap is a Management 3\.0 practice/)).toBeInTheDocument();
  });

  it("checks what was seen and the impact, and previews the note with Copy", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "in standup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you always talk over people, it's rude" },
    });
    const checks = screen.getByTestId("feedback-checks");
    expect(
      within(checks).getByText(/What they did: “always” is hard to agree with/)
    ).toBeInTheDocument();
    expect(within(checks).getByText(/What they did: “rude” is a judgement/)).toBeInTheDocument();
    expect(within(checks).getByText("Fill in Impact.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "it was slow" },
    });
    expect(
      within(checks).getByText(/Impact: Say what it did to you, the team or the work/)
    ).toBeInTheDocument();
    expect(
      screen.getByText("In standup. You always talk over people, it's rude. It was slow.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the note" })).toBeInTheDocument();
  });

  it("tidies without AI: nothing changes until Use, names come back, Undo puts it back", async () => {
    useWorkspaceStore.setState({ teamMembers: [{ id: "m_sam", name: "Sam" }] as TeamMember[] });
    renderPage();
    fireEvent.change(await screen.findByRole("combobox", { name: /^For/ }), {
      target: { value: "Priya" },
    });
    const situation = screen.getByRole("textbox", { name: /^Situation/ });
    fireEvent.change(situation, { target: { value: "in standup with Sam" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke over priya" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Reworded parts" });
    expect(situation).toHaveValue("in standup with Sam");
    expect(within(list).getByText("In standup with Sam.")).toBeInTheDocument();
    expect(within(list).getByText("You spoke over priya.")).toBeInTheDocument();
    fireEvent.click(within(list).getAllByRole("button", { name: /^Use/ })[0]);
    expect(situation).toHaveValue("In standup with Sam.");
    await waitFor(() => expect(situation).toHaveFocus());
    expect(actions()).toContain(FEEDBACK_STUDIO_ACTIONS.NOTE_REWORDED);
    undo("Used the reworded Situation");
    expect(situation).toHaveValue("in standup with Sam");
  });

  it("uses every reworded part at once, with one Undo, and focus back on the button", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "in standup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "we lost time" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Reworded parts" });
    fireEvent.click(within(list).getByRole("button", { name: /all 2/ }));
    expect(screen.getByRole("textbox", { name: /^Situation/ })).toHaveValue("In standup.");
    expect(screen.getByRole("textbox", { name: /^Impact/ })).toHaveValue("We lost time.");
    expect(screen.queryByRole("region", { name: "Reworded parts" })).toBeNull();
    undo("Used 2 reworded parts");
    expect(screen.getByRole("textbox", { name: /^Impact/ })).toHaveValue("we lost time");
  });

  it("refuses to save an empty required part, then saves, edits, gives and deletes a note", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "In standup" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(screen.getByText("Fill in What they did.")).toBeInTheDocument();
    expect(fs().notes).toEqual([]);
    fireEvent.change(screen.getByRole("combobox", { name: /^For/ }), { target: { value: "Lee" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke first" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "we heard you" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(fs().notes).toHaveLength(1);
    const saved = h.logs.find((l) => l.action === FEEDBACK_STUDIO_ACTIONS.NOTE_SAVED);
    expect(saved?.payload).toMatchObject({ model: "sbi", kind: "change", new: true });
    expect(JSON.stringify(h.logs)).not.toContain("Lee");

    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(screen.getByRole("textbox", { name: /^What they did/ })).toHaveValue("you spoke first");
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke last" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(fs().notes[0].parts.behaviour).toBe("you spoke last");

    fireEvent.click(screen.getByRole("button", { name: "Mark the note for Lee as given" }));
    expect(fs().notes[0].status).toBe("given");
    expect(actions()).toContain(FEEDBACK_STUDIO_ACTIONS.NOTE_GIVEN);

    fireEvent.click(screen.getByRole("button", { name: "Delete the note for Lee" }));
    expect(fs().notes).toEqual([]);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your notes" })).toHaveFocus());
    undo("Deleted the note for Lee");
    expect(fs().notes).toHaveLength(1);
    expect(actions()).toContain(FEEDBACK_STUDIO_ACTIONS.NOTE_REMOVED);
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "1 Jan 2027"],
    ["America/New_York", NEW_YORK_EVENING, "24 Dec 2026"],
  ])("names a note with nobody on it by the day it was written in %s", (zone, createdAt, day) =>
    inZone(zone, () => {
      const names = noteNames([note({ id: "n1", for: undefined, createdAt })]);
      expect(names.get("n1")).toContain(`note from ${day}`);
    })
  );

  it("names repeated notes apart, and says when 40 notes are full", async () => {
    const notes = Array.from({ length: 40 }, (_, i) =>
      note({ id: `n${i}`, createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 20))).toISOString() })
    );
    const names = noteNames(notes);
    expect(new Set(names.values()).size).toBe(40);
    seed({ notes });
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "In standup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke first" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "we heard you" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(
      screen.getByText(
        "You have 40 notes, the most this keeps. Remove one you've given to make room."
      )
    ).toBeInTheDocument();
    expect(fs().notes).toHaveLength(40);
  });

  it("never pushes a note out: a delete's Undo once the list has filled again says so", async () => {
    const notes = Array.from({ length: 40 }, (_, i) =>
      note({
        id: `n${i}`,
        for: `P${i}`,
        createdAt: new Date(Date.UTC(2026, 8, 1 + i)).toISOString(),
      })
    );
    seed({ notes });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete the note for P5" }));
    expect(fs().notes).toHaveLength(39);
    fireEvent.change(screen.getByRole("textbox", { name: /^Situation/ }), {
      target: { value: "In standup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke first" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "we heard you" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(fs().notes).toHaveLength(40);
    const kept = fs().notes.map((n) => n.id);
    undo("Deleted the note for P5");
    expect(fs().notes.map((n) => n.id)).toEqual(kept);
    expect(
      screen.getByText(
        "Couldn't bring back the note for P5. You have 40 notes, the most this keeps. Remove one you've given to make room."
      )
    ).toBeInTheDocument();
  });

  it("loads only the example rounds while the notes are full, and keeps every note", async () => {
    const notes = Array.from({ length: 40 }, (_, i) =>
      note({ id: `n${i}`, createdAt: new Date(Date.UTC(2026, 8, 1 + i)).toISOString() })
    );
    seed({ notes });
    renderPage();
    await openAskTab();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(fs().asks).toHaveLength(2));
    expect(
      fs()
        .notes.map((n) => n.id)
        .sort()
    ).toEqual(notes.map((n) => n.id).sort());
    expect(fs().asks).toHaveLength(2);
    expect(ws().assessmentRounds?.map((r) => r.id)).toContain(EXAMPLE_ROUND_TEAM);
    expect(
      screen.getByText(
        "The example notes weren't added: this keeps 40 notes at most. Remove some of yours to make room."
      )
    ).toBeInTheDocument();
  });

  it("brings back only what fits with Clear example's Undo", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Load an example" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clear example" }));
    const mine = Array.from({ length: 40 }, (_, i) =>
      note({ id: `n${i}`, createdAt: new Date(Date.UTC(2026, 8, 1 + i)).toISOString() })
    );
    act(() => useFeedbackStudio.setState({ notes: mine }));
    undo("Cleared the example");
    expect(
      fs()
        .notes.map((n) => n.id)
        .sort()
    ).toEqual(mine.map((n) => n.id).sort());
    expect(fs().asks).toHaveLength(2);
    expect(ws().assessmentRounds).toHaveLength(2);
    expect(
      screen.getByText(
        "The example notes weren't brought back: this keeps 40 notes at most. Remove some of yours to make room."
      )
    ).toBeInTheDocument();
  });

  it("never offers parts reworded for one note on another", async () => {
    seed({ notes: [note()] });
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "in review" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    expect(await screen.findByRole("region", { name: "Reworded parts" })).toBeInTheDocument();
    // Another note opened in the composer: the offer was for the one before.
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(screen.getByRole("textbox", { name: /^Situation/ })).toHaveValue("In standup");
    expect(screen.queryByRole("region", { name: "Reworded parts" })).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    expect(await screen.findByRole("region", { name: "Reworded parts" })).toBeInTheDocument();
    // Saved: the empty composer starts with no offer either.
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.queryByRole("region", { name: "Reworded parts" })).toBeNull();
  });

  const box = (name: RegExp) => screen.getByRole("textbox", { name });
  const type = (name: RegExp, value: string) => fireEvent.change(box(name), { target: { value } });

  it("keeps the note being written when Edit opens a saved one, and gives it back after", async () => {
    seed({
      notes: [
        note(),
        note({ id: "n_2", for: "Kim", parts: { ...note().parts, impact: "we ran over" } }),
      ],
    });
    renderPage();
    await screen.findByRole("textbox", { name: /^Situation/ });
    type(/^Situation/, "In the client review");
    type(/^What they did/, "you showed the numbers first");
    const kept = /What you were writing before is kept/;
    expect(screen.queryByText(kept)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(box(/^Situation/)).toHaveValue("In standup");
    expect(screen.getByText(kept)).toBeInTheDocument();
    // Changed, and not saved, before looking at another one.
    type(/^Situation/, "In standup on Monday");
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Kim" }));
    expect(box(/^Impact/)).toHaveValue("we ran over");
    // Edit on a note that already has unsaved changes shows those.
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(box(/^Situation/)).toHaveValue("In standup on Monday");
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(box(/^Situation/)).toHaveValue("In standup on Monday");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(fs().notes.find((n) => n.for === "Lee")?.parts.situation).toBe("In standup on Monday");

    expect(box(/^Situation/)).toHaveValue("In the client review");
    expect(box(/^What they did/)).toHaveValue("you showed the numbers first");
    expect(screen.getByText(/What you were writing before is back\./)).toBeInTheDocument();
    expect(screen.queryByText(kept)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Kim" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    expect(box(/^What they did/)).toHaveValue("you showed the numbers first");
    expect(screen.getByRole("button", { name: "Save note" })).toBeInTheDocument();
  });

  it("keeps a keyboard's place as Mark as given and Stop editing go", async () => {
    seed({ notes: [note()] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Mark the note for Lee as given" }));
    const edit = screen.getByRole("button", { name: "Edit the note for Lee" });
    await waitFor(() => expect(edit).toHaveFocus());
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save note" })).toHaveFocus());
  });

  it("says nothing is kept when the boxes held no new words", async () => {
    seed({ notes: [note(), note({ id: "n_2", for: "Kim" })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Edit the note for Lee" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Kim" }));
    expect(screen.queryByText(/What you were writing before is kept/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop editing" }));
    expect(box(/^Situation/)).toHaveValue("");
  });

  it("Undo of a rewording never writes into another note", async () => {
    seed({ notes: [note()] });
    renderPage();
    await screen.findByRole("textbox", { name: /^Situation/ });
    type(/^Situation/, "in   monday planning");
    type(/^What they did/, "you  spoke over sam");
    type(/^Impact/, "sam stopped  sharing");
    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Reworded parts" });
    fireEvent.click(within(list).getByRole("button", { name: /all 3/ }));
    toastSpy.dismiss.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    // The toast goes with the note, so its Undo isn't there to press…
    expect(toastSpy.dismiss.mock.calls.flat()).toEqual([
      "feedback-rewrite-used",
      "feedback-rewrite-used-all",
    ]);
    // …and pressed on its way out, it changes nothing.
    undo("Used 3 reworded parts");
    expect(box(/^Situation/)).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Edit the note for Lee" }));
    expect(box(/^Situation/)).toHaveValue("In standup");
  });

  it("Undo of a rewording leaves a box typed in since alone", async () => {
    renderPage();
    await screen.findByRole("textbox", { name: /^Situation/ });
    type(/^Situation/, "in standup");
    type(/^Impact/, "we lost time");
    fireEvent.click(await screen.findByRole("button", { name: "Tidy without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Reworded parts" });
    fireEvent.click(within(list).getByRole("button", { name: /all 2/ }));
    type(/^Impact/, "We lost time, about ten minutes.");
    undo("Used 2 reworded parts");
    expect(box(/^Situation/)).toHaveValue("in standup");
    expect(box(/^Impact/)).toHaveValue("We lost time, about ten minutes.");
  });

  it("keeps what was typed when the model changes, and saves only the picked model's parts", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "In standup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^What they did/ }), {
      target: { value: "you spoke first" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Impact/ }), {
      target: { value: "we heard you" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /COIN/ }));
    expect(screen.queryByRole("textbox", { name: /^Situation/ })).toBeNull();
    expect(screen.getByRole("textbox", { name: /^Impact/ })).toHaveValue("we heard you");
    // Only the picked model's parts are previewed.
    expect(screen.getByText("We heard you.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Situation, behaviour, impact/ }));
    expect(screen.getByRole("textbox", { name: /^Situation/ })).toHaveValue("In standup");
    expect(screen.getByRole("textbox", { name: /^What they did/ })).toHaveValue("you spoke first");

    fireEvent.click(screen.getByRole("radio", { name: /COIN/ }));
    for (const [label, value] of [
      ["Context", "before the release"],
      ["Observation", "the notes went out late"],
      ["Next steps", "could we send them first"],
    ]) {
      fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`^${label}`) }), {
        target: { value },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(fs().notes[0].model).toBe("coin");
    expect(Object.keys(fs().notes[0].parts).sort()).toEqual([
      "context",
      "impact",
      "next",
      "observation",
    ]);
  });

  it("keeps the note being written while the Ask tab shows", async () => {
    renderPage();
    fireEvent.change(await screen.findByRole("textbox", { name: /^Situation/ }), {
      target: { value: "In standup" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /COIN/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Context/ }), {
      target: { value: "Before the release" },
    });
    await openAskTab();
    expect(screen.queryByRole("textbox", { name: /^Context/ })).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Write" }));
    expect(screen.getByRole("radio", { name: /COIN/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /^Context/ })).toHaveValue("Before the release");
  });

  it("hides the boxes and notes while the page is presented", async () => {
    seed({ notes: [note()] });
    renderPage();
    expect(await screen.findByText(/In standup\. You spoke over Sam/)).toBeInTheDocument();
    act(() => startPresenting());
    expect(screen.getByText("Notes are hidden while you present.")).toBeInTheDocument();
    expect(screen.queryByText(/In standup\. You spoke over Sam/)).toBeNull();
    act(() => stopPresenting());
  });

  it("offers team members as For, example members left out", async () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: "m_lee", name: "Lee" },
        { id: exampleId("m"), name: "Example Erin" },
      ] as TeamMember[],
    });
    const { container } = renderPage();
    await screen.findByRole("combobox", { name: /^For/ });
    const options = Array.from(container.querySelectorAll("datalist option")).map((o) =>
      o.getAttribute("value")
    );
    expect(options).toContain("Lee");
    expect(options).not.toContain("Example Erin");
  });

  it("says where notes are saved for a visitor, for the owner, and nothing before auth settles", async () => {
    renderPage();
    expect(await screen.findByText(FEEDBACK_NOTES_SAVED_VISITOR)).toBeInTheDocument();
    cleanup();
    h.auth = { status: "authenticated", user: { id: "owner" } };
    renderPage();
    expect(await screen.findByText(FEEDBACK_NOTES_SAVED_OWNER)).toBeInTheDocument();
    cleanup();
    h.auth = { status: "loading", user: null };
    renderPage();
    await screen.findByRole("textbox", { name: /^Situation/ });
    expect(screen.queryByText(FEEDBACK_NOTES_SAVED_VISITOR)).toBeNull();
    expect(screen.queryByText(FEEDBACK_NOTES_SAVED_OWNER)).toBeNull();
  });

  it("exports the notes", async () => {
    seed({ notes: [note()] });
    renderPage();
    await screen.findByText(/In standup\. You spoke over Sam/);
    expect(h.exported["feedback-studio-notes"]).toBe(feedbackNotesMarkdown([note()]));
    expect(h.exported["feedback-studio-notes"]).toContain(
      "## For Lee · Situation, behaviour, impact"
    );
    expect(h.exported["feedback-studio-notes"]).toContain("Center for Creative Leadership");
  });
});

describe("Feedback Studio: the Ask tab", () => {
  it("checks the new round: the colleague's tick and at least 5 people", async () => {
    renderPage();
    await openAskTab();
    fireEvent.click(screen.getByRole("radio", { name: /A colleague who asked/ }));
    // Before a name is typed, the tick still reads as one sentence about one person.
    expect(
      screen.getByRole("checkbox", {
        name: /^This colleague asked for this feedback, and knows everyone who answers/,
      })
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: /^Who it's about/ }), {
      target: { value: "Priya" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: /^How many people/ }), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set up the round" }));
    expect(screen.getByText("Tick that Priya asked for this.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ask at least 5 people: with fewer, one person's answers could show in the totals."
      )
    ).toBeInTheDocument();
    expect(fs().asks).toEqual([]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Priya asked for this feedback/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: /^How many people/ }), {
      target: { value: "6" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set up the round" }));
    expect(fs().asks[0]).toMatchObject({
      about: "colleague",
      subject: "Priya",
      asked: true,
      invited: 6,
    });
    expect(h.logs.find((l) => l.action === FEEDBACK_STUDIO_ACTIONS.ASK_CREATED)?.payload).toEqual({
      askId: fs().asks[0].id,
      about: "colleague",
      role: "scrum-master",
    });
  });

  it("keeps a keyboard's place through New round, Cancel and Set up the round", async () => {
    seed({ asks: [ask({ subject: "Alex" })] });
    renderPage();
    await openAskTab();
    fireEvent.click(screen.getByRole("button", { name: "New round" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /^Me/ })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "New round" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "New round" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^How the room will see you/ }), {
      target: { value: "Sam" },
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: /^How many people/ }), {
      target: { value: "6" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Set up the round" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Open the round about Sam/ })).toHaveFocus()
    );
  });

  it("warns about a round about you asked days ago, whatever its subject text", async () => {
    seed({
      asks: [
        ask({ subject: "Alex", askedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() }),
      ],
    });
    renderPage();
    await openAskTab();
    fireEvent.click(screen.getByRole("button", { name: "New round" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^How the room will see you/ }), {
      target: { value: "Alex Kim (SM)" },
    });
    expect(screen.getByText(/You asked about Alex 3 days ago\./)).toBeInTheDocument();
  });

  it("runs the round through the engine, titled for the phones, and marks it asked when results show", async () => {
    seed({ asks: [ask()] });
    h.params = new URLSearchParams("tab=ask&ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    expect(h.panel).toMatchObject({
      tool: "feedback-studio",
      kind: "scale",
      minN: 5,
      paperOnly: true,
      askOnce: true,
    });
    expect((h.panel!.questionnaire as { title: string }).title).toBe(
      "Feedback for Alex (Scrum Master): 7 people asked"
    );
    expect(screen.getByText(/Best: step out and let a teammate run it/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    await waitFor(() => expect(fs().asks[0].askedAt).toBeTruthy());
    // Held while the room is open, so Save still works after the mark.
    expect(screen.getByTestId("vote-round-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    const saved = ws().assessmentRounds![0];
    expect(saved).toMatchObject({
      toolId: "feedback-studio",
      name: "Upward feedback (Scrum Master)",
      audience: "team",
      pairId: "fbask_me",
      source: "room",
      responses: 6,
    });
    expect(saved.subject).toBeUndefined();
    expect(saved.counts.sm2).toBeUndefined();
    expect(h.logs.find((l) => l.action === FEEDBACK_STUDIO_ACTIONS.ROUND_SAVED)?.payload).toEqual({
      askId: "fbask_me",
      part: "others",
      source: "room",
      responses: 6,
      withheld: 1,
    });
    fireEvent.click(screen.getByRole("button", { name: "Fake close" }));
    // Asked: the room and the phone go; the own view stays.
    await waitFor(() => expect(screen.queryByTestId("vote-round-panel")).toBeNull());
    expect(screen.getByText(/This round was asked on/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save my answers" })).toBeInTheDocument();
  });

  it("takes back the asked mark with the Undo of a count save", async () => {
    seed({ asks: [ask()] });
    h.result = result("facilitator");
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(fs().asks[0].askedAt).toBeTruthy();
    expect(ws().assessmentRounds).toHaveLength(1);
    expect(ws().assessmentRounds![0].source).toBe("count");
    expect(h.saveUndo).toBeTypeOf("function");
    act(() => h.saveUndo?.());
    expect(ws().assessmentRounds).toEqual([]);
    expect(fs().asks[0].askedAt).toBeUndefined();
  });

  it("keeps count entry's Save round after Show totals, and marks the round asked only on save", async () => {
    seed({ asks: [ask()] });
    h.result = result("facilitator");
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    // The kit always shows the typed totals before Save round.
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(await screen.findByTestId("assessment-results")).toBeInTheDocument();
    expect(fs().asks[0].askedAt).toBeUndefined();
    expect(screen.getByTestId("vote-round-panel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(ws().assessmentRounds).toHaveLength(1);
    expect(ws().assessmentRounds![0]).toMatchObject({ source: "count", pairId: "fbask_me" });
    await waitFor(() =>
      expect(h.exported["feedback-studio-rounds"]).toContain(
        `At least ${ws().assessmentRounds![0].responses} people answered`
      )
    );
    expect(fs().asks[0].askedAt).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("vote-round-panel")).toBeNull());
  });

  it("marks the round asked when the live room reveals, even after count entry's totals showed", async () => {
    seed({ asks: [ask()] });
    h.result = result("facilitator");
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    await screen.findByTestId("assessment-results");
    expect(fs().asks[0].askedAt).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    expect(fs().asks[0].askedAt).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Fake unsaved" }));
    await waitFor(() => expect(fs().asks[0].askedAt).toBeTruthy());
    // The room asked it: its panel stays, and the passed phone goes.
    expect(screen.getByTestId("vote-round-panel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pass one phone round" })).toBeNull();
  });

  it("leaves a room's mark when a later count save is undone", async () => {
    seed({ asks: [ask()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    await waitFor(() => expect(fs().asks[0].askedAt).toBeTruthy());
    const asked = fs().asks[0].askedAt;
    h.result = result("facilitator");
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(ws().assessmentRounds![0].source).toBe("count");
    act(() => h.saveUndo?.());
    expect(ws().assessmentRounds).toEqual([]);
    // Results already showed in the room: the round stays asked.
    expect(fs().asks[0].askedAt).toBe(asked);
  });

  it("drops the live room once a phone round's results show, and saves the phone round", async () => {
    seed({ asks: [ask()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    const round = await screen.findByTestId("pass-device-round");
    for (let n = 1; n <= 5; n++) {
      for (const group of within(round).getAllByRole("radiogroup")) {
        fireEvent.click(within(group).getByRole("radio", { name: "Mostly true" }));
      }
      fireEvent.click(within(round).getByRole("button", { name: "Done, hide my answers" }));
      await within(round).findByText(new RegExp(`^${n} (person has|people have) answered`));
    }
    expect(fs().asks[0].askedAt).toBeUndefined();
    fireEvent.click(within(round).getByRole("button", { name: "Show results" }));
    await waitFor(() => expect(fs().asks[0].askedAt).toBeTruthy());
    // Asked by the phone: no live round or count entry beside it any more.
    await waitFor(() => expect(screen.queryByTestId("vote-round-panel")).toBeNull());
    const still = screen.getByTestId("pass-device-round");
    fireEvent.click(within(still).getByRole("button", { name: "Save round" }));
    expect(ws().assessmentRounds![0]).toMatchObject({ source: "device", responses: 5 });
    fireEvent.click(screen.getByRole("button", { name: "Hide the phone round" }));
    await waitFor(() => expect(screen.queryByTestId("pass-device-round")).toBeNull());
    expect(screen.queryByTestId("vote-round-panel")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pass one phone round" })).toBeNull();
  });

  it("holds the live round on screen and asks before showing another, ending the room", async () => {
    seed({
      asks: [
        ask(),
        ask({ id: "fbask_two", subject: "Sam", role: "lead", instrumentId: "feedback-lead" }),
      ],
    });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Open the round about Sam (Lead)" }));
    const dialog = await screen.findByRole("dialog", { name: "End the live round first?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the round" }));
    expect(
      screen.getByRole("heading", { name: "Feedback for Alex (Scrum Master)" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open the round about Sam (Lead)" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "End it and switch" })
    );
    await waitFor(() => expect(h.end).toHaveBeenCalled());
    expect(await screen.findByRole("heading", { name: "Feedback for Sam" })).toBeInTheDocument();
  });

  it("reads a saved round: withheld statements, own view beside the group's, the invited warning", async () => {
    seed({ asks: [ask({ askedAt: AT, invited: 5 })] });
    useWorkspaceStore.setState({
      assessmentRounds: [
        row(),
        row({
          id: "asmt_own",
          audience: "self",
          source: "self",
          responses: 1,
          minN: 1,
          name: "Own view (Scrum Master)",
          counts: Object.fromEntries(ITEMS.map((i) => [i, [0, 0, 0, 1, 0]])),
        }),
      ],
    });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    expect(
      await screen.findByText(
        "6 answers from 5 people asked: someone may have answered twice.",
        {},
        LOADED
      )
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Fewer than 5 answered/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Your own view/).length).toBeGreaterThan(0);
    // Asked with an own view: no way left to run it.
    expect(screen.queryByTestId("assessment-run-panel")).toBeNull();
  });

  it("keeps a summary without AI, with Undo and no Send to", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    fireEvent.click(await screen.findByRole("button", { name: /^Keep all/ }));
    expect(ws().assessmentRounds![0].summary?.source).toBe("fallback");
    expect(
      h.logs.find((l) => l.action === FEEDBACK_STUDIO_ACTIONS.SUMMARY_KEPT)?.payload
    ).toMatchObject({
      askId: "fbask_me",
      source: "fallback",
    });
    expect(screen.queryByRole("button", { name: /Send to/ })).toBeNull();
  });

  // The same fault as finding 211: Undo put back a copy of the whole round.
  it("takes back only the summary on Undo, and never brings back a round deleted since", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    const keep = async () =>
      fireEvent.click(await screen.findByRole("button", { name: /^Keep all/ }, LOADED));
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    await keep();
    act(() => {
      ws().upsertAssessmentRound({ ...ws().assessmentRounds![0], name: "Renamed since" });
    });
    undo(/^Kept/);
    expect(ws().assessmentRounds![0].name).toBe("Renamed since");
    expect(ws().assessmentRounds![0].summary).toBeUndefined();
    await keep();
    expect(ws().assessmentRounds![0].summary).toBeDefined();
    act(() => ws().removeAssessmentRound(row().id));
    undo(/^Kept/);
    expect(ws().assessmentRounds).toEqual([]);
  });

  it("keeps what you'll try in the store, never in the round, and notes telling the group", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    const plan = await screen.findByLabelText("What you'll try", {}, LOADED);
    fireEvent.change(plan, { target: { value: "Share the why in planning" } });
    fireEvent.blur(plan);
    expect(fs().asks[0].plan).toBe("Share the why in planning");
    expect(JSON.stringify(ws().assessmentRounds)).not.toContain("Share the why");
    fireEvent.click(screen.getByRole("button", { name: "We've told the group" }));
    expect(fs().asks[0].sharedAt).toBeTruthy();
    expect(actions()).toContain(FEEDBACK_STUDIO_ACTIONS.ROUND_SHARED);
    expect(h.cheers).toEqual([["feedback-studio", "done"]]);
    expect(screen.getByText(FEEDBACK_ROUNDS_LINE)).toBeInTheDocument();
  });

  it("deletes a round with its rows, with one Undo", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    renderPage();
    await openAskTab();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete the round about Alex (Scrum Master) (Scrum Master)",
      })
    );
    expect(fs().asks).toEqual([]);
    expect(ws().assessmentRounds).toEqual([]);
    expect(h.logs.find((l) => l.action === FEEDBACK_STUDIO_ACTIONS.ASK_REMOVED)?.payload).toEqual({
      askId: "fbask_me",
      rows: 1,
    });
    undo(/^Deleted the round about Alex/);
    expect(fs().asks).toHaveLength(1);
    expect(ws().assessmentRounds).toHaveLength(1);
  });

  it("never pushes a round out: a delete's Undo once the list has filled again says so", async () => {
    seed({ asks: [ask({ askedAt: AT })] });
    useWorkspaceStore.setState({ assessmentRounds: [row()] });
    renderPage();
    await openAskTab();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete the round about Alex (Scrum Master) (Scrum Master)",
      })
    );
    const mine = Array.from({ length: 30 }, (_, i) =>
      ask({ id: `fbask_${i}`, subject: `S${i}`, createdAt: AT, updatedAt: AT })
    );
    act(() => useFeedbackStudio.setState({ asks: mine }));
    undo(/^Deleted the round about Alex/);
    expect(fs().asks.map((a) => a.id)).toEqual(mine.map((a) => a.id));
    expect(ws().assessmentRounds).toEqual([]);
    expect(
      screen.getByText(
        "Couldn't bring back the round about Alex (Scrum Master) (Scrum Master). You have 30 rounds, the most this keeps. Remove an old one to make room."
      )
    ).toBeInTheDocument();
  });

  it("shows the example's round with its results, never a way to run it, and exports the rounds", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Load an example" }));
    await openAskTab();
    expect(
      await screen.findByRole("heading", { name: "Feedback for Alex (Scrum Master)" }, LOADED)
    ).toBeInTheDocument();
    expect(screen.queryByTestId("vote-round-panel")).toBeNull();
    expect(fs().asks.map((a) => a.id)).toContain(EXAMPLE_ASK_UPWARD);
    fireEvent.click(screen.getByRole("button", { name: "Open the round about Priya (Teammate)" }));
    expect(await screen.findByText(/Example rounds can't be run/)).toBeInTheDocument();
    const md = h.exported["feedback-studio-rounds"];
    expect(md).toContain("# Feedback for Alex (Scrum Master)");
    expect(md).toContain("6 people answered; totals only, nothing per person.");
    expect(md).toContain("## What I'll try");
    expect(buildExample(new Date()).rounds[0].counts.sm2).toBeUndefined();
  });

  it("saves an own view, and a second one replaces the first with Undo", async () => {
    seed({ asks: [ask()] });
    h.params = new URLSearchParams("ask=fbask_me");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    expect(screen.getByText("Answer as you think the people you asked would.")).toBeInTheDocument();
    const answer = (label: string) => {
      for (const group of screen.getAllByRole("radiogroup")) {
        fireEvent.click(within(group).getByRole("radio", { name: label }));
      }
      fireEvent.click(screen.getByRole("button", { name: "Save my answers" }));
    };
    answer("Mostly true");
    await waitFor(() => expect(ws().assessmentRounds).toHaveLength(1));
    expect(ws().assessmentRounds![0]).toMatchObject({
      name: "Own view (Scrum Master)",
      audience: "self",
      responses: 1,
      pairId: "fbask_me",
    });
    const first = ws().assessmentRounds![0].id;
    answer("Partly true");
    await waitFor(() => expect(ws().assessmentRounds![0].id).not.toBe(first));
    expect(ws().assessmentRounds).toHaveLength(1);
    expect(h.logs.filter((l) => l.payload?.part === "own")).toHaveLength(2);
    // An own view doesn't mark the round asked.
    expect(fs().asks[0].askedAt).toBeUndefined();
    // The self form's toast keeps one id, so its Undo takes back both saves, newest first.
    undo("Saved your answers");
    expect(ws().assessmentRounds).toEqual([]);
  });

  it("reads a colleague's round with their own view's name and no trend", async () => {
    seed({
      asks: [
        ask({
          id: "fbask_col",
          about: "colleague",
          subject: "Priya",
          role: "teammate",
          instrumentId: "feedback-teammate",
          asked: true,
          askedAt: AT,
        }),
      ],
    });
    useWorkspaceStore.setState({
      assessmentRounds: [
        row({
          pairId: "fbask_col",
          audience: "others",
          instrumentId: "feedback-teammate",
          name: "360 feedback (Teammate)",
          counts: { s1: [0, 1, 1, 2, 2], l1: [0, 1, 1, 2, 2], p1: [0, 0, 2, 2, 2] },
        }),
      ],
    });
    h.params = new URLSearchParams("ask=fbask_col");
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Feedback for Priya" }, LOADED)
    ).toBeInTheDocument();
    expect(screen.getByText("Priya's own view")).toBeInTheDocument();
    expect(screen.queryByText(/Best: step out/)).toBeNull();
    expect(screen.queryByTestId("assessment-trend")).toBeNull();
    expect(screen.queryByText(/Your rounds over time/)).toBeNull();
    expect(screen.queryByRole("button", { name: "We've told the group" })).toBeNull();
  });

  it("opens a note from ?note= in the composer", async () => {
    seed({ notes: [note()] });
    h.params = new URLSearchParams("note=fbn_1");
    renderPage();
    expect(await screen.findByRole("heading", { name: "Edit the note" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /^What they did/ })).toHaveValue(
      "you spoke over Sam"
    );
    expect(screen.getByRole("combobox", { name: /^For/ })).toHaveValue("Lee");
  });
});
