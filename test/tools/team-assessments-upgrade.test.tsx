import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound, RetroBoard } from "@/lib/stores/workspace-types";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";

/**
 * Team Assessments' page: the empty state and the example (loaded, cleared
 * with Undo, the run panel held back while it shows), the ten checks in
 * family order with unique "Use {name}" names and `?instrument=` (waiting
 * while a round is live), a live round's start and save (with Undo) and
 * what stays put while it's open, count entry holding thin statements
 * back, the paper-only sensitive checks, one phone passed round, each
 * round's verdict, Compare with, the summary without AI (kept with Undo,
 * closed while presenting, absent when nothing scores), Talk about it at
 * the retro (sent, live, refused for examples), rename, redate and delete
 * with Undo and focus after, `?round=`, the export and the trend.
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
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/team-assessments",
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
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

/** The vote kit's panel, faked: its props are read straight off, and its buttons drive the room. */
const kit = vi.hoisted(() => ({
  props: null as null | Record<string, unknown>,
  result: null as unknown,
  undo: null as null | false | (() => void),
}));
vi.mock("@/components/collab/vote-room/vote-round-panel", () => {
  function VoteRoundPanel(props: Record<string, unknown>) {
    kit.props = props;
    const also = props.alsoOneScreen as { description: ReactNode; action: ReactNode } | undefined;
    const live = props.onLiveChange as (l: { minN: number; unsaved: boolean } | null) => void;
    return (
      <div data-testid="vote-round-panel">
        <button type="button" onClick={() => live({ minN: props.minN as number, unsaved: false })}>
          Fake open
        </button>
        <button type="button" onClick={() => live({ minN: props.minN as number, unsaved: true })}>
          Fake reveal
        </button>
        <button type="button" onClick={() => live(null)}>
          Fake close
        </button>
        <button
          type="button"
          onClick={() => {
            kit.undo = (props.onSave as (r: unknown) => false | (() => void))(kit.result);
          }}
        >
          Fake save
        </button>
        {also && (
          <div data-testid="also-one-screen">
            {also.description}
            {also.action}
          </div>
        )}
      </div>
    );
  }
  return { VoteRoundPanel };
});

import { TeamAssessmentsClient } from "@/app/(tools)/team-assessments/team-assessments-client";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { usePresentation } from "@/components/presentation/presentation-mode";
import { loadInstrument } from "@/lib/assessments/catalog";
import { questionnaireIdOf } from "@/lib/assessments/counts";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/history/event-actions";
import {
  ASSESSMENT_SENSITIVE_HOST_NOTE,
  TEAM_ASSESSMENT_HONESTY_LINE,
  teamAssessmentRoomNote,
} from "@/lib/site/assessment-disclosure";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { every, teamRound } from "../team-assessments/fixtures";

const ws = () => useWorkspaceStore.getState();
const rows = () => ws().assessmentRounds ?? [];
const LOADED = { timeout: 5000 };

const checks = new Map<string, AssessmentInstrument>();
beforeAll(async () => {
  await loadSendToMenuItems();
  for (const id of ["five-layers", "team-conditions", "fluency-zones", "westrum", "zombie-scrum"]) {
    checks.set(id, (await loadInstrument(id))!);
  }
  await import("@/components/collab/vote-room/vote-round-panel");
  await import("@/components/assessments/summary-panel");
});
const c = (id: string) => checks.get(id)!;

/** A revealed vote result of `inst`: every statement answered at point index `i` by `ballots`. */
function resultOf(
  inst: AssessmentInstrument,
  ballots: number,
  i: number,
  o: Partial<VoteRoundResult> = {}
): VoteRoundResult {
  return {
    roundId: "r1",
    tool: "team-assessments",
    questionnaireId: questionnaireIdOf(inst),
    title: inst.name,
    scale: inst.scale,
    closedAt: "2026-11-30T10:00:00.000Z",
    minN: 3,
    ballots,
    source: "live",
    questions: inst.items.map((item) => {
      const d = new Array<number>(inst.scale.points.length).fill(0);
      d[i] = ballots;
      return { id: item.id, text: item.text, responses: ballots, distribution: d };
    }),
    ...o,
  } as VoteRoundResult;
}

const seed = (...rounds: AssessmentRound[]) =>
  useWorkspaceStore.setState({ assessmentRounds: rounds });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <TeamAssessmentsClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

/** Wait for the checks to load, then pick one. */
async function use(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Use ${name}` }, LOADED));
  await screen.findByTestId("vote-round-panel", {}, LOADED);
}

const verdict = () => screen.getByTestId("team-verdict").textContent;
const lastUndo = () => undo.all[undo.all.length - 1];

/** jsdom has no ResizeObserver; the send menu's popper measures with one. */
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

beforeEach(() => {
  stubResizeObserver();
  undo.all = [];
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  kit.props = null;
  kit.result = null;
  kit.undo = null;
  toastSpy.mockClear();
  toastSpy.success.mockClear();
  toastSpy.info.mockClear();
  toastSpy.error.mockClear();
  window.history.replaceState(null, "", "/team-assessments");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  usePresentation.setState({ presenting: false });
  useWorkspaceStore.setState({
    assessmentRounds: [],
    retroBoards: [],
    impediments: [],
    sprints: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Team Assessments: empty state and the example", () => {
  it("starts empty, with the honesty line and Load an example", async () => {
    renderPage();
    expect(screen.getByText(TEAM_ASSESSMENT_HONESTY_LINE)).toBeInTheDocument();
    expect(
      screen.getByText("No rounds yet. Choose a check below, or load an example.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load an example" })).toBeInTheDocument();
    expect(screen.getByText("Choose a check above to run a round of it.")).toBeInTheDocument();
  });

  it("loads the example, holds the run panel back, and clears it with Undo", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows().every((r) => r.id.startsWith("example-"))).toBe(true);
    expect(await screen.findByText(/Example data\./)).toBeInTheDocument();
    // The newest example round shows, with its verdict.
    await waitFor(() =>
      expect(verdict()).toBe(
        "Start with Open debate (3.19 of 5): it's the first layer from the base below 3.5."
      )
    );
    // Nothing from the example is sent: the round's own send and its kept focus
    // lines are all off, and the reason shows once on the page.
    await waitFor(() =>
      expect(screen.getAllByText("Example rounds can't be sent.")).toHaveLength(1)
    );
    expect(
      within(screen.getAllByRole("region", { name: "Summary" })[0]).getByText(
        "Example rounds can't be sent."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Send to… Talk about/ })).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "Use Six team conditions" }, LOADED));
    expect(
      screen.getByText("Clear the example to run a round with your team.")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("vote-round-panel")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(rows()).toEqual([]);
    expect(lastUndo()).toMatchObject({
      label: "Cleared the example",
      id: "team-assessments-example-cleared",
    });
    act(() => lastUndo().revert());
    expect(rows()).toHaveLength(3);
  });

  it("clears only its own example rounds, never another tool's in the shared collection", async () => {
    // Team Types keeps its example load rounds in the same collection.
    const other = teamRound(c("zombie-scrum"), every(c("zombie-scrum"), 3), {
      id: exampleId("team-types-load"),
      toolId: "team-topologies",
    });
    seed(other);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(rows()).toHaveLength(4));
    fireEvent.click(await screen.findByRole("button", { name: "Clear example" }));
    expect(rows()).toEqual([other]);
    act(() => lastUndo().revert());
    expect(rows()).toHaveLength(4);
  });
});

describe("Team Assessments: choosing a check", () => {
  it("lists the ten checks in family order, each with a unique Use button", async () => {
    renderPage();
    const buttons = await screen.findAllByRole("button", { name: /^Use / }, LOADED);
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Use Five layers of teamwork",
      "Use Team dynamics",
      "Use Six team conditions",
      "Use Team stage",
      "Use Team journey",
      "Use Culture check",
      "Use Zombie Scrum check",
      "Use Manifesto check",
      "Use Fluency zones",
      "Use AI capabilities",
    ]);
    // The ways, named as the run panel's buttons are.
    expect(
      screen.getAllByText(
        "Run a live round, Enter counts from paper, or Pass one phone round. Results wait for 5 answers."
      )
    ).toHaveLength(5);
    expect(
      screen.getAllByText(
        "Run a live round, Enter counts, or Pass one phone round. Results wait for 3 answers."
      )
    ).toHaveLength(5);
  });

  it("picks a check: the round's details, the room note at its floor, and focus on Run it", async () => {
    renderPage();
    await use("Team stage");
    expect(screen.getByText(teamAssessmentRoomNote(5))).toBeInTheDocument();
    expect(screen.getByLabelText("Round name")).toHaveAttribute("placeholder", "e.g. Q3 check");
    expect(screen.getByText("Leave blank to call it Round 1.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Run it")).toHaveFocus());
    expect(kit.props).toMatchObject({ tool: "team-assessments", kind: "scale", minN: 5 });
  });

  it("opens a check from ?instrument=", async () => {
    window.history.replaceState(null, "", "/team-assessments?instrument=westrum");
    renderPage();
    await screen.findByTestId("vote-round-panel", {}, LOADED);
    expect((kit.props?.questionnaire as { id: string }).id).toBe("westrum:v1");
    expect(window.location.search).toBe("");
  });

  it("counts from paper only on a sensitive check, with the host note", async () => {
    renderPage();
    await use("Five layers of teamwork");
    expect(kit.props).toMatchObject({ paperOnly: true, askOnce: true });
    expect(screen.getByText(ASSESSMENT_SENSITIVE_HOST_NOTE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use Six team conditions" }));
    await waitFor(() => expect(kit.props).toMatchObject({ paperOnly: false, minN: 3 }));
    expect(screen.queryByText(ASSESSMENT_SENSITIVE_HOST_NOTE)).toBeNull();
  });
});

describe("Team Assessments: a live round", () => {
  it("logs its start once, and keeps the check, the example and a link's check waiting while live", async () => {
    renderPage();
    await use("Six team conditions");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(logs.filter((l) => l.action === TEAM_ASSESSMENTS_ACTIONS.ROUND_STARTED)).toEqual([
      {
        action: TEAM_ASSESSMENTS_ACTIONS.ROUND_STARTED,
        payload: { instrument: "team-conditions", audience: "team", items: 12 },
      },
    ]);
    for (const b of screen.getAllByRole("button", { name: /^Use / })) expect(b).toBeDisabled();
    expect(screen.getByText("End the live round to change this.")).toBeInTheDocument();
    const load = screen.getByRole("button", { name: "Load an example" });
    expect(load).toBeDisabled();
    expect(load).toHaveAccessibleDescription("End the live round first.");

    fireEvent.click(screen.getByRole("button", { name: "Fake close" }));
    expect(screen.getByRole("button", { name: "Use Culture check" })).toBeEnabled();
  });

  it("holds a link's check until the live round ends", async () => {
    renderPage();
    await use("Six team conditions");
    fireEvent.click(screen.getByRole("button", { name: "Fake open" }));
    window.history.replaceState(null, "", "/team-assessments?instrument=westrum");
    // Any render reads the new address (as a client navigation would).
    fireEvent.click(screen.getByRole("button", { name: "Fake reveal" }));
    expect(await screen.findByText("Opens after the live round.")).toBeInTheDocument();
    expect((kit.props?.questionnaire as { id: string }).id).toBe("team-conditions:v1");
    fireEvent.click(screen.getByRole("button", { name: "Fake close" }));
    await waitFor(() => expect((kit.props?.questionnaire as { id: string }).id).toBe("westrum:v1"));
    expect(screen.queryByText("Opens after the live round.")).toBeNull();
  });

  it("saves the round's totals with its details, and Undo removes it", async () => {
    renderPage();
    await use("Six team conditions");
    fireEvent.change(screen.getByLabelText("Round name"), { target: { value: "Q4 set-up check" } });
    kit.result = resultOf(c("team-conditions"), 5, 3);
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(rows()).toHaveLength(1);
    const row = rows()[0];
    expect(row).toMatchObject({
      toolId: "team-assessments",
      instrumentId: "team-conditions",
      version: 1,
      name: "Q4 set-up check",
      date: todayLocalISO(),
      audience: "team",
      source: "room",
      responses: 5,
      minN: 3,
    });
    expect(row.id).toMatch(/^asmt_/);
    expect(row.counts["real-1"]).toEqual([0, 0, 0, 5, 0]);
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.ROUND_SAVED,
      payload: {
        roundId: row.id,
        instrument: "team-conditions",
        audience: "team",
        source: "room",
        responses: 5,
      },
    });
    expect(cheers).toEqual([["team-assessments", "result"]]);
    expect(await screen.findByTestId("team-verdict")).toHaveTextContent(
      "Start with A real team: it scored lowest (4 of 5)."
    );
    // The name starts blank again for the next round.
    expect(screen.getByLabelText("Round name")).toHaveValue("");
    expect(typeof kit.undo).toBe("function");
    act(() => (kit.undo as () => void)());
    expect(rows()).toEqual([]);
  });

  it("holds back a statement entered under the floor, and saves nothing when every one is", async () => {
    renderPage();
    await use("Six team conditions");
    const thin = resultOf(c("team-conditions"), 5, 2, { source: "facilitator" });
    thin.questions[0] = { ...thin.questions[0], responses: 2, distribution: [0, 2, 0, 0, 0] };
    kit.result = thin;
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(rows()[0].source).toBe("count");
    expect(rows()[0].counts["real-1"]).toBeUndefined();
    expect(rows()[0].counts["direction-1"]).toEqual([0, 0, 5, 0, 0]);

    kit.result = {
      ...resultOf(c("team-conditions"), 2, 2, { source: "facilitator" }),
      ballots: 3,
    };
    fireEvent.click(screen.getByRole("button", { name: "Fake save" }));
    expect(kit.undo).toBe(false);
    expect(
      screen.getByText("Every statement had fewer than 3 answers, so there is nothing to save.")
    ).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it("saves one phone passed round as a device round", async () => {
    renderPage();
    await use("Six team conditions");
    fireEvent.click(screen.getByRole("button", { name: "Pass one phone round" }));
    const round = await screen.findByTestId("pass-device-round");
    for (let n = 0; n < 3; n++) {
      for (const group of within(round).getAllByRole("radiogroup")) {
        fireEvent.click(within(group).getByRole("radio", { name: "Agree" }));
      }
      fireEvent.click(screen.getByRole("button", { name: "Done, hide my answers" }));
      await screen.findByText(new RegExp(`^${n + 1} ${n === 0 ? "person has" : "people have"}`));
    }
    // Answering on the phone holds the check, as a live room does.
    expect(screen.getByRole("button", { name: "Use Culture check" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));
    expect(rows()[0]).toMatchObject({
      source: "device",
      responses: 3,
      instrumentId: "team-conditions",
    });
  });
});

describe("Team Assessments: results", () => {
  const five = (id: string, date: string, targets: Record<string, number>, o = {}) =>
    teamRound(c("five-layers"), targets, {
      id,
      name: `Round of ${date}`,
      date,
      createdAt: `${date}T10:00:00.000Z`,
      updatedAt: `${date}T10:00:00.000Z`,
      ...o,
    });
  const low = { trust: 3, debate: 3, commit: 3, account: 3, results: 3 };
  const mid = { trust: 4, debate: 3.2, commit: 4, account: 3, results: 4 };

  it("shows the newest round's verdict, compares with the round before, and picks another", async () => {
    seed(
      five("asmt_a", "2026-08-01", low),
      five("asmt_b", "2026-09-01", every(c("five-layers"), 2) as Record<string, number>),
      five("asmt_c", "2026-10-01", mid)
    );
    renderPage();
    await waitFor(() =>
      expect(verdict()).toBe(
        "Start with Open debate (3.2 of 5): it's the first layer from the base below 3.5."
      )
    );
    const compare = screen.getByLabelText("Compare with");
    expect(compare).toHaveValue("asmt_b");
    expect(screen.getByTestId("round-compare")).toHaveTextContent(
      "notable changes against round of 2026-09-01."
    );
    fireEvent.change(compare, { target: { value: "asmt_a" } });
    expect(screen.getByTestId("round-compare")).toHaveTextContent("against round of 2026-08-01.");
    fireEvent.change(screen.getByLabelText("Round"), { target: { value: "asmt_a" } });
    expect(verdict()).toBe(
      "Start with Trust (3 of 5): it's the first layer from the base below 3.5."
    );
    expect(screen.queryByLabelText("Compare with")).toBeNull();
  });

  it("names each round's check in the picker, so two checks' Round 1 read apart", async () => {
    seed(
      five("asmt_a", "2026-10-01", low, { name: "Round 1" }),
      teamRound(c("zombie-scrum"), every(c("zombie-scrum"), 3), {
        id: "asmt_z",
        name: "Round 1",
        date: "2026-10-01",
        createdAt: "2026-10-01T11:00:00.000Z",
        updatedAt: "2026-10-01T11:00:00.000Z",
      })
    );
    renderPage();
    const picker = await screen.findByLabelText("Round");
    expect(
      within(picker)
        .getAllByRole("option")
        .map((o) => o.textContent)
    ).toEqual([
      "Zombie Scrum check · Round 1 · 1 Oct 2026",
      "Five layers of teamwork · Round 1 · 1 Oct 2026",
    ]);
  });

  it("opens a round from ?round=, exports it, and shows the trend's start", async () => {
    seed(
      five("asmt_a", "2026-08-01", low),
      teamRound(c("fluency-zones"), every(c("fluency-zones"), 3), {
        id: "asmt_f",
        date: "2026-10-01",
      })
    );
    window.history.replaceState(null, "", "/team-assessments?round=asmt_a");
    renderPage();
    await waitFor(() => expect(verdict()).toMatch(/^Start with Trust/));
    expect(exported.filename).toBe("team-assessment-five-layers-2026-08-01");
    expect(exported.markdown).toContain(
      "Date: 1 August 2026\nStart with Trust (3 of 5): it's the first layer from the base below 3.5."
    );
    expect(screen.getByText("Save 1 more round to see it over time.")).toBeInTheDocument();
  });

  it("suggests a summary without AI, writes nothing until kept, then keeps it with Undo", async () => {
    seed(five("asmt_a", "2026-08-01", low), five("asmt_c", "2026-10-01", mid));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    expect(rows().every((r) => r.summary === undefined)).toBe(true);
    fireEvent.click(within(list).getByRole("button", { name: /^Keep: The strongest area/ }));
    const kept = rows().find((r) => r.id === "asmt_c")!;
    expect(kept.summary).toMatchObject({ source: "fallback", focus: [] });
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.SUMMARY_SET,
      payload: { roundId: "asmt_c", source: "fallback", focus: 0 },
    });
    expect(lastUndo()).toMatchObject({ id: "assessment-summary-kept" });
    act(() => lastUndo().revert());
    expect(rows().find((r) => r.id === "asmt_c")!.summary).toBeUndefined();
  });

  it("sends a kept focus line on to Retro Actions, and exports where it went", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Suggest without AI" }, LOADED));
    const list = await screen.findByRole("region", { name: "Suggested summary" });
    fireEvent.click(within(list).getByRole("button", { name: /^Keep all/ }));
    const focus = rows()[0].summary!.focus;
    expect(focus.length).toBeGreaterThan(0);
    expect(logs.at(-1)?.payload).toMatchObject({ roundId: "asmt_c", focus: focus.length });
    const line = focus[0];
    fireEvent.keyDown(
      await screen.findByRole("button", { name: new RegExp(`^Send to… ${line.text}`) }),
      { key: "Enter" }
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Retro action" }));
    const card = (ws().retroBoards ?? [])[0].cards[0];
    expect(card).toMatchObject({
      isActionItem: true,
      sourceRef: { tool: "team-assessments", id: `asmt_c:${line.dimensionId}`, doc: "asmt_c" },
    });
    expect(rows()[0].summary!.focus[0].sentTo).toEqual([
      expect.objectContaining({ route: "retro-action", targetId: card.id }),
    ]);
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.ROUND_SENT,
      payload: { roundId: "asmt_c", route: "retro-action" },
    });
    await waitFor(() => expect(exported.markdown).toContain("## Sent to"));
    expect(exported.markdown).toContain(": Retro action");
  });

  it("closes the summary while presenting, behind Show the summary", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    usePresentation.setState({ presenting: true });
    renderPage();
    const show = await screen.findByRole("button", { name: "Show the summary" });
    expect(screen.queryByRole("button", { name: "Suggest without AI" })).toBeNull();
    fireEvent.click(show);
    expect(
      await screen.findByRole("button", { name: "Suggest without AI" }, LOADED)
    ).toBeInTheDocument();
  });

  it("has no summary when nothing in the round scores", async () => {
    seed(five("asmt_c", "2026-10-01", mid, { counts: {} }));
    renderPage();
    await waitFor(() =>
      expect(verdict()).toBe("Nothing in this round has enough answers to read.")
    );
    expect(screen.queryByRole("region", { name: "Summary" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Suggest without AI" })).toBeNull();
  });

  it("talks about the whole round at the retro, live while its card is there", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    renderPage();
    const trigger = await screen.findByRole("button", {
      name: /^Send to… Talk about: Open debate \(Five layers of teamwork\)/,
    });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Talk about it at the retro" }));
    const board = (ws().retroBoards ?? [])[0];
    const card = board.cards[0];
    expect(card).toMatchObject({
      text: "Talk about: Open debate (Five layers of teamwork)",
      sourceRef: { tool: "team-assessments", id: "asmt_c", doc: "asmt_c" },
    });
    expect(rows()[0].sentTo).toEqual([
      expect.objectContaining({ route: "retro-topic", targetId: card.id }),
    ]);
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.ROUND_SENT,
      payload: { roundId: "asmt_c", route: "retro-topic" },
    });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    // The card is deleted on the retro board: the round can be sent again.
    act(() => {
      useWorkspaceStore.setState({
        retroBoards: [{ ...board, cards: [] } as RetroBoard],
      });
    });
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Talk about/ }), {
      key: "Enter",
    });
    expect(
      screen.getByRole("menuitem", { name: "Talk about it at the retro" })
    ).not.toHaveTextContent("Sent");
  });

  it("never sends an example round, saying why", async () => {
    seed(five(exampleId("five"), "2026-10-01", mid));
    renderPage();
    const trigger = await screen.findByRole("button", { name: /^Send to… Talk about/ });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAccessibleDescription("Example rounds can't be sent.");
  });

  it("renames, redates and notes a round with Undo", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    renderPage();
    const editor = await screen.findByRole("region", { name: "This round" });
    fireEvent.change(within(editor).getByLabelText("This round's name"), {
      target: { value: "Autumn check" },
    });
    fireEvent.change(within(editor).getByLabelText("This round's day"), {
      target: { value: "2026-09-30" },
    });
    fireEvent.change(within(editor).getByLabelText("Note"), {
      target: { value: "After the reorganisation" },
    });
    fireEvent.click(within(editor).getByRole("button", { name: "Save changes" }));
    expect(rows()[0]).toMatchObject({
      name: "Autumn check",
      date: "2026-09-30",
      note: "After the reorganisation",
    });
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.ROUND_UPDATED,
      payload: { roundId: "asmt_c", fields: ["name", "date", "note"] },
    });
    expect(lastUndo()).toMatchObject({ id: "team-assessments-round-edited" });
    act(() => lastUndo().revert());
    expect(rows()[0]).toMatchObject({ name: "Round of 2026-10-01", date: "2026-10-01" });
    expect(rows()[0].note).toBeUndefined();

    fireEvent.change(within(editor).getByLabelText("This round's name"), {
      target: { value: " " },
    });
    fireEvent.click(within(editor).getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Name the round.")).toBeInTheDocument();
  });

  it("undoes an edit without undoing a send made after it", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    renderPage();
    const editor = await screen.findByRole("region", { name: "This round" });
    fireEvent.change(within(editor).getByLabelText("Note"), {
      target: { value: "After the reorganisation" },
    });
    fireEvent.click(within(editor).getByRole("button", { name: "Save changes" }));
    const edit = lastUndo();
    expect(edit).toMatchObject({ id: "team-assessments-round-edited" });

    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Talk about/ }), {
      key: "Enter",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Talk about it at the retro" }));
    const card = (ws().retroBoards ?? [])[0].cards[0];
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    act(() => edit.revert());
    expect(rows()[0].note).toBeUndefined();
    expect(rows()[0]).toMatchObject({ name: "Round of 2026-10-01", date: "2026-10-01" });
    expect(rows()[0].sentTo).toEqual([
      expect.objectContaining({ route: "retro-topic", targetId: card.id }),
    ]);
  });

  it("deletes a round with Undo, then focuses the round picker, or the empty state when none are left", async () => {
    seed(five("asmt_a", "2026-08-01", low), five("asmt_c", "2026-10-01", mid));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete round" }));
    expect(rows().map((r) => r.id)).toEqual(["asmt_a"]);
    expect(logs.at(-1)).toEqual({
      action: TEAM_ASSESSMENTS_ACTIONS.ROUND_REMOVED,
      payload: { roundId: "asmt_c", instrument: "five-layers" },
    });
    expect(lastUndo()).toMatchObject({
      label: "Deleted Round of 2026-10-01 (Five layers of teamwork)",
      id: "team-assessments-round-deleted",
    });
    await waitFor(() => expect(screen.getByLabelText("Round")).toHaveFocus());
    act(() => lastUndo().revert());
    expect(
      rows()
        .map((r) => r.id)
        .sort()
    ).toEqual(["asmt_a", "asmt_c"]);

    fireEvent.change(screen.getByLabelText("Round"), { target: { value: "asmt_a" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete round" }));
    fireEvent.change(screen.getByLabelText("Round"), { target: { value: "asmt_c" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete round" }));
    expect(rows()).toEqual([]);
    await waitFor(() =>
      expect(
        screen
          .getByText("No rounds yet. Choose a check below, or load an example.")
          .closest("[tabindex='-1']")
      ).toHaveFocus()
    );
  });

  it("shows no non-error toast", async () => {
    seed(five("asmt_c", "2026-10-01", mid));
    renderPage();
    await screen.findByTestId("team-verdict");
    expect(toastSpy).not.toHaveBeenCalled();
    expect(toastSpy.success).not.toHaveBeenCalled();
    expect(toastSpy.info).not.toHaveBeenCalled();
  });
});
