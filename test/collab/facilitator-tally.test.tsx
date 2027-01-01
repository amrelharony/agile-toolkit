import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FacilitatorTally } from "@/components/collab/vote-room/facilitator-tally";
import type { SaveVoteRound } from "@/components/collab/vote-room/save-round";
import { QUESTIONNAIRE } from "../realtime/vote-room-fixtures";

/**
 * Counted hands or paper, entered by the facilitator: the same totals, the
 * same minN rule and the same onSave as a live round.
 */

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastMock }));

function setup(minN = 3, onSave = vi.fn<SaveVoteRound>()) {
  render(
    <FacilitatorTally
      tool="health-check"
      questionnaire={QUESTIONNAIRE}
      minN={minN}
      onSave={onSave}
    />
  );
  const box = (question: RegExp, point: string) =>
    within(screen.getByRole("group", { name: question })).getByLabelText(point);
  const type = (question: RegExp, point: string, value: string) =>
    fireEvent.change(box(question, point), { target: { value } });
  const show = () => fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
  return { onSave, box, type, show };
}

describe("a round changed while its counts are typed", () => {
  const box = (question: RegExp, point: string) =>
    within(screen.getByRole("group", { name: question })).getByLabelText(point);
  const view = (questionnaire: typeof QUESTIONNAIRE, onSave = vi.fn()) => (
    <FacilitatorTally tool="quick-vote" questionnaire={questionnaire} minN={3} onSave={onSave} />
  );

  it("keeps PI team paper drafts separate and drops the saved draft", () => {
    const save = vi.fn();
    const team = (id: string) => (
      <FacilitatorTally
        tool="quick-vote"
        draftKey={id}
        questionnaire={{ ...QUESTIONNAIRE, id }}
        onSave={save}
      />
    );
    const { rerender } = render(team("pay"));
    const input = () => box(/Fun/, "Green");
    fireEvent.change(input(), { target: { value: "5" } });
    rerender(team("mobile"));
    expect(input()).toHaveValue(null);
    fireEvent.change(input(), { target: { value: "7" } });
    rerender(team("pay"));
    expect(input()).toHaveValue(5);
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByText(/At least 5 people answered/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    rerender(team("mobile"));
    expect(input()).toHaveValue(7);
    rerender(team("pay"));
    expect(input()).toHaveValue(null);
  });

  it("gives a scale with more answers a box for each that can be typed in", () => {
    const { rerender } = render(view(QUESTIONNAIRE));
    const points = [...QUESTIONNAIRE.scale.points, { value: 9, label: "Violet" }];
    rerender(view({ ...QUESTIONNAIRE, scale: { ...QUESTIONNAIRE.scale, points } }));
    fireEvent.change(box(/Fun/, "Violet"), { target: { value: "4" } });
    expect(box(/Fun/, "Violet")).toHaveValue(4);
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Save round" })).toBeInTheDocument();
  });

  it("keeps the counts typed for the answers that stay, and for one reworded", () => {
    const scaled = (...labels: string[]) => ({
      ...QUESTIONNAIRE,
      scale: {
        ...QUESTIONNAIRE.scale,
        points: labels.map((label, i) => ({ value: i + 1, label })),
      },
    });
    const { rerender } = render(view(scaled("Lo", "Mid", "High")));
    const shows = (...points: string[]) =>
      points.map((p) => (box(/Fun/, p) as HTMLInputElement).value);
    fireEvent.change(box(/Fun/, "Lo"), { target: { value: "2" } });
    fireEvent.change(box(/Fun/, "High"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    rerender(view(scaled("Low", "Mid", "High")));
    expect(shows("Low", "Mid", "High")).toEqual(["2", "", "5"]);
    // The totals shown had the old word: they're asked for again.
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    rerender(view(scaled("Low", "High", "Top")));
    expect(shows("Low", "High", "Top")).toEqual(["2", "5", ""]);
    // Another scale altogether starts blank.
    rerender(view(scaled("No", "Perhaps", "Yes")));
    expect(shows("No", "Perhaps", "Yes")).toEqual(["", "", ""]);
  });

  it("saves the question as it reads now, with the counts typed before", () => {
    const onSave = vi.fn();
    const { rerender } = render(view(QUESTIONNAIRE, onSave));
    fireEvent.change(box(/Fun/, "Green"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    rerender(view({ ...QUESTIONNAIRE, title: "Fixed title" }, onSave));
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    expect(box(/Fun/, "Green")).toHaveValue(3);
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: "Fixed title" });
  });
});

describe("FacilitatorTally", () => {
  it("starts blank: nothing is counted for anyone", () => {
    const { box } = setup();
    expect(box(/Fun/, "Green")).toHaveValue(null);
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
  });

  it("refuses counts that aren't whole numbers, inline, with focus on the first", () => {
    const { type, show, box } = setup();
    type(/Fun/, "Green", "2.5");
    type(/Speed/, "Red", "-1");
    show();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Enter a whole number, 0 or more.",
      "Enter a whole number, 0 or more.",
    ]);
    expect(box(/Fun/, "Green")).toHaveFocus();
    expect(box(/Fun/, "Green")).toHaveAttribute("aria-invalid", "true");
  });

  it("applies the minN rule before showing anything", () => {
    const { type, show } = setup(5);
    type(/Fun/, "Green", "2");
    type(/Fun/, "Red", "2");
    show();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Results show from 5 answers, so small groups' answers stay hidden. You've entered 4."
    );
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
  });

  it("needs 5 answers for Psych Safety even when no minN is passed", () => {
    const onSave = vi.fn();
    render(<FacilitatorTally tool="psych-safety" questionnaire={QUESTIONNAIRE} onSave={onSave} />);
    const box = (q: RegExp, p: string) =>
      within(screen.getByRole("group", { name: q })).getByLabelText(p);
    fireEvent.change(box(/Fun/, "Green"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Results show from 5 answers/);
    fireEvent.change(box(/Fun/, "Green"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ tool: "psych-safety", minN: 5 });
  });

  it("says 'At most 999' for a count over the cap", () => {
    const { type, show } = setup();
    type(/Fun/, "Green", "1000");
    show();
    expect(screen.getByRole("alert")).toHaveTextContent("At most 999.");
  });

  it("refuses text a number box can't read instead of counting it as nobody", () => {
    const { type, show, box, onSave } = setup();
    type(/Fun/, "Green", "3");
    type(/Speed/, "Green", "3");
    // A browser reports "5a" or "1e" in a number box as "" with validity.badInput.
    Object.defineProperty(box(/Speed/, "Red"), "validity", {
      configurable: true,
      value: { badInput: true },
    });
    show();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number, 0 or more.");
    expect(box(/Speed/, "Red")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("locks a saved round's counts, so an edit can't become a second saved round", () => {
    const { type, show, box, onSave } = setup();
    type(/Fun/, "Green", "3");
    type(/Speed/, "Green", "3");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(box(/Fun/, "Green")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Show totals" })).toBeNull();
    type(/Fun/, "Green", "4");
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Enter another round" }));
    expect(box(/Fun/, "Green")).toBeEnabled();
    expect(box(/Fun/, "Green")).toHaveValue(null);
  });

  it("keeps a keyboard's place after Save round and Enter another round", async () => {
    const { type, show, box } = setup();
    type(/Fun/, "Green", "3");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    const again = screen.getByRole("button", { name: "Enter another round" });
    await waitFor(() => expect(again).toHaveFocus());
    fireEvent.click(again);
    await waitFor(() => expect(box(/Fun/, "Green")).toHaveFocus());
  });

  it("shows the totals, withholds thin questions, and saves once with source 'facilitator'", () => {
    const { type, show, onSave } = setup();
    type(/Fun/, "Green", "3");
    type(/Fun/, "Yellow", "1");
    type(/Speed/, "Red", "4");
    type(/Learning/, "Green", "2");
    show();
    expect(
      screen.getByText(
        "At least 4 people answered; 2 of 3 questions have enough answers to show (3 or more)."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    fireEvent.click(screen.getByRole("button", { name: "Round saved" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const r = onSave.mock.calls[0][0];
    expect(r).toMatchObject({
      tool: "health-check",
      source: "facilitator",
      ballots: 4,
      minN: 3,
      questions: [
        { id: "fun", responses: 4, distribution: [3, 1, 0] },
        { id: "speed", responses: 4, distribution: [0, 0, 4] },
        { id: "learning", responses: 2, distribution: null },
      ],
    });
    // Another round can be entered afterwards.
    fireEvent.click(screen.getByRole("button", { name: "Enter another round" }));
    expect(screen.queryByRole("button", { name: /Save round|Round saved/ })).toBeNull();
  });

  it("offers Undo when the tool returns one, and lets the round be saved again after it", () => {
    toastMock.mockClear();
    const undo = vi.fn();
    const { type, show, box, onSave } = setup(
      3,
      vi.fn(() => undo)
    );
    type(/Fun/, "Green", "3");
    type(/Speed/, "Green", "3");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(toastMock).toHaveBeenCalledWith(
      "Saved the round",
      expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) })
    );
    const action = (toastMock.mock.calls[0][1] as { action: { onClick: () => void } }).action;
    act(() => action.onClick());
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Save round" })).toBeEnabled();
    expect(box(/Fun/, "Green")).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("shows nothing saved when the tool refuses the round, and keeps Save round", () => {
    toastMock.mockClear();
    const refuse = vi.fn<SaveVoteRound>(() => false);
    const { type, show, box, onSave } = setup(3, refuse);
    type(/Fun/, "Green", "3");
    type(/Speed/, "Green", "3");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    // No "Saved the round" toast, nothing locked: the tool says why itself.
    expect(toastMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Round saved" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Enter another round" })).toBeNull();
    expect(box(/Fun/, "Green")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Show totals" })).toBeInTheDocument();
    // Pressed again, the tool is asked again (and can accept it this time).
    refuse.mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Round saved" })).toBeDisabled();
  });

  it("hides stale totals when a count changes", () => {
    const { type, show } = setup();
    type(/Fun/, "Green", "3");
    type(/Speed/, "Green", "3");
    show();
    expect(screen.getByRole("button", { name: "Save round" })).toBeInTheDocument();
    type(/Fun/, "Green", "4");
    expect(screen.queryByRole("button", { name: "Save round" })).toBeNull();
  });
});
