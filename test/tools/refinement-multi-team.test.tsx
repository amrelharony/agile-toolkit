import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MULTI_TEAM_REFINEMENT_MAX,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";

/**
 * Refinement with several teams (the tools plan's phase 3, P3.10 B2): start
 * a session and its one-open rule, the Team row in the focused story's
 * panel, the team chips in the lists, a story that needs several teams sent
 * to the Dependency Map (owned by its likely team, "Also needs" in its
 * description, nothing it depends on), `?session=` links, the example's
 * session and Clear example with Undo, likely teams without AI, End session
 * and the earlier sessions, and the session in the Markdown.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
// The page's export (its Markdown), and each earlier session's own.
type ExportProps = { markdown: string; context?: string };
const exported = vi.hoisted(() => ({ all: [] as ExportProps[] }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: ExportProps) => {
    exported.all.push(p);
    return null;
  },
}));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { buildExample, buildExampleSession } from "@/app/(tools)/refinement/example";
import { RefinementClient } from "@/app/(tools)/refinement/refinement-client";
import { useRefinementStore, type Criterion } from "@/app/(tools)/refinement/store";
import { PICK_REFUSED } from "@/app/(tools)/refinement/use-multi-team";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { DEPENDENCY_EXAMPLE_REASON, DEPENDENCY_NO_TEAM_REASON } from "@/lib/refinement/multi-team";
import { REFINEMENT_TEAMS_AI_SENDS } from "@/lib/site/org-disclosure";
import { ORG_TEAM, OTHER_ORG_TEAM } from "../stores/phase44-fixtures";

beforeAll(async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // The several-teams parts load on first use (next/dynamic), and Send to's items with the first menu.
  await Promise.all([
    import("@/app/(tools)/refinement/multi-team-row"),
    import("@/app/(tools)/refinement/multi-team-start"),
    import("@/app/(tools)/refinement/multi-team-summary"),
    import("@/app/(tools)/refinement/multi-team-earlier"),
    loadSendToMenuItems(),
  ]);
});

const C: Criterion[] = [{ id: "c1", label: "Acceptance criteria defined" }];
const AT = "2026-11-30T09:00:00.000Z";

const story = (id: string, title: string, extra: Partial<Story> = {}): Story => ({
  id,
  title,
  status: "backlog",
  ...extra,
});

const STORIES = [
  story("a", "Refund a card payment", { priorityScore: 90 }),
  story("b", "Platform upgrade for the build agents", { priorityScore: 80, points: 3 }),
  story("c", "Nothing in common", { priorityScore: 70 }),
];

const session = (over: Partial<MultiTeamRefinement> = {}): MultiTeamRefinement => ({
  id: "mtref_open",
  title: "Joint refinement",
  date: "2026-11-30",
  teams: ["Payments", "Platform"],
  picks: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const ws = () => useWorkspaceStore.getState();
const sessions = () => ws().multiTeamRefinements ?? [];
const stored = (id = "mtref_open") => sessions().find((s) => s.id === id);
const pickOf = (storyId: string, id = "mtref_open") =>
  stored(id)?.picks.find((p) => p.storyId === storyId);
const logged = (action: string) => logs.filter((l) => l.action === action).map((l) => l.payload);
const lastUndo = () => {
  const call = toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
  return { label: call[0] as string, undo: () => act(() => call[1].action.onClick()) };
};

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <RefinementClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

/** The focused story's Team row (it loads with next/dynamic). */
const teamRow = () => screen.findByRole("region", { name: /^Team for / });

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  exported.all.length = 0;
  window.localStorage.clear();
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    stories: STORIES,
    sprints: [],
    pokerEstimationLogs: [],
    multiTeamRefinements: [],
    orgTeams: [],
    sosEntries: [],
    dependencyMaps: [],
    teamName: undefined,
  });
  useRefinementStore.setState({
    criteria: C,
    history: [],
    exampleStories: [],
    exampleSession: null,
    storyName: "",
    storyDescription: "",
    currentChecks: {},
  });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("starting a session with several teams", () => {
  it("starts one from known and typed teams, and offers no second while it is open", async () => {
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM, OTHER_ORG_TEAM] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Refine with several teams" }));
    const start = await screen.findByRole("button", { name: "Start the session" });
    const form = start.closest("form")!;
    expect((within(form).getByLabelText("Title") as HTMLInputElement).value).toMatch(
      /^Refinement \d{1,2} [A-Z][a-z]{2} \d{4}$/
    );
    // The team map's names are offered; one isn't enough.
    fireEvent.click(within(form).getByRole("checkbox", { name: "Payments" }));
    fireEvent.click(start);
    expect(within(form).getByText("Pick at least two teams.")).toBeInTheDocument();
    expect(sessions()).toEqual([]);
    // A team typed in, added with Enter (which doesn't start the session).
    const typed = within(form).getByLabelText("Add a team");
    fireEvent.change(typed, { target: { value: "Mobile app" } });
    fireEvent.keyDown(typed, { key: "Enter" });
    expect(within(form).getByRole("checkbox", { name: "Mobile app" })).toBeChecked();
    expect(sessions()).toEqual([]);
    fireEvent.change(within(form).getByLabelText("Title"), { target: { value: "Q1 joint" } });
    fireEvent.click(start);
    expect(sessions()).toHaveLength(1);
    expect(sessions()[0]).toMatchObject({
      title: "Q1 joint",
      teams: ["Payments", "Mobile app"],
      picks: [],
      status: "open",
    });
    expect(sessions()[0].id).toMatch(/^mtref_/);
    expect(logged("session_started")).toEqual([{ teams: 2 }]);
    // One open at a time: the button goes, and the new session's summary takes focus.
    expect(screen.queryByRole("button", { name: "Refine with several teams" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Refining with several teams")
    );
  });

  it("starts with a team typed but not added yet, in the team map's spelling, once", async () => {
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM, OTHER_ORG_TEAM] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Refine with several teams" }));
    const start = await screen.findByRole("button", { name: "Start the session" });
    const form = start.closest("form")!;
    fireEvent.click(within(form).getByRole("checkbox", { name: "Payments" }));
    const typed = within(form).getByLabelText("Add a team");
    // One already ticked is still one team.
    fireEvent.change(typed, { target: { value: "payments" } });
    fireEvent.click(start);
    expect(within(form).getByText("Pick at least two teams.")).toBeInTheDocument();
    expect(sessions()).toEqual([]);
    fireEvent.change(typed, { target: { value: OTHER_ORG_TEAM.name.toUpperCase() } });
    fireEvent.click(start);
    expect(sessions()).toMatchObject([{ teams: ["Payments", OTHER_ORG_TEAM.name] }]);
  });

  it("refuses to start a second when one opened meanwhile", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Refine with several teams" }));
    const start = await screen.findByRole("button", { name: "Start the session" });
    const form = start.closest("form")!;
    for (const name of ["Payments", "Platform"]) {
      fireEvent.change(within(form).getByLabelText("Add a team"), { target: { value: name } });
      fireEvent.click(within(form).getByRole("button", { name: "Add team" }));
    }
    // Amr opened one from the chat while the form was open.
    act(() => useWorkspaceStore.setState({ multiTeamRefinements: [session()] }));
    fireEvent.click(start);
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "A session with several teams is already open. End it before you start another."
    );
    expect(sessions()).toHaveLength(1);
  });

  it("moves focus to the title when the form opens, as its button goes", async () => {
    renderPage();
    const open = screen.getByRole("button", { name: "Refine with several teams" });
    open.focus();
    fireEvent.click(open);
    const form = (await screen.findByRole("button", { name: "Start the session" })).closest(
      "form"
    )!;
    await waitFor(() => expect(within(form).getByLabelText("Title")).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Refine with several teams" })).toBeNull();
  });

  it("keeps a typed team's chip, and its focus, when it is unticked", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Refine with several teams" }));
    const form = (await screen.findByRole("button", { name: "Start the session" })).closest(
      "form"
    )!;
    fireEvent.change(within(form).getByLabelText("Add a team"), {
      target: { value: "Mobile app" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add team" }));
    const chip = within(form).getByRole("checkbox", { name: "Mobile app" });
    expect(chip).toBeChecked();
    chip.focus();
    fireEvent.click(chip);
    // Still there, unticked, with focus on it: it can be ticked again without typing.
    expect(chip).toBeInTheDocument();
    expect(chip).not.toBeChecked();
    expect(chip).toHaveFocus();
    fireEvent.click(chip);
    expect(chip).toBeChecked();
    // Typed again in other letters, it is the same chip.
    fireEvent.change(within(form).getByLabelText("Add a team"), {
      target: { value: "mobile APP" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add team" }));
    expect(within(form).getAllByRole("checkbox")).toHaveLength(1);
  });

  it("puts focus back on its button when the form is cancelled", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Refine with several teams" }));
    const form = (await screen.findByRole("button", { name: "Start the session" })).closest(
      "form"
    )!;
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Refine with several teams" })
      )
    );
  });
});

describe("the Team row and the chips", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ multiTeamRefinements: [session()] });
  });

  it("sets the focused story's likely team, what else it needs and a question, saved at once", async () => {
    renderPage();
    const row = await teamRow();
    expect(row).toHaveAccessibleName("Team for Refund a card payment");
    fireEvent.change(within(row).getByLabelText("Likely team"), { target: { value: "Payments" } });
    expect(pickOf("a")).toEqual({ storyId: "a", team: "Payments" });
    expect(logged("team_picked")).toEqual([{ also: 0, question: false }]);
    // The likely team isn't offered again under "Also needs".
    expect(within(row).queryByRole("checkbox", { name: "Payments" })).toBeNull();
    fireEvent.click(within(row).getByRole("checkbox", { name: "Platform" }));
    expect(pickOf("a")?.also).toEqual(["Platform"]);
    const forTeam = within(row).getByLabelText("Question for");
    expect(forTeam).toBeDisabled();
    const question = within(row).getByLabelText("Question for another team");
    fireEvent.change(question, { target: { value: "Who runs the contract tests?" } });
    fireEvent.blur(question);
    expect(pickOf("a")?.question).toBe("Who runs the contract tests?");
    fireEvent.change(within(row).getByLabelText("Question for"), {
      target: { value: "Platform" },
    });
    expect(pickOf("a")).toEqual({
      storyId: "a",
      team: "Payments",
      also: ["Platform"],
      question: "Who runs the contract tests?",
      questionFor: "Platform",
    });
    // "Not decided" clears the likely team only.
    fireEvent.change(within(row).getByLabelText("Likely team"), { target: { value: "" } });
    expect(pickOf("a")?.team).toBeUndefined();
    expect(logged("team_picked")).toHaveLength(1);
  });

  it("opens Question for as the question is typed, so Tab from the question reaches it", async () => {
    renderPage();
    const row = await teamRow();
    const forTeam = within(row).getByLabelText("Question for");
    expect(forTeam).toBeDisabled();
    expect(within(row).getByText("Type the question first.")).toBeInTheDocument();
    const question = within(row).getByLabelText("Question for another team");
    question.focus();
    fireEvent.change(question, { target: { value: "Who owns refunds?" } });
    // Before the question is saved (on blur), the next stop in the tab order is open.
    expect(pickOf("a")).toBeUndefined();
    expect(forTeam).toBeEnabled();
    expect(within(row).queryByText("Type the question first.")).toBeNull();
    fireEvent.blur(question);
    expect(pickOf("a")).toEqual({ storyId: "a", question: "Who owns refunds?" });
    fireEvent.change(forTeam, { target: { value: "Platform" } });
    expect(pickOf("a")?.questionFor).toBe("Platform");
    // Enter saves too, and clearing the question closes the select again.
    fireEvent.change(question, { target: { value: "" } });
    expect(forTeam).toBeDisabled();
    fireEvent.keyDown(question, { key: "Enter" });
    fireEvent.blur(question);
    expect(pickOf("a")).toBeUndefined();
  });

  it("says why an eighth Also needs team isn't ticked", async () => {
    const teams = ["A", "B", "C", "D", "E", "F", "G", "H"];
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ teams, picks: [{ storyId: "a", also: teams.slice(0, 7) }] }),
      ],
    });
    renderPage();
    const row = await teamRow();
    fireEvent.click(within(row).getByRole("checkbox", { name: "H" }));
    expect(within(row).getByRole("checkbox", { name: "H" })).not.toBeChecked();
    expect(within(row).getByRole("alert")).toHaveTextContent(
      "Tick 7 teams at most under Also needs."
    );
    expect(pickOf("a")?.also).toEqual(teams.slice(0, 7));
  });

  it("shows each story's likely team as a chip in the lists", async () => {
    useWorkspaceStore.setState({
      stories: [
        ...STORIES,
        story("r", "Ready story", {
          points: 2,
          readiness: { checked: ["c1"], ready: true, updatedAt: AT },
        }),
      ],
      multiTeamRefinements: [
        session({
          picks: [
            { storyId: "b", team: "Platform" },
            { storyId: "r", team: "Payments" },
          ],
        }),
      ],
    });
    renderPage();
    const queue = screen.getByRole("list", { name: "Stories to refine" });
    const rowB = within(queue).getByText("Platform upgrade for the build agents").closest("li")!;
    expect(rowB).toHaveTextContent("Likely team: Platform");
    const rowA = within(queue).getByText("Refund a card payment").closest("li")!;
    expect(rowA).not.toHaveTextContent("Likely team");
    const ready = screen.getByRole("list", { name: "Ready stories" });
    expect(within(ready).getByText("Payments")).toBeInTheDocument();
  });

  it("shows no Team row and no chips without a session", () => {
    useWorkspaceStore.setState({ multiTeamRefinements: [] });
    renderPage();
    expect(screen.queryByRole("region", { name: /^Team for / })).toBeNull();
    expect(screen.queryByText(/Likely team/)).toBeNull();
    expect(screen.queryByText("Refining with several teams")).toBeNull();
  });
});

describe("the summary and the Dependency Map", () => {
  it("counts each team's stories and what's left, and lists the questions", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({
          picks: [
            {
              storyId: "a",
              team: "Payments",
              question: "Who owns refunds?",
              questionFor: "Platform",
            },
            { storyId: "b", team: "Payments" },
          ],
        }),
      ],
    });
    renderPage();
    const byTeam = await screen.findByRole("list", { name: "Stories by likely team" });
    expect(
      within(byTeam)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["Payments: 2 stories (0 ready, 1 unsized)", "Platform: no stories yet"]);
    expect(screen.getByText("Needs more than one team: 0")).toBeInTheDocument();
    expect(screen.getByText("Not decided: 1")).toBeInTheDocument();
    const questions = screen.getByRole("heading", {
      name: "Questions for other teams",
    }).parentElement!;
    expect(within(questions).getByRole("listitem")).toHaveTextContent(
      "Refund a card payment (for Platform): Who owns refunds?"
    );
  });

  it("sends a story that needs several teams as a dependency its likely team owns, with no dependsOn", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({
          picks: [
            {
              storyId: "a",
              team: "Payments",
              also: ["Platform"],
              question: "Can you run contract tests?",
              questionFor: "Platform",
            },
          ],
        }),
      ],
    });
    renderPage();
    const send = await screen.findByRole("button", { name: /^Send to… Refund a card payment/ });
    fireEvent.pointerDown(send, { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Dependency" }));
    const map = (ws().dependencyMaps ?? []).find((d) => d.id === "dependency-map:current")!;
    expect(map.nodes).toEqual([
      {
        id: expect.any(String),
        label: "Refund a card payment",
        team: "Payments",
        description: "Also needs: Platform.\nQuestion for Platform: Can you run contract tests?",
        sourceRef: { tool: "refinement", id: "a", doc: "mtref_open" },
      },
    ]);
    expect(map.edges).toEqual([]);
    expect(pickOf("a")?.sentTo).toEqual([
      { route: "dependency", targetId: map.nodes[0].id, at: expect.any(String) },
    ]);
    expect(logged("dependency_sent")).toEqual([{ route: "dependency" }]);
    // Undo takes the node and the link back.
    lastUndo().undo();
    expect((ws().dependencyMaps ?? [])[0].nodes).toEqual([]);
    expect(pickOf("a")?.sentTo).toBeUndefined();
  });

  it("sends again a dependency deleted on the map, logging the send once, its Undo not at all", async () => {
    const dead = { route: "dependency" as const, targetId: "node_gone", at: AT };
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({
          picks: [{ storyId: "a", team: "Payments", also: ["Platform"], sentTo: [dead] }],
        }),
      ],
    });
    renderPage();
    const send = await screen.findByRole("button", { name: /^Send to… Refund a card payment/ });
    fireEvent.pointerDown(send, { button: 0, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Dependency" }));
    const node = (ws().dependencyMaps ?? [])[0].nodes[0];
    expect(pickOf("a")?.sentTo).toEqual([
      { route: "dependency", targetId: node.id, at: expect.any(String) },
    ]);
    expect(logged("dependency_sent")).toEqual([{ route: "dependency" }]);
    // Undo puts the dead link back: that's no send.
    lastUndo().undo();
    expect(pickOf("a")?.sentTo).toEqual([dead]);
    expect(logged("dependency_sent")).toEqual([{ route: "dependency" }]);
  });

  it("says why a story with no likely team can't be sent", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ picks: [{ storyId: "a", also: ["Payments", "Platform"] }] }),
      ],
    });
    renderPage();
    const send = await screen.findByRole("button", { name: /^Send to… Refund a card payment/ });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription(DEPENDENCY_NO_TEAM_REASON);
  });

  it("ends the session with Undo, then lists it read only with its Markdown and a bin with Undo", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [session({ picks: [{ storyId: "a", team: "Payments" }] })],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "End session" }));
    expect(stored()).toMatchObject({ status: "closed" });
    expect(logged("session_ended")).toEqual([{ teams: 2, picked: 1 }]);
    lastUndo().undo();
    expect(stored()?.status).toBe("open");
    fireEvent.click(await screen.findByRole("button", { name: "End session" }));
    const bin = await screen.findByRole("button", { name: "Delete Joint refinement" });
    expect(
      exported.all.some(
        (e) => e.context === "Joint refinement" && e.markdown.startsWith("# Joint refinement")
      )
    ).toBe(true);
    // The button is back for the next session.
    expect(screen.getByRole("button", { name: "Refine with several teams" })).toBeInTheDocument();
    fireEvent.click(bin);
    expect(sessions()).toEqual([]);
    expect(logged("session_removed")).toEqual([{ teams: 2 }]);
    // The list went with its last session: focus lands on the button that starts the next.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Refine with several teams" })
      )
    );
    lastUndo().undo();
    expect(stored()?.status).toBe("closed");
  });

  it("stores an older session still marked open as closed when the open one ends", async () => {
    // Started on another device before the two synced: it already reads as an earlier one.
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_older", title: "Older session", updatedAt: AT }),
        session({ createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z" }),
      ],
    });
    renderPage();
    expect(await screen.findByRole("button", { name: "Delete Older session" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "End session" }));
    expect(stored("mtref_older")).toMatchObject({ status: "closed", closedAt: AT });
    expect(stored()).toMatchObject({ status: "closed" });
    // Nothing comes back open: both are earlier sessions now.
    await waitFor(() => expect(screen.queryByText("Refining with several teams")).toBeNull());
    expect(screen.getByRole("button", { name: "Delete Joint refinement" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Older session" })).toBeInTheDocument();
    // Undo opens again only the session End closed.
    lastUndo().undo();
    expect(stored()?.status).toBe("open");
    expect(stored("mtref_older")?.status).toBe("closed");
  });

  it("names earlier sessions that share a title apart, in their rows, bins and exports", async () => {
    const title = "Refinement 1 Dec 2026";
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_1", title, status: "closed", closedAt: AT }),
        session({
          id: "mtref_2",
          title,
          teams: ["Payments", "Data"],
          status: "closed",
          createdAt: "2026-11-30T11:00:00.000Z",
          closedAt: "2026-11-30T12:00:00.000Z",
        }),
      ],
    });
    renderPage();
    expect(await screen.findByRole("button", { name: `Delete ${title} (1)` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Delete ${title} (2)` })).toBeInTheDocument();
    expect(screen.getByText(`${title} (2)`)).toBeInTheDocument();
    expect(
      exported.all
        .filter((e) => e.context)
        .slice(-2)
        .map((e) => e.context)
    ).toEqual([`${title} (2)`, `${title} (1)`]);
    // Each bin deletes its own.
    fireEvent.click(screen.getByRole("button", { name: `Delete ${title} (2)` }));
    expect(sessions().map((s) => s.id)).toEqual(["mtref_1"]);
  });

  it("puts the open session in the page's Markdown", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [session({ picks: [{ storyId: "a", team: "Payments" }] })],
    });
    renderPage();
    await screen.findByText("Refining with several teams");
    const markdown = exported.all.filter((e) => !e.context).at(-1)!.markdown;
    expect(markdown).toContain("## Multi-team session");
    expect(markdown).toContain("### Payments (1)");
    expect(markdown).toContain("### Not decided (2)");
  });
});

describe("?session= links", () => {
  it("opens an earlier session in the list and drops the link", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_old", title: "Last quarter", status: "closed", closedAt: AT }),
      ],
    });
    window.history.replaceState(null, "", "/refinement?session=mtref_old");
    renderPage();
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Last quarter"));
    expect((document.activeElement?.closest("details") as HTMLDetailsElement).open).toBe(true);
    expect(window.location.search).toBe("");
  });

  it("focuses the open session's summary", async () => {
    useWorkspaceStore.setState({ multiTeamRefinements: [session()] });
    window.history.replaceState(null, "", "/refinement?session=mtref_open");
    renderPage();
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Refining with several teams")
    );
  });

  it("says so when the session is gone", async () => {
    window.history.replaceState(null, "", "/refinement?session=mtref_gone");
    renderPage();
    expect(
      await screen.findByText("The refinement session that link opens isn’t here any more.")
    ).toBeInTheDocument();
  });
});

describe("the example", () => {
  it("loads a session beside the example stories, sends nothing, and Clear example has Undo", async () => {
    useWorkspaceStore.setState({ stories: [] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    const { exampleSession, exampleStories } = useRefinementStore.getState();
    expect(exampleSession?.id).toMatch(/^example-/);
    expect(exampleSession?.teams).toEqual(["Cards", "Payments and transfers", "Mobile app"]);
    expect(exampleSession?.picks.every((p) => exampleStories.some((s) => s.id === p.storyId))).toBe(
      true
    );
    expect(exampleSession?.picks.some((p) => p.question)).toBe(true);
    // Nothing of it reaches the workspace or the history.
    expect(sessions()).toEqual([]);
    expect(await screen.findByText("Refining with several teams")).toBeInTheDocument();
    expect(await teamRow()).toBeInTheDocument();
    // Every send is off; the reason shows once.
    const sends = screen.getAllByRole("button", { name: /^Send to…/ });
    expect(sends.length).toBeGreaterThan(1);
    for (const b of sends) expect(b).toBeDisabled();
    expect(screen.getAllByText(DEPENDENCY_EXAMPLE_REASON)).toHaveLength(1);
    // The example has no AI: suggestions come from shared words only.
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Set: Recurring transfers between own accounts: Payments and transfers",
      })
    );
    expect(
      useRefinementStore
        .getState()
        .exampleSession?.picks.find((p) => p.storyId === exampleStories[7].id)?.team
    ).toBe("Payments and transfers");
    expect(logs).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(useRefinementStore.getState()).toMatchObject({
      exampleStories: [],
      exampleSession: null,
    });
    lastUndo().undo();
    expect(useRefinementStore.getState().exampleStories).toHaveLength(exampleStories.length);
    expect(useRefinementStore.getState().exampleSession?.id).toBe(exampleSession?.id);
  });
});

describe("the example's session goes with its stories", () => {
  /** The page's own export, as last rendered. */
  const pageMarkdown = () => exported.all.filter((e) => !e.context).at(-1)?.markdown ?? "";

  it("goes when the example's last story is deleted, and comes back with its Undo", async () => {
    // The team's own stories, and one example story left beside them.
    const one = buildExample(C).filter((s) => s.title === "Split a bill with contacts");
    useRefinementStore.setState({ exampleStories: one, exampleSession: buildExampleSession(one) });
    renderPage();
    expect(await screen.findByText("Refining with several teams")).toBeInTheDocument();
    expect(pageMarkdown()).toContain("## Multi-team session");
    const queue = screen.getByRole("list", { name: "Stories to refine" });
    fireEvent.click(within(queue).getByText("Split a bill with contacts"));
    fireEvent.click(screen.getByRole("button", { name: "Delete Split a bill with contacts" }));
    expect(useRefinementStore.getState()).toMatchObject({
      exampleStories: [],
      exampleSession: null,
    });
    // No example card stays behind, and the team's notes carry no example section.
    await waitFor(() => expect(screen.queryByText("Refining with several teams")).toBeNull());
    expect(pageMarkdown()).not.toContain("Multi-team session");
    lastUndo().undo();
    expect(useRefinementStore.getState().exampleStories).toEqual(one);
    expect(useRefinementStore.getState().exampleSession?.id).toMatch(/^example-/);
    expect(await screen.findByText("Refining with several teams")).toBeInTheDocument();
  });

  it("loads a saved example session only beside saved example stories", async () => {
    const stories = buildExample(C);
    const exampleSession = buildExampleSession(stories);
    const rehydrate = async (exampleStories: unknown[]) => {
      // Cleared first: the store saves itself on every change.
      useRefinementStore.setState({ exampleStories: [], exampleSession: null });
      window.localStorage.setItem(
        "agile-toolkit:refinement",
        JSON.stringify({ state: { criteria: C, exampleStories, exampleSession }, version: 0 })
      );
      await useRefinementStore.persist.rehydrate();
      return useRefinementStore.getState().exampleSession;
    };
    expect(await rehydrate([])).toBeNull();
    expect((await rehydrate(stories))?.id).toBe(exampleSession.id);
  });

  it("shows nothing of an example session stored without its stories", async () => {
    // Left by an earlier build: the session with no example story beside it.
    useRefinementStore.setState({
      exampleStories: [],
      exampleSession: buildExampleSession(buildExample(C)),
    });
    renderPage();
    await screen.findByRole("list", { name: "Stories to refine" });
    expect(screen.queryByText("Refining with several teams")).toBeNull();
    expect(screen.queryByRole("region", { name: /^Team for / })).toBeNull();
    expect(pageMarkdown()).not.toContain("Multi-team session");
  });
});

describe("likely teams without AI", () => {
  it("suggests from shared words, sets the ones accepted with Undo, and shows no AI line while AI is off", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      multiTeamRefinements: [session()],
    });
    renderPage();
    const ask = await screen.findByRole("button", { name: "Suggest without AI" });
    // A visitor without visitor AI: nothing is sent, so the line isn't shown.
    expect(screen.queryByText(REFINEMENT_TEAMS_AI_SENDS)).toBeNull();
    fireEvent.click(ask);
    expect(
      screen.getByRole("button", { name: "Set: Refund a card payment: Payments" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set all 2" }));
    expect(pickOf("a")?.team).toBe("Payments");
    expect(pickOf("b")?.team).toBe("Platform");
    expect(pickOf("c")).toBeUndefined();
    expect(logged("teams_suggested")).toEqual([{ source: "fallback", stories: 2 }]);
    lastUndo().undo();
    expect(stored()?.picks).toEqual([]);
  });

  it("reads nothing from the team map's example rows, which never rename the team's own", async () => {
    // Team Types' example writes a "Payments" of its own onto the team map, first.
    const exampleTeam = {
      ...ORG_TEAM,
      id: "example-team-payments",
      purpose: "Chargebacks and disputes.",
      areas: [],
      ours: undefined,
    };
    useWorkspaceStore.setState({
      stories: [
        story("d", "Answer a chargeback dispute", { priorityScore: 90 }),
        story("e", "Speed up the checkout", { priorityScore: 80 }),
      ],
      orgTeams: [exampleTeam, ORG_TEAM, OTHER_ORG_TEAM],
      multiTeamRefinements: [session()],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }));
    // The team's own Payments (its area: Checkout) is read, and nothing of the example's.
    expect(
      screen.getByRole("button", { name: "Set: Speed up the checkout: Payments" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Set: Answer a chargeback dispute/ })).toBeNull();
  });

  it("says the session is full when a suggestion has no room, and turns the ask off once none fits", async () => {
    const filler = Array.from({ length: MULTI_TEAM_REFINEMENT_MAX.picks }, (_, i) =>
      story(`x${i}`, `Filler ${i}`, { priorityScore: 10 })
    );
    // A full session: x0's pick has no likely team yet, so the ask still has a story to place.
    const full = (x0Team?: string) =>
      session({
        picks: filler.map((s, i) =>
          i === 0
            ? { storyId: s.id, ...(x0Team ? { team: x0Team } : { also: ["Platform"] }) }
            : { storyId: s.id, team: "Platform" }
        ),
      });
    useWorkspaceStore.setState({
      stories: [STORIES[0], ...filler],
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      multiTeamRefinements: [full()],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }));
    fireEvent.click(screen.getByRole("button", { name: "Set: Refund a card payment: Payments" }));
    expect(pickOf("a")).toBeUndefined();
    expect(logged("teams_suggested")).toEqual([]);
    // Not "has a likely team already": the session is full.
    expect(screen.getAllByText(PICK_REFUSED.full)).toHaveLength(1);
    expect(screen.queryByText(/has a likely team already/)).toBeNull();
    // Once no story left to decide can take a pick, the button says so, once.
    act(() => useWorkspaceStore.setState({ multiTeamRefinements: [full("Payments")] }));
    expect(screen.getByRole("button", { name: "Suggest without AI" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(screen.getAllByText(PICK_REFUSED.full)).toHaveLength(1);
  });

  it("keeps a suggestion for a story that got a team meanwhile, and says why", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      multiTeamRefinements: [session()],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }));
    act(() =>
      useWorkspaceStore.setState({
        multiTeamRefinements: [session({ picks: [{ storyId: "a", team: "Platform" }] })],
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Set: Refund a card payment: Payments" }));
    expect(pickOf("a")?.team).toBe("Platform");
    expect(
      screen.getByText("Refund a card payment has a likely team already.")
    ).toBeInTheDocument();
  });
});
