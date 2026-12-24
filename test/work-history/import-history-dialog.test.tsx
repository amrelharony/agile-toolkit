import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ImportHistoryButton } from "@/components/work-history/import-history-button";
import { ImportHistoryDialog } from "@/components/work-history/import-history-dialog";
import { velocity } from "@/lib/sprints/metrics";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

type Undoable = { label: string; description?: string; revert: () => void };
const undo = vi.hoisted(() => ({ last: null as null | Undoable }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: Undoable & { apply: () => void }) => {
    a.apply();
    undo.last = a;
  },
}));

const ws = () => useWorkspaceStore.getState();
const DAY = 86_400_000;
/** "2026-11-06" for `n` days before today, so the default 12-month window always holds it. */
const ago = (n: number) => {
  const d = new Date(Date.now() - n * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const HEAD = "Issue Type,Issue key,Summary,Status,Resolution,Created,Resolved,Story Points,Sprint";
const EXPORT = [
  HEAD,
  `Story,A-1,Pay by card,Done,Done,${ago(90)},${ago(55)},5,Sprint 1`,
  `Story,A-2,Refund,Done,Done,${ago(90)},${ago(52)},3,Sprint 1`,
  `Story,A-3,Wallet,Done,Done,${ago(90)},${ago(41)},8,Sprint 2`,
  `Epic,A-4,Payments,Done,Done,${ago(90)},${ago(41)},,Sprint 2`,
  `Story,A-5,Dropped,Done,Won't Do,${ago(90)},${ago(41)},3,Sprint 2`,
].join("\n");

function open() {
  const onOpenChange = vi.fn();
  render(<ImportHistoryDialog open onOpenChange={onOpenChange} toolId="velocity" />);
  return { onOpenChange, dialog: screen.getByRole("dialog") };
}
const paste = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  useWorkspaceStore.setState({ stories: [], sprints: [] });
  undo.last = null;
});

describe("ImportHistoryDialog: a tracker's export", () => {
  it("previews what comes in and what stays out, saves it, and undoes it", async () => {
    const { onOpenChange } = open();
    paste(/Or paste it/, EXPORT);
    expect(screen.getByText("Adds 3 finished items, in 2 new sprints.")).toBeInTheDocument();
    expect(screen.getByText(/No cycle times: Jira's export has no day work started/)).toBeVisible();
    expect(screen.getByText("1 item of a type that isn't ticked")).toBeInTheDocument();
    expect(screen.getByText(/1 item closed without being delivered/)).toBeInTheDocument();
    // Nothing is saved until the button.
    expect(ws().stories).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Bring in 3 items" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(ws().stories.map((s) => s.ticketKey)).toEqual(["A-1", "A-2", "A-3"]);
    expect(velocity(ws().sprints)).toMatchObject({ count: 2, average: 8 });

    undo.last?.revert();
    expect(ws().stories).toHaveLength(0);
    expect(ws().sprints).toHaveLength(0);
  });

  it("says which sizes change before the button is pressed, and undoes that too", async () => {
    open();
    paste(/Or paste it/, EXPORT);
    fireEvent.click(screen.getByRole("button", { name: "Bring in 3 items" }));
    cleanup();
    open();
    paste(/Or paste it/, EXPORT.replace(",3,Sprint 1", ",8,Sprint 1"));
    expect(
      screen.getByText(/^1 story already here changes size: A-2 from 3 to 8 points\./)
    ).toBeVisible();
    expect(
      screen.getByText(/2 finished, 13 points.*Its points go from 8 to 13\./)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bring in 1 item" }));
    const second = () => ws().stories.find((s) => s.ticketKey === "A-2")?.points;
    expect([second(), ws().sprints[0].pointsCompleted]).toEqual([8, 13]);
    expect(undo.last?.description).toContain("A-2 from 3 to 8 points");
    undo.last?.revert();
    expect([second(), ws().sprints[0].pointsCompleted]).toEqual([3, 8]);
  });

  it("counts an epic only once it is ticked", () => {
    open();
    paste(/Or paste it/, EXPORT);
    const types = screen.getByRole("group", { name: "Types to count" });
    expect(within(types).getByLabelText(/Epic/)).not.toBeChecked();
    fireEvent.click(within(types).getByLabelText(/Epic/));
    expect(screen.getByRole("button", { name: "Bring in 4 items" })).toBeInTheDocument();
  });

  it("won't save until it is told which way round the dates are", () => {
    open();
    const y = new Date().getFullYear() - 1;
    paste(/Or paste it/, `Title,Started,Done\nA,01/02/${y},03/02/${y}`);
    expect(screen.getByText(/could be read either way/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bring in/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Say which way round the dates are first.");
    expect(ws().stories).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("Month first"));
    fireEvent.change(screen.getByLabelText("Work finished in"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Bring in 1 item" }));
    expect(ws().stories[0].doneAt?.slice(0, 7)).toBe(`${y}-03`);
  });

  it("refuses sprint dates that can't be, by name", () => {
    open();
    paste(/Or paste it/, EXPORT);
    fireEvent.change(screen.getByLabelText("Last day of Sprint 1"), {
      target: { value: ago(300) },
    });
    fireEvent.click(screen.getByRole("button", { name: /Bring in/ }));
    expect(screen.getByText("The last day comes after the first.")).toBeInTheDocument();
    expect(ws().sprints).toHaveLength(0);
  });

  it("saves the commitment that was typed, and leaves the other unknown", () => {
    open();
    paste(/Or paste it/, EXPORT);
    fireEvent.change(screen.getByLabelText("Committed of Sprint 1"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /Bring in/ }));
    expect(ws().sprints.map((s) => s.pointsPlanned)).toEqual([10, 0]);
  });

  it("offers the columns when it can't tell them", () => {
    open();
    paste(/Or paste it/, `Bezeichnung,Fertig\nSuche,${ago(30)}`);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Done"), { target: { value: "1" } });
    expect(screen.getByText("Adds 1 finished item.")).toBeInTheDocument();
  });

  it("asks what a word it doesn't know means, and counts by the answer", () => {
    open();
    paste(
      /Or paste it/,
      [
        HEAD,
        `Story,A-1,Karte,Done,Fertig,${ago(90)},${ago(40)},5,Sprint 1`,
        `Story,A-2,Alt,Done,Duplikat,${ago(90)},${ago(41)},8,Sprint 1`,
      ].join("\n")
    );
    expect(screen.getByText("Adds 2 finished items, in 1 new sprint.")).toBeInTheDocument();
    const words = screen.getByRole("group", { name: /What do these words of the file mean/ });
    fireEvent.change(within(words).getByLabelText(/Resolution “Duplikat”/), {
      target: { value: "dropped" },
    });
    expect(screen.getByText("Adds 1 finished item, in 1 new sprint.")).toBeInTheDocument();
    // The question stays, so the answer can be changed.
    expect(within(words).getByLabelText(/Resolution “Duplikat”/)).toHaveValue("dropped");
    fireEvent.click(screen.getByRole("button", { name: "Bring in 1 item" }));
    expect(ws().sprints[0].pointsCompleted).toBe(5);
  });

  it("says why nothing can come in, instead of that nothing is new", () => {
    open();
    paste(/Or paste it/, "Title,Done\nLogin,soon\nSearch,later");
    expect(screen.getByRole("status")).toHaveTextContent(
      /No row can be read\. Line 2: .*soon.* isn't a date this can read/
    );
    fireEvent.click(screen.getByRole("button", { name: "Bring in" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/No row can be read/); // was "Nothing in the file is new here."
    paste(/Or paste it/, "Title,Status,Done\nLogin,Done,\nSearch,Done,");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Every item is done with no date to say when."
    );
  });

  it("only says that importing again gives cycle times when the file could", () => {
    open();
    paste(/Or paste it/, EXPORT);
    expect(
      screen.getByText(/Add the Status Category and Status Category Changed columns to the export/)
    ).toBeVisible();
    paste(
      /Or paste it/,
      [
        `${HEAD},Status Category,Status Category Changed`,
        `Story,A-1,Pay by card,Done,Done,${ago(90)},${ago(55)},5,Sprint 1,Done,${ago(55)}`,
      ].join("\n")
    );
    expect(screen.queryByText(/Add the Status Category/)).toBeNull();
    expect(screen.getByText(/Import again while work is in progress/)).toBeVisible();
  });

  describe("a sprint that is here under another team's name", () => {
    const here = {
      id: "own",
      name: "Search iteration",
      startDate: ago(20),
      endDate: ago(7),
      pointsPlanned: 10,
      pointsCompleted: 9,
      status: "completed" as const,
    };
    const FILE = [
      HEAD,
      `Story,A-1,Pay by card,Done,Done,${ago(90)},${ago(14)},5,Pay Sprint 1`,
      `Story,A-2,Refund,Done,Done,${ago(90)},${ago(8)},3,Pay Sprint 1`,
    ].join("\n");

    it("is named as one that may count twice, and can be picked as the same", () => {
      useWorkspaceStore.setState({ sprints: [here] });
      open();
      paste(/Or paste it/, FILE);
      expect(
        screen.getByText(/Pay Sprint 1 ran on the same days as Search iteration/)
      ).toBeVisible();
      const same = screen.getByLabelText("The same sprint as of Pay Sprint 1");
      expect(same).toHaveValue("");
      fireEvent.change(same, { target: { value: "own" } });
      expect(screen.queryByText(/ran on the same days/)).toBeNull();
      expect(
        screen.getByText(/Here already: the file's Pay Sprint 1\. It was closed here with 9 points/)
      ).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Bring in 2 items" }));
      expect(ws().sprints).toEqual([here]);
      expect(ws().stories.map((s) => s.sprintId)).toEqual(["own", "own"]);
    });
  });

  it("closes the sprint that was running, and undoes that too", () => {
    const row = (key: string, day: number) =>
      `Story,${key},${key} title,Done,Done,${ago(90)},${ago(day)},5,Sprint 7`;
    const running = {
      id: "s7",
      name: "Sprint 7",
      startDate: ago(18),
      endDate: ago(5),
      pointsPlanned: 0,
      status: "active" as const,
    };
    const story = {
      id: "a1",
      title: "A-1 title",
      status: "done" as const,
      ticketKey: "A-1",
      points: 5,
      doneAt: `${ago(12)}T12:00:00.000Z`,
      sprintId: "s7",
      sprintHistory: [{ sprintId: "s7", at: `${ago(18)}T12:00:00.000Z`, imported: true }],
    };
    useWorkspaceStore.setState({ sprints: [running], stories: [story] });
    open();
    paste(/Or paste it/, [HEAD, row("A-1", 12), row("A-2", 7)].join("\n"));
    expect(
      screen.getByText(/Of the sprints already here, 1 is over and closes/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bring in 1 item" }));
    expect(ws().sprints[0]).toMatchObject({ status: "completed", pointsCompleted: 10 });
    undo.last?.revert();
    expect(ws().sprints).toEqual([running]);
    expect(ws().stories).toEqual([story]);
  });

  it("says what to do with nothing chosen", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Bring in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a file or paste the export first.");
  });
});

describe("ImportHistoryDialog: a list of past sprints", () => {
  it("dates a velocity chart's table from its last sprint and fills velocity", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "A list of past sprints" }));
    paste(/Past sprints/, "Sprint,Commitment,Completed\nS1,20,18\nS2,20,22");
    fireEvent.click(screen.getByRole("button", { name: /^Add/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the last day of the latest sprint");
    fireEvent.change(screen.getByLabelText("Its last day"), {
      target: { value: ago(5) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add 2 sprints" }));
    expect(ws().sprints.map((s) => [s.name, s.pointsPlanned, s.pointsCompleted])).toEqual([
      ["S1", 20, 18],
      ["S2", 20, 22],
    ]);
    expect(ws().sprints[1].endDate).toBe(ago(5));
    undo.last?.revert();
    expect(ws().sprints).toHaveLength(0);
  });
});

describe("ImportHistoryDialog: which end of a list is the latest", () => {
  it("lets the person say it, and dates the rows by it", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "A list of past sprints" }));
    paste(/Past sprints/, "Sprint,Completed\nApollo,18\nBorealis,22");
    const latest = screen.getByLabelText("The latest sprint is");
    expect(latest).toHaveValue("last");
    fireEvent.change(screen.getByLabelText("Its last day"), { target: { value: ago(5) } });
    fireEvent.change(latest, { target: { value: "first" } });
    fireEvent.click(screen.getByRole("button", { name: "Add 2 sprints" }));
    expect(ws().sprints.map((s) => [s.name, s.endDate])).toEqual([
      ["Apollo", ago(5)],
      ["Borealis", ago(19)],
    ]);
  });
});

describe("where focus goes when it closes", () => {
  /** A page whose empty state holds the button, gone once there is work. */
  function Page() {
    const empty = useWorkspaceStore((s) => s.stories.length === 0);
    return (
      <main>
        <h1>Cycle Time</h1>
        {empty ? <ImportHistoryButton toolId="cycle-time" /> : <p>Your work</p>}
      </main>
    );
  }
  const openPage = async () => {
    render(<Page />);
    const button = screen.getByRole("button", { name: "Bring in past work" });
    button.focus();
    fireEvent.click(button);
    await screen.findByRole("dialog");
    return button;
  };

  it("goes back to the button that opened it", async () => {
    const button = await openPage();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("goes to the page's title when that button left with the empty state", async () => {
    await openPage();
    paste(/Or paste it/, EXPORT);
    fireEvent.click(screen.getByRole("button", { name: "Bring in 3 items" }));
    await screen.findByText("Your work");
    // It fell to the page: a keyboard user started again from the top.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Cycle Time" })).toHaveFocus());
  });
});
