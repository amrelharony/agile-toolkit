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
import {
  DOD_DOC_ID,
  dodAppliesTo,
  doneWithoutDod,
  normalizeDefinitionOfDone,
  withRequired,
} from "@/lib/dod/model";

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
  it("uses the explicit zero from the sprint board for the completion suggestion", () => {
    useWorkspaceStore.setState({ stories: [story("zero", "Review", 0)] });
    render(<Harness />);
    expect(pointsField().value).toBe("0");
    close();
    expect(sprint().pointsCompleted).toBe(0);
  });
  it("follows a board update while the dialog is open and preserves a typed override", () => {
    render(<Harness />);
    expect(pointsField().value).toBe("21");
    act(() => state().upsertStory({ ...stored("export"), status: "done", points: 0.25 }));
    expect(pointsField().value).toBe("21.25");
    fireEvent.change(pointsField(), { target: { value: "20.5" } });
    act(() => state().upsertStory({ ...stored("export"), status: "in_progress" }));
    expect(pointsField().value).toBe("20.5");
  });

  it("records the latest board total when nobody has overridden it", () => {
    render(<Harness />);
    act(() => state().upsertStory({ ...stored("export"), status: "done", points: 5 }));
    close();
    expect(sprint().pointsCompleted).toBe(26);
  });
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

  it("counts only ticks of what the team requires today", () => {
    // The one tick is of a criterion since removed, or of an optional one:
    // that team doesn't tick its cards either.
    const only = (id: string) => [
      story("card", "Pay by card", 8, ticked(id)),
      story("refunds", "Refunds", 8),
    ];
    const doc = { items: [...DOD.items, need("c9", "Demo recorded", false)] };
    expect(doneWithoutDod(only("gone"), doc as never)).toEqual([]);
    expect(doneWithoutDod(only("c9"), doc as never)).toEqual([]);
    expect(doneWithoutDod(only("c1"), doc as never)).toHaveLength(2);
  });

  it("holds today's Definition of Done against open sprints and the last to close", () => {
    const at = (id: string, status: Sprint["status"], endDate: string): Sprint => ({
      id,
      name: id,
      startDate: "2026-11-01",
      endDate,
      pointsPlanned: 10,
      status,
    });
    const sprints = [
      at("open", "active", "2026-12-18"),
      at("last", "completed", "2026-12-04"),
      at("older", "completed", "2026-11-20"),
    ];
    expect(sprints.map((s) => dodAppliesTo(s, sprints))).toEqual([true, true, false]);
  });
});

describe("a criterion that became required after the stories were done", () => {
  const S12: Sprint = {
    ...S7,
    id: "s12",
    name: "Sprint 12",
    startDate: "2026-11-23",
    endDate: "2026-12-04",
    status: "completed",
    pointsCompleted: 15,
  };
  const done = (title: string, doneAt?: string) =>
    story(title, title, 5, { sprintId: "s12", doneAt, ...ticked("c1", "c2") });
  const DONE = [
    done("Card payments", "2026-12-01T13:00:00.000Z"),
    done("Refunds", "2026-12-02T13:00:00.000Z"),
    done("Receipts", "2026-12-04T13:00:00.000Z"),
  ];
  const ALL = ["Card payments", "Refunds", "Receipts"];
  /** Whose cards miss "Accessibility checked", required since then. */
  const missing = (since?: string, stories: Story[] = DONE, sprint: Sprint = S12) =>
    doneWithoutDod(
      stories,
      { items: [...DOD.items, { ...need("a11y", "Accessibility checked"), since }] },
      sprint
    ).map((s) => s.title);

  it("isn't held against a closed sprint, whose own retro added it", () => {
    expect(missing("2026-12-07T09:00:00.000Z")).toEqual([]);
    // On the day it closed, an hour after the last story was done.
    expect(missing("2026-12-04T14:00:00.000Z")).toEqual([]);
    expect(missing("2026-12-04T14:00:00.000Z", DONE, { ...S12, status: "cancelled" })).toEqual([]);
  });

  it("is held against the stories done after it", () => {
    expect(missing("2026-12-02T09:00:00.000Z")).toEqual(["Refunds", "Receipts"]);
    expect(missing("2026-12-04T12:59:00.000Z")).toEqual(["Receipts"]);
    expect(missing("2026-11-20T09:00:00.000Z")).toEqual(ALL);
  });

  it("counts as it did in an open sprint, and when nothing says since when", () => {
    for (const status of ["active", "planned"] as const) {
      expect(missing("2026-12-07T09:00:00.000Z", DONE, { ...S12, status })).toEqual(ALL);
    }
    expect(missing(undefined)).toEqual(ALL);
    expect(missing("last Friday")).toEqual(ALL);
  });

  it("goes by the moment, whatever the clock it was written on", () => {
    // 15:00 in Athens is 13:00 UTC, before 14:00; 10:00 in New York is after.
    const at = (doneAt: string) => missing("2026-12-04T14:00:00.000Z", [done("Refunds", doneAt)]);
    expect(at("2026-12-04T15:00:00.000+02:00")).toEqual([]);
    expect(at("2026-12-04T10:00:00.000-05:00")).toEqual(["Refunds"]);
  });

  it("goes by the sprint's last day, on the team's clock, for a story that doesn't say when", () => {
    const old = [done("Refunds")];
    expect(missing("2026-12-03T09:00:00.000Z", old)).toEqual(["Refunds"]);
    expect(missing("2026-12-07T09:00:00.000Z", old)).toEqual([]);
    // Half past eleven at night, UTC, on the last day: the next day in Athens.
    const late = "2026-12-04T23:30:00.000Z";
    const before = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      process.env.TZ = "Europe/Athens";
      expect(missing(late, old)).toEqual([]);
      process.env.TZ = "America/New_York";
      expect(missing(late, old)).toEqual(["Refunds"]);
    } finally {
      process.env.TZ = before;
    }
    // A sprint without real dates has no last day to go by.
    expect(missing("2026-12-07T09:00:00.000Z", old, { ...S12, endDate: "" })).toEqual(["Refunds"]);
  });

  it("says since when only while it is required", () => {
    const docs = need("c3", "Docs", false);
    const required = withRequired(docs, true, "2026-12-04T14:00:00.000Z");
    expect(required).toEqual({ ...docs, required: true, since: "2026-12-04T14:00:00.000Z" });
    // Required already: the first moment stays, and an old one gets none.
    expect(withRequired(required, true, "2026-12-09T09:00:00.000Z")).toBe(required);
    expect(withRequired(DOD.items[0], true, "2026-12-09T09:00:00.000Z")).toBe(DOD.items[0]);
    expect(withRequired(required, false, "2026-12-09T09:00:00.000Z")).toEqual(docs);
    const read = (c: object) => normalizeDefinitionOfDone({ items: [c] }).items[0].since;
    expect(read(required)).toBe("2026-12-04T14:00:00.000Z");
    expect(read({ ...required, required: false })).toBeUndefined();
    expect(read({ ...required, since: "last Friday" })).toBeUndefined();
  });
});
