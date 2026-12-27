/** A deck of your own can hold words ("Medium"): at the size of a number they ran over the next card. */

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlayingCard } from "@/app/(tools)/planning-poker/voting-deck";

const face = (value: string, small = false) => {
  const { unmount } = render(<PlayingCard value={value} small={small} />);
  const classes = screen.getByText(value).className.split(" ");
  unmount();
  return classes;
};

describe("a card's face", () => {
  it("keeps numbers, ? and short sizes big", () => {
    for (const value of ["0.5", "13", "100", "?", "XXL"]) expect(face(value)).toContain("text-2xl");
    expect(face("13", true)).toContain("text-sm");
  });

  it("writes words smaller the longer they are, and lets them break on the card", () => {
    expect(face("Small")).toContain("text-base");
    expect(face("Medium")).toContain("text-sm");
    for (const value of ["Extra large", "Unmeasurable", "Too big to say, split it first"]) {
      expect(face(value)).toEqual(expect.arrayContaining(["[overflow-wrap:anywhere]", "min-w-0"]));
      expect(face(value)).not.toContain("text-2xl");
    }
    expect(face("Too big to say, split it first", true)).toContain("line-clamp-5");
  });
});
