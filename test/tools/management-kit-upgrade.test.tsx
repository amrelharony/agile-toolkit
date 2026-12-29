import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import { retroFormats } from "@/lib/constants/retro-formats";
import { CELEBRATION_GRID_FORMAT_ID } from "@/lib/retro/celebration-grid";
import {
  AREAS_AI_LINE,
  BEHAVIOURS_AI_LINE,
  MERIT_POOL_NOTE,
  MERIT_SLIPS_NOTE,
  PERSON_SORT_NOTE,
  TEAM_VALUES_KICKOFF_NOTE,
  VALUES_SORT_NOTE,
  meritTotalsLine,
} from "@/lib/site/management-kit-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  WORKING_AGREEMENT_ID,
  type DelegationArea,
  type DelegationBoard,
  type MotivatorSort,
  type RetroBoard,
  type TeamMember,
  type TeamValueSet,
  type ValuesSort,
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
 *
 * Motivators: the cell board's named Move buttons and one announcement, a
 * change's shift radios, each moved-down card's 1:1 question and link,
 * saving with and without a name (a real teammate linked, never an
 * example), delete with Undo and focus, an example read only, compare,
 * Merge saved sorts only from 3 and without names, the live round kept
 * mounted with every other round off with the reason, the change round's
 * reasons, and the export with its credit.
 *
 * Values: piles, a top five and values of one's own; the shortlist from
 * sorts only from 3, a shortlist under 2 refused; Count hands checked and
 * saved with Undo; agree (the top three checked, the milestone and cheer)
 * and back to draft with Undo; lines from the cards without AI, a line to
 * fill in blocked from sending; the AI button's reason and line; lines
 * edited, deleted with Undo and focus, sent; the live round held when Amr
 * deletes its set; `?doc=` for a person's sort.
 *
 * The grid tab with and without a grid retro, its credit said once. Merit
 * Money: the set-up's checks, paper slips with Undo last slip, nothing
 * before 3 slips, totals in name order with no ranking and logged once,
 * totals only and the pool, "$" and "pts", the round kept across tabs,
 * everyone on the team but no example teammate, nothing in the workspace,
 * and the example never logged and cleared.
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
    // A rank round's sheet, and its Save round with the points it asked.
    const rank = props as unknown as {
      kind?: string;
      sheet?: { id: string; title: string; options: { id: string; text: string }[] } | null;
      onSave?: (result: unknown) => unknown;
    };
    const ranked = rank.kind === "rank" ? rank.sheet : null;
    return (
      <div>
        {props.blockedReason ? <p>{props.blockedReason}</p> : null}
        <ul aria-label="Asked in the round">
          {props.questionnaire?.questions.map((q) => (
            <li key={q.id}>{q.text}</li>
          ))}
        </ul>
        <ul aria-label="Ranked in the round">
          {ranked?.options.map((o) => (
            <li key={o.id}>{o.text}</li>
          ))}
        </ul>
        {ranked && (
          <button
            type="button"
            onClick={() =>
              rank.onSave?.({
                kind: "rank",
                roundId: "round_stand_in",
                tool: "management-kit",
                sheetId: ranked.id,
                title: ranked.title,
                closedAt: "2026-11-16T10:30:00.000Z",
                minN: 3,
                ballots: 3,
                source: "live",
                options: ranked.options.map((o, i) => ({
                  id: o.id,
                  text: o.text,
                  points: ranked.options.length - 1 - i,
                })),
              })
            }
          >
            Save the ranked round
          </button>
        )}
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
/** Press Undo on an earlier toast that still shows, by its id. */
const undoToast = (id: string) => {
  const opts = toastSpy.mock.calls.map((c) => c[1]).findLast((o) => o?.id === id) as
    | { action?: { onClick: () => void } }
    | undefined;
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
    import("@/app/(tools)/management-kit/motivators-tab"),
    import("@/app/(tools)/management-kit/values-tab"),
    import("@/app/(tools)/management-kit/merit-tab"),
    import("@/app/(tools)/management-kit/grid-tab"),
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
        "No values sort or team values yet. Sort the cards below, or load an example."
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

  it("saves a board's field set back or cleared after another tab changed it", async () => {
    const start = board("dlg_a", [], { note: undefined });
    const elsewhere = board("dlg_a", [], { leader: "Team lead", note: "Until spring" });
    useWorkspaceStore.setState({ delegationBoards: [start] });
    await renderPage();
    const leader = () => screen.getByRole("textbox", { name: "Leader" });
    const note = () => screen.getByRole("textbox", { name: "What this board is for" });
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit board: Checkout" }));
      act(() => ws().upsertDelegationBoard(elsewhere));
      expect(leader()).toHaveValue("Team lead");
      expect(note()).toHaveValue("Until spring");
    };
    open();
    fireEvent.change(leader(), { target: { value: "Manager" } });
    fireEvent.change(note(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("dlg_a")?.leader).toBe("Manager");
    expect(stored("dlg_a")?.note).toBeUndefined();
    // Left alone, the other tab's values stay.
    open();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("dlg_a")).toMatchObject({ leader: "Team lead", note: "Until spring" });
  });

  it("closes the board form when its board is deleted elsewhere, instead of editing the next one", async () => {
    const other = board("dlg_b", [], { title: "Payments" });
    useWorkspaceStore.setState({ delegationBoards: [board("dlg_a", []), other] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit board: Checkout" }));
    act(() => ws().removeDelegationBoard("dlg_a"));
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    // Another board picked while the form is open takes the form with it, as before.
    act(() => ws().upsertDelegationBoard(board("dlg_c", [])));
    fireEvent.click(screen.getByRole("button", { name: "Edit board: Payments" }));
    fireEvent.change(screen.getByLabelText("Board"), { target: { value: "dlg_c" } });
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Checkout");
    act(() => ws().removeDelegationBoard("dlg_c"));
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(ws().delegationBoards).toEqual([other]);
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

  // T160 review: Undo of a round saved over two kept rounds brings both back.
  it("puts the last round and the round before back with Undo", async () => {
    const last = {
      at: "2026-12-01T10:00:00.000Z",
      source: "room" as const,
      responses: 3,
      counts: [0, 0, 0, 3, 0, 0, 0],
    };
    const before = {
      at: AT,
      source: "facilitator" as const,
      responses: 4,
      counts: [2, 0, 0, 0, 0, 0, 2],
    };
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [
          area("a1", "The release date", { lastRound: last, previousRound: before }),
        ]),
      ],
    });
    await renderPage();
    const box = (q: RegExp, point: RegExp) =>
      within(screen.getByRole("group", { name: q })).getByLabelText(point);
    fireEvent.change(box(/The release date/, /^6 Inquire/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    await screen.findByRole("list", { name: "How the room picked each area" });
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const saved = stored("dlg_a")!.areas[0];
    expect(saved.lastRound?.counts).toEqual([0, 0, 0, 0, 0, 3, 0]);
    expect(saved.previousRound).toEqual(last);
    undoLast();
    const back = stored("dlg_a")!.areas[0];
    expect(back.lastRound).toEqual(last);
    expect(back.previousRound).toEqual(before);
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

  it("Undo of a level keeps the note written since and where the area was sent", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Tools"), area("a2", "Hours")])],
    });
    await renderPage();
    openLevel("Tools");
    pick("Tools", "5 Advise");
    fireEvent.click(screen.getByRole("button", { name: "In three months" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit area: Tools" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Note/ }), {
      target: { value: "Ask Finance first" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // Sent as a rule meanwhile: the link lands on the area, as Send to… writes it.
    const sentTo = [{ route: "agreement-rule" as const, targetId: "r1", at: AT }];
    act(() =>
      useWorkspaceStore.setState((st) => ({
        delegationBoards: st.delegationBoards!.map((b) => ({
          ...b,
          areas: b.areas.map((a) => (a.id === "a1" ? { ...a, sentTo } : a)),
        })),
      }))
    );
    undoToast("mk-level-a1");
    // The level goes, with the check-again day that only an agreed level has.
    expect(stored("dlg_a")!.areas[0]).toEqual({
      id: "a1",
      text: "Tools",
      note: "Ask Finance first",
      sentTo,
    });
  });

  it("Undo of a cleared level brings back its check-again day and keeps the note written since", async () => {
    const before = {
      level: 5,
      agreedAt: AT,
      reviewBy: "2027-02-16",
      history: [{ at: AT, level: 3 }],
    } satisfies Partial<DelegationArea>;
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "Tools", before), area("a2", "Hours")])],
    });
    await renderPage();
    openLevel("Tools");
    fireEvent.click(screen.getByRole("button", { name: "Clear the level" }));
    expect(stored("dlg_a")!.areas[0].level).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Edit area: Tools" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Note/ }), {
      target: { value: "Ask Finance first" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    undoToast("mk-level-clear-a1");
    expect(stored("dlg_a")!.areas[0]).toEqual({
      id: "a1",
      text: "Tools",
      note: "Ask Finance first",
      ...before,
    });
  });

  it("Undo of a cleared level leaves a level agreed since alone", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools", { level: 5, agreedAt: AT }), area("a2", "Hours")]),
      ],
    });
    await renderPage();
    openLevel("Tools");
    fireEvent.click(screen.getByRole("button", { name: "Clear the level" }));
    pick("Tools", "2 Sell");
    undoToast("mk-level-clear-a1");
    expect(stored("dlg_a")!.areas[0].level).toBe(2);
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

  it("saves a typed check-again day once the box is left, never a year typed in part", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [area("a1", "Tools", { level: 5, agreedAt: AT, reviewBy: "2030-01-15" })]),
      ],
    });
    await renderPage();
    openLevel("Tools");
    const day = screen.getByLabelText("Check again by");
    // Backspace over the year: the browser gives "" until the day is whole again.
    fireEvent.change(day, { target: { value: "" } });
    expect(stored("dlg_a")!.areas[0].reviewBy).toBe("2030-01-15");
    fireEvent.change(day, { target: { value: "0203-01-15" } });
    fireEvent.blur(day);
    expect(stored("dlg_a")!.areas[0].reviewBy).toBe("2030-01-15");
    expect(screen.getByText("Check the year.")).toBeInTheDocument();
    fireEvent.change(day, { target: { value: "2031-01-15" } });
    fireEvent.blur(day);
    expect(stored("dlg_a")!.areas[0].reviewBy).toBe("2031-01-15");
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

  // T160: the earlier round's split stays on the row once a later round comes in.
  it("shows the round before under the last round", async () => {
    useWorkspaceStore.setState({
      delegationBoards: [
        board("dlg_a", [
          area("a1", "Training budget", {
            level: 4,
            agreedAt: AT,
            lastRound: {
              at: "2026-12-01T10:00:00.000Z",
              source: "room",
              responses: 3,
              counts: [0, 0, 0, 3, 0, 0, 0],
            },
            previousRound: {
              at: AT,
              source: "facilitator",
              responses: 4,
              counts: [2, 0, 0, 0, 0, 0, 2],
            },
          }),
        ]),
      ],
    });
    await renderPage();
    expect(
      await screen.findByText(
        "Round before, 16 Nov 2026: 4 answered, picks from 1 to 7 (2 picked 1, 2 picked 7)"
      )
    ).toBeInTheDocument();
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
    // The example loads on click.
    await screen.findByRole("button", {
      name: /^(Agree a level|Change the level): Choosing the tools we use$/,
    });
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

/* ── Motivators, Values, the grid tab and Merit Money (chain 7b + 7d) ── */

const mot = (id: string, over: Partial<MotivatorSort> = {}): MotivatorSort => ({
  id,
  kind: "personal",
  date: "2026-11-20",
  order: [...MOTIVATOR_IDS],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const vals = (id: string, top: string[], over: Partial<ValuesSort> = {}): ValuesSort => ({
  id,
  date: "2026-11-20",
  piles: Object.fromEntries(top.map((v) => [v, "most" as const])),
  top,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const valueSet = (over: Partial<TeamValueSet> = {}): TeamValueSet => ({
  id: "tvs_a",
  title: "What we work by",
  date: "2026-11-20",
  shortlist: ["openness", "focus", "courage", "fun"],
  agreed: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const member = (id: string, name: string) => ({ id, name }) as unknown as TeamMember;
const openTab = async (name: string, heading: RegExp | string) => {
  tab(name);
  return screen.findByRole("heading", { name: heading }, LOADED);
};
const storedSet = (id = "tvs_a") => (ws().teamValueSets ?? []).find((s) => s.id === id);
/** A browser reports "5-" in a number box as "" with validity.badInput. */
const unread = (el: HTMLElement) =>
  Object.defineProperty(el, "validity", { configurable: true, value: { badInput: true } });
const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

describe("motivators", () => {
  it("saves over another tab's change to the same sort only what was moved here", async () => {
    useWorkspaceStore.setState({ motivatorSorts: [mot("mot_a", { person: "Sam" })] });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: /^Open: Sam, / }));
    // Another tab gives the sort its real name, while this one moves a card.
    act(() => useWorkspaceStore.getState().upsertMotivatorSort(mot("mot_a", { person: "Samira" })));
    fireEvent.click(screen.getByRole("button", { name: "Move Honour up" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const [saved] = ws().motivatorSorts ?? [];
    expect(saved.person).toBe("Samira");
    expect(saved.order[0]).toBe("honour");
    expect(screen.getByLabelText("Whose sort (optional)")).toHaveValue("Samira");
  });

  it("orders the cards with named Move buttons, announced once, and saves with and without a name", async () => {
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    expect(
      screen.getByText("Move the cards until the top one matters most to you.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move Honour up" }));
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Moved Honour up, 1 of 10.")
    );
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    const [first] = ws().motivatorSorts ?? [];
    expect(first.kind).toBe("personal");
    expect(first.order.slice(0, 3)).toEqual(["honour", "curiosity", "acceptance"]);
    expect(first).not.toHaveProperty("person");
    expect(screen.getByText("Saved the sort.")).toBeInTheDocument();
    expect(logged(MANAGEMENT_KIT_ACTIONS.SORT_SAVED)).toEqual([
      { action: "sort_saved", payload: { practice: "motivators", kind: "personal", moves: 0 } },
    ]);
    // The person note says what Amr sees.
    expect(screen.getByText(PERSON_SORT_NOTE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New sort" }));
    fireEvent.change(screen.getByLabelText("Whose sort (optional)"), {
      target: { value: "Sam" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    expect((ws().motivatorSorts ?? []).map((s) => s.person ?? "").sort()).toEqual(["", "Sam"]);
    const list = screen.getByRole("list", { name: "Saved sorts" });
    expect(within(list).getByText(/^No name, /)).toBeInTheDocument();
    expect(within(list).getByText(/^Sam, /)).toBeInTheDocument();
    expect(JSON.stringify(logs)).not.toContain("Sam");
  });

  it("asks how a change moves each card, and offers each moved-down card's question and the 1:1 link", async () => {
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    expect(screen.queryByRole("group", { name: /How the change moves it/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("A change to sort against (optional)"), {
      target: { value: "Moving to a new team" },
    });
    const curiosity = screen.getByRole("group", { name: "How the change moves it: Curiosity" });
    fireEvent.click(within(curiosity).getByRole("radio", { name: "Less of it" }));
    expect(screen.getByText("Talk about it")).toBeInTheDocument();
    expect(screen.getByText("What would you love to dig into next?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the 1:1 Meeting Tracker" })).toHaveAttribute(
      "href",
      "/one-on-one"
    );
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    expect(ws().motivatorSorts?.[0]).toMatchObject({
      change: "Moving to a new team",
      moves: { curiosity: -1 },
    });
    expect(logged(MANAGEMENT_KIT_ACTIONS.SORT_SAVED).at(-1)?.payload).toMatchObject({ moves: 1 });
  });

  it("links a real teammate, never an example one", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Sam"), member(exampleId("m2"), "Lee (example)")],
    });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    const who = screen.getByLabelText("Whose sort (optional)");
    fireEvent.change(who, { target: { value: "sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    expect(ws().motivatorSorts?.[0]).toMatchObject({ teamMemberId: "m1" });
    fireEvent.click(screen.getByRole("button", { name: "New sort" }));
    fireEvent.change(screen.getByLabelText("Whose sort (optional)"), {
      target: { value: "Lee (example)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    const ex = (ws().motivatorSorts ?? []).find((s) => s.person === "Lee (example)");
    expect(ex).toBeDefined();
    expect(ex).not.toHaveProperty("teamMemberId");
  });

  it("deletes a sort with Undo and focus on the next, and opens one again; an example reads only", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        mot("mot_a", { person: "Ana", date: "2026-11-22" }),
        mot("mot_b", { person: "Bo", date: "2026-11-21" }),
        mot(exampleId("mot"), { person: "Rania (example)", date: "2026-11-01" }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: /^Delete sort: Ana/ }));
    expect((ws().motivatorSorts ?? []).map((s) => s.id)).toEqual(["mot_b", exampleId("mot")]);
    expect(lastToastId()).toBe("mk-sort-remove-mot_a");
    expect(logged(MANAGEMENT_KIT_ACTIONS.SORT_REMOVED)).toEqual([
      { action: "sort_removed", payload: { practice: "motivators" } },
    ]);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Open: Bo/ })).toHaveFocus());
    undoLast();
    expect(ws().motivatorSorts).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /^Open: Rania \(example\)/ }));
    expect(
      screen.getByText("An example sort, shown read only. Use New sort to make your own.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move Honour up" })).toBeNull();
  });

  it("goes back to a new sort when Clear example takes away the example sort it shows", async () => {
    const readOnlyLine = "An example sort, shown read only. Use New sort to make your own.";
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Open: Rania \(example\)/ }));
    expect(screen.getByText(readOnlyLine)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    await waitFor(() => expect(screen.queryByText(readOnlyLine)).toBeNull());
    expect(screen.getByRole("heading", { name: "My sort" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save sort" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move Honour up" })).toBeEnabled();
    expect(screen.getByLabelText("A change to sort against (optional)")).toHaveValue("");
  });

  it("brings an unsaved sort back with Undo after New sort or Open, and says nothing when all is saved", async () => {
    useWorkspaceStore.setState({ motivatorSorts: [mot("mot_a", { person: "Ana" })] });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    const who = () => screen.getByLabelText("Whose sort (optional)");
    const change = () => screen.getByLabelText("A change to sort against (optional)");
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    // Nothing in the form yet, then a sort opened and left as it is: nothing to lose.
    press("New sort");
    press(/^Open: Ana/);
    press("New sort");
    expect(toastSpy).not.toHaveBeenCalled();
    fireEvent.change(who(), { target: { value: "Sam" } });
    press("Move Honour up");
    press("New sort");
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Started a new sort");
    expect(who()).toHaveValue("");
    undoLast();
    expect(who()).toHaveValue("Sam");
    await waitFor(() => expect(change()).toHaveFocus());
    press(/^Open: Ana/);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toMatch(/^Opened “Ana, /);
    expect(who()).toHaveValue("Ana");
    // Typed on since: the first one comes back whole, and this one has its own Undo.
    fireEvent.change(change(), { target: { value: "A new team" } });
    undoLast();
    expect([(who() as HTMLInputElement).value, (change() as HTMLInputElement).value]).toEqual([
      "Sam",
      "",
    ]);
    press("Save sort");
    expect(ws().motivatorSorts).toHaveLength(2);
    expect(ws().motivatorSorts?.find((x) => x.person === "Sam")?.order[0]).toBe("honour");
    undoLast();
    // Back on Ana's sort, so a save goes there.
    press("Save changes");
    expect(ws().motivatorSorts?.find((x) => x.id === "mot_a")).toMatchObject({
      person: "Ana",
      change: "A new team",
    });
    // Saved again: nothing to lose.
    toastSpy.mockClear();
    press("New sort");
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("brings what was changed on a deleted sort back with it", async () => {
    useWorkspaceStore.setState({ motivatorSorts: [mot("mot_a", { person: "Ana" })] });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: /^Open: Ana/ }));
    const change = () => screen.getByLabelText("A change to sort against (optional)");
    fireEvent.change(change(), { target: { value: "A new team" } });
    fireEvent.click(screen.getByRole("button", { name: /^Delete sort: Ana/ }));
    expect(change()).toHaveValue("");
    undoLast();
    expect(change()).toHaveValue("A new team");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(ws().motivatorSorts).toMatchObject([{ id: "mot_a", change: "A new team" }]);
  });

  it("compares two saved sorts side by side, each card's change in place", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        mot("mot_a", { person: "Ana", order: ["status", ...MOTIVATOR_IDS.slice(0, 9)] }),
        mot("mot_b", { person: "Bo", change: "New team", moves: { curiosity: 1 } }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    expect(screen.getByRole("combobox", { name: "First sort" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Second sort" })).toBeInTheDocument();
    expect(screen.getByText("1. Status")).toBeInTheDocument();
    expect(screen.getByText("(more of it)")).toBeInTheDocument();
  });

  it("merges saved sorts only from 3, without names, into a team view", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        mot("mot_a", { person: "Ana" }),
        mot("mot_b", { person: "Bo" }),
        mot(exampleId("mot"), { person: "Rania (example)" }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    const merge = screen.getByRole("button", { name: "Merge saved sorts" });
    expect(merge).toBeDisabled();
    // Nothing is made yet, so the line never says it was.
    expect(merge).toHaveAccessibleDescription(
      "There are 2 sorts saved. A team view needs at least 3. Save more sorts, or order the cards together live."
    );
    expect(screen.queryByText(/Made from 2 saved sorts/)).toBeNull();
    act(() => ws().upsertMotivatorSort(mot("mot_c", { person: "Cy" })));
    expect(screen.getByRole("button", { name: "Merge saved sorts" })).toHaveAccessibleDescription(
      "Makes the team's view from the 3 sorts saved: each card's average place, without names."
    );
    fireEvent.click(screen.getByRole("button", { name: "Merge saved sorts" }));
    expect(
      screen.getByText("Saved the team's view. Made from 3 saved sorts, without names.")
    ).toBeInTheDocument();
    const team = (ws().motivatorSorts ?? []).find((s) => s.kind === "team");
    expect(team).toMatchObject({ source: "sorts", ballots: 3 });
    // Its id is random, so it can hold "Bo" or "Cy" by chance: look at everything but the id.
    expect(JSON.stringify({ ...team, id: "" })).not.toMatch(/Ana|Bo|Cy|person/);
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED)).toEqual([
      { action: "round_saved", payload: { practice: "motivators", ballots: 3, source: "sorts" } },
    ]);
    const views = screen.getByRole("list", { name: "Team views" });
    expect(within(views).getByText("Made from 3 saved sorts, without names.")).toBeInTheDocument();
    expect(lastToastId()).toBe(`mk-merge-${team!.id}`);
  });

  it("keeps its live round mounted on another tab, and turns every other live round off with the reason", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({
      delegationBoards: [board("dlg_a", [area("a1", "The release date")])],
    });
    await renderPage();
    await openTab("Motivators", /^My sort/);
    const before = panel.mounts;
    const slot = screen
      .getByRole("heading", { name: /^The team's view/ })
      .closest("[data-live-slot]") as HTMLElement;
    fireEvent.click(within(slot).getByRole("button", { name: "Go live" }));
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED)).toEqual([
      { action: "round_started", payload: { practice: "motivators", items: 10 } },
    ]);
    expect(screen.getByRole("tab", { name: "Motivators · live" })).toBeInTheDocument();
    tab(/^Delegation/);
    expect(panel.mounts).toBe(before);
    expect(screen.getByText("A live Moving Motivators round is open.")).toBeInTheDocument();
    expect(screen.getByText("End the live Moving Motivators round first.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the live round" }));
    expect(screen.getByRole("tab", { name: "Motivators · live" })).toHaveAttribute(
      "data-state",
      "active"
    );
    expect(panel.mounts).toBe(before);
  });

  it("says why the change round can't run yet", async () => {
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: "How the change moves them" }));
    expect(screen.getByText("Type the change first.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("The change (optional)"), {
      target: { value: "New office" },
    });
    expect(
      screen.getByText(
        "Save a team's view first: order the cards together, or merge the saved sorts."
      )
    ).toBeInTheDocument();
  });

  it("never adds the change round to the example's team view", async () => {
    useWorkspaceStore.setState({
      motivatorSorts: [
        mot(exampleId("mot-team"), {
          kind: "team",
          points: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
          ballots: 5,
          source: "room",
        }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    fireEvent.change(screen.getByLabelText("The change (optional)"), {
      target: { value: "New office" },
    });
    fireEvent.click(screen.getByRole("button", { name: "How the change moves them" }));
    expect(
      screen.getByText(
        "Save a team's view first: order the cards together, or merge the saved sorts."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Adds how the change moves each card/)).toBeNull();
    // A real team view: the round adds to it.
    act(() =>
      ws().upsertMotivatorSort(
        mot("mot_team", { kind: "team", date: "2026-11-10", ballots: 4, source: "room" })
      )
    );
    expect(
      screen.getByText("Adds how the change moves each card to the team's view of 10 Nov 2026.")
    ).toBeInTheDocument();
  });

  it("exports the sort with its credit, and shows the practice's credit at the foot", async () => {
    await renderPage({ boards: false });
    await openTab("Motivators", /^My sort/);
    expect(
      await screen.findByRole("link", { name: /Moving Motivators is a Management 3\.0 practice/ })
    ).toHaveAttribute("href", "https://management30.com/");
    const md = screen.getAllByTestId("export-markdown")[0];
    expect(md.textContent).toContain("1. Curiosity");
    expect(md.textContent).toContain("Moving Motivators is a Management 3.0 practice");
  });
});

describe("values", () => {
  it("words the values sort's person note for what a connected AI agent sees of it (appended for owner approval, D14)", () => {
    expect(VALUES_SORT_NOTE).toBe(
      "A sort with a name says what matters to that person. Save one under a name only if they agree, and delete it when they ask. It's saved in this browser, and in your account too when you're signed in. An AI agent you connect sees only how many sorts there are and, from 3 sorts with a top five, how many top fives hold each value, never a name or one person's sort."
    );
    expect(VALUES_SORT_NOTE).not.toMatch(/[—–]| - |average order/);
    expect(meritTotalsLine(4, 3)).toBe("From 4 slips, in name order. They show from 3 slips.");
    expect(meritTotalsLine(1, 3)).toBe("From 1 slip, in name order. They show from 3 slips.");
    const leaf = readFileSync(
      join(process.cwd(), "src/lib/site/management-kit-disclosure.ts"),
      "utf8"
    );
    expect(leaf.trimEnd()).toMatch(/\/\/ Chains append their own constants below this line\.$/);
  });

  it("sorts values into piles and a top five, adds values of one's own, and saves", async () => {
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    expect(
      screen.getByText("Put values in Matters most first, then pick five.")
    ).toBeInTheDocument();
    openMenu("Move to…: Openness");
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters most" }));
    openMenu("Move to…: Fun");
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters most" }));
    openMenu("Move to…: Top five: Fun");
    fireEvent.click(screen.getByRole("menuitem", { name: "My top five" }));
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "Patience" } });
    fireEvent.click(screen.getByRole("button", { name: "Add value" }));
    expect(screen.getByRole("button", { name: "Move to…: Patience" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "openness" } });
    fireEvent.click(screen.getByRole("button", { name: "Add value" }));
    expect(screen.getByText("That value is in the deck already.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    const [saved] = ws().valuesSorts ?? [];
    expect(saved).toMatchObject({
      piles: { openness: "most", fun: "most" },
      top: ["fun"],
      custom: [{ id: "own-1", name: "Patience" }],
    });
    expect(logged(MANAGEMENT_KIT_ACTIONS.SORT_SAVED).at(-1)?.payload).toEqual({
      practice: "values",
      kind: "personal",
      moves: 2,
    });
    // The person note says what Amr sees of values sorts: counts of top fives, not an order.
    expect(screen.getByText(VALUES_SORT_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(PERSON_SORT_NOTE)).toBeNull();
    // Back out of Matters most: out of the top five too.
    openMenu("Move to…: Fun");
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters less" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(ws().valuesSorts?.[0].top).toEqual([]);
  });

  it("brings an unsaved values sort back with Undo after New sort", async () => {
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "New sort" }));
    expect(toastSpy).not.toHaveBeenCalled();
    openMenu("Move to…: Openness");
    fireEvent.click(screen.getByRole("menuitem", { name: "Matters most" }));
    fireEvent.click(screen.getByRole("button", { name: "New sort" }));
    expect(screen.queryByRole("button", { name: "Move to…: Top five: Openness" })).toBeNull();
    undoLast();
    expect(screen.getByRole("button", { name: "Move to…: Top five: Openness" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save sort" }));
    expect(ws().valuesSorts?.[0].piles).toEqual({ openness: "most" });
  });

  it("goes back to a new sort when Clear example takes away the example sort it shows", async () => {
    const readOnlyLine = "An example sort, shown read only. Use New sort to make your own.";
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Open values sort: No name/ }));
    expect(screen.getByText(readOnlyLine)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    await waitFor(() => expect(screen.queryByText(readOnlyLine)).toBeNull());
    expect(
      screen.getByText("Put each value in a pile. A value left in Not sorted yet isn't counted.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save sort" })).toBeInTheDocument();
    expect(
      screen.getByText("Put values in Matters most first, then pick five.")
    ).toBeInTheDocument();
  });

  it("makes the shortlist from saved sorts only from 3, else by hand, and saves the set", async () => {
    useWorkspaceStore.setState({
      valuesSorts: [
        vals("vals_a", ["openness", "focus"]),
        vals("vals_b", ["openness", "fun"]),
        // Saved with piles but no top five: it never makes up the 3.
        vals("vals_x", [], { piles: { calm: "some" } }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "New value set" }));
    const make = screen.getByRole("button", { name: "Make the shortlist" });
    expect(make).toBeDisabled();
    expect(
      screen.getByText(
        "It needs at least 3 saved sorts with a top five (there are 2). Pick the shortlist by hand below."
      )
    ).toBeInTheDocument();
    act(() => ws().upsertValuesSort(vals("vals_c", ["focus", "openness"])));
    fireEvent.click(screen.getByRole("button", { name: "Make the shortlist" }));
    expect(screen.getByRole("checkbox", { name: /^Openness/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Fun" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "What we work by" } });
    fireEvent.click(screen.getByRole("button", { name: "Create set" }));
    const [set] = ws().teamValueSets ?? [];
    expect(set).toMatchObject({
      shortlist: ["openness", "focus", "fun"],
      counts: { openness: 3, focus: 2, fun: 1 },
      ballots: 3,
      source: "sorts",
    });
    expect(logged(MANAGEMENT_KIT_ACTIONS.TEAM_VALUES_SAVED)).toEqual([
      { action: "team_values_saved", payload: { setId: set.id, shortlist: 3 } },
    ]);
    expect(screen.getByText(TEAM_VALUES_KICKOFF_NOTE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Kickoff" })).toHaveAttribute("href", "/kickoff");
  });

  it("says when 3 sorts' top fives hold too few values for a shortlist", async () => {
    useWorkspaceStore.setState({
      valuesSorts: [
        vals("vals_a", ["openness"]),
        vals("vals_b", ["openness"]),
        vals("vals_c", ["openness"]),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "New value set" }));
    expect(screen.getByRole("button", { name: "Make the shortlist" })).toBeDisabled();
    expect(
      screen.getByText(
        "The saved sorts' top fives hold fewer than 2 of the deck's values. Pick the shortlist by hand below."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/It needs at least 3 saved sorts/)).toBeNull();
  });

  it("reads each score with its unit agreeing with the number", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [
        valueSet({
          points: { openness: 1, focus: 9, courage: 0, fun: 2 },
          ballots: 3,
          source: "room",
        }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const items = () =>
      within(screen.getByRole("list", { name: "The shortlist" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent);
    expect(items()).toEqual([
      "Focus · 9 points",
      "Fun · 2 points",
      "Openness · 1 point",
      "Courage · 0 points",
    ]);
    act(() =>
      ws().upsertTeamValueSet(
        valueSet({
          counts: { openness: 1, focus: 3, courage: 0, fun: 0 },
          ballots: 4,
          source: "hands",
        })
      )
    );
    expect(items().slice(0, 2)).toEqual(["Focus · 3 hands", "Openness · 1 hand"]);
    act(() =>
      ws().upsertTeamValueSet(
        valueSet({ counts: { openness: 3, focus: 1 }, ballots: 3, source: "sorts" })
      )
    );
    expect(items().slice(0, 2)).toEqual(["Openness · 3 top fives", "Focus · 1 top five"]);
  });

  it("saves a value set's title and shortlist set back after another tab changed them", async () => {
    const start = valueSet();
    const elsewhere = valueSet({ title: "Ours", shortlist: ["openness", "focus", "courage"] });
    useWorkspaceStore.setState({ teamValueSets: [start] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const title = () => screen.getByLabelText("Title");
    const shortlist = () => screen.getByRole("group", { name: /^Shortlist \(/ });
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit value set: What we work by" }));
      act(() => ws().upsertTeamValueSet(elsewhere));
      expect(title()).toHaveValue("Ours");
      expect(within(shortlist()).getByRole("checkbox", { name: "Fun" })).not.toBeChecked();
    };
    open();
    fireEvent.change(title(), { target: { value: "What we work by" } });
    fireEvent.click(within(shortlist()).getByRole("checkbox", { name: "Fun" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storedSet()).toMatchObject({ title: start.title, shortlist: start.shortlist });
    // Left alone, the other tab's title and shortlist stay.
    open();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(storedSet()).toMatchObject({ title: "Ours", shortlist: elsewhere.shortlist });
  });

  it("closes the value set form when its set is deleted elsewhere, instead of editing the next one", async () => {
    const other = valueSet({ id: "tvs_b", title: "How we meet", date: "2026-11-01" });
    useWorkspaceStore.setState({ teamValueSets: [valueSet(), other] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "Edit value set: What we work by" }));
    expect(screen.getByLabelText("Title")).toHaveValue("What we work by");
    act(() => ws().removeTeamValueSet("tvs_a"));
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit value set: How we meet" })).toBeInTheDocument();
    expect(ws().teamValueSets).toEqual([other]);
  });

  it("refuses a shortlist under 2 values", async () => {
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "New value set" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Ours" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Fun" }));
    fireEvent.click(screen.getByRole("button", { name: "Create set" }));
    expect(
      await screen.findByText("Pick at least 2 values for the shortlist.")
    ).toBeInTheDocument();
    expect(ws().teamValueSets).toEqual([]);
  });

  it("doesn't save hands typed as text the browser can't read as 0", async () => {
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const form = await screen.findByRole("form", { name: "Count hands" });
    fireEvent.change(within(form).getByLabelText("Focus"), { target: { value: "3" } });
    fireEvent.change(within(form).getByLabelText("People there"), { target: { value: "4" } });
    unread(within(form).getByLabelText("Openness"));
    fireEvent.click(within(form).getByRole("button", { name: "Save the hands" }));
    expect(storedSet()).not.toHaveProperty("counts");
    expect(within(form).getByLabelText("Openness")).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(within(form).getByLabelText("Openness")).toHaveFocus());
  });

  it("counts hands on one screen: checked, saved with Undo", async () => {
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const form = await screen.findByRole("form", { name: "Count hands" });
    fireEvent.change(within(form).getByLabelText("Openness"), { target: { value: "3" } });
    fireEvent.change(within(form).getByLabelText("People there"), { target: { value: "2" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save the hands" }));
    expect(await within(form).findByText(/Results show from 3 people/)).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("People there"), { target: { value: "4" } });
    fireEvent.change(within(form).getByLabelText("Focus"), { target: { value: "2" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save the hands" }));
    expect(storedSet()).toMatchObject({
      counts: { openness: 3, focus: 2, courage: 0, fun: 0 },
      ballots: 4,
      source: "hands",
    });
    expect(lastToastId()).toBe("mk-hands-tvs_a");
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED).at(-1)?.payload).toEqual({
      practice: "values",
      ballots: 4,
      source: "hands",
    });
    undoLast();
    expect(storedSet()).not.toHaveProperty("counts");
  });

  it("checks the new top values when hands are counted again with as many people", async () => {
    const first = { counts: { openness: 3, focus: 2, courage: 1, fun: 0 }, ballots: 4 };
    useWorkspaceStore.setState({ teamValueSets: [valueSet({ ...first, source: "hands" })] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const boxes = () => within(screen.getByRole("group", { name: "Values to agree" }));
    expect(boxes().getByRole("checkbox", { name: /Openness/ })).toBeChecked();
    const again = { openness: 0, focus: 2, courage: 1, fun: 4 };
    act(() => useWorkspaceStore.getState().upsertTeamValueSet({ ...storedSet()!, counts: again }));
    expect(boxes().getByRole("checkbox", { name: /Openness/ })).not.toBeChecked();
    expect(boxes().getByRole("checkbox", { name: /Fun/ })).toBeChecked();
  });

  it("leaves a vote saved over the hands since alone on Undo", async () => {
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const form = await screen.findByRole("form", { name: "Count hands" });
    fireEvent.change(within(form).getByLabelText("Openness"), { target: { value: "3" } });
    fireEvent.change(within(form).getByLabelText("People there"), { target: { value: "4" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save the hands" }));
    const { counts: _c, ...rest } = storedSet()!;
    void _c;
    const vote = { points: { openness: 1, focus: 9, courage: 2, fun: 0 }, ballots: 5 };
    act(() =>
      useWorkspaceStore.getState().upsertTeamValueSet({ ...rest, ...vote, source: "room" })
    );
    undoLast();
    expect(storedSet()).toMatchObject({ ...vote, source: "room" });
  });

  it("agrees values with the top three checked, logs the milestone with a cheer, and goes back to draft with Undo", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [
        valueSet({ points: { openness: 2, focus: 9, courage: 6, fun: 1 }, ballots: 3 }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const agree = screen.getByRole("group", { name: "Values to agree" });
    expect(within(agree).getByRole("checkbox", { name: "Focus" })).toBeChecked();
    expect(within(agree).getByRole("checkbox", { name: "Courage" })).toBeChecked();
    expect(within(agree).getByRole("checkbox", { name: "Openness" })).toBeChecked();
    expect(within(agree).getByRole("checkbox", { name: "Fun" })).not.toBeChecked();
    fireEvent.click(within(agree).getByRole("checkbox", { name: "Openness" }));
    fireEvent.click(screen.getByRole("button", { name: "Agree these values" }));
    expect(storedSet()?.agreed).toEqual(["focus", "courage"]);
    expect(logged(MANAGEMENT_KIT_ACTIONS.VALUES_AGREED)).toEqual([
      { action: "values_agreed", payload: { setId: "tvs_a", count: 2 } },
    ]);
    expect(cheers).toEqual([["management-kit", "agreed"]]);
    // Agreed: no vote, no editing the shortlist.
    expect(
      screen.getByText("These values are agreed. Use Back to draft to vote again.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit value set: What we work by" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Back to draft" }));
    expect(storedSet()?.agreed).toEqual([]);
    expect(lastToastId()).toBe("mk-values-agree-tvs_a");
    undoLast();
    expect(storedSet()?.agreed).toEqual(["focus", "courage"]);
  });

  it("leaves values agreed again since alone when Back to draft is undone", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [valueSet({ agreed: ["focus", "courage"] })],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(await screen.findByRole("button", { name: "Back to draft" }));
    act(() =>
      useWorkspaceStore.getState().upsertTeamValueSet({ ...storedSet()!, agreed: ["fun"] })
    );
    undoLast();
    expect(storedSet()?.agreed).toEqual(["fun"]);
  });

  it("says nothing wrong when Back to draft was pressed twice and both are undone", async () => {
    useWorkspaceStore.setState({ teamValueSets: [valueSet({ agreed: ["focus", "courage"] })] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const draft = async () =>
      fireEvent.click(await screen.findByRole("button", { name: "Back to draft" }));
    await draft();
    act(() =>
      useWorkspaceStore.getState().upsertTeamValueSet({ ...storedSet()!, agreed: ["courage"] })
    );
    await draft();
    undoLast();
    // Agreed as it was before the second press, so nothing stayed undone.
    expect(storedSet()?.agreed).toEqual(["courage"]);
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^(Kept|Not undone)/), {
      kind: "warning",
    });
  });

  it("drafts lines without AI, adding nothing until accepted, and a line to fill in can't be sent", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [
        valueSet({
          shortlist: ["openness", "own-1"],
          custom: [{ id: "own-1", name: "Patience" }],
          agreed: ["openness", "own-1"],
        }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    // A visitor with AI off: the AI line stays hidden.
    expect(screen.queryByText(BEHAVIOURS_AI_LINE)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use the cards' lines" }));
    const list = (await screen.findByText("Suggested lines")).closest("section") as HTMLElement;
    expect(storedSet()?.lines).toBeUndefined();
    fireEvent.click(within(list).getByRole("button", { name: /^Add all/ }));
    expect(storedSet()?.lines?.map((l) => l.text)).toEqual([
      "We share bad news the day we learn it.",
      "We show unfinished work to get feedback early.",
      "We show Patience when we [say what we do].",
    ]);
    expect(lastToastId()).toBe("mk-lines-accept-tvs_a");
    expect(logged(MANAGEMENT_KIT_ACTIONS.BEHAVIOURS_DRAFTED)).toEqual([
      { action: "behaviours_drafted", payload: { setId: "tvs_a", source: "cards", count: 3 } },
    ]);
    expect(screen.getByText("Fill in the brackets first.")).toBeInTheDocument();
    undoLast();
    expect(storedSet()?.lines).toBeUndefined();
  });

  it("starts each set's lines afresh: suggestions asked for one set never show on another", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [
        valueSet({
          id: "tvs_a",
          title: "Set A",
          date: "2026-11-22",
          agreed: ["openness", "focus"],
        }),
        valueSet({
          id: "tvs_b",
          title: "Set B",
          date: "2026-11-21",
          shortlist: ["openness", "trust", "fun"],
          agreed: ["openness", "trust"],
        }),
      ],
    });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "Use the cards' lines" }));
    expect(await screen.findByText("Suggested lines")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Value set" }), {
      target: { value: "tvs_b" },
    });
    expect(screen.getByRole("heading", { name: "Set B" })).toBeInTheDocument();
    expect(screen.queryByText("Suggested lines")).toBeNull();
    expect(
      screen.queryByText("Nothing new to suggest: the set already has these lines.")
    ).toBeNull();
    expect(storedSet("tvs_b")?.lines).toBeUndefined();
  });

  it("asks Amr only once a value is agreed, with its line while AI will send", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const ask = await screen.findByRole("button", { name: "Ask Amr what it looks like" });
    expect(ask).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(BEHAVIOURS_AI_LINE)).toBeInTheDocument();
    fireEvent.click(ask);
    expect((await screen.findAllByText("Agree at least one value first.")).length).toBeGreaterThan(
      0
    );
  });

  it("edits and deletes a line with Undo and focus, and sends one to the Working Agreement", async () => {
    useWorkspaceStore.setState({
      teamValueSets: [
        valueSet({
          agreed: ["openness"],
          lines: [
            { id: "l1", valueId: "openness", text: "We share early." },
            { id: "l2", valueId: "openness", text: "We show drafts." },
          ],
        }),
      ],
    });
    await loadSendToMenuItems();
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    fireEvent.click(screen.getByRole("button", { name: "Edit line: We share early." }));
    const edit = screen.getByLabelText("Line: We share early.");
    fireEvent.change(edit, { target: { value: "We share bad news early." } });
    fireEvent.submit(edit.closest("form")!);
    expect(storedSet()?.lines?.[0].text).toBe("We share bad news early.");
    fireEvent.click(screen.getByRole("button", { name: "Delete line: We share bad news early." }));
    expect(storedSet()?.lines?.map((l) => l.id)).toEqual(["l2"]);
    expect(lastToastId()).toBe("mk-line-remove-l1");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit line: We show drafts." })).toHaveFocus()
    );
    undoLast();
    expect(storedSet()?.lines).toHaveLength(2);
    const sends = screen.getAllByRole("button", { name: /^Send to/ });
    expect(sends.length).toBeGreaterThan(0);
    expect(sends[0]).not.toBeDisabled();
  });

  it("holds its live round's set when Amr deletes it, and asks before a new set ends the room", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const slot = screen
      .getByRole("heading", { name: /^Vote on the shortlist/ })
      .closest("[data-live-slot]") as HTMLElement;
    fireEvent.click(within(slot).getByRole("button", { name: "Go live" }));
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_STARTED)).toEqual([
      { action: "round_started", payload: { practice: "values", items: 4 } },
    ]);
    expect(screen.getByRole("tab", { name: "Values · live" })).toBeInTheDocument();
    const picker = screen.getByRole("combobox", { name: "Value set" });
    expect(picker).toBeDisabled();
    expect(picker).toHaveAccessibleDescription("End the live round to change this.");
    // From outside the page: the room stays, and nobody's phone was told it ended.
    act(() => ws().removeTeamValueSet("tvs_a"));
    expect(
      screen.getByText(
        "This round's value set isn't here any more, so its results can't be saved. Use End room when you're done."
      )
    ).toBeInTheDocument();
    expect(panel.ends).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "New value set" }));
    await answerAsk("End the round");
    await waitFor(() => expect(panel.ends).toBe(1));
    expect(await screen.findByRole("button", { name: "Create set" })).toBeInTheDocument();
  });

  it("asks the shortlist it opened on, and saves nothing once Amr has changed it", async () => {
    panel.stub = true;
    useWorkspaceStore.setState({ teamValueSets: [valueSet()] });
    await renderPage({ boards: false });
    await openTab("Values", /^My values/);
    const slot = screen
      .getByRole("heading", { name: /^Vote on the shortlist/ })
      .closest("[data-live-slot]") as HTMLElement;
    fireEvent.click(within(slot).getByRole("button", { name: "Go live" }));
    const asked = () =>
      within(within(slot).getByRole("list", { name: "Ranked in the round" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent);
    expect(asked()).toEqual(["Openness", "Focus", "Courage", "Fun"]);
    // Amr (or a sync) swaps a value while the room is open: the round keeps its own.
    act(() =>
      ws().upsertTeamValueSet({
        ...storedSet()!,
        shortlist: ["openness", "focus", "courage", "trust"],
      })
    );
    expect(asked()).toEqual(["Openness", "Focus", "Courage", "Fun"]);
    fireEvent.click(within(slot).getByRole("button", { name: "Save the ranked round" }));
    expect(
      within(slot).getByText(
        "The shortlist changed during the round. Nothing was saved. Use End room, then vote on the new shortlist."
      )
    ).toBeInTheDocument();
    expect(storedSet()).not.toHaveProperty("points");
    expect(logged(MANAGEMENT_KIT_ACTIONS.ROUND_SAVED)).toEqual([]);
  });

  it("opens a person's sort from ?doc=", async () => {
    useWorkspaceStore.setState({
      valuesSorts: [vals("vals_a", ["calm"], { person: "Ana" })],
    });
    window.history.replaceState(null, "", "/management-kit?doc=vals_a");
    await renderPage({ boards: false });
    expect(
      await screen.findByRole("heading", { name: /^My values: Ana/ }, LOADED)
    ).toBeInTheDocument();
  });
});

describe("celebration grid tab", () => {
  const GRID = retroFormats.find((f) => f.id === CELEBRATION_GRID_FORMAT_ID)!;
  const retro = (id: string, over: Partial<RetroBoard> = {}) =>
    ({
      id,
      format: GRID,
      phase: "write",
      cards: [{ id: `${id}-c`, columnKey: "experiment-worked", text: "Pair on tests", votes: 1 }],
      userVotes: 0,
      timerSeconds: 0,
      timerRunning: false,
      discussingIndex: 0,
      ...over,
    }) as unknown as RetroBoard;

  const openGrid = async () => {
    tab(PRACTICE_NAMES.grid);
    await screen.findByRole("link", { name: "Start one in the Retro Board" }, LOADED);
  };

  it("says where to start with no grid retro, and credits the practice once", async () => {
    useWorkspaceStore.setState({ retroBoards: [] });
    await renderPage({ boards: false });
    await openGrid();
    expect(
      screen.getByText("No Celebration Grid retro yet. Start one in the Retro Board.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start one in the Retro Board" })).toHaveAttribute(
      "href",
      "/retro"
    );
    expect(screen.getByText("Pick Celebration Grid as the format.")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Celebration Grid is a Management 3\.0 practice/ })
    ).toHaveLength(1);
  });

  it("shows the newest grid retro and lists the older ones by date", async () => {
    useWorkspaceStore.setState({
      retroBoards: [
        retro("retro:2026-10-01T00:00:00.000Z", { archivedAt: "2026-10-01T00:00:00.000Z" }),
        retro("retro:current"),
      ],
    });
    await renderPage({ boards: false });
    await openGrid();
    expect(screen.getByText(/The newest: Current retro, 1 card/)).toBeInTheDocument();
    expect(screen.getByText("Most to learn here")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Earlier grids" })).toBeInTheDocument();
    expect(screen.getByText("Archived on 1 Oct 2026")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Celebration Grid is a Management 3\.0 practice/ })
    ).toHaveLength(1);
  });
});

describe("merit money", () => {
  /** What a row says, as it is read out: the initials drawn on a person's badge are hidden. */
  const asRead = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return copy.textContent;
  };
  const people = (names: string[]) => {
    const input = screen.getByLabelText("People sharing the points");
    for (const n of names) {
      fireEvent.change(input, { target: { value: n } });
      fireEvent.keyDown(input, { key: "Enter" });
    }
  };
  const slip = (amounts: Record<string, string>) => {
    for (const [name, v] of Object.entries(amounts)) {
      fireEvent.change(screen.getByLabelText(name), { target: { value: v } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Add slip" }));
  };
  const start = async (names = ["Zoë", "ada", "Bilal"]) => {
    await renderPage({ boards: false });
    await openTab(PRACTICE_NAMES.merit, PRACTICE_NAMES.merit);
    people(names);
    fireEvent.click(screen.getByRole("button", { name: "Start counting" }));
  };

  it("checks the set-up: at least 2 people and a whole budget of 10 or more", async () => {
    await renderPage({ boards: false });
    await openTab(PRACTICE_NAMES.merit, PRACTICE_NAMES.merit);
    people(["Ada"]);
    fireEvent.change(screen.getByLabelText("Points each person splits"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start counting" }));
    expect(
      await screen.findByText("Add at least 2 people to share the points among.")
    ).toBeInTheDocument();
    expect(screen.getByText("Enter a whole number from 10 to 9,999.")).toBeInTheDocument();
  });

  it("refuses a slip with text the browser can't read, rather than count it as 0", async () => {
    await start();
    for (const [name, v] of Object.entries({ Zoë: "60", ada: "40" })) {
      fireEvent.change(screen.getByLabelText(name), { target: { value: v } });
    }
    const box = screen.getByLabelText("Bilal");
    unread(box);
    fireEvent.click(screen.getByRole("button", { name: "Add slip" }));
    expect(screen.getByText("Enter a whole number, 0 or more.")).toBeInTheDocument();
    expect(screen.getByText("No slips added yet.")).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveFocus());
  });

  it("gives the slips back with Undo after a look at Totals only, and keeps the keyboard's place", async () => {
    await start();
    await waitFor(() => expect(screen.getByLabelText("Zoë")).toHaveFocus());
    slip({ Zoë: "0", ada: "60", Bilal: "40" });
    slip({ Zoë: "50", ada: "0", Bilal: "50" });
    fireEvent.click(screen.getByRole("button", { name: "Totals only" }));
    expect(screen.queryByText("2 slips added.")).toBeNull();
    expect(lastToastId()).toBe("mk-merit-mode");
    undoLast();
    expect(screen.getByText("2 slips added.")).toBeInTheDocument();
    slip({ Zoë: "30", ada: "70", Bilal: "0" });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "The totals" })).toHaveFocus());
    expect(screen.getByRole("table")).toHaveTextContent(/ada130 pts/);
    fireEvent.click(screen.getByRole("button", { name: "Back to the slips" }));
    await waitFor(() => expect(screen.getByLabelText("Zoë")).toHaveFocus());
    const undo = screen.getByRole("button", { name: "Undo last slip" });
    undo.focus();
    fireEvent.click(undo);
    expect(undo).toBeDisabled();
    await waitFor(() => expect(document.body).not.toHaveFocus());
  });

  it("doesn't put the slips back over totals shown since, or into a round started over", async () => {
    await start();
    slip({ Zoë: "0", ada: "60", Bilal: "40" });
    fireEvent.click(screen.getByRole("button", { name: "Totals only" }));
    for (const [name, v] of Object.entries({ Zoë: "100", ada: "100", Bilal: "100" })) {
      fireEvent.change(screen.getByLabelText(name), { target: { value: v } });
    }
    fireEvent.change(screen.getByLabelText("How many slips"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByRole("table")).toHaveTextContent(/Zoë100 pts/);
    undoLast();
    expect(screen.getByRole("table")).toHaveTextContent(/Zoë100 pts/);
    // Started over: the slips of the last round don't come back into the new one.
    fireEvent.click(screen.getByRole("button", { name: "Back to the slips" }));
    fireEvent.click(screen.getByRole("button", { name: "Paper slips" }));
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start counting" }));
    undoLast();
    expect(await screen.findByText("No slips added yet.")).toBeInTheDocument();
  });

  it("types paper slips, undoes the last, shows nothing before 3, then the totals in name order once", async () => {
    await start();
    expect(
      screen.getByText("Split 100 pts among your teammates. Leave yourself out.")
    ).toBeInTheDocument();
    expect(screen.getByText(MERIT_SLIPS_NOTE)).toBeInTheDocument();
    slip({ Zoë: "0", ada: "60", Bilal: "30" });
    expect(
      screen.getByText("A slip gives out all 100 pts: this one is 10 pts short.")
    ).toBeInTheDocument();
    slip({ Bilal: "40" });
    expect(screen.getByText("1 slip added.")).toBeInTheDocument();
    slip({ Zoë: "50", ada: "0", Bilal: "50" });
    fireEvent.click(screen.getByRole("button", { name: "Undo last slip" }));
    expect(screen.getByText("1 slip added.")).toBeInTheDocument();
    slip({ Zoë: "50", ada: "0", Bilal: "50" });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    // No promise that a slip can't be worked out: with 3 people, it can.
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^The totals show from 3 slips\. You've added 2\.$/
    );
    slip({ Zoë: "30", ada: "70", Bilal: "0" });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map(asRead)).toEqual(["ada130 pts43%", "Bilal90 pts30%", "Zoë80 pts27%"]);
    expect(screen.queryByText(/top|most points/i)).toBeNull();
    await waitFor(() =>
      expect(logged(MANAGEMENT_KIT_ACTIONS.MERIT_COUNTED)).toEqual([
        { action: "merit_counted", payload: { recipients: 3, slips: 3 } },
      ])
    );
    // Nothing reaches the workspace.
    expect(ws().motivatorSorts).toEqual([]);
    expect(ws().teamValueSets).toEqual([]);
    expect(JSON.stringify(useWorkspaceStore.getState())).not.toContain("Bilal");
  });

  it("takes totals added up on paper, and splits a pool so the parts add up", async () => {
    await start(["Ada", "Bo"]);
    fireEvent.click(screen.getByRole("button", { name: "Totals only" }));
    fireEvent.change(screen.getByLabelText("Ada"), { target: { value: "200" } });
    fireEvent.change(screen.getByLabelText("Bo"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("How many slips"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^The totals show from 3 slips\. You've entered 2\.$/
    );
    fireEvent.change(screen.getByLabelText("How many slips"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Split a pool (optional)"), {
      target: { value: "100" },
    });
    expect(screen.getByText(MERIT_POOL_NOTE)).toBeInTheDocument();
    expect(screen.getByText("66.67")).toBeInTheDocument();
    expect(screen.getByText("33.33")).toBeInTheDocument();
    // A comma can mean two things, so the page says what it read.
    fireEvent.change(screen.getByLabelText("Split a pool (optional)"), {
      target: { value: "1,234" },
    });
    expect(screen.getByText("Read as 1,234.00.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Split a pool (optional)"), {
      target: { value: "1000,50" },
    });
    expect(screen.getByText("Read as 1,000.50.")).toBeInTheDocument();
    expect(screen.getByText("667.00")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Split a pool (optional)"), {
      target: { value: "1.234" },
    });
    expect(screen.getByText("Enter a number, with at most 2 decimals.")).toBeInTheDocument();
  });

  it("asks who handed in a slip when one is missing, and holds the pool back until then", async () => {
    await start(["Ana", "Ben", "Cleo", "Dev", "Eli"]);
    // Everybody praised the same; Eli hands no slip in.
    for (const writer of ["Ana", "Ben", "Cleo", "Dev"]) {
      slip(
        Object.fromEntries(
          ["Ana", "Ben", "Cleo", "Dev", "Eli"].map((n) => [n, n === writer ? "0" : "25"])
        )
      );
    }
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.change(screen.getByLabelText("Split a pool (optional)"), {
      target: { value: "1000" },
    });
    const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1).map(asRead);
    expect(rows()).toEqual([
      "Ana75 pts19%",
      "Ben75 pts19%",
      "Cleo75 pts19%",
      "Dev75 pts19%",
      "Eli100 pts25%",
    ]);
    expect(
      screen.getByText(/^4 slips for 5 people\. The share of anyone who didn't hand one in/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Split a pool (optional)")).toHaveAccessibleDescription(
      "The pool is split once you've ticked who handed in a slip."
    );
    const who = screen.getByRole("group", { name: "Who handed in a slip?" });
    expect(screen.getByRole("status")).toHaveTextContent("Tick the 4 who did");
    for (const n of ["Ana", "Ben", "Cleo"]) {
      fireEvent.click(within(who).getByRole("checkbox", { name: n }));
    }
    expect(screen.getByRole("status")).toHaveTextContent("3 ticked, 1 more to tick.");
    expect(screen.queryByRole("columnheader", { name: "Of the pool" })).toBeNull();
    // The fourth slip may be from somebody who isn't on the list: no tick would ever fit.
    const notListed = "Did someone who isn't on the list hand one in? Start over with them on it.";
    expect(screen.getByText(notListed)).toBeInTheDocument();
    fireEvent.click(within(who).getByRole("checkbox", { name: "Dev" }));
    expect(screen.queryByText(notListed)).toBeNull();
    expect(rows()).toEqual([
      "Ana75 pts20%200.00",
      "Ben75 pts20%200.00",
      "Cleo75 pts20%200.00",
      "Dev75 pts20%200.00",
      "Eli100 pts20%200.00",
    ]);
    expect(screen.getByLabelText("Split a pool (optional)")).not.toHaveAccessibleDescription();
    const exported = screen.getByTestId("export-markdown");
    expect(exported).toHaveTextContent("4 of 5 people handed in a slip.");
    // The page keeps the points; beside the shares in a file they would show it was Eli.
    expect(exported).toHaveTextContent("| Eli | 20% | 200.00 |");
    // Eli's slip turns up: everybody's is in, so there is nothing left to ask.
    fireEvent.click(screen.getByRole("button", { name: "Back to the slips" }));
    slip({ Ana: "25", Ben: "25", Cleo: "25", Dev: "25", Eli: "0" });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.queryByRole("group", { name: "Who handed in a slip?" })).toBeNull();
    expect(rows()[4]).toBe("Eli100 pts20%200.00");
    // Who handed one in never leaves the page's own state.
    expect(JSON.stringify(useWorkspaceStore.getState())).not.toContain("Cleo");
  });

  it("says the slip line with a symbol, and keeps the round across tabs", async () => {
    await renderPage({ boards: false });
    await openTab(PRACTICE_NAMES.merit, PRACTICE_NAMES.merit);
    people(["Ada", "Bo"]);
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "$" } });
    fireEvent.click(screen.getByRole("button", { name: "Start counting" }));
    expect(
      screen.getByText("Split $100 among your teammates. Leave yourself out.")
    ).toBeInTheDocument();
    tab("Values");
    tab(PRACTICE_NAMES.merit);
    expect(
      screen.getByText("Split $100 among your teammates. Leave yourself out.")
    ).toBeInTheDocument();
  });

  it("offers everyone on the team, never an example teammate", async () => {
    useWorkspaceStore.setState({
      teamMembers: [
        member("m1", "Sam"),
        member("m2", "Kit"),
        member(exampleId("m3"), "Lee (example)"),
      ],
    });
    await renderPage({ boards: false });
    await openTab(PRACTICE_NAMES.merit, PRACTICE_NAMES.merit);
    fireEvent.click(screen.getByRole("button", { name: "Add everyone on the team (2)" }));
    const chips = screen.getByRole("list", { name: "People sharing the points" });
    expect(within(chips).getAllByRole("listitem").map(asRead)).toEqual(["Sam", "Kit"]);
  });

  it("keeps a round being counted when Load example runs on another tab, and through Clear example", async () => {
    await start(["Ada", "Bo", "Cy"]);
    slip({ Ada: "0", Bo: "60", Cy: "40" });
    expect(screen.getByText("1 slip added.")).toBeInTheDocument();
    await openTab("Motivators", /^My sort/);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect((ws().motivatorSorts ?? []).length).toBeGreaterThan(0));
    // Let the example's lazily loaded counting code settle before looking.
    await act(async () => {
      await import("@/lib/management-kit/merit");
    });
    tab(PRACTICE_NAMES.merit);
    expect(screen.getByText("Among: Ada, Bo, Cy")).toBeInTheDocument();
    expect(screen.getByText("1 slip added.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().motivatorSorts).toEqual([]);
    expect(screen.getByText("Among: Ada, Bo, Cy")).toBeInTheDocument();
    expect(screen.getByText("1 slip added.")).toBeInTheDocument();
  });

  it("loads the example's round on one screen, never logged, and Clear example empties it", async () => {
    await renderPage({ boards: false });
    await openTab(PRACTICE_NAMES.merit, PRACTICE_NAMES.merit);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(
      screen.getByText("From 4 slips, in name order. They show from 3 slips.")
    ).toBeInTheDocument();
    await waitFor(() => expect(logged(MANAGEMENT_KIT_ACTIONS.MERIT_COUNTED)).toEqual([]));
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(await screen.findByRole("button", { name: "Start counting" })).toBeInTheDocument();
    expect(ws().motivatorSorts).toEqual([]);
    expect(ws().teamValueSets).toEqual([]);
  });
});
