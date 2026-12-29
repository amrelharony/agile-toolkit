/** What Relative Sizing draws from the board: the boxes that grow, and where the room placed a story. */

import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SizingResults } from "@/app/(tools)/relative-sizing/live-round";
import { SizeBox, boxRoom, boxSize } from "@/app/(tools)/relative-sizing/size-box";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { bucketsFor } from "@/lib/relative-sizing/model";
import type { SizingBoard } from "@/lib/relative-sizing/state";

const labels = bucketsFor("fibonacci").map((b) => b.label);

describe("the boxes", () => {
  it("grow in even steps from the smallest bucket to the largest", () => {
    const boxes = labels.map((label, i) => boxSize(i, labels.length, label));
    expect([boxes[0].h, boxes[6].h]).toEqual([20, 48]);
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].h).toBeGreaterThan(boxes[i - 1].h);
      expect(boxes[i].w).toBeGreaterThan(boxes[i - 1].w);
      expect(boxes[i].h - boxes[i - 1].h).toBeLessThanOrEqual(5);
    }
  });

  it("are never narrower than the label on them", () => {
    expect(boxSize(0, 11, "Enormous").w).toBeGreaterThanOrEqual(8 * 9);
    expect(boxSize(0, 11, "Enormous").h).toBe(boxSize(0, 11, "1").h);
  });

  it("fit in the room their shelf keeps", () => {
    labels.forEach((label, i) => {
      const { container } = render(<SizeBox label={label} rank={i} of={labels.length} />);
      const box = container.querySelector<HTMLElement>("[data-size-box]")!;
      expect(parseFloat(boxRoom(i, labels.length))).toBeGreaterThan(parseFloat(box.style.height));
    });
  });

  it("carry the label once, and draw a board of one bucket too", () => {
    const { container } = render(<SizeBox label="XL" rank={0} of={1} />);
    expect(container.textContent).toBe("XL");
    expect(container.innerHTML).not.toContain("NaN");
  });
});

describe("where the room placed a story", () => {
  const board = {
    id: "b",
    buckets: bucketsFor("fibonacci"),
    items: [{ id: "a", title: "Pay with a card", bucketId: null, moves: 0 }],
  } as unknown as SizingBoard;
  const show = (distribution: number[]) => {
    const result = {
      minN: 3,
      scale: { points: labels.map((label, i) => ({ value: i + 1, label })) },
      questions: [{ id: "a", text: "Pay with a card", distribution }],
    } as unknown as VoteRoundResult;
    const { container } = render(<SizingResults result={result} board={board} />);
    const list = screen.getByRole("list", { name: "Placements of “Pay with a card”" });
    return {
      container,
      dots: within(list)
        .getAllByRole("listitem")
        .map((li) => li.querySelectorAll("[data-stack] > span").length),
      ring: container.querySelector("[data-pen-ring]")?.parentElement?.textContent,
      span: container.querySelector("[data-span]")?.getAttribute("data-span"),
    };
  };

  it("is a dot a person, and a ring round the bucket it goes to", () => {
    const { dots, ring, span } = show([0, 0, 0, 1, 5, 0, 0]);
    expect(dots).toEqual([0, 0, 0, 1, 5, 0, 0]);
    expect(ring).toBe("8");
    expect(span).toBeUndefined();
  });

  it("is a bracket from the lowest to the highest when they are far apart", () => {
    const { ring, span } = show([0, 0, 2, 0, 3, 1, 0]);
    expect(ring).toBeUndefined();
    expect(span).toBe("2-5");
  });

  it("is bars on one scale once more than ten chose a bucket", () => {
    const { container } = show([0, 0, 0, 0, 40, 10, 0]);
    const heights = Array.from(
      container.querySelectorAll<HTMLElement>("[data-stack] > span"),
      (s) => s.style.height
    );
    expect(heights).toEqual(["100%", "25%"]);
  });
});
