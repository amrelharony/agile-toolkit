import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  VoteResults,
  questionSummary,
  resultsVerdict,
} from "@/components/collab/vote-room/vote-results";
import { confidenceRound } from "@/app/(tools)/pi-planning/confidence-vote";
import { confidenceQuestion, confidenceRule } from "@/lib/pi-planning/confidence";
import { presetById } from "@/lib/quick-vote/presets";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import { QUESTIONNAIRE } from "../realtime/vote-room-fixtures";

/**
 * A revealed round: a chart per question with a summary and a table, the
 * withheld questions said plainly, mean and median tucked away.
 */

const REVEALED = [
  { responses: 4, distribution: [2, 1, 1] },
  { responses: 4, distribution: [2, 2, 0] },
  { responses: 2, distribution: null },
];

describe("VoteResults", () => {
  it("gives a one-sentence verdict", () => {
    render(<VoteResults questionnaire={QUESTIONNAIRE} revealed={REVEALED} minN={3} ballots={4} />);
    expect(
      screen.getByText(
        "4 people answered; 2 of 3 questions have enough answers to show (3 or more)."
      )
    ).toBeInTheDocument();
  });

  it("charts each revealed question with a summary and a table", () => {
    render(<VoteResults questionnaire={QUESTIONNAIRE} revealed={REVEALED} minN={3} ballots={4} />);
    const fun = screen.getByRole("figure", { name: "1. Fun" });
    expect(fun).toHaveAccessibleDescription("Most chose Green (2 of 4, 50%).");
    fireEvent.click(within(fun).getByRole("button", { name: /view as table/i }));
    const table = within(fun).getByRole("table");
    expect(
      within(table)
        .getAllByRole("row")
        .map((r) => r.textContent)
    ).toEqual(["AnswerPeopleShare", "Green250%", "Yellow125%", "Red125%"]);
    expect(screen.getByRole("figure", { name: "2. Speed" })).toHaveAccessibleDescription(
      "Split between Green and Yellow (2 each, of 4)."
    );
  });

  it("withholds a question under minN, saying what it lacked in a round that has closed", () => {
    render(<VoteResults questionnaire={QUESTIONNAIRE} revealed={REVEALED} minN={3} ballots={4} />);
    expect(screen.queryByRole("figure", { name: "3. Learning" })).toBeNull();
    // The round can't take more answers: no "collect more" now.
    expect(screen.getByText("It needed 1 more answer to see its results.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Withheld: 2 answers, and a question shows its results from 3. Ask more people in the next round to see it."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Collect|picked out/)).toBeNull();
  });

  it("draws each bar on a track the theme defines", () => {
    const { container } = render(
      <VoteResults questionnaire={QUESTIONNAIRE} revealed={REVEALED} minN={3} ballots={4} />
    );
    // `bg-cardH` has no Tailwind rule, so the track would be invisible.
    expect(container.querySelector(".bg-cardH")).toBeNull();
    expect(container.querySelectorAll(".bg-card-hover")).toHaveLength(6);
  });

  it("can take focus on its heading, for when Reveal replaced the focused button", () => {
    render(
      <VoteResults
        questionnaire={QUESTIONNAIRE}
        revealed={REVEALED}
        minN={3}
        ballots={4}
        focusHeading
      />
    );
    expect(screen.getByRole("heading", { name: "Results" })).toHaveFocus();
  });

  it("puts mean and median in Advanced analysis, on the scale's values", () => {
    render(<VoteResults questionnaire={QUESTIONNAIRE} revealed={REVEALED} minN={3} ballots={4} />);
    const details = screen.getByText("Mean and median").closest("details")!;
    expect(details).not.toHaveAttribute("open");
    const rows = within(details)
      .getAllByRole("row")
      .map((r) => r.textContent);
    expect(rows).toEqual(["QuestionAnswersMeanMedian", "Fun41.251.5", "Speed41.51.5"]);
  });

  it("words the verdict for every case", () => {
    expect(resultsVerdict([{ responses: 3, distribution: [1, 1, 1] }], 3, 3)).toBe(
      "3 people answered."
    );
    expect(
      resultsVerdict(
        [
          { responses: 3, distribution: [1, 1, 1] },
          { responses: 3, distribution: [3, 0, 0] },
        ],
        3,
        3
      )
    ).toBe("3 people answered; every question has enough answers to show.");
    expect(resultsVerdict([{ responses: 2, distribution: null }], 3, 3)).toBe(
      "3 people answered, but no question has the 3 answers it needs to show."
    );
    expect(questionSummary([0, 0, 0], QUESTIONNAIRE, 0)).toBe("No answers.");
    // Quick Vote's confidence vote: the low votes are heard before the top answer.
    const confidence: Questionnaire = {
      ...QUESTIONNAIRE,
      id: "qv:confidence",
      scale: {
        id: "qv:confidence",
        points: [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) })),
      },
    };
    expect(questionSummary([2, 0, 0, 2, 3], confidence, 7)).toBe(
      "2 votes under 3, hear them before you commit. Most chose 5 (3 of 7, 43%)."
    );
  });

  it("leads a PI confidence round with the sentence its saved vote gets (RO-11)", () => {
    const asked = (scope: string) =>
      confidenceRound(confidenceQuestion(), scope)?.questionnaire as Questionnaire;
    const card = (counts: number[], q: Questionnaire) =>
      questionSummary(
        counts,
        q,
        counts.reduce((a, c) => a + c, 0)
      );
    const failed = [4, 6, 3, 1, 0];
    const line =
      "Below 3 on average: rework the plan and vote again. Most chose 2: Not very (6 of 14, 43%).";
    expect(card(failed, asked("train"))).toBe(line);
    // A team id the kit's ids can't hold: still a PI round.
    expect(card(failed, asked("team one"))).toBe(line);
    for (const counts of [
      failed,
      [1, 0, 23, 1, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 3, 5, 2],
      [0, 0, 4, 3, 1],
    ]) {
      const said = card(counts, asked("train"));
      expect(said.startsWith(`${confidenceRule(counts)} `)).toBe(true);
      expect(said).not.toContain("before you commit");
    }
    // What the host and every phone in the room see.
    render(
      <VoteResults
        questionnaire={asked("train")}
        revealed={[{ responses: 14, distribution: failed }]}
        minN={3}
        ballots={14}
      />
    );
    expect(screen.getByRole("figure")).toHaveAccessibleDescription(line);
    // Quick Vote's own confidence vote, about a sprint, keeps its sentence.
    expect(card(failed, { ...asked("train"), id: "qv:confidence" })).toBe(
      "10 votes under 3, hear them before you commit. Most chose 2: Not very (6 of 14, 43%)."
    );
  });

  it("leads Quick Vote's fist of five with its blocks and votes under 3 (T121)", () => {
    const text = "How much do you support this plan?";
    const fist: Questionnaire = {
      id: "qv:fist-of-five",
      title: text,
      scale: { id: "qv:scale", points: presetById("fist-of-five")!.points!.map((p) => ({ ...p })) },
      questions: [{ id: "q1", text }],
    };
    const blocked = [1, 0, 0, 0, 0, 2];
    const line = "1 block · 2 full support. Most chose 5: Full support (2 of 3, 67%).";
    expect(questionSummary(blocked, fist, 3)).toBe(line);
    render(
      <VoteResults
        questionnaire={fist}
        revealed={[{ responses: 3, distribution: blocked }]}
        minN={3}
        ballots={3}
      />
    );
    expect(screen.getByRole("figure", { name: `1. ${text}` })).toHaveAccessibleDescription(line);
    expect(questionSummary([0, 1, 1, 0, 2, 0], fist, 4)).toBe(
      "2 votes under 3. Most chose 4: I like it (2 of 4, 50%)."
    );
    // Nobody under 3: as any scale.
    expect(questionSummary([0, 0, 0, 1, 0, 2], fist, 3)).toBe(
      "Most chose 5: Full support (2 of 3, 67%)."
    );
    // The same counts on another tool's scale: its lowest answer is no block.
    expect(questionSummary(blocked, { ...fist, id: "health-check:default" }, 3)).toBe(
      "Most chose 5: Full support (2 of 3, 67%)."
    );
  });
});
