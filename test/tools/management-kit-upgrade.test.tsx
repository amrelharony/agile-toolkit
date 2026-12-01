import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { MANAGEMENT_KIT_ACTIONS } from "@/lib/history/event-actions";
import { MANAGEMENT30_INDEPENDENT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import { reviewIn } from "@/lib/management-kit/model";
import { enterLiveVisitorRoom } from "@/lib/realtime/live-visitor-room";
import { AREAS_AI_LINE } from "@/lib/site/management-kit-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MANAGEMENT_KIT_MAX,
  WORKING_AGREEMENT_ID,
  type DelegationArea,
  type DelegationBoard,
  type MotivatorSort,
  type TeamValueSet,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";

/**
 * The Management Kit on workspace.delegationBoards.
 *
 * Shell: the empty state, Load example and Clear example (with Undo and
 * focus); the five tabs (3 + 2 on a phone, the selected one outlined),
 * `?doc=` for a board (an example's too), a sort, a value set and an id
 * that isn't here; the independence line once on every tab; and the live
 * slot (the vote panel stood in for): it stays mounted across tabs with a
 * bar back to it, holds its board (the picker off, with the reason), logs
 * a round's start once, and Load example, Clear example, New board and a
 * delete of its board ask first and end the room.
 *
 * Delegation: boards (the form's checks, Manager and Team by default,
 * create, edit, delete with Undo and focus); areas (add with Enter,
 * repeats refused, edit, delete with Undo and focus, the 40 cap); Suggest
 * without AI (nothing added until accepted, one and all with Undo, the full
 * board's reason) and the AI line only while it will send; Enter counts on
 * the real vote panel (totals only, a withheld area, Talk about this first,
 * Undo); agreeing a level (history, Undo, the board agreed with a cheer),
 * the check-again day and its overdue mark in British dates, Clear the
 * level; Send to… Working Agreement rule (its title and description, no
 * practice's name, "sent" only while the rule is there, the reasons when it
 * can't); the export with its credit line; the links by registry name.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const cheers = vi.hoisted(() => [] as string[][]);
const exported = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
const panel = vi.hoisted(() => ({ stub: false, mounts: 0, ends: 0 }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/management-kit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (...args: string[]) => cheers.push(args),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { markdown?: string; filename?: string }) => {
    exported.props = props as Record<string, unknown>;
    return <pre data-testid="export-markdown">{props.markdown}</pre>;
  },
}));
// The live room is the vote kit's: a stand-in opens, reveals and ends a
// room through the panel's own signals, and counts its mounts; otherwise
// the real panel (live rooms off here, so its count entry shows).
vi.mock("@/components/collab/vote-room/vote-round-panel", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/collab/vote-room/vote-round-panel")>();
  const { useEffect } = await import("react");
  type Props = Parameters<typeof actual.VoteRoundPanel>[0] & {
    questionnaire?: { questions: { id: string; text: string }[] } | null;
  };
  function StandIn(props: Props) {
    useEffect(() => {
      panel.mounts++;
    }, []);
    return (
      <div>
        <ul aria-label="Asked in the round">
          {props.questionnaire?.questions.map((q) => (
            <li key={q.id}>{q.text}</li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            if (props.endRoomRef) {
              props.endRoomRef.current = async () => {
                panel.ends++;
                props.onLiveChange?.(null);
              };
            }
            props.onLiveChange?.({ minN: 3, unsaved: false });
          }}
        >
          Go live
        </button>
        <button type="button" onClick={() => props.onLiveChange?.({ minN: 3, unsaved: true })}>
          Reveal
        </button>
      </div>
    );
  }
  return {
    ...actual,
    VoteRoundPanel: (props: Props) =>
      panel.stub ? <StandIn {...props} /> : <actual.VoteRoundPanel {...props} />,
  };
});

import { ManagementKitClient } from "@/app/(tools)/management-kit/management-kit-client";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-16T10:00:00.000Z";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const area = (id: string, text: string, over: Partial<DelegationArea> = {}): DelegationArea => ({
  id,
  text,
  ...over,
});
const board = (id: string, areas: DelegationArea[], over: Partial<DelegationBoard> = {}) =>
  ({
    id,
    title: "Checkout",
    note: "Who decides what now we own checkout",
    leader: "Manager",
    team: "Checkout squad",
    areas,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }) as DelegationBoard;
const agreement = (ids: string[]) =>
  ({
    id: WORKING_AGREEMENT_ID,
    rules: ids.map((id) => ({
      id,
      category: "other",
      text: `Rule ${id}`,
      agreedBy: [],
      consent: [],
    })),
  }) as unknown as WorkingAgreement;
const stored = (id: string) => (ws().delegationBoards ?? []).find((b) => b.id === id);
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const lastToastId = () => (toastSpy.mock.calls.at(-1)?.[1] as { id?: string } | undefined)?.id;

const renderPage = async ({ boards = true }: { boards?: boolean } = {}) => {
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ManagementKitClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("tab", { name: /^Delegation/ }, LOADED);
  if (boards) await screen.findByRole("heading", { name: "Delegation boards" }, LOADED);
  return view;
};
const tab = (name: RegExp | string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const addArea = (text: string) => {
  const input = screen.getByRole("textbox", { name: "Decision area" });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.closest("form")!);
};
const openLevel = (text: string) =>
  fireEvent.click(
    screen.getByRole("button", { name: new RegExp(`^(Agree a level|Change the level): ${text}$`) })
  );
const pick = (text: string, level: string) =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: `Agreed level: ${text}` })).getByRole("radio", {
      name: level,
    })
  );
const answerAsk = async (button: string) => {
  const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
  fireEvent.click(within(dialog).getByRole("button", { name: button }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "End the live round?" })).toBeNull()
  );
};

beforeAll(async () => {
  // The tabs and the slot load with next/dynamic: have their modules ready so they draw at once.
  await Promise.all([
    import("@/app/(tools)/management-kit/delegation-tab"),
    import("@/app/(tools)/management-kit/live-slot"),
    import("@/app/(tools)/management-kit/foot-credit"),
    import("@/app/(tools)/management-kit/coming-tab"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  cheers.length = 0;
  exported.props = null;
  panel.stub = false;
  panel.mounts = 0;
  panel.ends = 0;
  localStorage.clear();
  window.history.replaceState(null, "", "/management-kit");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    delegationBoards: [],
    motivatorSorts: [],
    valuesSorts: [],
    teamValueSets: [],
    workingAgreements: [],
    teamMembers: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/* ── The shell ────────────────────────────────────────────────────── */

describe("shell", () => {
  it("says where to start, loads the example, and clears it with Undo and focus", async () => {
    await renderPage();
    expect(
      screen.getByText("No delegation board yet. Start one, or load an example.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      await screen.findByRole("heading", { name: /^Checkout squad and its manager/ })
    ).toBeInTheDocument();
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(logs).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().delegationBoards).toEqual([]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load an example" })).toHaveFocus()
    );
    undoLast();
    expect(ws().delegationBoards).toHaveLength(1);
  });

  it("has five tabs, three to a row on a phone, the selected one outlined", async () => {
    await renderPage();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Delegation",
      "Motivators",
      PRACTICE_NAMES.merit,
      "Values",
      PRACTICE_NAMES.grid,
    ]);
    expect(screen.getByRole("tablist")).toHaveClass("grid", "grid-cols-3", "sm:grid-cols-5");
    for (const t of tabs) {
      expect(t).toHaveClass(
        "min-w-0",
        "whitespace-normal",
        "pointer-coarse:min-h-11",
        "data-[state=active]:border-accent",
        "data-[state=active]:font-semibold"
      );
    }
    tab("Values");
    expect(screen.getByRole("tab", { name: "Values" })).toHaveAttribute("data-state", "active");
    expect(
      await screen.findByText(
        "This part of the kit is being built. The Delegation tab works today."
      )
    ).toBeInTheDocument();
  });

  it("says once, on every tab, that the kit is independent, with the practice's credit", async () => {
    await renderPage();
    expect(screen.getAllByText(MANAGEMENT30_INDEPENDENT)).toHaveLength(1);
    expect(
      await screen.findByRole("link", { name: /Delegation Poker is a Management 3\.0 practice/ })
    ).toHaveAttribute("href", "https://management30.com/");
    tab("Values");
    expect(screen.getAllByText(MANAGEMENT30_INDEPENDENT)).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Management 3\.0 practice/ })).toBeNull();
  });

  it("opens a board from ?doc=, an example's too, and drops the link", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [], { title: "Payments" }),
        board(exampleId("dlg"), [], { title: "The example" }),
      ],
    });
    window.history.replaceState(null, "", `/management-kit?doc=${exampleId("dlg")}`);
    await renderPage();
    expect(await screen.findByRole("heading", { name: /^The example/ })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("opens a sort or value set on its tab, and says when an item isn't here", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        {
          id: "mot_1",
          kind: "team",
          date: "2026-11-20",
          order: [],
          createdAt: AT,
          updatedAt: AT,
        } as unknown as MotivatorSort,
      ],
      teamValueSets: [
        {
          id: "tvs_1",
          title: "Ours",
          date: "2026-11-20",
          shortlist: ["openness", "focus"],
          agreed: [],
          createdAt: AT,
          updatedAt: AT,
        } as TeamValueSet,
      ],
    });
    window.history.replaceState(null, "", "/management-kit?doc=mot_1");
    const view = await renderPage({ boards: false });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Motivators" })).toHaveAttribute(
        "data-state",
        "active"
      )
    );
    view.unmount();
    window.history.replaceState(null, "", "/management-kit?doc=tvs_1");
    const again = await renderPage({ boards: false });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Values" })).toHaveAttribute("data-state", "active")
    );
    again.unmount();
    window.history.replaceState(null, "", "/management-kit?doc=gone_1");
    await renderPage({ boards: false });
    expect(await screen.findByText("That item isn't here any more.")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Delegation/ })).toHaveAttribute(
      "data-state",
      "active"
    );
  });

  it("keeps the live round mounted across tabs, holds its board and logs its start once", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "The release date"), area("a2", "Who joins the team")]),
        board("dlg_b", [], { title: "Payments" }),
      ],
    });
    await renderPage();
    await screen.findByRole("button", { name: "Go live" }, LOADED);
    expect(panel.mounts).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED)).toEqual([
      { action: "round_started", payload: { practice: "delegation", items: 2 } },
    ]);
    expect(screen.getByRole("tab", { name: "Delegation · live" })).toBeInTheDocument();
    const picker = screen.getByRole("combobox", { name: "Board" });
    expect(picker).toBeDisabled();
    expect(picker).toHaveAccessibleDescription("End the live round to change this.");
    tab("Values");
    // Hidden, never unmounted: the room goes on while another tab shows.
    expect(panel.mounts).toBe(1);
    expect(screen.getByRole("button", { name: "Go live", hidden: true })).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back to the live round" }));
    expect(screen.getByRole("tab", { name: "Delegation · live" })).toHaveAttribute(
      "data-state",
      "active"
    );
    expect(panel.mounts).toBe(1);
  });

  it("asks before Clear example ends a live round, saying what isn't saved, then ends it", async () => {
    panel.stub = true;
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }, LOADED));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    // Keep the round: nothing changes.
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
    expect(dialog).toHaveTextContent(
      "Clearing the example ends the live round on everyone's phones. The revealed round isn't saved yet."
    );
    await answerAsk("Keep the round");
    expect(ws().delegationBoards).toHaveLength(1);
    expect(panel.ends).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    await answerAsk("End the round");
    await waitFor(() => expect(ws().delegationBoards).toEqual([]));
    expect(panel.ends).toBe(1);
  });

  it("asks before New board or deleting the live board, and ends the room first", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Tools")]), board("dlg_b", [], { title: "B" })],
    });
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }, LOADED));
    fireEvent.click(screen.getByRole("button", { name: "New board" }));
    await answerAsk("Keep the round");
    expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete board: Checkout" }));
    await answerAsk("End the round");
    await waitFor(() => expect(stored("dlg_a")).toBeUndefined());
    expect(panel.ends).toBe(1);
    expect(screen.getByRole("combobox", { name: "Board" })).not.toBeDisabled();
  });

  it("keeps the live round open when Amr or a sync deletes its board, until the host ends it", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "The release date"), area("a2", "Who joins the team")]),
        board("dlg_b", [], { title: "Payments" }),
      ],
    });
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }, LOADED));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    // From outside the page: one of Amr's verbs, or another tab's delete syncing in.
    act(() => ws().removeDelegationBoard("dlg_a"));
    expect(stored("dlg_a")).toBeUndefined();
    // The room stays, asking what it asked, and nobody's phone was told it ended.
    expect(panel.mounts).toBe(1);
    expect(panel.ends).toBe(0);
    const asked = screen.getByRole("list", { name: "Asked in the round" });
    expect(
      within(asked)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["The release date", "Who joins the team"]);
    expect(screen.getByRole("group", { name: /Areas to ask about/ })).toBeDisabled();
    expect(screen.getByRole("tab", { name: "Delegation · live" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "End the live round?" })).toBeNull();
    // The host is told why, and how to close it.
    expect(
      screen.getByText(
        "This round's board isn't here any more, so its results can't be saved. Use End room when you're done."
      )
    ).toBeInTheDocument();
  });

  it("asks before deleting an area the live round asks about, then ends the room first", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools"), area("a2", "Hours"), area("a3", "Desks")]),
      ],
    });
    await renderPage();
    await screen.findByRole("button", { name: "Go live" }, LOADED);
    // Desks is left out of the round.
    fireEvent.click(
      within(screen.getByRole("group", { name: /Areas to ask about/ })).getByRole("checkbox", {
        name: "Desks",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    // An area the round doesn't ask about goes at once, with Undo.
    fireEvent.click(screen.getByRole("button", { name: "Delete area: Desks" }));
    expect(screen.queryByRole("dialog", { name: "End the live round?" })).toBeNull();
    expect(stored("dlg_a")!.areas.map((a) => a.id)).toEqual(["a1", "a2"]);
    // One it asks about: kept until the host agrees to end the round.
    fireEvent.click(screen.getByRole("button", { name: "Delete area: Hours" }));
    const dialog = await screen.findByRole("dialog", { name: "End the live round?" });
    expect(dialog).toHaveTextContent(
      "Deleting this area ends the live round on everyone's phones. The revealed round isn't saved yet."
    );
    await answerAsk("Keep the round");
    expect(stored("dlg_a")!.areas.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(panel.ends).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Delete area: Hours" }));
    await answerAsk("End the round");
    await waitFor(() => expect(stored("dlg_a")!.areas.map((a) => a.id)).toEqual(["a1"]));
    expect(panel.ends).toBe(1);
    expect(lastToastId()).toMatch(/^mk-area-remove-a2-/);
    expect(screen.getByRole("tab", { name: "Delegation" })).toBeInTheDocument();
  });
});

/* ── Delegation ───────────────────────────────────────────────────── */

describe("delegation", () => {
  it("checks a new board, defaults Manager and Team, creates it and focuses the area field", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New board" }));
    expect(screen.getByRole("textbox", { name: "Leader" })).toHaveValue("Manager");
    expect(screen.getByRole("textbox", { name: "Team" })).toHaveValue("Team");
    expect(screen.getByText("A role, such as Product Owner or team lead")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create board" }));
    expect(await screen.findByText("Give the board a title.")).toBeInTheDocument();
    expect(ws().delegationBoards).toEqual([]);
    fireEvent.change(screen.getByRole("textbox", { name: "Title" }), {
      target: { value: "Payments" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create board" }));
    const [b] = ws().delegationBoards!;
    expect(b).toMatchObject({ title: "Payments", leader: "Manager", team: "Team", areas: [] });
    expect(b.id).toMatch(/^dlg_/);
    expect(logged(MANAGEMENT_KIT_ACTIONS.BOARD_CREATED)).toEqual([
      { action: "board_created", payload: { boardId: b.id } },
    ]);
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Decision area" })).toHaveFocus()
    );
  });

  it("edits a board's details and deletes it with Undo, focus back on the picker", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", []), board("dlg_b", [], { title: "Payments" })],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit board: Checkout" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Leader" }), {
      target: { value: "Product Owner" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("dlg_a")?.leader).toBe("Product Owner");
    fireEvent.click(screen.getByRole("button", { name: "Delete board: Checkout" }));
    expect(stored("dlg_a")).toBeUndefined();
    expect(lastToastId()).toBe("mk-board-remove-dlg_a");
    expect(logged(MANAGEMENT_KIT_ACTIONS.BOARD_REMOVED)).toEqual([
      { action: "board_removed", payload: { boardId: "dlg_a" } },
    ]);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Board" })).toHaveFocus());
    undoLast();
    expect(stored("dlg_a")).toBeDefined();
  });

  it("adds areas with Enter, refuses a repeat, and logs how many the board holds", async () => {
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_a", [])] });
    await renderPage();
    expect(screen.getByRole("textbox", { name: "Decision area" })).toHaveAttribute(
      "placeholder",
      "e.g. the release date"
    );
    addArea("The release date");
    addArea("Who joins the team");
    expect(stored("dlg_a")!.areas.map((a) => a.text)).toEqual([
      "The release date",
      "Who joins the team",
    ]);
    addArea("the RELEASE date");
    expect(
      await screen.findByText("That decision area is on the board already.")
    ).toBeInTheDocument();
    expect(stored("dlg_a")!.areas).toHaveLength(2);
    expect(logged(MANAGEMENT_KIT_ACTIONS.AREA_ADDED).map((l) => l.payload)).toEqual([
      { boardId: "dlg_a", count: 1 },
      { boardId: "dlg_a", count: 2 },
    ]);
  });

  it("edits an area in place and deletes areas with Undo, focus moving on", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools"), area("a2", "Hours"), area("a3", "Desks")]),
      ],
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit area: Hours" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Decision area: Hours" }), {
      target: { value: "Working hours" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /Situation/ }), {
      target: { value: "Summer rota" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("dlg_a")!.areas[1]).toMatchObject({
      text: "Working hours",
      situation: "Summer rota",
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit area: Working hours" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete area: Working hours" }));
    expect(stored("dlg_a")!.areas.map((a) => a.id)).toEqual(["a1", "a3"]);
    expect(lastToastId()).toMatch(/^mk-area-remove-a2-/);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit area: Desks" })).toHaveFocus()
    );
    undoLast();
    expect(stored("dlg_a")!.areas.map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
    for (const t of ["Tools", "Working hours", "Desks"]) {
      fireEvent.click(screen.getByRole("button", { name: `Delete area: ${t}` }));
    }
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Decision area" })).toHaveFocus()
    );
  });

  it("stops at 40 areas, and says so beside both ways to add", async () => {
    const full = Array.from({ length: MANAGEMENT_KIT_MAX.areas }, (_, i) =>
      area(`x${i}`, `Area ${i}`)
    );
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_a", full)] });
    await renderPage();
    expect(screen.getAllByText("This board is full.").length).toBeGreaterThan(0);
    expect(screen.getByRole("textbox", { name: "Decision area" })).toBeDisabled();
    const ask = screen.getByRole("button", { name: "Suggest without AI" });
    expect(ask).toHaveAttribute("aria-disabled", "true");
  });

  it("suggests areas without AI, adding nothing until accepted, one and all with Undo", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Choosing the tools we use")])],
    });
    await renderPage();
    // A visitor with AI off: the AI line stays hidden, since nothing is sent.
    expect(screen.queryByText(AREAS_AI_LINE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = (await screen.findByText("Suggested decision areas")).closest(
      "section"
    ) as HTMLElement;
    expect(stored("dlg_a")!.areas).toHaveLength(1);
    expect(within(list).queryByText("Choosing the tools we use")).toBeNull();
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add/ })[0]);
    expect(stored("dlg_a")!.areas).toHaveLength(2);
    expect(lastToastId()).toBe("mk-areas-accept-dlg_a");
    undoLast();
    expect(stored("dlg_a")!.areas).toHaveLength(1);
    fireEvent.click(within(list).getByRole("button", { name: /^Add all/ }));
    expect(stored("dlg_a")!.areas.length).toBeGreaterThan(5);
    expect(logged(MANAGEMENT_KIT_ACTIONS.AREAS_DRAFTED).at(-1)?.payload).toMatchObject({
      boardId: "dlg_a",
      source: "starter",
    });
    // No level ever comes with a suggestion.
    expect(stored("dlg_a")!.areas.every((a) => a.level === undefined)).toBe(true);
  });

  it("shows the AI line while Ask Amr will send, and only Suggest without AI in a live room", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_a", [])] });
    await renderPage();
    expect(
      await screen.findByRole("button", { name: "Ask Amr for decision areas" })
    ).toBeInTheDocument();
    expect(screen.getByText(AREAS_AI_LINE)).toBeInTheDocument();
    let leave: () => void = () => {};
    act(() => {
      leave = enterLiveVisitorRoom();
    });
    try {
      expect(await screen.findByRole("button", { name: "Suggest without AI" })).toBeInTheDocument();
      expect(screen.queryByText(AREAS_AI_LINE)).toBeNull();
    } finally {
      act(() => leave());
    }
  });

  it("enters counted fingers: totals only, a withheld area, the widest spread first, with Undo", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [
          area("a1", "The release date"),
          area("a2", "Who joins the team"),
          area("a3", "Desks"),
        ]),
      ],
    });
    await renderPage();
    expect(
      screen.getByRole("group", { name: /Areas to ask about \(3 of 32 at most\)/ })
    ).toBeInTheDocument();
    const box = (q: RegExp, point: RegExp) =>
      within(screen.getByRole("group", { name: q })).getByLabelText(point);
    // The release date: 1 at level 2, 2 at 6 (spread 2 to 6); Who joins: 3 at 4; Desks: 2 (withheld).
    fireEvent.change(box(/The release date/, /^2 Sell/), { target: { value: "1" } });
    fireEvent.change(box(/The release date/, /^6 Inquire/), { target: { value: "2" } });
    fireEvent.change(box(/Who joins the team/, /^4 Agree/), { target: { value: "3" } });
    fireEvent.change(box(/Desks/, /^7 Delegate/), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    const results = await screen.findByRole("list", { name: "How the room picked each area" });
    expect(results).toHaveTextContent("Picks from 2 to 6. Talk about this first.");
    expect(results).toHaveTextContent("Everyone picked 4.");
    expect(results).toHaveTextContent("Fewer than 3 people answered this one.");
    expect(
      screen.getByText(
        "Pick at once, then talk: whoever picked highest or lowest, say why if you're happy to."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const areas = stored("dlg_a")!.areas;
    expect(areas[0].lastRound).toMatchObject({
      source: "facilitator",
      responses: 3,
      counts: [0, 1, 0, 0, 0, 2, 0],
    });
    expect(areas[1].lastRound?.counts).toEqual([0, 0, 0, 3, 0, 0, 0]);
    expect(areas[2].lastRound).toBeUndefined();
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED)).toEqual([
      {
        action: "round_saved",
        payload: { practice: "delegation", ballots: 3, source: "facilitator" },
      },
    ]);
    // The board says which to talk about first.
    expect(
      await screen.findByText("Picks spanned three levels or more, the widest first.")
    ).toBeInTheDocument();
    undoLast();
    expect(stored("dlg_a")!.areas.every((a) => a.lastRound === undefined)).toBe(true);
  });

  it("says how many areas wait for the next round when a batch is too long for one", async () => {
    const quotes = '"'.repeat(200);
    const areas = Array.from({ length: 32 }, (_, i) =>
      area(
        `a${String(i).padStart(63, "0")}`,
        `${quotes.slice(0, 196)} ${String(i).padStart(3, "0")}`
      )
    );
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_a", areas)] });
    await renderPage();
    const group = screen.getByRole("group", { name: /Areas to ask about/ });
    const boxes = within(group).getAllByRole("checkbox");
    for (const b of boxes.slice(20, 32)) fireEvent.click(b);
    expect(
      await screen.findByText(
        /^\d+ areas? didn't fit in one live round\. They wait for the next one\.$/
      )
    ).toBeInTheDocument();
  });

  it("agrees a level with Undo, keeps the old one in its history, and cheers once every area has one", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools", { level: 3, agreedAt: AT }), area("a2", "Hours")]),
      ],
    });
    await renderPage();
    openLevel("Tools");
    pick("Tools", "6 Inquire");
    expect(stored("dlg_a")!.areas[0]).toMatchObject({ level: 6, history: [{ at: AT, level: 3 }] });
    expect(lastToastId()).toBe("mk-level-a1");
    undoLast();
    expect(stored("dlg_a")!.areas[0]).toMatchObject({ level: 3, agreedAt: AT });
    expect(stored("dlg_a")!.areas[0].history).toBeUndefined();
    expect(cheers).toEqual([]);
    openLevel("Hours");
    expect(
      within(screen.getByRole("radiogroup", { name: "Agreed level: Hours" })).getAllByRole("radio")
    ).toHaveLength(7);
    pick("Hours", "5 Advise");
    expect(logged(MANAGEMENT_KIT_ACTIONS.BOARD_AGREED)).toEqual([
      { action: "board_agreed", payload: { boardId: "dlg_a", areas: 2 } },
    ]);
    expect(cheers).toEqual([["management-kit", "agreed"]]);
    expect(screen.getByRole("img", { name: "Level 5 of 7" })).toBeInTheDocument();
    // An agreement is logged once it settles (here, the panel closing); the undone one never is.
    expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED)).toEqual([]);
    openLevel("Hours");
    expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED).map((l) => l.payload)).toEqual([
      { boardId: "dlg_a", level: 5 },
    ]);
  });

  it("takes arrow keys through the levels as one agreement: one history entry, one log, one Undo", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools", { level: 3, agreedAt: AT }), area("a2", "Hours")]),
      ],
    });
    await renderPage();
    openLevel("Tools");
    const radio = (name: string) =>
      within(screen.getByRole("radiogroup", { name: "Agreed level: Tools" })).getByRole("radio", {
        name,
      });
    radio("3 Consult").focus();
    for (let i = 0; i < 3; i++) fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(radio("6 Inquire")).toHaveFocus();
    // Only the level agreed before goes into the history, not 4 and 5 on the way.
    expect(stored("dlg_a")!.areas[0]).toMatchObject({ level: 6, history: [{ at: AT, level: 3 }] });
    expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED)).toEqual([]);
    // Closing the panel settles it: logged once, at the level it settled on.
    openLevel("Tools");
    expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED).map((l) => l.payload)).toEqual([
      { boardId: "dlg_a", level: 6 },
    ]);
    // One Undo puts back the level agreed before.
    undoLast();
    expect(stored("dlg_a")!.areas[0]).toMatchObject({ level: 3, agreedAt: AT });
    expect(stored("dlg_a")!.areas[0].history).toBeUndefined();
  });

  it("settles an agreement once the Undo window passes with no change, so a later change is its own", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Tools"), area("a2", "Hours")])],
    });
    await renderPage();
    openLevel("Hours");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      pick("Hours", "5 Advise");
      pick("Hours", "4 Agree");
      // One agreement, at 4: 5 was never agreed, so the history stays empty.
      expect(stored("dlg_a")!.areas[1]).toMatchObject({ level: 4 });
      expect(stored("dlg_a")!.areas[1].history).toBeUndefined();
      expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED)).toEqual([]);
      act(() => vi.advanceTimersByTime(8000));
      expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED).map((l) => l.payload)).toEqual([
        { boardId: "dlg_a", level: 4 },
      ]);
      // A change after the window is a new agreement: 4 goes into the history.
      pick("Hours", "6 Inquire");
      expect(stored("dlg_a")!.areas[1]).toMatchObject({ level: 6, history: [{ level: 4 }] });
      act(() => vi.advanceTimersByTime(8000));
      expect(logged(MANAGEMENT_KIT_ACTIONS.LEVEL_AGREED).map((l) => l.payload)).toEqual([
        { boardId: "dlg_a", level: 4 },
        { boardId: "dlg_a", level: 6 },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sets a check-again day, marks it due once passed, in British dates, and clears the level", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [
          area("a1", "Tools", { level: 5, agreedAt: AT, reviewBy: "2020-01-15" }),
          area("a2", "Hours", { level: 2, agreedAt: AT }),
        ]),
      ],
    });
    await renderPage();
    expect(
      screen.getByText("Agreed on 16 Nov 2026 · Check again by 15 Jan 2020 (due)")
    ).toBeInTheDocument();
    openLevel("Hours");
    fireEvent.click(screen.getByRole("button", { name: "In three months" }));
    expect(stored("dlg_a")!.areas[1].reviewBy).toBe(reviewIn(todayLocalISO(), 3));
    fireEvent.click(screen.getByRole("button", { name: "Clear the level" }));
    expect(stored("dlg_a")!.areas[1].level).toBeUndefined();
    expect(lastToastId()).toBe("mk-level-clear-a2");
    undoLast();
    expect(stored("dlg_a")!.areas[1].level).toBe(2);
  });

  it("sends an agreed area as a Working Agreement rule, with no practice's name, sent only while there", async () => {
    await loadSendToMenuItems();
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [
          area("a1", "The release date", { level: 5, agreedAt: AT, reviewBy: "2027-02-16" }),
          area("a2", "Hours"),
        ]),
      ],
    });
    await renderPage();
    openLevel("Hours");
    expect(screen.getByText("Agree a level first.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to…" })).toBeDisabled();
    openLevel("The release date");
    const title =
      "The release date: The team decides after hearing the leader's advice (level 5 of 7)";
    const trigger = screen.getByRole("button", { name: `Send to… ${title}` });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Working Agreement rule" }));
    await waitFor(() => expect(ws().workingAgreements?.[0]?.rules).toHaveLength(1));
    const rule = ws().workingAgreements![0].rules[0];
    expect(rule.text).toBe(title);
    expect(rule.description).toBe(
      "Agreed as a delegation level on 16 Nov 2026. Check again by 16 Feb 2027."
    );
    expect(rule.description).not.toMatch(/Poker|Management 3\.0/);
    expect(rule.sourceRef).toEqual({ tool: "management-kit", id: "a1", doc: "dlg_a" });
    await waitFor(() => expect(stored("dlg_a")!.areas[0].sentTo?.[0].targetId).toBe(rule.id));
    expect(logged(MANAGEMENT_KIT_ACTIONS.AREA_SENT)).toEqual([
      { action: "area_sent", payload: { boardId: "dlg_a", route: "agreement-rule" } },
    ]);
    expect(screen.getByText(/Sent to the Working Agreement/)).toBeInTheDocument();
    // The rule deleted there: not sent any more.
    act(() => useWorkspaceStore.setState({ workingAgreements: [agreement([])] }));
    expect(screen.queryByText(/Sent to the Working Agreement/)).toBeNull();
  });

  it("lists only areas not agreed since their round under Talk about this first", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    const box = (await screen.findByText("Picks spanned three levels or more, the widest first."))
      .parentElement as HTMLElement;
    // Choosing the tools (5 to 7) and Who joins (3 to 5) were agreed after their round.
    expect(
      within(box)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["How we spend the training budget"]);
    // Each row marks it the same way.
    expect(screen.getAllByText("Talk about this first.")).toHaveLength(1);
  });

  it("never sends from the example board, saying why", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    openLevel("Choosing the tools we use");
    expect(screen.getByText("Example boards aren't sent.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Send to… Choosing the tools we use/ })
    ).toBeDisabled();
  });

  it("exports the board's Markdown with its credit line, and links to RACI and the Decision Log", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools", { level: 6, agreedAt: AT })], {
          title: "Checkout squad",
        }),
      ],
    });
    await renderPage();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("# Checkout squad");
    expect(md).toContain("| Tools | 6 Inquire | 16 Nov 2026 | – |");
    expect(md).toContain("Delegation Poker is a Management 3.0 practice");
    expect(exported.props?.filename).toBe("delegation-checkout-squad");
    expect(
      screen.getByRole("link", { name: "Map roles in the RACI Matrix Builder" })
    ).toHaveAttribute("href", "/raci");
    expect(
      screen.getByRole("link", { name: "Record a decision in the Decision Log (ADR)" })
    ).toHaveAttribute("href", "/decision-log");
  });

  it("names repeated controls by their area, and wraps every row on a phone", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Tools"), area("a2", "Hours")])],
    });
    await renderPage();
    for (const t of ["Tools", "Hours"]) {
      expect(screen.getByRole("button", { name: `Edit area: ${t}` })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: `Delete area: ${t}` })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: `Agree a level: ${t}` })).toBeInTheDocument();
    }
    const rows = within(screen.getByRole("list", { name: "Decision areas" })).getAllByRole(
      "listitem"
    );
    for (const r of rows) expect(r).toHaveClass("min-w-0");
    expect(screen.getByRole("combobox", { name: "Board" })).toHaveClass(
      "h-11",
      "pointer-fine:md:h-9"
    );
  });
});
