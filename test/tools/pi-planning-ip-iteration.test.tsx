import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { registry } from "@/lib/actions/registry";

/**
 * A PI's last iteration is for innovation and planning, and it counted as
 * capacity: 125 points against 125 read as exactly full with the buffer
 * gone. A new board now keeps it out of the capacity and flags features in
 * it; a board saved before keeps its numbers until someone switches it.
 */

type ToastOptions = { action?: { label: string; onClick: () => void } };
const toastSpy = vi.hoisted(() =>
  Object.assign(
    vi.fn<(label: string, opts?: ToastOptions) => string>(() => "toast"),
    { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() }
  )
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { PiPlanningClient } from "@/app/(tools)/pi-planning/pi-planning-client";
import {
  PI_STORAGE_KEY,
  normalizePiState,
  type PiItem,
  type PiState,
} from "@/app/(tools)/pi-planning/store";
import { cellLoad, overloads, teamLoad } from "@/app/(tools)/pi-planning/load";
import { piVerdict } from "@/app/(tools)/pi-planning/verdict";
import { toMarkdown } from "@/app/(tools)/pi-planning/markdown";
import { generatePiPlanningPrompts } from "@/lib/ai-prompts/pi-planning";
import "@/lib/actions/tools/pi-planning";

const TODAY = "2026-12-28";
const MAP = { nodes: [], edges: [] };
const feature = (iteration: number, points: number | undefined = 25): PiItem => ({
  id: `f${iteration}`,
  title: `Feature ${iteration + 1}`,
  teamId: "t1",
  iteration,
  kind: "feature",
  ...(points === undefined ? {} : { points }),
});
/** One team of 25 points an iteration with every iteration, the IP one too, full. */
const full = (over: Partial<PiState> = {}): PiState => ({
  teams: [{ id: "t1", name: "Checkout", velocity: 25 }],
  items: [0, 1, 2, 3, 4].map((i) => feature(i)),
  iterations: 5,
  objectives: [],
  ...over,
});
const seed = (s: unknown) => localStorage.setItem(PI_STORAGE_KEY, JSON.stringify(s));
const stored = () => normalizePiState(JSON.parse(localStorage.getItem(PI_STORAGE_KEY)!));
const verdict = (s: PiState) => piVerdict(s, MAP, TODAY);
const renderBoard = () =>
  render(
    <TooltipProvider>
      <PiPlanningClient />
    </TooltipProvider>
  );

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState({ dependencyMaps: [], teamMembers: [], sosEntries: [] });
});

describe("the IP iteration", () => {
  it("isn't capacity: 125 points against 100", () => {
    const s = full({ ipIteration: true });
    expect(teamLoad(s, s.teams[0])).toMatchObject({
      planned: 125,
      capacity: 100,
      pct: 125,
      over: true,
    });
    expect(verdict(s)).toBe(
      "1 team plans 125 feature points against a capacity of 100 (125%); 25 points sit in the IP iteration."
    );
    expect(cellLoad(s, s.teams[0], 4)).toMatchObject({ planned: 25, over: true, ip: true });
    expect(cellLoad(s, s.teams[0], 3)).toMatchObject({ planned: 25, over: false, ip: false });
    expect(overloads(s)).toEqual([
      { teamId: "t1", iteration: 4, planned: 25, capacity: 0, ip: true },
    ]);
  });

  it("free of features, the plan is full at 100%", () => {
    const s = full({ ipIteration: true, items: [0, 1, 2, 3].map((i) => feature(i)) });
    expect(verdict(s)).toBe(
      "1 team plans 100 feature points against a capacity of 100 (100%); no team is over capacity."
    );
    expect(overloads(s)).toEqual([]);
  });

  it("flags a feature nobody sized, and a team without a velocity", () => {
    const unsized = full({
      ipIteration: true,
      items: [feature(0), { ...feature(4), points: undefined }],
    });
    expect(cellLoad(unsized, unsized.teams[0], 4).over).toBe(true);
    expect(verdict(unsized)).toContain("; 1 feature sits in the IP iteration.");
    const none = full({ ipIteration: true, teams: [{ id: "t1", name: "A" }], items: [feature(4)] });
    expect(cellLoad(none, none.teams[0], 4).over).toBe(true);
    expect(cellLoad(none, none.teams[0], 0).over).toBe(false);
  });

  it("a PI of one iteration has none", () => {
    const one = full({ ipIteration: true, iterations: 1, items: [feature(0)] });
    expect(teamLoad(one, one.teams[0])).toMatchObject({ capacity: 25, pct: 100 });
  });

  it("a board saved before keeps its numbers", () => {
    const old = normalizePiState(full());
    expect(old).not.toHaveProperty("ipIteration");
    expect(verdict(old)).toBe(
      "1 team plans 125 feature points against a capacity of 125 (100%); no team is over capacity."
    );
    expect(normalizePiState({ ...full(), ipIteration: "yes" })).not.toHaveProperty("ipIteration");
  });

  it("the Markdown, the AI prompt and the agent say which iteration it is", async () => {
    const s = full({ ipIteration: true });
    const md = toMarkdown(s, MAP, TODAY);
    expect(md).toContain("| Checkout | 125 | 100 | 125% |");
    expect(md).toContain(
      "- Iteration 5, IP (25 pts, should be free of features): Feature 5 (25 pts)"
    );
    const [balance] = generatePiPlanningPrompts({ ...s, overloads: overloads(s), ipIteration: 5 });
    expect(balance.prompt).toContain(
      "Iteration 5 is for innovation and planning (IP): it is meant to stay free of features and isn't counted as capacity."
    );
    seed(s);
    const read = () =>
      registry
        .get("tool.pi_planning.list_state")!
        .handler({}, { userId: "u", source: "agent", squadProfileIds: [] });
    expect(await read()).toMatchObject({ ipIteration: 5 });
    seed(full());
    expect(await read()).toMatchObject({ ipIteration: null });
  });
});

describe("the board", () => {
  const ipSwitch = () =>
    screen.getByRole("switch", {
      name: "Keep the last iteration for innovation and planning (IP)",
    });

  it("an old board asks nothing and changes when someone switches it", () => {
    seed(full());
    renderBoard();
    expect(screen.getByText(/against a capacity of 125 \(100%\)/)).toBeInTheDocument();
    expect(ipSwitch()).not.toBeChecked();
    expect(screen.getByText("Off: all 5 iterations count as capacity.")).toBeInTheDocument();
    fireEvent.click(ipSwitch());
    expect(ipSwitch()).toBeChecked();
    expect(stored().ipIteration).toBe(true);
    expect(screen.getByText(/against a capacity of 100 \(125%\)/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Capacity counts 4 of the 5 iterations; a feature in iteration 5 is flagged."
      )
    ).toBeInTheDocument();
    const cell = within(screen.getByRole("list", { name: "Checkout iterations" })).getAllByRole(
      "heading",
      { level: 4 }
    )[4];
    expect(cell).toHaveTextContent("Iteration 5 · IP");
    expect(
      screen.getByText(
        "Kept for innovation and planning: move its features to an earlier iteration."
      )
    ).toBeInTheDocument();
    fireEvent.click(ipSwitch());
    expect(screen.getByText(/against a capacity of 125 \(100%\)/)).toBeInTheDocument();
  });

  const add = (name: string) => {
    fireEvent.change(screen.getByLabelText(/^Team name/), { target: { value: name } });
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /Add team/ }));
    });
  };

  it("Undo brings an old board's last team back with the capacity it had", () => {
    seed(full({ items: [] }));
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Remove team Checkout" }));
    expect(stored().teams).toEqual([]);
    const undo = toastSpy.mock.calls.at(-1)![1]!.action!;
    add("Mobile");
    expect(stored().ipIteration).toBe(true);
    act(() => undo.onClick());
    expect(
      stored()
        .teams.map((t) => t.name)
        .sort()
    ).toEqual(["Checkout", "Mobile"]);
    expect(stored()).not.toHaveProperty("ipIteration");
  });

  it("the example leaves a switch that was set as it is", () => {
    seed(full({ teams: [], items: [], ipIteration: false }));
    renderBoard();
    fireEvent.click(screen.getAllByRole("button", { name: /Load (an )?example/i })[0]);
    expect(stored().teams.length).toBeGreaterThan(1);
    expect(stored().ipIteration).toBe(false);
  });

  it("a new board starts with it on; a team added to an old one changes nothing", () => {
    const { unmount } = renderBoard();
    add("Mobile");
    expect(stored().ipIteration).toBe(true);
    unmount();
    seed(full());
    renderBoard();
    add("Mobile");
    expect(stored().teams).toHaveLength(2);
    expect(stored()).not.toHaveProperty("ipIteration");
  });
});
