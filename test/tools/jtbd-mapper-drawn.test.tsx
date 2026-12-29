/**
 * A job story drawn as three pieces that fit: read out it is still the one
 * sentence, and a clause nobody has written is an empty place.
 */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobStrip } from "@/app/(tools)/jtbd-mapper/job-strip";
import { jobSentence } from "@/app/(tools)/jtbd-mapper/jobs";

const draw = (job: Parameters<typeof JobStrip>[0]["job"]) => {
  const { container } = render(<JobStrip job={job} />);
  const strip = container.querySelector("p") as HTMLElement;
  return { strip, pieces: Array.from(strip.children) as HTMLElement[] };
};

describe("a job story's strip", () => {
  it("reads as the job's sentence, whatever is filled in", () => {
    for (const job of [
      { situation: "I pay", motivation: "split the bill", outcome: "get paid back" },
      { situation: "I pay", motivation: "", outcome: "" },
      { situation: "", motivation: "", outcome: "" },
    ])
      expect(draw(job).strip.textContent).toBe(jobSentence(job));
  });

  it("has three pieces, a picture on each, and a knob on all but the last", () => {
    const { pieces } = draw({ situation: "a", motivation: "b", outcome: "c" });
    expect(pieces.map((p) => p.querySelectorAll(".ink-art").length)).toEqual([1, 1, 1]);
    // One knob goes across, the other down; the card's width shows one of them.
    expect(pieces.map((p) => p.querySelectorAll(":scope > svg:not(.ink-art)").length)).toEqual([
      2, 2, 0,
    ]);
  });

  it("marks the clauses that are missing", () => {
    const { pieces } = draw({ situation: "I pay", motivation: "", outcome: "claim" });
    expect(pieces.map((p) => "blank" in p.dataset)).toEqual([false, true, false]);
  });
});
