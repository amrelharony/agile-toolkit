import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";

/**
 * Team Types' page: the empty state and the example (loaded, cleared with
 * Undo); the team form (its checks, names once on the map, "This is our
 * team" filled from the team list without its example members, and "Add
 * to the team" offered only there); the type board (Move to… sets the type,
 * the tray is "No type yet"); a delete that takes the team's links and load
 * checks with one Undo; links with no end day or past it; the map's table;
 * the load check through the run panel (the room's team held, the picker
 * waiting, Check load on another card and Clear example asking first and
 * ending the room, a removed team refusing the save); what to look at; the
 * review without AI (nothing added until accepted, one and all with Undo,
 * the over-cap line); ?team= and ?round=; and the export.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const undo = vi.hoisted(() => ({
  all: [] as { label: string; id?: string; apply: () => void; revert: () => void }[],
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; id?: string; apply: () => void; revert: () => void }) => {
    undo.all.push(a);
    a.apply();
  },
}));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/team-topologies",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

/** The vote kit's panel, faked: its props are read off, and its buttons drive the room. */
const kit = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
  result: null as unknown,
  undo: null as null | false | (() => void),
  ended: 0,
}));
vi.mock("@/components/collab/vote-room/vote-round-panel", () => {
  function VoteRoundPanel(props: Record<string, unknown>) {
    kit.props = props;
    const live = props.onLiveChange as (l: { minN: number; unsaved: boolean } | null) => void;
    const endRef = props.endRoomRef as { current: null | (() => Promise<void>) } | undefined;
    // The run panel's "Pass one phone round" rides in the kit's one-screen slot.
    const also = props.alsoOneScreen as { action?: ReactNode } | undefined;
    return (
      <div data-testid="vote-round-panel">
        {also?.action}
        <button
          type="button"
          onClick={() => {
            if (endRef) {
              endRef.current = async () => {
                kit.ended += 1;
                live(null);
              };
            }
            live({ minN: props.minN as number, unsaved: false });
          }}
        >
          Fake open
        </button>
        <button type="button" onClick={() => live({ minN: props.minN as number, unsaved: true })}>
          Fake reveal
        </button>
        <button
          type="button"
          onClick={() => {
            kit.undo = (props.onSave as (r: unknown) => false | (() => void))(kit.result);
          }}
        >
          Fake save
        </button>
      </div>
    );
  }
  return { VoteRoundPanel };
});

import { TeamTopologiesClient } from "@/app/(tools)/team-topologies/team-topologies-client";
import { buildExample } from "@/app/(tools)/team-topologies/example";
import { PI_STORAGE_KEY } from "@/app/(tools)/pi-planning/store";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { questionnaireIdOf } from "@/lib/assessments/counts";
import { instrument as LOAD } from "@/lib/assessments/instruments/team-load";
import { TEAM_TOPOLOGIES_ACTIONS as A } from "@/lib/history/event-actions";
import { TEAM_TYPES_AI_SENDS } from "@/lib/site/org-disclosure";
import type {
  AssessmentRound,
  OrgTeam,
  OrgTeamWatch,
  TeamInteraction,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { link, loadRound, team } from "../team-topologies/fixtures";

const ws = () => useWorkspaceStore.getState();
const teams = () => ws().orgTeams ?? [];
const links = () => ws().teamInteractions ?? [];
const rounds = () => ws().assessmentRounds ?? [];
const LOADED = { timeout: 5000 };
const lastUndo = () => undo.all[undo.all.length - 1];
const logged = (action: string) => logs.filter((l) => l.action === action);

beforeAll(async () => {
  await loadSendToMenuItems();
  await import("@/components/collab/vote-room/vote-round-panel");
  await import("@/components/assessments/run-panel");
  await import("@/components/assessments/summary-panel");
  await import("@/app/(tools)/team-topologies/components/team-map");
  await import("@/app/(tools)/team-topologies/review-panel");
  await import("@/app/(tools)/team-topologies/import-teams-dialog");
});

/** A revealed result of the load check: every statement answered at point `i` by `ballots`. */
function resultOf(ballots: number, i: number): VoteRoundResult {
  return {
    roundId: "r1",
    tool: "team-topologies",
    questionnaireId: questionnaireIdOf(LOAD),
    title: "Load",
    scale: LOAD.scale,
    closedAt: "2026-11-30T10:00:00.000Z",
    minN: 3,
    ballots,
    source: "live",
    questions: LOAD.items.map((item) => {
      const d = [0, 0, 0, 0, 0];
      d[i] = ballots;
      return { id: item.id, text: item.text, responses: ballots, distribution: d };
    }),
  } as VoteRoundResult;
}

const seed = (o: {
  teams?: OrgTeam[];
  links?: TeamInteraction[];
  rounds?: AssessmentRound[];
  members?: { id: string; name: string }[];
}) =>
  useWorkspaceStore.setState({
    orgTeams: o.teams ?? [],
    teamInteractions: o.links ?? [],
    assessmentRounds: o.rounds ?? [],
    teamMembers: o.members ?? [],
  });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <TeamTopologiesClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

function stubResizeObserver() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
}

/** Pick a team in "Which team?", then wait for the run panel. */
async function pickTeam(name: string) {
  const picker = await screen.findByRole("combobox", { name: "Which team?" });
  const option = within(picker).getByRole("option", { name });
  fireEvent.change(picker, { target: { value: (option as HTMLOptionElement).value } });
  await screen.findByTestId("vote-round-panel", {}, LOADED);
}

const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
  stubResizeObserver();
  // The setup file's stub goes with unstubAllGlobals after each test; the board needs it back.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  undo.all = [];
  logs.length = 0;
  exported.markdown = "";
  kit.props = null;
  kit.result = null;
  kit.undo = null;
  kit.ended = 0;
  toastSpy.mockClear();
  toastSpy.error.mockClear();
  window.history.replaceState(null, "", "/team-topologies");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  seed({});
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Team Types: the empty state and the example", () => {
  it("starts empty, naming the buttons", () => {
    renderPage();
    expect(
      screen.getByText(
        "No teams on the map yet. Press Add a team or Add teams from other tools, or load an example."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a team" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add teams from other tools" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load an example" })).toBeInTheDocument();
  });

  it("loads the example on the board and clears teams, links and load checks with one Undo", async () => {
    // Another tool's round in the shared collection stays put.
    const other = { ...loadRound(exampleId("other"), "x"), toolId: "team-assessments" as const };
    seed({ rounds: [other] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(teams()).toHaveLength(5));
    expect(links()).toHaveLength(4);
    expect(rounds()).toHaveLength(4);
    expect(await screen.findByRole("button", { name: "Move to…: Payments" })).toBeInTheDocument();
    // The example team's check shows, but runs on no example team.
    expect(
      await screen.findByText(
        "Example teams can't run a load check. Add your own team to check its load."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(teams()).toEqual([]);
    expect(links()).toEqual([]);
    expect(rounds()).toEqual([other]);
    expect(lastUndo()).toMatchObject({
      label: "Cleared the example",
      id: "team-topologies-example-cleared",
    });
    act(() => lastUndo().revert());
    expect(teams()).toHaveLength(5);
    expect(rounds()).toHaveLength(4);
  });
});

describe("Team Types: the team form", () => {
  it("goes to the form on Edit and Add a team, and back to the button that opened it on Cancel", async () => {
    seed({ teams: [team("a", "Payments")] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    await waitFor(() => expect(document.activeElement?.id).toBe("tt-form-heading"));
    expect(document.activeElement).toHaveTextContent("Edit Payments");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit Payments" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Add a team" }));
    await waitFor(() => expect(document.activeElement?.id).toBe("tt-form-heading"));
    expect(document.activeElement).toHaveTextContent("Add a team");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add a team" })).toHaveFocus());
  });

  it("keeps the keyboard's place when an area is removed", async () => {
    const area = (id: string, name: string) => ({ id, name, complexity: "simple" as const });
    seed({ teams: [team("a", "Payments", { areas: [area("1", "Cards"), area("2", "Refunds")] })] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    await waitFor(() => expect(document.activeElement?.id).toBe("tt-form-heading"));
    const remove = (name: string) => {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    remove("Remove area 1: Cards");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove area 1: Refunds" })).toHaveFocus()
    );
    remove("Remove area 1: Refunds");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add an area" })).toHaveFocus());
  });

  it("closes a form open on an example team when Clear example removes it", async () => {
    const ex = buildExample(todayLocalISO());
    seed({ teams: [...ex.teams, team("m", "Mobile")], links: ex.links });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    expect(screen.getByRole("button", { name: "Save team" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(teams().map((t) => t.id)).toEqual(["m"]);
    expect(screen.queryByRole("button", { name: "Save team" })).toBeNull();
    // A form on one of the person's own teams stays open.
    act(() => lastUndo().revert());
    fireEvent.click(await screen.findByRole("button", { name: "Edit Mobile" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(teams().map((t) => t.id)).toEqual(["m"]);
    expect(screen.getByRole("button", { name: "Save team" })).toBeInTheDocument();
  });

  it("asks for a name, refuses one on the map, and adds a team", async () => {
    seed({ teams: [team("a", "Payments")] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add a team" }));
    fireEvent.click(screen.getByRole("button", { name: "Add team" }));
    expect(await screen.findByText("Give the team a name.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Name/ }), {
      target: { value: "payments" },
    });
    expect(
      await screen.findByText("Payments is already on the team map. Give this team another name.")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Name/ }), { target: { value: "Data" } });
    fireEvent.click(screen.getByRole("radio", { name: /Platform/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add team" }));
    await waitFor(() => expect(teams()).toHaveLength(2));
    expect(teams()[1]).toMatchObject({ name: "Data", type: "platform" });
    expect(logged(A.TEAM_ADDED)).toEqual([{ action: A.TEAM_ADDED, payload: { type: "platform" } }]);
  });

  it("fills our team from the team list without example members, and offers Add to the team only there", async () => {
    seed({
      members: [
        { id: "m1", name: "Sam" },
        { id: exampleId("m2"), name: "Example Eve" },
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add a team" }));
    const people = screen.getByRole("combobox", { name: "People" });
    fireEvent.change(people, { target: { value: "Zed" } });
    expect(await screen.findByText(/isn’t on the team/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to the team" })).toBeNull();
    fireEvent.change(people, { target: { value: "" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "This is our team" }));
    expect(screen.getByRole("button", { name: "Remove Sam" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Example Eve" })).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "People" }), {
      target: { value: "Zed" },
    });
    expect(await screen.findByRole("button", { name: "Add to the team" })).toBeInTheDocument();
  });
});

describe("Team Types: the type board", () => {
  it("puts a team without a type in No type yet, and Move to… sets its type", async () => {
    seed({ teams: [team("a", "Payments")] });
    renderPage();
    openMenu("Move to…: Payments");
    expect(screen.getByRole("menuitem", { name: "No type yet (here now)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Platform" }));
    await waitFor(() => expect(teams()[0].type).toBe("platform"));
    expect(logged(A.TYPE_SET)).toEqual([{ action: A.TYPE_SET, payload: { type: "platform" } }]);
  });

  it("deletes a team with its links and load checks under one Undo", async () => {
    seed({
      teams: [team("a", "Payments"), team("b", "Data"), team("c", "Ops")],
      links: [link("l1", "a", "b"), link("l2", "b", "c")],
      rounds: [loadRound("r1", "a"), loadRound("r2", "a"), loadRound("r3", "b")],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete Payments" }));
    expect(teams().map((t) => t.id)).toEqual(["b", "c"]);
    expect(links().map((l) => l.id)).toEqual(["l2"]);
    expect(rounds().map((r) => r.id)).toEqual(["r3"]);
    expect(lastUndo()).toMatchObject({
      label: "Deleted Payments, 1 link and 2 load checks",
      id: "team-topologies-team-removed",
    });
    expect(logged(A.TEAM_REMOVED)[0].payload).toEqual({ links: 1, rounds: 2 });
    act(() => lastUndo().revert());
    expect(teams()).toHaveLength(3);
    expect(links()).toHaveLength(2);
    expect(rounds()).toHaveLength(3);
  });
});

describe("Team Types: how teams work together and the map", () => {
  it("adds a facilitation with no end day, shows it overdue, ends it and deletes it with Undo", async () => {
    seed({ teams: [team("a", "Enablement", { type: "enabling" }), team("b", "Checkout")] });
    renderPage();
    fireEvent.change(screen.getByRole("combobox", { name: /From:/ }), { target: { value: "a" } });
    fireEvent.change(screen.getByRole("combobox", { name: /To:/ }), { target: { value: "b" } });
    fireEvent.click(screen.getByRole("radio", { name: "Facilitating" }));
    expect(screen.getByText("When should this end?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    await waitFor(() => expect(links()).toHaveLength(1));
    expect(links()[0]).toMatchObject({
      from: "a",
      to: "b",
      mode: "facilitating",
      status: "active",
    });
    expect(logged(A.INTERACTION_SET)[0].payload).toEqual({ mode: "facilitating", created: true });
    expect(await screen.findByText("Active · no end day")).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Enablement is facilitating Checkout with no end day. Agree when it should end."
      )
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "End: Enablement → Checkout, facilitating" })
    );
    expect(links()[0].status).toBe("ended");
    fireEvent.click(
      screen.getByRole("button", { name: "Delete: Enablement → Checkout, facilitating (ended)" })
    );
    expect(links()).toEqual([]);
    expect(lastUndo().id).toBe("team-topologies-link-removed");
    act(() => lastUndo().revert());
    expect(links()).toHaveLength(1);
  });

  it("goes to the form on a link's Edit: it opens above the list", async () => {
    seed({
      teams: [team("a", "Enablement", { type: "enabling" }), team("b", "Checkout")],
      links: [link("l", "a", "b")],
    });
    renderPage();
    const edit = screen.getByRole("button", { name: "Edit: Enablement → Checkout, as a service" });
    edit.focus();
    fireEvent.click(edit);
    await waitFor(() => expect(screen.getByRole("combobox", { name: /From:/ })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Save link" })).toBeInTheDocument();
  });

  it("keeps focus on the link after Add link, End, Save link and Cancel", async () => {
    seed({ teams: [team("a", "Enablement", { type: "enabling" }), team("b", "Checkout")] });
    renderPage();
    fireEvent.change(screen.getByRole("combobox", { name: /From:/ }), { target: { value: "a" } });
    fireEvent.change(screen.getByRole("combobox", { name: /To:/ }), { target: { value: "b" } });
    const add = screen.getByRole("button", { name: "Add link" });
    add.focus();
    fireEvent.click(add);
    await waitFor(() => expect(links()).toHaveLength(1));
    const rowId = `tt-link-${links()[0].id}`;
    await waitFor(() => expect(document.activeElement?.id).toBe(rowId));

    const edit = screen.getByRole("button", { name: "Edit: Enablement → Checkout, as a service" });
    edit.focus();
    fireEvent.click(edit);
    const cancel = screen.getByRole("button", { name: "Cancel" });
    cancel.focus();
    fireEvent.click(cancel);
    await waitFor(() => expect(edit).toHaveFocus());

    fireEvent.click(edit);
    const save = screen.getByRole("button", { name: "Save link" });
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(document.activeElement?.id).toBe(rowId));

    const end = screen.getByRole("button", { name: "End: Enablement → Checkout, as a service" });
    end.focus();
    fireEvent.click(end);
    expect(links()[0].status).toBe("ended");
    await waitFor(() => expect(document.activeElement?.id).toBe(rowId));
  });

  it("refuses a link between an example team and an own one, and Clear example takes any such link with Undo", async () => {
    const ex = buildExample(todayLocalISO());
    const cloud = ex.teams.find((t) => t.name === "Cloud Platform") as OrgTeam;
    // One stored before the page refused them, or synced in from elsewhere.
    const mixed = link("tint_mixed", cloud.id, "m");
    seed({ teams: [...ex.teams, team("m", "Mobile")], links: [...ex.links, mixed] });
    renderPage();
    fireEvent.change(screen.getByRole("combobox", { name: /From:/ }), {
      target: { value: cloud.id },
    });
    fireEvent.change(screen.getByRole("combobox", { name: /To:/ }), { target: { value: "m" } });
    fireEvent.click(screen.getByRole("radio", { name: "Facilitating" }));
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    expect(
      await screen.findByText("Example teams can't be linked to your own teams.")
    ).toBeInTheDocument();
    expect(links()).toHaveLength(ex.links.length + 1);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(teams().map((t) => t.id)).toEqual(["m"]);
    expect(links()).toEqual([]);
    act(() => lastUndo().revert());
    expect(links().map((l) => l.id)).toContain("tint_mixed");
    expect(links()).toHaveLength(ex.links.length + 1);
  });

  it("gives the map a table: From, Mode, To, Until, Status", async () => {
    seed({
      teams: [
        team("a", "Cloud", { type: "platform" }),
        team("b", "Checkout", { type: "stream-aligned" }),
      ],
      links: [link("l", "a", "b")],
    });
    renderPage();
    const figure = await screen.findByRole("figure", { name: "Team map" }, LOADED);
    fireEvent.click(within(figure).getByRole("button", { name: "View as table" }));
    const table = within(figure).getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((c) => c.textContent)
    ).toEqual(["From", "Mode", "To", "Until", "Status"]);
    expect(within(table).getByText("As a service")).toBeInTheDocument();
  });
});

describe("Team Types: the map on a phone", () => {
  it("lays the map out two boxes a row below sm, so its text isn't scaled down", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 639px)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    seed({
      teams: [
        team("a", "Cloud", { type: "platform" }),
        team("b", "Checkout", { type: "stream-aligned" }),
      ],
    });
    renderPage();
    const figure = await screen.findByRole("figure", { name: "Team map" }, LOADED);
    expect(figure.querySelector("svg")?.getAttribute("viewBox")).toMatch(/^0 0 320 /);
  });
});

describe("Team Types: checking a team's load", () => {
  it("files a live round under the team it started with; the picker waits and another card's Check load asks first", async () => {
    seed({
      teams: [team("a", "Ops", { type: "platform" }), team("b", "Data", { type: "platform" })],
    });
    renderPage();
    await pickTeam("Ops");
    expect(kit.props?.tool).toBe("team-topologies");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    expect(screen.getByRole("combobox", { name: "Which team?" })).toBeDisabled();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check load: Data" }));
    const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    kit.result = resultOf(4, 3);
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    await waitFor(() => expect(rounds()).toHaveLength(1));
    expect(rounds()[0]).toMatchObject({
      subject: "a",
      name: "Ops load check",
      toolId: "team-topologies",
      source: "room",
      responses: 4,
      date: todayLocalISO(),
    });
    expect(logged(A.LOAD_RECORDED)[0].payload).toEqual({ source: "room", responses: 4 });
    expect(kit.ended).toBe(0);
  });

  it("asks to close a phone round in its own words: nothing is broadcast, so no phones are promised", async () => {
    seed({
      teams: [team("a", "Ops", { type: "platform" }), team("b", "Data", { type: "platform" })],
    });
    renderPage();
    await pickTeam("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    const round = screen.getByTestId("pass-device-round");
    for (const group of within(round).getAllByRole("radiogroup")) {
      fireEvent.click(within(group).getByRole("radio", { name: "Rarely" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Done, hide my answers" }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Which team?" })).toBeDisabled()
    );
    fireEvent.click(screen.getByRole("button", { name: "Check load: Data" }));
    const dialog = await screen.findByRole("dialog", { name: "Close the phone round?" });
    expect(
      within(dialog).getByText(
        "The phone round closes, and any answers it holds that aren't saved are dropped."
      )
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/phones hear/)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close the round" }));
    await waitFor(() =>
      expect(
        (screen.getByRole("combobox", { name: "Which team?" }) as HTMLSelectElement).value
      ).toBe("b")
    );
    expect(screen.getByRole("combobox", { name: "Which team?" })).not.toBeDisabled();
  });

  it("refuses the save when the round's team was removed meanwhile", async () => {
    seed({ teams: [team("a", "Ops", { type: "platform" }), team("b", "Data")] });
    renderPage();
    await pickTeam("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    // Removed elsewhere (another tab, Amr) while the room is open.
    act(() => useWorkspaceStore.setState({ orgTeams: [team("b", "Data")] }));
    kit.result = resultOf(4, 3);
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(kit.undo).toBe(false);
    expect(rounds()).toEqual([]);
    expect(toastSpy.error).toHaveBeenCalledWith(
      "That team was removed, so the result wasn't saved."
    );
  });

  it("asks before Clear example ends a live round, then sends the end", async () => {
    const ex = buildExample(todayLocalISO());
    seed({ teams: [...ex.teams, team("a", "Ops", { type: "platform" })], links: ex.links });
    renderPage();
    await pickTeam("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(teams()).toHaveLength(6);
    const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "End the round" }));
    await waitFor(() => expect(teams().map((t) => t.id)).toEqual(["a"]));
    expect(kit.ended).toBe(1);
    expect(screen.getByRole("combobox", { name: "Which team?" })).not.toBeDisabled();
  });

  it("shows a team's latest check through the engine, with the tips and its checks to delete with Undo", async () => {
    seed({
      teams: [team("a", "Ops", { type: "platform" })],
      rounds: [
        loadRound("r1", "a", { date: "2026-10-01", answer: 2 }),
        loadRound("r2", "a", {
          date: "2026-11-01",
          answers: { scope: 4, waiting: 4, focus: 3, friction: 2 },
        }),
      ],
    });
    renderPage();
    await pickTeam("Ops");
    const results = await screen.findByTestId("tt-load-results", {}, LOADED);
    expect(within(results).getByText("Overall: 3.25 of 5 (Stretched)")).toBeInTheDocument();
    expect(within(results).getByText(/our own guide, not a standard/)).toBeInTheDocument();
    expect(within(results).getByText(/Plan moving an area to another team/)).toBeInTheDocument();
    expect(within(results).getByRole("link", { name: "Open Reteaming" })).toHaveAttribute(
      "href",
      "/reteaming"
    );
    expect(
      await within(results).findByRole("button", { name: "Suggest without AI" }, LOADED)
    ).toBeInTheDocument();
    // Show takes its own button away: focus moves to the shown check's heading.
    const show = screen.getByRole("button", { name: "Show Load check, 1 Oct 2026" });
    show.focus();
    fireEvent.click(show);
    await waitFor(() => expect(document.activeElement?.id).toBe("tt-load-shown"));
    expect(document.activeElement).toHaveTextContent("Load check · 1 Oct 2026");
    fireEvent.click(screen.getByRole("button", { name: "Show Load check, 1 Nov 2026" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Load check, 1 Nov 2026" }));
    expect(rounds().map((r) => r.id)).toEqual(["r1"]);
    expect(lastUndo().id).toBe("team-topologies-load-removed");
    expect(logged(A.LOAD_REMOVED)[0].payload).toEqual({ source: "count" });
  });
});

describe("Team Types: what to look at and the review", () => {
  it("lists the map's own checks, each with Show", async () => {
    seed({ teams: [team("a", "Alpha"), team("b", "Beta", { type: "platform" })] });
    renderPage();
    const gaps = await screen.findByTestId("tt-gaps");
    expect(
      within(gaps).getByText("Alpha has no type yet. Place it with Move to….")
    ).toBeInTheDocument();
    expect(
      within(gaps).getByRole("button", {
        name: "Show Alpha: Alpha has no type yet. Place it with Move to….",
      })
    ).toBeInTheDocument();
  });

  it("reviews without AI: nothing is added until accepted, then one and all with Undo", async () => {
    seed({
      teams: [
        team("a", "Alpha"),
        team("b", "Beta", { type: "stream-aligned" }),
        team("c", "Gamma", { type: "enabling", size: 2 }),
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    expect(screen.queryByText(TEAM_TYPES_AI_SENDS)).toBeNull();
    expect(await screen.findByRole("region", { name: "Notes to look at" })).toBeInTheDocument();
    expect(teams().every((t) => !t.watch)).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Add: Alpha has no type yet. Place it with Move to…." })
    );
    await waitFor(() => expect(teams().some((t) => (t.watch?.length ?? 0) === 1)).toBe(true));
    expect(lastUndo().id).toBe("team-topologies-notes-added");
    expect(logged(A.NOTES_ACCEPTED)[0].payload).toEqual({ source: "rules", count: 1 });
    fireEvent.click(screen.getByRole("button", { name: /^Add all \d+$/ }));
    await waitFor(() => expect(logged(A.NOTES_ACCEPTED)).toHaveLength(2));
    const kept = teams().flatMap((t) => t.watch ?? []);
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.every((w) => w.from === "rules")).toBe(true);
    expect(await screen.findByText("Kept to look at")).toBeInTheDocument();
  });

  it("offers only new notes on a second review, and never adds a kept note twice", async () => {
    seed({ teams: [team("a", "Alpha"), team("b", "Beta", { type: "platform" })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    await screen.findByRole("region", { name: "Notes to look at" });
    fireEvent.click(screen.getByRole("button", { name: /^Add all \d+$/ }));
    await waitFor(() => expect(logged(A.NOTES_ACCEPTED)).toHaveLength(1));
    const kept = teams().flatMap((t) => t.watch ?? []).length;
    const undos = undo.all.length;
    fireEvent.click(screen.getByRole("button", { name: "Review without AI" }));
    expect(await screen.findByText("Nothing new to look at.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Notes to look at" })).toBeNull();
    expect(undo.all).toHaveLength(undos);
    expect(teams().flatMap((t) => t.watch ?? [])).toHaveLength(kept);
  });

  it("adds nothing, and says nothing, for a note the team kept since it was suggested", async () => {
    seed({ teams: [team("a", "Alpha"), team("b", "Beta", { type: "platform" })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    await screen.findByRole("region", { name: "Notes to look at" });
    const text = "Alpha has no type yet. Place it with Move to….";
    // Kept meanwhile, in another tab or by Amr.
    act(() =>
      useWorkspaceStore.setState({
        orgTeams: [
          team("a", "Alpha", {
            watch: [{ id: "w1", text, addedAt: "2026-11-01T00:00:00.000Z", from: "ai" }],
          }),
          team("b", "Beta", { type: "platform" }),
        ],
      })
    );
    fireEvent.click(screen.getByRole("button", { name: `Add: ${text}` }));
    await waitFor(() => expect(screen.queryByRole("button", { name: `Add: ${text}` })).toBeNull());
    expect(undo.all).toEqual([]);
    expect(logged(A.NOTES_ACCEPTED)).toEqual([]);
    expect(teams()[0].watch).toHaveLength(1);
  });

  it("keeps a note that doesn't fit a full list, and says how many", async () => {
    const full = Array.from({ length: 10 }, (_, i) => ({
      id: `w${i}`,
      text: `Old note ${i}`,
      addedAt: "2026-11-01T00:00:00.000Z",
      from: "ai" as const,
    }));
    seed({ teams: [team("a", "Alpha", { watch: full }), team("b", "Beta", { type: "platform" })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    await screen.findByRole("region", { name: "Notes to look at" });
    fireEvent.click(screen.getByRole("button", { name: /^Add all \d+$/ }));
    expect(
      await screen.findByText(
        /didn't fit: a team keeps 10 notes to look at\. Remove some from that team first\./
      )
    ).toBeInTheDocument();
    expect(teams()[0].watch).toHaveLength(10);
  });
});

describe("Team Types: Undo on a note", () => {
  const text = "Payments has no type yet. Place it with Move to….";
  const note = (id: string, over: Partial<OrgTeamWatch> = {}): OrgTeamWatch => ({
    id,
    text: `Note ${id}`,
    addedAt: "2026-11-01T00:00:00.000Z",
    from: "rules",
    ...over,
  });

  it("of an accepted note takes out only the note: the type set since stays", async () => {
    seed({
      teams: [
        team("a", "Payments", { watch: [note("w1")] }),
        team("b", "Data", { type: "platform" }),
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    fireEvent.click(await screen.findByRole("button", { name: `Add: ${text}` }));
    await waitFor(() => expect(teams()[0].watch?.map((w) => w.text)).toEqual(["Note w1", text]));
    // What the note asks for.
    openMenu("Move to…: Payments");
    fireEvent.click(screen.getByRole("menuitem", { name: "Platform" }));
    await waitFor(() => expect(teams()[0].type).toBe("platform"));
    act(() => lastUndo().revert());
    expect(teams()[0]).toMatchObject({ type: "platform", watch: [note("w1")] });
  });

  it("of a removed note puts only the note back, in its place, on the team as it is now", async () => {
    seed({ teams: [team("a", "Payments", { watch: [note("w1"), note("w2")] })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Remove from Payments: Note w1" }));
    expect(teams()[0].watch?.map((w) => w.id)).toEqual(["w2"]);
    const { revert } = lastUndo();
    act(() => ws().upsertOrgTeam({ ...teams()[0], name: "Payments and refunds" }));
    act(() => revert());
    expect(teams()[0]).toMatchObject({
      name: "Payments and refunds",
      watch: [note("w1"), note("w2")],
    });
    // Back already: nothing twice.
    act(() => revert());
    expect(teams()[0].watch).toHaveLength(2);
  });

  it("of a removed note says so when the list has filled up since", async () => {
    const full = Array.from({ length: 10 }, (_, i) => note(`w${i}`));
    seed({ teams: [team("a", "Payments", { watch: full })] });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Remove from Payments: Note w0" }));
    act(() => ws().upsertOrgTeam({ ...teams()[0], watch: [...full.slice(1), note("new")] }));
    act(() => lastUndo().revert());
    expect(teams()[0].watch?.map((w) => w.id)).toEqual([...full.slice(1).map((w) => w.id), "new"]);
    expect(toastSpy.error).toHaveBeenCalledWith(
      "Payments already keeps 10 notes to look at, so this one wasn't put back."
    );
  });
});

describe("Team Types: links and the export", () => {
  it("opens a ?round= link on its team, with that round shown", async () => {
    seed({
      teams: [team("a", "Ops", { type: "platform" }), team("b", "Data", { type: "platform" })],
      rounds: [
        loadRound("r1", "b", { date: "2026-10-01", answer: 2 }),
        loadRound("r2", "b", { date: "2026-11-01", answer: 4 }),
      ],
    });
    window.history.replaceState(null, "", "/team-topologies?round=r1");
    renderPage();
    const results = await screen.findByTestId("tt-load-results", {}, LOADED);
    expect(within(results).getByText("Load check · 1 Oct 2026")).toBeInTheDocument();
    expect((screen.getByRole("combobox", { name: "Which team?" }) as HTMLSelectElement).value).toBe(
      "b"
    );
    expect(window.location.search).toBe("");
  });

  it("drops a ?team= link once read", async () => {
    seed({ teams: [team("a", "Ops")] });
    window.history.replaceState(null, "", "/team-topologies?team=a");
    renderPage();
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("exports the map as Markdown", async () => {
    const ex = buildExample("2026-12-01");
    seed({ teams: ex.teams, links: ex.links, rounds: ex.rounds });
    renderPage();
    await waitFor(() => expect(exported.markdown).toContain("## Load checks"), LOADED);
    expect(exported.markdown).toMatch(/^# Team Types/);
    expect(exported.markdown).toContain("| Payments | Stream-aligned | 6 |");
    expect(exported.filename).toMatch(/^team-topologies-\d{4}-\d{2}-\d{2}$/);
  });
});

describe("Team Types: more of the page", () => {
  it("edits a team and logs the update", async () => {
    seed({
      teams: [
        team("a", "Payments", { type: "stream-aligned", offers: "Card checks as a service" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Purpose" }), {
      target: { value: "Takes card payments" },
    });
    // A field the form clears stays cleared.
    fireEvent.change(screen.getByRole("textbox", { name: "What we offer other teams" }), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save team" }));
    await waitFor(() => expect(teams()[0].purpose).toBe("Takes card payments"));
    expect(teams()[0].offers).toBeUndefined();
    expect(logged(A.TEAM_UPDATED)).toEqual([
      { action: A.TEAM_UPDATED, payload: { type: "stream-aligned" } },
    ]);
  });

  it("keeps a note accepted, and leaves a note removed, while the edit form is open", async () => {
    const note = (id: string, text: string) => ({
      id,
      text,
      addedAt: "2026-11-01T00:00:00.000Z",
      from: "ai" as const,
    });
    seed({
      teams: [
        team("a", "Alpha", { watch: [note("w1", "First"), note("w2", "Second")] }),
        team("b", "Beta", { type: "platform" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Alpha" }));
    // While the form is open: one note is removed and a new one accepted.
    fireEvent.click(await screen.findByRole("button", { name: "Remove from Alpha: First" }));
    fireEvent.click(await screen.findByRole("button", { name: "Review without AI" }, LOADED));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Add: Alpha has no type yet. Place it with Move to….",
      })
    );
    await waitFor(() => expect(teams()[0].watch).toHaveLength(2));
    fireEvent.change(screen.getByRole("textbox", { name: "Purpose" }), {
      target: { value: "Runs the shop" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save team" }));
    await waitFor(() => expect(teams()[0].purpose).toBe("Runs the shop"));
    expect(teams()[0].watch?.map((w) => w.text)).toEqual([
      "Second",
      "Alpha has no type yet. Place it with Move to….",
    ]);
    expect(teams()[0].createdAt).toBe(team("a", "Alpha").createdAt);
  });

  it("saves people and areas edited here together with the ones added elsewhere", async () => {
    const area = (id: string, name: string, complexity: "simple" | "complex" = "simple") => ({
      id,
      name,
      complexity,
    });
    const saved = { members: ["Sam", "Lee"], areas: [area("1", "Cards"), area("2", "Refunds")] };
    seed({ teams: [team("a", "Payments", saved)] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Payments" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove Lee" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Area 1" }), {
      target: { value: "Card payments" },
    });
    // Another device adds a person and an area, and changes how hard the first one is.
    act(() =>
      seed({
        teams: [
          team("a", "Payments", {
            members: ["Sam", "Lee", "Omar"],
            areas: [area("1", "Cards", "complex"), area("2", "Refunds"), area("3", "Payouts")],
          }),
        ],
      })
    );
    expect(screen.getByRole("textbox", { name: "Area 1" })).toHaveValue("Card payments");
    expect(screen.getByRole("textbox", { name: "Area 3" })).toHaveValue("Payouts");
    fireEvent.click(screen.getByRole("button", { name: "Save team" }));
    await waitFor(() => expect(teams()[0].members).toEqual(["Sam", "Omar"]));
    expect(teams()[0].areas).toEqual([
      area("1", "Card payments", "complex"),
      area("2", "Refunds"),
      area("3", "Payouts"),
    ]);
  });

  it("adds teams other tools name, not the ones on the map, without a type and with Undo", async () => {
    seed({ teams: [team("a", "Payments")] });
    useWorkspaceStore.setState({
      sosEntries: [{ id: "s1", team: "Mobile", blockedBy: "payments" }] as never,
      teamName: "Platform Crew",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add teams from other tools" }));
    const dialog = await screen.findByRole(
      "dialog",
      { name: "Add teams from other tools" },
      LOADED
    );
    expect(within(dialog).queryByRole("checkbox", { name: "payments" })).toBeNull();
    expect(within(dialog).getByRole("checkbox", { name: "Platform Crew" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Mobile" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Add 1 team" }));
    await waitFor(() => expect(teams().map((t) => t.name)).toEqual(["Payments", "Mobile"]));
    expect(teams()[1].type).toBeUndefined();
    expect(lastUndo()).toMatchObject({
      label: "Added 1 team from other tools",
      id: "team-topologies-teams-imported",
    });
    expect(logged(A.TEAMS_IMPORTED)[0].payload).toEqual({ count: 1 });
    act(() => lastUndo().revert());
    expect(teams()).toHaveLength(1);
  });

  it("offers PI Planning's own teams, never its example teams", async () => {
    localStorage.setItem(
      PI_STORAGE_KEY,
      JSON.stringify({
        teams: [
          { id: exampleId("pi-team"), name: "Example Squad" },
          { id: "pt", name: "Real Squad" },
        ],
        items: [],
        iterations: 3,
      })
    );
    try {
      seed({ teams: [team("a", "Payments")] });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Add teams from other tools" }));
      const dialog = await screen.findByRole(
        "dialog",
        { name: "Add teams from other tools" },
        LOADED
      );
      expect(
        await within(dialog).findByRole("checkbox", { name: "Real Squad" }, LOADED)
      ).toBeInTheDocument();
      expect(within(dialog).queryByRole("checkbox", { name: "Example Squad" })).toBeNull();
    } finally {
      localStorage.removeItem(PI_STORAGE_KEY);
    }
  });

  it("cuts a long name from another tool by character, never through an emoji", async () => {
    const long = `${"A".repeat(59)}\u{1F680} squad`;
    localStorage.setItem(
      PI_STORAGE_KEY,
      JSON.stringify({ teams: [{ id: "pt", name: long }], items: [], iterations: 3 })
    );
    try {
      seed({ teams: [team("a", "Payments")] });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Add teams from other tools" }));
      const dialog = await screen.findByRole(
        "dialog",
        { name: "Add teams from other tools" },
        LOADED
      );
      fireEvent.click(
        await within(dialog).findByRole("checkbox", { name: "A".repeat(59) }, LOADED)
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Add 1 team" }));
      await waitFor(() => expect(teams()).toHaveLength(2));
      expect(teams()[1].name).toBe("A".repeat(59));
      expect(JSON.stringify(teams()[1])).not.toMatch(/\\ud83d/i);
    } finally {
      localStorage.removeItem(PI_STORAGE_KEY);
    }
  });

  it("marks close work past its end day", async () => {
    seed({
      teams: [team("a", "Payments"), team("b", "Data")],
      links: [link("l", "a", "b", { mode: "collaboration", until: "2026-01-10" })],
    });
    renderPage();
    expect(
      await screen.findByText("Active · until 10 Jan 2026 · past its end day")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Payments and Data were meant to stop collaborating on 10 Jan 2026.")
    ).toBeInTheDocument();
  });

  it("asks before deleting the live round's team, then ends the room and deletes it", async () => {
    seed({ teams: [team("a", "Ops", { type: "platform" }), team("b", "Data")] });
    renderPage();
    await pickTeam("Ops");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Ops" }));
    expect(teams()).toHaveLength(2);
    const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "End the round" }));
    await waitFor(() => expect(teams().map((t) => t.id)).toEqual(["b"]));
    expect(kit.ended).toBe(1);
    // Another team's delete doesn't ask.
    fireEvent.click(screen.getByRole("button", { name: "Delete Data" }));
    expect(teams()).toEqual([]);
  });

  it("keeps a summary suggested without AI on a saved round, with Undo", async () => {
    seed({
      teams: [team("a", "Ops", { type: "platform" })],
      rounds: [loadRound("r1", "a", { answers: { scope: 4, waiting: 3, focus: 3, friction: 2 } })],
    });
    renderPage();
    await pickTeam("Ops");
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    fireEvent.click(await screen.findByRole("button", { name: /^Keep all \d+$/ }));
    await waitFor(() => expect(rounds()[0].summary?.source).toBe("fallback"));
    expect(rounds()[0].summary?.focus[0].dimensionId).toBe("scope");
    expect(logged(A.SUMMARY_ACCEPTED)[0].payload).toEqual({ source: "fallback", focus: 3 });
    expect(lastUndo().id).toBe("assessment-summary-kept");
    act(() => lastUndo().revert());
    expect(rounds()[0].summary).toBeUndefined();
  });

  it("says Amr reads 20 teams at a time when the map has more", async () => {
    seed({ teams: Array.from({ length: 21 }, (_, i) => team(`t${i}`, `Team ${i}`)) });
    renderPage();
    expect(
      await screen.findByText(
        "Amr reads 20 teams at a time: the ones with the most to look at.",
        {},
        LOADED
      )
    ).toBeInTheDocument();
  });

  it("removes a kept note with Undo, and focus moves to the next one", async () => {
    const note = (id: string, text: string) => ({
      id,
      text,
      addedAt: "2026-11-01T00:00:00.000Z",
      from: "ai" as const,
    });
    seed({
      teams: [
        team("a", "Alpha", {
          type: "platform",
          watch: [note("w1", "First"), note("w2", "Second")],
        }),
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Remove from Alpha: First" }));
    expect(teams()[0].watch?.map((w) => w.id)).toEqual(["w2"]);
    expect(lastUndo()).toMatchObject({
      label: "Removed a note from Alpha",
      id: "team-topologies-note-removed",
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove from Alpha: Second" })).toHaveFocus()
    );
    act(() => lastUndo().revert());
    expect(teams()[0].watch).toHaveLength(2);
  });

  it("goes to a team's card from What to look at and from a ?team= link", async () => {
    seed({ teams: [team("a", "Alpha"), team("b", "Beta", { type: "platform" })] });
    window.history.replaceState(null, "", "/team-topologies?team=b");
    renderPage();
    await waitFor(() => expect(document.activeElement?.id).toBe("tt-team-b"));
    // It also picks that team's load, as Reteaming's check-in link asks.
    expect((screen.getByRole("combobox", { name: "Which team?" }) as HTMLSelectElement).value).toBe(
      "b"
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Show Alpha: Alpha has no type yet. Place it with Move to….",
      })
    );
    expect(document.activeElement?.id).toBe("tt-team-a");
  });
});
