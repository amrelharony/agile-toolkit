import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { AnswersMark } from "@/app/(tools)/feedback-studio/feedback-art";

/** The answers of a feedback round, drawn against the people asked: totals only. */

describe("the answers that came in", () => {
  const drawn = (answers: number, asked: number) => {
    const { container, unmount } = render(<AnswersMark answers={answers} asked={asked} />);
    const tallies = Array.from(container.querySelectorAll("[data-tally]")).map((t) =>
      t.getAttribute("data-tally")
    );
    const slips = container.querySelectorAll("svg").length;
    unmount();
    return { tallies, slips };
  };

  it("has a slip for everybody asked, filled for each answer", () => {
    expect(drawn(0, 6)).toEqual({ tallies: ["0/6"], slips: 6 });
    expect(drawn(6, 7)).toEqual({ tallies: ["6/7"], slips: 7 });
  });

  it("puts more answers than people beside them, not among them", () => {
    expect(drawn(8, 6)).toEqual({ tallies: ["6/6", "2/2"], slips: 8 });
  });

  it("is a bar once there are too many to count", () => {
    expect(drawn(12, 12).tallies).toEqual(["12/12"]);
    expect(drawn(3, 13).tallies).toEqual([]);
    expect(drawn(40, 50).tallies).toEqual([]);
  });

  it("says nothing: the row has the numbers in words", () => {
    const { container } = render(<AnswersMark answers={40} asked={50} />);
    expect(container.textContent).toBe("");
  });
});
