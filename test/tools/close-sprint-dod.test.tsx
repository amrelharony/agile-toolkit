/**
 * Closing a sprint with done stories that miss the Definition of Done. They
 * counted in full and nothing at the close or in the Sprint Review said so.
 * Now the close names each one with what it still needs and a box to send it
 * back; they stay done unless the team ticks it. A team that doesn't tick
 * the criteria on its cards sees no difference.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useRef } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { DodCriterion, Sprint, Story } from "@/lib/stores/workspace-types";
import { DOD_DOC_ID, doneWithoutDod } from "@/lib/dod/model";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    dismiss: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
vi.mock("@/lib/gamification/signal", () => ({ signalGamification: vi.fn() }));

import { CloseSprintDialog, type CarryOverPlan } from "@/components/sprints/close-sprint-dialog";
import { carryOverLine, closeSprint, type ClosedSprint } from "@/app/(tools)/sprint/close";
import { undoable } from "@/lib/utils/undoable";

const S7: Sprint = {
  id: "s7",
  name: "Sprint 7",
  startDate: "2026-12-07",
  endDate: "2026-12-18",
  pointsPlanned: 24,
  status: "active",
};
const S8: Sprint = {
  ...S7,
  id: "s8",
  name: "Sprint 8",
  startDate: "2026-12-21",
  endDate: "2027-01-01",
  status: "planned",
};
const need = (id: string, label: string, required = true): DodCriterion =>
  ({ id, label, category: "code", required }) as DodCriterion;
const DOD = {
  id: DOD_DOC_ID,
  items: [need("c1", "Code reviewed"), need("c2", "Tests pass"), need("c3", "Docs", false)],
  history: [],
};
const story = (id: string, title: string, points: number, over: Partial<Story> = {}): Story =>
  ({
    id,
    title,
    points,
    status: "done",
    sprintId: "s7",
    doneAt: "2026-12-16T10:00:00.000Z",
    ...over,
  }) as Story;
const ticked = (...checked: string[]) => ({
  dodChecks: { checked, updatedAt: "2026-12-16T10:00:00.000Z" },
});
const BOARD: Story[] = [
  story("card", "Pay by card", 8, ticked("c1", "c2")),
  story("refunds", "Refunds", 8, ticked("c2")),
  story("receipts", "Receipts", 5),
  story("export", "Export", 3, { status: "in_progress", doneAt: undefined }),
];

const state = () => useWorkspaceStore.getState();
const sprint = () => state().sprints.find((s) => s.id === "s7")!;
const stored = (id: string) => state().stories.find((s) => s.id === id)!;
const plans: (CarryOverPlan | undefined)[] = [];

function Harness() {
  const current = useWorkspaceStore((s) => s.sprints.find((x) => x.id === "s7"));
  const stories = useWorkspaceStore((s) => s.stories);
  const sprints = useWorkspaceStore((s) => s.sprints);
  const last = useRef<ClosedSprint | null>(null);
  if (!current) return null;
  return (
    <CloseSprintDialog
      open
      onOpenChange={() => {}}
      sprint={current}
      series={undefined}
      mode="close"
      stories={stories}
      sprints={sprints}
      onConfirm={(points, plan) => {
        plans.push(plan);
        undoable({
          label: "Closed",
          description: carryOverLine(plan),
          apply: () => {
            last.current = closeSprint("s7", points, plan);
          },
          revert: () => last.current?.revert(),
        });
      }}
    />
  );
}

const missing = () => screen.queryByRole("list", { name: /miss the Definition of Done/ });
const pointsField = () => screen.getByLabelText(/^Completed points/) as HTMLInputElement;
const sendBack = (title: string) =>
  screen.getByRole("checkbox", { name: `Back to the backlog: ${title}` });
const close = () => fireEvent.click(screen.getByRole("button", { name: "Close sprint" }));

beforeEach(() => {
  toastSpy.mockClear();
  plans.length = 0;
  useWorkspaceStore.setState({
    sprints: [S7, S8],
    stories: BOARD.map((s) => ({ ...s })),
    sprintGoals: [],
    sprintSeries: [],
    definitionsOfDone: [DOD as never],
  });
});

describe("closing a sprint", () => {
  it("names the done stories that miss the DoD, and keeps them done by default", () => {
    render(<Harness />);
    const rows = within(missing()!).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Refunds");
    expect(rows[0]).toHaveTextContent("Still needs Code reviewed.");
    expect(rows[1]).toHaveTextContent("Still needs Code reviewed and Tests pass.");
    expect(pointsField().value).toBe("21");
    fireEvent.click(screen.getByRole("radio", { name: /Into Sprint 8/ }));
    close();
    // Nothing is blocked or changed on its own.
    expect(sprint()).toMatchObject({ status: "completed", pointsCompleted: 21 });
    expect(stored("refunds")).toMatchObject({ status: "done", sprintId: "s7" });
    expect(stored("export").sprintId).toBe("s8");
  });

  it("sends back the ones ticked: their points go, and one Undo restores it all", () => {
    render(<Harness />);
    fireEvent.click(sendBack("Refunds"));
    expect(pointsField().value).toBe("13");
    expect(
      screen.getByText(
        /the done stories add up to 21 points, 13 points without the one you send back/
      )
    ).toBeInTheDocument();
    fireEvent.click(sendBack("Receipts"));
    expect(pointsField().value).toBe("8");
    fireEvent.click(sendBack("Receipts"));
    fireEvent.click(screen.getByRole("radio", { name: /Into Sprint 8/ }));
    close();
    expect(sprint().pointsCompleted).toBe(13);
    expect(stored("refunds").status).toBe("backlog");
    expect(stored("refunds").sprintId).toBeUndefined();
    // What was ticked on its card stays ticked.
    expect(stored("refunds").dodChecks?.checked).toEqual(["c2"]);
    expect(stored("receipts").status).toBe("done");
    const [, options] = toastSpy.mock.calls.at(-1)!;
    expect(options.description).toBe(
      "1 unfinished story moved to Sprint 8. 1 done story went back to the backlog to meet the Definition of Done."
    );
    act(() => options.action.onClick());
    expect(sprint()).toMatchObject({ status: "active" });
    expect(stored("refunds")).toMatchObject({ status: "done", sprintId: "s7" });
    expect(stored("refunds").doneAt).toBe("2026-12-16T10:00:00.000Z");
    expect(stored("export").sprintId).toBe("s7");
  });

  it("leaves a number the team typed alone", () => {
    render(<Harness />);
    fireEvent.change(pointsField(), { target: { value: "20" } });
    fireEvent.click(sendBack("Refunds"));
    expect(pointsField().value).toBe("20");
  });

  it("can send one back when nothing is unfinished", () => {
    useWorkspaceStore.setState({ stories: BOARD.slice(0, 3).map((s) => ({ ...s })) });
    render(<Harness />);
    fireEvent.click(sendBack("Receipts"));
    close();
    expect(plans[0]).toMatchObject({
      target: "later",
      stories: [],
      sendBack: [{ id: "receipts" }],
    });
    expect(sprint().pointsCompleted).toBe(16);
    expect(stored("receipts").status).toBe("backlog");
  });
});

describe("who sees it", () => {
  it("nobody without required criteria, and no team that doesn't tick its cards", () => {
    useWorkspaceStore.setState({
      definitionsOfDone: [{ ...DOD, items: [need("c3", "Docs", false)] } as never],
    });
    const { unmount } = render(<Harness />);
    expect(missing()).toBeNull();
    unmount();
    // No tick on any card of the sprint: every story would look undone.
    useWorkspaceStore.setState({
      definitionsOfDone: [DOD as never],
      stories: BOARD.map((s) => ({ ...s, dodChecks: undefined })),
    });
    render(<Harness />);
    expect(missing()).toBeNull();
    expect(pointsField().value).toBe("21");
  });

  it("reads the sprint's own cards", () => {
    expect(doneWithoutDod(BOARD, DOD as never).map((s) => s.id)).toEqual(["refunds", "receipts"]);
    expect(doneWithoutDod([], DOD as never)).toEqual([]);
    expect(doneWithoutDod([BOARD[0]], DOD as never)).toEqual([]);
  });
});
